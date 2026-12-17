// Form pieces for the v2 franchise application wizard (DS controls). The form shape, option lists and validation are
// the current app's (`@/data/applications`, `@/pages/onboarding/wizard/validate`); only the controls are new.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { apiEnabled, uploadFile } from '@/lib/api'
import type { ApplicationForm } from '@/data/applications'
import type { Errors } from '@/pages/onboarding/wizard/validate'
import { Alert, Badge, Button, Field, Input, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useMasterOptions, type MasterFilter } from '~/lib/masters'
import { Pills } from '../portability'
import { message, openFile } from '../shared'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export type Patch = Partial<ApplicationForm>
/** A form file: name + size (as the current app keeps it) and, once stored on the server, its `fileId`. */
export type WizFile = { name: string; size: number; fileId?: string } | null
export type Ctx = {
  form: ApplicationForm
  /** A patch, or a function of the latest form (use it when the patch is built from current values, e.g. async uploads). */
  set: (patch: Patch | ((f: ApplicationForm) => Patch)) => void
  errors: Errors
  readOnly: boolean
  /** Server application id once saved (tags uploaded files). */
  appRef?: string
}
export type Key = keyof ApplicationForm

/**
 * UAT 06.12 §5 — first letter of every word capitalised as the user types ("rajesh kumar" → "Rajesh Kumar",
 * "bareilly road" → "Bareilly Road"). Never lower-cases anything, so "HDFC" / "SBI" stay as typed.
 */
export const capWords = (v: string) => v.replace(/(^|[\s(/.,-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase())
/** Name / address-like keys get auto capitalisation; ids, numbers, emails, codes and free remarks do not. */
const CAP_KEY = /(name|address|landmark|locality|area|colony|city|village|tehsil|owner|manager|contactPerson|designation|occupation|place|beneficiary|signatory|territory|referredBy|sourcedBy)$/i
const NO_CAP_KEY = /(email|mail|ifsc|pan|gstin|code|number|mobile|phone|pin|url|id|remarks?|note|description)$/i
export const autoCap = (k: string) => CAP_KEY.test(k) && !NO_CAP_KEY.test(k)

export const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)

/** Label with the paper form's serial number ("S. No.") in front, as the current form shows it. */
export function lbl(num: number | string | undefined, label: ReactNode) {
  return (
    <>
      {num != null ? <span className="mr-1 text-subtle tabular-nums">{num}.</span> : null}
      {label}
    </>
  )
}

type Common = {
  c: Ctx
  k: Key
  label: ReactNode
  num?: number | string
  req?: boolean
  hint?: string
  className?: string
  disabled?: boolean
  /** Replaces the default `set({ [k]: value })`. */
  onValue?: (v: string) => void
}

export function TextF({
  c,
  k,
  label,
  num,
  req,
  hint,
  className,
  disabled,
  onValue,
  ph,
  type = 'text',
  inputMode,
  maxLength,
  upper,
  cap,
}: Common & { ph?: string; type?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; maxLength?: number; upper?: boolean; cap?: boolean }) {
  const id = `wz-${String(k)}`
  const err = c.errors[k as string]
  const capitalise = cap ?? (type === 'text' && autoCap(String(k)))
  return (
    <Field label={lbl(num, label)} required={req} hint={hint} error={err} htmlFor={id} className={className}>
      <Input
        id={id}
        type={type}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={c.readOnly ? undefined : ph}
        value={(c.form[k] as string) ?? ''}
        invalid={!!err}
        disabled={c.readOnly || disabled}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const v = upper ? e.target.value.toUpperCase() : capitalise ? capWords(e.target.value) : e.target.value
          if (onValue) onValue(v)
          else c.set({ [k]: v } as Patch)
        }}
      />
    </Field>
  )
}

/**
 * Dropdown. With `master`, the options are that admin-editable master (System Configuration › Masters); `options` is
 * then only the offline fallback, and the form's stored value stays selectable when it was deactivated.
 */
export function SelectF(props: Common & { options: readonly ComboOpt[]; ph?: string; master?: string; masterParent?: string; masterFilter?: MasterFilter }) {
  return props.master ? <MasterSelectF {...props} master={props.master} /> : <PlainSelectF {...props} />
}
function MasterSelectF(props: Common & { options: readonly ComboOpt[]; ph?: string; master: string; masterParent?: string; masterFilter?: MasterFilter }) {
  const options = useMasterField(props.c, props.k, props.master, props.options, props.masterParent, props.masterFilter)
  return <PlainSelectF {...props} options={options} />
}
/** Options of a master for a wizard field (current form value kept, marked inactive when deactivated). `filter` = one list of a shared master (meta tag). */
export function useMasterField(c: Ctx, k: Key, master: string, fallback: readonly ComboOpt[], parent?: string, filter?: MasterFilter): ComboOpt[] {
  const current = (c.form[k] as string) || undefined
  const fb = fallback.map((o) => ({ value: optValue(o), label: optLabel(o) }))
  const options = useMasterOptions(master, { current, parent, fallback: fb, filter }).options
  // a master with no active value yet (e.g. a location list never uploaded) keeps the built-in list
  return options.some((o) => !o.inactive) || parent !== undefined ? options : [...fb, ...options]
}
function PlainSelectF({ c, k, label, num, req, hint, className, disabled, onValue, options, ph = 'Select' }: Common & { options: readonly ComboOpt[]; ph?: string }) {
  const id = `wz-${String(k)}`
  const err = c.errors[k as string]
  const value = (c.form[k] as string) ?? ''
  const values = options.map(optValue)
  return (
    <Field label={lbl(num, label)} required={req} hint={hint} error={err} htmlFor={id} className={className}>
      <Select
        id={id}
        value={value}
        invalid={!!err}
        disabled={c.readOnly || disabled}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (onValue ? onValue(e.target.value) : c.set({ [k]: e.target.value } as Patch))}
      >
        <option value="">{ph}</option>
        {/* Keep a stored value that is no longer in the list visible. */}
        {value && !values.includes(value) ? <option value={value}>{value}</option> : null}
        {options.map((o) => (
          <option key={optValue(o)} value={optValue(o)}>
            {optLabel(o)}
          </option>
        ))}
      </Select>
    </Field>
  )
}

export type ComboOpt = string | { value: string; label?: string; sub?: string }
const optValue = (o: ComboOpt) => (typeof o === 'string' ? o : o.value)
const optLabel = (o: ComboOpt) => (typeof o === 'string' ? o : o.label ?? o.value)

/**
 * Searchable dropdown (UAT 06.12: state / district / city, plan, bank / branch, CRA agency, employee / vendor).
 * Type to filter, pick with the mouse or ↑ ↓ Enter. `allowCustom` keeps a typed value that is not in the list
 * (e.g. a branch not yet in the master); otherwise only listed values can be chosen.
 */
export function ComboBox({
  id,
  value,
  options,
  onChange,
  ph = 'Search or select',
  disabled,
  invalid,
  allowCustom,
  emptyText = 'No match',
  footer,
}: {
  id?: string
  value: string
  options: readonly ComboOpt[]
  onChange: (v: string, opt?: ComboOpt) => void
  ph?: string
  disabled?: boolean
  invalid?: boolean
  allowCustom?: boolean
  emptyText?: string
  /** Extra action under the list (e.g. "Register a vendor"). */
  footer?: (close: () => void, query: string) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase()
    const list = s ? options.filter((o) => `${optLabel(o)} ${typeof o === 'string' ? '' : o.sub ?? ''}`.toLowerCase().includes(s)) : options
    return list.slice(0, 200)
  }, [options, q])
  const current = options.find((o) => optValue(o) === value)
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', off)
    return () => document.removeEventListener('mousedown', off)
  })
  const close = () => {
    if (allowCustom && q.trim() && q.trim() !== value && !shown.some((o) => optLabel(o).toLowerCase() === q.trim().toLowerCase())) onChange(capWords(q.trim()))
    setOpen(false)
    setQ('')
  }
  const pick = (o: ComboOpt) => {
    onChange(optValue(o), o)
    setOpen(false)
    setQ('')
  }
  return (
    <div ref={box} className="relative">
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        autoComplete="off"
        disabled={disabled}
        invalid={invalid}
        placeholder={disabled ? undefined : ph}
        value={open ? q : current ? optLabel(current) : value}
        onFocus={() => {
          setOpen(true)
          setQ('')
          setHi(0)
        }}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setQ(e.target.value)
          setOpen(true)
          setHi(0)
        }}
        onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setHi((h) => Math.min(h + 1, shown.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setHi((h) => Math.max(h - 1, 0))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (shown[hi]) pick(shown[hi]!)
            else close()
          } else if (e.key === 'Escape') {
            // Close only the list, not the dialog the field sits in.
            if (open) {
              e.stopPropagation()
              e.nativeEvent.stopImmediatePropagation()
            }
            close()
          } else if (e.key === 'Tab') close()
        }}
      />
      <Icon name="chevronDown" size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-subtle" />
      {open && !disabled ? (
        <div className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-line bg-white py-1 text-[13px] shadow-lg" role="listbox">
          {shown.length ? (
            shown.map((o, i) => (
              <button
                key={optValue(o)}
                type="button"
                role="option"
                aria-selected={optValue(o) === value}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o)}
                className={cx('flex w-full items-baseline justify-between gap-3 px-3 py-1.5 text-left', i === hi ? 'bg-brand-50 text-brand-700' : 'text-ink', optValue(o) === value && 'font-medium')}
              >
                <span className="truncate">{optLabel(o)}</span>
                {typeof o !== 'string' && o.sub ? <span className="shrink-0 text-[11px] text-muted">{o.sub}</span> : null}
              </button>
            ))
          ) : (
            <p className="px-3 py-2 text-muted">{allowCustom && q.trim() ? `Press Enter to use "${capWords(q.trim())}"` : emptyText}</p>
          )}
          {footer ? <div className="border-t border-line px-2 pt-1">{footer(() => { setOpen(false); setQ('') }, q)}</div> : null}
        </div>
      ) : null}
    </div>
  )
}

/** Form field wrapper around ComboBox. */
/** Searchable dropdown; `master` = read the options from that admin-editable master (`options` = offline fallback). */
export function ComboF(props: Common & { options: readonly ComboOpt[]; ph?: string; allowCustom?: boolean; emptyText?: string; footer?: (close: () => void, query: string) => ReactNode; master?: string; masterParent?: string }) {
  return props.master ? <MasterComboF {...props} master={props.master} /> : <PlainComboF {...props} />
}
function MasterComboF(props: Common & { options: readonly ComboOpt[]; ph?: string; allowCustom?: boolean; emptyText?: string; footer?: (close: () => void, query: string) => ReactNode; master: string; masterParent?: string }) {
  const options = useMasterField(props.c, props.k, props.master, props.options, props.masterParent)
  return <PlainComboF {...props} options={options} />
}
function PlainComboF({
  c,
  k,
  label,
  num,
  req,
  hint,
  className,
  disabled,
  onValue,
  options,
  ph,
  allowCustom,
  emptyText,
  footer,
}: Common & { options: readonly ComboOpt[]; ph?: string; allowCustom?: boolean; emptyText?: string; footer?: (close: () => void, query: string) => ReactNode }) {
  const id = `wz-${String(k)}`
  const err = c.errors[k as string]
  return (
    <Field label={lbl(num, label)} required={req} hint={hint} error={err} htmlFor={id} className={className}>
      <ComboBox
        id={id}
        value={(c.form[k] as string) ?? ''}
        options={options}
        ph={ph}
        disabled={c.readOnly || disabled}
        invalid={!!err}
        allowCustom={allowCustom}
        emptyText={emptyText}
        footer={footer}
        onChange={(v) => (onValue ? onValue(v) : c.set({ [k]: v } as Patch))}
      />
    </Field>
  )
}

/** Yes / No (or other short choices) as pills. */
export function ChoiceF(props: { c: Ctx; k: Key; label: string; num?: number | string; options?: readonly string[]; onValue?: (v: string) => void; className?: string; master?: string }) {
  return props.master ? <MasterChoiceF {...props} master={props.master} /> : <PlainChoiceF {...props} />
}
function MasterChoiceF(props: { c: Ctx; k: Key; label: string; num?: number | string; options?: readonly string[]; onValue?: (v: string) => void; className?: string; master: string }) {
  const options = useMasterField(props.c, props.k, props.master, props.options ?? []).map(optValue)
  return <PlainChoiceF {...props} options={options} />
}
function PlainChoiceF({ c, k, label, num, options = ['Yes', 'No'], onValue, className }: { c: Ctx; k: Key; label: string; num?: number | string; options?: readonly string[]; onValue?: (v: string) => void; className?: string }) {
  return (
    <div className={className}>
      <Pills
        label={num != null ? `${num}. ${label}` : label}
        options={options}
        value={((c.form[k] as string) ?? '') as string}
        disabled={c.readOnly}
        error={c.errors[k as string]}
        onChange={(v) => (onValue ? onValue(v) : c.set({ [k]: v } as Patch))}
      />
    </div>
  )
}

/** A file slot. Server mode: the file is stored (POST /files) and its id kept; without a server only name + size. */
export function FileBox({
  value,
  onChange,
  accept = '.pdf,.jpg,.jpeg,.png',
  maxMb = 5,
  disabled,
  hint,
  appRef,
  invalid,
  large,
  id,
  entity = 'OnboardingApplication',
}: {
  value: WizFile
  onChange: (f: WizFile) => void
  accept?: string
  maxMb?: number
  disabled?: boolean
  hint?: string
  appRef?: string
  invalid?: boolean
  large?: boolean
  id?: string
  /** Owning record type the stored file is tagged with (`appRef` is its id): the application, or 'Franchise' on the dossier. */
  entity?: string
}) {
  const toast = useToast()
  const ref = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const take = async (file?: File) => {
    if (!file) return
    if (file.size > maxMb * 1024 * 1024) return void toast.error('File too large', `The file is over the ${maxMb} MB limit.`)
    if (!apiEnabled) return onChange({ name: file.name, size: file.size })
    setBusy(true)
    try {
      const r = await uploadFile(file, { entity, purpose: 'application', ref: appRef })
      onChange({ name: file.name, size: file.size, fileId: r.fileId })
    } catch (e) {
      // The current form only ever kept the name and size; keep that much and say the file itself was not stored.
      toast.error('The file could not be stored', `${message(e)} Only the file name is recorded.`)
      onChange({ name: file.name, size: file.size })
    } finally {
      setBusy(false)
      if (ref.current) ref.current.value = ''
    }
  }

  if (value)
    return (
      <div className={cx('flex min-h-8 items-center gap-2 rounded-lg border bg-success-50/40 px-2.5 py-1 text-[13px]', invalid ? 'border-danger-600/60' : 'border-success-600/25')}>
        <Icon name="fileText" size={15} className="shrink-0 text-success-700" />
        <span className="min-w-0 flex-1 truncate text-ink" title={value.name}>
          {value.name}
          <span className="ml-1.5 text-[11px] text-muted">{fmtSize(value.size)}</span>
        </span>
        {apiEnabled ? (
          value.fileId ? (
            <Badge tone="success">Stored</Badge>
          ) : (
            <Badge tone="warning">Name only</Badge>
          )
        ) : null}
        {value.fileId ? (
          <Button size="sm" variant="ghost" icon="eye" onClick={() => openFile(value.fileId!).catch((e) => toast.error('Could not open the file', message(e)))}>
            Open
          </Button>
        ) : null}
        {!disabled ? <Button size="icon-sm" variant="ghost" icon="x" aria-label="Remove file" onClick={() => onChange(null)} /> : null}
      </div>
    )
  if (disabled) return <p className="flex min-h-8 items-center text-[13px] text-subtle">Not uploaded</p>
  return (
    <button
      id={id}
      type="button"
      disabled={busy}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void take(e.dataTransfer.files[0])
      }}
      className={cx(
        'flex w-full items-center gap-2 rounded-lg border border-dashed bg-sunken/40 text-left text-[13px] text-ink-soft transition hover:border-brand-500 hover:bg-brand-50/60 hover:text-brand-700',
        large ? 'flex-col justify-center px-4 py-6 text-center' : 'min-h-8 justify-between px-2.5 py-1',
        invalid ? 'border-danger-600/60' : 'border-line-strong',
      )}
    >
      <span className={cx('flex items-center gap-2', large && 'flex-col')}>
        <Icon name={busy ? 'refresh' : large ? 'image' : 'file'} size={large ? 22 : 15} className={cx('text-brand-600', busy && 'animate-spin')} />
        <span className="font-medium">{busy ? 'Uploading…' : large ? 'Click to upload or drag & drop' : 'Upload file'}</span>
      </span>
      <span className="text-[11px] text-subtle">{hint ?? `Max ${maxMb} MB`}</span>
      <input ref={ref} type="file" accept={accept} className="hidden" onChange={(e) => void take(e.target.files?.[0])} />
    </button>
  )
}

/** A form file field (label + slot + error). */
export function FileF({ c, k, label, num, req, hint, accept, maxMb, large, className }: { c: Ctx; k: Key; label: ReactNode; num?: number | string; req?: boolean; hint?: string; accept?: string; maxMb?: number; large?: boolean; className?: string }) {
  const err = c.errors[k as string]
  const id = `wz-${String(k)}`
  return (
    <Field label={lbl(num, label)} required={req} error={err} htmlFor={id} className={className}>
      <FileBox
        id={id}
        value={c.form[k] as WizFile}
        onChange={(f) => c.set({ [k]: f } as Patch)}
        accept={accept}
        maxMb={maxMb}
        hint={hint}
        disabled={c.readOnly}
        appRef={c.appRef}
        invalid={!!err}
        large={large}
      />
    </Field>
  )
}

/** Step heading: number, title, short description and the guidance note the current form shows beside it. */
export function StepIntro({ num, title, sub, info }: { num: string; title: string; sub: string; info?: string }) {
  return (
    <div className="mb-5 space-y-3">
      <div className="flex items-start gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-[13px] font-semibold text-white tabular-nums">{num}</span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          <p className="text-[13px] text-muted">{sub}</p>
        </div>
      </div>
      {info ? <Alert tone="info">{info}</Alert> : null}
    </div>
  )
}

/** A titled group of fields inside a step. */
export function Group({ title, aside, children, className }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx('border-t border-line pt-4 first:border-t-0 first:pt-0', className)}>
      {title ? (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-ink">{title}</h3>
          {aside ? <span className="text-xs text-muted">{aside}</span> : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export const grid2 = 'grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-2'
export const grid3 = 'grid grid-cols-1 gap-x-5 gap-y-3.5 sm:grid-cols-3'
