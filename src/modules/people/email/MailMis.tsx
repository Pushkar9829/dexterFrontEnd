import { useSearchParams } from 'react-router-dom'
import { fetchAll } from '@/data/opsApi'
import { get } from '@/lib/api'
import { fmtDateTime } from '@/lib/dates'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, DetailList, Modal } from '@/ds/ui'
import { countOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, joined, percent, type MisColumn } from '@/modules/reports/MisReport'
import { MAIL_PRIORITY_TONE, snippet, type Mail } from './mailTypes'

// MIS & Reports › Email tracker (client 23.12.2026): every message of the signed-in user's mailbox, all folders, with all
// its recorded fields. View only: a message opens in a popup from the rows already read, because GET /mail/:id would mark
// it as read.

const folderOf = (m: Mail) =>
  m.archived ? 'Archived' : m.sendState === 'Scheduled' ? 'Scheduled' : { inbox: 'Inbox', sent: 'Sent', drafts: 'Drafts' }[m.folder]
const sender = (m: Mail) => m.fromName || m.fromEmail
const yesNo = (v?: boolean) => (v ? 'Yes' : 'No')
const plain = (body: string) =>
  /<[a-z][\s\S]*>/i.test(body)
    ? body
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
    : body

const COLUMNS: MisColumn<Mail>[] = [
  { header: 'Date', text: (m) => at(m.at) },
  { header: 'Folder', text: folderOf },
  { header: 'From', text: (m) => (m.fromName ? `${m.fromName} <${m.fromEmail}>` : m.fromEmail), wide: true },
  { header: 'To', text: (m) => joined(m.to), wide: true },
  { header: 'Subject', id: true, text: (m) => m.subject || '(no subject)', wide: true },
  { header: 'Message', text: (m) => snippet(m.body, 400), wide: true },
  { header: 'Status', text: (m) => m.status, cell: (m) => <StatusBadge value={m.status} /> },
  { header: 'Priority', text: (m) => m.priority, cell: (m) => <Badge tone={MAIL_PRIORITY_TONE[m.priority]}>{m.priority}</Badge> },
  { header: 'Department', text: (m) => m.department },
  { header: 'Linked record', text: (m) => (m.link ? `${m.link.refId} (${m.link.module})` : '') },
  { header: 'Assigned to', text: (m) => m.assignedToName ?? '' },
  { header: 'Read', text: (m) => yesNo(m.read) },
  { header: 'Follow-up', text: (m) => (m.followUp ? at(m.followUpAt) || 'Yes' : 'No') },
  { header: 'Starred', text: (m) => yesNo(m.starred) },
  { header: 'Attachments', text: (m) => joined(m.attachments?.map((a) => a.name)), wide: true },
  { header: 'Cc', text: (m) => joined(m.cc), wide: true },
  { header: 'Bcc', text: (m) => joined(m.bcc), wide: true },
  { header: 'Scheduled for', text: (m) => at(m.scheduledAt) },
  { header: 'Reply to', text: (m) => m.replyTo ?? '' },
  { header: 'Message ID', text: (m) => m.mailId },
  { header: 'Conversation ID', text: (m) => m.threadId },
]

/** Every folder once: GET /mail lists one folder at a time and leaves archived mail out of the others. */
const loadAll = async () => {
  const lists = await Promise.all(['inbox', 'sent', 'drafts', 'archived'].map((folder) => fetchAll<Mail>('/mail', { folder, sort: '-at' })))
  return [...new Map(lists.flat().map((m) => [m.mailId, m])).values()].sort((a, b) => b.at.localeCompare(a.at))
}

export default function MailMis() {
  const allow = useCanIn('Email')
  const load = useApi(loadAll, [])
  const [params, setParams] = useSearchParams()
  const show = (id: string) =>
    setParams((prev) => {
      const q = new URLSearchParams(prev)
      if (id) q.set('m', id)
      else q.delete('m')
      return q
    })
  const mail = load.data?.find((m) => m.mailId === params.get('m'))
  return (
    <>
      <MisReport
        title="Email tracker"
        info="Every message of your mailbox, all folders, with its status, priority, linked record and follow-up. View only: opening a message here does not mark it as read."
        file="email-tracker"
        noun={['message', 'messages']}
        load={load}
        columns={COLUMNS}
        canExport={allow('Export')}
        rowKey={(m) => m.mailId}
        onOpen={(m) => show(m.mailId)}
        date={(m) => m.at}
        dateLabel="Date"
        search={(m) => [m.subject, m.fromName, m.fromEmail, joined(m.to), m.link?.refId, m.body]}
        searchHint="Search mail"
        filters={[
          { key: 'folder', label: 'Folder', any: 'All folders', of: folderOf, bar: true },
          { key: 'status', label: 'Status', any: 'Any status', of: (m) => m.status },
          { key: 'priority', label: 'Priority', any: 'Any priority', of: (m) => m.priority },
          { key: 'department', label: 'Department', any: 'Any department', of: (m) => m.department },
          { key: 'from_name', label: 'Sender', any: 'Anyone', of: sender },
          { key: 'module', label: 'Linked record type', any: 'Any', of: (m) => m.link?.module },
          { key: 'read', label: 'Read', any: 'All', of: (m) => (m.read ? 'Read' : 'Unread') },
          { key: 'followUp', label: 'Follow-up', any: 'All', of: (m) => (m.followUp ? 'Flagged' : 'Not flagged') },
          { key: 'att', label: 'Attachments', any: 'All', of: (m) => (m.attachments?.length ? 'With attachments' : 'Without') },
        ]}
        facts={(rows) => {
          const received = rows.filter((m) => m.folder === 'inbox')
          const done = received.filter((m) => m.status === 'Resolved').length
          return [
            { label: 'Messages', value: count(rows.length), icon: 'mail' },
            { label: 'Received', value: count(received.length), icon: 'inbox' },
            { label: 'Sent', value: countOf(rows, (m) => m.folder === 'sent' && m.sendState !== 'Scheduled'), icon: 'send' },
            { label: 'Unread', value: countOf(received, (m) => !m.read), icon: 'alertCircle', tone: 'warning' },
            { label: 'Resolved', value: `${percent(done, received.length)}%`, icon: 'checkCircle', hint: `${count(done)} of the received` },
            { label: 'Follow-ups', value: countOf(rows, (m) => m.followUp), icon: 'clock' },
            { label: 'Linked to a record', value: countOf(rows, (m) => m.link?.refId), icon: 'layers' },
            { label: 'With attachments', value: countOf(rows, (m) => m.attachments?.length), icon: 'file' },
          ]
        }}
        groups={[
          { title: 'By folder', icon: 'inbox', by: folderOf, pick: 'folder' },
          { title: 'By status', icon: 'listChecks', by: (m) => m.status, pick: 'status' },
          { title: 'By department', icon: 'building', by: (m) => m.department, pick: 'department' },
          { title: 'By priority', icon: 'alertCircle', by: (m) => m.priority, pick: 'priority' },
          { title: 'By sender', icon: 'users', by: sender, pick: 'from_name' },
          { title: 'By linked record type', icon: 'layers', by: (m) => m.link?.module, pick: 'module' },
          { title: 'Assigned to', icon: 'user', by: (m) => m.assignedToName },
        ]}
      />
      <Modal
        open={!!mail}
        title={mail?.subject || '(no subject)'}
        description={mail?.mailId}
        icon="mail"
        size="2xl"
        onClose={() => show('')}
      >
        {mail ? <Message key={mail.mailId} m={mail} /> : null}
      </Modal>
    </>
  )
}

function Message({ m }: { m: Mail }) {
  const thread = useApi(
    () =>
      m.threadId
        ? get<{ items: Mail[] }>(`/mail/threads/${encodeURIComponent(m.threadId)}`).then((r) => r.items)
        : Promise.resolve([] as Mail[]),
    [m.threadId],
  )
  const others = (thread.data ?? []).filter((x) => x.mailId !== m.mailId)
  return (
    <div className="grid gap-4">
      <p className="rounded-lg border border-line bg-paper p-4 text-body leading-6 whitespace-pre-wrap text-ink">{plain(m.body) || '—'}</p>
      <DetailList
        className="rounded-lg border border-line"
        items={COLUMNS.filter((c) => c.header !== 'Message').map((c) => ({ label: c.header, value: c.text(m) }))}
      />
      {others.length ? (
        <section className="rounded-lg border border-line">
          <h3 className="border-b border-line px-4 py-2 text-body font-semibold text-ink">Conversation ({others.length})</h3>
          <ul className="divide-y divide-line">
            {others.map((x) => (
              <li key={x.mailId} className="px-4 py-2 text-body">
                <span className="flex justify-between gap-3">
                  <span className="font-medium text-ink">{sender(x)}</span>
                  <span className="shrink-0 text-label text-muted tabular-nums">{fmtDateTime(x.at)}</span>
                </span>
                <span className="mt-1 block whitespace-pre-wrap text-ink-soft">{plain(x.body)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
