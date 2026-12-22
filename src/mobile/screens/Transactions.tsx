// Transaction data for the franchise's own mapped sites: totals on top, ATM / period filters, one row per ATM-day.
// Same data as v1 (MobileTransactionsScreen). Client UAT 15.12.2026: the franchise also enters the day's card / UPI
// figures here ("Enter daily TXN", transactions/Entry.tsx); a CRM Executive verifies and corrects them on the web.
import { useMemo, useState } from 'react'
import { ArrowLeftRight, Building2, Eye, IndianRupee, Plus, ShieldCheck, TrendingDown, TrendingUp } from 'lucide-react'
import { useSites } from '@/data/network'
import { useTxnStore } from '@/data/txnData'
import { frNameOf } from '@/data/eodStore'
import { franchiseIdsWithSites, mobileFrStore, useMobileFr } from '@/modules/operations/eod/fmt'
import { fmtDate, useMobileUser, useMyScope } from '../data/mobileSession'
import { MButton, MEmpty, MField, MHero, MList, MPill, MRow, MScreen, MSegment, MSelect, MStat, inr } from '../ui'
import { useActionAccess, useView } from '../nav'
import { TxnDayEntry } from './transactions/Entry'

/** Signed-in franchise; admins previewing the app can switch franchise (same store as v1's franchise bar). */
function FranchiseStrip() {
  const user = useMobileUser()
  const { frId, franchise, sites } = useMyScope()
  const { sites: allSites } = useSites()
  const ids = useMemo(() => franchiseIdsWithSites(allSites).slice(0, 40), [allSites])
  if (user?.isPreview)
    return (
      <MField label="Franchise (admin preview)" htmlFor="tx-fr">
        <MSelect id="tx-fr" value={frId} onChange={(e) => mobileFrStore.set(e.target.value)}>
          {!ids.includes(frId) && frId ? (
            <option value={frId}>
              {frNameOf(frId)} · {frId}
            </option>
          ) : null}
          {ids.map((id) => (
            <option key={id} value={id}>
              {frNameOf(id)} · {id}
            </option>
          ))}
        </MSelect>
      </MField>
    )
  return (
    <MList>
      <MRow
        icon={Building2}
        tone="indigo"
        title={franchise?.name ?? frId}
        subtitle={`${frId} · ${sites.length} site${sites.length === 1 ? '' : 's'}`}
      />
    </MList>
  )
}

export default function Transactions() {
  const { view, open, close } = useView<'list' | 'new'>('list')
  // RBAC: the daily TXN entry = Transaction data · Create; legacy: always shown, as today
  const canCreate = useActionAccess()('ops.txn-data', 'Create', true)
  if (view === 'new' && canCreate) return <TxnDayEntry onDone={close} />
  return <TxnHistory onNew={canCreate ? () => open('new') : undefined} />
}

function TxnHistory({ onNew }: { onNew?: () => void }) {
  const frId = useMobileFr()
  const { records } = useTxnStore()
  const { sites } = useSites()
  const mySites = useMemo(() => sites.filter((s) => s.frId === frId), [sites, frId])
  const [siteId, setSiteId] = useState('')
  const [days, setDays] = useState<'7' | '15' | '30'>('7')
  const [now] = useState(() => Date.now())
  const mine = useMemo(() => {
    const ids = new Set(mySites.map((s) => s.siteId))
    const cutoff = new Date(now - Number(days) * 86400_000).toISOString().slice(0, 10)
    return records
      .filter((r) => ids.has(r.siteId) && (!siteId || r.siteId === siteId) && r.txnDate >= cutoff)
      .sort((a, b) => b.txnDate.localeCompare(a.txnDate) || a.atmId.localeCompare(b.atmId))
  }, [records, mySites, siteId, days, now])
  const totals = mine.reduce(
    (t, r) => ({ count: t.count + r.txnCount, amount: t.amount + r.amount, wd: t.wd + r.withdrawalCount, dp: t.dp + r.depositCount }),
    { count: 0, amount: 0, wd: 0, dp: 0 },
  )
  const provisional = mine.filter((r) => r.verification !== 'Verified').length

  return (
    <MScreen>
      <MHero
        tone="indigo"
        icon={ArrowLeftRight}
        eyebrow={`Last ${days} days${siteId ? ` · ${mySites.find((s) => s.siteId === siteId)?.atmId ?? siteId}` : ''}`}
        title={inr(totals.amount)}
        subtitle={`${totals.count.toLocaleString('en-IN')} transactions on your mapped sites`}
      >
        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-semibold">
          <ShieldCheck size={12} /> Verified by Dexter CRM
        </span>
      </MHero>

      {onNew ? (
        <MButton block icon={Plus} onClick={onNew}>
          Enter daily TXN
        </MButton>
      ) : null}

      <FranchiseStrip />

      <MField label="Choose Multi-Site" htmlFor="tx-atm">
        <MSelect id="tx-atm" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          <option value="">All my ATMs ({mySites.length})</option>
          {mySites.map((s) => (
            <option key={s.siteId} value={s.siteId}>
              {s.atmId}
            </option>
          ))}
        </MSelect>
      </MField>
      <MSegment
        value={days}
        onChange={setDays}
        options={[
          { value: '7', label: 'Last 7 days' },
          { value: '15', label: '15 days' },
          { value: '30', label: '30 days' },
        ]}
      />

      <div className="grid grid-cols-2 gap-2.5">
        <MStat label="Total TXNs" value={totals.count.toLocaleString('en-IN')} tone="indigo" icon={ArrowLeftRight} />
        <MStat label="Amount" value={inr(totals.amount)} tone="emerald" icon={IndianRupee} />
        <MStat label="Withdrawals" value={totals.wd.toLocaleString('en-IN')} tone="sky" icon={TrendingDown} />
        <MStat label="Deposits" value={totals.dp.toLocaleString('en-IN')} tone="teal" icon={TrendingUp} />
      </div>

      {mine.length ? (
        <section>
          <h3 className="mb-2 px-0.5 text-[13px] font-bold tracking-wide text-slate-500 uppercase">
            Day by day{provisional ? ` · ${provisional} provisional` : ''}
          </h3>
          <MList>
            {mine.map((r) => (
              <MRow
                key={r.id}
                title={
                  <>
                    {r.atmId} <span className="font-normal text-slate-500">· {fmtDate(r.txnDate)}</span>
                  </>
                }
                subtitle={
                  r.cardWithdrawalCount != null || r.upiWithdrawalCount != null
                    ? `Card ${r.cardWithdrawalCount ?? 0} / UPI ${r.upiWithdrawalCount ?? 0} cash · ${r.depositCount} deposits · ${r.nonFinancialCount ?? 0} non cash`
                    : `Total TXNs ${r.txnCount.toLocaleString('en-IN')} · ${r.withdrawalCount} withdrawals / ${r.depositCount} deposits`
                }
                right={
                  <span className="flex flex-col items-end gap-1">
                    <span className="text-[14px] font-bold text-slate-900 tabular-nums">{inr(r.amount)}</span>
                    <MPill tone={r.verification === 'Verified' ? 'emerald' : 'amber'}>
                      {r.verification === 'Verified' ? 'Verified' : 'Provisional'}
                    </MPill>
                  </span>
                }
              />
            ))}
          </MList>
        </section>
      ) : (
        <MEmpty
          icon={ArrowLeftRight}
          title="No transaction data for this period"
          text="Pick a longer period or another ATM, or enter the day's figures with Enter daily TXN."
        />
      )}

      <p className="flex items-center gap-1.5 px-0.5 text-[12px] text-slate-500">
        <Eye size={13} /> Saved entries are verified by your CRM executive. Contact them for corrections.
      </p>
    </MScreen>
  )
}
