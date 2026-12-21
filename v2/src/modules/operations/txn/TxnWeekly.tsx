// client 13.12.2026: Sumit's "TXNs Data History - Weekly Report" (frontend-main TxnDataList.tsx): pick a week and an
// ATM / site / model / FR name; each ATM shows the 11 particulars as rows and the 7 days of the week as columns.
// Built from the daily transaction records (one record per ATM per day).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { TXN_SPLIT, type TxnRecord } from '@/data/txnData'
import { resolveSite } from '@/lib/siteRef'
import { Button, EmptyState, Input, Pagination, Select } from '~/ds/ui'
import { inr, onSelect } from '../shared'

const DAY = 86400_000
const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * DAY).toISOString().slice(0, 10)
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
const weekday = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' })

/** Sumit's 11 particulars, in his order. */
// client UAT 15.12.2026: the same 17 particulars, in the same order, as the TXN Data entry table
const num = (v: number | undefined) => (v === undefined ? '' : String(v))
const amt = (v: number | undefined) => (v === undefined ? '' : inr(v))
const PARTICULARS: { label: string; value: (r: TxnRecord) => string }[] = [
  { label: 'Total Card & UPI Cash Count', value: (r) => String(r.withdrawalCount) },
  { label: 'Total Card & UPI Deposit Count', value: (r) => String(r.depositCount) },
  { label: 'Total Card & UPI Non Cash Count', value: (r) => String(r.nonFinancialCount ?? Math.max(0, r.txnCount - r.withdrawalCount - r.depositCount)) },
  { label: 'Total Card & UPI Amt Dispensed', value: (r) => inr(r.amount) },
  { label: 'Total Card & UPI Amt Deposit', value: (r) => amt(r.depositAmount) },
  ...TXN_SPLIT.map((x) => ({ label: x.label, value: (r: TxnRecord) => (x.money ? amt(r[x.key]) : num(r[x.key])) })),
  { label: 'Issued Indent / Settlement', value: (r) => amt(r.issuedIndent) },
  { label: 'Revised Indent', value: (r) => amt(r.revisedIndent) },
  { label: 'Withdrawal Amount', value: (r) => amt(r.withdrawalAmount) },
  { label: 'Loaded Amount', value: (r) => amt(r.loadedAmount) },
]

export default function TxnWeekly({ records }: { records: TxnRecord[] }) {
  const navigate = useNavigate()
  const latest = useMemo(() => records.reduce((m, r) => (r.txnDate > m ? r.txnDate : m), ''), [records])
  const [ws, setWs] = useState('')
  const start = ws || (latest ? addDays(latest, -6) : '')
  const days = start ? Array.from({ length: 7 }, (_, i) => addDays(start, i)) : []
  const [site, setSite] = useState('')
  const [atm, setAtm] = useState('')
  const [model, setModel] = useState('')
  const [fr, setFr] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const inWeek = useMemo(() => records.filter((r) => days.length && r.txnDate >= days[0] && r.txnDate <= days[6]), [records, start]) // eslint-disable-line react-hooks/exhaustive-deps
  const modelOf = (r: TxnRecord) => {
    const s = resolveSite(r.atmId)
    return s?.modelNo || s?.machineType || ''
  }
  const opts = (f: (r: TxnRecord) => string) => [...new Set(inWeek.map(f).filter(Boolean))].sort()
  const atms = useMemo(() => {
    const by = new Map<string, TxnRecord[]>()
    for (const r of inWeek) {
      if ((site && r.siteId !== site) || (atm && r.atmId !== atm) || (fr && r.franchiseName !== fr) || (model && modelOf(r) !== model)) continue
      by.set(r.atmId, [...(by.get(r.atmId) ?? []), r])
    }
    return [...by.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [inWeek, site, atm, fr, model]) // eslint-disable-line react-hooks/exhaustive-deps
  const shown = atms.slice((page - 1) * limit, page * limit)
  const reset = () => {
    setWs('')
    setSite('')
    setAtm('')
    setModel('')
    setFr('')
    setPage(1)
  }
  const th = 'border-r border-white/20 px-3 py-2 whitespace-nowrap'
  const td = 'border-r border-line px-3 py-2 whitespace-nowrap'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-end gap-2 border-b border-line px-3 py-2 text-label [&>label]:min-w-[8rem] [&>label]:flex-1">
        <label className="grid gap-1">
          <span className="font-medium text-muted">Week Start Date</span>
          <Input type="date" value={start} onChange={onSelect((v) => (setWs(v), setPage(1)))} />
        </label>
        <label className="grid gap-1">
          <span className="font-medium text-muted">Week End Date</span>
          <Input type="date" value={days[6] ?? ''} readOnly />
        </label>
        {(
          [
            ['Site ID', site, setSite, opts((r) => r.siteId)],
            ['ATM ID', atm, setAtm, opts((r) => r.atmId)],
            ['Model', model, setModel, opts(modelOf)],
            ['FR Name', fr, setFr, opts((r) => r.franchiseName)],
          ] as [string, string, (v: string) => void, string[]][]
        ).map(([label, v, set, list]) => (
          <label key={label} className="grid gap-1">
            <span className="font-medium text-muted">{label}</span>
            <Select value={v} onChange={onSelect((x) => (set(x), setPage(1)))} aria-label={label}>
              <option value="">All</option>
              {list.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </label>
        ))}
        <Button size="sm" variant="edit-outline" icon="x" className="!flex-none" onClick={reset}>
          Reset
        </Button>
      </div>
      <p className="shrink-0 border-b border-line bg-sunken/40 px-3 py-1.5 text-label font-semibold text-ink">
        TXNs Data History - Weekly Report{days.length ? ` (${dm(days[0])} - ${dm(days[6])})` : ''}
      </p>
      {!shown.length ? (
        <EmptyState icon="database" title="No transaction records for this week" description="Pick another week or clear the filters." />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[1000px] border-collapse text-label">
            <thead className="sticky top-0 z-10 bg-brand-700 text-white">
              <tr>
                <th className={`${th} w-12 text-center`}>S.N.</th>
                <th className={th}>ATM ID</th>
                <th className={`${th} text-left`}>FR Name</th>
                <th className={`${th} text-left`}>Particulars</th>
                {days.map((d) => (
                  <th key={d} className={`${th} text-center`}>
                    <span className="block">{dm(d)}</span>
                    <span className="block text-caption font-normal opacity-80">{weekday(d)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(([atmId, recs], ai) => {
                const byDay = new Map(recs.map((r) => [r.txnDate, r]))
                return PARTICULARS.map((p, pi) => (
                  <tr key={`${atmId}-${pi}`} className={`border-b border-line ${pi === PARTICULARS.length - 1 ? 'border-b-2 border-b-line-strong' : ''}`}>
                    {pi === 0 ? (
                      <>
                        <td rowSpan={PARTICULARS.length} className={`${td} text-center align-top text-muted tabular-nums`}>{(page - 1) * limit + ai + 1}</td>
                        <td rowSpan={PARTICULARS.length} className={`${td} align-top`}>
                          <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => navigate(`/operations/transaction-data?tab=records&q=${encodeURIComponent(atmId)}`)}>
                            {atmId}
                          </button>
                        </td>
                        <td rowSpan={PARTICULARS.length} className={`${td} align-top`}>{recs[0].franchiseName}</td>
                      </>
                    ) : null}
                    <td className={`${td} bg-sunken/40 font-medium text-ink`}>{p.label}</td>
                    {days.map((d) => {
                      const r = byDay.get(d)
                      const v = r ? p.value(r) : ''
                      return (
                        <td key={d} className={`${td} text-center tabular-nums`}>
                          {v || <span className="text-subtle">—</span>}
                        </td>
                      )
                    })}
                  </tr>
                ))
              })}
            </tbody>
          </table>
        </div>
      )}
      {atms.length ? <Pagination page={page} limit={limit} total={atms.length} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} /> : null}
    </div>
  )
}
