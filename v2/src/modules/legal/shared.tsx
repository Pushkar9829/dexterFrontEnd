// Shared pieces for the Legal module (v2): types, status maps, rights, site picker, file picker, history table.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { api, apiEnabled, get, post, uploadFile } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { useCanIn } from '@/lib/guard'
import { useReportMode } from '@/hooks/useReportMode'
import { errMsg } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, Field, Input, Modal, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { FilterField, FiltersButton } from '../setup/workflow/shared'
import { fmtDate, fmtDateTime } from '~/lib/dates'

// ───────────────────────── Types (backend shapes) ─────────────────────────

export type DocKind = 'LOI' | 'AFF' | 'AGR' | 'KYC' | 'PVC' | 'BNK' | 'MFA' | 'SMFA'
export type LegalStatus = 'Action Required' | 'Under Review' | 'Approved' | 'Resubmission Required'
export const LEGAL_STATUSES: LegalStatus[] = ['Action Required', 'Under Review', 'Approved', 'Resubmission Required']
export const DOC_KINDS: DocKind[] = ['LOI', 'AFF', 'AGR', 'KYC', 'PVC', 'BNK', 'MFA', 'SMFA']
/** LOI → Affidavit → Agreement → KYC → PVC is the per-site sequence; Bank mandate is optional. */
export const DOC_SEQUENCE: DocKind[] = ['LOI', 'AFF', 'AGR', 'KYC', 'PVC']
/** Site Master legal tracker key of each document (sites.legal[key]). */
export const SITE_LEGAL_KEY_OF: Partial<Record<DocKind, string>> = { LOI: 'LOI', AFF: 'Affidavit', AGR: 'Agreement', KYC: 'KYC', PVC: 'PVC' }
export type SiteLegal = Record<string, { final?: string } | undefined>
/**
 * A document counts as done when its Legal record is Approved OR the Site Master tracker says Complete — KYC (Onboarding
 * KYC case) and PVC (PVC register) complete outside Legal documents, so counting only Legal records under-reported them.
 */
export const legalDocDone = (k: DocKind, docs: Pick<LegalDoc, 'kind' | 'status'>[], legal?: SiteLegal | null) =>
  docs.find((d) => d.kind === k)?.status === 'Approved' || (!!SITE_LEGAL_KEY_OF[k] && legal?.[SITE_LEGAL_KEY_OF[k]!]?.final === 'Complete')
export const DOC_META: Record<DocKind, { title: string; short: string; pages: number; required: boolean }> = {
  LOI: { title: 'Letter of intent (LOI)', short: 'LOI', pages: 2, required: true },
  AFF: { title: 'Affidavit', short: 'Affidavit', pages: 3, required: true },
  AGR: { title: 'Franchise agreement', short: 'Agreement', pages: 8, required: true },
  KYC: { title: 'KYC documents', short: 'KYC', pages: 3, required: true },
  PVC: { title: 'Police verification certificate', short: 'PVC', pages: 1, required: true },
  BNK: { title: 'Bank mandate', short: 'Bank mandate', pages: 2, required: false },
  MFA: { title: 'MF Agreement', short: 'MF Agreement', pages: 8, required: false },
  SMFA: { title: 'SMF Agreement', short: 'SMF Agreement', pages: 8, required: false },
}

export type DocVersion = { version: string; fileId?: string; file: string; pages?: number; createdAt?: string; createdBy?: string; sharedAt?: string; superseded?: { on: string; reason: string } }
export type SignedUpload = { uploadId: string; version: string; fileId?: string; file: string; sizeKb?: number; uploadedAt: string; by?: string; byUserId?: string; source?: string; decision?: 'Approved' | 'Rejected' | 'Superseded'; reason?: string; reviewer?: string; reviewedAt?: string }
export const COURIER_STATUSES = ['Dispatched', 'In Transit', 'Delivered', 'Returned'] as const
export const COURIER_DIRECTIONS = ['To Franchise', 'From Franchise', 'To Bank'] as const
export type CourierEntry = { courierId: string; direction: (typeof COURIER_DIRECTIONS)[number]; courier: string; awb: string; dispatchedAt: string; status: (typeof COURIER_STATUSES)[number]; deliveredAt?: string; receivedBy?: string; remark?: string; by?: string }
export type LegalEvent = { eventId: string; ref: string; siteId?: string; at: string; actor?: string; role?: string; event: string; outcome?: string; context?: string; version?: string; source?: string; note?: string }
export type LegalDoc = {
  docId: string
  siteId: string
  atmId?: string
  frId?: string
  siteLoi?: string
  kind: DocKind
  status: LegalStatus
  version: string
  dueDate?: string
  instructions?: string
  feedback?: string
  versions: DocVersion[]
  uploads: SignedUpload[]
  couriers?: CourierEntry[]
  esign?: { requestId: string; status: string; requestedAt: string; requestedBy: string; signedAt?: string }
  locked?: boolean
  approvedAt?: string
  approvedBy?: string
  createdAt?: string
  updatedAt?: string
  events?: LegalEvent[]
  /** GET /legal/docs (staff list): franchise name and signatory display, looked up in one batch on the server. */
  franchiseName?: string | null
  signatory?: string | null
  signatorySource?: 'Recorded' | 'Derived' | null
}
export type SiteInfo = {
  siteId: string
  atmId: string
  frId: string
  franchiseName?: string
  /** Display text: the recorded authorised signatory, else the derived "<franchise> (authorised signatory)". */
  signatory?: string
  /** Recorded = stored on the site's legal profile; Derived = fallback from the franchise name. */
  signatorySource?: 'Recorded' | 'Derived' | null
  signatoryDetails?: SignatoryDetails | null
  /** When the current ATM ID was mapped to the site (Site Master). */
  atmMappedAt?: string | null
  atmMappedBy?: string | null
  relationshipManager?: string
  contact?: { phone: string | null; email: string | null }
  location?: string
  address?: string
  state?: string
  district?: string
  pin?: string
  model?: string
  /** Site Master legal tracker (sites.legal) — KYC / PVC complete there without a Legal document. */
  legal?: SiteLegal
}
export type SignatoryDetails = { name: string; designation: string; mobile: string; email: string; updatedAt?: string; updatedBy?: string }
export type FileRef = { fileId?: string; name: string; sizeKb: number; type: string }
export type ChequeRec = {
  chequeId: string
  siteId: string
  atmId: string
  frId?: string
  franchiseeName: string
  mobileNumber: string
  model: string
  type: string
  frBankName: string
  frPod: string
  frPodDate: string
  hitachiChequeNumber: string
  dexterChequeNumber: string
  podToBank: string
  bankPodDate: string
  acknowledgement: string
  dispatchedBy: string
  receivedBy: string
  /** collection postal service (frPod = its POD no.) */
  courierName?: string
  /** dispatch postal service (podToBank = its POD no.) */
  dispatchCourier?: string
  dispatchedTo?: string
  documentType: string
  documents: FileRef[]
  handoverStaff: string
  remark: string
  chequeEntries: { sn: number; bankName: string; accountNumber: string; chequeNumber: string; allottedTo: string }[]
  createdAt?: string
  updatedAt?: string
  events?: LegalEvent[]
}
export type PvcRec = { pvcId: string; siteId: string; siteLoi?: string; atmId: string; frId?: string; franchiseName: string; mobileNumber: string; model: string; type?: string; personId?: string; email: string; pvcDate: string; expiryDate: string; status: string; fileId?: string; fileName?: string; fileSizeKb?: number; remark: string; createdAt?: string; updatedAt?: string; events?: LegalEvent[] }
export type OtherRec = {
  otherId: string
  siteId: string
  atmId: string
  frId?: string
  franchiseeName: string
  mobileNumber: string
  model: string
  email?: string
  /** Notice only. */
  noticeType?: string
  receivedDate?: string
  replyDueDate?: string
  category: string
  docTitle: string
  docRefNumber: string
  issuingAuthority: string
  issueDate: string
  expiryDate: string
  status: string
  verifiedBy?: string
  verificationDate?: string
  /** Reason given with the last manual status change (Returned / Archived). */
  statusReason?: string
  statusChangedAt?: string
  statusChangedBy?: string
  documents: FileRef[]
  remark: string
  createdAt?: string
  updatedAt?: string
  events?: LegalEvent[]
}
export type SiteRecordResp = {
  site: SiteInfo & { legal?: unknown }
  docs: LegalDoc[]
  readiness: { approved: number; total: number; needAction: number; cleared: boolean; nextInSequence: DocKind | null; compliance: string }
  cheques: ChequeRec[]
  pvc: PvcRec[]
  otherDocs: OtherRec[]
}

// ───────────────────────── Status maps ─────────────────────────

export const STATUS_TONE: Record<string, string> = {
  'Action Required': 'warning',
  'Under Review': 'info',
  Approved: 'success',
  'Resubmission Required': 'danger',
  'Legally cleared': 'success',
  'Compliance pending': 'warning',
  // PVC
  Active: 'success',
  Pending: 'warning',
  'Not Generated': 'neutral',
  'Signature Pending': 'info',
  // cheques
  Acknowledged: 'success',
  Received: 'info',
  Rejected: 'danger',
  // other documents
  Verified: 'success',
  'Pending Review': 'info',
  Expired: 'danger',
  Archived: 'neutral',
  // courier
  Dispatched: 'info',
  'In Transit': 'info',
  Delivered: 'success',
  Returned: 'danger',
}
/** Status words keep the backend's spelling (they are filter values too); shown in sentence case. */
export const sentence = (s: string) => (s ? s.charAt(0) + s.slice(1).toLowerCase() : s)
export function StatusPill({ status }: { status: string }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? 'neutral'} dot>
      {sentence(status)}
    </Badge>
  )
}
const OUTCOME_TONE: Record<string, string> = { Approved: 'success', Rejected: 'danger', Superseded: 'neutral', 'Soft-deleted': 'danger', Verified: 'success', 'Action Required': 'warning', Delivered: 'success', Returned: 'danger' }

// ───────────────────────── Rights ─────────────────────────

/** Signed-in user is a franchise user (API mode): same rule as the current app's legalIsFranchisee(). */
export function useIsFranchisee() {
  return useRole() === 'Franchisee' && apiEnabled
}

/**
 * Legal rights for the signed-in role (same checks as the current app). Report mode (?source=report) is read-only.
 * Franchise users only reach the /my/legal/* self-service endpoints, so every staff action is off for them.
 */
export function useLegalAccess() {
  const allow = useCanIn('Legal')
  const { isReport } = useReportMode()
  const franchisee = useIsFranchisee()
  const live = !isReport && !franchisee
  return {
    report: isReport,
    franchisee,
    create: live && allow('Create'),
    edit: live && allow('Edit'),
    approve: live && allow('Approve'),
    reject: live && allow('Reject'),
    remove: live && (allow('Delete') || allow('Edit')),
    exportCsv: !franchisee && allow('Export'),
    download: allow('Download'),
    viewOnly: !franchisee && !allow('Create') && !allow('Edit') && !allow('Approve'),
  }
}

export function ViewOnlyNote() {
  const a = useLegalAccess()
  const text = a.report
    ? 'Report view: records are read-only here.'
    : a.franchisee
      ? "Your franchise's legal records. Ask the legal team for any correction."
      : a.viewOnly
        ? 'View only: your role cannot create, edit or approve in Legal.'
        : null
  if (!text) return null
  // One slim line (full text in the tooltip when it is cut).
  return (
    <Alert tone="info" className="mb-2 shrink-0 !py-1 text-label">
      <span className="block truncate" title={text}>
        {text}
      </span>
    </Alert>
  )
}

// ───────────────────────── Helpers ─────────────────────────

export const enc = encodeURIComponent
export const errText = (e: unknown) => errMsg(e)
const IST_MS = 5.5 * 3600_000
/** Today (or today + n days) as YYYY-MM-DD in IST. */
export const istDay = (offsetDays = 0, from = Date.now()) => new Date(from + IST_MS + offsetDays * 86400_000).toISOString().slice(0, 10)
export const day = (d?: string | null) => (d ? fmtDate(d) : '—')
export const when = (d?: string | null) => (d ? fmtDateTime(d) : '—')
export const sizeLabel = (kb?: number) => (!kb ? '—' : kb >= 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`)
export const isOverdue = (d: LegalDoc) => (d.status === 'Action Required' || d.status === 'Resubmission Required') && !!d.dueDate && d.dueDate < istDay()
export const currentVersion = (d: LegalDoc) => d.versions.find((v) => v.version === d.version) ?? d.versions[d.versions.length - 1]
export const pendingUpload = (d: LegalDoc) => d.uploads.find((u) => u.version === d.version && !u.decision)
/** POST /legal/docs/:id/reminder: notifies the franchisee app users (logged as an event). */
export const sendReminder = (docId: string) => post<{ sent: number; text: string }>(`/legal/docs/${enc(docId)}/reminder`)
export const docPath = (d: Pick<LegalDoc, 'siteId' | 'docId'>) => `/legal/sites/${enc(d.siteId)}/documents/${enc(d.docId)}`

/** What the franchisee still has to do for a document (summary + reminders). */
export function pendingLine(d: LegalDoc) {
  const m = DOC_META[d.kind]
  if (d.status === 'Resubmission Required') return `Resubmit the ${m.short}: ${d.feedback ?? 'see review feedback'}`
  return `Sign and upload ${m.short} ${d.version} by ${day(d.dueDate)}`
}
export function cardNote(d: LegalDoc) {
  switch (d.status) {
    case 'Approved':
      return 'Signed and verified by the legal team.'
    case 'Resubmission Required':
      return d.feedback ?? 'Signed upload rejected. Resubmit a clear copy.'
    case 'Under Review':
      return `Signed copy submitted ${day(pendingUpload(d)?.uploadedAt)}. Awaiting verification.`
    default:
      return d.versions.length > 1 ? 'Revised original shared. Signed copy pending.' : 'Original shared. Signed copy pending.'
  }
}

const MAX_MB = 10
const OK_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png']
/** Same rule as the current forms: PDF, JPG or PNG, up to 10 MB. */
export function fileProblem(f: File) {
  if (f.size > MAX_MB * 1024 * 1024) return `${f.name} is larger than ${MAX_MB} MB`
  if (!OK_TYPES.includes(f.type) && !/\.(pdf|jpe?g|png)$/i.test(f.name)) return `${f.name} is not a PDF, JPG or PNG file`
  return null
}
/** Upload to POST /files and return the file reference stored on legal records. */
export async function uploadLegal(f: File, meta: { entity: string; ref?: string }): Promise<FileRef> {
  const r = await uploadFile(f, { purpose: 'legal', ...meta })
  return { fileId: r.fileId, name: f.name, sizeKb: Math.max(1, Math.round(f.size / 1024)), type: f.type || 'application/pdf' }
}

async function fileBlob(fileId: string) {
  const res = await api<Response>(`/files/${enc(fileId)}/download`, { raw: true })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return res.blob()
}
/** Download a stored file. Resolves false when there is no stored file (seeded records). */
export async function downloadStored(fileId: string | undefined, name: string) {
  if (!fileId) return false
  const url = URL.createObjectURL(await fileBlob(fileId))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return true
}
/** Open a stored file in a new tab (read-only view). Resolves false when there is no stored file. */
export async function openStored(fileId: string | undefined) {
  if (!fileId) return false
  const tab = window.open('', '_blank')
  let blob: Blob
  try {
    blob = await fileBlob(fileId)
  } catch (e) {
    tab?.close() // don't leave an empty tab behind when the file cannot be fetched
    throw e
  }
  const url = URL.createObjectURL(blob)
  if (tab) tab.location.href = url
  else window.location.assign(url)
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}

/** Download button for a stored file (shows a note when the record has no stored file). */
/** client 14.12.2026: Legal files are view-only (no download option for LOI, affidavit, agreement, notice …). */
export function FileButton({ file, label = 'View', size = 'sm' }: { file: { fileId?: string; name: string }; label?: string; size?: string }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <Button
      size={size}
      variant="brand-outline"
      icon="eye"
      aria-label={label ? undefined : `View ${file.name}`}
      loading={busy}
      onClick={() => {
        setBusy(true)
        openStored(file.fileId)
          .then((ok) => (ok ? undefined : toast.info('No stored file', `${file.name} was recorded without an uploaded file.`)))
          .catch((e) => toast.error('Could not open the file', errText(e)))
          .finally(() => setBusy(false))
      }}
    >
      {label}
    </Button>
  )
}

// ───────────────────────── Site picker ─────────────────────────

type DirSite = { siteId: string; atmId: string; location?: string; district?: string; state?: string }

/**
 * Site ID or ATM ID, checked against Site Master (GET /legal/sites/:ref). Suggestions come from the site
 * directory. `onResolved` gets the site (franchise, contact, model) or null when it is not in Site Master.
 */
export function SitePicker({ id, label = 'Site ID', value, onChange, onResolved, error, disabled, required = true, details = false }: { id?: string; label?: string; value: string; onChange: (v: string) => void; onResolved: (s: SiteInfo | null) => void; error?: string; disabled?: boolean; required?: boolean; details?: boolean }) {
  const listId = useId()
  const [opts, setOpts] = useState<DirSite[]>([])
  const [state, setState] = useState<{ loading?: boolean; site?: SiteInfo; loi?: string; err?: string }>({})
  const resolved = useRef(onResolved)
  useEffect(() => {
    resolved.current = onResolved
  })
  useEffect(() => {
    if (disabled) return
    const t = setTimeout(() => {
      get<{ items: DirSite[] }>('/sites/directory', { q: value.trim() || undefined })
        .then((r) => setOpts(r.items.slice(0, 40)))
        .catch(() => setOpts([]))
    }, 250)
    return () => clearTimeout(t)
  }, [value, disabled])
  useEffect(() => {
    const v = value.trim()
    if (!v) {
      setState({})
      resolved.current(null)
      return
    }
    let live = true
    const t = setTimeout(() => {
      setState({ loading: true })
      get<SiteRecordResp>(`/legal/sites/${enc(v)}`)
        .then((r) => {
          if (!live) return
          setState({ site: r.site, loi: r.docs.find((d) => d.siteLoi)?.siteLoi })
          resolved.current(r.site)
        })
        .catch((e) => {
          if (!live) return
          setState({ err: errText(e) })
          resolved.current(null)
        })
    }, 450)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [value])
  const s = state.site
  const field = (
    <Field
      label={label}
      required={required}
      htmlFor={id}
      error={error || (state.err && value.trim() ? `Not in Site Master: ${state.err}` : undefined)}
      hint={state.loading ? 'Checking Site Master…' : s ? `${s.siteId} · ATM ${s.atmId || 'pending (Tech live)'} · ${s.franchiseName ?? s.frId}${s.location ? ` · ${s.location}` : ''}` : 'Pick a Site Master site; the franchise details fill in.'}
    >
      <Input id={id} list={listId} value={value} disabled={disabled} invalid={!!error} placeholder="Site ID or ATM ID" onChange={(e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value)} autoComplete="off" />
      <datalist id={listId}>
        {opts.map((o) => (
          <option key={o.siteId} value={o.siteId}>
            {[o.atmId, o.location, o.district].filter(Boolean).join(' · ')}
          </option>
        ))}
      </datalist>
    </Field>
  )
  if (!details) return field
  return (
    <>
      {field}
      {s ? <SiteDetailsPanel site={s} siteLoi={state.loi} /> : null}
    </>
  )
}

/** Read-only details of the picked Site Master site (same fields as the current Add LOI / Affidavit / Agreement forms). */
export function SiteDetailsPanel({ site }: { site: SiteInfo; siteLoi?: string }) {
  // UAT 07.12.2026 p16–p19: Site ID, ATM ID, Franchisee Name, Mobile Number, Model, Email ID (design order)
  const items: [string, React.ReactNode][] = [
    ['Site ID', site.siteId],
    ['ATM ID', site.atmId || 'Pending (Tech live)'],
    ['Franchisee Name', site.franchiseName ? `${site.franchiseName} · ${site.frId}` : site.frId],
    ['Mobile Number', site.contact?.phone],
    ['Model', site.model],
    ['Email ID', site.contact?.email],
  ]
  return (
    <dl className="mt-3 grid gap-x-4 gap-y-2 rounded-lg border border-line bg-sunken/40 px-3 py-2.5 grid-cols-2 sm:grid-cols-3" aria-label="Site details">
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-caption font-medium text-muted">{label}</dt>
          <dd className="break-words text-body text-ink">
            {value || <span className="text-subtle">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

// ───────────────────────── File picker ─────────────────────────

/** Choose one or more PDF / JPG / PNG files (≤ 10 MB each). Already stored files are listed and can be removed. */
export function FilePicker({ id, files, onFiles, stored = [], onRemoveStored, multiple = false, error, label = 'File', required, hint }: { id?: string; files: File[]; onFiles: (f: File[]) => void; stored?: FileRef[]; onRemoveStored?: (i: number) => void; multiple?: boolean; error?: string; label?: string; required?: boolean; hint?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const pick = (list: FileList | null) => {
    const picked = Array.from(list ?? [])
    const bad = picked.map(fileProblem).find(Boolean)
    setProblem(bad ?? null)
    const ok = picked.filter((f) => !fileProblem(f))
    if (ok.length) onFiles(multiple ? [...files, ...ok] : ok.slice(0, 1))
  }
  return (
    <Field label={label} required={required} htmlFor={id} error={error || problem || undefined} hint={hint ?? 'PDF, JPG or PNG, up to 10 MB.'}>
      <div
        className="rounded-lg border border-dashed border-line-strong bg-sunken/40 px-3 py-2.5"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          pick(e.dataTransfer.files)
        }}
      >
        <input
          ref={input}
          id={id}
          type="file"
          className="sr-only"
          multiple={multiple}
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={(e) => {
            pick(e.target.files)
            e.target.value = ''
          }}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" icon="file" onClick={() => input.current?.click()}>
            {files.length || stored.length ? (multiple ? 'Add files' : 'Replace file') : multiple ? 'Choose files' : 'Choose file'}
          </Button>
          <span className="text-xs text-muted">or drop {multiple ? 'files' : 'a file'} here</span>
        </div>
        {stored.length || files.length ? (
          <ul className="mt-2 space-y-1 text-body">
            {stored.map((f, i) => (
              <li key={`s-${i}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
                <span className="text-xs text-muted">{sizeLabel(f.sizeKb)} · saved</span>
                {onRemoveStored ? <Button size="sm" variant="danger-outline" aria-label={`Remove ${f.name}`} icon="x" onClick={() => onRemoveStored(i)}>
                    Remove
                  </Button> : null}
              </li>
            ))}
            {files.map((f, i) => (
              <li key={`n-${i}`} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-ink">{f.name}</span>
                <span className="text-xs text-muted">{sizeLabel(Math.max(1, Math.round(f.size / 1024)))} · new</span>
                <Button size="sm" variant="danger-outline" aria-label={`Remove ${f.name}`} icon="x" onClick={() => onFiles(files.filter((_, j) => j !== i))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Field>
  )
}

// ───────────────────────── Delete (soft, with reason) ─────────────────────────

export function DeleteDialog({ open, what, onClose, onDelete }: { open: boolean; what: string; onClose: () => void; onDelete: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Always mounted by the lists: start clean each time it opens (no reason or error carried from another record).
  useEffect(() => {
    if (!open) return
    setReason('')
    setErr(null)
  }, [open])
  const submit = async () => {
    if (reason.trim().length < 3) return setErr('Give a reason (at least 3 characters). It is kept in the audit log.')
    setBusy(true)
    setErr(null)
    try {
      await onDelete(reason.trim())
      setReason('')
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={`Delete ${what}?`}
      description="The record is hidden from the register and kept in the database with your reason (soft delete)."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy} data-autofocus>
            Cancel
          </Button>
          <Button variant="danger" icon="trash" loading={busy} onClick={submit}>
            Delete
          </Button>
        </>
      }
    >
      <Field label="Reason" required htmlFor="legal-delete-reason" error={err ?? undefined}>
        <Textarea id="legal-delete-reason" rows={3} value={reason} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setErr(null))} />
      </Field>
    </Modal>
  )
}

// ───────────────────────── History (immutable audit events) ─────────────────────────

const EVENT_FILTERS = [
  ['actor', 'All actors'],
  ['role', 'All roles'],
  ['outcome', 'All outcomes'],
  ['source', 'All sources'],
] as const
type EventCol = (typeof EVENT_FILTERS)[number][0]
const evValue = (e: LegalEvent, key: string): string => {
  switch (key) {
    case 'at':
      return e.at
    case 'actor':
      return e.actor ?? ''
    case 'role':
      return e.role ?? ''
    case 'event':
      return e.event
    case 'ctx':
      return e.context ?? ''
    case 'ver':
      return e.version ?? ''
    case 'outcome':
      return e.outcome ?? ''
    case 'source':
      return e.source ?? ''
    default:
      return ''
  }
}

/** Latest decision on a signed upload and whether any signed copy was approved (current Document audit callout). */
function SignedDecision({ events, docLabel }: { events: LegalEvent[]; docLabel: string }) {
  const signed = events.filter((e) => (e.event === 'Approved' || e.event === 'Rejected') && (e.context ?? '').startsWith('Signed')).sort((x, y) => y.at.localeCompare(x.at))
  const decision = signed[0]
  if (!decision) return null
  const rejected = decision.event === 'Rejected'
  const anyApproved = signed.some((e) => e.event === 'Approved')
  return (
    <Alert tone={rejected ? 'error' : 'success'} className="mx-3 mt-3" title={`Signed ${decision.version ?? ''} ${decision.event.toLowerCase()} · ${fmtDateTime(decision.at)}`}>
      {decision.note ? `${decision.actor ?? '—'}: “${decision.note}”` : `${decision.actor ?? '—'}${decision.role ? ` · ${decision.role}` : ''}`}
      {!anyApproved ? <span className="mt-1 block text-xs">No signed {docLabel} has been approved.</span> : null}
    </Alert>
  )
}

/**
 * Read-only event log: search by actor or event, filters (event, version, actor, role, outcome, source, dates), sortable
 * columns, people count, the signed approved / rejected callout and CSV export (Legal › Export).
 * Same features as the current Audit history / Document audit screens.
 */
export function EventsCard({ events, exportName, showVersions = true, initialVersion = '', title = 'History', loading = false, docLabel }: { events: LegalEvent[]; exportName: string; showVersions?: boolean; initialVersion?: string; title?: string; loading?: boolean; docLabel?: string }) {
  const a = useLegalAccess()
  const toast = useToast()
  const [text, setText] = useState('')
  const [type, setType] = useState('')
  const [version, setVersion] = useState(initialVersion)
  const [cols, setCols] = useState<Record<EventCol, string>>({ actor: '', role: '', outcome: '', source: '' })
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'at', dir: 'desc' })
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)
  const uniq = (pick: (e: LegalEvent) => string | undefined) => [...new Set(events.map(pick).filter((v): v is string => !!v && v !== '—'))].sort()
  const types = useMemo(() => uniq((e) => e.event), [events]) // eslint-disable-line react-hooks/exhaustive-deps
  const versions = useMemo(() => uniq((e) => e.version), [events]) // eslint-disable-line react-hooks/exhaustive-deps
  const colOptions = useMemo(() => Object.fromEntries(EVENT_FILTERS.map(([k]) => [k, uniq((e) => evValue(e, k))])) as Record<EventCol, string[]>, [events]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const t = text.trim().toLowerCase()
    const out = events.filter((e) => {
      const d = istDay(0, new Date(e.at).getTime())
      if (type && e.event !== type) return false
      if (version && e.version !== version) return false
      if (from && d < from) return false
      if (to && d > to) return false
      for (const [k] of EVENT_FILTERS) if (cols[k] && evValue(e, k) !== cols[k]) return false
      if (t && !`${e.actor ?? ''} ${e.event} ${e.role ?? ''} ${e.context ?? ''}`.toLowerCase().includes(t)) return false
      return true
    })
    const m = sort.dir === 'asc' ? 1 : -1
    return out.sort((x, y) => evValue(x, sort.key).localeCompare(evValue(y, sort.key), 'en-IN', { numeric: true, sensitivity: 'base' }) * m || y.at.localeCompare(x.at))
  }, [events, text, type, version, from, to, cols, sort])
  const people = useMemo(() => new Set(rows.map((e) => e.actor).filter(Boolean)).size, [rows])
  const filtered = Boolean(text || type || version || from || to || Object.values(cols).some(Boolean))
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const exportLog = () => {
    downloadCsv(
      exportName,
      ['#', 'Date and time (IST)', 'Actor', 'Role', 'Event', 'File / context', 'Note', 'Version', 'Outcome', 'Source'],
      rows.map((e, i) => [String(i + 1), fmtDateTime(e.at), e.actor ?? '', e.role ?? '', e.event, e.context ?? '', e.note ?? '', e.version ?? '', e.outcome ?? '', e.source ?? '']),
    )
    toast.success(`Exported ${rows.length} events`)
  }
  const set = (fn: () => void) => {
    fn()
    setPage(1)
  }
  const head = (label: string, key: string) => <SortButton label={label} on={sort.key === key} dir={sort.dir} onClick={() => setSort((s) => ({ key, dir: s.key === key && s.dir === 'asc' ? 'desc' : 'asc' }))} />
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title={title}
        icon="history"
        description={`${rows.length} event${rows.length === 1 ? '' : 's'} · ${people} ${people === 1 ? 'person' : 'people'} · read-only`}
        action={
          a.exportCsv ? (
            <Button size="sm" variant="secondary" icon="download" onClick={exportLog} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null
        }
      />
      {docLabel ? <SignedDecision events={events} docLabel={docLabel} /> : null}
      {/* 19.12.2026 (design system): search on the bar, the rest in Filters (same fields, same reset) */}
      <div className="flex min-w-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar">
        <span className="flex-1" />
        <SearchInput className="w-60 min-w-40 shrink" value={text} onChange={(v: string) => set(() => setText(v))} placeholder="Search actor or event" aria-label="Search by actor or event" />
        <FiltersButton
          count={[type, version, from, to, ...Object.values(cols)].filter(Boolean).length}
          onReset={() => set(() => (setType(''), setVersion(''), setFrom(''), setTo(''), setCols({ actor: '', role: '', outcome: '', source: '' })))}
        >
          <FilterField label="Event">
            <Select value={type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set(() => setType(e.target.value))} aria-label="Event">
              <option value="">All events</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </FilterField>
          {showVersions ? (
            <FilterField label="Version">
              <Select value={version} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set(() => setVersion(e.target.value))} aria-label="Version">
                <option value="">All versions</option>
                {versions.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Select>
            </FilterField>
          ) : null}
          {EVENT_FILTERS.map(([k, all]) =>
            colOptions[k].length > 1 || cols[k] ? (
              <FilterField key={k} label={all.replace('All ', '').replace(/^./, (c) => c.toUpperCase())}>
                <Select value={cols[k]} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set(() => setCols((c) => ({ ...c, [k]: e.target.value })))} aria-label={all.replace('All ', '')}>
                  <option value="">{all}</option>
                  {colOptions[k].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </Select>
              </FilterField>
            ) : null,
          )}
          <FilterField label="Date">
            <span className="flex items-center gap-1">
              <Input type="date" className="min-w-0 flex-1" value={from} max={to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(() => setFrom(e.target.value))} aria-label="From date" />
              <span className="text-muted">–</span>
              <Input type="date" className="min-w-0 flex-1" value={to} min={from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(() => setTo(e.target.value))} aria-label="To date" />
            </span>
          </FilterField>
        </FiltersButton>
      </div>
      <DataTable
        loading={loading}
        rows={pageRows}
        rowKey={(e: LegalEvent) => e.eventId}
        minWidth={980}
        empty={<EmptyState icon="history" title={filtered ? 'No matching events' : 'No events yet'} description={filtered ? 'Try another search or filter.' : 'Views, downloads, uploads, shares and decisions show up here.'} />}
        columns={[
          { key: 'at', header: head('When (IST)', 'at'), cell: (e: LegalEvent) => <span className="whitespace-nowrap tabular-nums">{fmtDateTime(e.at)}</span> },
          {
            key: 'actor',
            header: head('Actor', 'actor'),
            cell: (e: LegalEvent) => (
              <span className="block">
                <span className="block text-ink">{e.actor || '—'}</span>
                <span className="block text-caption text-muted">{e.role}</span>
              </span>
            ),
          },
          { key: 'event', header: head('Event', 'event'), cell: (e: LegalEvent) => <span className="whitespace-nowrap font-medium text-ink">{e.event}</span> },
          {
            key: 'ctx',
            header: head('File / context', 'ctx'),
            cell: (e: LegalEvent) => (
              <span className="block max-w-[22rem]">
                <span className="block truncate" title={e.context}>
                  {e.context || '—'}
                </span>
                {e.note ? (
                  <span className="block truncate text-caption text-muted" title={e.note}>
                    “{e.note}”
                  </span>
                ) : null}
              </span>
            ),
          },
          ...(showVersions ? [{ key: 'ver', header: head('Version', 'ver'), cell: (e: LegalEvent) => <span className="tabular-nums">{e.version || '—'}</span> }] : []),
          { key: 'out', header: head('Outcome', 'outcome'), cell: (e: LegalEvent) => (e.outcome ? <Badge tone={OUTCOME_TONE[e.outcome] ?? STATUS_TONE[e.outcome] ?? 'neutral'}>{e.outcome}</Badge> : '—') },
          { key: 'src', header: head('Source', 'source'), cell: (e: LegalEvent) => <span className="whitespace-nowrap text-muted">{e.source ?? '—'}</span> },
        ]}
      />
      {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} /> : null}
      <p className="border-t border-line px-4 py-2 text-caption text-muted">Events cannot be edited or deleted. Sharing recipients and review reasons stay attached to each event.</p>
    </Card>
  )
}

function SortButton({ label, on, dir, onClick }: { label: string; on: boolean; dir: 'asc' | 'desc'; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-1 tracking-[inherit] whitespace-nowrap uppercase hover:text-brand-900" aria-label={`Sort by ${label.toLowerCase()}`}>
      {label}
      <Icon name={on ? 'chevronDown' : 'chevronsUpDown'} size={12} className={on && dir === 'asc' ? 'rotate-180' : on ? '' : 'opacity-50'} />
    </button>
  )
}
