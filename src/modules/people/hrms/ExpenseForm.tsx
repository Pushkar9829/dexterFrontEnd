import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ApiError, get, patch, post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { errMsg, inr, istToday, me, type InputEv, type SelectEv, type TextEv } from '../lib'
import { headByName, masterOnServer, useExpenseMaster, type MasterHead } from './expenseHeads'
import {
  EXPENSE_HEADS,
  OFFICE_CATEGORIES,
  PAYMENT_MODES,
  SEGMENT_LABEL,
  SEGMENTS,
  TRAVEL_MODES,
  type Claim,
  type ClaimItem,
  type PaymentMode,
  type Segment,
} from './expenseTypes'
import { useMasterOptions } from '@/lib/masters'
import { fmtMonth } from '@/lib/format'
import { MoneyInput } from '@/ds/RupeeInput'

// New claim (POST /hrms/expenses) or edit of an own Draft / Rejected claim (PATCH /hrms/expenses/:claimNo).
// Replaces the current "New claim" dialog and the per-segment "add expense" rows: one claim, any number of lines.
// Heads come from the expense master (GET /hrms/expense-heads in API mode). The server rejects inactive / unknown heads,
// a missing receipt where the head requires one, amounts above the head's per-line limit and, on submit, a line that
// takes the month over the head's monthly cap (OVER_MONTHLY_CAP); its per-line errors
// (details "items.<n>.category | receipt | amountPaise") are shown on the matching line.

type Line = {
  key: string
  date: string
  category: string
  purpose: string
  vendorRef: string
  amountPaise: number | null
  paymentMode: PaymentMode
  receiptName: string
  receiptFileId?: string
  remarks: string
  route: string
  travelMode: string
  km: string
}
let seq = 0
const blankLine = (segment: Segment): Line => ({
  key: `l${++seq}`,
  date: istToday(),
  category: segment === 'Office' ? OFFICE_CATEGORIES[0] : segment === 'Field' ? 'Fuel & Vehicle Running Expenses' : 'Staff Welfare & Tea',
  purpose: '',
  vendorRef: '',
  amountPaise: null,
  paymentMode: 'UPI',
  receiptName: '',
  remarks: '',
  route: '',
  travelMode: segment === 'Field' ? TRAVEL_MODES[0] : '',
  km: '',
})
const fromItem = (i: ClaimItem): Line => ({
  key: `l${++seq}`,
  date: i.date.slice(0, 10),
  category: i.category,
  purpose: i.purpose,
  vendorRef: i.vendorRef && i.vendorRef !== 'N/A' ? i.vendorRef : '',
  amountPaise: i.amountPaise,
  paymentMode: i.paymentMode,
  receiptName: i.receiptName ?? '',
  receiptFileId: i.receiptFileId,
  remarks: i.remarks && i.remarks !== '-' ? i.remarks : '',
  route: i.route ?? '',
  travelMode: i.travelMode ?? '',
  km: i.km != null ? String(i.km) : '',
})

export default function ExpenseForm() {
  const { claimNo } = useParams()
  // keyed on the claim: /new and each /:claimNo/edit get their own form state (the route element is otherwise reused,
  // and a save could go to the previously loaded claim)
  return <ClaimForm key={claimNo ?? 'new'} claimNo={claimNo} />
}

function ClaimForm({ claimNo }: { claimNo?: string }) {
  const nav = useNavigate()
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const editing = !!claimNo
  const [segment, setSegment] = useState<Segment>('Office')
  const [lines, setLines] = useState<Line[]>(() => [blankLine('Office')])
  const [declared, setDeclared] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null)
  const [loaded, setLoaded] = useState<Claim | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const u = me()
  const master = useExpenseMaster()
  // claimant details from the signed-in user's employee record (people picker: any staff user may read it) and
  // today's punch-in location (attendance); the claim month is the current IST month (server: month of creation)
  const [profile, setProfile] = useState<{ department?: string; designation?: string; location?: string }>({})
  useEffect(() => {
    const id = u?.employeeId
    if (!id) return
    let live = true
    get<{ items: { employeeId: string; department: string; designation: string }[] }>('/employees/picker', { q: id, limit: 20 })
      .then((r) => {
        const e = r.items.find((x) => x.employeeId === id)
        if (live && e) setProfile((p) => ({ ...p, department: e.department, designation: e.designation }))
      })
      .catch(() => undefined)
    get<{ items: { location?: string }[] }>('/hrms/attendance', { mine: 'true', date: istToday(), limit: 1 })
      .then((r) => {
        const loc = r.items[0]?.location
        if (live && loc) setProfile((p) => ({ ...p, location: loc }))
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [u?.employeeId])

  useEffect(() => {
    if (!claimNo) return
    get<Claim>(`/hrms/expenses/${encodeURIComponent(claimNo)}`)
      .then((c) => {
        setLoaded(c)
        setSegment(c.segment)
        setLines(c.items.map(fromItem))
      })
      .catch((e) => setLoadError(errMsg(e, 'Could not load this claim')))
  }, [claimNo])

  if (editing && loadError)
    return (
      <Alert tone="error" title="Could not load this claim">
        {loadError}
      </Alert>
    )
  if (editing && !loaded) return <Loading />
  if (loaded && loaded.status !== 'Draft' && loaded.status !== 'Rejected')
    return (
      <Alert tone="warning" title={`${loaded.claimNo} is ${loaded.status}`}>
        Only draft or rejected claims can be edited.
      </Alert>
    )
  if (!allow('Create')) return <Alert tone="warning" title="Your role cannot raise expense claims" />

  const setLine = (key: string, patch: Partial<Line>) => {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
    setErrors({})
  }
  const total = lines.reduce((a, l) => a + (l.amountPaise ?? 0), 0)

  const validate = () => {
    const e: Record<string, string> = {}
    lines.forEach((l) => {
      if (!l.date) e[`${l.key}.date`] = 'Pick the date.'
      if (l.category.trim().length < 2) e[`${l.key}.category`] = 'Choose a category.'
      if (l.purpose.trim().length < 2) e[`${l.key}.purpose`] = 'Say what it was for.'
      if (!l.amountPaise || l.amountPaise <= 0) e[`${l.key}.amount`] = 'Enter the amount.'
      if (l.km && (Number.isNaN(Number(l.km)) || Number(l.km) < 0)) e[`${l.key}.km`] = 'Enter kilometres as a number.'
    })
    if (!lines.length) e.form = 'Add at least one expense line.'
    return e
  }

  const save = async (submit: boolean) => {
    const e = validate()
    if (submit && !declared) e.declared = 'Confirm the declaration before submitting.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(submit ? 'submit' : 'draft')
    const items = lines.map((l) => ({
      date: l.date,
      category: l.category.trim(),
      purpose: l.purpose.trim(),
      vendorRef: l.vendorRef.trim().slice(0, 60) || 'N/A',
      amountPaise: l.amountPaise!,
      paymentMode: l.paymentMode,
      receiptName: l.receiptName,
      ...(l.receiptFileId ? { receiptFileId: l.receiptFileId } : {}),
      remarks: l.remarks.trim(),
      ...(segment === 'Field'
        ? { route: l.route.trim() || undefined, travelMode: l.travelMode || undefined, ...(l.km ? { km: Number(l.km) } : {}) }
        : {}),
    }))
    try {
      if (editing && loaded) {
        await patch(`/hrms/expenses/${encodeURIComponent(loaded.claimNo)}`, { items, ...(submit ? { submit: true } : {}) })
        toast.success(submit ? `${loaded.claimNo} sent for approval` : `${loaded.claimNo} saved`)
        nav(`/hrms/expenses/${encodeURIComponent(loaded.claimNo)}`)
      } else {
        const c = await post<Claim>('/hrms/expenses', { segment, items, submit })
        toast.success(submit ? `Claim ${c.claimNo} for ${inr(c.amountPaise)} sent for approval` : `Draft ${c.claimNo} saved`)
        nav(`/hrms/expenses/${encodeURIComponent(c.claimNo)}`)
      }
    } catch (err) {
      const next: Record<string, string> = { form: errMsg(err, 'Could not save the claim') }
      const details =
        err instanceof ApiError && err.details && typeof err.details === 'object' ? (err.details as Record<string, unknown>) : {}
      const FIELD: Record<string, string> = { category: 'category', receipt: 'receipt', amountPaise: 'amount' }
      for (const [k, v] of Object.entries(details)) {
        const m = /^items\.(\d+)\.(\w+)$/.exec(k)
        const line = m ? lines[Number(m[1])] : undefined
        if (line && FIELD[m![2]!] && typeof v === 'string') next[`${line.key}.${FIELD[m![2]!]}`] = v
      }
      setErrors(next)
    } finally {
      setBusy(null)
    }
  }

  const title = editing ? `Edit ${claimNo}` : 'New expense claim'
  return (
    // 19.12.2026 (design system): crisp cards; header buttons with icons
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        breadcrumbs={[
          { label: 'Expense claims', to: '/hrms/expenses' },
          ...(editing ? [{ label: claimNo!, to: `/hrms/expenses/${encodeURIComponent(claimNo!)}` }] : []),
        ]}
      />
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="Claim type" icon="receipt" />
            <div className="px-4 py-3">
              {editing ? (
                <p className="text-body text-ink">{SEGMENT_LABEL[segment]}</p>
              ) : (
                <Tabs
                  chips
                  className="!mb-0"
                  value={segment}
                  onChange={(v: Segment) => {
                    setSegment(v)
                    setLines((ls) => (ls.every((l) => !l.purpose && !l.amountPaise) ? [blankLine(v)] : ls))
                  }}
                  tabs={SEGMENTS.map((s) => ({ value: s, label: SEGMENT_LABEL[s] }))}
                />
              )}
              <p className="mt-2 text-label text-muted">
                {segment === 'Office'
                  ? 'Office utilities, courier, speed post, mobile recharge and stationery.'
                  : segment === 'Field'
                    ? 'Field travel, fuel, daily allowance, toll and stay.'
                    : 'Branch consumables and other staff expenses.'}
              </p>
            </div>
          </Card>

          {lines.map((l, n) => (
            <LineCard
              key={l.key}
              n={n + 1}
              line={l}
              segment={segment}
              master={master}
              errors={errors}
              onChange={(p) => setLine(l.key, p)}
              onRemove={lines.length > 1 ? () => setLines((ls) => ls.filter((x) => x.key !== l.key)) : undefined}
            />
          ))}
          <div>
            <Button variant="secondary" size="sm" icon="plus" onClick={() => setLines((ls) => [...ls, blankLine(segment)])}>
              Add another expense
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-4 self-start">
          <Card>
            <CardHeader title="Claimant" icon="user" />
            <DetailList
              items={[
                { label: 'Name', value: loaded?.empName ?? u?.name },
                { label: 'Employee ID', value: loaded?.empCode ?? u?.employeeId ?? '—' },
                { label: 'Department', value: loaded?.department ?? profile.department ?? '—' },
                { label: 'Designation', value: profile.designation ?? '—' },
                { label: 'Location', value: profile.location ?? <span className="text-muted">Not punched in today</span> },
                {
                  label: 'Claim month',
                  value: fmtMonth(loaded?.month ?? istToday().slice(0, 7)),
                },
              ]}
            />
            {!u?.employeeId ? (
              <p className="px-4 pb-3 text-label text-muted">
                Your sign-in is not linked to an employee record, so department and designation are unknown.
              </p>
            ) : null}
          </Card>
          <Card>
            <CardHeader title="Total" icon="wallet" />
            <div className="px-4 py-3">
              <p className="text-stat font-semibold text-ink tabular-nums">{inr(total)}</p>
              <p className="text-label text-muted">
                {lines.length} line{lines.length === 1 ? '' : 's'} · approval Senior → HR → Admin → Finance
              </p>
              <label className="mt-3 flex items-start gap-2 text-label text-ink-soft">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={declared}
                  onChange={(e: InputEv) => (setDeclared(e.target.checked), setErrors({}))}
                />
                I declare these expenses were incurred for official work and the receipts are genuine.
              </label>
              {errors.declared ? <p className="mt-1 text-caption text-danger-700">{errors.declared}</p> : null}
            </div>
          </Card>
        </div>
      </div>
      {/* 19.12.2026 (client): Cancel / save pinned to the bottom while the form scrolls — one format for every form */}
      <div className={FORM_BAR}>
        <Button icon="x" onClick={() => nav(-1)} disabled={!!busy} variant="danger-outline">
          Cancel
        </Button>
        <Button icon="file" loading={busy === 'draft'} disabled={!!busy} onClick={() => save(false)} variant="brand-outline">
          Save draft
        </Button>
        <Button icon="send" loading={busy === 'submit'} disabled={!!busy} onClick={() => save(true)}>
          Submit for approval
        </Button>
      </div>
    </div>
  )
}

function LineCard({
  n,
  line: l,
  segment,
  master,
  errors,
  onChange,
  onRemove,
}: {
  n: number
  line: Line
  segment: Segment
  master: MasterHead[]
  errors: Record<string, string>
  onChange: (p: Partial<Line>) => void
  onRemove?: () => void
}) {
  // Masters (System Configuration › Masters): travel modes and payment modes are admin-editable lists; the line's own
  // value stays selectable when it was deactivated
  const travelModes = useMasterOptions('travelModes', { current: l.travelMode || undefined, fallback: TRAVEL_MODES }).options
  const payModes = useMasterOptions('paymentModes', { current: l.paymentMode, fallback: PAYMENT_MODES }).options
  const toast = useToast()
  const file = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const err = (k: string) => errors[`${l.key}.${k}`]
  // heads come from the expense master: the server's active heads in API mode (the server accepts nothing else); in mock
  // mode the browser master, falling back to the standard list, plus the current office categories
  const segWord = segment === 'Office' ? 'Office staff' : segment === 'Field' ? 'Field staff' : 'Other staff'
  const active = master.filter((h) => h.active && (h.applicableTo === 'All employees' || h.applicableTo === segWord)).map((h) => h.name)
  const heads = masterOnServer ? active : active.length ? active : EXPENSE_HEADS
  const categories = !masterOnServer && segment === 'Office' ? [...new Set([...OFFICE_CATEGORIES, ...heads])] : heads
  const rule = headByName(master, l.category)
  const notes = [
    rule?.singleLimitPaise && l.amountPaise && l.amountPaise > rule.singleLimitPaise
      ? `Above the ${inr(rule.singleLimitPaise)} per-line limit for this head.`
      : '',
    rule?.receiptMandatory && !l.receiptName ? 'A receipt is mandatory for this head.' : '',
  ].filter(Boolean)
  const pick = async (e: InputEv) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    setUploading(true)
    try {
      const r = await uploadFile(f, { entity: 'HrmsClaim', purpose: 'hrms' })
      onChange({ receiptName: r.name, receiptFileId: r.fileId })
    } catch (er) {
      toast.error('Receipt not uploaded', errMsg(er))
    } finally {
      setUploading(false)
    }
  }
  const id = (k: string) => `${l.key}-${k}`
  return (
    <Card>
      <CardHeader
        title={`Expense ${n}`}
        icon="receipt"
        action={
          onRemove ? (
            <Button size="sm" variant="danger-outline" icon="trash" onClick={onRemove}>
              Remove
            </Button>
          ) : null
        }
      />
      <div className="grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Date" required error={err('date')} htmlFor={id('date')}>
          <Input
            id={id('date')}
            type="date"
            max={istToday()}
            value={l.date}
            onChange={(e: InputEv) => onChange({ date: e.target.value })}
          />
        </Field>
        {segment === 'Field' ? (
          <Field label="Travel mode" htmlFor={id('mode')}>
            <Select id={id('mode')} value={l.travelMode} onChange={(e: SelectEv) => onChange({ travelMode: e.target.value })}>
              {travelModes.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field label={segment === 'Office' ? 'Category' : 'Expense head'} required error={err('category')} htmlFor={id('cat')}>
          <Select id={id('cat')} value={l.category} onChange={(e: SelectEv) => onChange({ category: e.target.value })}>
            {(categories.includes(l.category) ? categories : [l.category, ...categories]).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </Field>
        <Field label="Amount" required error={err('amount')} htmlFor={id('amt')}>
          <MoneyInput
            id={id('amt')}
            value={l.amountPaise}
            invalid={!!err('amount')}
            onChange={(v: number | null) => onChange({ amountPaise: v })}
          />
        </Field>
        <Field label="Purpose" required error={err('purpose')} htmlFor={id('purpose')} className="sm:col-span-2">
          <Input
            id={id('purpose')}
            placeholder="Client site visit, Bewar to Mainpuri"
            value={l.purpose}
            invalid={!!err('purpose')}
            onChange={(e: InputEv) => onChange({ purpose: e.target.value })}
          />
        </Field>
        <Field label="Paid by" htmlFor={id('pay')}>
          <Select id={id('pay')} value={l.paymentMode} onChange={(e: SelectEv) => onChange({ paymentMode: e.target.value as PaymentMode })}>
            {payModes.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        {segment === 'Field' ? (
          <>
            <Field label="Route or place visited" htmlFor={id('route')} className="sm:col-span-2">
              <Input
                id={id('route')}
                placeholder="Bewar to site"
                value={l.route}
                onChange={(e: InputEv) => onChange({ route: e.target.value })}
              />
            </Field>
            <Field label="Distance (km)" error={err('km')} htmlFor={id('km')}>
              <Input
                id={id('km')}
                inputMode="decimal"
                value={l.km}
                onChange={(e: InputEv) => onChange({ km: e.target.value.replace(/[^\d.]/g, '') })}
              />
            </Field>
          </>
        ) : null}
        <Field label="Vendor or UTR reference" htmlFor={id('ref')}>
          <Input
            id={id('ref')}
            placeholder="UTR 589110003236"
            value={l.vendorRef}
            onChange={(e: InputEv) => onChange({ vendorRef: e.target.value })}
          />
        </Field>
        <Field
          label="Receipt"
          required={!!rule?.receiptMandatory}
          error={err('receipt')}
          hint={l.receiptName || 'PDF or photo of the bill'}
          htmlFor={id('rcpt')}
        >
          <div className="flex gap-2">
            <input ref={file} id={id('rcpt')} type="file" accept="image/*,application/pdf" className="sr-only" onChange={pick} />
            <Button
              size="sm"
              variant={l.receiptName ? 'edit-outline' : 'secondary'}
              icon="file"
              loading={uploading}
              onClick={() => file.current?.click()}
            >
              {l.receiptName ? 'Replace' : 'Upload receipt'}
            </Button>
            {l.receiptName ? (
              <Button
                size="sm"
                variant="danger-outline"
                icon="trash"
                onClick={() => onChange({ receiptName: '', receiptFileId: undefined })}
              >
                Remove
              </Button>
            ) : null}
          </div>
        </Field>
        <Field label="Remarks" htmlFor={id('rem')}>
          <Textarea
            id={id('rem')}
            rows={1}
            className="min-h-8!"
            value={l.remarks}
            onChange={(e: TextEv) => onChange({ remarks: e.target.value })}
          />
        </Field>
      </div>
      {notes.length ? (
        <p className="border-t border-line px-4 py-2 text-label text-warning-700">
          {notes.join(' ')}{' '}
          <span className="text-muted">
            {masterOnServer
              ? '(expense master rule; the claim cannot be saved until it is met)'
              : '(expense master rule on this browser; the server does not enforce it)'}
          </span>
        </p>
      ) : null}
    </Card>
  )
}
