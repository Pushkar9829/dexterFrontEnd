// Finance registers: shared types and helpers. Every register is the same backend engine
// (/finance/<key>: list with counts, record, create, patch, submit, approve, reject, correct, delete, versions),
// so one list page and one record page serve them all from a config (registers.tsx).
import { api, get } from '@/lib/api'
import { getSession } from '@/lib/auth'

export const FIN_STATUSES = ['Draft', 'Submitted', 'Verified', 'Approved', 'Rejected'] as const
/** Registers with Finance verification before the Admin approval (SD, CLF, GST invoices). */
export const TWO_STAGE = ['security-deposits', 'clf', 'gst-invoices']
export const isTwoStage = (key: string) => TWO_STAGE.includes(key)
/** Statuses a register uses (single-stage registers never have Verified). */
export const statusesOf = (key: string) => FIN_STATUSES.filter((s) => s !== 'Verified' || isTwoStage(key))
export type FinStatus = (typeof FIN_STATUSES)[number]

export type Override = { value: number; computed: number | null; reason: string; by?: string; byName?: string; at?: string }
export type Trail = { at: string; by?: string; byName?: string; action: string; note?: string }
export type FinRec = {
  recordId: string
  module: string
  status: FinStatus
  data: Record<string, any>
  siteId?: string
  atmId?: string
  frId?: string
  version: number
  locked?: boolean
  correctionReason?: string
  correctedBy?: string
  ext?: Record<string, any>
  /** Server-calculated fields a person replaced: the value used, the calculated value, reason, who / when. */
  overrides?: Record<string, Override>
  createdBy?: string
  createdByName?: string
  submittedBy?: string
  verifiedBy?: string
  verifiedByName?: string
  verifiedAt?: string
  approvedBy?: string
  approvedByName?: string
  approvedAt?: string
  rejectedBy?: string
  rejectReason?: string
  trail?: Trail[]
  createdAt?: string
  updatedAt?: string
}
export type FinPage = { items: FinRec[]; total: number; page: number; limit: number; pages: number; counts: Record<FinStatus, number> }
export type Versions = { recordId: string; current: { version: number; status: FinStatus; data: Record<string, any> }; versions: { version: number; data: Record<string, any>; status: FinStatus; approvedBy?: string; approvedAt?: string; replacedAt: string; replacedBy: string; reason: string }[]; trail: Trail[] }

/** Engine status → words people use (the backend values stay in the URL). */
export const STATUS: Record<FinStatus, { label: string; tone: string }> = {
  Draft: { label: 'Draft', tone: 'neutral' },
  Submitted: { label: 'Waiting for approval', tone: 'warning' },
  Verified: { label: 'Pending at Admin', tone: 'info' },
  Approved: { label: 'Approved', tone: 'success' },
  Rejected: { label: 'Rejected', tone: 'danger' },
}

/** Status words for a register: two-stage registers say where the record waits. */
export const statusLabel = (status: FinStatus, key: string) => (isTwoStage(key) && status === 'Submitted' ? 'Pending at Finance' : STATUS[status].label)

/** Sentence-case a label but keep acronyms ("CLF payment", "GST invoice", "TDS compliance record"). */
export const sentence = (s: string) => s.split(' ').map((w, i) => (/^[A-Z0-9/&-]{2,}$/.test(w) ? w : i === 0 ? w.toLowerCase() : w.toLowerCase())).join(' ')

/** Read a dotted path ("settlementNew.bankName"). */
export function getPath(obj: Record<string, any> | undefined, path: string): any {
  return path.split('.').reduce<any>((o, k) => (o == null ? undefined : o[k]), obj)
}
/** Immutable set of a dotted path. */
export function setPath<T extends Record<string, any>>(obj: T, path: string, value: unknown): T {
  const [head, ...rest] = path.split('.')
  if (!rest.length) return { ...obj, [head]: value }
  return { ...obj, [head]: setPath((obj?.[head] as Record<string, any>) ?? {}, rest.join('.'), value) }
}

/** ₹ with Indian grouping from paise (keeps paise when present). */
export const inr = (p: unknown) => {
  if (p === undefined || p === null || p === '') return '—'
  const n = Number(p) / 100
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`
}
/** "2026-10-03" → "03 Oct 2026" (dates are calendar dates: no time-zone shift). */
export const day = (iso: unknown) => {
  if (!iso || typeof iso !== 'string') return '—'
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!m) return iso
  const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]
  return `${m[3]} ${mon} ${m[1]}`
}
/** "2026-09" → "Sep 2026". */
export const monthLabel = (ym: unknown) => {
  if (!ym || typeof ym !== 'string' || !/^\d{4}-\d{2}$/.test(ym)) return (ym as string) || '—'
  return day(`${ym}-01`).slice(3)
}
export const todayIso = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)

/** Financial years around today, "2026-27" style (no hard-coded list). */
export function fyOptions(back = 3, ahead = 1) {
  const d = new Date(Date.now() + 5.5 * 3600_000)
  const start = d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1
  const out: string[] = []
  for (let y = start + ahead; y >= start - back; y--) out.push(`${y}-${String((y + 1) % 100).padStart(2, '0')}`)
  return out
}

/** Load every page of a register list (for CSV export). */
export async function fetchAllPages(key: string, query: Record<string, string | number | undefined>) {
  const out: FinRec[] = []
  for (let page = 1; page < 100; page++) {
    const r = await get<FinPage>(`/finance/${key}`, { ...query, page, limit: 200 })
    out.push(...r.items)
    if (page >= r.pages) break
  }
  return out
}

/** Open a stored file (presigned link when the storage gives one, else an authenticated download). */
/** Save a stored file to the computer (View Documents › Download). */
export async function downloadStored(fileId: string, name?: string) {
  const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
  if (!res.ok) throw new Error('Could not download the file')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name || fileId
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function openFile(fileId: string) {
  const r = await get<{ url: string; direct: boolean }>(`/files/${encodeURIComponent(fileId)}/url`)
  if (r.direct) {
    window.open(r.url, '_blank', 'noopener')
    return
  }
  const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
  if (!res.ok) throw new Error('Could not open the file')
  const url = URL.createObjectURL(await res.blob())
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Maker-checker: the creator / submitter / corrector of a record cannot approve or reject it (the server refuses too). */
export function isMaker(r: FinRec) {
  const me = getSession()?.userId
  return !!me && [r.createdBy, r.submittedBy, r.correctedBy].includes(me)
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

/** Current financial year ("2026-27"). */
export const currentFy = () => fyOptions(0, 0)[0]
/** Legacy short financial years ("26-27") are still stored; compare and filter on the long form. */
export const fyLong = (v: unknown) => {
  const s = String(v ?? '')
  const m = /^(\d{2})-(\d{2})$/.exec(s)
  return m ? `20${m[1]}-${m[2]}` : s
}
export const fyShort = (v: unknown) => {
  const s = String(v ?? '')
  const m = /^\d{2}(\d{2})-(\d{2})$/.exec(s)
  return m ? `${m[1]}-${m[2]}` : s
}
export const sameFy = (a: unknown, b: unknown) => !!a && !!b && fyLong(a) === fyLong(b)

/** pct% of paise, half-up to the paisa: the server's pctOf (payout/common.ts), exact integer maths. */
export function pctOf(p: number, pct: number): number {
  const n = BigInt(Math.round(p || 0)) * BigInt(Math.round((pct || 0) * 100))
  const neg = n < 0n
  const a = neg ? -n : n
  const q = (a + 5000n) / 10000n
  return Number(neg ? -q : q)
}

/** The engine deletes only drafts that were never submitted (DELETE /finance/<key>/:id). */
export const isDeletable = (r: FinRec) => r.status === 'Draft' && r.version === 1 && !r.submittedBy
