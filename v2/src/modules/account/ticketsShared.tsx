// Support tickets (v2): types, labels and API helpers shared by the list (TicketsPage) and the record (TicketRecord).
// Backend: /support (backend/src/modules/support). Desk = Super Admin / Admin / Sub-Admin.
import { useState } from 'react'
import { api, get, uploadFile } from '@/lib/api'
import { errMsg } from '@/data/bizApi'
import { Icon } from '~/ds/icons'
import { Badge } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'

export const STATUSES = ['Open', 'In Progress', 'Waiting on user', 'Resolved', 'Closed'] as const
export type TicketStatus = (typeof STATUSES)[number]
export const CATEGORIES = ['Operations & CBR', 'Account Mapping', 'Settlement & Payout', 'ATM Terminal Error', 'KYC & Verification', 'General Support'] as const
export const PRIORITIES = ['High', 'Medium', 'Low'] as const
export type TicketPriority = (typeof PRIORITIES)[number]
export const SLA_LABEL: Record<TicketPriority, string> = { High: 'High (4h SLA)', Medium: 'Medium (24h SLA)', Low: 'Low (48h SLA)' }

export const STATUS_TONE: Record<TicketStatus, string> = { Open: 'info', 'In Progress': 'warning', 'Waiting on user': 'violet', Resolved: 'success', Closed: 'neutral' }
export const PRIORITY_TONE: Record<TicketPriority, string> = { High: 'danger', Medium: 'warning', Low: 'neutral' }

export type Person = { userId: string; name: string; role?: string; email?: string; employeeId?: string; franchiseId?: string }
export type Attachment = { fileId: string; name: string; size: number; mimeType: string; uploadedBy: string; uploadedByName: string; at: string; internal: boolean; commentId?: string }
export type Comment = { commentId: string; authorId: string; authorName: string; authorRole: string; staff: boolean; text: string; internal: boolean; at: string; attachments: string[] }
export type HistoryEntry = { at: string; byId: string; byName: string; action: string; from?: string; to?: string; note?: string; internal: boolean }
export type Ticket = {
  ticketNo: string
  subject: string
  category: string
  priority: TicketPriority
  description: string
  status: TicketStatus
  raisedBy: Person
  contactName: string
  employeeCode: string
  assignedTo?: Person | null
  comments: Comment[]
  attachments: Attachment[]
  history: HistoryEntry[]
  replyCount: number
  dueAt: string
  firstResponseAt?: string
  resolvedAt?: string
  closedAt?: string
  reopenCount: number
  lastActivityAt: string
  createdAt: string
  updatedAt: string
  overdue?: boolean
  reopenUntil?: string | null
  can?: { comment: boolean; internalNote: boolean; assign: boolean; changeStatus: boolean; close: boolean; reopen: boolean }
}
export type TicketPage = { items: Ticket[]; page: number; limit: number; total: number; pages: number; counts: Record<TicketStatus, number> }
export type Meta = { statuses: TicketStatus[]; categories: string[]; priorities: { value: TicketPriority; slaHours: number }[]; reopenWindowDays: number; isDesk: boolean; agents: Person[] }

export const message = (e: unknown) => errMsg(e)
export const enc = encodeURIComponent

export function useMeta() {
  return useApi(() => get<Meta>('/support/meta'), [])
}

export function ToneBadge({ map, value }: { map: Record<string, string>; value?: string }) {
  if (!value) return <span className="text-subtle">—</span>
  return (
    <Badge tone={map[value] ?? 'neutral'} dot>
      {value}
    </Badge>
  )
}

/** Save a blob response as a file. */
async function saveResponse(res: Response, fallback: string) {
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error?.message ?? `Download failed (${res.status})`)
  }
  const blob = await res.blob()
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? fallback
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Download a ticket attachment through the ticket's own access check. */
export async function downloadAttachment(ticketNo: string, a: Pick<Attachment, 'fileId' | 'name'>) {
  const res = await api<Response>(`/support/tickets/${enc(ticketNo)}/attachments/${enc(a.fileId)}`, { raw: true })
  await saveResponse(res, a.name)
}

/** Desk CSV export with the list filters (GET /support/tickets/export.csv). */
export async function exportTickets(query: Record<string, string>) {
  const res = await api<Response>('/support/tickets/export.csv', { raw: true, query })
  await saveResponse(res, `support-tickets-${new Date().toISOString().slice(0, 10)}.csv`)
}

export type Uploaded = { fileId: string; name: string; size: number }

/**
 * Attach files (PDF / JPG / PNG, uploaded at once through POST /files, purpose support-ticket). The parent keeps the
 * list; the ticket call sends their file ids.
 */
export function AttachmentPicker({ value, onChange, onBusy, disabled }: { value: Uploaded[]; onChange: (next: Uploaded[]) => void; onBusy?: (busy: boolean) => void; disabled?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (!files.length) return
    if (value.length + files.length > 10) return void toast.error('Up to 10 attachments')
    setBusy(true)
    onBusy?.(true)
    const added: Uploaded[] = []
    try {
      for (const f of files) {
        const r = await uploadFile(f, { purpose: 'support-ticket' })
        added.push({ fileId: r.fileId, name: r.name, size: r.size })
      }
    } catch (x) {
      toast.error('Could not upload the file', message(x))
    } finally {
      if (added.length) onChange([...value, ...added])
      setBusy(false)
      onBusy?.(false)
    }
  }
  return (
    <div className="space-y-1.5">
      {value.length ? (
        <ul className="space-y-1">
          {value.map((f) => (
            <li key={f.fileId} className="flex items-center gap-2 rounded-md border border-line px-2 py-1 text-[12px]">
              <Icon name="file" size={14} />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-muted">{fileSize(f.size)}</span>
              <button type="button" className="text-muted hover:text-danger-700" aria-label={`Remove ${f.name}`} onClick={() => onChange(value.filter((x) => x.fileId !== f.fileId))} disabled={disabled}>
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className={`inline-flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-brand-700 hover:underline ${busy || disabled ? 'pointer-events-none opacity-60' : ''}`}>
        <Icon name="plus" size={14} />
        {busy ? 'Uploading…' : 'Attach files'}
        <input type="file" className="sr-only" multiple accept=".pdf,.jpg,.jpeg,.png" onChange={pick} disabled={busy || disabled} />
      </label>
      <span className="ml-2 text-[11px] text-muted">PDF, JPG or PNG</span>
    </div>
  )
}

export const fileSize = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
