// BM site P&L detail dialog (v2 of the current SiteActionsModal): site details, business payout, expense
// breakdown, uploaded bills, payment history, P&L calculation, rule-based analysis and the month-by-month trend;
// Export PDF (print) and Export Excel (CSV). Read-only.
import { useMemo } from 'react'
import { useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { EXPENSE_HEADS, PNL_TONE, bmPnl, fromPaise, inrP, monthLabel, sumP, useBusiness, type ExpenseHead } from '@/data/payout'
import { EXPENSE_TONE, effectiveStatus, useBmLocal } from './business/bmStore'
import type { PnlRow } from './business/pnlModel'
import { Alert, Badge, Button, Modal } from '@/ds/ui'
import { BarChart, Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { dateOnly, dateTime, inr } from './shared'
import { Kv } from './table'
import { Table } from '@/ds/Table'

const TONE: Record<string, 'success' | 'danger' | 'warning' | 'neutral' | 'info'> = {
  green: 'success',
  red: 'danger',
  amber: 'warning',
  gray: 'neutral',
  blue: 'info',
}
export const PnlBadge = ({ status }: { status: string }) => (
  <Badge tone={TONE[PNL_TONE[status]] ?? 'neutral'} dot>
    {status}
  </Badge>
)
export const ExpBadge = ({ status }: { status: string }) => (
  <Badge tone={TONE[EXPENSE_TONE[status]] ?? 'neutral'} dot>
    {status}
  </Badge>
)

type Tab = 'details' | 'payout' | 'expenses' | 'bills' | 'payments' | 'calc' | 'ai' | 'trend'
const TABS: { value: Tab; label: string }[] = [
  { value: 'details', label: 'Site details' },
  { value: 'payout', label: 'Business payout' },
  { value: 'expenses', label: 'Expense breakdown' },
  { value: 'bills', label: 'Uploaded bills' },
  { value: 'payments', label: 'Payment history' },
  { value: 'calc', label: 'P&L calculation' },
  { value: 'ai', label: 'AI analysis' },
  { value: 'trend', label: 'Historical trend' },
]

export function SiteDetail({ row, month, onClose }: { row: PnlRow; month: string; onClose: () => void }) {
  const b = useBusiness()
  const local = useBmLocal()
  const [tab, setTab] = useState<Tab>('details')
  const { site, pnl, pay, expenses } = row
  const cat = b.bmCategories.find((c) => c.code === site.category)

  const trend = useMemo(() => {
    const months = [
      ...new Set([
        ...b.bmPayouts.filter((p) => p.atmId === site.atmId).map((p) => p.month),
        ...b.expenses.filter((e) => e.atmId === site.atmId).map((e) => e.month),
      ]),
    ].sort()
    return months.map((m) => {
      const p = bmPnl(b, site.atmId, m)
      return {
        month: monthLabel(m),
        m,
        received: p.received,
        expenses: p.total,
        net: p.net,
        electricity: p.heads['Electricity Bill'],
        status: p.status,
      }
    })
  }, [b, site.atmId])

  const bills = useMemo(() => {
    const fromExpenses = expenses
      .filter((e) => e.document)
      .map((e) => ({ name: e.document as string, src: `${e.head} · ${e.invoiceNo ?? ''}` }))
    const fromSubs = local.submissions
      .filter((s) => s.atmId === site.atmId && s.month === month)
      .flatMap((s) => s.bills.map((x) => ({ name: x.name, src: `Bill upload · ${dateTime(s.submittedAt)}` })))
    return [...fromExpenses, ...fromSubs]
  }, [expenses, local.submissions, site.atmId, month])

  const insights = useMemo(() => {
    const out: { tone: 'red' | 'amber' | 'green' | 'blue'; text: string }[] = []
    const live = expenses.filter((e) => e.status !== 'Rejected')
    if (pnl.status === 'Loss Making')
      out.push({ tone: 'red', text: `Loss making this month: net ${inrP(pnl.net)} (${pnl.margin}% margin).` })
    if (pnl.missing.length)
      out.push({
        tone: 'amber',
        text: `Missing mandatory expense(s): ${pnl.missing.join(', ')} — site cannot be marked reconciled or profitable.`,
      })
    const rents = live.filter((e) => e.head === 'Rent')
    if (rents.length > 1) out.push({ tone: 'red', text: `Possible duplicate rent: ${rents.length} rent entries in ${monthLabel(month)}.` })
    if (pay && pay.rentDeductedAtSource > 0 && rents.length)
      out.push({
        tone: 'amber',
        text: 'Rent was deducted at source and a rent expense is also recorded — excluded from P&L; check for double payment.',
      })
    const idx = trend.findIndex((t) => t.m === month)
    if (idx > 0) {
      const prev = trend[idx - 1].electricity
      const cur = trend[idx].electricity
      if (prev > 0 && cur > prev * 1.4)
        out.push({
          tone: 'amber',
          text: `Electricity bill up ${Math.round(((cur - prev) / prev) * 100)}% vs previous month (${inrP(prev, 0)} → ${inrP(cur, 0)}).`,
        })
    }
    if (pnl.received && pnl.total > pnl.received * 0.8)
      out.push({
        tone: 'amber',
        text: `Expense ratio ${Math.round((pnl.total / pnl.received) * 100)}% of payout — recommend investigation of high expenses.`,
      })
    const ps = pnl.heads['Partner Share']
    if (ps > 0 && cat && (cat.partnerShareRule === 'None' || !cat.expenseRules.includes('Partner Share')))
      out.push({ tone: 'red', text: `Partner share ${inrP(ps, 0)} recorded but category ${cat.code} has no partner share rule.` })
    const nets = trend.slice(-3).map((t) => t.net)
    if (nets.length === 3 && nets[0] > nets[1] && nets[1] > nets[2])
      out.push({ tone: 'amber', text: 'Net profit has declined for three consecutive months — loss risk.' })
    if (!out.length) out.push({ tone: 'green', text: 'No anomalies detected for this site and month.' })
    return out
  }, [expenses, pnl, pay, trend, month, cat])

  const exportCsv = () =>
    downloadCsv(
      `bm_site_${site.atmId}_${month}`,
      ['Line', 'Amount (₹)'],
      [
        ['ATM ID', site.atmId],
        ['Site ID', site.siteId],
        ['Month', month],
        ['Business payout received', String(fromPaise(pnl.received))],
        ...EXPENSE_HEADS.map((h) => [h, String(fromPaise(pnl.heads[h]))]),
        ['Total expenses', String(fromPaise(pnl.total))],
        ['Net profit / loss', String(fromPaise(pnl.net))],
        ['Status', pnl.status],
      ],
    )

  return (
    <Modal
      title={`${site.atmId} · ${site.siteId}`}
      description={`${site.code} · ${monthLabel(month)} · ${site.mf}`}
      onClose={onClose}
      size="2xl"
      footer={
        <>
          <Button variant="secondary" icon="printer" onClick={() => window.print()}>
            Export PDF
          </Button>
          <Button variant="secondary" icon="download" onClick={exportCsv}>
            Export Excel
          </Button>
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div className="mb-2 flex items-center gap-2">
        <PnlBadge status={pnl.status} />
        <Badge tone="brand">Business Model</Badge>
      </div>
      <Tabs chips tabs={TABS} value={tab} onChange={(t: Tab) => setTab(t)} />
      <div className="scrollbar-thin max-h-[50vh] min-h-[240px] overflow-auto text-body">
        {tab === 'details' ? (
          <Kv
            items={[
              ['BM site code', site.code],
              ['ATM ID / Site ID', `${site.atmId} / ${site.siteId}`],
              ['City / State', `${site.city}, ${site.state}`],
              ['Super MF', site.superMf],
              ['Master franchise', site.mf],
              ['Category', cat ? `${cat.code} · ${cat.name}` : site.category],
              ['Business model', site.businessModel],
              ['Effective', `${dateOnly(site.effectiveFrom)} – ${site.effectiveTo ? dateOnly(site.effectiveTo) : 'Open'}`],
              ['Approval / Status', `${site.approval} / ${site.status}`],
            ]}
          />
        ) : null}
        {tab === 'payout' ? (
          pay ? (
            <Kv
              items={[
                ['FY / Month', `${pay.fy} / ${monthLabel(pay.month)}`],
                ['Gross business payout', inr(pay.gross)],
                [
                  'Rent deducted at source',
                  <span key="r" className="inline-flex items-center gap-2">
                    {inr(pay.rentDeductedAtSource)}
                    {pay.rentDeductedAtSource > 0 ? <Badge tone="warning">Rent deducted at source</Badge> : null}
                  </span>,
                ],
                ['Other source deductions', inr(pay.otherSourceDeductions)],
                ['Actual payout received', inr(pay.received)],
                ['Reference / date', `${pay.reference} · ${dateOnly(pay.date)}`],
                ['Source document', pay.document ?? '—'],
              ]}
            />
          ) : (
            <Alert tone="warning">No business payout captured for {monthLabel(month)} — Reconciliation Pending.</Alert>
          )
        ) : null}
        {tab === 'expenses' ? (
          <div className="overflow-x-auto">
            <Table dense>
              <thead>
                <tr>
                  {['Head', 'Invoice', 'Vendor', 'Bill date', 'Due', 'Amount', 'Paid', 'Status'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {expenses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-muted">
                      No expenses recorded.
                    </td>
                  </tr>
                ) : null}
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{e.head}</td>
                    <td>{e.invoiceNo ?? '—'}</td>
                    <td>{e.vendor ?? '—'}</td>
                    <td>{dateOnly(e.billDate)}</td>
                    <td>{dateOnly(e.dueDate)}</td>
                    <td className="text-right tabular-nums">{inr(e.amount)}</td>
                    <td className="text-right tabular-nums">{inr(e.paid)}</td>
                    <td>
                      <ExpBadge status={effectiveStatus(e)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : null}
        {tab === 'bills' ? (
          bills.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {bills.map((x, i) => (
                <li key={x.name + i} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2">
                  <Icon name="file" size={14} className="text-brand-600" />
                  <span className="truncate font-medium">{x.name}</span>
                  <span className="ml-auto truncate text-caption text-muted">{x.src}</span>
                </li>
              ))}
            </ul>
          ) : (
            <Alert tone="info">No bills uploaded for this month.</Alert>
          )
        ) : null}
        {tab === 'payments' ? (
          <div className="overflow-x-auto">
            <Table dense>
              <thead>
                <tr>
                  {['Date', 'Type', 'Head / reference', 'Mode', 'Amount'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pay ? (
                  <tr>
                    <td>{dateOnly(pay.date)}</td>
                    <td>
                      <Badge tone="success">Receipt</Badge>
                    </td>
                    <td>{pay.reference}</td>
                    <td>Bank credit</td>
                    <td className="text-right tabular-nums">{inr(pay.received)}</td>
                  </tr>
                ) : null}
                {expenses
                  .filter((e) => e.paid > 0)
                  .map((e) => (
                    <tr key={e.id}>
                      <td>{dateOnly(e.paymentDate)}</td>
                      <td>
                        <Badge tone="danger">Payment</Badge>
                      </td>
                      <td>
                        {e.head} · {e.invoiceNo ?? ''}
                      </td>
                      <td>{e.paymentMode ?? '—'}</td>
                      <td className="text-right tabular-nums">{inr(-e.paid)}</td>
                    </tr>
                  ))}
                {!pay && !expenses.some((e) => e.paid > 0) ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-muted">
                      No receipts or payments.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </Table>
          </div>
        ) : null}
        {tab === 'calc' ? (
          <div className="max-w-[540px] space-y-1">
            <CalcLine label="Business payout received" p={pnl.received} bold />
            {EXPENSE_HEADS.map((h: ExpenseHead) => (
              <CalcLine
                key={h}
                label={`− ${h}${h === 'Rent' && pay && pay.rentDeductedAtSource > 0 ? ' (deducted at source — not deducted again)' : ''}${pnl.missing.includes(h) ? ' (MISSING)' : ''}`}
                p={-pnl.heads[h]}
              />
            ))}
            <CalcLine label="Total expenses" p={-pnl.total} bold />
            <CalcLine label="Net profit / loss" p={pnl.net} bold />
            <p className="pt-2 text-label text-muted">
              BM Net = Payout received − Rent − Electricity − Housekeeping − Staff − Partner Share − Other. Outstanding (all unpaid):{' '}
              {inrP(pnl.outstanding)} · Total paid: {inrP(sumP(expenses.map((e) => e.paid)))}
            </p>
          </div>
        ) : null}
        {tab === 'ai' ? (
          <div className="space-y-2">
            <p className="flex items-center gap-1.5 text-label text-muted">
              <Icon name="sparkles" size={13} className="text-warning-600" />
              Rule-based analysis preview. It only flags items — it never changes any status.
            </p>
            {insights.map((x, i) => (
              <Alert key={i} tone={x.tone === 'red' ? 'error' : x.tone === 'amber' ? 'warning' : x.tone === 'green' ? 'success' : 'info'}>
                {x.text}
              </Alert>
            ))}
          </div>
        ) : null}
        {tab === 'trend' ? (
          <div className="space-y-3">
            {trend.length < 2 ? <p className="text-label text-muted">Only {trend.length} month of data available.</p> : null}
            {trend.length ? (
              <div>
                <p className="mb-1 text-label font-medium text-ink-soft">Net by month</p>
                <BarChart
                  series={trend.map((t) => ({ label: t.month, value: Math.max(0, t.net) }))}
                  height={110}
                  format={(v: number) => inr(v)}
                  tone="success"
                />
              </div>
            ) : null}
            <Table dense>
              <thead>
                <tr>
                  {['Month', 'Payout', 'Expenses', 'Net', 'Status'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {trend.map((t) => (
                  <tr key={t.m} className={t.m === month ? 'bg-brand-50/50' : ''}>
                    <td>{t.month}</td>
                    <td className="tabular-nums">{inr(t.received)}</td>
                    <td className="tabular-nums">{inr(t.expenses)}</td>
                    <td className={`font-medium tabular-nums ${t.net < 0 ? 'text-danger-700' : ''}`}>{inr(t.net)}</td>
                    <td>
                      <PnlBadge status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

function CalcLine({ label, p, bold }: { label: string; p: number; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 border-b border-line py-1 ${bold ? 'font-semibold text-ink' : 'text-ink-soft'}`}>
      <span>{label}</span>
      <span className="tabular-nums">{inr(p)}</span>
    </div>
  )
}
