// Internal mailbox (backend /mail): types and labels shared by the mailbox list and the message record.
export type Folder = 'inbox' | 'sent' | 'drafts' | 'starred' | 'archived' | 'scheduled'
export type MailStatus = 'Open' | 'Pending' | 'Resolved'
export type MailPriority = 'High' | 'Medium' | 'Normal' | 'Low'
export type Mail = {
  mailId: string
  folder: 'inbox' | 'sent' | 'drafts'
  threadId: string
  fromName: string
  fromEmail: string
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  body: string
  at: string
  read: boolean
  starred: boolean
  archived: boolean
  priority: MailPriority
  department: string
  status: MailStatus
  attachments: { fileId?: string; name: string; size: number }[]
  sendState?: 'Sent' | 'Scheduled'
  scheduledAt?: string
  replyTo?: string
  link?: { module: string; refId: string }
  /** The current user's follow-up flag on their copy (server). */
  followUp?: boolean
  followUpAt?: string
  /** Explicit assignee (shared by every copy of the message). */
  assignedTo?: string
  assignedToName?: string
}

export const FOLDERS: { value: Folder; label: string; path: string }[] = [
  { value: 'inbox', label: 'Inbox', path: '/email/inbox' },
  { value: 'starred', label: 'Starred', path: '/email/inbox?folder=starred' },
  { value: 'sent', label: 'Sent', path: '/email/sent' },
  { value: 'scheduled', label: 'Scheduled', path: '/email/sent?folder=scheduled' },
  { value: 'drafts', label: 'Drafts', path: '/email/drafts' },
  { value: 'archived', label: 'Archived', path: '/email/inbox?folder=archived' },
]
export const MAIL_STATUSES: MailStatus[] = ['Open', 'Pending', 'Resolved']
export const MAIL_PRIORITIES: MailPriority[] = ['High', 'Medium', 'Normal', 'Low']
export const MAIL_DEPTS = ['Support', 'Finance', 'Legal', 'Verification', 'Projects', 'Sales']
export const MAIL_STATUS_TONE: Record<MailStatus, string> = { Open: 'info', Pending: 'warning', Resolved: 'success' }
export const MAIL_PRIORITY_TONE: Record<MailPriority, string> = { High: 'danger', Medium: 'warning', Normal: 'neutral', Low: 'neutral' }
/** Case tracker / record link: open the case email timeline. */
export const caseHref = (refId: string) => `/email/case/${encodeURIComponent(refId)}`
/** The v2 composer (mailbox + compose dialog) takes ?reply= / ?replyAll= / ?forward= / ?draft= with server mail ids, and ?tracker= / ?to= / ?subject= (current app links). */
export const composeHref = (mode?: 'reply' | 'replyAll' | 'forward' | 'draft', id?: string, extra?: Record<string, string>) => {
  const q = new URLSearchParams(extra)
  if (mode && id) q.set(mode, id)
  const s = q.toString()
  return s ? `/email/inbox/compose?${s}` : '/email/inbox/compose'
}
/** Folder URL that opens a mail in place (?m=). */
export const mailHref = (m: Pick<Mail, 'mailId' | 'folder'>) => `/email/${m.folder}?m=${encodeURIComponent(m.mailId)}`
/** Tracker type of a linked record id (ATM- complaints / cases, FIN- finance, LEG- legal), as the current filter. */
export const TRACKER_TYPES = [
  { value: 'ATM', label: 'ATM (complaints / cases)' },
  { value: 'FIN', label: 'FIN (finance)' },
  { value: 'LEG', label: 'LEG (legal)' },
]
/** Server record ids are not all prefixed ATM-/FIN-/LEG- (complaints are CMP-…), so the module name counts too. */
export function trackerType(link?: { module?: string; refId: string }) {
  if (!link?.refId) return ''
  const id = link.refId.toUpperCase()
  const mod = (link.module ?? '').toLowerCase()
  if (id.startsWith('FIN') || /financ|payment|payout/.test(mod)) return 'FIN'
  if (id.startsWith('LEG') || /legal/.test(mod)) return 'LEG'
  if (id.startsWith('ATM') || id.startsWith('CMP') || /complaint|case|atm|site/.test(mod)) return 'ATM'
  return ''
}
export const snippet = (body: string, n = 120) => {
  const t = body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n)}…` : t
}
