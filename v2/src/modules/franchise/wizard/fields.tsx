// Form pieces for the v2 franchise application wizard (DS controls). The form shape, option lists and validation are
// the current app's (`@/data/applications`, `@/pages/onboarding/wizard/validate`); only the controls are new.
import { useRef, useState, type ReactNode } from 'react'
import { apiEnabled, uploadFile } from '@/lib/api'
import type { ApplicationForm } from '@/data/applications'
import type { Errors } from '@/pages/onboarding/wizard/validate'
import { Alert, Badge, Button, Field, Input, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { Pills } from '../portability'
import { message, openFile } from '../shared'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

export type Patch = Partial<ApplicationForm>
/** A form file: name + size (as the current app keeps it) and, once stored on the server, its `fileId`. */
export type WizFile = { name: string; size: number; fileId?: string } | null
export type Ctx = {
  form: ApplicationForm
  set: (patch: Patch) => void
  errors: Errors
  readOnly: boolean
  /** Server application id once saved (tags uploaded files). */
  appRef?: string
}
export type Key = keyof ApplicationForm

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
}: Common & { ph?: string; type?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']; maxLength?: number; upper?: boolean }) {
  const id = `wz-${String(k)}`
  const err = c.errors[k as string]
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
          const v = upper ? e.target.value.toUpperCase() : e.target.value
          if (onValue) onValue(v)
          else c.set({ [k]: v } as Patch)
        }}
      />
    </Field>
  )
}

export function SelectF({ c, k, label, num, req, hint, className, disabled, onValue, options, ph = 'Select' }: Common & { options: readonly string[]; ph?: string }) {
  const id = `wz-${String(k)}`
  const err = c.errors[k as string]
  const value = (c.form[k] as string) ?? ''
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
        {value && !options.includes(value) ? <option value={value}>{value}</option> : null}
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    </Field>
  )
}

/** Yes / No (or other short choices) as pills. */
export function ChoiceF({ c, k, label, num, options = ['Yes', 'No'], onValue, className }: { c: Ctx; k: Key; label: string; num?: number | string; options?: readonly string[]; onValue?: (v: string) => void; className?: string }) {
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
