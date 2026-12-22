// /finance/payouts/rules: Finance sign-off rules. Same as the current screen: every rule with its value or
// "Pending Finance decision", what it affects, search / status filter / CSV (logged), "Set value" for Super Admin,
// Admin and Finance Team only, with the same parsing per rule kind, a required approval reference, the audit entry
// (before / after) and the API save. In API mode success is shown only after the server accepted the change.
import { useMemo, useState } from 'react'
import { financeRulesStore, logPayout, pendingRuleCount, RULE_LABELS, toPaise, useFinanceRules, type FinanceRules } from '@/data/payout'
import { apiEnabled, apiPatchRules } from '@/data/payoutApi'
import { useRole } from '@/lib/rbac'
import { accessCan } from '@/lib/access'
import { toast } from '@/lib/toast'
import { actor, inr2, rs } from './overview/compute'
import { CRISP_SCOPE, Alert, Badge, Button, Field, Modal, PageHeader, Textarea } from '@/ds/ui'
import { AreaTabs, PayoutDataNotice, dateTime, NoteLine } from './shared'
import { FIn, FSel, XTable, type XCol, type XFilter } from './table'

type Key = keyof typeof RULE_LABELS | 'tdsRates'
type Kind = { t: 'text' } | { t: 'enum'; options: string[] } | { t: 'pct' } | { t: 'money' } | { t: 'bool' } | { t: 'list' }
const KIND: Record<Key, Kind> = {
  tlEligibleProfitBasis: { t: 'text' },
  tlShareType: { t: 'enum', options: ['Percentage', 'Fixed', 'Both'] },
  tlSharePct: { t: 'pct' },
  tlShareFixed: { t: 'money' },
  tlAllocation: { t: 'enum', options: ['Site-wise', 'Consolidated'] },
  mfShareRule: { t: 'text' },
  bmOwnership: { t: 'enum', options: ['Direct MF', 'Super MF with MF operating'] },
  superMfBmShare: { t: 'text' },
  rentAlreadyDeducted: { t: 'bool' },
  partnerShareBasis: { t: 'enum', options: ['Gross payout', 'Post-rent payout', 'Post-expense profit'] },
  staffExpenseMode: { t: 'enum', options: ['Direct site entry', 'Allocation across sites'] },
  expenseAccounting: { t: 'enum', options: ['Accrual', 'Cash', 'Both'] },
  // the API accepts only these (payout/rules: fixed list 'payoutRuleNegativeProfitTreatments'); it was free text here
  negativeProfitTreatment: { t: 'enum', options: ['Carry forward', 'Recover next month', 'Write off', 'Hold'] },
  expenseApprovalLimit: { t: 'money' },
  varianceTolerance: { t: 'money' },
  tdsRates: { t: 'list' },
}
const LABEL = (k: Key) => (k === 'tdsRates' ? '11 · TDS / GST applicability — offered rate options' : RULE_LABELS[k])
const AFFECTS: Record<Key, string> = {
  tlEligibleProfitBasis: 'Team Leader share, remaining eligible profit',
  tlShareType: 'Team Leader share',
  tlSharePct: 'Team Leader share',
  tlShareFixed: 'Team Leader share',
  tlAllocation: 'Team Leader allocation',
  mfShareRule: 'MF / Super MF payout',
  bmOwnership: 'BM site mapping',
  superMfBmShare: 'Super MF BM consolidation',
  rentAlreadyDeducted: 'BM P&L (rent)',
  partnerShareBasis: 'BM partner share',
  staffExpenseMode: 'BM staff expenses',
  expenseAccounting: 'BM P&L vs cash',
  tdsRates: 'TDS / GST on payouts',
  negativeProfitTreatment: 'BM loss carry-forward',
  expenseApprovalLimit: 'BM expense approval, AI expense anomaly',
  varianceTolerance: 'Reconciliation status, AI payout variance alert',
}
const show = (k: Key, r: FinanceRules): string | null => {
  const v = r[k]
  if (v === null || v === undefined) return null
  const kind = KIND[k]
  if (kind.t === 'money') return inr2(v as number)
  if (kind.t === 'pct') return `${v}%`
  if (kind.t === 'bool') return v ? 'Yes' : 'No'
  if (kind.t === 'list') return (v as number[]).map((x) => `${x}%`).join(', ')
  return String(v)
}
const toInput = (k: Key, r: FinanceRules): string => {
  const v = r[k]
  if (v === null || v === undefined) return ''
  const kind = KIND[k]
  if (kind.t === 'money') return rs(v as number)
  if (kind.t === 'bool') return v ? 'Yes' : 'No'
  if (kind.t === 'list') return (v as number[]).join(', ')
  return String(v)
}

type Row = { k: Key; label: string; value: string | null; affects: string }

function EditRule({ k, rules, onClose }: { k: Key; rules: FinanceRules; onClose: () => void }) {
  const kind = KIND[k]
  const [val, setVal] = useState(() => toInput(k, rules))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const parse = (): { ok: true; v: unknown } | { ok: false; e: string } => {
    const s = val.trim()
    if (!s) return k === 'tdsRates' ? { ok: false, e: 'Enter at least one rate' } : { ok: true, v: null }
    if (kind.t === 'pct')
      return /^\d{1,2}(\.\d{1,2})?$|^100$/.test(s) ? { ok: true, v: Number(s) } : { ok: false, e: 'Enter a percentage between 0 and 100' }
    if (kind.t === 'money')
      return /^\d+(\.\d{1,2})?$/.test(s.replace(/,/g, ''))
        ? { ok: true, v: toPaise(s) }
        : { ok: false, e: 'Enter an amount in ₹ (max 2 decimals)' }
    if (kind.t === 'bool') return { ok: true, v: s === 'Yes' }
    if (kind.t === 'list') {
      const xs = s.split(/[,\s]+/).filter(Boolean)
      return xs.every((x) => /^\d{1,2}(\.\d{1,2})?$/.test(x))
        ? { ok: true, v: [...new Set(xs.map(Number))].sort((a, b) => a - b) }
        : { ok: false, e: 'Comma-separated percentages, e.g. 0, 1, 2, 5' }
    }
    if (kind.t === 'text' && s.length > 400) return { ok: false, e: 'Max 400 characters' }
    return { ok: true, v: s }
  }
  const save = async () => {
    const p = parse()
    if (p.ok === false) return setErr(p.e)
    if (!reason.trim()) return setErr('Record the Finance approval reference / reason')
    setErr('')
    const before = show(k, rules) ?? 'Pending Finance decision'
    financeRulesStore.set((r) => ({ ...r, [k]: p.v, updatedAt: new Date().toISOString(), updatedBy: actor() }))
    const after = show(k, { ...rules, [k]: p.v } as FinanceRules) ?? 'Pending Finance decision'
    logPayout({ by: actor(), area: 'Finance Rules', ref: LABEL(k), action: `Rule updated — ${reason.trim()}`, before, after })
    if (apiEnabled) {
      setBusy(true)
      const ok = await apiPatchRules({ [k]: p.v, note: reason.trim().slice(0, 300) } as Partial<FinanceRules>)
      setBusy(false)
      if (!ok) return // error toast shown and rules reloaded from the server by the data layer
    }
    toast('Rule saved. Change recorded in the payout audit log.')
    onClose()
  }
  const isNum = kind.t === 'pct' || kind.t === 'money' || kind.t === 'list'
  return (
    <Modal
      title="Set Finance rule"
      description={LABEL(k)}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" onClick={save} loading={busy}>
            Save rule
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {kind.t === 'enum' ? (
          <FSel label="Decision" value={val} onChange={setVal} options={kind.options} all="Pending Finance decision" />
        ) : null}
        {kind.t === 'bool' ? (
          <FSel label="Decision" value={val} onChange={setVal} options={['Yes', 'No']} all="Pending Finance decision" />
        ) : null}
        {kind.t === 'text' ? (
          <Field label="Decision">
            <Textarea
              value={val}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setVal(e.target.value)}
              rows={3}
              maxLength={400}
              placeholder="Leave empty to keep it pending"
            />
          </Field>
        ) : null}
        {isNum ? (
          <FIn
            label={kind.t === 'money' ? 'Amount (₹)' : kind.t === 'pct' ? 'Percentage (%)' : 'Rates (%)'}
            value={val}
            onChange={setVal}
            placeholder={k === 'tdsRates' ? '0, 1, 2, 5, 10, 18' : 'Leave empty to keep it pending'}
          />
        ) : null}
        <FIn
          label="Approval reference / reason"
          required
          value={reason}
          onChange={setReason}
          placeholder="e.g. CFO approval mail dated …"
        />
        {err ? <Alert tone="error">{err}</Alert> : null}
        <p className="text-label text-muted">
          Affects: {AFFECTS[k]}. Money is stored in paise. Clearing the value puts the rule back to “Pending Finance decision”.
        </p>
      </div>
    </Modal>
  )
}

export default function Rules() {
  const rules = useFinanceRules()
  const role = useRole()
  const canEdit = accessCan('finance.payout-rules', 'Approve', ['Super Admin', 'Admin', 'Finance Team'].includes(role), role)
  const [edit, setEdit] = useState<Key | null>(null)
  const rows = useMemo<Row[]>(
    () =>
      ([...Object.keys(RULE_LABELS), 'tdsRates'] as Key[])
        .map((k) => ({ k, label: LABEL(k), value: show(k, rules), affects: AFFECTS[k] }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [rules],
  )
  const cols = useMemo<XCol<Row>[]>(
    () => [
      { label: 'Business rule', value: (r) => r.label, cell: (r) => <span className="font-medium text-ink">{r.label}</span> },
      {
        label: 'Current value',
        value: (r) => r.value ?? 'Pending Finance decision',
        cell: (r) =>
          r.value === null ? (
            <Badge tone="warning">Pending Finance decision</Badge>
          ) : (
            <span className="block max-w-[360px] truncate font-semibold text-ink" title={r.value}>
              {r.value}
            </span>
          ),
      },
      {
        label: 'Affects',
        value: (r) => r.affects,
        cell: (r) => (
          <span className="block max-w-[420px] truncate" title={r.affects}>
            {r.affects}
          </span>
        ),
      },
      {
        label: 'Actions',
        pin: true,
        value: () => '',
        cell: (r) =>
          canEdit ? (
            <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEdit(r.k)}>
              Set value
            </Button>
          ) : (
            <span className="text-label text-muted">View only</span>
          ),
      },
    ],
    [canEdit],
  )
  const filters = useMemo<XFilter<Row>[]>(() => [{ label: 'Status', get: (r) => (r.value === null ? 'Pending' : 'Set') }], [])
  const pending = pendingRuleCount(rules)
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="" />
      <PayoutDataNotice />
      <PageHeader
        info="Open business rules that Finance and Management must resolve before the production calculation engine is final. Kept configurable, never hard-coded."
        title="Finance sign-off rules"
        singleLine
        breadcrumbs={[{ label: 'Payouts', to: '/finance/payouts' }]}
        meta={
          pending ? (
            <Badge tone="warning">
              {pending} of {Object.keys(RULE_LABELS).length} pending
            </Badge>
          ) : (
            <Badge tone="success">All set</Badge>
          )
        }
      />
      {pending ? (
        <NoteLine
          tone="warning"
          text={`${pending} of ${Object.keys(RULE_LABELS).length} rules are pending. Until a rule is set, every calculation that depends on it stays provisional: no commercial percentage or default formula is assumed (e.g. no TL share is computed, MF tax is not applied, reconciliation uses an exact ₹0 tolerance). Sample workbook values are not production rules.`}
        />
      ) : null}
      <XTable
        fill
        title="Rules"
        cols={cols}
        rows={rows}
        filters={filters}
        rowKey={(r) => r.k}
        fileName="Finance_Signoff_Rules"
        totals={false}
        pageSize={25}
        minWidth={820}
        onExport={(n) => logPayout({ by: actor(), area: 'Finance Rules', ref: 'Rules', action: `Exported ${n} rows (CSV)` })}
      />
      <p className="mt-1.5 shrink-0 truncate text-label text-muted">
        Last updated by {rules.updatedBy} on {dateTime(rules.updatedAt)}. Only Admin and Finance can set values; every change is logged with
        before / after values.
      </p>
      {edit ? <EditRule key={edit} k={edit} rules={rules} onClose={() => setEdit(null)} /> : null}
    </div>
  )
}
