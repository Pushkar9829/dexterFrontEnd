// Support tickets (v2): types, labels and API helpers shared by the list (TicketsPage) and the record (TicketRecord).
// Backend: /support (backend/src/modules/support). Desk = Super Admin / Admin / Sub-Admin.
import { useState } from 'react'
import { api, get, uploadFile } from '@/lib/api'
import { errMsg } from '@/data/bizApi'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtSize, todayIso } from '@/lib/format'

export const STATUSES = ['Open', 'In Progress', 'Waiting on user', 'Resolved', 'Closed'] as const
export type TicketStatus = (typeof STATUSES)[number]
export const CATEGORIES = [
  'Operations & CBR',
  'Account Mapping',
  'Settlement & Payout',
  'ATM Terminal Error',
  'KYC & Verification',
  'General Support',
] as const
export const PRIORITIES = ['High', 'Medium', 'Low'] as const
export type TicketPriority = (typeof PRIORITIES)[number]
export const SLA_LABEL: Record<TicketPriority, string> = { High: 'High (4h SLA)', Medium: 'Medium (24h SLA)', Low: 'Low (48h SLA)' }

export const PRIORITY_TONE: Record<TicketPriority, string> = { High: 'danger', Medium: 'warning', Low: 'neutral' }

export type Person = { userId: string; name: string; role?: string; email?: string; employeeId?: string; franchiseId?: string }
export type Attachment = {
  fileId: string
  name: string
  size: number
  mimeType: string
  uploadedBy: string
  uploadedByName: string
  at: string
  internal: boolean
  commentId?: string
}
export type Comment = {
  commentId: string
  authorId: string
  authorName: string
  authorRole: string
  staff: boolean
  text: string
  internal: boolean
  at: string
  attachments: string[]
}
export type HistoryEntry = {
  at: string
  byId: string
  byName: string
  action: string
  from?: string
  to?: string
  note?: string
  internal: boolean
}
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
export type TicketPage = {
  items: Ticket[]
  page: number
  limit: number
  total: number
  pages: number
  counts: Record<TicketStatus, number>
}
export type Meta = {
  statuses: TicketStatus[]
  categories: string[]
  priorities: { value: TicketPriority; slaHours: number }[]
  reopenWindowDays: number
  isDesk: boolean
  agents: Person[]
}

export const message = (e: unknown) => errMsg(e)
export const enc = encodeURIComponent

export function useMeta() {
  return useApi(() => get<Meta>('/support/meta'), [])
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
  await saveResponse(res, `support-tickets-${todayIso()}.csv`)
}

export type Uploaded = { fileId: string; name: string; size: number }

/**
 * Attach files (PDF / JPG / PNG, uploaded at once through POST /files, purpose support-ticket). The parent keeps the
 * list; the ticket call sends their file ids.
 */
export function AttachmentPicker({
  value,
  onChange,
  onBusy,
  disabled,
}: {
  value: Uploaded[]
  onChange: (next: Uploaded[]) => void
  onBusy?: (busy: boolean) => void
  disabled?: boolean
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const pick = async (files: File[]) => {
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
      {value.map((f) => (
        <FileRow
          key={f.fileId}
          name={f.name}
          size={f.size}
          disabled={disabled}
          onRemove={() => onChange(value.filter((x) => x.fileId !== f.fileId))}
        />
      ))}
      <FileDrop multiple accept=".pdf,.jpg,.jpeg,.png" busy={busy} disabled={disabled} onFiles={(files) => void pick(files)} />
    </div>
  )
}

export const fileSize = fmtSize
