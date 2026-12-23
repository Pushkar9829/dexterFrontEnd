// /finance/team-leaders/calculation — Team Leader monthly share calculation, approval and payment / UTR tracking.
// Same as the current screen: 7-step progress, payout month + source Franchise batch (best status first), provisional /
// approved eligible-profit basis notice, "Calculate & save for approval" (Create right; approved shares stay locked),
// calculation table (search rule / TL, state filter, CSV, BM sites excluded, duplicate-site flag, per-site tooltip) and the
// share records table (search share / TL / UTR, period / approval / payment filters, CSV, Review — Approve right,
// maker-checker, remarks to reject — and Payment / UTR — Edit right, UTR required when Paid, remarks for Hold).
// API mode: the calculation is confirmed only after the server accepted it.
import { ownEntryOk } from '@/lib/access'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from '@/lib/toast'
import { apiCalculateTl, apiEnabled } from '@/data/payoutApi'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import {
  inrP,
  logPayout,
  monthLabel,
  nowIso,
  pctOf,
  sumP,
  tlStore,
  useFinanceRules,
  usePayout,
  useTl,
  type Paise,
  type PayoutBatch,
  type TlRule,
  type TlShare,
} from '@/data/payout'
import { isBmSite, metaOf, newShareId, ruleActiveIn, tlMetaStore, tlShareMetaStore, valueLabel, type TlShareMeta } from './accounts/model'
import { Alert, Badge, Button, Card, DataTable, EmptyState, Field, Modal, Select, Textarea } from '@/ds/ui'
import { Status, type SelectEvent } from './shared'
import { Tabs } from '@/ds/kit'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { FIn, FSel } from './table'
import { TlFrame } from './TeamLeader'
import { decideTlShareOn, tlSharePayment } from './actions'
import { Stepper, type StepState } from '@/ds/Stepper'
import { currentUserName } from '@/lib/auth'

const BATCH_PRIORITY: PayoutBatch['status'][] = [
  'Completed',
  'Released',
  'Approved',
  'Pending Approval',
  'Validated',
  'Uploaded',
  'Draft',
  'On Hold',
]
const APPROVED_BATCH: PayoutBatch['status'][] = ['Completed', 'Released', 'Approved']
const STATES = ['Computed', 'Rule pending Finance approval', 'Rule not approved', 'Duplicate site mapping'] as const

type RowState = (typeof STATES)[number]
type CalcRow = {
  rule: TlRule
  state: RowState
  eligible: Paise
  share: Paise
  remaining: Paise
  sites: { atmId: string; eligible: Paise }[]
  bmExcluded: string[]
  dupSites: string[]
}

export default function TlCalculation() {
  const role = useRole()
  const { rules, shares } = useTl()
  const payout = usePayout()
  const finance = useFinanceRules()
  const ruleMeta = tlMetaStore.use()
  const shareMeta = tlShareMetaStore.use()
  const [busy, setBusy] = useState(false)

  const months = useMemo(() => [...new Set(payout.lines.map((l) => l.month))].sort().reverse(), [payout.lines])
  const [picked, setMonth] = useState('')
  const month = picked || months[0] || ''
  const [batchSel, setBatchSel] = useState('')
  const batches = useMemo(
    () =>
      payout.batches
        .filter((b) => b.month === month && b.vertical === 'Franchise Model' && b.status !== 'Rejected')
        .sort((a, b) => BATCH_PRIORITY.indexOf(a.status) - BATCH_PRIORITY.indexOf(b.status)),
    [payout.batches, month],
  )
  const batch = batches.find((b) => b.id === batchSel) ?? batches[0]
  const provisional = !finance.tlEligibleProfitBasis
  const basisLabel = provisional
    ? 'PROVISIONAL basis — Σ MF revenue on the site payout lines (Finance decision pending)'
    : `Approved basis: ${finance.tlEligibleProfitBasis} (computed from Σ MF revenue on the site lines — confirm mapping)`

  const rows: CalcRow[] = useMemo(() => {
    if (!batch) return []
    const byAtm = new Map<string, Paise>()
    payout.lines.filter((l) => l.batchId === batch.id).forEach((l) => byAtm.set(l.atmId, (byAtm.get(l.atmId) ?? 0) + l.mfRevenue))
    const live = rules.filter((r) => r.status !== 'Rejected' && !metaOf(ruleMeta, r.id).draft && ruleActiveIn(r, month))
    const count = new Map<string, number>()
    live.filter((r) => r.status === 'Approved').forEach((r) => r.siteAtmIds.forEach((a) => count.set(a, (count.get(a) ?? 0) + 1)))
    return live.map((r) => {
      const bmExcluded = r.siteAtmIds.filter(isBmSite)
      const sites = r.siteAtmIds.filter((a) => !bmExcluded.includes(a)).map((a) => ({ atmId: a, eligible: byAtm.get(a) ?? 0 }))
      const eligible = sumP(sites.map((s) => s.eligible))
      const dupSites = r.status === 'Approved' ? r.siteAtmIds.filter((a) => (count.get(a) ?? 0) > 1) : []
      const state: RowState =
        r.status !== 'Approved'
          ? 'Rule not approved'
          : dupSites.length
            ? 'Duplicate site mapping'
            : !r.value
              ? 'Rule pending Finance approval'
              : 'Computed'
      const share = state === 'Computed' ? (r.type === 'Percentage' ? pctOf(eligible, r.value) : r.value) : 0
      return { rule: r, state, eligible, share, remaining: eligible - share, sites, bmExcluded, dupSites }
    })
  }, [batch, payout.lines, rules, ruleMeta, month])

  const monthShares = shares.filter((s) => s.month === month)
  const computable = rows.filter((r) => r.state === 'Computed')

  const st = (ok: boolean, warn = false): StepState => (ok ? 'done' : warn ? 'warn' : 'todo')
  const allApproved = monthShares.length > 0 && monthShares.every((s) => s.approval === 'Approved')
  const allPaid = allApproved && monthShares.every((s) => s.payment === 'Paid')
  const steps = [
    {
      label: 'Franchise Model revenue',
      state: st(!!batch),
      note: batch ? `${batch.name} · ${batch.records} lines` : 'No payout batch for the month',
    },
    {
      label: 'Approved Franchisee / MF calculation',
      state: st(!!batch && APPROVED_BATCH.includes(batch.status), !!batch),
      note: batch ? `Batch ${batch.status}${APPROVED_BATCH.includes(batch.status) ? '' : ' — figures provisional'}` : undefined,
    },
    {
      label: 'Eligible franchise profit',
      state: st(!!batch && !provisional, !!batch),
      note: provisional ? 'Provisional basis' : 'Approved basis',
    },
    {
      label: 'TL profit share calculation',
      state: st(monthShares.length > 0, computable.length > 0 && !monthShares.length),
      note: `${computable.length} computable · ${rows.length - computable.length} blocked`,
    },
    {
      label: 'TL share allocation & approval',
      state: st(
        allApproved,
        monthShares.some((s) => s.approval !== 'Approved'),
      ),
      note: `${monthShares.filter((s) => s.approval === 'Approved').length}/${monthShares.length} approved`,
    },
    {
      label: 'TL payment / UTR tracking',
      state: st(allPaid, allApproved && !allPaid),
      note: `${monthShares.filter((s) => s.payment === 'Paid').length}/${monthShares.length} paid`,
    },
    {
      label: 'Remaining eligible franchise profit',
      state: st(allPaid),
      note: `${inrP(sumP(computable.map((r) => r.remaining)), 0)} remaining`,
    },
  ]

  const saveShares = async () => {
    if (!batch) return
    if (!can('Create', role)) {
      toast('Your role cannot save TL calculations.', 'error')
      return
    }
    const groups = new Map<string, CalcRow[]>()
    computable.forEach((r) => groups.set(r.rule.tlId, [...(groups.get(r.rule.tlId) ?? []), r]))
    if (!groups.size) {
      toast('Nothing to save — no approved rule with a Finance-approved share value for this month.', 'error')
      return
    }
    const user = currentUserName()
    const at = nowIso()
    const current = tlStore.get().shares
    const upserts: TlShare[] = []
    const metas: Record<string, TlShareMeta> = {}
    let locked = 0
    groups.forEach((rs, tlId) => {
      const existing = current.find((s) => s.month === month && s.tlId === tlId)
      if (existing && existing.approval === 'Approved') {
        locked++
        return
      }
      const id = existing?.id ?? newShareId()
      const eligible = sumP(rs.map((r) => r.eligible))
      const share = sumP(rs.map((r) => r.share))
      upserts.push({ id, month, tlId, tlName: rs[0].rule.tlName, eligibleProfit: eligible, share, approval: 'Pending', payment: 'Pending' })
      const prev = tlShareMetaStore.get()[id]
      metas[id] = {
        maker: user,
        basis: basisLabel,
        batchId: batch.id,
        sites: rs.flatMap((r) => r.sites),
        history: [
          ...(prev?.history ?? []),
          {
            at,
            by: user,
            action: existing ? 'Recalculated' : 'Calculated',
            detail: `Rules ${rs.map((r) => r.rule.id).join(', ')} · eligible ${inrP(eligible)} · share ${inrP(share)} · ${batch.name}`,
          },
        ],
      }
    })
    if (upserts.length) {
      tlStore.set((s) => ({ ...s, shares: [...s.shares.filter((x) => !upserts.some((u) => u.id === x.id)), ...upserts] }))
      tlShareMetaStore.set((all) => ({ ...all, ...metas }))
      logPayout({
        by: user,
        area: 'Team Leader',
        ref: `TL-${month}`,
        action: 'TL shares calculated',
        after: `${upserts.length} TLs · total ${inrP(sumP(upserts.map((u) => u.share)))} · ${batch.name}`,
      })
    }
    if (apiEnabled) {
      setBusy(true)
      const ok = await apiCalculateTl(month, batch.id)
      setBusy(false)
      if (!ok) return
    }
    toast(`${upserts.length} TL share(s) saved for approval${locked ? ` · ${locked} already approved (locked)` : ''}`)
  }

  // calculation table
  const [view, setView] = useState<'calc' | 'shares'>('calc')
  const [q1, setQ1] = useState('')
  const [fState, setFState] = useState('')
  const calcRows = rows.filter(
    (r) =>
      (!q1.trim() || [r.rule.id, r.rule.tlName, r.rule.tlId].some((v) => v.toLowerCase().includes(q1.trim().toLowerCase()))) &&
      (!fState || r.state === fState),
  )

  // share records
  const [q2, setQ2] = useState('')
  const [fAll, setFAll] = useState('')
  const [fAppr, setFAppr] = useState('')
  const [fPay, setFPay] = useState('')
  const shareRows = shares
    .filter((s) => (fAll === 'All months' || s.month === month) && (!fAppr || s.approval === fAppr) && (!fPay || s.payment === fPay))
    .filter((s) => !q2.trim() || [s.id, s.tlName, s.tlId, s.utr ?? ''].some((v) => v.toLowerCase().includes(q2.trim().toLowerCase())))
    .sort((a, b) => b.month.localeCompare(a.month) || a.tlName.localeCompare(b.tlName))
  const [dialog, setDialog] = useState<{ id: string; kind: 'decide' | 'pay' } | null>(null)
  const dShare = dialog ? shares.find((s) => s.id === dialog.id) : undefined

  return (
    <TlFrame
      current="calc"
      fill
      title="Team leader profit sharing"
      info="Monthly TL share from Franchise Model site profit. BM sites are never included."
      meta={
        <Badge>
          {rows.length} rule(s) active · {month ? monthLabel(month) : '—'}
        </Badge>
      }
    >
      <Card className="shrink-0">
        <Stepper steps={steps} />
      </Card>

      {/* run: month + source batch on one line, the basis notice as one line under it */}
      <Card className="shrink-0 px-3 py-2">
        <div className="flex items-center gap-2">
          <Select
            className="w-40 shrink-0"
            value={month}
            onChange={(e: SelectEvent) => {
              setMonth(e.target.value)
              setBatchSel('')
            }}
            aria-label="Payout month"
            title="Payout month"
          >
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </Select>
          <Select
            className="w-56 shrink-0"
            value={batch?.id ?? ''}
            onChange={(e: SelectEvent) => setBatchSel(e.target.value)}
            aria-label="Source payout batch"
            title="Source payout batch"
          >
            {batches.length ? null : <option value="">No batch for this month</option>}
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.id}
              </option>
            ))}
          </Select>
          <span
            className="min-w-0 flex-1 truncate text-label text-muted"
            title={batch ? `${batch.name} · ${batch.type} · ${batch.status}` : undefined}
          >
            {batch ? `${batch.name} · ${batch.type} · ${batch.status}` : ''}
          </span>
          <Button
            className="shrink-0"
            size="sm"
            icon="percent"
            disabled={!batch || !computable.length || !can('Create', role)}
            loading={busy}
            onClick={saveShares}
          >
            Calculate &amp; save for approval
          </Button>
        </div>
        {(() => {
          const note = `${provisional ? 'Provisional' : 'Approved'} eligible-profit basis. ${basisLabel}. Shares are never computed from an assumed default — a rule without a Finance-approved value shows “Rule pending Finance approval”.`
          return (
            <p className={`mt-1.5 truncate text-label ${provisional ? 'text-warning-700' : 'text-info-700'}`} title={note}>
              <b>{provisional ? 'Provisional' : 'Approved'} eligible-profit basis.</b> {basisLabel}. Shares are never computed from an
              assumed default — a rule without a Finance-approved value shows “Rule pending Finance approval”.
            </p>
          )
        })()}
      </Card>

      {/* the two tables: real section tabs, only the rows scroll */}
      <Card className="flex min-h-60 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-1">
          <Tabs
            chips
            className="mb-0! border-b-0!"
            value={view}
            onChange={(v: 'calc' | 'shares') => setView(v)}
            tabs={[
              { value: 'calc', label: `Calculation · ${month ? monthLabel(month) : '—'}`, count: rows.length },
              { value: 'shares', label: 'Share records — approval, payment & UTR', count: shareRows.length },
            ]}
          />
        </div>
        {view === 'calc' ? (
          <>
            <ListBar
              count={calcRows.length}
              of={rows.length}
              noun={['rule', 'rules']}
              view={
                <Select value={fState} onChange={(e: SelectEvent) => setFState(e.target.value)} aria-label="Calculation state">
                  <option value="">Any calculation state</option>
                  {STATES.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </Select>
              }
              search={{ value: q1, onChange: setQ1, placeholder: 'Search rule, TL', label: 'Search calculation' }}
            >
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                disabled={!calcRows.length}
                onClick={() => {
                  downloadCsv(
                    `tl-calculation-${month}`,
                    [
                      'Rule',
                      'TL ID',
                      'TL Name',
                      'Sites',
                      'Eligible Profit (₹)',
                      'Sharing',
                      'TL Share (₹)',
                      'Remaining (₹)',
                      'State',
                      'Basis',
                    ],
                    calcRows.map((r) => [
                      r.rule.id,
                      r.rule.tlId,
                      r.rule.tlName,
                      String(r.sites.length),
                      (r.eligible / 100).toFixed(2),
                      valueLabel(r.rule),
                      (r.share / 100).toFixed(2),
                      (r.remaining / 100).toFixed(2),
                      r.state,
                      basisLabel,
                    ]),
                  )
                  toast(`Downloaded ${calcRows.length} rows`)
                }}
              >
                Export CSV
              </Button>
            </ListBar>
            <DataTable
              numberFrom={0}
              rows={calcRows}
              rowKey={(r: CalcRow) => r.rule.id}
              minWidth={1050}
              empty={
                <EmptyState
                  icon="users"
                  title={batch ? 'No TL rules are active for this month.' : 'No Franchise payout batch exists for this month.'}
                />
              }
              columns={[
                {
                  key: 'rule',
                  header: 'Rule',
                  cell: (r: CalcRow) => (
                    <Link
                      to={`/finance/team-leaders/${r.rule.id}`}
                      className="font-medium whitespace-nowrap text-brand-700 hover:underline"
                    >
                      {r.rule.id}
                    </Link>
                  ),
                },
                {
                  key: 'tl',
                  header: 'Team leader',
                  cell: (r: CalcRow) => (
                    <span className="block whitespace-nowrap">
                      <span className="block font-medium text-ink">{r.rule.tlName}</span>
                      <span className="block text-caption text-muted">{r.rule.tlId}</span>
                    </span>
                  ),
                },
                {
                  key: 'sites',
                  header: 'Sites (FR)',
                  cell: (r: CalcRow) => (
                    <span title={r.sites.map((s) => `${s.atmId}: ${inrP(s.eligible)}`).join('\n')}>
                      {r.sites.filter((s) => s.eligible).length}/{r.sites.length} with data
                      {r.bmExcluded.length ? <span className="ml-1 text-warning-700">· {r.bmExcluded.length} BM excluded</span> : null}
                    </span>
                  ),
                },
                {
                  key: 'elig',
                  header: 'Eligible franchise profit',
                  align: 'right',
                  cell: (r: CalcRow) => (
                    <span className="whitespace-nowrap tabular-nums">
                      {inrP(r.eligible)}
                      {provisional ? <span className="ml-1 text-caption font-semibold text-warning-700">PROVISIONAL</span> : null}
                    </span>
                  ),
                },
                { key: 'val', header: 'Sharing', cell: (r: CalcRow) => valueLabel(r.rule) },
                {
                  key: 'share',
                  header: 'TL share',
                  align: 'right',
                  cell: (r: CalcRow) =>
                    r.state === 'Computed' ? (
                      <b className="whitespace-nowrap tabular-nums">{inrP(r.share)}</b>
                    ) : (
                      <span className="text-warning-700">
                        {r.state === 'Rule pending Finance approval' ? 'Rule pending Finance approval' : '—'}
                      </span>
                    ),
                },
                {
                  key: 'rem',
                  header: 'Remaining eligible profit',
                  align: 'right',
                  cell: (r: CalcRow) => (
                    <span className={`whitespace-nowrap tabular-nums ${r.remaining < 0 ? 'text-danger-700' : ''}`}>
                      {r.state === 'Computed' ? inrP(r.remaining) : '—'}
                    </span>
                  ),
                },
                {
                  key: 'st',
                  header: 'State',
                  cell: (r: CalcRow) => (
                    <span className="block">
                      <Badge tone={r.state === 'Computed' ? 'success' : r.state === 'Duplicate site mapping' ? 'danger' : 'warning'}>
                        {r.state}
                      </Badge>
                      {r.dupSites.length ? (
                        <span className="mt-0.5 block text-caption text-danger-700">{r.dupSites.join(', ')}</span>
                      ) : null}
                    </span>
                  ),
                },
              ]}
            />
          </>
        ) : (
          <>
            <ListBar
              count={shareRows.length}
              noun={['record', 'records']}
              view={
                <Select value={fAll} onChange={(e: SelectEvent) => setFAll(e.target.value)} aria-label="Period">
                  <option value="">Selected month</option>
                  <option value="All months">All months</option>
                </Select>
              }
              search={{ value: q2, onChange: setQ2, placeholder: 'Search share ID, TL, UTR', label: 'Search share records' }}
            >
              <FiltersButton
                count={[fAppr, fPay].filter(Boolean).length}
                onReset={() => {
                  setFAppr('')
                  setFPay('')
                }}
              >
                <FilterField label="Approval">
                  <Select value={fAppr} onChange={(e: SelectEvent) => setFAppr(e.target.value)} aria-label="Approval">
                    <option value="">Any approval</option>
                    {['Pending', 'Approved', 'Rejected'].map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </FilterField>
                <FilterField label="Payment">
                  <Select value={fPay} onChange={(e: SelectEvent) => setFPay(e.target.value)} aria-label="Payment">
                    <option value="">Any payment</option>
                    {['Pending', 'Paid', 'Hold'].map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              </FiltersButton>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                disabled={!shareRows.length}
                onClick={() => {
                  downloadCsv(
                    'tl-shares',
                    [
                      'Share ID',
                      'Month',
                      'TL ID',
                      'TL Name',
                      'Eligible Profit (₹)',
                      'TL Share (₹)',
                      'Remaining (₹)',
                      'Approval',
                      'Payment',
                      'UTR',
                      'Maker',
                      'Checker',
                      'Basis',
                    ],
                    shareRows.map((s) => {
                      const m = shareMeta[s.id]
                      return [
                        s.id,
                        s.month,
                        s.tlId,
                        s.tlName,
                        (s.eligibleProfit / 100).toFixed(2),
                        (s.share / 100).toFixed(2),
                        ((s.eligibleProfit - s.share) / 100).toFixed(2),
                        s.approval,
                        s.payment,
                        s.utr ?? '',
                        m?.maker ?? '',
                        m?.checker ?? '',
                        m?.basis ?? '',
                      ]
                    }),
                  )
                  toast(`Downloaded ${shareRows.length} records`)
                }}
              >
                Export CSV
              </Button>
            </ListBar>
            <DataTable
              numberFrom={0}
              rows={shareRows}
              rowKey={(s: TlShare) => s.id}
              minWidth={1100}
              empty={<EmptyState icon="inbox" title="No TL share records yet" description="Calculate and save above." />}
              columns={[
                {
                  key: 'id',
                  header: 'Share ID',
                  cell: (s: TlShare) => <span className="font-mono text-label whitespace-nowrap">{s.id}</span>,
                },
                { key: 'm', header: 'Month', cell: (s: TlShare) => <span className="whitespace-nowrap">{monthLabel(s.month)}</span> },
                {
                  key: 'tl',
                  header: 'Team leader',
                  cell: (s: TlShare) => (
                    <span className="block whitespace-nowrap">
                      <span className="block font-medium text-ink">{s.tlName}</span>
                      <span className="block text-caption text-muted">{s.tlId}</span>
                    </span>
                  ),
                },
                {
                  key: 'el',
                  header: 'Eligible profit',
                  align: 'right',
                  cell: (s: TlShare) => <span className="whitespace-nowrap tabular-nums">{inrP(s.eligibleProfit)}</span>,
                },
                {
                  key: 'sh',
                  header: 'TL share',
                  align: 'right',
                  cell: (s: TlShare) => <b className="whitespace-nowrap tabular-nums">{inrP(s.share)}</b>,
                },
                {
                  key: 'rem',
                  header: 'Remaining',
                  align: 'right',
                  cell: (s: TlShare) => <span className="whitespace-nowrap tabular-nums">{inrP(s.eligibleProfit - s.share)}</span>,
                },
                { key: 'ap', header: 'Approval', cell: (s: TlShare) => <Status value={s.approval} /> },
                {
                  key: 'pay',
                  header: 'Payment',
                  cell: (s: TlShare) => (
                    <Badge tone={s.payment === 'Paid' ? 'success' : s.payment === 'Hold' ? 'danger' : 'warning'}>{s.payment}</Badge>
                  ),
                },
                {
                  key: 'utr',
                  header: 'UTR',
                  cell: (s: TlShare) => <span className="font-mono text-label whitespace-nowrap">{s.utr ?? '—'}</span>,
                },
                {
                  key: 'mc',
                  header: 'Maker / checker',
                  cell: (s: TlShare) => (
                    <span className="whitespace-nowrap">{`${shareMeta[s.id]?.maker ?? '—'} / ${shareMeta[s.id]?.checker ?? '—'}`}</span>
                  ),
                },
                {
                  key: 'act',
                  header: 'Actions',
                  cell: (s: TlShare) =>
                    s.approval === 'Pending' ? (
                      <Button
                        icon="eye"
                        variant="brand-outline"
                        size="sm"
                        disabled={!can('Approve', role)}
                        onClick={() => setDialog({ id: s.id, kind: 'decide' })}
                      >
                        Review
                      </Button>
                    ) : s.approval === 'Approved' ? (
                      <Button
                        icon="wallet"
                        variant="brand-outline"
                        size="sm"
                        disabled={!can('Edit', role)}
                        onClick={() => setDialog({ id: s.id, kind: 'pay' })}
                      >
                        Payment / UTR
                      </Button>
                    ) : (
                      <span className="text-caption whitespace-nowrap text-muted">Recalculate to resubmit</span>
                    ),
                },
              ]}
            />
          </>
        )}
      </Card>

      {dialog && dShare ? (
        <ShareDialog
          key={`${dialog.id}-${dialog.kind}`}
          share={dShare}
          kind={dialog.kind}
          meta={shareMeta[dShare.id]}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </TlFrame>
  )
}

function ShareDialog({ share, kind, meta, onClose }: { share: TlShare; kind: 'decide' | 'pay'; meta?: TlShareMeta; onClose: () => void }) {
  const [note, setNote] = useState('')
  const [payment, setPayment] = useState<TlShare['payment']>(share.payment)
  const [utr, setUtr] = useState(share.utr ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const self = !ownEntryOk() && kind === 'decide' && meta?.maker === currentUserName()
  const decide = async (approve: boolean) => {
    setBusy(true)
    setErr('')
    const r = await decideTlShareOn(share, approve, note)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast(`${share.id} ${approve ? 'approved' : 'rejected'}`)
    onClose()
  }
  const pay = async () => {
    setBusy(true)
    setErr('')
    const r = await tlSharePayment(share, payment, utr, note)
    setBusy(false)
    if (!r.ok) return setErr(r.error)
    toast(`Payment status saved for ${share.tlName}`)
    onClose()
  }
  return (
    <Modal
      size="lg"
      open
      title={kind === 'decide' ? `Approve TL share ${share.id}` : `Payment · ${share.tlName}`}
      description={`${monthLabel(share.month)} · share ${inrP(share.share)} of ${inrP(share.eligibleProfit)}`}
      onClose={onClose}
      footer={
        kind === 'decide' ? (
          <>
            <Button icon="arrowLeft" variant="secondary" onClick={onClose}>
              Back
            </Button>
            <Button variant="danger-outline" icon="x" disabled={self || busy} onClick={() => decide(false)}>
              Reject
            </Button>
            <Button icon="check" disabled={self} loading={busy} onClick={() => decide(true)}>
              Approve
            </Button>
          </>
        ) : (
          <>
            <Button icon="arrowLeft" variant="secondary" onClick={onClose}>
              Back
            </Button>
            <Button icon="check" loading={busy} onClick={pay}>
              Save
            </Button>
          </>
        )
      }
    >
      <div className="space-y-3">
        {self ? <Alert tone="error">Maker-checker: you calculated this share, so another user must approve it.</Alert> : null}
        {meta ? (
          <div className="rounded-lg border border-line p-3 text-body">
            <div>
              <b>Basis:</b> {meta.basis}
            </div>
            <div>
              <b>Source batch:</b> {meta.batchId} · {meta.sites.length} sites
            </div>
          </div>
        ) : null}
        {kind === 'pay' ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FSel
              label="Payment status"
              required
              value={payment}
              all={null}
              options={['Pending', 'Paid', 'Hold']}
              onChange={(v) => {
                setPayment(v as TlShare['payment'])
                setErr('')
              }}
            />
            <FIn
              label="UTR"
              required={payment === 'Paid'}
              value={utr}
              disabled={payment !== 'Paid'}
              maxLength={22}
              onChange={(v) => {
                setUtr(v.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                setErr('')
              }}
              hint="10–22 letters / digits"
            />
          </div>
        ) : null}
        <Field label={kind === 'decide' ? 'Remarks (required to reject)' : 'Remarks (required for Hold)'} error={err || undefined}>
          <Textarea
            value={note}
            rows={2}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              setNote(e.target.value)
              setErr('')
            }}
          />
        </Field>
      </div>
    </Modal>
  )
}
