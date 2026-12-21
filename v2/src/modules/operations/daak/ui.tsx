// Small DS pieces for the Postal & courier (daak) screens: tones, signed-in line, file pick / chip, info grid,
// audit panel, tag picker. Plain logic (rights, search, store) stays in the current app's data layer.
import { useId, useRef, useState, type ReactNode } from 'react'
import { apiEnabled } from '@/data/opsApi'
import type { AuditTrail } from '@/data/workflow'
import type { DeliveryStatus, InwardStatus } from '@/data/daakData'
import { DAK_TAGS } from '@/data/daakData'
import { PERSONAS, actAs, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import type { PickedFile } from '@/pages/operations/recon2/util'
import { Button, Field, Input, Select } from '~/ds/ui'
import { useMasterOptions } from '~/lib/masters'
import { Icon } from '~/ds/icons'
import { MiniTable, when } from '../shared'

export const BASE = '/operations/postal-courier'
export const rupees = (n: number | string) => `₹${Number(n || 0).toLocaleString('en-IN')}`
export const fmtDt = (iso?: string) => (iso ? when(iso) : '—')

export const inwardTone = (s: InwardStatus) => (s === 'Received' ? 'warning' : s === 'Inwarded' ? 'info' : s === 'Assigned' ? 'violet' : s === 'Stored' ? 'success' : 'neutral')
export const deliveryTone = (s: DeliveryStatus) => (s === 'Delivered' ? 'success' : s === 'In Transit' ? 'info' : s === 'Returned' ? 'danger' : 'warning')
export const expenseTone = (s: string) => (s === 'Reimbursed' || s === 'Approved' ? 'success' : s === 'Rejected' ? 'danger' : 'warning')

/** "Signed in as" line (v1 ActingAs). Mock mode keeps the persona picker so one browser can play executive and approver. */
export function SignedInAs({ hint }: { hint?: string }) {
  const u = useOpsUser()
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      <Icon name="user" size={14} className="text-brand-600" />
      {apiEnabled ? (
        <>
          <span>
            Signed in as <b className="font-medium text-ink">{u.name}</b> · Role {u.role}
            {u.designation && u.designation !== u.role ? ` · ${u.designation}` : ''}
          </span>
          {hint ? <span className="text-subtle sm:ml-auto">Maker-checker is enforced by the server</span> : null}
        </>
      ) : (
        <>
          <span>Acting as</span>
          <Select
            className="w-64!"
            value={PERSONAS.some((p) => p.name === u.name) ? u.name : ''}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
              const p = PERSONAS.find((x) => x.name === e.target.value)
              if (p) actAs(p)
            }}
            aria-label="Acting as"
          >
            {!PERSONAS.some((p) => p.name === u.name) ? <option value="">{u.name}</option> : null}
            {PERSONAS.map((p) => (
              <option key={p.empId} value={p.name}>
                {p.name} — {p.designation}
              </option>
            ))}
          </Select>
          <span>
            Role <b className="font-medium text-ink">{u.role}</b>
            {u.designation ? ` · ${u.designation}` : ''}
          </span>
          {hint ? <span className="text-subtle sm:ml-auto">{hint}</span> : null}
        </>
      )}
    </div>
  )
}

/** "Choose file" button; keeps name / size and the File for upload (v1 FilePick). */
export function FilePick({ label, onPick, accept, disabled, multiple }: { label: string; onPick: (f: PickedFile[]) => void; accept?: string; disabled?: boolean; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button size="sm" variant="secondary" icon="file" disabled={disabled} onClick={() => ref.current?.click()}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, file: f }))
          e.target.value = ''
          if (files.length) onPick(files)
        }}
      />
    </>
  )
}

export function FileChip({ name, sub }: { name: string; sub?: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-sunken px-2 py-1 text-label">
      <Icon name="fileText" size={13} className="shrink-0 text-brand-600" />
      <span className="truncate">{name}</span>
      {sub ? <span className="shrink-0 text-muted">· {sub}</span> : null}
    </span>
  )
}

export function Info({ k, children, className = '' }: { k: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="text-caption text-muted">{k}</div>
      <div className="mt-0.5 text-body break-words text-ink">{children || '—'}</div>
    </div>
  )
}

/** Common audit fields + modifications + document history (v1 AuditPanel). */
export function AuditPanel({ trail }: { trail: AuditTrail }) {
  const row = (k: string, v?: string, at?: string) => (
    <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5 text-body last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right text-ink">{v ? `${v}${at ? ` · ${fmtDt(at)}` : ''}` : '—'}</span>
    </div>
  )
  return (
    <div className="space-y-4">
      <div>
        {row('Created', trail.createdBy, trail.createdAt)}
        {row('Submitted', trail.submittedBy, trail.submittedAt)}
        {row('Verified', trail.verifiedBy, trail.verifiedAt)}
        {row('Approved', trail.approvedBy, trail.approvedAt)}
        {row('Returned / rejected', trail.returnedBy ? `${trail.returnedBy} — ${trail.returnReason ?? ''}` : undefined)}
      </div>
      {trail.modifications.length ? (
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="border-b border-line bg-sunken px-4 py-1.5 text-label font-semibold text-ink">Modifications (old → new, reason)</div>
          <MiniTable
            heads={['When / by', 'Field', 'Old', 'New', 'Reason']}
            empty=""
            rows={trail.modifications.map((m) => [
              <span className="whitespace-nowrap">{fmtDt(m.at)} · {m.by}</span>,
              m.field,
              <span className="text-danger-700 line-through">{m.oldValue || '—'}</span>,
              <span className="text-success-700">{m.newValue || '—'}</span>,
              m.reason,
            ])}
          />
        </div>
      ) : null}
      {trail.documents.length ? (
        <div>
          <div className="mb-1 text-label font-semibold text-ink">Document upload / replacement history</div>
          <ul className="space-y-1 text-label">
            {trail.documents.map((d, i) => (
              <li key={`${d.at}-${d.name}-${i}`} className="flex items-center gap-1.5">
                <Icon name="file" size={12} className="text-muted" />
                <span className="font-medium">{d.action}</span> {d.name} <span className="text-muted">· {fmtDt(d.at)} · {d.by}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Preset tags + current tags as toggles, plus a custom tag box (Enter adds). */
export function TagPicker({ value, onChange, disabled }: { value: string[]; onChange: (t: string[]) => void; disabled?: boolean }) {
  const [custom, setCustom] = useState('')
  // tags = the admin-editable 'dakTags' master (custom tags typed here still work); DAK_TAGS is the offline fallback
  const { options } = useMasterOptions('dakTags', { fallback: DAK_TAGS })
  const label = new Map(options.map((o) => [o.value, o.label.replace(/ \(inactive\)$/, '')]))
  const all = [...new Set([...options.map((o) => o.value), ...value])]
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {all.map((t) => {
        const on = value.includes(t)
        return (
          <button
            key={t}
            type="button"
            disabled={disabled}
            aria-pressed={on}
            onClick={() => onChange(on ? value.filter((x) => x !== t) : [...value, t])}
            className={`rounded-full border px-2.5 py-0.5 text-label transition ${on ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700' : 'border-line bg-paper text-ink-soft hover:border-brand-200'} ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
          >
            {label.get(t) ?? t}
          </button>
        )
      })}
      {!disabled ? (
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && custom.trim()) {
              e.preventDefault()
              onChange([...new Set([...value, custom.trim()])])
              setCustom('')
            }
          }}
          aria-label="Custom tag"
          placeholder="+ custom tag ↵"
          className="h-6 w-32 rounded-full border border-dashed border-line-strong bg-paper px-2.5 text-label outline-none focus:border-brand-500"
        />
      ) : null}
    </div>
  )
}

/** Status count tiles that act as a filter (click again to clear). */
export function StatusTiles<T extends string>({ statuses, count, value, onPick }: { statuses: readonly T[]; count: (s: T) => number; value: string; onPick: (s: T | '') => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {statuses.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          onClick={() => onPick(value === s ? '' : s)}
          className={`min-w-28 rounded-lg border px-3 py-1.5 text-left transition ${value === s ? 'border-brand-500 bg-brand-50' : 'border-line bg-paper hover:border-line-strong'}`}
        >
          <div className="text-caption text-muted">{s}</div>
          <div className="text-title font-semibold text-ink tabular-nums">{count(s)}</div>
        </button>
      ))}
    </div>
  )
}

export const Tags = ({ tags }: { tags: string[] }) => (
  <div className="flex max-w-40 flex-wrap gap-1">
    {tags.map((t) => (
      <span key={t} className="rounded bg-sunken px-1.5 text-caption text-ink-soft">
        {t}
      </span>
    ))}
  </div>
)

/** Labelled select with a blank "Select" option first (v1 SelectField). */
/** An option: a plain string, or a master option ({ value, label }; `inactive` = a deactivated value kept for the record). */
export type OptF = string | { value: string; label: string; inactive?: boolean }
export function SelectF({ label, required, options, value, onChange, disabled, className = '' }: { label: string; required?: boolean; options: readonly OptF[]; value: string; onChange: (v: string) => void; disabled?: boolean; className?: string }) {
  const seen = new Set<string>()
  const opts = options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o)).filter((o) => !seen.has(o.value) && !!seen.add(o.value))
  return (
    <Field label={label} required={required} className={className}>
      <Select value={value} disabled={disabled} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}>
        <option value="">Select</option>
        {opts.map((o) => (
          <option key={o.value} value={o.value} disabled={'inactive' in o && o.inactive && o.value !== value}>
            {o.label}
          </option>
        ))}
      </Select>
    </Field>
  )
}

/** Labelled text input (v1 TextField). */
export function TextF({ label, required, value, onChange, type = 'text', placeholder, className = '', min }: { label: string; required?: boolean; value: string; onChange: (v: string) => void; type?: string; placeholder?: string; className?: string; min?: number }) {
  return (
    <Field label={label} required={required} className={className}>
      <Input type={type} min={min} value={value} placeholder={placeholder} onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} />
    </Field>
  )
}

/**
 * Searchable dropdown that can also add a new value (UAT 16.12 "Search + add + dropdown"): type to filter, pick with
 * mouse or ↑ ↓ Enter; when nothing matches, "+ Add “…”" saves the value through `onAdd` (it then shows next time).
 */
export function ComboAdd({ label, required, options, value, onChange, onAdd, addLabel = (v) => <>Add “{v}” to the list</>, clearable, placeholder = 'Search or add…', hint, className = '' }: { label: string; required?: boolean; options: readonly string[]; value: string; onChange: (v: string) => void; onAdd?: (v: string) => Promise<string | null>; addLabel?: (v: string) => ReactNode; clearable?: boolean; placeholder?: string; hint?: ReactNode; className?: string }) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [adding, setAdding] = useState(false)
  const t = q.trim().toLowerCase()
  const list = [...new Set(options)].filter((o) => !t || o.toLowerCase().includes(t))
  const canAdd = !!onAdd && q.trim().length >= 2 && !options.some((o) => o.toLowerCase() === t)
  const count = list.length + (canAdd ? 1 : 0)
  const close = () => {
    setOpen(false)
    setQ('')
  }
  const pick = (v: string) => {
    onChange(v)
    close()
  }
  const add = async () => {
    if (!onAdd || adding) return
    setAdding(true)
    const stored = await onAdd(q.trim()).finally(() => setAdding(false))
    if (stored) pick(stored)
  }
  const choose = (i: number) => (i < list.length ? pick(list[i]!) : void add())
  return (
    <Field label={label} required={required} htmlFor={id} hint={hint} className={className}>
      <div className="relative">
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          autoComplete="off"
          className="pr-8"
          value={open ? q : value}
          placeholder={open && value ? value : placeholder}
          onFocus={() => {
            setOpen(true)
            setHi(0)
          }}
          onBlur={close}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            setQ(e.target.value)
            setHi(0)
            setOpen(true)
          }}
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setOpen(true)
              setHi((h) => Math.min(count - 1, h + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setHi((h) => Math.max(0, h - 1))
            } else if (e.key === 'Enter' && open && count) {
              e.preventDefault()
              choose(Math.min(hi, count - 1))
            } else if (e.key === 'Escape' && open) {
              e.stopPropagation()
              close()
            }
          }}
        />
        {clearable && value && !open ? (
          <button type="button" aria-label={`Clear ${label}`} onClick={() => onChange('')} className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted hover:bg-sunken hover:text-ink">
            <Icon name="x" size={13} />
          </button>
        ) : (
          <Icon name="chevronDown" size={14} className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-muted" />
        )}
        {open ? (
          <ul id={`${id}-list`} role="listbox" className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-md border border-line bg-paper py-1 text-body shadow-lg">
            {list.map((o, i) => (
              <li
                key={o}
                role="option"
                aria-selected={o === value}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(o)}
                className={`flex cursor-pointer items-center gap-2 px-2.5 py-1.5 ${i === hi ? 'bg-sunken' : ''} ${o === value ? 'font-semibold text-brand-700' : ''}`}
              >
                <span className="min-w-0 flex-1 truncate">{o}</span>
                {o === value ? <Icon name="check" size={13} /> : null}
              </li>
            ))}
            {canAdd ? (
              <li
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(list.length)}
                onClick={() => void add()}
                className={`flex cursor-pointer items-center gap-2 border-t border-line px-2.5 py-1.5 text-brand-700 ${hi === list.length ? 'bg-sunken' : ''}`}
              >
                <Icon name="plus" size={13} /> {adding ? 'Adding…' : addLabel(q.trim())}
              </li>
            ) : null}
            {!count ? <li className="px-2.5 py-1.5 text-muted">No match — type at least 2 characters to add.</li> : null}
          </ul>
        ) : null}
      </div>
    </Field>
  )
}
