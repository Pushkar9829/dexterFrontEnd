// DMS report (client UAT 16.12.2026): read-only view of the DMS database for the franchise's own ATMs — pick the report
// month, see each ATM's daily rows (the same columns as the "Franchisee ATM Report for the Month" e-mail) and totals.
// API: GET /my/dms?month=YYYY-MM (own franchise's sites only). Report month: a Trans Date runs 11:00 PM → 11:00 PM, so
// the last day of the previous month is part of this month's report.
import { Fragment, useState } from 'react'
import { Database } from 'lucide-react'
import { apiEnabled, get } from '@/lib/api'
import { fmtDate } from '../data/mobileSession'
import { useApi } from '@/lib/useApi'
import { MBanner, MCard, MEmpty, MField, MHero, MScreen, MSection, MSelect, MSkeleton } from '../ui'
import { FranchiseBar } from './ops/parts'
import { MONTHS_LONG } from '@/lib/format'

type Money =
  | 'dispensePaise'
  | 'icdPaise'
  | 'reconSwitchPaise'
  | 'disputePaise'
  | 'refundPaise'
  | 'indentIssuedPaise'
  | 'indentWithdrawnPaise'
  | 'cashBalancePaise'
// 17.12.2026: CRM machines have no Deposit TXN (ICD) figures — the server sends them as null and they are not shown
type Row = { atmId: string; transDate: string; indentIssuedDate: string } & Record<Money, number | null>
type Totals = Record<Money, number | null> & { days: number }
type Res = {
  month: string
  monthLabel: string
  atms: { atmId: string; siteId: string; siteType: string; machine?: 'CRM' | 'ATM'; location: string; rows: Row[]; totals: Totals }[]
  totals: Totals
  months: string[]
}

const label = (m: string) => `${MONTHS_LONG[Number(m.slice(5, 7)) - 1] ?? ''} ${m.slice(0, 4)}`
const istMonth = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 7)
const shift = (m: string, d: number) =>
  new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + d, 1)).toISOString().slice(0, 7)
const rs = (p?: number | null) => {
  const n = (p ?? 0) / 100
  return `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}
const FIELDS: { k: Money; label: string }[] = [
  { k: 'dispensePaise', label: 'Actual ATM Dispense' },
  { k: 'icdPaise', label: 'Customer Deposit (ICD)' },
  { k: 'reconSwitchPaise', label: 'Recon Switch Issue' },
  { k: 'disputePaise', label: 'Customer Dispute' },
  { k: 'refundPaise', label: 'Refund Amount' },
  { k: 'indentIssuedPaise', label: 'Indent Issued' },
  { k: 'indentWithdrawnPaise', label: 'Indent Withdrawn' },
  { k: 'cashBalancePaise', label: 'Cash Balance as On 11:00 PM' },
]

export default function DmsReport() {
  const [month, setMonth] = useState(istMonth())
  const q = useApi(() => (apiEnabled ? get<Res>('/my/dms', { month }) : Promise.resolve(null)), [month])
  const d = q.data
  const choices = [...new Set([istMonth(), shift(istMonth(), -1), shift(istMonth(), -2), ...(d?.months ?? []), month])].sort().reverse()
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="indigo"
        icon={Database}
        eyebrow="DMS database"
        title="DMS report"
        subtitle="Daily dispense, customer deposit, disputes, indents and 11:00 PM cash balance of your ATMs."
      />
      <MField label="Month" htmlFor="dms-month">
        <MSelect id="dms-month" value={month} onChange={(e) => setMonth(e.target.value)}>
          {choices.map((m) => (
            <option key={m} value={m}>
              {label(m)}
            </option>
          ))}
        </MSelect>
      </MField>
      {!apiEnabled ? (
        <MBanner tone="info" title="Live app only">
          The DMS report is read from the Dexter server. This demo build has no server connection.
        </MBanner>
      ) : q.loading && !d ? (
        <MSkeleton />
      ) : q.error ? (
        <MBanner tone="error">{q.error}</MBanner>
      ) : !d?.atms.length ? (
        <MEmpty
          icon={Database}
          title={`No DMS rows for ${label(month)}`}
          text="Dexter adds the DMS figures of your ATMs after the month's settlement."
        />
      ) : (
        <>
          {d.atms.length > 1 ? (
            <MSection title={`All ATMs · ${label(month)}`}>
              <Totals t={d.totals} />
            </MSection>
          ) : null}
          {d.atms.map((a) => (
            <MSection key={a.atmId} title={`${a.atmId}${a.location ? ` · ${a.location}` : ''}`}>
              <p className="mb-2 px-0.5 text-[12px] text-slate-500">
                {[a.siteId, a.siteType, a.machine].filter(Boolean).join(' · ')}
                {a.machine === 'CRM' ? ' · Deposit TXN is excluded for CRM machines' : ''}
              </p>
              <Totals t={a.totals} />
              <div className="mt-2 space-y-2">
                {a.rows.map((r) => (
                  <MCard key={r.transDate} className="p-3">
                    <div className="mb-1.5 flex items-center justify-between text-[13px]">
                      <span className="text-slate-500">Trans Date</span>
                      <span className="font-bold text-slate-900">{fmtDate(r.transDate)}</span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
                      {FIELDS.filter((f) => r[f.k] !== null).map((f) => (
                        <Fragment key={f.k}>
                          {f.k === 'indentIssuedPaise' ? (
                            <div className="flex justify-between gap-2">
                              <dt className="text-slate-500">Indent Issued Date</dt>
                              <dd className="font-semibold text-slate-900">{r.indentIssuedDate ? fmtDate(r.indentIssuedDate) : '—'}</dd>
                            </div>
                          ) : null}
                          <div className="flex justify-between gap-2">
                            <dt className="text-slate-500">{f.label}</dt>
                            <dd className={`font-semibold tabular-nums ${(r[f.k] ?? 0) < 0 ? 'text-rose-600' : 'text-slate-900'}`}>
                              {rs(r[f.k])}
                            </dd>
                          </div>
                        </Fragment>
                      ))}
                    </dl>
                  </MCard>
                ))}
              </div>
            </MSection>
          ))}
          <MBanner tone="info" title="Questions?">
            Recon Switch Issue / Dispense / ICD (Deposit): speak with the Settlement Team. Indent Issued / Indent Withdrawn / Cash Balance
            as on 11:00 PM: speak with the Funding Team.
          </MBanner>
        </>
      )}
    </MScreen>
  )
}

function Totals({ t }: { t: Totals }) {
  return (
    <MCard className="p-3">
      <p className="mb-1.5 text-[12px] font-semibold text-slate-600">
        Totals · {t.days} day{t.days === 1 ? '' : 's'}
      </p>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12px]">
        {FIELDS.filter((f) => t[f.k] !== null).map((f) => (
          <div key={f.k} className="flex justify-between gap-2">
            <dt className="text-slate-500">{f.label}</dt>
            <dd className={`font-semibold tabular-nums ${(t[f.k] ?? 0) < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{rs(t[f.k])}</dd>
          </div>
        ))}
      </dl>
    </MCard>
  )
}
