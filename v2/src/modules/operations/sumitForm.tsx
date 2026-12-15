// Building blocks for the operations upload forms laid out like Sumit's reference app (client 14.12.2026):
// ATM search with suggestions, the auto-fetched detail boxes, the centred drop box and the uploaded documents table.
import { useMemo, useRef, useState, type ReactNode } from 'react'
import type { Site } from '@/data/network'
import { frNameOf } from '@/data/wlaStatements'
import { Button, Card, CardHeader, Field, Input, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useApi } from '~/lib/useApi'
import { siteAccounts } from '~/modules/finance/lookup'
import { fmtSize } from './shared'

/** Last 12 months plus next month, newest first, as `YYYY-MM`; keeps `keep` in the list. */
export function monthOptions(keep?: string) {
  const now = new Date()
  const out: string[] = []
  for (let i = -1; i < 12; i++) out.push(new Date(Date.UTC(now.getFullYear(), now.getMonth() - i, 1)).toISOString().slice(0, 7))
  if (keep && !out.includes(keep)) out.push(keep)
  return out
}

/** Site ID / Franchisee Name / Mobile Number / Model / Email ID for the picked ATM (Sumit's five boxes). */
export function useAtmDetails(site?: Site) {
  const contact = useApi(() => (site ? siteAccounts({ atmId: site.atmId }) : Promise.resolve(null)), [site?.atmId]).data
  return [
    { label: 'Site ID', value: site?.siteId, icon: 'mapPin' },
    { label: 'Franchisee Name', value: site ? (contact?.frName ?? frNameOf(site.frId)) : '', icon: 'building' },
    { label: 'Mobile Number', value: contact?.frMobile, icon: 'smartphone' },
    { label: 'Model', value: site?.modelNo || site?.machineType, icon: 'atm' },
    { label: 'Email ID', value: contact?.frEmail, icon: 'mail' },
  ] as Box[]
}

export type Box = { label: string; value?: string | null; icon?: string }

/** Read-only boxes; a missing value shows "—" so the box is always there. */
export function FetchedBoxes({ items, cols = 5 }: { items: Box[]; cols?: 3 | 4 | 5 }) {
  const grid = cols === 5 ? 'lg:grid-cols-5' : cols === 4 ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
  return (
    <div className={`grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 ${grid}`} aria-label="Fetched details">
      {items.map((b) => (
        <div key={b.label} className="flex min-w-0 items-center gap-2.5 rounded-lg border border-line bg-sunken/40 p-2.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-600">
            <Icon name={b.icon ?? 'info'} size={15} />
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-medium text-muted">{b.label}</span>
            <span className="block truncate text-[13px] font-semibold text-ink" title={b.value ?? undefined}>
              {b.value || <span className="font-normal text-subtle">—</span>}
            </span>
          </span>
        </div>
      ))}
    </div>
  )
}

/** "Search ATM ID (e.g. ATM001)" box with the ATM · franchisee · site suggestions under it. */
export function AtmSearch({ sites, value, onChange, onPick, pickedSiteId, disabled, required = true, label = 'ATM ID' }: { sites: Site[]; value: string; onChange: (v: string) => void; onPick: (s: Site) => void; pickedSiteId?: string; disabled?: boolean; required?: boolean; label?: string }) {
  const [open, setOpen] = useState(false)
  const shown = useMemo(() => sites.filter((s) => !!s.atmId && (!value.trim() || s.atmId.toLowerCase().startsWith(value.trim().toLowerCase()))).slice(0, 80), [sites, value])
  return (
    <Field label={label} required={required}>
      <div className="relative">
        <Input
          value={value}
          disabled={disabled}
          placeholder="Search ATM ID (e.g. ATM001)"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
            onChange(e.target.value)
            setOpen(true)
          }}
        />
        {open && !disabled ? (
          <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-line bg-paper py-1 shadow-lg">
            {shown.length ? (
              shown.map((s) => (
                <button
                  type="button"
                  key={s.siteId}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onPick(s)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[12.5px] hover:bg-brand-50 ${s.siteId === pickedSiteId ? 'bg-brand-50 font-semibold text-brand-700' : 'text-ink'}`}
                >
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{s.atmId}</span>
                    <span className="text-subtle"> · </span>
                    <span className="text-muted">{frNameOf(s.frId)}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-subtle">{s.siteId}</span>
                </button>
              ))
            ) : (
              <p className="px-3 py-2 text-[12.5px] text-muted">No matching ATM found</p>
            )}
          </div>
        ) : null}
      </div>
    </Field>
  )
}

/** Sumit's centred "Click to upload or drag and drop" box. */
export function BigDrop({ hint, onFile, accept }: { hint: string; onFile: (f: File) => void; accept?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => ref.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          ref.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const f = e.dataTransfer.files?.[0]
        if (f) onFile(f)
      }}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-9 text-center transition ${over ? 'border-brand-500 bg-brand-50' : 'border-line-strong hover:border-brand-300 hover:bg-brand-50/40'}`}
    >
      <span className="mb-2 grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-600">
        <Icon name="file" size={22} />
      </span>
      <span className="text-[14px] font-semibold text-ink">Click to upload or drag and drop</span>
      <span className="mt-1 text-[12px] text-muted">{hint}</span>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) onFile(f)
        }}
      />
    </div>
  )
}

export type DocRow = { id: string; name: string; at: string; by: string; size: number; status?: string }

/** Rows for the documents already saved plus the file picked but not submitted yet (id `new`). */
export const withPicked = (saved: DocRow[], file: File | null): DocRow[] => [...saved, ...(file ? [{ id: 'new', name: file.name, at: new Date().toISOString(), by: 'You (not submitted yet)', size: file.size, status: 'New' }] : [])]

/**
 * "Uploaded Documents" card: S.No., File Name, Uploaded On, Uploaded By, Size, Action. `onViewAll` (client 14.12.2026,
 * WLA / TDS) adds a view-only "View Uploaded Documents" button by the heading.
 */
/** Opens a picked (not yet submitted) file in a new tab — client 15.12.2026: an upload can be seen straight away. */
export function viewPickedFile(file: File | null | undefined) {
  if (!file) return
  const url = URL.createObjectURL(file)
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export function DocsCard({ docs, onRemovePicked, onView, onViewAll, onViewPicked }: { docs: DocRow[]; onRemovePicked: () => void; onView: (id: string) => void; onViewAll?: () => void; onViewPicked?: () => void }) {
  const saved = docs.filter((d) => d.id !== 'new').length
  const picked = !!onViewPicked && docs.some((d) => d.id === 'new')
  return (
    <Card>
      <CardHeader
        icon="fileText"
        tone="brand"
        title="Uploaded Documents"
        action={
          <span className="flex items-center gap-2">
            {onViewAll ? (
              <Button size="sm" variant="secondary" icon="eye" disabled={!saved && !picked} title={saved || picked ? 'Open the uploaded document (view only)' : 'Nothing uploaded for this ATM and month yet'} onClick={saved ? onViewAll : onViewPicked}>
                View Uploaded Documents
              </Button>
            ) : null}
            <span className="text-[12px] font-semibold text-brand-700">Uploaded Documents ({docs.length})</span>
          </span>
        }
      />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[12.5px]">
          <thead className="bg-sunken/50 text-[11px] font-semibold tracking-wide text-muted uppercase">
            <tr>
              {['S.No.', 'File Name', 'Uploaded On', 'Uploaded By', 'Size', 'Action'].map((h) => (
                <th key={h} className={`px-4 py-2 ${h === 'Action' || h === 'S.No.' ? 'text-center' : ''}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {docs.length ? (
              docs.map((d, i) => (
                <tr key={d.id} className="border-t border-line">
                  <td className="px-4 py-2.5 text-center text-muted tabular-nums">{i + 1}</td>
                  <td className="max-w-[18rem] truncate px-4 py-2.5 font-medium text-ink" title={d.name}>
                    {d.name}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{d.at ? new Date(d.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</td>
                  <td className="px-4 py-2.5">{d.by || '—'}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap text-muted">{fmtSize(d.size)}</td>
                  <td className="px-4 py-2.5 text-center whitespace-nowrap">
                    {d.id === 'new' ? (
                      <span className="inline-flex items-center gap-1">
                        {onViewPicked ? <Button size="sm" variant="ghost" icon="eye" aria-label="View" title="View the chosen file" onClick={onViewPicked} /> : null}
                        <Button size="sm" variant="ghost" icon="trash" aria-label="Remove file" title="Delete file" onClick={onRemovePicked} />
                      </span>
                    ) : (
                      <Button size="sm" variant="ghost" icon="eye" aria-label="View" title={d.status ? `${d.status} · view` : 'View'} onClick={() => onView(d.id)} />
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="px-4 py-4 text-center text-muted">
                  No documents uploaded yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Back on the left, Submit on the right, under the last card. */
export function FormFooter({ onBack, onSubmit, busy, submitLabel = 'Submit', extra }: { onBack: () => void; onSubmit: () => void; busy?: boolean; submitLabel?: string; extra?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <Button variant="secondary" icon="arrowLeft" onClick={onBack}>
        Back
      </Button>
      <span className="flex items-center gap-2">
        {extra}
        <Button icon="send" loading={busy} onClick={onSubmit}>
          {submitLabel}
        </Button>
      </span>
    </div>
  )
}

/** "Remarks" card: one optional remark, 500 characters. */
export function RemarksCard({ value, onChange, children }: { value: string; onChange: (v: string) => void; children?: ReactNode }) {
  return (
    <Card>
      <CardHeader icon="edit" tone="brand" title="Remarks" description="Add any additional remarks or notes." />
      <div className="space-y-3 p-4">
        <Field label="Remark" hint={`${value.length}/500`}>
          <Textarea rows={3} maxLength={500} value={value} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)} placeholder="Enter remarks (optional)..." />
        </Field>
        {children}
      </div>
    </Card>
  )
}
