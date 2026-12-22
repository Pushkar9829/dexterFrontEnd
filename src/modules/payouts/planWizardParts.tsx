// Pieces of the v2 plan wizard (/finance/payouts/plans/new and /:code/edit): the four step forms, the row-by-row
// editable grid (pencil → inline inputs → ✓ / ✕, row checks on ✓, table checks shown on the row and under the table),
// number / rupee inputs that keep the typed text while focused, and the read-only plan summary of Preview & Save.
// Every rule and validation is the current app's own (`./plans/model`); only the look is new.
import { useState, type ReactNode } from 'react'
import { toast } from '@/lib/toast'
import { totalInvestment, useBusiness, VERTICALS, type Vertical } from '@/data/payout'
import {
  APPLICABLE_FOR,
  ELIGIBILITY_MAX,
  FREQUENCIES,
  GST_RATES,
  GUARANTEE_TYPES,
  INCENTIVE_BASIS,
  INCENTIVE_TO,
  INCENTIVE_TYPES,
  MODEL_TYPES,
  PLAN_CATEGORIES,
  PLAN_TYPES,
  RENTAL_KINDS,
  RENTAL_TO,
  TXN_TYPES,
  categoriesFor,
  fmtDate,
  rs,
  validateDepositSlabs,
  validateIncentive,
  validateRental,
  validateTxnSlabs,
  type DepositSlab,
  type Errors,
  type Incentive,
  type PlanX,
  type RentalMg,
  type TxnSlab,
} from './plans/model'
import { Alert, Button, Card, CardHeader, Field, Input, Select, Textarea } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { Status } from './shared'
import { useMasterOptions } from '@/lib/masters'
import { Table } from '@/ds/Table'
import { GroupedMoney } from '@/ds/RupeeInput'

export type StepProps = { plan: PlanX; set: (patch: Partial<PlanX>) => void; show: boolean; onEditing: (busy: boolean) => void }
type Ev = { target: { value: string } }

// ── inputs ─────────────────────────────────────────────────────────────────
const cellInput = '!h-8 !px-2 !text-label'
const plain = (paise: number) => rs(paise, 0)

/** Number input that keeps the typed text while focused (so "0." or "" can be typed) and reports parsed numbers. */
export function NumInput({
  value,
  onChange,
  allowEmpty,
  integer,
  placeholder,
  invalid,
  disabled,
  className = '',
  ariaLabel,
  id,
}: {
  value: number | null
  onChange: (n: number | null) => void
  allowEmpty?: boolean
  integer?: boolean
  placeholder?: string
  invalid?: boolean
  disabled?: boolean
  className?: string
  ariaLabel?: string
  id?: string
}) {
  const [text, setText] = useState<string | null>(null)
  const shown = text ?? (value === null ? '' : String(value))
  return (
    <Input
      id={id}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      aria-label={ariaLabel}
      value={shown}
      placeholder={placeholder}
      disabled={disabled}
      invalid={invalid}
      className={`text-right tabular-nums ${className}`}
      onFocus={() => setText(value === null ? '' : String(value))}
      onBlur={() => setText(null)}
      onChange={(e: Ev) => {
        const t = e.target.value.replace(integer ? /[^\d]/g : /[^\d.]/g, '')
        setText(t)
        if (t === '') onChange(allowEmpty ? null : 0)
        else if (!Number.isNaN(Number(t))) onChange(integer ? Math.trunc(Number(t)) : Number(t))
      }}
    />
  )
}

function CellSelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  label: string
}) {
  return (
    <Select value={value} onChange={(e: Ev) => onChange(e.target.value)} aria-label={label} className={`!min-w-28 ${cellInput}`}>
      {options.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </Select>
  )
}

export function IssueList({ items, title = 'Fix these before continuing' }: { items: string[]; title?: string }) {
  if (!items.length) return null
  return (
    <Alert tone="error" title={title}>
      <ul className="list-disc space-y-0.5 pl-5">
        {items.map((m, i) => (
          <li key={`${i}-${m}`}>{m}</li>
        ))}
      </ul>
    </Alert>
  )
}

// ── editable grid ─────────────────────────────────────────────────────────
export type GridCol<T> = {
  key: string
  head: string
  group?: string
  view: (r: T, i: number) => ReactNode
  edit?: (draft: T, set: (d: T) => void, i: number) => ReactNode
}
type Editing<T> = { i: number; draft: T; isNew: boolean; error: string | null; before?: T[] }
const th = 'text-center'
const td = 'text-center tabular-nums'

/** Table whose rows are edited one at a time; `rowErrors` are table-level checks (gaps / overlaps). */
export function EditableGrid<T>({
  title,
  icon,
  sub,
  rows,
  cols,
  onChange,
  makeNew,
  checkRow,
  rowErrors = {},
  canAdd = true,
  addLabel = 'Add slab',
  addHint,
  onEditing,
  readOnly,
  minWidth = 900,
}: {
  title: string
  icon: string
  sub?: string
  rows: T[]
  cols: GridCol<T>[]
  onChange: (rows: T[]) => void
  makeNew: (rows: T[]) => T[]
  checkRow?: (r: T, i: number, rows: T[]) => string | null
  rowErrors?: Record<number, string>
  canAdd?: boolean
  addLabel?: string
  addHint?: string
  onEditing?: (busy: boolean) => void
  readOnly?: boolean
  minWidth?: number
}) {
  const [ed, setEd] = useState<Editing<T> | null>(null)
  const grouped = cols.some((c) => c.group)
  const begin = (next: Editing<T> | null) => {
    setEd(next)
    onEditing?.(!!next)
  }
  const add = () => {
    if (ed) return
    const next = makeNew(rows)
    onChange(next)
    begin({ i: next.length - 1, draft: next[next.length - 1], isNew: true, error: null, before: rows })
  }
  const cancel = () => {
    if (!ed) return
    if (ed.isNew) onChange(ed.before ?? rows.filter((_, k) => k !== ed.i))
    begin(null)
  }
  const commit = () => {
    if (!ed) return
    const next = rows.map((r, k) => (k === ed.i ? ed.draft : r))
    const err = checkRow?.(ed.draft, ed.i, next) ?? null
    if (err) return setEd({ ...ed, error: err })
    onChange(next)
    begin(null)
  }
  const remove = (i: number) => {
    if (ed) return
    onChange(rows.filter((_, k) => k !== i))
  }
  const top: ReactNode[] = []
  cols.forEach((c, k) => {
    if (!c.group)
      top.push(
        <th key={c.key} rowSpan={grouped ? 2 : 1} className={th}>
          {c.head}
        </th>,
      )
    else if (k === 0 || cols[k - 1].group !== c.group) {
      const span = cols.slice(k).findIndex((x) => x.group !== c.group)
      top.push(
        <th key={`g-${c.group}`} colSpan={span === -1 ? cols.length - k : span} className={th}>
          {c.group}
        </th>,
      )
    }
  })
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={title}
        icon={icon}
        description={sub}
        action={
          readOnly ? null : (
            <Button variant="secondary" size="sm" icon="plus" disabled={!canAdd || !!ed} title={addHint} onClick={add}>
              {addLabel}
            </Button>
          )
        }
      />
      <div className="overflow-x-auto border-t border-line">
        <Table dense minWidth={minWidth}>
          <thead>
            <tr>
              <th rowSpan={grouped ? 2 : 1} className={`${th} w-12`}>
                #
              </th>
              {top}
              {!readOnly ? (
                <th rowSpan={grouped ? 2 : 1} className={`${th} w-24`}>
                  Action
                </th>
              ) : null}
            </tr>
            {grouped ? (
              <tr>
                {cols
                  .filter((c) => c.group)
                  .map((c) => (
                    <th key={c.key} className={th}>
                      {c.head}
                    </th>
                  ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const editing = ed?.i === i
              const err = rowErrors[i]
              return (
                <tr key={`row-${i}`} className={`${editing ? 'bg-brand-50/50' : err ? 'bg-danger-50/60' : ''}`} title={err}>
                  <td className={td}>{i + 1}</td>
                  {cols.map((c) => (
                    <td key={c.key} className={td}>
                      {editing && ed && c.edit
                        ? c.edit(ed.draft, (d) => setEd({ ...ed, draft: d, error: null }), i)
                        : c.view(editing && ed ? ed.draft : r, i)}
                    </td>
                  ))}
                  {!readOnly ? (
                    <td className={td}>
                      {editing ? (
                        <span className="flex items-center justify-center gap-1">
                          <Button
                            size="icon-sm"
                            variant="success-outline"
                            onClick={commit}
                            aria-label={`Save row ${i + 1}`}
                            title="Save row"
                          >
                            <Icon name="check" size={15} className="text-success-700" />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="danger-outline"
                            onClick={cancel}
                            aria-label={`Cancel row ${i + 1}`}
                            title="Cancel"
                          >
                            <Icon name="x" size={15} />
                          </Button>
                        </span>
                      ) : (
                        <span className="flex items-center justify-center gap-1">
                          <Button
                            size="icon-sm"
                            variant="edit-outline"
                            disabled={!!ed}
                            onClick={() => begin({ i, draft: r, isNew: false, error: null })}
                            aria-label={`Edit row ${i + 1}`}
                            title="Edit"
                          >
                            <Icon name="edit" size={14} />
                          </Button>
                          <Button
                            size="icon-sm"
                            variant="danger-outline"
                            disabled={!!ed}
                            onClick={() => remove(i)}
                            aria-label={`Delete row ${i + 1}`}
                            title="Delete"
                          >
                            <Icon name="trash" size={14} />
                          </Button>
                        </span>
                      )}
                    </td>
                  ) : null}
                </tr>
              )
            })}
            {!rows.length ? (
              <tr>
                <td colSpan={cols.length + 2} className="px-3 py-6 text-center text-xs text-muted">
                  No rows yet — use “{addLabel}”.
                </td>
              </tr>
            ) : null}
          </tbody>
        </Table>
      </div>
      {ed?.error ? (
        <p className="border-t border-line px-4 py-2 text-xs text-danger-700" role="alert">
          Row {ed.i + 1}: {ed.error}
        </p>
      ) : null}
    </Card>
  )
}

// ── Step 1: Plan details + investment ─────────────────────────────────────
export function StepDetails({
  plan,
  set,
  show,
  errors,
  codeLocked,
}: Omit<StepProps, 'onEditing'> & { errors: Errors; codeLocked: boolean }) {
  const business = useBusiness()
  // Masters: plan types are an admin-editable list (PLAN_TYPES = fallback); the plan's own value stays selectable
  const planTypes = useMasterOptions('payoutPlanTypes', { current: plan.planType, fallback: PLAN_TYPES }).options
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const err = (k: string) => (show || touched[k] ? errors[k] : undefined)
  const touch = (k: string) => () => setTouched((t) => (t[k] ? t : { ...t, [k]: true }))
  const cats = categoriesFor(plan.vertical, business)
  const inv = plan.investment
  const t = totalInvestment(plan)
  const setInv = (patch: Partial<PlanX['investment']>) => set({ investment: { ...inv, ...patch } })
  const bm = plan.vertical === 'Business Model'
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHeader title="Plan details" icon="fileText" />
        <div className="grid gap-x-5 gap-y-3 border-t border-line p-4 md:grid-cols-3">
          <Field label="Plan name" required error={err('name')}>
            <Input
              value={plan.name}
              maxLength={120}
              invalid={!!err('name')}
              onBlur={touch('name')}
              onChange={(e: Ev) => set({ name: e.target.value })}
              placeholder="e.g. WLA Palladium – ATM Model"
            />
          </Field>
          <Field label="Model type" required error={err('modelType')}>
            <Select
              value={plan.modelType}
              onBlur={touch('modelType')}
              onChange={(e: Ev) => set({ modelType: e.target.value as PlanX['modelType'] })}
            >
              {MODEL_TYPES.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field label="Plan type" required error={err('planType')}>
            <Select
              value={plan.planType}
              onBlur={touch('planType')}
              onChange={(e: Ev) => set({ planType: e.target.value as PlanX['planType'] })}
            >
              {planTypes.map((o) => (
                <option key={o.value} value={o.value} disabled={o.inactive && o.value !== plan.planType}>
                  {o.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Plan code"
            required
            error={err('code')}
            hint={codeLocked ? `Version ${plan.version} of an existing plan` : 'Auto-generated, unique'}
          >
            <Input value={plan.code} readOnly disabled={codeLocked} className="bg-sunken" />
          </Field>
          <Field
            label="Business vertical"
            required
            error={err('vertical')}
            hint={codeLocked ? 'The vertical of an existing plan cannot change' : undefined}
          >
            <Select
              value={plan.vertical}
              disabled={codeLocked}
              onBlur={touch('vertical')}
              onChange={(e: Ev) => {
                const v = e.target.value as Vertical
                set({ vertical: v, siteCategory: '', applicableFor: v === 'Business Model' ? 'MF' : plan.applicableFor })
              }}
            >
              {VERTICALS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field
            label="Site category"
            required
            error={err('siteCategory')}
            hint={plan.vertical ? `${plan.vertical} categories only` : undefined}
          >
            <Select
              value={plan.siteCategory}
              invalid={!!err('siteCategory')}
              onBlur={touch('siteCategory')}
              onChange={(e: Ev) => set({ siteCategory: e.target.value })}
            >
              <option value="">{plan.vertical ? 'Select category' : 'Select vertical first'}</option>
              {cats.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field
            label="Applicable for"
            required
            error={err('applicableFor')}
            hint={bm ? 'BM sites can only be assigned to MF / Super MF' : undefined}
          >
            <Select
              value={plan.applicableFor}
              invalid={!!err('applicableFor')}
              onBlur={touch('applicableFor')}
              onChange={(e: Ev) => set({ applicableFor: e.target.value as PlanX['applicableFor'] })}
            >
              {(bm ? ['MF'] : APPLICABLE_FOR).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <div className="md:col-span-2">
            <Field label="Eligibility criteria" required error={err('eligibility')}>
              <Textarea
                rows={3}
                value={plan.eligibility}
                maxLength={ELIGIBILITY_MAX}
                invalid={!!err('eligibility')}
                onBlur={touch('eligibility')}
                onChange={(e: Ev) => set({ eligibility: e.target.value })}
                placeholder="Who is eligible for this plan…"
              />
            </Field>
            <p
              className={`mt-0.5 text-right text-caption ${plan.eligibility.length >= ELIGIBILITY_MAX ? 'text-danger-700' : 'text-muted'}`}
            >
              {plan.eligibility.length}/{ELIGIBILITY_MAX}
            </p>
          </div>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Investment details" icon="landmark" />
        <div className="grid gap-5 border-t border-line p-4 lg:grid-cols-2">
          <div className="space-y-3">
            {(
              [
                ['initial', 'Initial investment (₹)', inv.initial],
                ['refundableDeposit', 'Refundable deposit (₹)', inv.refundableDeposit],
                ['upfrontFee', 'Upfront fee (₹)', inv.upfrontFee],
              ] as const
            ).map(([k, l, v]) => (
              <div key={k} onBlur={touch(k)}>
                <Field label={l} required error={err(k)} htmlFor={`inv-${k}`}>
                  <GroupedMoney format={plain} id={`inv-${k}`} value={v} invalid={!!err(k)} onChange={(p) => setInv({ [k]: p })} />
                </Field>
              </div>
            ))}
          </div>
          <div className="space-y-3 lg:border-l lg:border-line lg:pl-5">
            <Field label="GST rate (%)" required htmlFor="inv-gst">
              <Select id="inv-gst" value={String(inv.gstRate)} onChange={(e: Ev) => setInv({ gstRate: Number(e.target.value) })}>
                {GST_RATES.map((g) => (
                  <option key={g} value={g}>
                    {g}%
                  </option>
                ))}
              </Select>
            </Field>
            <div className="flex items-center justify-between rounded-md bg-sunken px-3 py-2 text-body" title="GST on the upfront fee">
              <span className="text-muted">GST amount (₹)</span>
              <span className="tabular-nums text-ink">{rs(t.gst)}</span>
            </div>
            <div className="flex items-center justify-between rounded-md bg-warning-50 px-3 py-2.5">
              <span className="font-semibold text-ink">Total investment (₹)</span>
              <span className="text-page font-bold tabular-nums text-ink">{rs(t.total)}</span>
            </div>
            <p className="text-caption text-muted">GST applies to the upfront fee. Total = Initial investment + GST.</p>
            {!t.consistent && inv.initial > 0 ? (
              <Alert tone="warning">
                Initial investment ({rs(inv.initial)}) ≠ Refundable deposit + Upfront fee ({rs(inv.refundableDeposit + inv.upfrontFee)}).
                Check the figures.
              </Alert>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  )
}

// ── Step 2: Transaction slabs + deposit commission ────────────────────────
const rangeCheck = (r: { from: number; to: number | null }) =>
  !Number.isInteger(r.from) || r.from < 0
    ? 'From must be a whole number ≥ 0.'
    : r.to !== null && r.to <= r.from
      ? 'From must be less than To.'
      : null
const rateCheck = (xs: number[]) =>
  xs.some((n) => !Number.isFinite(n) || n < 0 || n > 10000) ? 'Rates must be between ₹0 and ₹10,000.' : null

export function StepSlabs({ plan, set, show, onEditing }: StepProps) {
  const flat = plan.planCategory === 'Flat rate per TXN'
  const tv = validateTxnSlabs(plan)
  const dv = validateDepositSlabs(plan)
  const [busy, setBusy] = useState({ txn: false, dep: false })
  const mark = (k: 'txn' | 'dep') => (b: boolean) => {
    const next = { ...busy, [k]: b }
    setBusy(next)
    onEditing(next.txn || next.dep)
  }
  const rate = (who: 'fr' | 'mf' | 'tl', kind: 'cash' | 'nonCash'): GridCol<TxnSlab> => ({
    key: `${who}-${kind}`,
    head: kind === 'cash' ? 'Cash TXN' : 'Non cash TXN',
    group: who === 'fr' ? 'Franchise payout' : who === 'mf' ? 'MF payout' : 'Team leader payout',
    view: (r) => r[who][kind],
    edit: (d, s) => (
      <NumInput
        className={cellInput}
        ariaLabel={`${who} ${kind}`}
        value={d[who][kind]}
        onChange={(n) => s({ ...d, [who]: { ...d[who], [kind]: n ?? 0 } })}
      />
    ),
  })
  const txnCols: GridCol<TxnSlab>[] = [
    {
      key: 'from',
      head: 'From',
      group: 'Transaction slab',
      view: (r) => r.from,
      edit: (d, s) => (
        <NumInput
          className={cellInput}
          integer
          ariaLabel="From"
          disabled={flat}
          value={d.from}
          onChange={(n) => s({ ...d, from: n ?? 0 })}
        />
      ),
    },
    {
      key: 'to',
      head: 'To',
      group: 'Transaction slab',
      view: (r) => r.to ?? 'Above',
      edit: (d, s) => (
        <NumInput
          className={cellInput}
          integer
          allowEmpty
          ariaLabel="To"
          placeholder="Above"
          disabled={flat}
          value={d.to}
          onChange={(n) => s({ ...d, to: n })}
        />
      ),
    },
    { key: 'count', head: 'TXN count', view: (r) => (r.to === null ? '—' : Math.max(0, r.to - r.from + 1)) },
    rate('fr', 'cash'),
    rate('fr', 'nonCash'),
    rate('mf', 'cash'),
    rate('mf', 'nonCash'),
    rate('tl', 'cash'),
    rate('tl', 'nonCash'),
  ]
  const depRate = (who: 'fr' | 'mf' | 'tl', group: string): GridCol<DepositSlab> => ({
    key: who,
    head: 'Cash TXN',
    group,
    view: (r) => r[who],
    edit: (d, s) => (
      <NumInput className={cellInput} ariaLabel={`${group} rate`} value={d[who]} onChange={(n) => s({ ...d, [who]: n ?? 0 })} />
    ),
  })
  const depCols: GridCol<DepositSlab>[] = [
    {
      key: 'from',
      head: 'From',
      group: 'Transaction slab',
      view: (r) => (r.to === null && r.from > 1 ? `Above ${r.from - 1}` : r.from),
      edit: (d, s) => (
        <NumInput className={cellInput} integer ariaLabel="From" value={d.from} onChange={(n) => s({ ...d, from: n ?? 0 })} />
      ),
    },
    {
      key: 'to',
      head: 'To',
      group: 'Transaction slab',
      view: (r) => r.to ?? '—',
      edit: (d, s) => (
        <NumInput
          className={cellInput}
          integer
          allowEmpty
          ariaLabel="To"
          placeholder="Above"
          value={d.to}
          onChange={(n) => s({ ...d, to: n })}
        />
      ),
    },
    depRate('fr', 'Franchise payout'),
    depRate('mf', 'Master franchise'),
    depRate('tl', 'Team leader'),
  ]
  const newTxn = (rows: TxnSlab[]): TxnSlab[] => {
    const last = rows[rows.length - 1]
    if (!last) return [{ from: 1, to: 500, fr: { cash: 0, nonCash: 0 }, mf: { cash: 0, nonCash: 0 }, tl: { cash: 0, nonCash: 0 } }]
    const closed = last.to === null ? { ...last, to: last.from + 499 } : last
    const from = (closed.to ?? 0) + 1
    return [...rows.slice(0, -1), closed, { from, to: from + 499, fr: { ...last.fr }, mf: { ...last.mf }, tl: { ...last.tl } }]
  }
  const newDep = (rows: DepositSlab[]): DepositSlab[] => {
    const last = rows[rows.length - 1]
    if (!last) return [{ from: 1, to: null, fr: 0, mf: 0, tl: 0 }]
    const closed = last.to === null ? { ...last, to: last.from + 9999 } : last
    return [...rows.slice(0, -1), closed, { from: (closed.to ?? 0) + 1, to: null, fr: last.fr, mf: last.mf, tl: last.tl }]
  }
  const changeCategory = (c: PlanX['planCategory']) => {
    if (busy.txn) return toast('Save or cancel the slab row being edited first', 'info')
    if (c === 'Flat rate per TXN') {
      const first = plan.txnSlabs[0] ?? newTxn([])[0]
      set({ planCategory: c, txnSlabs: [{ ...first, from: 1, to: null }] })
      if (plan.txnSlabs.length > 1)
        toast(`Flat rate keeps one rate row — the first slab's rates were kept (${plan.txnSlabs.length - 1} slab(s) removed)`, 'info')
    } else set({ planCategory: c })
  }
  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Plan category" required htmlFor="planCategory" className="w-full sm:w-72">
            <Select
              id="planCategory"
              value={plan.planCategory}
              onChange={(e: Ev) => changeCategory(e.target.value as PlanX['planCategory'])}
            >
              {PLAN_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <p className="pb-2 text-xs text-muted">
            {flat
              ? 'One rate applies to every transaction (single row, 1 → Above).'
              : 'Rates change with the monthly cash transaction count.'}
          </p>
        </div>
      </Card>
      <EditableGrid
        title="Transaction slab configuration"
        icon="listChecks"
        sub="₹ per transaction · slabs must be continuous (no gaps or overlaps)"
        rows={plan.txnSlabs}
        cols={txnCols}
        onChange={(rows) => set({ txnSlabs: rows })}
        makeNew={newTxn}
        rowErrors={tv.rows}
        minWidth={1050}
        canAdd={!flat}
        addHint={flat ? 'Flat rate per TXN uses a single rate row' : undefined}
        onEditing={mark('txn')}
        checkRow={(r) =>
          flat
            ? rateCheck([r.fr.cash, r.fr.nonCash, r.mf.cash, r.mf.nonCash, r.tl.cash, r.tl.nonCash])
            : (rangeCheck(r) ?? rateCheck([r.fr.cash, r.fr.nonCash, r.mf.cash, r.mf.nonCash, r.tl.cash, r.tl.nonCash]))
        }
      />
      {show ? <IssueList items={tv.list} title="Transaction slab" /> : null}
      <EditableGrid
        title="Deposit commission"
        icon="banknote"
        sub="₹ per deposit transaction · last row may be “Above X”"
        rows={plan.depositSlabs}
        cols={depCols}
        onChange={(rows) => set({ depositSlabs: rows })}
        makeNew={newDep}
        rowErrors={dv.rows}
        onEditing={mark('dep')}
        checkRow={(r) => rangeCheck(r) ?? rateCheck([r.fr, r.mf, r.tl])}
      />
      {show ? <IssueList items={dv.list} title="Deposit commission" /> : null}
    </div>
  )
}

// ── Step 3: Incentives + rental / MG ──────────────────────────────────────
export function StepIncentives({ plan, set, show, onEditing }: StepProps) {
  const rv = validateRental(plan)
  // Masters: calculation bases and transaction types are admin-editable lists; values already on the plan stay listed
  const bases = useMasterOptions('incentiveBases', { current: plan.incentives.map((i) => i.basis), fallback: INCENTIVE_BASIS }).options.map(
    (o) => o.value,
  )
  const txnTypes = useMasterOptions('incentiveTxnTypes', {
    current: plan.incentives.map((i) => i.txnType),
    fallback: TXN_TYPES,
  }).options.map((o) => o.value)
  const [busy, setBusy] = useState({ inc: false, rent: false })
  const mark = (k: 'inc' | 'rent') => (b: boolean) => {
    const next = { ...busy, [k]: b }
    setBusy(next)
    onEditing(next.inc || next.rent)
  }
  const incRows: Record<number, string> = {}
  plan.incentives.forEach((x, i) => {
    const m = validateIncentive(x, plan.incentives, i)
    if (m) incRows[i] = `Incentive ${i + 1}: ${m}`
  })
  const bm = plan.vertical === 'Business Model'
  const incCols: GridCol<Incentive>[] = [
    {
      key: 'name',
      head: 'Incentive name',
      view: (r) => <span className="block text-left">{r.name}</span>,
      edit: (d, s) => (
        <Input
          aria-label="Incentive name"
          value={d.name}
          maxLength={80}
          className={`!min-w-44 ${cellInput}`}
          onChange={(e: Ev) => s({ ...d, name: e.target.value })}
        />
      ),
    },
    {
      key: 'type',
      head: 'Incentive type',
      view: (r) => r.type,
      edit: (d, s) => (
        <CellSelect
          label="Incentive type"
          value={d.type}
          options={INCENTIVE_TYPES}
          onChange={(v) => {
            const type = v as Incentive['type']
            s({
              ...d,
              type,
              threshold: type === 'Threshold-Based' ? d.threshold : null,
              frequency: type === 'One-Time' ? 'One-Time' : d.frequency === 'One-Time' ? 'Monthly' : d.frequency,
            })
          }}
        />
      ),
    },
    {
      key: 'to',
      head: 'Applicable to',
      view: (r) => r.applicableTo,
      edit: (d, s) => (
        <CellSelect
          label="Applicable to"
          value={d.applicableTo}
          options={bm ? ['MF'] : INCENTIVE_TO}
          onChange={(v) => s({ ...d, applicableTo: v as Incentive['applicableTo'] })}
        />
      ),
    },
    {
      key: 'basis',
      head: 'Calculation basis',
      view: (r) => r.basis,
      edit: (d, s) => <CellSelect label="Calculation basis" value={d.basis} options={bases} onChange={(v) => s({ ...d, basis: v })} />,
    },
    {
      key: 'txn',
      head: 'Transaction type',
      view: (r) => r.txnType,
      edit: (d, s) => (
        <CellSelect
          label="Transaction type"
          value={d.txnType}
          options={txnTypes}
          onChange={(v) => s({ ...d, txnType: v as Incentive['txnType'] })}
        />
      ),
    },
    {
      key: 'th',
      head: 'Threshold',
      view: (r) => r.threshold ?? '—',
      edit: (d, s) => (
        <NumInput
          className={cellInput}
          integer
          allowEmpty
          ariaLabel="Threshold"
          placeholder="—"
          disabled={d.type !== 'Threshold-Based'}
          value={d.threshold}
          onChange={(n) => s({ ...d, threshold: n })}
        />
      ),
    },
    {
      key: 'amt',
      head: 'Rate / amount (₹)',
      view: (r) => rs(r.amount, r.type === 'Per Transaction' ? 2 : 0),
      edit: (d, s) => (
        <GroupedMoney format={plain} cell aria-label="Rate or amount" value={d.amount} onChange={(p) => s({ ...d, amount: p })} />
      ),
    },
    {
      key: 'freq',
      head: 'Payment frequency',
      view: (r) => r.frequency,
      edit: (d, s) => (
        <CellSelect
          label="Payment frequency"
          value={d.frequency}
          options={d.type === 'One-Time' ? ['One-Time'] : FREQUENCIES.filter((f) => f !== 'One-Time')}
          onChange={(v) => s({ ...d, frequency: v as Incentive['frequency'] })}
        />
      ),
    },
  ]
  const rentCols: GridCol<RentalMg>[] = [
    {
      key: 'kind',
      head: 'Configuration type',
      view: (r) => r.kind,
      edit: (d, s) => (
        <CellSelect
          label="Configuration type"
          value={d.kind}
          options={RENTAL_KINDS}
          onChange={(v) => {
            const kind = v as RentalMg['kind']
            s({ ...d, kind, amount: kind.includes('Waiver') ? 0 : d.amount, to: kind.includes('Waiver') ? null : d.to })
          }}
        />
      ),
    },
    {
      key: 'from',
      head: 'Cash TXN slab from',
      view: (r) => r.from,
      edit: (d, s) => (
        <NumInput className={cellInput} integer ariaLabel="Slab from" value={d.from} onChange={(n) => s({ ...d, from: n ?? 0 })} />
      ),
    },
    {
      key: 'to',
      head: 'Cash TXN slab to',
      view: (r) => r.to ?? 'Above',
      edit: (d, s) => (
        <NumInput
          className={cellInput}
          integer
          allowEmpty
          ariaLabel="Slab to"
          placeholder="Above"
          value={d.to}
          onChange={(n) => s({ ...d, to: n })}
        />
      ),
    },
    {
      key: 'amt',
      head: 'Monthly rental / MG (₹)',
      view: (r) => (r.amount === 0 ? '0 (NIL)' : rs(r.amount)),
      edit: (d, s) => (
        <GroupedMoney
          format={plain}
          cell
          aria-label="Monthly amount"
          disabled={d.kind.includes('Waiver')}
          value={d.amount}
          onChange={(p) => s({ ...d, amount: p })}
        />
      ),
    },
    {
      key: 'to2',
      head: 'Applicable to',
      view: (r) => r.applicableTo,
      edit: (d, s) => (
        <CellSelect
          label="Applicable to"
          value={d.applicableTo}
          options={bm ? ['MF'] : RENTAL_TO}
          onChange={(v) => s({ ...d, applicableTo: v as RentalMg['applicableTo'] })}
        />
      ),
    },
  ]
  const newRental = (rows: RentalMg[]): RentalMg[] => {
    const last = rows[rows.length - 1]
    const from = last ? (last.to ?? last.from) + 1 : 0
    return [
      ...rows,
      { kind: last?.kind.startsWith('MG') ? 'MG' : 'Rental', from, to: from + 299, amount: 0, applicableTo: bm ? 'MF' : 'Franchisee' },
    ]
  }
  const newIncentive = (rows: Incentive[]): Incentive[] => [
    ...rows,
    {
      name: '',
      type: 'One-Time',
      applicableTo: bm ? 'MF' : 'Franchisee',
      basis: 'Per Site',
      txnType: 'Both',
      threshold: null,
      amount: 0,
      frequency: 'One-Time',
    },
  ]
  const ufToggle = (v: boolean) => {
    if (busy.rent) return toast('Save or cancel the Rental / MG row being edited first', 'info')
    set({ noFixedMonthlyGuarantee: v, guaranteeType: v ? 'None' : 'Rental / MG Slab Based' })
  }
  return (
    <div className="space-y-4">
      <EditableGrid
        title="Incentive configuration"
        icon="gift"
        rows={plan.incentives}
        cols={incCols}
        onChange={(rows) => set({ incentives: rows })}
        makeNew={newIncentive}
        addLabel="Add incentive"
        rowErrors={incRows}
        onEditing={mark('inc')}
        minWidth={1150}
        checkRow={(r, i, rows) => validateIncentive(r, rows, i)}
      />
      {show ? <IssueList items={Object.values(incRows)} title="Incentives" /> : null}
      <Card className="overflow-hidden">
        <CardHeader title="Incentive rule settings" icon="settings" />
        <div className="grid gap-3 border-t border-line p-4 md:grid-cols-[180px_1fr_1fr]">
          <Field label="GST applicable" required>
            <Select value={plan.gstApplicable ? 'Yes' : 'No'} onChange={(e: Ev) => set({ gstApplicable: e.target.value === 'Yes' })}>
              <option>Yes</option>
              <option>No</option>
            </Select>
          </Field>
          <Field label="Eligibility criteria">
            <Input
              value={plan.incentiveEligibility ?? ''}
              maxLength={200}
              onChange={(e: Ev) => set({ incentiveEligibility: e.target.value })}
              placeholder="e.g., Applicable for active sites only"
            />
          </Field>
          <Field label="Remarks">
            <Input
              value={plan.incentiveRemarks ?? ''}
              maxLength={200}
              onChange={(e: Ev) => set({ incentiveRemarks: e.target.value })}
              placeholder="e.g., As per approved plan terms"
            />
          </Field>
        </div>
      </Card>

      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <Field label="Guarantee type" required htmlFor="guaranteeType" className="w-full sm:w-72">
            <Select
              id="guaranteeType"
              value={plan.guaranteeType}
              disabled={plan.noFixedMonthlyGuarantee}
              onChange={(e: Ev) => set({ guaranteeType: e.target.value as PlanX['guaranteeType'] })}
            >
              {GUARANTEE_TYPES.map((g) => (
                <option key={g}>{g}</option>
              ))}
            </Select>
          </Field>
          <label className="flex items-center gap-2 pb-2 text-body font-medium text-ink">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand-600"
              checked={plan.noFixedMonthlyGuarantee}
              onChange={(e) => ufToggle(e.target.checked)}
            />
            No fixed monthly guarantee (UF model)
          </label>
        </div>
        <p className="mt-3 flex items-start gap-2 text-xs text-muted">
          <Icon name="info" size={14} className="mt-px shrink-0 text-brand-600" />
          Configure Rental or MG rules as applicable to the selected plan. Palladium UF model does not have a fixed monthly guarantee.
        </p>
      </Card>
      <div
        className={plan.noFixedMonthlyGuarantee ? 'pointer-events-none opacity-50' : undefined}
        aria-disabled={plan.noFixedMonthlyGuarantee}
      >
        <EditableGrid
          title="Rental / MG configuration"
          icon="banknote"
          rows={plan.rentalMg}
          cols={rentCols}
          onChange={(rows) => set({ rentalMg: rows })}
          makeNew={newRental}
          rowErrors={rv.rows}
          onEditing={mark('rent')}
          readOnly={plan.noFixedMonthlyGuarantee}
          checkRow={(r) =>
            rangeCheck(r) ??
            (r.kind.includes('Waiver')
              ? r.amount !== 0
                ? 'A waiver row must have ₹0 (NIL).'
                : null
              : r.amount <= 0
                ? `Enter the monthly ${r.kind} amount.`
                : null)
          }
        />
      </div>
      {show ? <IssueList items={rv.list} title="Rental / MG" /> : null}
    </div>
  )
}

// ── Step 4 (editable part): validity, fixed fee, TDS ──────────────────────
export function StepValidity({ plan, set, show, errors }: Omit<StepProps, 'onEditing'> & { errors: Errors }) {
  const e = (k: string) => (show ? errors[k] : undefined)
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Validity & tax" icon="calendar" description="Effective dates, fixed fee / CRA cost and TDS" />
      <div className="grid gap-x-5 gap-y-3 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Effective from" required error={e('effectiveFrom') ?? errors.effectiveFrom}>
          <Input
            type="date"
            value={plan.effectiveFrom}
            invalid={!!errors.effectiveFrom}
            onChange={(ev: Ev) => set({ effectiveFrom: ev.target.value })}
          />
        </Field>
        <Field label="Effective to" error={errors.effectiveTo} hint="Leave empty for open-ended">
          <Input
            type="date"
            value={plan.effectiveTo ?? ''}
            min={plan.effectiveFrom}
            invalid={!!errors.effectiveTo}
            onChange={(ev: Ev) => set({ effectiveTo: ev.target.value || null })}
          />
        </Field>
        <Field label="Fixed fee / CRA cost per month (₹)" error={e('fixedFee')} htmlFor="fixedFee">
          <GroupedMoney
            format={plain}
            id="fixedFee"
            value={plan.fixedFee}
            invalid={!!e('fixedFee')}
            onChange={(p) => set({ fixedFee: p })}
          />
        </Field>
        <Field label="TDS (%)" error={errors.tdsPct} htmlFor="tds">
          <NumInput
            id="tds"
            value={plan.tdsPct}
            invalid={!!errors.tdsPct}
            ariaLabel="TDS percent"
            onChange={(n) => set({ tdsPct: n ?? 0 })}
          />
        </Field>
      </div>
    </Card>
  )
}

// ── read-only summary (Preview & Save) ────────────────────────────────────
function Kv({ items }: { items: [string, ReactNode, boolean?][] }) {
  return (
    <dl className="grid gap-x-5 gap-y-3 border-t border-line p-4 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v, wide]) => (
        <div key={k} className={wide ? 'sm:col-span-2 lg:col-span-3' : undefined}>
          <dt className="text-caption font-medium text-muted">{k}</dt>
          <dd className="mt-0.5 text-body break-words text-ink">{v || '—'}</dd>
        </div>
      ))}
    </dl>
  )
}
function Tbl({ heads, rows, empty }: { heads: string[]; rows: ReactNode[][]; empty: string }) {
  return (
    <div className="overflow-x-auto border-t border-line">
      <Table dense minWidth={760}>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`r-${i}`}>
              {r.map((c, k) => (
                <td key={`c-${k}`} className={td}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
          {!rows.length ? (
            <tr>
              <td colSpan={heads.length} className="px-3 py-5 text-center text-xs text-muted">
                {empty}
              </td>
            </tr>
          ) : null}
        </tbody>
      </Table>
    </div>
  )
}
const upto = (to: number | null, from: number) => (to === null ? `Above ${from - 1}` : String(to))

export function PlanSummary({ plan }: { plan: PlanX }) {
  const t = totalInvestment(plan)
  return (
    <div className="space-y-4">
      <Card className="overflow-hidden">
        <CardHeader title="Plan details" icon="fileText" />
        <Kv
          items={[
            ['Plan name', plan.name],
            ['Plan code / version', `${plan.code} · v${plan.version}`],
            ['Status', <Status key="s" value={plan.status} />],
            ['Business vertical', plan.vertical],
            ['Site category', plan.siteCategory],
            ['Plan type', plan.planType],
            ['Model type', plan.modelType],
            ['Applicable for', plan.applicableFor],
            ['Effective', `${fmtDate(plan.effectiveFrom)} – ${plan.effectiveTo ? fmtDate(plan.effectiveTo) : 'Open'}`],
            ['Eligibility criteria', plan.eligibility, true],
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Investment details" icon="landmark" />
        <Kv
          items={[
            ['Initial investment (₹)', rs(plan.investment.initial)],
            ['Refundable deposit (₹)', rs(plan.investment.refundableDeposit)],
            ['Upfront fee (₹)', rs(plan.investment.upfrontFee)],
            ['GST rate', `${plan.investment.gstRate}%`],
            ['GST amount (₹)', rs(t.gst)],
            [
              'Total investment (₹)',
              <span key="t" className="rounded bg-warning-50 px-2 py-0.5 font-bold">
                {rs(t.total)}
              </span>,
            ],
            ['Fixed fee / CRA cost per month (₹)', rs(plan.fixedFee)],
            ['TDS', `${plan.tdsPct}%`],
          ]}
        />
        {!t.consistent ? (
          <p className="border-t border-line px-4 py-2 text-xs text-warning-700">
            Initial investment does not equal Refundable deposit + Upfront fee.
          </p>
        ) : null}
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title={`Transaction slab · ${plan.planCategory}`} icon="listChecks" />
        <Tbl
          heads={[
            '#',
            'From',
            'To',
            'TXN count',
            'Franchise cash',
            'Franchise non cash',
            'MF cash',
            'MF non cash',
            'TL cash',
            'TL non cash',
          ]}
          empty="No transaction slabs."
          rows={plan.txnSlabs.map((s, i) => [
            i + 1,
            s.from,
            s.to ?? 'Above',
            s.to === null ? '—' : s.to - s.from + 1,
            s.fr.cash,
            s.fr.nonCash,
            s.mf.cash,
            s.mf.nonCash,
            s.tl.cash,
            s.tl.nonCash,
          ])}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Deposit commission" icon="banknote" />
        <Tbl
          heads={['#', 'From', 'To', 'Franchise (cash TXN)', 'Master franchise (cash TXN)', 'Team leader (cash TXN)']}
          empty="No deposit commission slabs."
          rows={plan.depositSlabs.map((s, i) => [i + 1, s.from, upto(s.to, s.from), s.fr, s.mf, s.tl])}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Incentive configuration" icon="gift" />
        <Tbl
          heads={[
            '#',
            'Incentive name',
            'Incentive type',
            'Applicable to',
            'Calculation basis',
            'Transaction type',
            'Threshold',
            'Rate / amount (₹)',
            'Payment frequency',
          ]}
          empty="No incentives configured."
          rows={plan.incentives.map((x, i) => [
            i + 1,
            x.name,
            x.type,
            x.applicableTo,
            x.basis,
            x.txnType,
            x.threshold ?? '—',
            rs(x.amount, x.type === 'Per Transaction' ? 2 : 0),
            x.frequency,
          ])}
        />
        <Kv
          items={[
            ['GST applicable', plan.gstApplicable ? 'Yes' : 'No'],
            ['Incentive eligibility', plan.incentiveEligibility],
            ['Remarks', plan.incentiveRemarks],
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Rental / MG configuration" icon="banknote" />
        {plan.noFixedMonthlyGuarantee ? (
          <p className="border-t border-line px-4 py-3 text-body text-ink-soft">
            No fixed monthly guarantee (UF model) — Rental / MG slabs do not apply.
          </p>
        ) : (
          <>
            <Tbl
              heads={['#', 'Configuration type', 'Cash TXN slab from', 'Cash TXN slab to', 'Monthly rental / MG (₹)', 'Applicable to']}
              empty="No Rental / MG slabs."
              rows={plan.rentalMg.map((r, i) => [
                i + 1,
                r.kind,
                r.from,
                r.to ?? 'Above',
                r.amount === 0 ? '0 (NIL)' : rs(r.amount),
                r.applicableTo,
              ])}
            />
            <p className="border-t border-line px-4 py-2 text-body">
              <span className="font-medium text-muted">Guarantee type:</span> {plan.guaranteeType}
            </p>
          </>
        )}
      </Card>
    </div>
  )
}
