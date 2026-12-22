// /finance/business-model/pnl: Business Model P&L. Same as the current screen: FY / month (latest by default) /
// Super MF / MF / category / P&L status filters; four figures and status counts; views Site-wise register (20
// columns, totals, search, CSV, View → site detail dialog), Accrual vs actual (figures, note, table, CSV), MF-wise
// and Super MF consolidation (no-double-count check, share rule, CSV). BM profit is never used for FR / TL payouts.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import {
  EXPENSE_HEADS,
  FY_OPTIONS,
  fromPaise,
  inrP,
  monthLabel,
  sumP,
  useBusiness,
  useFinanceRules,
  type ExpenseHead,
  type Paise,
} from '@/data/payout'
import { fyOf } from './business/bmStore'
import { buildRow, type PnlRow } from './business/pnlModel'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Button, Select } from '@/ds/ui'
import { Strip, StripItem } from '@/ds/Strip'
import { Tabs } from '@/ds/kit'
import { ListBar } from '@/ds/ListBar'
import { BmFrame } from './bm'
import { NoteLine, inr, type SelectEvent } from './shared'
import { ExpBadge, PnlBadge, SiteDetail } from './SiteDetail'
import { GridTable, type GCol } from './table'
import { todayIso } from '@/lib/format'

type View = 'register' | 'accrual' | 'mf' | 'smf'
const Money = ({ p, className = '' }: { p: number; className?: string }) => (
  <span className={`tabular-nums ${p < 0 ? 'text-danger-700' : ''} ${className}`}>{inr(p)}</span>
)

export default function BmPnl() {
  const b = useBusiness()
  const rules = useFinanceRules()
  const months = useMemo(
    () => [...new Set([...b.bmPayouts.map((p) => p.month), ...b.expenses.map((e) => e.month)])].sort().reverse(),
    [b.bmPayouts, b.expenses],
  )
  const [picked, setMonth] = useState('')
  // latest month until one is picked (in API mode the months arrive after the first render)
  const month = picked || months[0] || ''
  const [view, setView] = useState<View>('register')
  const [q, setQ] = useState('')
  const [smf, setSmf] = useState('')
  const [mf, setMf] = useState('')
  const [cat, setCat] = useState('')
  const [status, setStatus] = useState('')
  const [openCode, setOpen] = useState<string | null>(null)
  const fy = month ? fyOf(month) : ''

  const catName = useMemo(() => new Map(b.bmCategories.map((c) => [c.code, c.name])), [b.bmCategories])
  const allRows = useMemo(() => {
    const on = todayIso()
    return b.bmSites.filter((s) => s.approval !== 'Rejected').map((s) => buildRow(b, s, month, catName, on))
  }, [b, month, catName])
  const openRow = useMemo(() => (openCode ? allRows.find((r) => r.site.code === openCode) : undefined), [allRows, openCode])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return allRows.filter(
      (r) =>
        (!smf || r.site.superMf === smf) &&
        (!mf || r.site.mf === mf) &&
        (!cat || r.site.category === cat) &&
        (!status || r.pnl.status === status) &&
        (!s || `${r.site.atmId} ${r.site.siteId} ${r.site.mf} ${r.site.superMf} ${r.site.code}`.toLowerCase().includes(s)),
    )
  }, [allRows, q, smf, mf, cat, status])

  const totals = useMemo(() => {
    const heads = Object.fromEntries(EXPENSE_HEADS.map((h) => [h, sumP(rows.map((r) => r.pnl.heads[h]))])) as Record<ExpenseHead, Paise>
    const received = sumP(rows.map((r) => r.pnl.received))
    const total = sumP(rows.map((r) => r.pnl.total))
    const count = (st: string) => rows.filter((r) => r.pnl.status === st).length
    return {
      heads,
      received,
      total,
      net: received - total,
      cashIn: sumP(rows.map((r) => r.cashIn)),
      cashOut: sumP(rows.map((r) => r.cashOut)),
      outstanding: sumP(rows.map((r) => r.outstanding)),
      profitable: count('Profitable'),
      loss: count('Loss Making'),
      even: count('Break-even'),
      incomplete: count('Incomplete'),
      pending: count('Reconciliation Pending'),
    }
  }, [rows])
  const smfs = useMemo(() => [...new Set(b.bmSites.map((s) => s.superMf))].sort(), [b.bmSites])
  const mfs = useMemo(() => [...new Set(b.bmSites.map((s) => s.mf))].sort(), [b.bmSites])
  const margin = totals.received ? `${Math.round((totals.net / totals.received) * 1000) / 10}%` : '—'

  const registerCols: GCol<PnlRow>[] = [
    { key: 'fy', header: '01 FY', cell: () => fy, footer: 'Total' },
    { key: 'm', header: '02 Month', cell: () => (month ? monthLabel(month) : '—') },
    { key: 'smf', header: '03 Super MF', cell: (r) => r.site.superMf },
    { key: 'mf', header: '04 Master franchise', cell: (r) => r.site.mf },
    { key: 'cat', header: '05 BM category', cell: (r) => r.categoryName },
    { key: 'atm', header: '06 ATM ID', cell: (r) => <span className="font-semibold text-ink">{r.site.atmId}</span> },
    { key: 'site', header: '07 Site ID', cell: (r) => r.site.siteId },
    {
      key: 'pay',
      header: '08 Business payout',
      right: true,
      cell: (r) =>
        r.pay ? (
          <span className="flex flex-col items-end gap-1">
            <Money p={r.pnl.received} />
            {r.pay.rentDeductedAtSource > 0 ? <Badge tone="warning">Rent at source</Badge> : null}
          </span>
        ) : (
          <span className="text-subtle">Not received</span>
        ),
      footer: <Money p={totals.received} />,
    },
    ...EXPENSE_HEADS.map((h, i): GCol<PnlRow> => ({
      key: h,
      header: `${String(9 + i).padStart(2, '0')} ${h === 'Electricity Bill' ? 'Electricity' : h === 'Staff Expenses' ? 'Staff' : h}`,
      right: true,
      cell: (r) =>
        r.pnl.missing.includes(h) ? <span className="text-caption font-semibold text-subtle">Missing</span> : <Money p={r.pnl.heads[h]} />,
      footer: <Money p={totals.heads[h]} />,
    })),
    { key: 'tot', header: '15 Total expenses', right: true, cell: (r) => <Money p={r.pnl.total} />, footer: <Money p={totals.total} /> },
    {
      key: 'net',
      header: '16 Net profit / loss',
      right: true,
      cell: (r) => (
        <span className="flex flex-col items-end gap-1">
          <Money p={r.pnl.net} className="font-semibold" />
          <PnlBadge status={r.pnl.status} />
        </span>
      ),
      footer: <Money p={totals.net} />,
    },
    { key: 'mar', header: '17 Margin', right: true, cell: (r) => (r.pnl.received ? `${r.pnl.margin}%` : '—'), footer: margin },
    { key: 'eps', header: '18 Expense payment', cell: (r) => <ExpBadge status={r.expenseStatus} /> },
    { key: 'rec', header: '19 Reconciliation', cell: (r) => <StatusBadge value={r.recon} /> },
    {
      key: 'act',
      header: '20 Action',
      pin: true,
      cell: (r) => (
        <Button variant="brand-outline" size="sm" icon="eye" onClick={() => setOpen(r.site.code)}>
          View
        </Button>
      ),
    },
  ]

  const exportRegister = () =>
    downloadCsv(
      `bm_pnl_register_${month}`,
      [
        'Financial Year',
        'Month',
        'Super MF',
        'Master Franchise',
        'BM Site Category',
        'ATM ID',
        'Site ID',
        'Business Payout',
        'Rent',
        'Electricity',
        'Housekeeping',
        'Staff',
        'Partner Share',
        'Other Expenses',
        'Total Expenses',
        'Net Profit / Loss',
        'Profit Margin %',
        'Expense Payment Status',
        'Reconciliation Status',
        'P&L Status',
      ],
      rows.map((r) => [
        fy,
        month,
        r.site.superMf,
        r.site.mf,
        r.categoryName,
        r.site.atmId,
        r.site.siteId,
        String(fromPaise(r.pnl.received)),
        ...EXPENSE_HEADS.map((h) => (r.pnl.missing.includes(h) ? 'Missing' : String(fromPaise(r.pnl.heads[h])))),
        String(fromPaise(r.pnl.total)),
        String(fromPaise(r.pnl.net)),
        String(r.pnl.margin),
        r.expenseStatus,
        r.recon,
        r.pnl.status,
      ]),
    )

  return (
    <BmFrame
      current="pnl"
      fill
      title="Business Model P&L"
      sub="Site-wise P&L register, accrual vs actual and MF / Super MF consolidation. BM profit is never used in franchisee or team leader calculations."
      meta={
        <span className="flex items-center gap-1.5">
          <Badge tone="success">Profitable {totals.profitable}</Badge>
          {totals.loss ? <Badge tone="danger">Loss making {totals.loss}</Badge> : null}
          {totals.even ? <Badge tone="warning">Break-even {totals.even}</Badge> : null}
          {totals.incomplete ? <Badge>Incomplete {totals.incomplete}</Badge> : null}
          {totals.pending ? <Badge tone="warning">Reconciliation pending {totals.pending}</Badge> : null}
        </span>
      }
    >
      {/* filters: one line, no field labels */}
      <div className="flex shrink-0 items-center gap-2 overflow-x-auto rounded-lg border border-line bg-paper px-3 py-2 shadow-card [&>*]:min-w-[6.5rem] [&>*]:flex-1">
        <Select
          value={fy}
          onChange={(e: SelectEvent) => {
            const m = months.find((x) => fyOf(x) === e.target.value)
            if (m) setMonth(m)
          }}
          aria-label="Financial year"
          title="Financial year"
        >
          <option value="">FY —</option>
          {FY_OPTIONS.map((o) => (
            <option key={o} value={o}>
              FY {o}
            </option>
          ))}
        </Select>
        <Select value={month} onChange={(e: SelectEvent) => setMonth(e.target.value)} aria-label="Month" title="Month">
          {months.length ? null : <option value="">No months yet</option>}
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        <Select value={smf} onChange={(e: SelectEvent) => setSmf(e.target.value)} aria-label="Super MF" title="Super MF">
          <option value="">All super MFs</option>
          {smfs.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
        <Select value={mf} onChange={(e: SelectEvent) => setMf(e.target.value)} aria-label="Master franchise" title="Master franchise">
          <option value="">All master franchises</option>
          {mfs.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
        <Select value={cat} onChange={(e: SelectEvent) => setCat(e.target.value)} aria-label="BM category" title="BM category">
          <option value="">All BM categories</option>
          {b.bmCategories.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select value={status} onChange={(e: SelectEvent) => setStatus(e.target.value)} aria-label="P&L status" title="P&L status">
          <option value="">All P&L statuses</option>
          {['Profitable', 'Loss Making', 'Break-even', 'Incomplete', 'Reconciliation Pending'].map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      </div>

      {/* the month's figures: one slim strip */}
      <Strip>
        <StripItem
          label="Payout received"
          value={inrP(totals.received, 0)}
          title={`${rows.filter((r) => r.pay).length} of ${rows.length} sites received`}
        />
        <StripItem label="Expenses (accrued)" value={inrP(totals.total, 0)} title="Rent at source not deducted again" />
        <StripItem
          label="Net BM profit / loss"
          value={<span className={totals.net < 0 ? 'text-danger-700' : 'text-success-700'}>{inr(totals.net)}</span>}
          title={totals.received ? `Margin ${margin}` : undefined}
        />
        {totals.received ? <StripItem label="Margin" value={margin} /> : null}
        <StripItem
          label="Outstanding liabilities"
          value={inrP(totals.outstanding, 0)}
          warn={totals.outstanding > 0}
          title="Unpaid approved / due / overdue"
        />
      </Strip>

      <Tabs
        chips
        className="mb-0! shrink-0"
        value={view}
        onChange={(v: View) => setView(v)}
        tabs={[
          { value: 'register', label: 'Site-wise P&L register' },
          { value: 'accrual', label: 'Accrual vs actual' },
          { value: 'mf', label: 'MF-wise consolidation' },
          { value: 'smf', label: 'Super MF consolidation' },
        ]}
      />

      {view === 'register' ? (
        <GridTable
          cols={registerCols}
          rows={rows}
          rowKey={(r) => r.site.code}
          footer
          fill
          minWidth={2100}
          empty="No BM sites for the selected filters."
          toolbar={
            <ListBar
              count={rows.length}
              noun={['site', 'sites']}
              note="Missing mandatory expense ⇒ Incomplete (never Profitable)"
              search={{ value: q, onChange: setQ, placeholder: 'Search ATM, site, MF, code', label: 'Search BM sites' }}
            >
              <Button variant="secondary" size="sm" icon="download" onClick={exportRegister} disabled={!rows.length}>
                Export CSV
              </Button>
            </ListBar>
          }
        />
      ) : null}
      {view === 'accrual' ? <AccrualView rows={rows} totals={totals} month={month} /> : null}
      {view === 'mf' ? <Consolidation rows={rows} level="mf" shareRule={rules.mfShareRule} totalNet={totals.net} month={month} /> : null}
      {view === 'smf' ? (
        <Consolidation rows={rows} level="smf" shareRule={rules.superMfBmShare} totalNet={totals.net} month={month} />
      ) : null}

      {openRow ? <SiteDetail row={openRow} month={month} onClose={() => setOpen(null)} /> : null}
    </BmFrame>
  )
}

function AccrualView({
  rows,
  totals,
  month,
}: {
  rows: PnlRow[]
  totals: { received: Paise; total: Paise; net: Paise; cashIn: Paise; cashOut: Paise; outstanding: Paise }
  month: string
}) {
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => !s || `${r.site.atmId} ${r.site.mf}`.toLowerCase().includes(s))
  }, [rows, q])
  const cols: GCol<PnlRow>[] = [
    {
      key: 'atm',
      header: 'ATM / site',
      cell: (r) => (
        <span className="block whitespace-nowrap">
          <span className="block font-semibold">{r.site.atmId}</span>
          <span className="block text-caption text-muted">{r.site.mf}</span>
        </span>
      ),
      footer: 'Total',
    },
    {
      key: 'rec',
      header: 'Payout (accrual)',
      right: true,
      cell: (r) => <Money p={r.pnl.received} />,
      footer: <Money p={totals.received} />,
    },
    { key: 'acc', header: 'Accrued expenses', right: true, cell: (r) => <Money p={r.pnl.total} />, footer: <Money p={totals.total} /> },
    {
      key: 'op',
      header: 'Operating P&L',
      right: true,
      cell: (r) => <Money p={r.pnl.net} className="font-semibold" />,
      footer: <Money p={totals.net} />,
    },
    { key: 'in', header: 'Actual receipts', right: true, cell: (r) => <Money p={r.cashIn} />, footer: <Money p={totals.cashIn} /> },
    { key: 'out', header: 'Actual payments', right: true, cell: (r) => <Money p={r.cashOut} />, footer: <Money p={totals.cashOut} /> },
    {
      key: 'cash',
      header: 'Cash position',
      right: true,
      cell: (r) => <Money p={r.cashIn - r.cashOut} className="font-semibold" />,
      footer: <Money p={totals.cashIn - totals.cashOut} />,
    },
    {
      key: 'os',
      header: 'Outstanding liabilities',
      right: true,
      cell: (r) => (
        <span className={r.outstanding ? 'text-danger-700' : ''}>
          <Money p={r.outstanding} />
        </span>
      ),
      footer: <Money p={totals.outstanding} />,
    },
    { key: 'st', header: 'Expense status', cell: (r) => <ExpBadge status={r.expenseStatus} /> },
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <Strip>
        <StripItem
          label="Operating P&L (accrual)"
          value={<span className={totals.net < 0 ? 'text-danger-700' : ''}>{inr(totals.net)}</span>}
          title="Payout − applicable accrued expenses"
        />
        <StripItem
          label="Cash position (actual)"
          value={inr(totals.cashIn - totals.cashOut)}
          title={`Receipts ${inrP(totals.cashIn, 0)} − payments ${inrP(totals.cashOut, 0)}`}
        />
        <StripItem
          label="Outstanding liabilities"
          value={inrP(totals.outstanding, 0)}
          warn={totals.outstanding > 0}
          title="Unpaid approved expenses"
        />
      </Strip>
      <NoteLine
        className=""
        text={`Accounting profitability and available cash are shown separately. Rejected expenses are excluded; rent deducted at source is excluded from both expenses and payments. Month: ${month ? monthLabel(month) : '—'}.`}
      />
      <GridTable
        cols={cols}
        rows={list}
        rowKey={(r) => r.site.code}
        footer
        fill
        minWidth={1200}
        empty="No sites."
        toolbar={
          <ListBar
            count={list.length}
            noun={['site', 'sites']}
            search={{ value: q, onChange: setQ, placeholder: 'Search ATM or MF', label: 'Search sites' }}
          >
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              onClick={() =>
                downloadCsv(
                  `bm_accrual_vs_actual_${month}`,
                  [
                    'ATM ID',
                    'MF',
                    'Payout',
                    'Accrued Expenses',
                    'Operating P&L',
                    'Actual Receipts',
                    'Actual Payments',
                    'Cash Position',
                    'Outstanding',
                  ],
                  list.map((r) => [
                    r.site.atmId,
                    r.site.mf,
                    ...[r.pnl.received, r.pnl.total, r.pnl.net, r.cashIn, r.cashOut, r.cashIn - r.cashOut, r.outstanding].map((p) =>
                      String(fromPaise(p)),
                    ),
                  ]),
                )
              }
            >
              Export CSV
            </Button>
          </ListBar>
        }
      />
    </div>
  )
}

type Group = {
  key: string
  parent: string
  sites: number
  mfs: number
  received: Paise
  total: Paise
  net: Paise
  heads: Record<ExpenseHead, Paise>
  loss: number
  incomplete: number
}

function Consolidation({
  rows,
  level,
  shareRule,
  totalNet,
  month,
}: {
  rows: PnlRow[]
  level: 'mf' | 'smf'
  shareRule: string | null
  totalNet: Paise
  month: string
}) {
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const map = new Map<string, PnlRow[]>()
    // each BM site belongs to exactly one group (its own current mapping) → no double counting
    rows.forEach((r) => {
      const k = level === 'mf' ? r.site.mf : r.site.superMf === '—' ? '— (No Super MF / direct MF)' : r.site.superMf
      map.set(k, [...(map.get(k) ?? []), r])
    })
    return [...map.entries()]
      .map(([key, rs]): Group => {
        const received = sumP(rs.map((r) => r.pnl.received))
        const total = sumP(rs.map((r) => r.pnl.total))
        return {
          key,
          parent: level === 'mf' ? (rs[0]?.site.superMf ?? '—') : '',
          sites: rs.length,
          mfs: new Set(rs.map((r) => r.site.mf)).size,
          received,
          total,
          net: received - total,
          heads: Object.fromEntries(EXPENSE_HEADS.map((h) => [h, sumP(rs.map((r) => r.pnl.heads[h]))])) as Record<ExpenseHead, Paise>,
          loss: rs.filter((r) => r.pnl.status === 'Loss Making').length,
          incomplete: rs.filter((r) => r.pnl.status === 'Incomplete' || r.pnl.status === 'Reconciliation Pending').length,
        }
      })
      .sort((a, b) => b.net - a.net)
  }, [rows, level])
  const list = useMemo(() => groups.filter((g) => !q.trim() || g.key.toLowerCase().includes(q.trim().toLowerCase())), [groups, q])
  const sumNet = useMemo(() => sumP(groups.map((g) => g.net)), [groups])
  const sumSites = useMemo(() => groups.reduce((a, g) => a + g.sites, 0), [groups])
  const who = level === 'mf' ? 'MF' : 'Super MF'
  const cols: GCol<Group>[] = [
    {
      key: 'k',
      header: level === 'mf' ? 'Master franchise' : 'Super master franchise',
      cell: (g) => <span className="font-semibold whitespace-nowrap text-ink">{g.key}</span>,
      footer: 'Total',
    },
    level === 'mf'
      ? { key: 'p', header: 'Super MF', cell: (g) => g.parent }
      : { key: 'mfs', header: 'MFs', right: true, cell: (g) => g.mfs },
    { key: 's', header: 'BM sites', right: true, cell: (g) => g.sites, footer: sumSites },
    {
      key: 'r',
      header: 'Total BM payout',
      right: true,
      cell: (g) => <Money p={g.received} />,
      footer: <Money p={sumP(groups.map((g) => g.received))} />,
    },
    ...EXPENSE_HEADS.map((h): GCol<Group> => ({ key: h, header: h, right: true, cell: (g) => <Money p={g.heads[h]} /> })),
    {
      key: 't',
      header: 'Total expenses',
      right: true,
      cell: (g) => <Money p={g.total} />,
      footer: <Money p={sumP(groups.map((g) => g.total))} />,
    },
    {
      key: 'n',
      header: 'BM operating net',
      right: true,
      cell: (g) => <Money p={g.net} className="font-semibold" />,
      footer: <Money p={sumNet} />,
    },
    {
      key: 'f',
      header: 'Loss / incomplete',
      cell: (g) => (
        <span className="text-label whitespace-nowrap">
          {g.loss} loss · {g.incomplete} incomplete
        </span>
      ),
    },
    {
      key: 'share',
      header: `Contractual ${who} share`,
      cell: () =>
        shareRule ? (
          <span className="text-label">
            {shareRule} <span className="text-subtle">(calculated separately)</span>
          </span>
        ) : (
          <Badge tone="warning">Pending Finance rule</Badge>
        ),
    },
  ]
  const ok = sumNet === totalNet && sumSites === rows.length
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <NoteLine
        className=""
        tone={ok ? 'info' : 'error'}
        text={`${ok ? `No double counting: ${sumSites} sites counted once each; ${who} totals (${inrP(sumNet, 0)}) equal the site-wise total.` : `Consolidation mismatch — group total ${inrP(sumNet, 0)} vs site total ${inrP(totalNet, 0)}.`} BM operating profit is shown separately from any contractual ${who} share; the system never assumes the whole MF profit belongs to the Super MF.${!shareRule ? ` Share rule is pending Finance approval.` : ''}`}
      />
      <GridTable
        cols={cols}
        rows={list}
        rowKey={(g) => g.key}
        footer
        fill
        minWidth={1700}
        empty={`No ${level === 'mf' ? 'MFs' : 'Super MFs'}.`}
        toolbar={
          <ListBar
            count={list.length}
            noun={level === 'mf' ? ['MF', 'MFs'] : ['Super MF', 'Super MFs']}
            search={{ value: q, onChange: setQ, placeholder: `Search ${who}` }}
          >
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              onClick={() =>
                downloadCsv(
                  `bm_${level}_consolidation_${month}`,
                  [
                    level === 'mf' ? 'MF' : 'Super MF',
                    'Sites',
                    'Payout',
                    ...EXPENSE_HEADS,
                    'Total Expenses',
                    'Net',
                    'Contractual Share Rule',
                  ],
                  list.map((g) => [
                    g.key,
                    String(g.sites),
                    String(fromPaise(g.received)),
                    ...EXPENSE_HEADS.map((h) => String(fromPaise(g.heads[h]))),
                    String(fromPaise(g.total)),
                    String(fromPaise(g.net)),
                    shareRule ?? 'Pending Finance rule',
                  ]),
                )
              }
            >
              Export CSV
            </Button>
          </ListBar>
        }
      />
    </div>
  )
}
