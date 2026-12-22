// Form for any finance register, driven by the register's sections (registers.tsx). Values are kept in backend
// shape (paise, ISO dates), so what is typed is what is sent. Server-calculated fields are previewed live (calc.ts)
// and master data is filled in when an ATM / site / HPY code / franchise is entered (lookup.ts).
import { useEffect, useRef, useState } from 'react'
import { ApiError, get, uploadFile } from '@/lib/api'
import { FileDrop } from '@/ds/FileDrop'
import { Button, Card, CardHeader, DataTable, Field, Input, Select, Switch, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useCanIn } from '@/lib/guard'
import { useMasterLabel, useMasterOptions } from '@/lib/masters'
import { CALC, OVERRIDABLE } from './calc'
import { downloadStored, errText, fetchAllPages, fyShort, getPath, inr, openFile, sameFy, setPath, type FinRec } from './lib'
import {
  BANK_NAMES,
  CLF_BANKS,
  STATES,
  approvedGstMapping,
  atmForHpy,
  findFranchise,
  findSite,
  lastRecordFor,
  loadCategory,
  lookupIfsc,
  siteAccounts,
  useCategory,
  useEmployees,
  useHpyCodes,
} from './lookup'
import type { Field as FieldDef, OptionSource, Register, Section } from './registers'
import { Table } from '@/ds/Table'
import { MoneyInput } from '@/ds/RupeeInput'

/** `overrides`: calculated fields replaced by hand (field → paise); `overrideReason` is sent with a new / changed one. */
export type FormValue = {
  data: Record<string, any>
  atmId: string
  siteId: string
  overrides?: Record<string, number>
  overrideReason?: string
}

/** Saved overrides as field → value. */
export const savedOverrides = (orig?: FinRec): Record<string, number> =>
  Object.fromEntries(Object.entries(orig?.overrides ?? {}).map(([k, e]) => [k, e.value]))
const sameMap = (a: Record<string, number>, b: Record<string, number>) =>
  JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort())
/** Overrides that are new or changed against the saved record (these need a reason). */
export function newOverrides(v: FormValue, orig?: FinRec) {
  const prev = savedOverrides(orig)
  return Object.entries(v.overrides ?? {})
    .filter(([k, x]) => prev[k] !== x)
    .map(([k]) => k)
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)
const visible = (f: FieldDef, data: Record<string, any>) => !f.showIf || f.showIf(data)
export const labelOf = (f: FieldDef, data: Record<string, any>) => f.labelFor?.(data) ?? f.label
const fieldId = (key: string) => `f-${key.replace(/[^a-z0-9]/gi, '-')}`

export function readField(v: FormValue, f: FieldDef) {
  if (f.key === '@atmId') return v.atmId
  if (f.key === '@siteId') return v.siteId
  return getPath(v.data, f.key)
}

/**
 * Value that empties a field the server accepts as empty: '' for plain text and file links, 0 for amounts with a
 * server default of 0. Fields with a checked format (PAN, IFSC, mobile, e-mail, dates, lists) cannot be emptied —
 * the server merges a correction over the saved data and has no "remove" for them.
 */
export function clearValue(f: FieldDef): '' | 0 | undefined {
  if (f.noBlank) return undefined
  switch (f.type) {
    case undefined:
    case 'text':
    case 'upper':
    case 'textarea':
    case 'combo':
    case 'file':
      return ''
    case 'money':
    case 'number':
      return 0
    default:
      return undefined
  }
}

const required = (f: FieldDef, d: Record<string, any>) => !!f.required || !!f.requiredIf?.(d)

/** Required-field check — run on submit only; drafts may be incomplete (the server re-checks formats and rules). */
export function validateForm(cfg: Register, v: FormValue) {
  const errors: Record<string, string> = {}
  for (const s of cfg.sections)
    for (const f of s.fields) {
      if (f.computed || !required(f, v.data) || !visible(f, v.data)) continue
      if (f.key === '@atmId' && !v.atmId && v.siteId) continue
      if (isEmpty(readField(v, f)))
        errors[f.key] =
          f.type === 'files' || f.type === 'file'
            ? `Attach the ${labelOf(f, v.data).toLowerCase()}`
            : `Enter the ${labelOf(f, v.data).toLowerCase()}`
    }
  return { ...errors, ...(cfg.validate?.(v.data) ?? {}) }
}

/** Saved values that were emptied but cannot be sent empty (always checked, drafts too). */
export function blankErrors(cfg: Register, v: FormValue, orig?: FinRec) {
  const errors: Record<string, string> = {}
  if (!orig) return errors
  for (const s of cfg.sections)
    for (const f of s.fields) {
      if (f.computed || f.key.startsWith('@') || f.key.includes('.') || !visible(f, v.data)) continue
      if (
        isEmpty(getPath(v.data, f.key)) &&
        !isEmpty(getPath(orig.data, f.key)) &&
        clearValue(f) === undefined &&
        f.type !== 'files' &&
        f.type !== 'kyc' &&
        f.type !== 'bool'
      )
        errors[f.key] = 'This cannot be emptied once saved — enter the corrected value'
    }
  return errors
}

/**
 * Body for create / patch / correct: editable, visible fields. On edit / correct a field that had a value and was
 * cleared is sent as its empty value ('' or 0) so the clearing is saved; nested blocks (A/C change particulars)
 * are sent whole, so a cleared nested field is simply left out.
 */
export function buildBody(cfg: Register, v: FormValue, orig?: FinRec) {
  let body: Record<string, any> = {}
  for (const s of cfg.sections)
    for (const f of s.fields) {
      if (f.computed || f.key.startsWith('@') || !visible(f, v.data)) continue
      const val = getPath(v.data, f.key)
      if (f.type === 'bool') {
        body = setPath(body, f.key, !!val)
        continue
      }
      if (f.type === 'files' || f.type === 'kyc') {
        body = setPath(body, f.key, Array.isArray(val) ? val : [])
        continue
      }
      if (isEmpty(val) || (typeof val === 'string' && !val.trim())) {
        if (!orig || f.key.includes('.') || isEmpty(getPath(orig.data, f.key))) continue
        const cv = clearValue(f)
        if (cv !== undefined) body = setPath(body, f.key, cv)
        continue
      }
      body = setPath(body, f.key, typeof val === 'string' ? val.trim() : val)
    }
  if (cfg.site === 'required') {
    if ((v.atmId ?? '').trim()) body.atmId = v.atmId.trim().toUpperCase()
    if ((v.siteId ?? '').trim()) body.siteId = v.siteId.trim()
  }
  // overrides are sent only when they differ from the saved set (the server keeps them otherwise); {} clears them
  const ov = v.overrides ?? {}
  if (!sameMap(ov, savedOverrides(orig))) {
    body.overrides = ov
    if (v.overrideReason?.trim()) body.overrideReason = v.overrideReason.trim()
  }
  return body
}

/** Server error codes (finance hooks) → the field they are about. */
const CODE_FIELD: Record<string, string> = {
  GSTIN_MISMATCH: 'gstNumber',
  GSTIN_REQUIRED: 'gstin',
  GSTIN_STATE_MISMATCH: 'gstin',
  GSTIN_PAN_MISMATCH: 'gstin',
  UTR_REQUIRED: 'utrNumber',
  PAN_REQUIRED: 'panNo',
  OVERPAID: 'paidAmount',
  OVER_BILL: 'approvedAmount',
  CHALLAN_REQUIRED: 'challanBsrCode',
  ACCOUNT_REQUIRED: 'accountNumber',
  CASH_LIMIT: 'amount',
  DOCUMENTS_REQUIRED: 'documentFileIds',
  SAME_ACCOUNT: 'settlementNew.accountNumber',
  SETTLEMENT_REQUIRED: 'hasSettlementChange',
  PAYOUT_REQUIRED: 'hasPayoutChange',
  UNKNOWN_EMPLOYEE: 'empId',
  UNKNOWN_FRANCHISE: 'franchiseId',
  SITE_REQUIRED: '@atmId',
  UNMAPPED_SITE: '@atmId',
  SITE_MISMATCH: '@siteId',
  OVERRIDE_REASON_REQUIRED: 'overrideReason',
  OVERRIDE_NOT_ALLOWED: 'overrideReason',
}
/** Server validation details ({ path, message }[]) and known error codes → inline errors. */
export function serverErrors(e: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const details = (e as { details?: unknown })?.details
  if (Array.isArray(details))
    for (const d of details as { path?: string; message?: string }[]) {
      if (!d?.path) continue
      const path = d.path.replace(/^changes\./, '')
      out[path === 'atmId' || path === 'siteId' ? `@${path}` : path] = d.message ?? 'Check this value'
    }
  if (e instanceof ApiError) {
    const msg = e.message
    if (CODE_FIELD[e.code]) out[CODE_FIELD[e.code]] = msg
    if (e.code === 'GSTIN_MISMATCH') out.gstNumber = msg
    if (e.code === 'DUPLICATE') {
      const fields = (e.details as { fields?: string[] })?.fields
      if (fields?.length) out[fields[fields.length - 1]] = msg
    }
  }
  return out
}

/**
 * Duplicate check across both financial-year spellings ("26-27" and "2026-27"): the server compares the text
 * exactly, so a record saved with the other spelling would not be caught there.
 */
export async function duplicateError(cfg: Register, v: FormValue, recordId?: string): Promise<Record<string, string>> {
  const u = cfg.unique
  if (!u || !cfg.fyKey) return {}
  const vals = u.fields.map((k) => getPath(v.data, k))
  if (vals.some((x) => isEmpty(x))) return {}
  const qField = u.fields.find((k) => k !== cfg.fyKey)!
  try {
    const rows = await fetchAllPages(cfg.key, { q: String(getPath(v.data, qField)).slice(0, 100) })
    const hit = rows.find(
      (r) =>
        r.status !== 'Rejected' &&
        r.recordId !== recordId &&
        u.fields.every((k, i) => (k === cfg.fyKey ? sameFy(r.data[k], vals[i]) : String(r.data[k] ?? '') === String(vals[i]))),
    )
    return hit ? { [u.fields[u.fields.length - 1]]: `${u.message} (${hit.recordId})` } : {}
  } catch {
    return {} // the server still checks the exact spelling
  }
}

// ── controls ─────────────────────────────────────────────────────────────
function EmployeeSelect({
  value,
  onPick,
  invalid,
  id,
}: {
  value: string
  onPick: (e: { employeeId: string; name?: string; designation?: string; department?: string } | null) => void
  invalid?: boolean
  id: string
}) {
  const list = useEmployees()
  const items = list.data ?? []
  return (
    <Select
      id={id}
      invalid={invalid}
      value={value ?? ''}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
        onPick(items.find((x) => x.employeeId === e.target.value) ?? (e.target.value ? { employeeId: e.target.value } : null))
      }
    >
      <option value="">{list.loading ? 'Loading employees…' : list.error ? 'Could not load employees' : 'Select an employee'}</option>
      {value && !items.some((e) => e.employeeId === value) ? <option value={value}>{value}</option> : null}
      {items.map((e) => (
        <option key={e.employeeId} value={e.employeeId}>
          {e.name} · {e.employeeId}
          {e.department ? ` · ${e.department}` : ''}
        </option>
      ))}
    </Select>
  )
}

const OTHER = '__other__'
/** Dropdown from a known list, keeping a value outside it, with "Other…" for typing a new one. */
/** Rupee amount that may be negative (Overage / Shortage, spec 14.11.2026): "-2533.33" → -253333 paise. */
function SignedMoneyInput({
  id,
  value,
  invalid,
  onChange,
}: {
  id: string
  value: number | null
  invalid?: boolean
  onChange: (p: number | null) => void
}) {
  const fmt = (p: number | null) => (p == null ? '' : String(p / 100))
  const [text, setText] = useState(fmt(value))
  const [last, setLast] = useState(value)
  const parse = (s: string) => {
    const m = /^(-?)(\d+)(?:\.(\d{0,2}))?$/.exec(s)
    if (!m) return null
    const p = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'))
    return m[1] ? -p : p
  }
  if (value !== last) {
    setLast(value)
    if (parse(text) !== value) setText(fmt(value))
  }
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-body text-muted">₹</span>
      <Input
        id={id}
        inputMode="decimal"
        className="pl-6 tabular-nums"
        invalid={invalid}
        value={text}
        placeholder="0"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const next = e.target.value.replace(/[^\d.-]/g, '').replace(/(?!^)-/g, '')
          setText(next)
          onChange(parse(next))
        }}
      />
    </div>
  )
}

/**
 * A select whose options come from an admin-editable master (System Configuration › Masters); the field's `options`
 * are only the fallback (mock mode / before the list loads). The value on screen stays selectable when the admin has
 * deactivated it, so an old record still shows and saves its value.
 */
function MasterFieldSelect({
  id,
  master,
  fallback,
  value,
  invalid,
  onChange,
}: {
  id: string
  master: string
  fallback: readonly (string | number)[]
  value: string
  invalid?: boolean
  onChange: (v: string | undefined) => void
}) {
  const { options } = useMasterOptions(master, { current: value || undefined, fallback: fallback.map(String) })
  return (
    <Select
      id={id}
      invalid={invalid}
      value={value}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value === '' ? undefined : e.target.value)}
    >
      <option value="">Select</option>
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.inactive && o.value !== value}>
          {o.label}
        </option>
      ))}
    </Select>
  )
}

/** ComboSelect (list + "Other" to type a value) over a master's active values. */
function MasterCombo({
  master,
  fallback,
  ...rest
}: {
  id: string
  master: string
  fallback: readonly (string | number)[]
  value: string
  invalid?: boolean
  onChange: (v: string) => void
  onCommit?: (v: string) => void
}) {
  const { options } = useMasterOptions(master, { fallback: fallback.map(String) })
  return <ComboSelect {...rest} options={options.map((o) => o.value)} />
}

function ComboSelect({
  id,
  value,
  options,
  invalid,
  onChange,
  onCommit,
}: {
  id: string
  value: string
  options: readonly string[]
  invalid?: boolean
  onChange: (v: string) => void
  onCommit?: (v: string) => void
}) {
  const [typing, setTyping] = useState(false)
  if (typing)
    return (
      <span className="flex gap-1.5">
        <Input
          id={id}
          autoFocus
          invalid={invalid}
          value={value ?? ''}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
          onBlur={(e: React.FocusEvent<HTMLInputElement>) => onCommit?.(e.target.value)}
        />
        <Button icon="list" size="sm" variant="secondary" onClick={() => setTyping(false)}>
          List
        </Button>
      </span>
    )
  return (
    <Select
      id={id}
      invalid={invalid}
      value={value ?? ''}
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
        if (e.target.value === OTHER) return setTyping(true)
        onChange(e.target.value)
        onCommit?.(e.target.value)
      }}
    >
      <option value="">Select</option>
      {value && !options.includes(value) ? <option value={value}>{value}</option> : null}
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
      <option value={OTHER}>Other…</option>
    </Select>
  )
}

export function FileChip({ id, onRemove }: { id: string; onRemove?: () => void }) {
  const toast = useToast()
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-line bg-sunken px-2 py-0.5 text-xs tabular-nums">
      <button
        type="button"
        className="text-brand-700 hover:underline"
        onClick={() => openFile(id).catch((e) => toast.error('Could not open the file', errText(e)))}
      >
        {id}
      </button>
      {onRemove ? (
        <button type="button" aria-label={`Remove ${id}`} className="text-muted hover:text-danger-700" onClick={onRemove}>
          ×
        </button>
      ) : null}
    </span>
  )
}

type FileMeta = { fileId: string; originalName?: string; purpose?: string; createdAt?: string; uploadedByName?: string }
/** Documents with their type (the file's purpose), name and upload time. */
export function DocumentTable({ ids, onRemove }: { ids: string[]; onRemove?: (id: string) => void }) {
  const toast = useToast()
  const docLabel = useMasterLabel('financeDocTypes') // renamed labels of the stored document types
  const meta = useApi(
    () => Promise.all(ids.map((id) => get<FileMeta>(`/files/${encodeURIComponent(id)}`).catch(() => ({ fileId: id }) as FileMeta))),
    [ids.join(',')],
  )
  if (!ids.length) return null
  const rows = meta.data ?? ids.map((id) => ({ fileId: id }) as FileMeta)
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <DataTable
        rows={rows}
        rowKey={(m: FileMeta) => m.fileId}
        minWidth={480}
        columns={[
          { key: 'sn', header: 'S No.', className: 'w-14 tabular-nums', cell: (m: FileMeta) => rows.indexOf(m) + 1 },
          { key: 'type', header: 'Document Type', cell: (m: FileMeta) => docLabel(m.purpose) || '—' },
          {
            key: 'file',
            header: 'File Name',
            cell: (m: FileMeta) => (
              <button
                type="button"
                className="text-brand-700 hover:underline"
                onClick={() => openFile(m.fileId).catch((e) => toast.error('Could not open the file', errText(e)))}
              >
                {m.originalName || m.fileId}
              </button>
            ),
          },
          {
            key: 'at',
            header: 'Uploaded On',
            cell: (m: FileMeta) => <span className="whitespace-nowrap">{m.createdAt ? fmtDateTime(m.createdAt) : '—'}</span>,
          },
          {
            key: 'act',
            header: 'Actions',
            align: 'right' as const,
            cell: (m: FileMeta) => (
              <span className="inline-flex gap-1">
                <Button
                  size="icon-sm"
                  variant="brand-outline"
                  icon="eye"
                  aria-label="View Document"
                  title="View Document"
                  onClick={() => openFile(m.fileId).catch((e) => toast.error('Could not open the file', errText(e)))}
                />
                <Button
                  size="icon-sm"
                  variant="secondary"
                  icon="download"
                  aria-label="Download Document"
                  title="Download Document"
                  onClick={() =>
                    downloadStored(m.fileId, m.originalName).catch((e) => toast.error('Could not download the file', errText(e)))
                  }
                />
                {onRemove ? (
                  <Button
                    size="icon-sm"
                    variant="danger-outline"
                    icon="trash"
                    aria-label="Delete Document"
                    title="Delete Document"
                    onClick={() => onRemove(m.fileId)}
                  />
                ) : null}
              </span>
            ),
          },
        ]}
      />
    </div>
  )
}

function Upload({
  value,
  multiple,
  onChange,
  refId,
  docTypes: docFallback,
  docList,
  onBusy,
}: {
  value: string | string[] | undefined
  multiple: boolean
  onChange: (v: any) => void
  refId?: string
  docTypes?: readonly string[]
  docList?: string
  onBusy: (busy: boolean) => void
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  // Masters: 'financeDocTypes' filtered to this register's list (meta.lists); the field's docTypes = offline fallback
  const docOptions = useMasterOptions('financeDocTypes', {
    fallback: docFallback ?? [],
    filter: docList ? { field: 'lists', value: docList } : undefined,
  }).options
  const docTypes = docFallback ? docOptions : undefined
  const [docType, setDocType] = useState(docFallback?.[0] ?? '')
  useEffect(() => {
    if (docTypes?.length && !docTypes.some((o) => o.value === docType)) setDocType(docTypes[0]!.value)
  }, [docTypes, docType])
  const ids = (Array.isArray(value) ? value : value ? [value] : []) as string[]
  const pick = async (files: File[]) => {
    setBusy(true)
    onBusy(true)
    try {
      const done: string[] = []
      for (const f of files)
        done.push((await uploadFile(f, { entity: 'FinanceRecord', ref: refId, purpose: docTypes ? docType : undefined })).fileId)
      onChange(multiple ? [...ids, ...done].slice(0, 20) : done[0])
      toast.success(done.length > 1 ? `${done.length} files uploaded` : 'File uploaded')
    } catch (e) {
      toast.error('Upload failed', errText(e))
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }
  const remove = (id: string) => onChange(multiple ? ids.filter((x) => x !== id) : '')
  if (docTypes)
    return (
      <div className="flex flex-col gap-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-label font-medium text-ink-soft">
            <span>
              Document Type <span className="text-danger-600">*</span>
            </span>
            <Select
              aria-label="Document Type"
              value={docType}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDocType(e.target.value)}
            >
              {docTypes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </label>
          <div className="flex flex-col gap-1 text-label font-medium text-ink-soft">
            <span>
              Upload Document <span className="text-danger-600">*</span>
            </span>
            <FileDrop
              accept=".pdf,.jpg,.jpeg,.png"
              multiple={multiple}
              busy={busy}
              disabled={!multiple && !!ids.length}
              onFiles={(files) => void pick(files)}
            />
          </div>
        </div>
        <p className="text-body font-semibold text-ink">View Documents</p>
        {ids.length ? (
          <DocumentTable ids={ids} onRemove={remove} />
        ) : (
          <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-body text-muted">
            No documents uploaded yet
          </p>
        )}
      </div>
    )
  return (
    <div className="flex flex-col gap-2">
      {ids.length ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {ids.map((id) => (
            <FileChip key={id} id={id} onRemove={() => remove(id)} />
          ))}
        </div>
      ) : null}
      {multiple || !ids.length ? (
        <FileDrop accept=".pdf,.jpg,.jpeg,.png" multiple={multiple} busy={busy} onFiles={(files) => void pick(files)} />
      ) : null}
    </div>
  )
}

type Kyc = { person: string; vendorName: string; docType: string; docRefNo: string }
const KYC_PERSONS = ['First Person', 'Second Person', 'Third Person']
/** offline fallback of the 'financeDocTypes' vendorKyc list */
const KYC_DOC_TYPES = ['PAN Card', 'Aadhaar No.', 'Voter ID', 'Passport']
function KycRows({ value, onChange, fixed }: { value: Kyc[] | undefined; onChange: (v: Kyc[]) => void; fixed?: boolean }) {
  const rows = value ?? []
  // Masters: 'financeDocTypes' vendorKyc list; the rows' stored types stay selectable
  const docOptions = useMasterOptions('financeDocTypes', {
    fallback: KYC_DOC_TYPES,
    filter: { field: 'lists', value: 'vendorKyc' },
    current: rows.map((r) => r.docType).filter(Boolean),
  }).options
  const docSelect = (o: { value: string; label: string; inactive?: boolean }, cur: string) => (
    <option key={o.value} value={o.value} disabled={o.inactive && o.value !== cur}>
      {o.label}
    </option>
  )
  const set = (i: number, k: keyof Kyc, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  if (fixed) {
    // Sumit's Vendor / KYC table: three persons × two documents, Person fixed
    const base: Kyc[] = KYC_PERSONS.flatMap((person) =>
      ['PAN Card', 'Aadhaar No.'].map((docType) => ({ person, vendorName: '', docType, docRefNo: '' })),
    )
    const list = rows.length ? rows : base
    const put = (i: number, k: keyof Kyc, v: string) => onChange(list.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
    const star = <span className="text-danger-600">*</span>
    return (
      <div className="overflow-x-auto rounded-md border border-line">
        <Table dense minWidth={640}>
          <thead>
            <tr>
              <th>Person</th>
              <th>Vendor Name {star}</th>
              <th>Document Type {star}</th>
              <th>Document Reference No. {star}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((r, i) => {
              // client 12.12.2026: one vendor name per person (Axis & ICICI), shared by the PAN and Aadhaar rows
              const first = r.person !== list[i - 1]?.person
              const span = list.filter((x) => x.person === r.person).length
              return (
                <tr key={i} className={first ? '' : ''}>
                  {first ? (
                    <td rowSpan={span} className="whitespace-nowrap font-medium">
                      {r.person}
                    </td>
                  ) : null}
                  {first ? (
                    <td rowSpan={span}>
                      <Input
                        aria-label={`${r.person} vendor name`}
                        placeholder="Enter Vendor Name"
                        value={r.vendorName}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                          onChange(list.map((x) => (x.person === r.person ? { ...x, vendorName: e.target.value } : x)))
                        }
                      />
                    </td>
                  ) : null}
                  <td>
                    <Select
                      aria-label={`${r.person} document type`}
                      value={r.docType}
                      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => put(i, 'docType', e.target.value)}
                    >
                      {docOptions.map((o) => docSelect(o, r.docType))}
                    </Select>
                  </td>
                  <td>
                    <Input
                      aria-label={`${r.person} document reference no.`}
                      placeholder="Enter Document Reference No."
                      value={r.docRefNo}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => put(i, 'docRefNo', e.target.value.toUpperCase())}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          <Input
            aria-label="Person"
            placeholder="Person (e.g. first person)"
            value={r.person}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'person', e.target.value)}
          />
          <Input
            aria-label="Vendor name"
            placeholder="Vendor name"
            value={r.vendorName}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'vendorName', e.target.value)}
          />
          <Select
            aria-label="Document type"
            value={r.docType}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set(i, 'docType', e.target.value)}
          >
            {docOptions.map((o) => docSelect(o, r.docType))}
          </Select>
          <Input
            aria-label="Document number"
            placeholder="Document number"
            value={r.docRefNo}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(i, 'docRefNo', e.target.value.toUpperCase())}
          />
          <Button
            size="icon-sm"
            variant="danger-outline"
            icon="trash"
            aria-label="Remove row"
            onClick={() => onChange(rows.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      {rows.length < 10 ? (
        <Button
          size="sm"
          variant="secondary"
          icon="plus"
          onClick={() => onChange([...rows, { person: '', vendorName: '', docType: 'PAN Card', docRefNo: '' }])}
        >
          Add KYC row
        </Button>
      ) : null}
    </div>
  )
}

/** GST invoice number = prefix + sequence (as in the current app), with the next free sequence from the register. */
function InvoiceNumberBuilder({
  value,
  fYear,
  invalid,
  onChange,
}: {
  value: string
  fYear?: string
  invalid?: boolean
  onChange: (v: string) => void
}) {
  const toast = useToast()
  const split = (v: string) => {
    const m = /^(.*?)(\d+)$/.exec(v ?? '')
    return m ? { prefix: m[1], seq: m[2] } : { prefix: v ? v : `GST/${fyShort(fYear) || ''}/`, seq: '' }
  }
  const [parts, setParts] = useState(() => split(value))
  const [busy, setBusy] = useState(false)
  const set = (next: { prefix: string; seq: string }) => {
    setParts(next)
    onChange(next.seq ? `${next.prefix}${next.seq}` : next.prefix === parts.prefix ? value : '')
  }
  const nextNumber = async () => {
    const prefix = parts.prefix.trim()
    if (!prefix) return toast.error('Enter the invoice prefix first')
    setBusy(true)
    try {
      const rows = await fetchAllPages('gst-invoices', { q: prefix.slice(0, 100) })
      const seqs = rows
        .map((r) => String(r.data.invoiceNumber ?? ''))
        .filter((n) => n.startsWith(prefix))
        .map((n) => (/^\d+$/.test(n.slice(prefix.length)) ? n.slice(prefix.length) : ''))
        .filter(Boolean)
      const width = Math.max(5, ...seqs.map((x) => x.length))
      const next = String(Math.max(0, ...seqs.map(Number)) + 1).padStart(width, '0')
      set({ prefix, seq: next })
      toast.success(
        `Next number ${prefix}${next}`,
        seqs.length ? `After ${seqs.length} invoice${seqs.length === 1 ? '' : 's'} with this prefix` : 'First invoice with this prefix',
      )
    } catch (e) {
      toast.error('Could not read the last invoice number', errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    // 19.12.2026 (design system): prefix + sequence on one line, the full number with "Next number" under it, so
    // nothing is cut off in a one-third-width form column.
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Input
          aria-label="Invoice prefix"
          placeholder="Prefix, e.g. GST/26-27/"
          value={parts.prefix}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ ...parts, prefix: e.target.value.toUpperCase() })}
        />
        <Input
          aria-label="Sequence number"
          placeholder="Sequence, e.g. 00142"
          inputMode="numeric"
          value={parts.seq}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => set({ ...parts, seq: e.target.value.replace(/\D/g, '') })}
        />
      </div>
      <div className="flex gap-2">
        <Input
          id="f-invoiceNumber"
          aria-label="Invoice number"
          invalid={invalid}
          className="min-w-0 flex-1"
          value={value ?? ''}
          maxLength={16}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value.toUpperCase())}
        />
        <Button className="h-8 shrink-0" size="sm" variant="secondary" icon="refresh" loading={busy} onClick={nextNumber}>
          Next number
        </Button>
      </div>
    </div>
  )
}

const PRESET_BANK: Record<string, string> = { 'Axis Indent': 'Axis Bank', ICICI: 'ICICI Bank' }

export default function RecordForm({
  cfg,
  value,
  onChange,
  errors,
  refId,
  onUploading,
}: {
  cfg: Register
  value: FormValue
  onChange: (v: FormValue) => void
  errors: Record<string, string>
  refId?: string
  onUploading?: (busy: boolean) => void
}) {
  const hpyCodes = useHpyCodes()
  const plans = useCategory('plans')
  const payees = useCategory('payeeAccounts')
  const payeeCategories = [...new Set(['HPY', ...payees.map((p) => p.category || 'HPY')])]
  const payeeAccounts = (cat?: string) => payees.filter((p) => (p.category || 'HPY') === (cat || 'HPY')).map((p) => p.name)
  const latest = useRef(value)
  latest.current = value
  const uploads = useRef(0)
  const looked = useRef<string>('')
  const [note, setNote] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [looking, setLooking] = useState(false)
  const allow = useCanIn('Finance')
  const canOverride = (f: FieldDef) => !!f.computed && f.type === 'money' && !!OVERRIDABLE[cfg.key]?.includes(f.key) && allow('Edit')
  const overrides = value.overrides ?? {}
  const calc = CALC[cfg.key]?.(value.data)
  /** Switch an override on (starting from the calculated value) or off. */
  const setOverride = (key: string, v: number | undefined) => {
    const cur = latest.current
    const next = { ...(cur.overrides ?? {}) }
    if (v === undefined) delete next[key]
    else next[key] = v
    onChange({ ...cur, overrides: next })
  }
  // CLF settlement bank: the settlement channels (admin-editable master 'settlementChannels') then the bank names
  const channels = useMasterOptions('settlementChannels', { fallback: CLF_BANKS.slice(0, 3) }).options.map((o) => o.value)
  const clfBanks = [...channels, ...CLF_BANKS.slice(3).filter((b) => !channels.includes(b))]
  const optionsOf = (src?: OptionSource): readonly string[] =>
    src === 'banks'
      ? BANK_NAMES
      : src === 'states'
        ? STATES
        : src === 'clfBanks'
          ? clfBanks
          : src === 'hpy'
            ? hpyCodes
            : src === 'plans'
              ? plans.map((p) => p.name)
              : src === 'payeeCategories'
                ? payeeCategories
                : src === 'payeeAccounts'
                  ? payeeAccounts(value.data.payeeCategory)
                  : []

  const emit = (next: FormValue) => onChange(cfg.onChange ? { ...next, data: cfg.onChange(latest.current.data, next.data) } : next)
  const set = (f: FieldDef, v: unknown) => {
    const cur = latest.current
    if (f.key === '@atmId') emit({ ...cur, atmId: String(v ?? '') })
    else if (f.key === '@siteId') emit({ ...cur, siteId: String(v ?? '') })
    else if (f.source === 'plans') {
      // SD plan picked: its SD amount (Master Data › Plans) becomes the Required SD (UAT 07.12.2026 §2)
      const plan = plans.find((p) => p.name === v)
      let data = setPath(cur.data, f.key, v)
      if (plan?.amount) data = setPath(data, 'requiredSd', plan.amount)
      emit({ ...cur, data })
    } else if (f.source === 'payeeCategories') emit({ ...cur, data: { ...setPath(cur.data, f.key, v), hpyAccount: '' } })
    else emit({ ...cur, data: setPath(cur.data, f.key, v) })
  }
  const fieldOf = (key: string) => cfg.sections.flatMap((s) => s.fields).find((x) => x.key === key)
  /** Merge auto-fill values: empty fields only, except server-filled (computed) ones. */
  const applyPatch = (patch: Record<string, any>, extra: Partial<FormValue> = {}) => {
    const cur = latest.current
    let data = cur.data
    const filled: string[] = []
    for (const [k, v] of Object.entries(patch)) {
      if (v === undefined || v === null || v === '') continue
      const f = fieldOf(k)
      if (f?.computed || isEmpty(getPath(data, k))) {
        data = setPath(data, k, v)
        if (!f?.computed) filled.push(f?.label ?? k)
      }
    }
    emit({ ...cur, ...extra, data })
    return filled
  }

  const siteLookup = async (ref: string, by: 'atm' | 'site' = 'atm') => {
    const key = ref.trim().toUpperCase()
    if (!key || key === looked.current) return
    looked.current = key
    setLooking(true)
    try {
      const site = await findSite(ref, by)
      if (!site) {
        setNote({ tone: 'warn', text: `${by === 'atm' ? 'ATM ID' : 'Site ID'} ${ref.trim()} is not in the Site Master.` })
        return
      }
      const needsGst = cfg.key === 'gst-invoices' || cfg.key === 'tds-compliance'
      const needsLast = ['clf', 'settlement-mappings', 'security-deposits'].includes(cfg.key)
      const needsAcc = ['clf', 'security-deposits', 'settlement-mappings', 'ac-change-requests'].includes(cfg.key)
      const [fr, gst, last, accounts, planList] = await Promise.all([
        site.frId ? findFranchise(site.frId) : null,
        needsGst && site.frId ? approvedGstMapping(site.frId) : null,
        needsLast ? lastRecordFor(cfg.key, site.atmId) : null,
        needsAcc ? siteAccounts({ siteId: site.siteId }) : null,
        cfg.key === 'security-deposits' ? loadCategory('plans') : [],
      ])
      looked.current = (by === 'atm' ? site.atmId : site.siteId).toUpperCase()
      const filled = applyPatch(
        cfg.autofill?.({ site, frName: fr?.name, franchise: fr, gst, last, accounts, plans: planList }, latest.current.data) ?? {},
        { atmId: site.atmId ?? '', siteId: site.siteId },
      )
      // Only SD and CLF are blocked until the WLA + payout accounts are mapped (server: requireAccountMapping). On the
      // mapping forms themselves only the *other* account is mentioned, as information.
      const blocks = cfg.key === 'clf' || cfg.key === 'security-deposits'
      const own = cfg.key === 'settlement-mappings' ? 'WLA account' : ''
      const miss = (accounts?.missing ?? []).filter((m: string) => m !== own)
      const missing = !miss.length
        ? ''
        : blocks
          ? ` Account mapping missing: ${miss.join(', ')} — it cannot go to approval until mapped.`
          : ` Still to map for this site: ${miss.join(', ')}.`
      setNote({
        tone: missing && blocks ? 'warn' : 'ok',
        text: `Site Master: ATM ${site.atmId || 'not assigned yet'} · site ${site.siteId}${fr?.name ? ` · ${fr.name}` : site.frId ? ` · ${site.frId}` : ''}${filled.length ? `. Filled: ${filled.join(', ')}.` : '.'}${missing}`,
      })
    } catch (e) {
      looked.current = ''
      setNote({ tone: 'warn', text: `Could not read the Site Master: ${errText(e)}` })
    } finally {
      setLooking(false)
    }
  }
  const hpyLookup = async (code: string) => {
    if (!code.trim() || (latest.current.atmId ?? '').trim()) return
    const atm = await atmForHpy(code)
    if (atm) {
      emit({ ...latest.current, atmId: atm })
      await siteLookup(atm)
    } else setNote({ tone: 'warn', text: `HPY code ${code.trim()} is not on any earlier record; enter the ATM ID.` })
  }
  const franchiseLookup = async (frId: string) => {
    if (!frId.trim() || frId.trim().toUpperCase() === looked.current) return
    looked.current = frId.trim().toUpperCase()
    const fr = await findFranchise(frId)
    if (!fr) {
      setNote({ tone: 'warn', text: `Franchise ${frId.trim()} could not be read; the server checks it on save.` })
      return
    }
    const filled = applyPatch(cfg.autofill?.({ franchise: fr, frName: fr.name }, latest.current.data) ?? {})
    setNote({ tone: 'ok', text: `Franchise: ${fr.name ?? frId}${filled.length ? `. Filled: ${filled.join(', ')}.` : '.'}` })
  }
  /** IFSC entered: fetch the bank and branch (UAT 07.12.2026 §6); any valid IFSC is accepted even if not found. */
  const ifscLookup = async (f: FieldDef, code: string) => {
    if (!f.ifscFill || !code.trim()) return
    const info = await lookupIfsc(code)
    if (!info) return setNote({ tone: 'warn', text: `IFSC ${code.trim().toUpperCase()}: bank details not found; enter them by hand.` })
    const cur = latest.current
    let data = cur.data
    if (f.ifscFill.bank && info.bank) data = setPath(data, f.ifscFill.bank, info.bank)
    if (f.ifscFill.branch && info.branch) data = setPath(data, f.ifscFill.branch, info.branch)
    emit({ ...cur, data })
    setNote({
      tone: 'ok',
      text: `IFSC ${info.ifsc}: ${info.bank ?? ''}${info.branch ? `, ${info.branch}` : ''}${info.city ? ` (${info.city})` : ''}.`,
    })
  }
  const lookup = (f: FieldDef, v: string) => {
    if (f.lookup === 'site') void siteLookup(v, f.key === '@siteId' || f.key === 'siteId' ? 'site' : 'atm')
    else if (f.lookup === 'hpy') void hpyLookup(v)
    else if (f.lookup === 'franchise') void franchiseLookup(v)
  }
  // edit form: remember what is already looked up so opening a record does not refill it
  useEffect(() => {
    looked.current = (latest.current.atmId || latest.current.data.franchiseId || '').toUpperCase()
  }, [])

  const busyChange = (b: boolean) => {
    uploads.current += b ? 1 : -1
    onUploading?.(uploads.current > 0)
  }

  const control = (f: FieldDef) => {
    const id = fieldId(f.key)
    const v = readField(value, f)
    const invalid = !!errors[f.key]
    if (f.computed) {
      if (overrides[f.key] !== undefined && canOverride(f))
        return <MoneyInput id={id} invalid={invalid} value={overrides[f.key]} onChange={(p: number | null) => setOverride(f.key, p ?? 0)} />
      const live = calc && f.key in calc ? calc[f.key] : undefined
      if (f.type === 'money')
        return (
          <Input
            id={id}
            disabled
            className="tabular-nums"
            value={live !== undefined ? inr(live) : v == null ? 'Calculated on save' : inr(v)}
          />
        )
      return <Input id={id} disabled value={v ?? 'Filled on save'} />
    }
    if (cfg.key === 'gst-invoices' && f.key === 'invoiceNumber')
      return <InvoiceNumberBuilder value={v ?? ''} fYear={value.data.fYear} invalid={invalid} onChange={(x) => set(f, x)} />
    if (cfg.key === 'settlement-mappings' && f.key === 'mappingType')
      return (
        <Tabs
          inline
          value={v || 'WLA'}
          onChange={(t: string) => {
            const cur = latest.current.data
            // Axis Indent / ICICI accounts are with that bank (as in the current app); a typed bank is kept
            const keep = cur.bankName && !Object.values(PRESET_BANK).includes(cur.bankName)
            const bank = keep ? cur.bankName : (PRESET_BANK[t] ?? '')
            emit({ ...latest.current, data: { ...cur, mappingType: t, bankName: bank } })
          }}
          tabs={f.options!.map((o) => ({ value: String(o), label: String(o) }))}
        />
      )
    switch (f.type) {
      case 'textarea':
        return (
          <Textarea
            id={id}
            rows={2}
            invalid={invalid}
            value={v ?? ''}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set(f, e.target.value)}
          />
        )
      case 'money':
        return <MoneyInput id={id} invalid={invalid} value={v ?? null} onChange={(p: number | null) => set(f, p ?? undefined)} />
      case 'signedMoney':
        return <SignedMoneyInput id={id} invalid={invalid} value={v ?? null} onChange={(p) => set(f, p ?? undefined)} />
      case 'number':
        return (
          <Input
            id={id}
            type="number"
            inputMode="decimal"
            invalid={invalid}
            value={v ?? ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(f, e.target.value === '' ? undefined : Number(e.target.value))}
          />
        )
      case 'date':
      case 'time':
      case 'month':
        return (
          <Input
            id={id}
            type={f.type}
            invalid={invalid}
            value={v ?? ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(f, e.target.value || undefined)}
          />
        )
      case 'combo':
        if (f.master)
          return (
            <MasterCombo
              id={id}
              invalid={invalid}
              master={f.master}
              fallback={f.options ?? []}
              value={v ?? ''}
              onChange={(x) => set(f, x)}
              onCommit={f.lookup ? (x) => lookup(f, x) : undefined}
            />
          )
        return (
          <ComboSelect
            id={id}
            invalid={invalid}
            value={v ?? ''}
            options={f.source ? optionsOf(f.source) : (f.options ?? []).map(String)}
            onChange={(x) => set(f, x)}
            onCommit={f.lookup ? (x) => lookup(f, x) : undefined}
          />
        )
      case 'select': {
        if (f.tabs)
          return (
            <div
              role="tablist"
              aria-label={f.label}
              className="grid gap-2"
              style={{ gridTemplateColumns: `repeat(${f.options!.length}, minmax(0, 1fr))` }}
            >
              {f.options!.map((o) => (
                <button
                  key={o}
                  type="button"
                  role="tab"
                  aria-selected={String(v) === String(o)}
                  onClick={() => set(f, o)}
                  className={`rounded-lg px-4 py-2 text-xs font-bold transition ${String(v) === String(o) ? 'bg-brand-600 text-white shadow-sm' : 'bg-brand-50 text-ink-soft hover:bg-brand-100'}`}
                >
                  {f.optionLabel ? f.optionLabel(o) : o}
                </button>
              ))}
            </div>
          )
        if (f.master)
          return (
            <MasterFieldSelect
              id={id}
              invalid={invalid}
              master={f.master}
              fallback={f.options ?? []}
              value={v ?? ''}
              onChange={(x) => set(f, x)}
            />
          )
        const numeric = typeof f.options![0] === 'number'
        const has = f.options!.some((o) => String(o) === String(v ?? ''))
        return (
          <Select
            id={id}
            invalid={invalid}
            value={v ?? ''}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              const raw = e.target.value
              set(f, raw === '' ? undefined : numeric ? Number(raw) : raw)
            }}
          >
            <option value="">Select</option>
            {/* a saved value outside today's list (e.g. a legacy "26-27" financial year) stays selectable */}
            {v !== undefined && v !== null && v !== '' && !has ? (
              <option value={v}>{f.optionLabel ? f.optionLabel(v) : String(v)}</option>
            ) : null}
            {f.options!.map((o) => (
              <option key={o} value={o}>
                {f.optionLabel ? f.optionLabel(o) : o}
              </option>
            ))}
          </Select>
        )
      }
      case 'bool':
        return (
          <span className="flex h-8 items-center gap-2 text-body">
            <Switch id={id} checked={!!v} onChange={(c: boolean) => set(f, c)} label={f.label} />
            {v ? 'Yes' : 'No'}
          </span>
        )
      case 'employee':
        return (
          <EmployeeSelect
            id={id}
            invalid={invalid}
            value={v ?? ''}
            onPick={(e) => {
              const cur = latest.current
              // name / designation / department are server-filled: shown here, never sent
              emit({
                ...cur,
                data: {
                  ...cur.data,
                  empId: e?.employeeId || undefined,
                  empName: e?.name,
                  designation: e?.designation,
                  department: e?.department,
                },
              })
            }}
          />
        )
      case 'file':
        return <Upload value={v} multiple={false} refId={refId} onBusy={busyChange} onChange={(x) => set(f, x)} />
      case 'files':
        return (
          <Upload
            value={v}
            multiple
            refId={refId}
            docTypes={f.docTypes}
            docList={f.docList}
            onBusy={busyChange}
            onChange={(x) => set(f, x)}
          />
        )
      case 'kyc':
        return <KycRows value={v} fixed={f.fixedRows} onChange={(x) => set(f, x)} />
      default:
        return (
          <Input
            id={id}
            invalid={invalid}
            placeholder={f.placeholder}
            value={v ?? ''}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              set(f, f.type === 'upper' ? e.target.value.toUpperCase() : e.target.value)
            }
            maxLength={f.maxLength}
            inputMode={f.numeric ? 'numeric' : undefined}
            onBlur={
              f.lookup || f.ifscFill
                ? (e: React.FocusEvent<HTMLInputElement>) => (f.ifscFill ? void ifscLookup(f, e.target.value) : lookup(f, e.target.value))
                : undefined
            }
            onKeyDown={
              f.lookup
                ? (e: React.KeyboardEvent<HTMLInputElement>) => e.key === 'Enter' && lookup(f, (e.target as HTMLInputElement).value)
                : undefined
            }
          />
        )
    }
  }

  /** Sumit's A/C change request table: Particulars | Existing | New, reason across both columns, optional header checkbox. */
  // a plain function (not a component) so the inputs keep focus while typing
  const compareCard = (s: Section, n: number) => {
    const c = s.compare!
    const on = !c.toggle || !!getPath(value.data, c.toggle.key)
    const byKey = new Map(s.fields.map((f) => [f.key, f]))
    const rows = s.fields.filter((f) => f.key.startsWith(`${c.next}.`) && !f.key.endsWith('.reasonForChange'))
    const reason = byKey.get(`${c.next}.reasonForChange`)
    const cell = (f: FieldDef | undefined, live: boolean) =>
      !f ? null : live ? (
        <>
          {control(f)}
          {errors[f.key] ? <span className="mt-0.5 block text-caption text-danger-700">{errors[f.key]}</span> : null}
        </>
      ) : (
        <Input disabled value="NA" aria-label={f.label} />
      )
    return (
      <Card key={s.title}>
        <CardHeader
          title={`${n}. ${s.title}`}
          description={s.description}
          action={
            c.toggle ? (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={(e) => set({ key: c.toggle!.key, label: c.toggle!.label, type: 'bool' }, e.target.checked)}
                />
                {c.toggle.label}
                {errors[c.toggle.key] ? <span className="font-normal text-danger-700">· {errors[c.toggle.key]}</span> : null}
              </label>
            ) : undefined
          }
        />
        <div className="overflow-x-auto">
          <Table dense minWidth={640}>
            <thead>
              <tr>
                <th className="w-1/4">Particulars</th>
                <th className="w-[37.5%]">Existing</th>
                <th className="w-[37.5%]">
                  {c.nextHeader(value.data)}
                  {on ? <span className="text-danger-600"> *</span> : null}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => {
                const name = f.key.slice(c.next.length + 1)
                return (
                  <tr key={f.key}>
                    <td className="font-medium text-ink">
                      <label htmlFor={on ? fieldId(f.key) : undefined}>{f.label}</label>
                    </td>
                    <td>{cell(byKey.get(`${c.existing}.${name}`), true)}</td>
                    <td>{cell(f, on)}</td>
                  </tr>
                )
              })}
              {reason ? (
                <tr>
                  <td className="font-medium text-ink">{reason.label}</td>
                  <td className="border-l border-line px-4 py-2" colSpan={2}>
                    {cell(reason, on)}
                  </td>
                </tr>
              ) : null}
            </tbody>
          </Table>
        </div>
      </Card>
    )
  }

  let shown = 0 // sections are numbered in the order they show
  return (
    <div className="flex flex-col gap-4">
      {cfg.sections.map((s, i) => {
        if (s.compare) return compareCard(s, ++shown)
        const fields = s.fields.filter((f) => visible(f, value.data) && !f.hideInput?.(value.data))
        if (!fields.length) return null
        return (
          <Card key={s.title}>
            <CardHeader title={`${++shown}. ${s.titleFor?.(value.data) ?? s.title}`} description={s.description} />
            {i === 0 && (note || looking) ? (
              <p className={`border-b border-line px-4 py-2 text-xs ${note?.tone === 'warn' ? 'text-warning-700' : 'text-muted'}`}>
                {looking ? 'Looking up the Site Master…' : note?.text}
              </p>
            ) : null}
            <div className="grid grid-cols-1 gap-x-3 gap-y-2.5 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <Field
                  key={f.key}
                  className={f.half ? '' : 'sm:col-span-2 lg:col-span-3'}
                  label={labelOf(f, value.data)}
                  required={required(f, value.data) && !f.computed}
                  hint={
                    f.computed
                      ? overrides[f.key] !== undefined
                        ? `Overridden; calculated ${calc && f.key in calc ? inr(calc[f.key]) : 'on save'}`
                        : calc && f.key in calc
                          ? 'Calculated live; the server calculates it again on save'
                          : 'Filled by the server'
                      : f.hint
                  }
                  error={errors[f.key]}
                  htmlFor={fieldId(f.key)}
                >
                  {control(f)}
                  {canOverride(f) ? (
                    <span className="mt-1 flex items-center gap-2 text-xs text-muted">
                      <Switch
                        id={`${fieldId(f.key)}-ov`}
                        checked={overrides[f.key] !== undefined}
                        label={`Override ${f.label.toLowerCase()}`}
                        onChange={(c: boolean) =>
                          setOverride(f.key, c ? Number(calc?.[f.key] ?? getPath(value.data, f.key) ?? 0) : undefined)
                        }
                      />
                      Override
                    </span>
                  ) : overrides[f.key] !== undefined ? (
                    <span className="mt-1 block text-xs text-warning-700">Overridden to {inr(overrides[f.key])}</span>
                  ) : null}
                </Field>
              ))}
            </div>
          </Card>
        )
      })}
      {Object.keys(overrides).length ? (
        <Card>
          <CardHeader
            title="Overridden values"
            description="The calculated amount is replaced only for these fields. The reason is kept with the record and audited."
            tone="neutral"
          />
          <div className="p-4">
            <p className="mb-2 text-xs text-muted">
              {Object.entries(overrides)
                .map(([k, v]) => `${fieldOf(k)?.label ?? k}: ${inr(v)} (calculated ${calc && k in calc ? inr(calc[k]) : '—'})`)
                .join(' · ')}
            </p>
            <Field
              label="Reason for overriding"
              required
              hint="Needed when an overridden amount is new or changed"
              error={errors.overrideReason}
              htmlFor="f-overrideReason"
            >
              <Textarea
                id="f-overrideReason"
                rows={2}
                maxLength={500}
                invalid={!!errors.overrideReason}
                value={value.overrideReason ?? ''}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange({ ...latest.current, overrideReason: e.target.value })}
              />
            </Field>
          </div>
        </Card>
      ) : null}
    </div>
  )
}
