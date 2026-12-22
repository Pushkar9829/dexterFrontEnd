// /finance/payouts/analytics — payout overview & reconciliation analytics (v2 of the current app's "Payout Overview (AI)").
// Same as the current page: global filters (FY, month, vertical, site category, business model, state, city, ATM / site,
// Super MF, MF, batch, franchisee, team leader, payout status, reconciliation status — the list changes with the
// vertical; Apply / Reset), the Finance sign-off banner, 12 KPIs (each opens its tab or register), and the tabs
// Consolidated (counts, three-way comparison, payout distribution, cross-checks, vertical-wise performance, site
// distribution, variance chart, ATM-wise reconciliation with chips and row drill-down), Franchise model (register links,
// payout / MF / TL trends, MF-wise table), Business model (payout vs expenses, expense heads, site P&L with detail),
// Profit & loss (operating vs cash, profit / loss, profitability, MF / Super MF tables), Reconciliation analytics,
// Rule-based insights (franchise / BM findings, Ask, alerts with acknowledge / dismiss) and MIS & reports.
// All figures are computed from the payout records loaded by the current app's loaders (same as the current page).
// The "AI" of the current page is a set of fixed rules run in the browser: it is labelled as such here ("Rule-based
// insights"). Alert reviews (acknowledge / dismiss) are saved on the server in API mode (/payout/alert-reviews, audited);
// without a backend they stay in this browser and are marked "Demo only". Every table exports CSV and logs the export.
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from '@/lib/toast'
import { can, useRole } from '@/lib/rbac'
import { ApiError, apiEnabled, get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { EXPENSE_HEADS, logPayout, monthLabel, pendingRuleCount, sumP } from '@/data/payout'
import {
  actor,
  alertReviewStore,
  bmReconOf,
  buildView,
  emptyFilters,
  fyOfMonth,
  groupBm,
  inr0,
  inr2,
  logExport,
  optionLists,
  signed,
  useModel,
  type BmRow,
  type Filters,
  type FrRow,
  type Model,
  type VerticalSel,
  type View,
} from './overview/compute'
import {
  ALERT_TRIGGER,
  BM_LINK,
  EXAMPLE_QUERIES,
  MONTHLY_LINK,
  askAi,
  bmFeatures,
  buildAlerts,
  franchiseFeatures,
  mfLink,
  reconInsights,
  type AiAlert,
  type AiAnswer,
  type Feature,
  type Finding,
  ml,
} from './overview/ai'
import { CRISP_SCOPE, Alert, Badge, Button, Card, Input, LinkButton, Modal, PageHeader, Select } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { AreaTabs, NoteLine, PayoutDataNotice } from './shared'
import { Strip, StripItem } from '@/ds/Strip'
import { BAR, FSel, Kv, Pill, ResultTable, RowSel, XTable, type XCol, type XFilter } from './table'
import { FrDetail } from './Registers'
import { ReportCatalogue } from './Reports'
import { Bars, C, Donut, HBars, Lines } from './charts'
import { Panel } from '@/ds/Panel'
import { Table } from '@/ds/Table'

const TABS = [
  { value: 'consolidated', label: 'Consolidated' },
  { value: 'franchise', label: 'Franchise model' },
  { value: 'business', label: 'Business model' },
  { value: 'recon', label: 'Reconciliation' },
  { value: 'pnl', label: 'Profit & loss' },
  { value: 'insights', label: 'Rule-based insights' },
  { value: 'mis', label: 'MIS & reports' },
] as const
type Tab = (typeof TABS)[number]['value']
const money = (v: number) => inr0(v)

export default function Analytics() {
  useRole()
  const m = useModel()
  const [sp, setSp] = useSearchParams()
  const init = () => emptyFilters(m.latestMonth, m.latestMonth ? fyOfMonth(m.latestMonth) : '2026-27')
  const [draft, setDraft] = useState<Filters>(init)
  const [f, setF] = useState<Filters>(init)
  // a figure arriving after the first render (API mode) fills the month / FY once, as long as nothing was applied yet
  const [moreOpen, setMoreOpen] = useState(false)
  const [seeded, setSeeded] = useState(Boolean(m.latestMonth))
  if (!seeded && m.latestMonth) {
    setSeeded(true)
    setDraft((d) => (d.month || d.fy !== '2026-27' ? d : init()))
    setF((x) => (x.month || x.fy !== '2026-27' ? x : init()))
  }
  const tab: Tab = (TABS.find((t) => t.value === sp.get('tab'))?.value ?? 'consolidated') as Tab
  const setTab = (t: Tab) =>
    setSp(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (t === 'consolidated') q.delete('tab')
        else q.set('tab', t)
        return q
      },
      { replace: true },
    )
  const opts = useMemo(() => optionLists(m), [m])
  const v = useMemo(() => buildView(m, f), [m, f])
  const set = (k: keyof Filters) => (val: string) =>
    setDraft((x) => {
      const n = { ...x, [k]: val }
      if (k === 'vertical')
        Object.assign(n, { category: '', businessModel: '', franchisee: '', tl: '', payoutStatus: '', batch: '', smf: '', mf: '' })
      if (k === 'state') n.city = ''
      return n
    })
  const reset = () => {
    const x = init()
    setDraft(x)
    setF(x)
  }

  const k = useMemo(() => {
    const frSites = new Set(v.fr.map((r) => r.atmId)).size
    const bmSites = new Set(v.bm.map((r) => r.site.atmId)).size
    const loss = v.bm.filter((r) => r.pnl.status === 'Loss Making')
    const prof = v.bm.filter((r) => r.pnl.status === 'Profitable')
    const pending = v.fr.filter((r) => r.payStatus !== 'Paid')
    const variance = v.fr.filter((r) => r.recon === 'Variance Found')
    const tl = m.snap.tl.shares.filter(
      (x) => (!f.month || x.month === f.month) && (!f.tl || x.tlId === f.tl) && f.vertical !== 'Business Model',
    )
    return {
      frSites,
      bmSites,
      loss,
      prof,
      pending,
      variance,
      tl: sumP(tl.map((x) => x.share)),
      tlN: tl.length,
      frNet: sumP(v.fr.map((r) => r.line.net)),
      mfNet: sumP(v.mf.map((x) => x.net)),
      bmRecv: sumP(v.bm.map((r) => r.pnl.received)),
      bmExp: sumP(v.bm.map((r) => r.pnl.total)),
      bmOverall: sumP(v.bm.map((r) => r.pnl.net)),
    }
  }, [v, m.snap, f])
  const pendingRules = pendingRuleCount(m.snap.rules)
  const isFr = f.vertical !== 'Business Model'
  const isBm = f.vertical !== 'Franchise Model'
  const dv = draft.vertical
  const cats =
    dv === 'Business Model'
      ? opts.bmCategories
      : dv === 'Franchise Model'
        ? opts.frCategories.map((c) => ({ value: `FR|${c}`, label: c }))
        : [...opts.frCategories.map((c) => ({ value: `FR|${c}`, label: `FR · ${c}` })), ...opts.bmCategories]
  const smfs =
    dv === 'Business Model' ? opts.smfBm : dv === 'Franchise Model' ? opts.smfFr : [...new Set([...opts.smfFr, ...opts.smfBm])].sort()
  const mfs = dv === 'Business Model' ? opts.mfBm : dv === 'Franchise Model' ? opts.mfFr : [...new Set([...opts.mfFr, ...opts.mfBm])].sort()
  const goAi = () => setTab('insights')
  const frReg = `/finance/franchise?month=${f.month}`

  const subtitle =
    'Consolidated view of file payout, manual payout and auto reconciliation with cross-checks, variance analysis, P&L and rule-based insights — Franchise model and Business model reported separately.'
  const moreKeys: (keyof Filters)[] = [
    'businessModel',
    'state',
    'city',
    'smf',
    'mf',
    'batch',
    'franchisee',
    'tl',
    'payoutStatus',
    'reconStatus',
  ]
  const moreN = moreKeys.filter((x) => draft[x]).length

  return (
    <div data-crisp-page className={`flex flex-col gap-3 ${CRISP_SCOPE}`}>
      <div>
        <AreaTabs current="/finance/payouts/analytics" />
        <PayoutDataNotice />
        <PageHeader
          info={subtitle}
          title="Payout analytics & reconciliation"
          singleLine
          breadcrumbs={[{ label: 'Payouts', to: '/finance/payouts' }]}
          meta={<Badge tone="violet">Rule-based insights</Badge>}
          actions={
            <>
              <LinkButton to={MONTHLY_LINK} variant="secondary" size="sm" icon="file">
                File-based payout
              </LinkButton>
              <LinkButton to={MONTHLY_LINK} variant="secondary" size="sm" icon="edit">
                Manual payout
              </LinkButton>
              <LinkButton to={MONTHLY_LINK} variant="secondary" size="sm" icon="refresh">
                Auto reconciliation &amp; payout
              </LinkButton>
            </>
          }
        />
      </div>

      {/* global filters §4.1 — dynamic per vertical; the main ones on one line, the rest in "More filters" */}
      <Card className={BAR}>
        <RowSel label="Financial year" value={draft.fy} onChange={set('fy')} options={m.fys.length ? m.fys : ['2026-27']} all="All years" />
        <RowSel
          label="Payout month"
          value={draft.month}
          onChange={set('month')}
          options={m.months.map((x) => ({ value: x, label: monthLabel(x) }))}
          all="All months"
        />
        <RowSel
          label="Business vertical"
          value={dv}
          onChange={set('vertical')}
          options={['Consolidated', 'Franchise Model', 'Business Model'] as VerticalSel[]}
          all={null}
        />
        <RowSel label="Site category" value={draft.category} onChange={set('category')} options={cats} all="All categories" />
        <Input
          value={draft.atm}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('atm')(e.target.value)}
          placeholder="ATM ID / Site ID"
          aria-label="ATM ID / Site ID"
          title="ATM ID / Site ID"
        />
        <Button variant="secondary" icon="filter" className="!min-w-0 !flex-none" onClick={() => setMoreOpen(true)}>
          More{moreN ? ` (${moreN})` : ''}
        </Button>
        <Button icon="check" className="!min-w-0 !flex-none" onClick={() => setF(draft)}>
          Apply
        </Button>
        <Button
          variant="secondary"
          size="icon"
          icon="refresh"
          className="!min-w-0 !flex-none"
          onClick={reset}
          aria-label="Reset filters"
          title="Reset filters"
        />
      </Card>
      <Modal
        open={moreOpen}
        size="lg"
        onClose={() => setMoreOpen(false)}
        title="More filters"
        description="Applied with the Apply button."
        footer={
          <Button icon="check" onClick={() => setMoreOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          {dv !== 'Franchise Model' ? (
            <FSel label="Business model" value={draft.businessModel} onChange={set('businessModel')} options={opts.businessModels} />
          ) : null}
          <FSel label="State" value={draft.state} onChange={set('state')} options={opts.states} />
          <FSel label="City" value={draft.city} onChange={set('city')} options={opts.citiesFor(draft.state)} />
          <FSel label="Super MF" value={draft.smf} onChange={set('smf')} options={smfs} />
          <FSel label="Master franchise" value={draft.mf} onChange={set('mf')} options={mfs} />
          {dv !== 'Business Model' ? (
            <>
              <FSel label="Payout batch" value={draft.batch} onChange={set('batch')} options={opts.batches} all="All batches" />
              <FSel
                label="Franchisee"
                value={draft.franchisee}
                onChange={set('franchisee')}
                options={opts.franchisees}
                all="All franchisees"
              />
              <FSel label="Team leader" value={draft.tl} onChange={set('tl')} options={opts.tls} />
              <FSel
                label="Payout status"
                value={draft.payoutStatus}
                onChange={set('payoutStatus')}
                options={['Pending', 'Paid', 'Hold', 'Failed']}
              />
            </>
          ) : null}
          <FSel
            label="Reconciliation status"
            value={draft.reconStatus}
            onChange={set('reconStatus')}
            options={dv === 'Business Model' ? ['Matched', 'Pending'] : ['Matched', 'Variance', 'Pending']}
          />
        </div>
        {dv === 'Consolidated' ? (
          <p className="mt-3 text-caption text-muted">
            Consolidated view: Franchise-only filters (batch, franchisee, team leader, payout status, FR category) exclude Business model
            records, and BM-only filters exclude Franchise records — verticals are never cross-included.
          </p>
        ) : null}
      </Modal>

      {pendingRules > 0 ? (
        <NoteLine
          tone="warning"
          className=""
          text={`${pendingRules} business rules are pending Finance sign-off. Affected figures are provisional.`}
          action={
            <LinkButton icon="settings" to="/finance/payouts/rules" variant="brand-outline" size="sm">
              Review Finance rules
            </LinkButton>
          }
        />
      ) : null}

      {/* 12 KPIs §4.2 — kept as separate figures, never merged; one slim strip */}
      <Strip wrap>
        <StripItem
          title={`01 · Total active sites — ${k.frSites} FR + ${k.bmSites} BM`}
          label="Total active sites"
          value={k.frSites + k.bmSites}
          onClick={() => setTab('consolidated')}
        />
        <StripItem
          title={`02 · Franchise model sites — Sites with payout records`}
          label="Franchise model sites"
          value={isFr ? k.frSites : '—'}
          to={frReg}
        />
        <StripItem
          title={`03 · Business model sites — Active BM sites`}
          label="Business model sites"
          value={isBm ? k.bmSites : '—'}
          onClick={() => setTab('business')}
        />
        <StripItem
          title={`04 · Franchisee net payout — Franchisee payable`}
          label="Franchisee net payout"
          value={inr0(k.frNet)}
          to={frReg}
        />
        <StripItem
          title={`05 · MF net payout — ${v.mf.length} MFs · provisional`}
          label="MF net payout"
          value={inr0(k.mfNet)}
          to={mfLink(f.month)}
        />
        <StripItem
          title={`06 · Team leader share — ${k.tlN ? `${k.tlN} approved shares` : 'No share — rule pending'}`}
          label="Team leader share"
          value={inr0(k.tl)}
          to="/finance/team-leaders"
        />
        <StripItem
          title={`07 · BM total payout — Payout received`}
          label="BM total payout"
          value={inr0(k.bmRecv)}
          onClick={() => setTab('business')}
        />
        <StripItem
          title={`08 · BM total expenses — Operating expenses`}
          label="BM total expenses"
          value={inr0(k.bmExp)}
          tone="warning"
          onClick={() => setTab('business')}
        />
        <StripItem
          title={`09 · BM net profit — ${k.prof.length} profitable sites · overall ${inr0(k.bmOverall)}`}
          label="BM net profit"
          value={inr0(sumP(k.prof.map((r) => r.pnl.net)))}
          tone="success"
          onClick={() => setTab('pnl')}
        />
        <StripItem
          title={`10 · BM net loss — ${k.loss.length} loss-making sites`}
          label="BM net loss"
          value={inr0(sumP(k.loss.map((r) => r.pnl.net)))}
          tone={k.loss.length ? 'danger' : undefined}
          onClick={() => setTab('pnl')}
        />
        <StripItem
          title={`11 · Pending payout — ${k.pending.length} unreleased / unpaid lines`}
          label="Pending payout"
          value={inr0(sumP(k.pending.map((r) => r.line.net)))}
          tone="warning"
          to={`${frReg}&status=Pending`}
        />
        <StripItem
          title={`12 · Reconciliation variance — ${k.variance.length} ATMs unresolved`}
          label="Reconciliation variance"
          value={inr0(sumP(k.variance.map((r) => r.maxAbs)))}
          tone={k.variance.length ? 'warning' : 'success'}
          onClick={() => setTab('recon')}
        />
      </Strip>

      <Tabs chips tabs={TABS.map((t) => ({ ...t }))} value={tab} onChange={(t: Tab) => setTab(t)} />
      {tab === 'consolidated' ? <ConsolidatedSection m={m} v={v} month={f.month} onAnalyze={goAi} /> : null}
      {tab === 'franchise' ? (
        isFr ? (
          <FranchiseSection m={m} v={v} month={f.month} />
        ) : (
          <Empty text="Business vertical filter is set to Business model." />
        )
      ) : null}
      {tab === 'business' ? isBm ? <BusinessSection v={v} /> : <Empty text="Business vertical filter is set to Franchise model." /> : null}
      {tab === 'recon' ? <ReconSection m={m} v={v} month={f.month} onAnalyze={goAi} /> : null}
      {tab === 'pnl' ? <PnlSection m={m} v={v} /> : null}
      {tab === 'insights' ? <Insights m={m} v={v} month={f.month} /> : null}
      {tab === 'mis' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <LinkButton to="/finance/payouts/reports" variant="brand-outline" size="sm" icon="listChecks">
              Open MIS &amp; reports
            </LinkButton>
            <LinkButton to="/finance/payouts/rules" variant="brand-outline" size="sm" icon="settings">
              Finance sign-off rules
            </LinkButton>
            <LinkButton to="/finance/payouts/audit" variant="brand-outline" size="sm" icon="history">
              Payout audit log
            </LinkButton>
          </div>
          <ReportCatalogue />
        </div>
      ) : null}
    </div>
  )
}

// ── small pieces ───────────────────────────────────────────────────────────
type Tone = 'blue' | 'green' | 'red' | 'amber' | 'gray' | 'purple'
const VAL: Record<Tone, string> = {
  blue: 'text-ink',
  green: 'text-success-700',
  red: 'text-danger-700',
  amber: 'text-warning-700',
  gray: 'text-ink-soft',
  purple: 'text-violet-700',
}

function ChartBox({ title, sub, empty, children }: { title: string; sub?: string; empty?: boolean; children: ReactNode }) {
  return (
    <Panel title={title} description={sub} icon="chart">
      {empty ? <div className="grid h-[200px] place-items-center text-xs text-muted">No records for the selected filters.</div> : children}
    </Panel>
  )
}
function Empty({ text }: { text: string }) {
  return <Card className="py-12 text-center text-body text-muted">{text}</Card>
}
function Provisional({ children }: { children: ReactNode }) {
  return <Alert tone="warning">{children}</Alert>
}
function RulesNotice() {
  return (
    <Alert tone="info" title="Rule-based checks, not an AI model">
      These findings are fixed rules run in your browser over the payout records loaded on this page. They never change financial values,
      approve payouts, change bank accounts or release payments — every finding points to its ERP record and must be reviewed by an
      authorised user.
    </Alert>
  )
}
const toneIcon: Record<Finding['tone'], [string, string]> = {
  green: ['checkCircle', 'text-success-600'],
  red: ['alertCircle', 'text-danger-600'],
  amber: ['alertTriangle', 'text-warning-600'],
  gray: ['info', 'text-subtle'],
  blue: ['search', 'text-brand-600'],
}

// ── ATM-wise reconciliation & variance ─────────────────────────────────────
type Chip = 'All' | 'Matched' | 'Variance' | 'Pending'
const chipOf = (r: FrRow): Chip => (r.recon === 'Matched' ? 'Matched' : r.recon === 'Variance Found' ? 'Variance' : 'Pending')
function Var({ v }: { v: number | null }) {
  if (v === null) return <span className="text-subtle">—</span>
  return (
    <span className={`font-medium ${v > 0 ? 'text-success-700' : v < 0 ? 'text-danger-700' : 'text-ink-soft'}`}>
      {v > 0 ? '+' : ''}
      {inr0(v).replace('₹', '')}
    </span>
  )
}
function ReconTable({ rows, onAnalyze }: { rows: FrRow[]; onAnalyze?: () => void }) {
  const [chip, setChip] = useState<Chip>('All')
  const [open, setOpen] = useState<FrRow | null>(null)
  const shown = useMemo(() => (chip === 'All' ? rows : rows.filter((r) => chipOf(r) === chip)), [rows, chip])
  const cols = useMemo<XCol<FrRow>[]>(
    () => [
      { label: 'ATM ID', value: (r) => r.atmId, cell: (r) => <span className="font-semibold text-brand-700">{r.atmId}</span> },
      { label: 'Site ID', value: (r) => r.siteId },
      { label: 'Franchisee name', value: (r) => r.frName },
      { label: 'Manual payout', kind: 'money', value: (r) => r.manual?.net ?? 0, cell: (r) => (r.manual ? inr2(r.manual.net) : '—') },
      { label: 'File payout', kind: 'money', value: (r) => r.file?.net ?? 0, cell: (r) => (r.file ? inr2(r.file.net) : '—') },
      { label: 'Auto payout', kind: 'money', value: (r) => r.auto?.net ?? 0, cell: (r) => (r.auto ? inr2(r.auto.net) : '—') },
      { label: 'Manual vs auto', kind: 'money', value: (r) => r.mVa ?? 0, cell: (r) => <Var v={r.mVa} /> },
      { label: 'File vs auto', kind: 'money', value: (r) => r.fVa ?? 0, cell: (r) => <Var v={r.fVa} /> },
      { label: 'Manual vs file', kind: 'money', value: (r) => r.mVf ?? 0, cell: (r) => <Var v={r.mVf} /> },
      { label: 'Status', kind: 'status', value: (r) => r.recon },
      { label: 'Rule remark', value: (r) => r.remark },
      {
        label: 'Actions',
        pin: true,
        value: () => '',
        cell: (r) => (
          <span className="flex items-center gap-1">
            <Button
              size="sm"
              variant="brand-outline"
              icon="eye"
              onClick={() => setOpen(r)}
              aria-label={`View ${r.atmId}`}
              title="View calculation"
            >
              View
            </Button>
            {r.recon !== 'Matched' ? (
              <Link
                to={MONTHLY_LINK}
                className="rounded p-1 text-brand-700 hover:bg-sunken"
                aria-label={`Correct ${r.atmId}`}
                title="Correct / resolve in Monthly Payout"
              >
                <Icon name="edit" size={14} />
              </Link>
            ) : null}
          </span>
        ),
      },
    ],
    [],
  )
  const filters = useMemo<XFilter<FrRow>[]>(
    () => [
      { label: 'MF', get: (r) => r.mfName },
      { label: 'State', get: (r) => r.state },
    ],
    [],
  )
  const count = (c: Chip) => (c === 'All' ? rows.length : rows.filter((r) => chipOf(r) === c).length)
  return (
    <>
      <XTable
        title="ATM-wise reconciliation & variance details"
        cols={cols}
        rows={shown}
        filters={filters}
        rowKey={(r) => r.key}
        onRowClick={setOpen}
        fileName="ATM_Reconciliation_Variance"
        onExport={logExport('ATM-wise reconciliation')}
        minWidth={1400}
        toolbar={
          <>
            <Select
              value={chip}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setChip(e.target.value as Chip)}
              aria-label="Reconciliation status"
              title="Reconciliation status"
            >
              {(['All', 'Matched', 'Variance', 'Pending'] as Chip[]).map((c) => (
                <option key={c} value={c}>
                  {c === 'All' ? 'All statuses' : c} ({count(c)})
                </option>
              ))}
            </Select>
            {onAnalyze ? (
              <Button variant="secondary" size="sm" icon="sparkles" onClick={onAnalyze}>
                Analyse
              </Button>
            ) : null}
          </>
        }
      />
      {open ? <FrDetail row={open} onClose={() => setOpen(null)} /> : null}
    </>
  )
}

function VarianceChart({ rows }: { rows: FrRow[] }) {
  const data = useMemo(
    () =>
      rows
        .filter((r) => r.recon === 'Variance Found')
        .sort((a, b) => b.maxAbs - a.maxAbs)
        .slice(0, 12)
        .map((r) => ({ atm: r.atmId, mva: r.mVa ?? 0, fva: r.fVa ?? 0 })),
    [rows],
  )
  return (
    <ChartBox title="Payout reconciliation variance" sub="Top variance ATMs" empty={!data.length}>
      <Bars
        data={data}
        x="atm"
        format={money}
        series={[
          { key: 'mva', name: 'Manual vs auto', color: C.amber },
          { key: 'fva', name: 'File vs auto', color: C.red },
        ]}
      />
    </ChartBox>
  )
}

// ── cross-checks panel ─────────────────────────────────────────────────────
function InsightsPanel({ m, v, month }: { m: Model; v: View; month: string }) {
  const [runAt, setRunAt] = useState(() => new Date().toLocaleTimeString('en-IN'))
  const [nonce, setNonce] = useState(0)
  const items = useMemo(() => reconInsights(v, m.snap, month), [v, m.snap, month, nonce]) // eslint-disable-line react-hooks/exhaustive-deps
  const rerun = () => {
    setNonce((n) => n + 1)
    setRunAt(new Date().toLocaleTimeString('en-IN'))
    logPayout({
      by: actor(),
      area: 'AI Intelligence',
      ref: `Reconciliation ${ml(month)}`,
      action: 'AI cross-check analysis re-run (read-only)',
    })
  }
  return (
    <Panel
      title="Cross-checks"
      description={`Rule-based · last run ${runAt}`}
      icon="sparkles"
      action={
        <Button variant="secondary" size="sm" icon="refresh" onClick={rerun}>
          Run again
        </Button>
      }
    >
      <ul className="space-y-2.5">
        {items.map((it, i) => (
          <li key={i} className="flex items-start gap-2 text-xs text-ink-soft">
            <Icon name={toneIcon[it.tone][0]} size={14} className={`mt-px shrink-0 ${toneIcon[it.tone][1]}`} />
            <span>
              {it.to ? (
                <Link to={it.to} className="hover:text-brand-700 hover:underline">
                  {it.text}
                </Link>
              ) : (
                it.text
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-caption text-muted">Fixed rules over the loaded records; they never change any figure.</p>
    </Panel>
  )
}

// ── Consolidated ───────────────────────────────────────────────────────────
function ConsolidatedSection({ m, v, month, onAnalyze }: { m: Model; v: View; month: string; onAnalyze: () => void }) {
  const d = useMemo(() => {
    const src = (k: 'manual' | 'file' | 'auto') => {
      const ls = v.fr.map((r) => r[k]).filter(Boolean)
      const gross = sumP(ls.map((l) => l!.gross))
      const net = sumP(ls.map((l) => l!.net))
      return { n: ls.length, gross, ded: gross - net, net }
    }
    const s = { manual: src('manual'), file: src('file'), auto: src('auto') }
    const bmExp = m.snap.business.expenses.filter(
      (e) => v.bm.some((r) => r.month === e.month && r.site.atmId === e.atmId) && e.status !== 'Paid' && e.status !== 'Rejected',
    )
    return {
      s,
      bmExp,
      frSites: new Set(v.fr.map((r) => r.atmId)).size,
      bmSites: new Set(v.bm.map((r) => r.site.atmId)).size,
      tl: sumP(m.snap.tl.shares.filter((x) => !month || x.month === month).map((x) => x.share)),
      frPendingN: v.fr.filter((r) => r.payStatus !== 'Paid').length,
      kycN: new Set(v.fr.filter((r) => r.acct !== 'Verified').map((r) => r.frId)).size,
      utrN: v.fr.filter((r) => !r.line.utr).length,
      variance: v.fr.filter((r) => r.recon === 'Variance Found').length,
      missing: v.fr.filter((r) => r.recon === 'Data Pending').length,
      processed: v.fr.filter((r) => r.auto).length,
      frGross: sumP(v.fr.map((r) => r.line.gross)),
      frDed: sumP(v.fr.map((r) => r.line.gross - r.line.net)),
      frNet: sumP(v.fr.map((r) => r.line.net)),
      mfNet: sumP(v.mf.map((x) => x.net)),
      bmRecv: sumP(v.bm.map((r) => r.pnl.received)),
      bmTot: sumP(v.bm.map((r) => r.pnl.total)),
      bmNet: sumP(v.bm.map((r) => r.pnl.net)),
      partner: sumP(v.bm.map((r) => r.pnl.heads['Partner Share'])),
      bmIncomplete: v.bm.filter((r) => bmReconOf(r) === 'Pending').length,
    }
  }, [v, m.snap, month])
  const { s } = d
  const donut = [
    { name: 'Manual payout', value: s.manual.net, color: C.navy },
    { name: 'File-based payout', value: s.file.net, color: C.light },
    { name: 'Auto reconciliation', value: s.auto.net, color: C.green },
  ]
  const Diff = ({ a, b }: { a: number; b: number }) => (
    <span className={`font-semibold ${a - b < 0 ? 'text-danger-700' : a - b > 0 ? 'text-success-700' : 'text-ink-soft'}`}>
      {a - b < 0 ? '▼ ' : a - b > 0 ? '▲ ' : ''}
      {signed(a - b)}
    </span>
  )
  const r = m.snap.rules
  const stats: [string, string, Tone][] = [
    ['Total ATMs', String(v.fr.length), 'blue'],
    ['Processed', String(d.processed), 'green'],
    ['Variance found', String(d.variance), 'amber'],
    ['Data missing', String(d.missing), d.missing ? 'red' : 'gray'],
    ['Total payout (manual)', inr0(s.manual.net), 'purple'],
    ['Total payout (file)', inr0(s.file.net), 'blue'],
    ['Total payout (auto)', inr0(s.auto.net), 'green'],
  ]
  return (
    <div className="space-y-4">
      <Strip wrap>
        {stats.map(([l, val, t]) => (
          <span key={l}>
            {l} <span className={`font-semibold tabular-nums ${VAL[t]}`}>{val}</span>
          </span>
        ))}
      </Strip>
      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr_1fr]">
        <Panel title="Three-way payout comparison" description={`Franchise model · ${ml(month)}`} icon="scale">
          <div className="overflow-x-auto">
            <Table dense minWidth={560}>
              <thead>
                <tr>
                  <th>Particulars</th>
                  <th className="text-right">Manual payout</th>
                  <th className="text-right">File-based payout</th>
                  <th className="text-right">Auto reconciliation</th>
                  <th className="text-right">Manual vs auto</th>
                  <th className="text-right">File vs auto</th>
                </tr>
              </thead>
              <tbody>
                {(
                  [
                    ['Total gross revenue', 'gross'],
                    ['Total deductions (incl. TDS/GST)', 'ded'],
                    ['Net payout amount', 'net'],
                  ] as const
                ).map(([l, key]) => (
                  <tr key={key} className={`${key === 'net' ? 'bg-brand-50/50 font-semibold' : ''}`}>
                    <td>{l}</td>
                    <td className="text-right tabular-nums">{inr0(s.manual[key])}</td>
                    <td className="text-right tabular-nums">{inr0(s.file[key])}</td>
                    <td className="text-right tabular-nums">{inr0(s.auto[key])}</td>
                    <td className="text-right tabular-nums">
                      <Diff a={s.manual[key]} b={s.auto[key]} />
                    </td>
                    <td className="text-right tabular-nums">
                      <Diff a={s.file[key]} b={s.auto[key]} />
                    </td>
                  </tr>
                ))}
                <tr className="text-muted">
                  <td>Records</td>
                  <td className="text-right">{s.manual.n}</td>
                  <td className="text-right">{s.file.n}</td>
                  <td className="text-right">{s.auto.n}</td>
                  <td colSpan={2} />
                </tr>
              </tbody>
            </Table>
          </div>
          <p className="mt-2 text-caption text-muted">
            Variance formulas: Manual − Auto, File − Auto. Click an ATM below to trace each figure to its source line.
          </p>
        </Panel>
        <Panel title="Payout distribution" icon="chart">
          {sumP(donut.map((x) => x.value)) ? (
            <Donut
              data={donut}
              format={money}
              center={
                <div>
                  <div className="text-body font-semibold text-ink">{inr0(s.auto.net)}</div>
                  <div className="text-caption text-muted">Auto payout</div>
                </div>
              }
            />
          ) : (
            <p className="py-10 text-center text-xs text-muted">No Franchise payout records.</p>
          )}
        </Panel>
        <InsightsPanel m={m} v={v} month={month} />
      </div>

      <Panel title="Vertical-wise performance" description="Each vertical uses its own engine — figures are never merged" icon="settings">
        <div className="overflow-x-auto">
          <Table dense minWidth={720}>
            <thead>
              <tr>
                <th>Metric</th>
                <th>Franchise model</th>
                <th>Business model</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  [
                    'Sites',
                    <Link key="a" to={`/finance/franchise?month=${month}`} className="text-brand-700 hover:underline">
                      {d.frSites} franchise sites
                    </Link>,
                    <Link key="b" to={BM_LINK} className="text-brand-700 hover:underline">
                      {d.bmSites} BM sites
                    </Link>,
                  ],
                  ['Revenue / payout', `Eligible franchise gross revenue ${inr0(d.frGross)}`, `BM payout received ${inr0(d.bmRecv)}`],
                  [
                    'Deductions',
                    `Fixed fee, recovery, penalty, tax etc. ${inr0(d.frDed)}`,
                    `Rent and operating expenses ${inr0(d.bmTot)} (incl. partner share ${inr0(d.partner)})`,
                  ],
                  [
                    'Profit sharing',
                    `Team leader share ${inr0(d.tl)}${r.tlSharePct === null && r.tlShareFixed === null ? ' — TL rule pending' : ''}`,
                    r.superMfBmShare
                      ? `MF/Super MF contractual share: ${r.superMfBmShare}`
                      : 'MF/Super MF contractual share — pending Finance decision/06',
                  ],
                  [
                    'Final result',
                    <span key="c">
                      Franchisee {inr0(d.frNet)} ·{' '}
                      <Link to={mfLink(month)} className="text-brand-700 hover:underline">
                        MF {inr0(d.mfNet)}
                      </Link>{' '}
                      · remaining eligible profit {r.tlEligibleProfitBasis ? inr0(sumP(v.fr.map((x) => x.tlBase)) - d.tl) : 'pending'}
                    </span>,
                    <span key="d" className={`font-semibold ${d.bmNet >= 0 ? 'text-success-700' : 'text-danger-700'}`}>
                      Net BM {d.bmNet >= 0 ? 'profit' : 'loss'} {inr0(d.bmNet)}
                    </span>,
                  ],
                  [
                    'Pending items',
                    `Payout ${d.frPendingN} · KYC ${d.kycN} · UTR ${d.utrN}`,
                    `Expenses unpaid ${d.bmExp.length} (${inr0(sumP(d.bmExp.map((e) => e.amount - e.paid)))}) · bills / reconciliation pending ${d.bmIncomplete}`,
                  ],
                ] as [string, ReactNode, ReactNode][]
              ).map(([key, a, b]) => (
                <tr key={key}>
                  <td className="font-semibold">{key}</td>
                  <td>{a}</td>
                  <td>{b}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Franchise vs business model site distribution" empty={!d.frSites && !d.bmSites}>
          <Donut
            hole={false}
            data={[
              { name: 'Franchise model', value: d.frSites, color: C.navy },
              { name: 'Business model', value: d.bmSites, color: C.teal },
            ]}
          />
        </ChartBox>
        <VarianceChart rows={v.fr} />
      </div>
      <ReconTable rows={v.fr} onAnalyze={onAnalyze} />
    </div>
  )
}

// ── Franchise model ────────────────────────────────────────────────────────
function FranchiseSection({ m, v, month }: { m: Model; v: View; month: string }) {
  const d = useMemo(() => {
    const months = [...new Set(v.frTrend.map((r) => r.month))].sort()
    const trend = months.map((mo) => {
      const rs_ = v.frTrend.filter((r) => r.month === mo)
      return {
        month: ml(mo),
        gross: sumP(rs_.map((r) => r.line.gross)),
        net: sumP(rs_.map((r) => r.line.net)),
        mf: sumP(v.mfTrend.filter((x) => x.month === mo).map((x) => x.net)),
        mfRev: sumP(rs_.map((r) => r.line.mfRevenue)),
      }
    })
    const tl = m.snap.tl.rules.map((rule) => ({
      name: rule.tlName,
      base: sumP(v.fr.filter((r) => rule.siteAtmIds.includes(r.atmId)).map((r) => r.tlBase)),
      share: sumP(m.snap.tl.shares.filter((x) => x.tlId === rule.tlId && (!month || x.month === month)).map((x) => x.share)),
    }))
    return { trend, tl }
  }, [v, m.snap, month])
  type MfR = View['mf'][number]
  const mfCols = useMemo<XCol<MfR>[]>(
    () => [
      {
        label: 'Master franchise',
        value: (r) => r.mf,
        cell: (r) => (
          <Link to={mfLink(r.month, r.mf)} className="font-semibold text-brand-700 hover:underline">
            {r.mf}
          </Link>
        ),
      },
      { label: 'Super MF', value: (r) => r.smf },
      { label: 'Sites', kind: 'num', value: (r) => r.sites },
      { label: 'Franchisee net', kind: 'money', value: (r) => sumP(r.frRows.map((x) => x.line.net)) },
      { label: 'Net MF', kind: 'money', value: (r) => r.netMf },
      { label: 'Net MF payout', kind: 'money', value: (r) => r.net },
      { label: 'UTR', value: (r) => r.utr ?? '—' },
    ],
    [],
  )
  const links: [string, string][] = [
    ['Franchisee payout register', `/finance/franchise?month=${month}`],
    ['MF payout register', mfLink(month)],
    ['Super MF consolidated', `/finance/smf?month=${month}`],
    ['Team leader sharing', '/finance/team-leaders'],
  ]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {links.map(([l, to]) => (
          <LinkButton key={l} to={to} variant="secondary" size="sm" iconRight="arrowRight">
            {l}
          </LinkButton>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Monthly franchise payout trend" empty={!d.trend.length}>
          <Bars
            data={d.trend}
            x="month"
            format={money}
            series={[
              { key: 'gross', name: 'Gross revenue', color: C.blue },
              { key: 'net', name: 'Franchisee net payout', color: C.navy },
            ]}
          />
        </ChartBox>
        <ChartBox title="Monthly MF payout trend" empty={!d.trend.length}>
          <Lines
            data={d.trend}
            x="month"
            format={money}
            series={[
              { key: 'mfRev', name: 'Net MF revenue', color: C.purple },
              { key: 'mf', name: 'Net MF payout', color: C.teal },
            ]}
          />
        </ChartBox>
        <ChartBox
          title="Team leader share distribution"
          sub={m.snap.tl.shares.length ? undefined : 'No shares yet — eligible base shown'}
          empty={!d.tl.length}
        >
          <HBars
            data={d.tl}
            y="name"
            format={money}
            series={[
              { key: 'base', name: 'Eligible base (plan TL rates)', color: C.gray },
              { key: 'share', name: 'TL share (approved)', color: C.green },
            ]}
          />
        </ChartBox>
        <VarianceChart rows={v.fr} />
      </div>
      {m.snap.rules.tlEligibleProfitBasis === null ? (
        <Provisional>
          Team leader eligible profit, share type and allocation are pending Finance sign-off. No TL share is calculated with an assumed
          percentage.
        </Provisional>
      ) : null}
      <XTable
        title={`MF-wise franchise payout · ${ml(month)}`}
        cols={mfCols}
        rows={v.mf}
        filters={[{ label: 'Super MF', get: (r) => r.smf }]}
        rowKey={(r) => r.key}
        fileName="MF_Franchise_Payout"
        onExport={logExport('MF-wise franchise payout')}
      />
    </div>
  )
}

// ── Business model ─────────────────────────────────────────────────────────
const HEAD_COLORS = [C.navy, C.amber, C.teal, C.purple, C.blue, C.gray]
function bmTrendData(rows: BmRow[]) {
  const months = [...new Set(rows.map((r) => r.month))].sort()
  return months.map((mo) => {
    const rs_ = rows.filter((r) => r.month === mo)
    const row: Record<string, string | number> = {
      month: ml(mo),
      payout: sumP(rs_.map((r) => r.pnl.received)),
      expenses: sumP(rs_.map((r) => r.pnl.total)),
      profit: sumP(rs_.filter((r) => r.pnl.net > 0 && r.pnl.status === 'Profitable').map((r) => r.pnl.net)),
      loss: sumP(rs_.filter((r) => r.pnl.status === 'Loss Making').map((r) => r.pnl.net)),
    }
    EXPENSE_HEADS.forEach((h) => (row[h] = sumP(rs_.map((r) => r.pnl.heads[h]))))
    return row
  })
}
const netCls = (n: number) =>
  n > 0 ? 'font-semibold text-success-700' : n < 0 ? 'font-semibold text-danger-700' : 'font-semibold text-warning-700'

function BmPnlTable({ rows }: { rows: BmRow[] }) {
  const [open, setOpen] = useState<BmRow | null>(null)
  const cols = useMemo<XCol<BmRow>[]>(
    () => [
      { label: 'FY', value: (r) => r.fy },
      { label: 'Month', value: (r) => ml(r.month) },
      { label: 'Super MF', value: (r) => r.site.superMf },
      { label: 'Master franchise', value: (r) => r.site.mf },
      { label: 'BM category', value: (r) => r.categoryName },
      { label: 'ATM ID', value: (r) => r.site.atmId, cell: (r) => <span className="font-semibold text-brand-700">{r.site.atmId}</span> },
      { label: 'Site ID', value: (r) => r.site.siteId },
      { label: 'Business payout', kind: 'money', value: (r) => r.pnl.received },
      ...EXPENSE_HEADS.map((h) => ({
        label: h === 'Electricity Bill' ? 'Electricity' : h === 'Staff Expenses' ? 'Staff' : h === 'Other Expenses' ? 'Other' : h,
        kind: 'money' as const,
        value: (r: BmRow) => r.pnl.heads[h],
      })),
      { label: 'Total expenses', kind: 'money', value: (r) => r.pnl.total },
      {
        label: 'Net profit / loss',
        kind: 'money',
        value: (r) => r.pnl.net,
        cell: (r) => <span className={netCls(r.pnl.net)}>{inr2(r.pnl.net)}</span>,
      },
      { label: 'Margin', kind: 'pct', value: (r) => r.pnl.margin },
      { label: 'Expense payment', value: (r) => (r.pnl.outstanding ? `Outstanding ${inr0(r.pnl.outstanding)}` : 'Paid') },
      { label: 'Status', kind: 'status', value: (r) => r.pnl.status },
      {
        label: 'Actions',
        pin: true,
        value: () => '',
        cell: (r) => (
          <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setOpen(r)} aria-label={`View ${r.site.atmId}`}>
            View
          </Button>
        ),
      },
    ],
    [],
  )
  return (
    <>
      <XTable
        title="BM site-wise P&L register"
        cols={cols}
        rows={rows}
        filters={[
          { label: 'Status', get: (r) => r.pnl.status },
          { label: 'MF', get: (r) => r.site.mf },
        ]}
        rowKey={(r) => r.key}
        onRowClick={setOpen}
        fileName="BM_Site_PnL"
        onExport={logExport('BM site P&L')}
        minWidth={1800}
      />
      {open ? (
        <Modal
          open
          size="xl"
          title={`${open.site.atmId} · ${open.site.code}`}
          description={`${ml(open.month)} · ${open.categoryName} · MF ${open.site.mf}`}
          onClose={() => setOpen(null)}
          footer={
            <Link to={BM_LINK} className="text-body font-medium text-brand-700 hover:underline">
              Open in Business model
            </Link>
          }
        >
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            <Pill s={open.pnl.status} />
            <Kv
              items={[
                ['Payout reference', open.payout?.reference ?? 'No payout record'],
                ['Gross business payout', inr2(open.payout?.gross ?? 0)],
                ['Rent deducted at source', inr2(open.payout?.rentDeductedAtSource ?? 0)],
                ['Payout received', inr2(open.pnl.received)],
                ...EXPENSE_HEADS.map((h) => [`− ${h}`, inr2(open.pnl.heads[h])] as [string, string]),
                ['Total expenses', inr2(open.pnl.total)],
                ['Net profit / loss', inr2(open.pnl.net)],
                ['Margin', `${open.pnl.margin}%`],
                ['Outstanding (unpaid approved)', inr2(open.pnl.outstanding)],
                ['Missing mandatory heads', open.pnl.missing.join(', ') || 'None'],
              ]}
            />
            <p className="text-caption text-muted">
              Net = Payout received − Rent − Electricity − Housekeeping − Staff − Partner share − Other. Rent already deducted at source is
              not deducted again.
            </p>
            {open.rentRisk ? (
              <Provisional>Rent deducted at source AND recorded as an expense — potential double deduction.</Provisional>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  )
}

function BusinessSection({ v }: { v: View }) {
  const trend = useMemo(() => bmTrendData(v.bmTrend), [v.bmTrend])
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Business model payout vs expenses" empty={!trend.length}>
          <Bars
            data={trend}
            x="month"
            format={money}
            series={[
              { key: 'payout', name: 'Payout received', color: C.navy },
              { key: 'expenses', name: 'Expenses', color: C.amber },
            ]}
          />
        </ChartBox>
        <ChartBox title="Monthly expense category distribution" empty={!trend.length}>
          <Bars
            stacked
            data={trend}
            x="month"
            format={money}
            series={EXPENSE_HEADS.map((h, i) => ({ key: h, name: h, color: HEAD_COLORS[i % HEAD_COLORS.length] }))}
          />
        </ChartBox>
      </div>
      <BmPnlTable rows={v.bm} />
    </div>
  )
}

// ── Profit & loss ──────────────────────────────────────────────────────────
const DIST_COLORS: Record<string, string> = {
  Profitable: C.green,
  'Loss Making': C.red,
  'Break-even': C.amber,
  Incomplete: C.gray,
  'Reconciliation Pending': C.yellow,
}
const PNL_STATUSES = ['Profitable', 'Loss Making', 'Break-even', 'Incomplete', 'Reconciliation Pending']
function PnlSection({ m, v }: { m: Model; v: View }) {
  const d = useMemo(() => {
    const atms = new Set(v.bm.map((r) => `${r.month}|${r.site.atmId}`))
    const exps = m.snap.business.expenses.filter((e) => atms.has(`${e.month}|${e.atmId}`) && e.status !== 'Rejected')
    return {
      trend: bmTrendData(v.bmTrend),
      dist: PNL_STATUSES.map((s) => ({ name: s, value: v.bm.filter((r) => r.pnl.status === s).length, color: DIST_COLORS[s] })),
      operating: sumP(v.bm.map((r) => r.pnl.net)),
      cash: sumP(v.bm.map((r) => r.pnl.received)) - sumP(exps.map((e) => e.paid)),
      outstanding: sumP(exps.filter((e) => e.status !== 'Recorded').map((e) => e.amount - e.paid)),
      accrued: sumP(exps.filter((e) => e.status === 'Recorded').map((e) => e.amount)),
      mf: groupBm(v.bm, 'mf'),
      smf: groupBm(v.bm, 'smf'),
    }
  }, [v, m.snap])
  type G = (typeof d.mf)[number]
  const gcols = (label: string): XCol<G>[] => [
    { label, value: (r) => r.name },
    { label: 'Sites', kind: 'num', value: (r) => r.sites },
    { label: 'Payout', kind: 'money', value: (r) => r.received },
    { label: 'Expenses', kind: 'money', value: (r) => r.expenses },
    { label: 'Net', kind: 'money', value: (r) => r.net, cell: (r) => <span className={netCls(r.net)}>{inr2(r.net)}</span> },
    { label: 'Profitable', kind: 'num', value: (r) => r.profitable },
    { label: 'Loss', kind: 'num', value: (r) => r.loss },
    { label: 'Incomplete', kind: 'num', value: (r) => r.incomplete },
  ]
  const mfCols = useMemo(() => gcols('Master franchise'), []) // eslint-disable-line react-hooks/exhaustive-deps
  const smfCols = useMemo(() => gcols('Super MF'), []) // eslint-disable-line react-hooks/exhaustive-deps
  const tiles: [string, number, string, string][] = [
    [
      'Operating P&L (accrued)',
      d.operating,
      d.operating >= 0 ? 'text-success-700' : 'text-danger-700',
      'Payout received − applicable expenses',
    ],
    ['Cash position', d.cash, d.cash >= 0 ? 'text-success-700' : 'text-danger-700', 'Receipts − actual payments'],
    ['Outstanding liabilities', d.outstanding, 'text-warning-700', 'Approved / due but unpaid'],
    ['Recorded, not approved', d.accrued, 'text-ink-soft', 'Awaiting approval'],
  ]
  const rules = m.snap.rules
  return (
    <div className="space-y-4">
      <Strip wrap>
        {tiles.map(([l, val, cls, cap]) => (
          <span key={l} title={cap}>
            {l} <span className={`font-semibold tabular-nums ${cls}`}>{inr0(val)}</span>
          </span>
        ))}
      </Strip>
      <p className="text-caption text-muted">
        Operating profitability is shown separately from available cash; accrual vs cash treatment{' '}
        {rules.expenseAccounting ? `is "${rules.expenseAccounting}"` : 'is pending Finance decision'}.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartBox title="Business model profit vs loss" empty={!d.trend.length}>
          <Bars
            data={d.trend}
            x="month"
            format={money}
            series={[
              { key: 'profit', name: 'Profit (profitable sites)', color: C.green },
              { key: 'loss', name: 'Loss (loss-making sites)', color: C.red },
            ]}
          />
        </ChartBox>
        <ChartBox title="Site profitability distribution" empty={!v.bm.length}>
          <Donut hole={false} data={d.dist.filter((x) => x.value)} />
        </ChartBox>
      </div>
      <XTable
        title="MF-wise BM profitability"
        cols={mfCols}
        rows={d.mf}
        rowKey={(r) => r.name}
        fileName="MF_BM_Profitability"
        onExport={logExport('MF-wise BM profitability')}
      />
      <XTable
        title="Super MF-wise BM profitability (no double counting)"
        cols={smfCols}
        rows={d.smf}
        rowKey={(r) => r.name}
        fileName="SuperMF_BM_Profitability"
        onExport={logExport('Super MF BM profitability')}
      />
      <Provisional>
        BM operating profit is shown separately from any contractual MF / Super MF share. Share rules: {rules.mfShareRule ?? 'pending'};
        Super MF share: {rules.superMfBmShare ?? 'pending'}.
      </Provisional>
    </div>
  )
}

// ── Reconciliation analytics ───────────────────────────────────────────────
function ReconSection({ m, v, month, onAnalyze }: { m: Model; v: View; month: string; onAnalyze: () => void }) {
  const d = useMemo(() => {
    const st = [
      { name: 'Matched', value: v.fr.filter((r) => r.recon === 'Matched').length, color: C.green },
      { name: 'Variance Found', value: v.fr.filter((r) => r.recon === 'Variance Found').length, color: C.amber },
      { name: 'Data Pending', value: v.fr.filter((r) => r.recon === 'Data Pending').length, color: C.gray },
    ]
    const reasons = new Map<string, number>()
    v.fr
      .filter((r) => r.recon !== 'Matched')
      .forEach((r) => {
        const key = r.remark.replace(/ ₹[\d,.-]+$/, '').replace(/ difference.*$/, ' difference')
        reasons.set(key, (reasons.get(key) ?? 0) + 1)
      })
    const bm = PNL_STATUSES.map((s) => ({ name: s, value: v.bm.filter((r) => r.pnl.status === s).length }))
    return { st, reasons: [...reasons.entries()].map(([name, value]) => ({ name, value })), bm }
  }, [v])
  const tol = m.snap.rules.varianceTolerance
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartBox title="Franchise reconciliation status" sub={ml(month)} empty={!v.fr.length}>
          <Donut data={d.st} />
        </ChartBox>
        <ChartBox title="Exception reasons" empty={!d.reasons.length}>
          <HBars data={d.reasons} y="name" series={[{ key: 'value', name: 'ATMs', color: C.amber }]} />
        </ChartBox>
        <ChartBox title="BM reconciliation status" empty={!v.bm.length}>
          <HBars data={d.bm} y="name" series={[{ key: 'value', name: 'Sites', color: C.navy }]} />
        </ChartBox>
      </div>
      <p className="text-caption text-muted">
        Tolerance: {tol === null ? 'pending Finance decision (exact match applied)' : inr2(tol)}. Payouts with unresolved critical mismatch
        are never released automatically.
      </p>
      <ReconTable rows={v.fr} onAnalyze={onAnalyze} />
    </div>
  )
}

// ── Rule-based insights (the current page's "AI Financial Intelligence") ──────
const FEATURE_BORDER: Record<Feature['tone'], string> = {
  green: 'border-l-success-600',
  red: 'border-l-danger-600',
  amber: 'border-l-warning-500',
  blue: 'border-l-brand-500',
  gray: 'border-l-line-strong',
}
function FeatureCard({ f }: { f: Feature }) {
  const [more, setMore] = useState(false)
  const refs = more ? f.refs : f.refs.slice(0, 3)
  return (
    <div className={`rounded-lg border border-l-4 border-line bg-paper p-3.5 ${FEATURE_BORDER[f.tone]}`}>
      <div className="flex items-center gap-2">
        <h4 className="text-body font-semibold text-ink">{f.title}</h4>
        <span className="text-caption text-muted">{f.spec}</span>
      </div>
      <p className="mt-1.5 text-xs text-ink-soft">{f.summary}</p>
      {refs.length ? (
        <ul className="mt-2 space-y-1">
          {refs.map((r, i) => (
            <li key={`${r.ref}-${i}`} className="flex gap-2 text-label">
              {r.to ? (
                <Link to={r.to} className="shrink-0 font-semibold text-brand-700 hover:underline">
                  {r.ref}
                </Link>
              ) : (
                <span className="shrink-0 font-semibold">{r.ref}</span>
              )}
              <span className="text-muted">{r.detail}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {f.refs.length > 3 ? (
        <button type="button" onClick={() => setMore((x) => !x)} className="mt-1 text-caption font-semibold text-brand-700">
          {more ? 'Show less' : `Show all ${f.refs.length}`}
        </button>
      ) : null}
      <p className="mt-2 text-caption text-violet-800">
        <span className="font-semibold">Recommended action:</span> {f.action}
      </p>
    </div>
  )
}

function Ask({ m, v, month, alerts }: { m: Model; v: View; month: string; alerts: AiAlert[] }) {
  const [q, setQ] = useState('')
  const [ans, setAns] = useState<{ q: string; a: AiAnswer | null } | null>(null)
  const ask = (text: string) => {
    const t = text.trim()
    if (!t) return
    setQ(t)
    setAns({ q: t, a: askAi(t, m, v, month, alerts) })
    logPayout({ by: actor(), area: 'AI Intelligence', ref: 'Ask AI', action: `Query: ${t.slice(0, 120)}` })
  }
  return (
    <Panel
      title="Ask the payout records"
      description="Answers a fixed set of question patterns from the records for the selected filters"
      icon="message"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          ask(q)
        }}
        className="flex gap-2"
      >
        <Input
          value={q}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value)}
          placeholder="e.g. Which BM Site has the highest rent?"
          aria-label="Question"
        />
        <Button type="submit" icon="send">
          Ask
        </Button>
      </form>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {EXAMPLE_QUERIES.map((x) => (
          <button
            key={x}
            type="button"
            onClick={() => ask(x)}
            className="rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1 text-caption text-violet-800 hover:bg-violet-100"
          >
            {x}
          </button>
        ))}
      </div>
      {ans ? (
        <div className="mt-4 space-y-3">
          {!ans.a ? (
            <p className="rounded-lg bg-sunken px-3 py-2 text-xs text-ink-soft">
              “{ans.q}” does not match a supported question. Try one of the examples above — answers come only from payout records, never
              from guesses.
            </p>
          ) : (
            <>
              <div className="grid gap-2 rounded-lg border border-violet-200 bg-violet-50/50 p-3 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted">Answer: </span>
                  <span className="font-semibold">{ans.a.title}</span>
                </div>
                <div>
                  <span className="text-muted">Reporting period: </span>
                  {ans.a.period}
                </div>
                <div>
                  <span className="text-muted">Vertical: </span>
                  {ans.a.vertical}
                </div>
                <div className="sm:col-span-3">
                  <span className="text-muted">Calculation: </span>
                  {ans.a.explanation}
                </div>
                {ans.a.refs.length ? (
                  <div className="sm:col-span-3">
                    <span className="text-muted">Supporting ERP records: </span>
                    {ans.a.refs.map((r, i) => (
                      <span key={`${r.ref}-${i}`} className="mr-3">
                        {r.to ? (
                          <Link to={r.to} className="font-semibold text-brand-700 hover:underline">
                            {r.ref}
                          </Link>
                        ) : (
                          r.ref
                        )}{' '}
                        <span className="text-muted">({r.detail})</span>
                      </span>
                    ))}
                  </div>
                ) : null}
                <div className="text-violet-800 sm:col-span-3">
                  <span className="font-semibold">Recommended action:</span> {ans.a.action}
                </div>
              </div>
              {ans.a.columns.length ? (
                <ResultTable
                  data={{ columns: ans.a.columns, rows: ans.a.rows }}
                  fileName={`AI_${ans.a.title}`}
                  onExport={(n) =>
                    logPayout({ by: actor(), area: 'AI Intelligence', ref: ans.a!.title, action: `Exported AI answer (${n} rows)` })
                  }
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </Panel>
  )
}

// Alert reviews: API mode → server (GET / POST /payout/alert-reviews; Finance View to read, Finance Approve or Edit to
// review; audited). Without a backend → this browser's store, as in the current app.
type AlertReviewRec = { status: 'Acknowledged' | 'Dismissed'; by: string; at: string; note?: string }
type ServerReview = {
  alertId: string
  status: 'Acknowledged' | 'Dismissed'
  note?: string
  reviewer: { userId: string; name: string }
  at: string
}
type AlertReviews = {
  reviews: Record<string, AlertReviewRec>
  loading: boolean
  error: string | null
  reload: () => void
  save: (a: AiAlert, status: 'Acknowledged' | 'Dismissed', note: string) => Promise<void>
}
function useAlertReviews(): AlertReviews {
  const local = alertReviewStore.use()
  const server = useApi(async () => (apiEnabled ? (await get<{ items: ServerReview[] }>('/payout/alert-reviews')).items : []), [])
  const serverMap = useMemo(
    () =>
      Object.fromEntries(
        (server.data ?? []).map((r) => [r.alertId, { status: r.status, by: r.reviewer?.name ?? '', at: r.at, note: r.note }]),
      ) as Record<string, AlertReviewRec>,
    [server.data],
  )
  if (!apiEnabled)
    return {
      reviews: local,
      loading: false,
      error: null,
      reload: () => undefined,
      save: async (a, status, note) => {
        alertReviewStore.set((x) => ({ ...x, [a.id]: { status, by: actor(), at: new Date().toISOString(), note: note || undefined } }))
        logPayout({
          by: actor(),
          area: 'AI Alerts',
          ref: `${a.type} · ${a.ref}`,
          action: `Alert ${status.toLowerCase()}`,
          before: 'Open',
          after: `${status}${note ? ` — ${note}` : ''}`,
        })
      },
    }
  return {
    reviews: serverMap,
    loading: server.loading,
    error: server.error,
    reload: server.reload,
    save: async (a, status, note) => {
      const r = await post<ServerReview>('/payout/alert-reviews', { alertId: a.id, status, note, type: a.type, month: a.month, ref: a.ref })
      server.setData((cur) => [r, ...(cur ?? []).filter((x) => x.alertId !== r.alertId)])
    },
  }
}

type AlertRow = AiAlert & { review: string }
function AlertsTable({ alerts, rv }: { alerts: AiAlert[]; rv: AlertReviews }) {
  const role = useRole()
  const canFinance = useCanIn('Finance')
  const reviews = rv.reviews
  const [acting, setActing] = useState<{ a: AiAlert; status: 'Acknowledged' | 'Dismissed' } | null>(null)
  const [saving, setSaving] = useState(false)
  const rows = useMemo<AlertRow[]>(() => alerts.map((a) => ({ ...a, review: reviews[a.id]?.status ?? 'Open' })), [alerts, reviews])
  // API mode: the server's rule (Finance Approve or Edit); without a backend: the current app's global check.
  const allowed = apiEnabled ? canFinance('Approve') || canFinance('Edit') : can('Approve', role) || can('Edit', role)
  const openAct = (a: AiAlert, status: 'Acknowledged' | 'Dismissed') => {
    setActing({ a, status })
  }
  const cols = useMemo<XCol<AlertRow>[]>(
    () => [
      { label: 'Severity', kind: 'status', value: (r) => r.severity },
      { label: 'Alert', value: (r) => r.type, cell: (r) => <span className="font-semibold">{r.type}</span> },
      { label: 'Trigger', value: (r) => ALERT_TRIGGER[r.type] },
      { label: 'Vertical', value: (r) => r.vertical },
      { label: 'Month', value: (r) => r.month },
      {
        label: 'Reference',
        value: (r) => r.ref,
        cell: (r) =>
          r.to ? (
            <Link to={r.to} className="font-semibold text-brand-700 hover:underline">
              {r.ref}
            </Link>
          ) : (
            r.ref
          ),
      },
      { label: 'Detail', value: (r) => r.detail, className: 'max-w-[320px] whitespace-normal' },
      { label: 'Recommended action', value: (r) => r.action, className: 'max-w-[220px] whitespace-normal' },
      { label: 'Review', kind: 'status', value: (r) => r.review },
      {
        label: 'Actions',
        pin: true,
        value: () => '',
        cell: (r) =>
          r.review === 'Open' && allowed ? (
            <span className="flex gap-1.5">
              <Button size="sm" variant="success-outline" icon="check" onClick={() => openAct(r, 'Acknowledged')}>
                Acknowledge
              </Button>
              <Button size="sm" variant="danger-outline" icon="x" onClick={() => openAct(r, 'Dismissed')}>
                Dismiss
              </Button>
            </span>
          ) : (
            <span className="text-caption text-muted">{reviews[r.id] ? reviews[r.id].by : 'View only'}</span>
          ),
      },
    ],
    [allowed, reviews],
  )
  const save = async (note: string) => {
    if (!acting || saving) return
    const { a, status } = acting
    setSaving(true)
    try {
      await rv.save(a, status, note)
      toast(`Alert ${status.toLowerCase()}. No financial record was changed.`)
      setActing(null)
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ALREADY_REVIEWED') rv.reload()
      throw e // the dialog stays open and shows it
    } finally {
      setSaving(false)
    }
  }
  return (
    <>
      {!apiEnabled ? (
        <Alert tone="warning" title="Demo only: alert reviews">
          Acknowledge / dismiss decisions are kept in this browser only. They are not saved on the server, other users do not see them, and
          clearing the browser data removes them.
        </Alert>
      ) : rv.error ? (
        <Alert
          tone="error"
          title="Could not load alert reviews"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={rv.reload}>
              Retry
            </Button>
          }
        >
          {rv.error}
        </Alert>
      ) : null}
      <XTable
        title="Alerts"
        cols={cols}
        rows={rows}
        filters={[
          { label: 'Alert', get: (r) => r.type },
          { label: 'Review', get: (r) => r.review },
        ]}
        rowKey={(r) => r.id}
        fileName="AI_Alerts"
        onExport={(n) => logPayout({ by: actor(), area: 'AI Alerts', ref: 'AI Alerts', action: `Exported ${n} alerts` })}
        totals={false}
        minWidth={1500}
      />
      {acting ? (
        <ReasonDialog
          title={`${acting.status === 'Acknowledged' ? 'Acknowledge' : 'Dismiss'} alert`}
          description={`${acting.a.type} · ${acting.a.ref}`}
          confirmLabel={acting.status === 'Acknowledged' ? 'Acknowledge' : 'Dismiss'}
          tone={acting.status === 'Dismissed' ? 'danger' : 'primary'}
          label="Review note"
          required={acting.status === 'Dismissed'}
          minLength={3}
          maxLength={300}
          busy={saving}
          onClose={() => setActing(null)}
          onConfirm={save}
        >
          <p className="text-xs text-ink-soft">{acting.a.detail}</p>
          <p className="text-label text-muted">
            Reviewing an alert only records your decision. It does not approve, hold, release or modify any payout, account or rule — take
            any corrective action in the source module.
          </p>
        </ReasonDialog>
      ) : null}
    </>
  )
}

const INSIGHT_TABS = [
  { value: 'fr', label: 'Franchise model' },
  { value: 'bm', label: 'Business model' },
  { value: 'ask', label: 'Ask' },
  { value: 'alerts', label: 'Alerts' },
]
function Insights({ m, v, month }: { m: Model; v: View; month: string }) {
  const [tab, setTab] = useState('fr')
  const fr = useMemo(() => franchiseFeatures(v, m.snap, month), [v, m.snap, month])
  const bm = useMemo(() => bmFeatures(v, m.snap, month), [v, m.snap, month])
  const alerts = useMemo(() => buildAlerts(v, m.snap, month), [v, m.snap, month])
  const rv = useAlertReviews()
  const open = alerts.filter((a) => !rv.reviews[a.id]).length
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Icon name="sparkles" size={18} className="text-violet-600" />
        <h2 className="text-page font-semibold text-ink">Rule-based financial insights</h2>
        <Badge tone="violet">Rule-based · read-only</Badge>
        <span className="ml-auto text-xs text-muted">
          {open} open alerts of {alerts.length}
        </span>
      </div>
      <RulesNotice />
      <Tabs
        chips
        tabs={INSIGHT_TABS.map((t) => ({ ...t, count: t.value === 'alerts' ? open : undefined }))}
        value={tab}
        onChange={setTab}
      />
      {tab === 'fr' ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {fr.map((x) => (
            <FeatureCard key={x.key} f={x} />
          ))}
        </div>
      ) : null}
      {tab === 'bm' ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {bm.map((x) => (
            <FeatureCard key={x.key} f={x} />
          ))}
        </div>
      ) : null}
      {tab === 'ask' ? <Ask m={m} v={v} month={month} alerts={alerts} /> : null}
      {tab === 'alerts' ? <AlertsTable alerts={alerts} rv={rv} /> : null}
    </div>
  )
}
