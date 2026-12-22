// Shared pieces for the v2 transfer and exit request forms: a server-searched franchise picker (no list loads every
// franchise), a file field that stores the file and keeps its name (the API records document names), and pills.
import { cx } from '@/ds/cx'
import { useEffect, useRef, useState } from 'react'
import { get, uploadFile } from '@/lib/api'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { Button, Input } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { message, type ApiFranchise, type Tier } from './shared'
import { TIER_CODE } from '@/data/network'

/**
 * Pick one franchise of a tier by typing (GET /franchises?tier=&q=&notStatus=Exited, 20 at a time — the server search
 * covers name, ID, code, city, partner code, owner and state). Exited franchises are never offered.
 */
export function FranchisePicker({
  tier,
  value,
  onChange,
  exclude = [],
  placeholder,
  error,
  disabled,
  id,
}: {
  /** Leave out to search every tier. */
  tier?: Tier
  value: ApiFranchise | null
  onChange: (f: ApiFranchise | null) => void
  exclude?: string[]
  placeholder?: string
  error?: string
  disabled?: boolean
  id?: string
}) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const results = useApi(
    () =>
      open && !value
        ? get<Page<ApiFranchise>>('/franchises', { tier, q: q || undefined, notStatus: 'Exited', limit: 20, sort: 'name' })
        : Promise.resolve(null),
    [tier, q, open, !!value],
  )
  const rows = (results.data?.items ?? []).filter((f) => !exclude.includes(f.frId))

  if (value)
    return (
      <div
        className={cx(
          'flex min-h-9 items-center gap-2 rounded-md border bg-surface px-3 py-1.5 text-body',
          error ? 'border-danger-600' : 'border-line',
        )}
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-ink">{value.name}</span>
          <span className="block text-caption text-muted tabular-nums">
            {TIER_CODE[value.tier]} · {value.code} · {value.frId} · {value.city}, {value.state} · {value.status}
          </span>
        </span>
        {!disabled ? (
          <Button size="sm" variant="edit-outline" onClick={() => (onChange(null), setOpen(true))}>
            Change
          </Button>
        ) : null}
      </div>
    )
  return (
    <div className="relative">
      <Input
        id={id}
        value={text}
        disabled={disabled}
        invalid={!!error}
        placeholder={placeholder ?? `Search ${tier ? TIER_CODE[tier] : 'franchises'} by name, ID, code or city`}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          const v = e.target.value
          setText(v)
          setOpen(true)
          clearTimeout(timer.current)
          timer.current = setTimeout(() => setQ(v.trim()), 300)
        }}
      />
      {open && !disabled ? (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-line bg-white py-1 shadow-lg">
          {results.loading ? <p className="px-3 py-2 text-label text-muted">Searching…</p> : null}
          {results.error ? <p className="px-3 py-2 text-label text-danger-600">{results.error}</p> : null}
          {!results.loading && !results.error && !rows.length ? (
            <p className="px-3 py-2 text-label text-muted">No matching {tier ? TIER_CODE[tier] : 'franchise'}</p>
          ) : null}
          {rows.map((f) => (
            <button
              key={f.frId}
              type="button"
              className="block w-full px-3 py-1.5 text-left text-body hover:bg-surface"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange(f)
                setText('')
                setOpen(false)
              }}
            >
              <span className="block truncate text-ink">{f.name}</span>
              <span className="block text-caption text-muted tabular-nums">
                {f.code} · {f.frId} · {f.city}, {f.state} · {f.status}
              </span>
            </button>
          ))}
          {results.data && results.data.total > rows.length ? (
            <p className="px-3 py-1.5 text-caption text-muted">Type more to narrow {results.data.total.toLocaleString('en-IN')} matches</p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export type StoredFile = { name: string; size: number; fileId?: string } | null

/** Upload a document (POST /files) and keep its name; the transfer / exit API records document names. */
export function FileField({
  value,
  onChange,
  entity,
  purpose,
  accept,
  error,
}: {
  value: StoredFile
  onChange: (f: StoredFile) => void
  entity: string
  purpose: string
  accept?: string
  error?: string
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const pick = async (file: File) => {
    setBusy(true)
    try {
      const r = await uploadFile(file, { entity, purpose })
      onChange({ name: r.name, size: file.size, fileId: r.fileId })
    } catch (e) {
      toast.error('Upload failed', message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      {value ? (
        <FileRow name={value.name} size={value.size} onRemove={() => onChange(null)} />
      ) : (
        <FileDrop accept={accept} maxMb={5} busy={busy} invalid={!!error} onFiles={([f]) => void pick(f)} />
      )}
      {error ? <p className="mt-1 text-caption text-danger-600">{error}</p> : null}
    </div>
  )
}

/** Single choice as pills (radio group). */
export function Pills<T extends string>({
  value,
  options,
  onChange,
  label,
  error,
  disabled,
}: {
  value: T | ''
  options: readonly T[]
  onChange: (v: T) => void
  label?: string
  error?: string
  disabled?: boolean
}) {
  return (
    <div>
      {label ? <div className="mb-1.5 text-label font-medium text-ink">{label}</div> : null}
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={value === o}
            disabled={disabled}
            onClick={() => onChange(o)}
            className={cx(
              'rounded-full border px-3 py-1 text-label transition-colors disabled:opacity-60',
              value === o
                ? 'border-brand-500 bg-brand-50 font-medium text-brand-700'
                : 'border-line bg-white text-ink-soft hover:border-brand-500',
            )}
          >
            {o}
          </button>
        ))}
      </div>
      {error ? <p className="mt-1 text-caption text-danger-600">{error}</p> : null}
    </div>
  )
}

export { todayIso } from '@/lib/format'
