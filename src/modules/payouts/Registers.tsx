// /finance/franchise, /mf, /smf: payout registers. Same as the current screens:
// - filters in the URL (month — empty = all months, default latest — source, atm, mf, smf, status) so figure links
//   from the analytics page and AI findings (frLink / mfLink) land on the same rows;
// - Franchisee register: all 19 components, PAN shown in full to Super Admin / Admin / Finance Team only (masked
//   otherwise), search, reconciliation / state filters, totals, CSV (logged), row → every source side by side;
// - MF register: hold / recovery / debit / credit / TDS % / UTR / paid date per MF (Finance roles), audited;
//   view source lines; - Super MF: MF payouts by Super MF + the separate BM operating P&L table.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { DEDUCTION_LABELS, financeRulesStore, logPayout, monthLabel, sumP, toPaise, type Deductions, type PayoutLine } from '@/data/payout'
import { maskPan } from '@/lib/mask'
import { useRole } from '@/lib/rbac'
import { accessCan } from '@/lib/access'
import { toast } from '@/lib/toast'
import { frLink, mfLink, MONTHLY_LINK, ml } from './overview/ai'
import {
  actor,
  buildMfRows,
  buildSmfRows,
  emptyFilters,
  filterBm,
  filterFr,
  groupBm,
  inr2,
  logExport,
  mfAdjStore,
  mfKey,
  rs,
  signed,
  useModel,
  type FrRow,
  type MfAdj,
  type MfRow,
  type SmfRow,
} from './overview/compute'
import { CRISP_SCOPE, Button, Card, Input, Modal, PageHeader } from '@/ds/ui'
import { fmtDay } from '@/lib/format'
import { Tabs } from '@/ds/kit'
import { isNetworkCrm } from '@/lib/auth'
import ReleasedPayouts from './ReleasedPayouts'
import { AreaTabs, NoteLine, PayoutDataNotice, dateTime } from './shared'
import { BAR, FIn, FSel, Kv, Pill, RowSel, XTable, type XCol, type XFilter } from './table'
import { Table } from '@/ds/Table'

const FIN_ROLES = ['Super Admin', 'Admin', 'Finance Team']
const REGISTERS = [
  { value: '/finance/franchise', label: 'Franchisee' },
  { value: '/finance/mf', label: 'Master franchise' },
  { value: '/finance/smf', label: 'Super master franchise' },
]

/** Month and hierarchy selectors in the URL (`month` present but empty = all months; absent = latest month). */
function useRegisterFilters() {
  const m = useModel()
  const [params, setParams] = useSearchParams()
  const month = params.has('month') ? (params.get('month') ?? '') : m.latestMonth
  const get = (k: string) => params.get(k) ?? ''
  const set = (k: string) => (val: string) =>
    setParams(
      (prev) => {
        const n = new URLSearchParams(prev)
        if (k === 'month') n.set('month', val)
        else if (val) n.set(k, val)
        else n.delete(k)
        return n
      },
      { replace: true },
    )
  return { m, month, get, set }
}

function Frame({ current, title, sub, children }: { current: string; title: string; sub: string; children: React.ReactNode }) {
  const navigate = useNavigate()
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/franchise" />
      <PayoutDataNotice />
      <PageHeader title={title} info={sub} singleLine />
      <Tabs chips className="!mb-3" value={current} onChange={(v: string) => v !== current && navigate(v)} tabs={REGISTERS} />
      <div className="flex min-h-0 flex-1 flex-col gap-2">{children}</div>
    </div>
  )
}

function MonthSelect({ m, value, onChange }: { m: ReturnType<typeof useModel>; value: string; onChange: (v: string) => void }) {
  return (
    <RowSel
      label="Payout month"
      value={value}
      onChange={onChange}
      options={m.months.map((x) => ({ value: x, label: monthLabel(x) }))}
      all="All months"
    />
  )
}

// ── every source of one franchise site-month, side by side ──────────────
const COMPONENTS: { label: string; get: (l: PayoutLine) => number; money?: boolean }[] = [
  { label: '01 Cash (count)', get: (l) => l.txn.cash },
  { label: '02 Non Cash (count)', get: (l) => l.txn.nonCash },
  { label: '03 Post Cash (count)', get: (l) => l.txn.postCash },
  { label: '04 Post Non Cash (count)', get: (l) => l.txn.postNonCash },
  { label: '05 Deposit (count)', get: (l) => l.txn.deposit },
  { label: '06 Franchisee Gross Revenue', get: (l) => l.gross, money: true },
  ...(
    [
      'fixedFee',
      'negativeFixedFee',
      'iciciSr',
      'ntPenalty',
      'alf',
      'recovery',
      'waiver',
      'additionalRecovery',
      'credit',
    ] as (keyof Deductions)[]
  ).map((k, i) => ({
    label: `${String(7 + i).padStart(2, '0')} ${DEDUCTION_LABELS[k]}`,
    get: (l: PayoutLine) => l.ded[k],
    money: true,
  })),
  { label: '16 FR Payout Without TDS', get: (l) => l.withoutTds, money: true },
  { label: '17 TDS / GST %', get: (l) => l.taxPct },
  { label: '18 TDS / GST Amount', get: (l) => l.taxAmt, money: true },
  { label: '19 Net Payout', get: (l) => l.net, money: true },
]

export function FrDetail({ row, onClose }: { row: FrRow; onClose: () => void }) {
  const srcs: [string, PayoutLine | undefined][] = [
    ['Manual', row.manual],
    ['File-Based', row.file],
    ['Auto', row.auto],
  ]
  return (
    <Modal
      title={`${row.atmId} · ${row.frName}`}
      description={`${ml(row.month)} · Site ${row.siteId} · MF ${row.mfName}`}
      onClose={onClose}
      size="2xl"
      footer={
        <>
          <Link to={frLink(row.atmId, row.month)} onClick={onClose} className="text-body font-medium text-brand-700 hover:underline">
            Open in Franchisee register
          </Link>
          <Link to={MONTHLY_LINK} className="text-body font-medium text-brand-700 hover:underline sm:ml-4">
            Correct in Monthly Payout
          </Link>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Pill s={row.recon} />
        <Pill s={row.payStatus} />
        <span className="text-label text-muted">AI remark: {row.remark}</span>
      </div>
      <div className="scrollbar-thin max-h-[45vh] overflow-auto rounded-lg border border-line">
        <Table dense>
          <thead>
            <tr>
              <th>Component</th>
              {srcs.map(([n, l]) => (
                <th key={n} className="text-right">
                  {n}
                  {l ? '' : ' (missing)'}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPONENTS.map((c) => {
              const vals = srcs.map(([, l]) => (l ? c.get(l) : null))
              const differ = new Set(vals.filter((x) => x !== null)).size > 1
              return (
                <tr key={c.label} className={`${differ ? 'bg-warning-50' : ''}`}>
                  <td>{c.label}</td>
                  {vals.map((x, i) => (
                    <td key={i} className="text-right tabular-nums">
                      {x === null ? '—' : c.money ? inr2(x) : x}
                    </td>
                  ))}
                </tr>
              )
            })}
          </tbody>
        </Table>
      </div>
      <div className="mt-3">
        <Kv
          items={srcs
            .map(
              ([n, l]) =>
                [`${n} record`, l ? `${l.id} · batch ${l.batchId} · plan ${l.planCode ?? '—'}` : 'Not available'] as [string, string],
            )
            .concat([
              ['Manual vs Auto', row.mVa === null ? '—' : signed(row.mVa)],
              ['File vs Auto', row.fVa === null ? '—' : signed(row.fVa)],
              ['Manual vs File', row.mVf === null ? '—' : signed(row.mVf)],
              ['UTR / Paid date', `${row.line.utr ?? '—'} / ${fmtDay(row.line.paidDate)}`],
            ])}
        />
      </div>
    </Modal>
  )
}

// ── Franchisee payout register ───────────────────────────────────────────
type RegRow = { r: FrRow; l: PayoutLine }
/** An SMF / MF / franchise sees the released payouts of its network; the register itself is Dexter's working paper. */
export function FranchiseRegister() {
  return isNetworkCrm() ? <ReleasedPayouts /> : <FranchisePayouts />
}
function FranchisePayouts() {
  const { m, month, get, set } = useRegisterFilters()
  const role = useRole()
  const showPan = accessCan('finance.payouts', 'Edit', FIN_ROLES.includes(role), role)
  const source = get('source') || 'Payable'
  const [open, setOpen] = useState<FrRow | null>(null)
  const atm = get('atm')
  const mf = get('mf')
  const smf = get('smf')
  const status = get('status')
  const rows = useMemo<RegRow[]>(() => {
    const fr = filterFr(m.frAll, { ...emptyFilters(month, ''), atm, mf, smf, payoutStatus: status })
    return fr
      .map((r) => ({ r, l: source === 'Payable' ? r.line : source === 'Manual' ? r.manual : source === 'File-Based' ? r.file : r.auto }))
      .filter((x): x is RegRow => !!x.l)
  }, [m, month, source, atm, mf, smf, status])
  const cols = useMemo<XCol<RegRow>[]>(() => {
    const d = (k: keyof PayoutLine['ded']) => (x: RegRow) => x.l.ded[k]
    const netFr = (x: RegRow) => {
      const e = x.l.ded
      return x.l.gross - e.fixedFee - e.iciciSr - e.ntPenalty - e.alf - e.recovery + e.negativeFixedFee + e.waiver
    }
    return [
      { label: 'Month', value: (x) => ml(x.r.month) },
      { label: 'ATM ID', value: (x) => x.r.atmId, cell: (x) => <span className="font-semibold text-brand-700">{x.r.atmId}</span> },
      { label: 'Site ID', value: (x) => x.r.siteId },
      { label: 'Franchisee', value: (x) => x.r.frName },
      { label: 'MF', value: (x) => x.r.mfName },
      { label: 'Super MF', value: (x) => x.r.smfName },
      { label: 'Source', value: (x) => x.l.source },
      { label: 'Batch', value: (x) => x.l.batchId },
      { label: 'Plan', value: (x) => x.l.planCode ?? '—' },
      { label: '01 Cash', kind: 'num', value: (x) => x.l.txn.cash },
      { label: '02 Non Cash', kind: 'num', value: (x) => x.l.txn.nonCash },
      { label: '03 Post Cash', kind: 'num', value: (x) => x.l.txn.postCash },
      { label: '04 Post Non Cash', kind: 'num', value: (x) => x.l.txn.postNonCash },
      { label: '05 Deposit', kind: 'num', value: (x) => x.l.txn.deposit },
      { label: '06 FR Gross Revenue', kind: 'money', value: (x) => x.l.gross },
      { label: '07 Fixed Fee / CRA', kind: 'money', value: d('fixedFee') },
      { label: '08 Negative Fixed Fee', kind: 'money', value: d('negativeFixedFee') },
      { label: '09 ICICI SR Recovery', kind: 'money', value: d('iciciSr') },
      { label: '10 NT Penalty', kind: 'money', value: d('ntPenalty') },
      { label: '11 ALF Charges', kind: 'money', value: d('alf') },
      { label: '12 Recovery', kind: 'money', value: d('recovery') },
      { label: '13 Waiver', kind: 'money', value: d('waiver') },
      { label: 'Net Franchisee', kind: 'money', value: netFr },
      { label: '14 Additional Recovery', kind: 'money', value: d('additionalRecovery') },
      { label: '15 Credit Amount', kind: 'money', value: d('credit') },
      { label: '16 FR Payout w/o TDS', kind: 'money', value: (x) => x.l.withoutTds },
      { label: '17 TDS/GST %', kind: 'pct', value: (x) => x.l.taxPct },
      { label: '18 TDS/GST Amount', kind: 'money', value: (x) => x.l.taxAmt },
      { label: '19 Net Payout', kind: 'money', value: (x) => x.l.net, cell: (x) => <span className="font-semibold">{inr2(x.l.net)}</span> },
      { label: 'PAN', value: (x) => (showPan ? x.l.pan : maskPan(x.l.pan)) },
      { label: 'Release Date', value: (x) => x.l.releaseDate ?? '—' },
      { label: 'Credit Status', value: (x) => x.l.creditStatus ?? '—' },
      { label: 'Paid Date', value: (x) => fmtDay(x.l.paidDate) },
      { label: 'UTR', value: (x) => x.l.utr ?? '—' },
      { label: 'Payout Status', kind: 'status', value: (x) => x.r.payStatus },
      { label: 'Reconciliation', kind: 'status', value: (x) => x.r.recon },
    ]
  }, [showPan])
  const filters = useMemo<XFilter<RegRow>[]>(
    () => [
      { label: 'Reconciliation', get: (x) => x.r.recon },
      { label: 'State', get: (x) => x.r.state },
    ],
    [],
  )
  const opts = useMemo(
    () => ({ mf: [...new Set(m.frAll.map((r) => r.mfName))].sort(), smf: [...new Set(m.frAll.map((r) => r.smfName))].sort() }),
    [m],
  )
  return (
    <Frame
      current="/finance/franchise"
      title="Franchisee payout register"
      sub="Every franchisee payout line with all 19 calculation components. Formula, tax treatment and rounding are provisional until Finance approval."
    >
      <Card className={BAR}>
        <RowSel
          label="Payout status"
          value={status}
          onChange={set('status')}
          options={['Pending', 'Paid', 'Hold', 'Failed']}
          all="Any payout status"
        />
        <MonthSelect m={m} value={month} onChange={set('month')} />
        <RowSel label="Source" value={source} onChange={set('source')} options={['Payable', 'Manual', 'File-Based', 'Auto']} all={null} />
        <Input
          value={atm}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('atm')(e.target.value)}
          placeholder="ATM ID / Site ID"
          aria-label="ATM ID / Site ID"
          title="ATM ID / Site ID"
        />
        <RowSel label="Master franchise" value={mf} onChange={set('mf')} options={opts.mf} all="All master franchises" />
        <RowSel label="Super MF" value={smf} onChange={set('smf')} options={opts.smf} all="All super MFs" />
      </Card>
      <p
        className="shrink-0 truncate text-label text-muted"
        title="“Payable” uses the Auto (plan engine) line, else File, else Manual. Net Franchisee = Gross − Fixed Fee − ICICI SR − NT Penalty − ALF − Recovery + Negative Fixed Fee + Waiver; FR payout w/o TDS = Net Franchisee − Additional Recovery + Credit."
      >
        “Payable” uses the Auto (plan engine) line, else File, else Manual. Net Franchisee = Gross − Fixed Fee − ICICI SR − NT Penalty − ALF
        − Recovery + Negative Fixed Fee + Waiver; FR payout w/o TDS = Net Franchisee − Additional Recovery + Credit.
      </p>
      <XTable
        fill
        title={`Franchisee payout lines · ${ml(month)}`}
        cols={cols}
        rows={rows}
        filters={filters}
        rowKey={(x) => x.l.id}
        onRowClick={(x) => setOpen(x.r)}
        fileName={`Franchisee_Payout_${month || 'all'}_${source}`}
        onExport={logExport('Franchisee payout register')}
        pageSize={25}
        minWidth={3200}
      />
      {open ? <FrDetail row={open} onClose={() => setOpen(null)} /> : null}
    </Frame>
  )
}

// ── Master franchise payout ──────────────────────────────────────────────
function AdjustModal({ row, onClose }: { row: MfRow; onClose: () => void }) {
  const rules = financeRulesStore.use()
  const a = row.adj
  const [form, setForm] = useState({
    hold: a ? rs(a.hold) : '0',
    recovery: a ? rs(a.recovery) : '0',
    debit: a ? rs(a.debit) : '0',
    credit: a ? rs(a.credit) : '0',
    taxPct: a?.taxPct === null || a?.taxPct === undefined ? '' : String(a.taxPct),
    utr: a?.utr ?? '',
    paidDate: a?.paidDate ?? '',
    remarks: a?.remarks ?? '',
  })
  const [err, setErr] = useState<Record<string, string>>({})
  const f = (k: keyof typeof form) => (val: string) => setForm((x) => ({ ...x, [k]: val }))
  const save = () => {
    const e: Record<string, string> = {}
    ;(['hold', 'recovery', 'debit', 'credit'] as const).forEach((k) => {
      if (!/^\d+(\.\d{1,2})?$/.test(form[k].trim() || '0')) e[k] = 'Enter a positive amount (max 2 decimals)'
    })
    if (form.utr && !/^[A-Za-z0-9]{6,22}$/.test(form.utr.trim())) e.utr = 'UTR: 6–22 letters/digits'
    if (form.paidDate && !form.utr.trim()) e.utr = 'UTR is required when a paid date is entered'
    setErr(e)
    if (Object.keys(e).length) return
    const next: MfAdj = {
      hold: toPaise(form.hold || 0),
      recovery: toPaise(form.recovery || 0),
      debit: toPaise(form.debit || 0),
      credit: toPaise(form.credit || 0),
      taxPct: form.taxPct === '' ? null : Number(form.taxPct),
      utr: form.utr.trim() || undefined,
      paidDate: form.paidDate || undefined,
      remarks: form.remarks.trim() || undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: actor(),
    }
    const fmt = (x?: MfAdj) =>
      x
        ? `hold ${rs(x.hold)}, recovery ${rs(x.recovery)}, debit ${rs(x.debit)}, credit ${rs(x.credit)}, tax ${x.taxPct ?? 'not set'}%, UTR ${x.utr ?? '—'}, paid ${x.paidDate ?? '—'}`
        : 'none'
    mfAdjStore.set((s) => ({ ...s, [row.key]: next }))
    logPayout({
      by: actor(),
      area: 'MF Payout',
      ref: `${row.mf} · ${monthLabel(row.month)}`,
      action: 'MF adjustment / payment details updated',
      before: fmt(a),
      after: fmt(next),
    })
    toast('MF payout adjustments saved and audited.')
    onClose()
  }
  const money = (k: 'hold' | 'recovery' | 'debit' | 'credit', label: string) => (
    <FIn label={`${label} (₹)`} value={form[k]} onChange={f(k)} error={err[k]} />
  )
  return (
    <Modal
      title={`MF payout · ${row.mf}`}
      description={`${monthLabel(row.month)} · Net MF ${inr2(row.netMf)} from ${row.sites} sites`}
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {money('hold', 'Hold')}
        {money('recovery', 'Recovery')}
        {money('debit', 'Debit amount')}
        {money('credit', 'Credit amount')}
        <FSel label="TDS / GST %" value={form.taxPct} onChange={f('taxPct')} options={rules.tdsRates.map(String)} all="Not set" />
        <FIn label="UTR" value={form.utr} onChange={f('utr')} error={err.utr} />
        <FIn label="Paid date" type="date" value={form.paidDate} onChange={f('paidDate')} />
        <FIn label="Remarks" value={form.remarks} onChange={f('remarks')} />
      </div>
      <p className="mt-3 text-label text-muted">
        MF payout w/o TDS = Net MF − Hold − Recovery − Debit + Credit. Each save is written to the payout audit log with before / after
        values. Approved payout records are never overwritten — adjustments are separate entries.
      </p>
    </Modal>
  )
}

function MfView({ view, onClose }: { view: MfRow; onClose: () => void }) {
  return (
    <Modal
      title={`${view.mf} · ${monthLabel(view.month)}`}
      description={`${view.frRows.length} franchise lines · Net MF ${inr2(view.netMf)}`}
      onClose={onClose}
      size="2xl"
    >
      <Kv
        items={[
          ['Super MF', view.smf],
          ['Net MF', inr2(view.netMf)],
          ['Adjustments (credit − hold − recovery − debit)', inr2(view.credit - view.hold - view.recovery - view.debit)],
          ['Net MF payout', inr2(view.net)],
          ['Last updated', view.adj ? `${view.adj.updatedBy} · ${dateTime(view.adj.updatedAt)}` : '—'],
          ['Remarks', view.adj?.remarks ?? '—'],
        ]}
      />
      <div className="scrollbar-thin mt-3 max-h-[40vh] overflow-auto rounded-lg border border-line">
        <Table dense>
          <thead>
            <tr>
              <th>ATM ID</th>
              <th>Franchisee</th>
              <th>Source</th>
              <th className="text-right">MF revenue</th>
              <th className="text-right">FR net</th>
            </tr>
          </thead>
          <tbody>
            {view.frRows.map((r) => (
              <tr key={r.key}>
                <td>
                  <Link to={frLink(r.atmId, r.month)} onClick={onClose} className="font-semibold text-brand-700 hover:underline">
                    {r.atmId}
                  </Link>
                </td>
                <td>{r.frName}</td>
                <td>{r.line.source}</td>
                <td className="text-right tabular-nums">{inr2(r.line.mfRevenue)}</td>
                <td className="text-right tabular-nums">{inr2(r.line.net)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </div>
    </Modal>
  )
}

export function MfRegister() {
  const { m, month, get, set } = useRegisterFilters()
  const role = useRole()
  const canEdit = accessCan('finance.payouts', 'Edit', FIN_ROLES.includes(role), role)
  const [edit, setEdit] = useState<MfRow | null>(null)
  const [view, setView] = useState<MfRow | null>(null)
  const mfSel = get('mf')
  const smfSel = get('smf')
  const rows = useMemo(
    () => buildMfRows(filterFr(m.frAll, { ...emptyFilters(month, ''), smf: smfSel }), m.snap.mfAdj).filter((r) => !mfSel || r.mf === mfSel),
    [m, month, mfSel, smfSel],
  )
  const cols = useMemo<XCol<MfRow>[]>(
    () => [
      { label: 'Month', value: (r) => ml(r.month) },
      { label: 'Master Franchise', value: (r) => r.mf, cell: (r) => <span className="font-semibold text-brand-700">{r.mf}</span> },
      { label: 'Super MF', value: (r) => r.smf },
      { label: 'Sites', kind: 'num', value: (r) => r.sites },
      { label: 'Net MF', kind: 'money', value: (r) => r.netMf },
      { label: 'Hold', kind: 'money', value: (r) => r.hold },
      { label: 'Recovery', kind: 'money', value: (r) => r.recovery },
      { label: 'Debit Amount', kind: 'money', value: (r) => r.debit },
      { label: 'Credit Amount', kind: 'money', value: (r) => r.credit },
      { label: 'MF Payout w/o TDS', kind: 'money', value: (r) => r.withoutTds },
      {
        label: 'TDS/GST %',
        value: (r) => (r.taxPct === null ? 'Not set' : `${r.taxPct}%`),
        cell: (r) => (r.taxPct === null ? <Pill s="Not set" /> : `${r.taxPct}%`),
      },
      { label: 'TDS/GST', kind: 'money', value: (r) => r.tax },
      { label: 'Net MF Payout', kind: 'money', value: (r) => r.net, cell: (r) => <span className="font-semibold">{inr2(r.net)}</span> },
      { label: 'UTR', value: (r) => r.utr ?? '—' },
      { label: 'Paid Date', value: (r) => fmtDay(r.paidDate) },
      {
        label: 'Actions',
        pin: true,
        value: () => '',
        cell: (r) => (
          <span className="flex gap-1">
            <Button
              variant="brand-outline"
              size="sm"
              icon="eye"
              onClick={() => setView(r)}
              aria-label={`View ${r.mf}`}
              title="View source lines"
            >
              View
            </Button>
            {canEdit ? (
              <Button
                variant="edit-outline"
                size="sm"
                icon="edit"
                onClick={() => setEdit(r)}
                aria-label={`Adjust ${r.mf}`}
                title="Hold / debit / credit / UTR"
              >
                Adjust
              </Button>
            ) : null}
          </span>
        ),
      },
    ],
    [canEdit],
  )
  const filters = useMemo<XFilter<MfRow>[]>(
    () => [
      { label: 'Super MF', get: (r) => r.smf },
      { label: 'TDS', get: (r) => (r.taxPct === null ? 'Not set' : 'Set') },
    ],
    [],
  )
  const opts = useMemo(
    () => ({ mf: [...new Set(m.frAll.map((r) => r.mfName))].sort(), smf: [...new Set(m.frAll.map((r) => r.smfName))].sort() }),
    [m],
  )
  return (
    <Frame
      current="/finance/mf"
      title="Master franchise payout"
      sub="Net MF aggregated from the payable lines of each MF’s franchise sites; hold, recovery, debit, credit and payment details are recorded separately and audited."
    >
      <Card className={BAR}>
        <MonthSelect m={m} value={month} onChange={set('month')} />
        <RowSel label="Master franchise" value={mfSel} onChange={set('mf')} options={opts.mf} all="All master franchises" />
        <RowSel label="Super MF" value={smfSel} onChange={set('smf')} options={opts.smf} all="All super MFs" />
      </Card>
      <NoteLine
        className=""
        tone="warning"
        text={`Net MF uses the plan’s MF revenue rates. The approved MF / Super MF commercial sharing rule (${m.snap.rules.mfShareRule ?? 'pending'}) and MF TDS/GST treatment must be signed off by Finance — no tax is applied until a rate is set per MF.`}
      />
      <XTable
        fill
        title={`MF payouts · ${ml(month)}`}
        cols={cols}
        rows={rows}
        filters={filters}
        rowKey={(r) => r.key}
        onRowClick={setView}
        fileName={`MF_Payout_${month || 'all'}`}
        onExport={logExport('MF payout register')}
        minWidth={1700}
      />
      {edit ? <AdjustModal key={mfKey(edit.month, edit.mf)} row={edit} onClose={() => setEdit(null)} /> : null}
      {view ? <MfView view={view} onClose={() => setView(null)} /> : null}
    </Frame>
  )
}

// ── Super master franchise, consolidated ─────────────────────────────────
export function SmfRegister() {
  const { m, month, get, set } = useRegisterFilters()
  const [view, setView] = useState<SmfRow | null>(null)
  const smf = get('smf')
  const rows = useMemo(
    () => buildSmfRows(buildMfRows(filterFr(m.frAll, { ...emptyFilters(month, ''), smf }), m.snap.mfAdj)),
    [m, month, smf],
  )
  const bm = useMemo(() => groupBm(filterBm(m.bmAll, { ...emptyFilters(month, ''), smf }), 'smf'), [m, month, smf])
  const cols = useMemo<XCol<SmfRow>[]>(
    () => [
      { label: 'Month', value: (r) => ml(r.month) },
      { label: 'Super MF', value: (r) => r.smf, cell: (r) => <span className="font-semibold text-brand-700">{r.smf}</span> },
      { label: 'MFs', kind: 'num', value: (r) => r.mfs.length },
      { label: 'Sites', kind: 'num', value: (r) => r.sites },
      { label: 'Franchisee Net (info)', kind: 'money', value: (r) => r.frNet },
      { label: 'Net MF', kind: 'money', value: (r) => r.netMf },
      { label: 'Adjustments', kind: 'money', value: (r) => r.adjustments },
      { label: 'MF Payout w/o TDS', kind: 'money', value: (r) => r.withoutTds },
      { label: 'TDS/GST', kind: 'money', value: (r) => r.tax },
      { label: 'Net MF Payout', kind: 'money', value: (r) => r.net },
    ],
    [],
  )
  type G = (typeof bm)[number]
  const bmCols = useMemo<XCol<G>[]>(
    () => [
      { label: 'Super MF', value: (r) => r.name },
      { label: 'BM Sites', kind: 'num', value: (r) => r.sites },
      { label: 'BM Payout', kind: 'money', value: (r) => r.received },
      { label: 'BM Expenses', kind: 'money', value: (r) => r.expenses },
      { label: 'BM Net', kind: 'money', value: (r) => r.net },
      { label: 'Loss sites', kind: 'num', value: (r) => r.loss },
      { label: 'Incomplete', kind: 'num', value: (r) => r.incomplete },
    ],
    [],
  )
  const filters = useMemo<XFilter<SmfRow>[]>(() => [{ label: 'Month', get: (r) => ml(r.month) }], [])
  const opts = useMemo(() => [...new Set([...m.frAll.map((r) => r.smfName), ...m.snap.business.bmSites.map((b) => b.superMf)])].sort(), [m])
  return (
    <Frame
      current="/finance/smf"
      title="Super master franchise — consolidated"
      sub="Sum of each Super MF’s master franchises. Every site belongs to one MF and every MF to one Super MF, so nothing is counted twice. Franchise payout and BM operating profit are kept in separate tables."
    >
      <Card className={BAR}>
        <MonthSelect m={m} value={month} onChange={set('month')} />
        <RowSel label="Super MF" value={smf} onChange={set('smf')} options={opts} all="All super MFs" />
      </Card>
      <NoteLine
        className=""
        tone="warning"
        text={`The system does not assume that MF profit becomes Super MF profit. Contractual Super MF share: ${m.snap.rules.superMfBmShare ?? 'pending Finance decision'}.`}
      />
      <XTable
        fill
        title={`Franchise model · MF payouts by Super MF · ${ml(month)}`}
        cols={cols}
        rows={rows}
        filters={filters}
        rowKey={(r) => r.key}
        onRowClick={setView}
        fileName={`SuperMF_Payout_${month || 'all'}`}
        onExport={logExport('Super MF payout')}
        minWidth={1200}
      />
      <XTable
        fill
        title={`Business model · operating P&L by Super MF · ${ml(month)}`}
        cols={bmCols}
        rows={bm}
        rowKey={(r) => r.name}
        fileName={`SuperMF_BM_${month || 'all'}`}
        onExport={logExport('Super MF BM P&L')}
      />
      {view ? (
        <Modal
          title={view.smf}
          description={`${ml(view.month)} · ${view.mfs.length} MFs · ${view.sites} sites`}
          onClose={() => setView(null)}
          size="xl"
        >
          <div className="scrollbar-thin max-h-[50vh] overflow-auto rounded-lg border border-line">
            <Table dense>
              <thead>
                <tr>
                  <th>Master franchise</th>
                  <th className="text-right">Sites</th>
                  <th className="text-right">Net MF</th>
                  <th className="text-right">Net MF payout</th>
                </tr>
              </thead>
              <tbody>
                {view.mfs.map((x) => (
                  <tr key={x.key}>
                    <td>
                      <Link
                        to={mfLink(x.month, x.mf)}
                        onClick={() => setView(null)}
                        className="font-semibold text-brand-700 hover:underline"
                      >
                        {x.mf}
                      </Link>
                    </td>
                    <td className="text-right">{x.sites}</td>
                    <td className="text-right tabular-nums">{inr2(x.netMf)}</td>
                    <td className="text-right tabular-nums">{inr2(x.net)}</td>
                  </tr>
                ))}
                <tr className="bg-sunken font-semibold">
                  <td>Total</td>
                  <td className="text-right">{view.sites}</td>
                  <td className="text-right tabular-nums">{inr2(sumP(view.mfs.map((x) => x.netMf)))}</td>
                  <td className="text-right tabular-nums">{inr2(view.net)}</td>
                </tr>
              </tbody>
            </Table>
          </div>
        </Modal>
      ) : null}
    </Frame>
  )
}
