// Read-only selectors shared by the ATM-operations screens. Same stores and filters as the v1 screens.
import { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { cbrMaster, dailyForSite, reconcile, amountOf, type CashRecord } from '@/data/cbr'
import { SITES } from '@/data/cbrSites'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { useSites } from '@/data/network'
import { useEod, crmEodSites, dispenserEodSites, type EodRecord } from '@/data/eodStore'
import { useMobileFr } from '@/modules/operations/eod/fmt'
import { indentConfirmStore } from '@/mobile/data/mobileFeeds'
import { apiEnabled } from '@/lib/api'
import { fmtDate, useMyScope } from '@/mobile/data/mobileSession'
import { useMobileNav } from '@/mobile/nav'
import { todayIso } from '@/lib/format'

/** v1 CBR screen: the franchise's FFM sites then SF sites (ATM picker list). */
export function useCashSites() {
  const sites = useSites()
  const frId = useMobileFr()
  return useMemo(() => {
    const ffm = sites.sites.filter((s) => s.frId === frId && s.siteType === 'FFM')
    const sf = sites.sites.filter((s) => s.frId === frId && s.siteType === 'SF')
    return [...ffm, ...sf]
  }, [sites, frId])
}

/** All CBR + Cash Loading records of this franchise (v1 "My submissions" scope: frId or one of its ATMs), newest first. */
export function useMyCashRecords() {
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const { frId, atmIds } = useMyScope()
  return useMemo(
    () =>
      [...cbr, ...cl]
        .filter((r) => r.frId === frId || atmIds.has(r.atmId))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)),
    [cbr, cl, frId, atmIds],
  )
}

/** Status word shown for a cash record (v1: locked → "Approved · Locked"). */
export const cashStatus = (r: CashRecord) => (r.locked ? 'Approved · Locked' : r.status)

/** v1 Indent confirmation list: not Draft / Rejected, with a daily indent, newest first. */
export function useIndentRecords() {
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const { frId, atmIds } = useMyScope()
  const local = indentConfirmStore.use()
  const records = useMemo(
    () =>
      [...cbr, ...cl]
        .filter((r) => (r.frId === frId || atmIds.has(r.atmId)) && r.status !== 'Draft' && r.status !== 'Rejected' && r.dailyIndent > 0)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [cbr, cl, frId, atmIds],
  )
  // live: the confirmation is on the record itself, so every device and the CRM see the same
  const confirms = useMemo<Record<string, { at: string; by: string }>>(
    () => (apiEnabled ? Object.fromEntries(records.flatMap((r) => (r.indentConfirmation ? [[r.id, r.indentConfirmation]] : []))) : local),
    [records, local],
  )
  return { records, confirms }
}

/** v1 Cash balance: Full-Funding CBR sites of this franchise and the latest day with a closing or switch count. */
export function useCashBalanceSites() {
  const { siteIds, sites } = useMyScope()
  const cbrSites = useMemo(() => SITES.filter((x) => siteIds.has(x.siteId)), [siteIds])
  return { cbrSites, mappedCount: sites.length }
}
export function latestBalance(siteId: string) {
  const days = dailyForSite(siteId).filter((d) => amountOf(d.groups.closing) > 0 || amountOf(d.groups.switch) > 0)
  const latest = days[days.length - 1]
  const rec = latest ? reconcile(latest) : undefined
  const switchCash = rec?.expected ?? 0
  const physicalCash = rec?.closing ?? 0
  return {
    switchCash,
    physicalCash,
    switchCounter: latest ? amountOf(latest.groups.switch) : 0,
    diff: physicalCash - switchCash,
    lastChecked: latest ? `${fmtDate(latest.date)}${latest.eodTime ? `, ${latest.eodTime}` : ''}` : '—',
  }
}

/** EOD stages where the franchise has to do something next (see modules/operations/eod/flow `nextActionOf`). */
export const FRANCHISE_EOD_STAGES: EodRecord['stage'][] = ['Returned for Correction', 'Docket Generated', 'OTC Generated', 'Vault Opened']
export const needsMe = (r: EodRecord) =>
  FRANCHISE_EOD_STAGES.includes(r.stage) && !(r.stage === 'Vault Opened' && r.events.some((e) => !e.verifiedBy))

/** What is due today for the Operations dashboard. */
export function useTodayDue() {
  const today = todayIso()
  const frId = useMobileFr()
  const { sites } = useSites()
  const { records: eods, history } = useEod()
  const cashSites = useCashSites()
  const cash = useMyCashRecords()
  const { records: indents, confirms } = useIndentRecords()
  return useMemo(() => {
    const doneToday = new Set(cash.filter((r) => r.date === today && r.status !== 'Rejected').map((r) => r.atmId))
    const cbrDue = cashSites.filter((s) => !doneToday.has(s.atmId))
    const cbrReturned = cash.filter((r) => r.status === 'Returned for Correction')
    const eodAction = eods.filter((r) => r.frId === frId && needsMe(r))
    const ncrDue = dispenserEodSites(sites).filter((s) => s.frId === frId && !history.some((h) => h.refId === `${s.atmId}|${today}`))
    const crmSites = crmEodSites(sites).filter((s) => s.frId === frId)
    const indentDue = indents.filter((r) => !confirms[r.id])
    return { today, cashSites, cbrDue, cbrReturned, eodAction, ncrDue, crmSites, indentDue }
  }, [today, frId, sites, eods, history, cashSites, cash, indents, confirms])
}

/** Guided-form step kept in the URL (?step=n), so the phone's Back goes to the previous step. */
export function useStep(count: number) {
  const { params, setParams } = useMobileNav()
  const navigate = useNavigate()
  const { state } = useLocation()
  const step = Math.min(count - 1, Math.max(0, Number(params.get('step')) || 0))
  return {
    step,
    next: () => setParams({ step: step + 1 }, { push: true }),
    prev: () => ((state as { inApp?: boolean } | null)?.inApp ? navigate(-1) : setParams({ step: step - 1 || null })),
    /** Leave the whole guided form (all its steps) back to the list. */
    exit: () => ((state as { inApp?: boolean } | null)?.inApp ? navigate(-(step + 1)) : setParams({ view: null, id: null, step: null })),
  }
}
