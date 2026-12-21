// Small helpers shared by the Cash & ATM operations screens (CBR, cash loading, EOD).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ACK_TEXT, ACK_VERSION } from '@/data/workflow'
import { resolveSite } from '@/lib/siteRef'
import { dossierFor, franchiseStore } from '@/data/franchises'
import { fetchAll } from '@/data/bizApi'
import { apiEnabled } from '@/data/opsApi'
import { Badge, Button, Card, CardHeader, EmptyState, Field, Modal, PageHeader, Spinner, Textarea } from '~/ds/ui'
import { useLocation } from 'react-router-dom'
import { matchLink } from '~/shell/nav'
import { useNavGroups } from '~/shell/navContext'
import { Icon } from '~/ds/icons'

/** Click-or-drop file area (any file type, one file at a time), as in the current app's FileDrop. */
export function DropZone({ label, hint, busy, disabled, onFile, className = '' }: { label: string; hint?: string; busy?: boolean; disabled?: boolean; onFile: (file: File) => void; className?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const off = disabled || busy
  return (
    <div
      role="button"
      tabIndex={off ? -1 : 0}
      aria-disabled={off || undefined}
      onClick={() => !off && ref.current?.click()}
      onKeyDown={(e) => {
        if (!off && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          ref.current?.click()
        }
      }}
      onDragOver={(e) => {
        e.preventDefault()
        if (!off) setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const file = e.dataTransfer.files?.[0]
        if (file && !off) onFile(file)
      }}
      className={`flex items-center gap-3 rounded-lg border border-dashed px-4 py-3 text-body transition ${
        off ? 'cursor-not-allowed border-line bg-sunken opacity-70' : over ? 'cursor-copy border-brand-500 bg-brand-50' : 'cursor-pointer border-line-strong bg-paper hover:border-brand-200 hover:bg-brand-50/50'
      } ${className}`}
    >
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-600">{busy ? <Spinner size={14} /> : <Icon name="file" size={16} />}</span>
      <span className="min-w-0">
        <span className="block font-medium text-ink">{busy ? 'Uploading…' : label}</span>
        <span className="block text-caption text-muted">{hint ?? 'Drop a file here or click to choose'}</span>
      </span>
      <input
        ref={ref}
        type="file"
        className="sr-only"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) onFile(file)
        }}
      />
    </div>
  )
}

/** Whole rupees with Indian grouping (the cash stores keep rupees, not paise). */
export const inr = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)
export const signedInr = (n: number) => (n === 0 ? '₹0' : `${n > 0 ? '+' : '−'}₹${Math.abs(Math.round(n)).toLocaleString('en-IN')}`)
/** yyyy-mm-dd → "24 Nov 2026" (dates without a time, no timezone shift). */
export const day = (iso?: string) => {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' })
}
export const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '—'
export const todayIso = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
export const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
export const contains = (q: string, ...xs: (string | number | undefined | null)[]) => !q.trim() || xs.some((x) => String(x ?? '').toLowerCase().includes(q.trim().toLowerCase()))
export const onSelect = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement>) => fn(e.target.value)

/** One status vocabulary for the cash and EOD workflows. */
const TONE: Record<string, string> = {
  Draft: 'neutral',
  Submitted: 'info',
  'Pending Verification': 'warning',
  'Exception Review': 'danger',
  'Returned for Correction': 'warning',
  Verified: 'info',
  'Pending Approval': 'info',
  'Docket Generated': 'info',
  'OTC Generated': 'info',
  'Vault Opened': 'info',
  'Cash Acknowledged': 'violet',
  Approved: 'success',
  Locked: 'success',
  Rejected: 'danger',
}
const LABEL: Record<string, string> = {
  'Pending Verification': 'Pending verification',
  'Pending Approval': 'Pending approval',
  'Returned for Correction': 'Returned for correction',
  'Exception Review': 'Exception review',
  'Docket Generated': 'Docket generated',
  'OTC Generated': 'OTC generated',
  'Vault Opened': 'Vault opened',
  'Cash Acknowledged': 'Cash acknowledged',
}
export const statusLabel = (s: string) => LABEL[s] ?? s
export function StatusPill({ status, locked }: { status: string; locked?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Badge tone={TONE[status] ?? 'neutral'} dot>
        {statusLabel(status)}
      </Badge>
      {locked ? <Badge tone="neutral">Locked</Badge> : null}
    </span>
  )
}

/** Small read-only table for history lists inside a record (documents, modifications, tasks). */
export function MiniTable({ heads, rows, empty }: { heads: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="px-4 py-3 text-body text-muted">{empty}</p>
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full text-left text-body">
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} className="border-b border-[#dfe5ee] bg-[#f4f6fa] px-4 py-2 text-caption font-bold tracking-wider whitespace-nowrap text-ink-soft uppercase">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="px-4 py-2 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Section({ title, description, action, children, className = '' }: { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title={title} description={description} action={action} />
      {children}
    </Card>
  )
}

/** Reason dialog for return / reject / clear: the reason is mandatory and goes into the audit trail. */
export function ReasonDialog({
  open, title, description, label = 'Reason', confirmLabel, danger, optional, busy, onConfirm, onClose,
}: { open: boolean; title: string; description?: string; label?: string; confirmLabel: string; danger?: boolean; optional?: boolean; busy?: boolean; onConfirm: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon={danger ? 'x' : 'check'} variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!optional && !text.trim()} onClick={() => onConfirm(text)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label={label} required={!optional} hint={optional ? undefined : 'Stored in the audit trail.'}>
        <Textarea rows={3} value={text} onChange={onSelect(setText)} autoFocus />
      </Field>
    </Modal>
  )
}

/** Bilingual acknowledgement (Hindi + English) with language choice and an "I agree" tick. */
export function AckBlock({ lang, onLang, checked, onChecked, error }: { lang: 'Hindi' | 'English'; onLang: (l: 'Hindi' | 'English') => void; checked: boolean; onChecked: (v: boolean) => void; error?: string }) {
  return (
    <div className={`space-y-2 rounded-lg border p-3 text-body ${error ? 'border-danger-600/40 bg-danger-50' : 'border-line bg-sunken'}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">Acknowledgement</span>
        <Badge>{ACK_VERSION}</Badge>
        <span className="ml-auto flex items-center gap-3 text-xs">
          Confirmed in
          {(['English', 'Hindi'] as const).map((l) => (
            <label key={l} className="flex items-center gap-1">
              <input type="radio" name="ack-lang" checked={lang === l} onChange={() => onLang(l)} />
              {l === 'Hindi' ? 'हिन्दी' : 'English'}
            </label>
          ))}
        </span>
      </div>
      <p className="text-ink-soft">{ACK_TEXT.English}</p>
      <p className="text-ink-soft">{ACK_TEXT.Hindi}</p>
      <label className="flex items-start gap-2 font-medium text-ink">
        <input type="checkbox" className="mt-0.5" checked={checked} onChange={(e) => onChecked(e.target.checked)} />
        <span>I agree / मैं सहमत हूँ. The text, version and time are stored with the record.</span>
      </label>
      {error ? <p className="text-caption text-danger-700">{error}</p> : null}
    </div>
  )
}

export function NoAccess({ what }: { what: string }) {
  const { pathname } = useLocation()
  const title = matchLink(useNavGroups(), pathname)?.link.label ?? what[0].toUpperCase() + what.slice(1)
  return (
    <>
    <PageHeader title={title} />
    <Card className="p-6">
      <EmptyState icon="lock" title="No access" description={`Your role does not include ${what}. The sidebar lists everything you can open.`} />
    </Card>
    </>
  )
}

/* ── client 13.12.2026: Sumit's per-ATM list columns (Location, Contact No., State, A/C Status) from the Site Master ── */
const ACCOUNT_LABEL: Record<string, string> = { WLA: 'Current Account', AXIS: 'Axis Indent', ICICI: 'ICICI SR' }
/** Franchise contact mobiles (frId → mobile), loaded once per session: API franchise records, else the demo dossiers. */
let contacts: Promise<Map<string, string>> | null = null
const loadContacts = () =>
  (contacts ??= (apiEnabled
    ? fetchAll<{ frId: string; contactMobile?: string }>('/franchises').then((xs) => new Map(xs.filter((x) => x.contactMobile).map((x) => [x.frId, x.contactMobile!])))
    : Promise.resolve(new Map(franchiseStore.get().map((f) => [f.id, dossierFor(f).contactNumber ?? ''])))
  ).catch(() => new Map<string, string>()))
/** Loads the contact map; the component re-renders once it is there. */
export function useFranchiseContacts() {
  const [map, setMap] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    let live = true
    void loadContacts().then((m) => live && setMap(m))
    return () => {
      live = false
    }
  }, [])
  return map
}
/** Location, state, franchise contact and settlement account type of an ATM / site. */
export function siteInfo(id?: string, contactMap?: Map<string, string>) {
  const s = resolveSite(id)
  const t = s?.account?.type
  return { location: s?.location || '', state: s?.state || '', contact: (s && contactMap?.get(s.frId)) || '', acStatus: t ? (ACCOUNT_LABEL[t] ?? t) : '' }
}
