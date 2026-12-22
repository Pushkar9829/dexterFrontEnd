import { get } from '@/lib/api'
import { CRISP_SCOPE, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Input, StatCard } from '@/ds/ui'
import { useApi, type Page } from '@/lib/useApi'
import { inr, type InputEv } from '../lib'
import { SEGMENT_LABEL, SEGMENTS, type Claim, type Segment } from './expenseTypes'

// Current Expenses › Overview, from real data only: claim counts from GET /hrms/expenses (total of a one-row page per
// status) and amounts from GET /hrms/expenses/summary (all claims, and Approved claims). Approvers see every claim,
// others their own (server rule). An optional month narrows both.

export type Head = { head: string; officePaise: number; fieldPaise: number; otherPaise: number; totalPaise: number; claims: number }
type Summary = { heads: Head[]; totalPaise: number }

/** yyyy-mm → first and last day, for the summary's from / to (claim raised date). */
export const monthRange = (m: string) => {
  if (!m) return {}
  const [y, mo] = m.split('-').map(Number)
  const last = new Date(Date.UTC(y!, mo!, 0)).getUTCDate()
  return { from: `${m}-01`, to: `${m}-${String(last).padStart(2, '0')}` }
}

const SEG_STROKE: Record<Segment, string> = { Office: 'stroke-sky-500', Field: 'stroke-teal-500', Other: 'stroke-violet-500' }
const SEG_DOT: Record<Segment, string> = { Office: 'bg-sky-500', Field: 'bg-teal-500', Other: 'bg-violet-500' }

export default function ExpenseOverview({
  refresh,
  month,
  mine,
  onMonth,
  onOpen,
}: {
  refresh: number
  month: string
  mine: boolean
  onMonth: (m: string) => void
  onOpen: (next: Record<string, string>) => void
}) {
  const base = { month: month || undefined, mine: mine ? 'true' : undefined, limit: 1 }
  const range = monthRange(month)
  const data = useApi(async () => {
    const count = (status?: string) => get<Page<Claim>>('/hrms/expenses', { ...base, status }).then((p) => p.total)
    const sum = (status?: string) => get<Summary>('/hrms/expenses/summary', { ...range, status, mine: base.mine })
    const [total, approved, pending, rejected, all, approvedSum] = await Promise.all([
      count(),
      count('Approved'),
      count('Pending'),
      count('Rejected'),
      sum(),
      sum('Approved'),
    ])
    return { total, approved, pending, rejected, all, approvedSum }
  }, [month, mine, refresh])
  const d = data.data
  const segTotals = SEGMENTS.map((s) => ({
    s,
    paise: (d?.all.heads ?? []).reduce((a, h) => a + (s === 'Office' ? h.officePaise : s === 'Field' ? h.fieldPaise : h.otherPaise), 0),
  }))
  const grand = d?.all.totalPaise ?? 0
  const top = (d?.all.heads ?? []).slice(0, 8)
  const topSum = top.reduce((a, h) => a + h.totalPaise, 0)
  const pct = (p: number) => (grand ? `${Math.round((p / grand) * 1000) / 10}%` : '0%')

  // donut: three arcs on a 2πr track
  const R = 52
  const C = 2 * Math.PI * R
  let offset = 0

  return (
    // 19.12.2026 (design system): crisp cards; the month picker sits in its own bar card
    <div className={`scrollbar-thin flex min-h-0 flex-1 flex-col gap-3 overflow-auto pb-1 ${CRISP_SCOPE}`}>
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-[14px] border border-[#cdd5e1] bg-paper px-4 py-2.5 shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)]">
        <span className="flex items-center gap-1.5 text-body text-muted">
          Month
          <Input type="month" className="w-40!" value={month} onChange={(e: InputEv) => onMonth(e.target.value)} aria-label="Month" />
        </span>
        {month ? (
          <Button variant="secondary" size="sm" icon="x" onClick={() => onMonth('')}>
            All months
          </Button>
        ) : (
          <span className="text-label text-muted">All months</span>
        )}
        <span className="ml-auto text-label text-muted">{mine ? 'Your claims' : 'Claims you can see'} · amounts are claimed amounts</span>
      </div>
      {data.error && !d ? (
        <Card>
          <ErrorState message={data.error} onRetry={data.reload} />
        </Card>
      ) : (
        <>
          <div className="grid shrink-0 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Total claims" value={d?.total} icon="fileText" tone="brand" loading={!d} />
            <StatCard label="Approved claims" value={d?.approved} icon="checkCircle" tone="success" loading={!d} />
            <StatCard label="Awaiting approval" value={d?.pending} icon="clock" tone="warning" loading={!d} />
            <StatCard label="Total claim amount" value={d ? inr(d.all.totalPaise) : undefined} icon="wallet" tone="violet" loading={!d} />
            <StatCard
              label="Approved amount"
              value={d ? inr(d.approvedSum.totalPaise) : undefined}
              icon="banknote"
              tone="teal"
              loading={!d}
              hint="Payment is tracked in Finance › HR payments"
            />
            <StatCard label="Rejected" value={d?.rejected} icon="alertCircle" tone="neutral" loading={!d} />
          </div>
          <div className="grid shrink-0 gap-3 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Card>
              <CardHeader title={month ? 'Amount by claim type (month)' : 'Amount by claim type'} icon="chart" />
              <div className="flex flex-col items-center gap-4 px-4 py-4 sm:flex-row">
                <svg viewBox="0 0 140 140" className="h-40 w-40 shrink-0 -rotate-90" role="img" aria-label="Claim amount by type">
                  <circle cx="70" cy="70" r={R} fill="none" strokeWidth="18" className="stroke-sunken" />
                  {grand
                    ? segTotals.map(({ s, paise }) => {
                        const len = (paise / grand) * C
                        const el = (
                          <circle
                            key={s}
                            cx="70"
                            cy="70"
                            r={R}
                            fill="none"
                            strokeWidth="18"
                            className={SEG_STROKE[s]}
                            strokeDasharray={`${len} ${C - len}`}
                            strokeDashoffset={-offset}
                          />
                        )
                        offset += len
                        return el
                      })
                    : null}
                </svg>
                <ul className="w-full flex-1 divide-y divide-line text-body">
                  {segTotals.map(({ s, paise }) => (
                    <li key={s} className="flex items-center gap-2 py-2">
                      <span className={`h-3 w-3 shrink-0 rounded-sm ${SEG_DOT[s]}`} />
                      <button
                        type="button"
                        className="text-left text-ink hover:text-brand-700"
                        onClick={() => onOpen({ view: '', segment: s, status: 'all' })}
                      >
                        {SEGMENT_LABEL[s]}
                      </button>
                      <span className="ml-auto w-14 shrink-0 text-right text-muted tabular-nums">{pct(paise)}</span>
                      <span className="w-20 shrink-0 text-right font-medium text-ink tabular-nums">{inr(paise)}</span>
                    </li>
                  ))}
                  <li className="flex items-center gap-2 py-2 font-semibold text-ink">
                    Total<span className="ml-auto tabular-nums">{inr(grand)}</span>
                  </li>
                </ul>
              </div>
            </Card>
            <Card className="overflow-hidden">
              <CardHeader
                title="Top 8 expense heads"
                icon="list"
                action={
                  <Button size="sm" variant="brand-outline" icon="list" onClick={() => onOpen({ view: 'summary' })}>
                    View all ({d?.all.heads.length ?? 0})
                  </Button>
                }
              />
              <DataTable
                loading={!d && data.loading}
                rows={top}
                rowKey={(h: Head) => h.head}
                minWidth={520}
                empty={<EmptyState icon="chart" title="No claims yet" description="Heads appear once claims are raised." />}
                columns={[
                  { key: 'n', header: '#', cell: (h: Head) => <span className="text-muted tabular-nums">{top.indexOf(h) + 1}</span> },
                  { key: 'h', header: 'Expense Head Name', cell: (h: Head) => <span className="font-medium text-ink">{h.head}</span> },
                  {
                    key: 'c',
                    header: 'No. of Claims',
                    align: 'right',
                    cell: (h: Head) => <span className="tabular-nums">{h.claims}</span>,
                  },
                  {
                    key: 'a',
                    header: 'Amount',
                    align: 'right',
                    cell: (h: Head) => <span className="font-medium tabular-nums">{inr(h.totalPaise)}</span>,
                  },
                  {
                    key: 'p',
                    header: '% of total',
                    align: 'right',
                    cell: (h: Head) => <span className="tabular-nums">{pct(h.totalPaise)}</span>,
                  },
                ]}
              />
              {top.length ? (
                <p className="flex justify-between border-t border-line px-4 py-2 text-label text-muted">
                  <span>
                    Top {top.length} heads are {pct(topSum)} of the total
                  </span>
                  <span className="font-medium text-ink tabular-nums">Combined {inr(topSum)}</span>
                </p>
              ) : null}
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
