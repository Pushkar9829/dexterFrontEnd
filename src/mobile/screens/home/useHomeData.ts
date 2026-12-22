// Home figures. The KPI maths is v1's MobileHomeScreen unchanged (same stores, same 30-day / month windows);
// the "needs your attention" list is new and is only built from data the app already loads for other screens.
import { useMemo, useState } from 'react'
import { useTxnStore } from '@/data/txnData'
import { cbrMaster, clBalance } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { useEod } from '@/data/eodStore'
import { useLegal } from '@/data/legal'
import { activePhotos, useSiteInstallations } from '@/data/siteInstallation'
import { nextActionOf } from '@/modules/operations/eod/flow'
import { useFranchiseBroadcasts, useMobileAlerts, useMyComplaints, useMyPayout } from '@/mobile/data/mobileFeeds'
import { useMyScope } from '@/mobile/data/mobileSession'
import type { ScreenId } from '@/mobile/nav'
import type { Tone } from '@/mobile/ui'

export type AttentionItem = { key: string; to: ScreenId; tone: Tone; title: string; subtitle: string; count: number }

export function useHomeData() {
  const { frId, sites, siteIds, atmIds } = useMyScope()
  const { records: txns } = useTxnStore()
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const complaints = useMyComplaints()
  const payouts = useMyPayout()
  const { alerts } = useMobileAlerts()
  const { list: circulars, acks } = useFranchiseBroadcasts()
  const eod = useEod()
  const legal = useLegal()
  const inst = useSiteInstallations()
  const [now] = useState(() => Date.now())

  // ── v1 KPIs (identical calculation) ──
  const k = useMemo(() => {
    const mine = txns.filter((r) => siteIds.has(r.siteId))
    const cutoff = new Date(now - 30 * 86400_000).toISOString().slice(0, 10)
    const last30 = mine.filter((r) => r.txnDate >= cutoff)
    const total = last30.reduce((a, r) => a + r.txnCount, 0)
    const cash = last30.reduce((a, r) => a + r.withdrawalCount + r.depositCount, 0)
    const latestMonth =
      mine
        .map((r) => r.txnDate.slice(0, 7))
        .sort()
        .pop() ?? ''
    const prevMonth = latestMonth ? new Date(new Date(`${latestMonth}-01T00:00:00Z`).getTime() - 86400_000).toISOString().slice(0, 7) : ''
    const monthTotal = (m: string) => (m ? mine.filter((r) => r.txnDate.startsWith(m)).reduce((a, r) => a + r.txnCount, 0) : 0)
    const cur = monthTotal(latestMonth)
    const prev = monthTotal(prevMonth)
    // cash in the machines: latest CBR / Cash Loading per own ATM
    const latestByAtm = new Map<string, number>()
    ;[...cbr, ...cl]
      .filter((r) => atmIds.has(r.atmId) && r.status !== 'Rejected' && r.status !== 'Draft')
      .sort((a, b) => a.date.localeCompare(b.date))
      .forEach((r) => latestByAtm.set(r.atmId, r.kind === 'Cash Loading' ? clBalance(r) : r.amount))
    const atmCash = [...latestByAtm.values()].reduce((a, v) => a + v, 0)
    const openFaults = complaints.filter((c) => c.status === 'Open').length
    const live = sites.filter((s) => s.operational).length
    // UAT 05.12.2026 (app p1): "My Business Overview" = last calendar month's payout, transactions and average per day.
    const t = new Date(now)
    const lm = new Date(Date.UTC(t.getFullYear(), t.getMonth() - 1, 1))
    const lmKey = lm.toISOString().slice(0, 7)
    const lmDays = new Date(Date.UTC(lm.getUTCFullYear(), lm.getUTCMonth() + 1, 0)).getUTCDate()
    const lmTxns = monthTotal(lmKey)
    return {
      total,
      cash,
      nonCash: Math.max(0, total - cash),
      cur,
      prev,
      latestMonth,
      atmCash,
      atmCashKnown: latestByAtm.size > 0,
      openFaults,
      live,
      lmKey,
      lmDays,
      lmTxns,
    }
  }, [txns, siteIds, atmIds, cbr, cl, complaints, sites, now])
  const lastPayout = payouts.find((p) => p.credited)
  const lmPayout = payouts.find((p) => p.month === k.lmKey)
  // transactions of last month: the transaction feed, else the payout statement's count for that month
  const lmTxns = k.lmTxns || lmPayout?.txns || 0
  const overview = {
    month: k.lmKey,
    payout: lmPayout ? lmPayout.net : null,
    credited: !!lmPayout?.credited,
    txns: lmTxns,
    avgPerDay: lmTxns / k.lmDays,
  }
  const growth = k.prev ? ((k.cur - k.prev) / k.prev) * 100 : null

  // ── what the franchise has to do now ──
  const attention = useMemo<AttentionItem[]>(() => {
    const out: AttentionItem[] = []
    const myCash = [...cbr, ...cl].filter((r) => r.frId === frId || atmIds.has(r.atmId))
    const returned = myCash.filter((r) => r.status === 'Returned for Correction').length
    if (returned)
      out.push({
        key: 'cash-returned',
        to: 'cbr',
        tone: 'rose',
        count: returned,
        title: `${returned} CBR / cash loading returned`,
        subtitle: 'Correct and submit again',
      })
    const drafts = myCash.filter((r) => r.status === 'Draft').length
    if (drafts)
      out.push({
        key: 'cash-draft',
        to: 'cbr',
        tone: 'amber',
        count: drafts,
        title: `${drafts} CBR draft${drafts > 1 ? 's' : ''} not submitted`,
        subtitle: 'Add the counter slip and submit',
      })
    const eodMine = eod.records.filter((r) => r.frId === frId && nextActionOf(r).startsWith('Franchise:'))
    if (eodMine.length)
      out.push({
        key: 'eod',
        to: 'eod',
        tone: eodMine.some((r) => r.stage === 'Returned for Correction') ? 'rose' : 'amber',
        count: eodMine.length,
        title: `${eodMine.length} EOD request${eodMine.length > 1 ? 's' : ''} waiting for you`,
        subtitle: nextActionOf(eodMine[0]).replace(/^Franchise:\s*/, ''),
      })
    const legalSites = new Set(legal.sites.filter((s) => s.franchiseId === frId).map((s) => s.id))
    const legalDue = legal.docs.filter(
      (d) => legalSites.has(d.siteId) && (d.status === 'Action Required' || d.status === 'Resubmission Required'),
    )
    if (legalDue.length)
      out.push({
        key: 'legal',
        to: 'legal',
        tone: legalDue.some((d) => d.status === 'Resubmission Required') ? 'rose' : 'amber',
        count: legalDue.length,
        title: `${legalDue.length} legal document${legalDue.length > 1 ? 's' : ''} to sign`,
        subtitle: 'Sign and upload them',
      })
    const siteFix = inst.records.filter(
      (r) =>
        r.frId === frId &&
        (r.status === 'Correction Requested' ||
          r.status === 'Rejected by Admin' ||
          r.status === 'Reopened' ||
          activePhotos(r).some((p) => p.review === 'Rejected')),
    )
    if (siteFix.length)
      out.push({
        key: 'sites',
        to: 'sites',
        tone: 'rose',
        count: siteFix.length,
        title: `${siteFix.length} site${siteFix.length > 1 ? 's' : ''} need correction`,
        subtitle: 'See the CRM remarks and update',
      })
    if (k.openFaults)
      out.push({
        key: 'complaints',
        to: 'complaints',
        tone: 'rose',
        count: k.openFaults,
        title: `${k.openFaults} open complaint${k.openFaults > 1 ? 's' : ''}`,
        subtitle: 'Track their status',
      })
    const unacked = circulars.filter((b) => b.ackRequired && !acks[b.id]).length
    if (unacked)
      out.push({
        key: 'circulars',
        to: 'broadcasts',
        tone: 'violet',
        count: unacked,
        title: `${unacked} circular${unacked > 1 ? 's' : ''} to acknowledge`,
        subtitle: 'Read and acknowledge',
      })
    return out
  }, [cbr, cl, frId, atmIds, eod.records, legal, inst.records, k.openFaults, circulars, acks])

  return { k, sites, lastPayout, overview, growth, recent: alerts.slice(0, 3), attention }
}
