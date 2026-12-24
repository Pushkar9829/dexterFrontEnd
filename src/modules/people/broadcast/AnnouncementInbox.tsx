// Announcements sent to a person of an SMF / MF / franchise (GET /broadcasts/inbox): read, open the attachment, and
// acknowledge when Dexter asked for it. Creating and approving announcements stays with Dexter.
import { useState } from 'react'
import { Alert, Badge, Button, DetailList, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { get, post } from '@/lib/api'
import { fmtDateTime } from '@/lib/dates'
import { useApi } from '@/lib/useApi'
import { ClientList, type Col } from '@/modules/admin/shared'
import { downloadFileById, errMsg } from '../lib'
import { B_PRIORITIES, B_PRIORITY_TONE, type Broadcast } from './broadcastTypes'

type Received = Broadcast & { readAt?: string; ackAt?: string; deliveredAt: string }
const state = (b: Received) => (b.ackAt ? 'Acknowledged' : b.ackRequired ? 'To acknowledge' : b.readAt ? 'Read' : 'New')
const TONE = { Acknowledged: 'green', 'To acknowledge': 'amber', Read: 'neutral', New: 'blue' } as const

export default function AnnouncementInbox() {
  const toast = useToast()
  const q = useApi(() => get<{ items: Received[] }>('/broadcasts/inbox'))
  const [open, setOpen] = useState<Received | null>(null)
  const [busy, setBusy] = useState(false)
  const url = (b: Received, step: 'read' | 'ack') => `/broadcasts/${encodeURIComponent(b.broadcastId)}/${step}`
  const show = (b: Received) => {
    setOpen(b)
    if (!b.readAt)
      post(url(b, 'read'))
        .then(q.reload)
        .catch(() => undefined) // it stays "New" and is marked the next time it is opened
  }
  const acknowledge = async (b: Received) => {
    setBusy(true)
    try {
      await post(url(b, 'ack'))
      toast.success('Announcement acknowledged')
      setOpen(null)
      q.reload()
    } catch (e) {
      toast.error('Could not acknowledge', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const openFile = async (b: Received) => {
    try {
      await downloadFileById(b.attachment!.fileId!, b.attachment!.name)
    } catch (e) {
      toast.error('Could not open the attachment', errMsg(e))
    }
  }
  const columns: Col<Received>[] = [
    {
      key: 'title',
      header: 'Announcement',
      cell: (b) => (
        <span className="block max-w-[24rem]">
          <span className={`block truncate text-ink ${b.readAt ? '' : 'font-semibold'}`}>{b.title}</span>
          <span className="block truncate text-label text-muted">
            {b.broadcastId} · {b.type}
          </span>
        </span>
      ),
      csv: (b) => b.title,
    },
    {
      key: 'priority',
      header: 'Priority',
      cell: (b) => <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge>,
      csv: (b) => b.priority,
    },
    { key: 'status', header: 'Status', cell: (b) => <Badge tone={TONE[state(b)]}>{state(b)}</Badge>, csv: state },
    {
      key: 'at',
      header: 'Received',
      cell: (b) => <span className="whitespace-nowrap tabular-nums">{fmtDateTime(b.deliveredAt)}</span>,
      csv: (b) => fmtDateTime(b.deliveredAt),
    },
  ]
  return (
    <>
      <ClientList
        title="Announcements"
        noun={['announcement', 'announcements']}
        rows={q.data?.items ?? null}
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        rowKey={(b) => b.broadcastId}
        onRowClick={show}
        columns={columns}
        search={(b) => `${b.title} ${b.broadcastId} ${b.type} ${b.message}`}
        searchPlaceholder="Search title, text or ID"
        filters={[
          { key: 'priority', label: 'Priority', options: B_PRIORITIES, get: (b) => b.priority },
          { key: 'status', label: 'Status', options: Object.keys(TONE), get: state },
        ]}
        dateOf={(b) => b.deliveredAt}
        exportName="announcements"
        emptyTitle="No announcements"
        emptyText="Announcements from Dexter are listed here."
        minWidth={720}
        crisp={{ columnsKey: 'announcement-inbox' }}
      />
      {open ? (
        <Modal
          title={open.title}
          description={`${open.type} · ${fmtDateTime(open.deliveredAt)}`}
          onClose={() => setOpen(null)}
          size="lg"
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(null)}>
                Close
              </Button>
              {open.ackRequired && !open.ackAt ? (
                <Button icon="check" loading={busy} onClick={() => acknowledge(open)}>
                  Acknowledge
                </Button>
              ) : null}
            </>
          }
        >
          {open.ackRequired && !open.ackAt ? (
            <Alert tone="warning" className="mb-3">
              Dexter asks you to acknowledge this announcement.
            </Alert>
          ) : null}
          <p className="whitespace-pre-wrap text-body text-ink">{open.message}</p>
          {open.attachment?.fileId ? (
            <Button className="mt-3" size="sm" variant="secondary" icon="download" onClick={() => openFile(open)}>
              {open.attachment.name}
            </Button>
          ) : null}
          {open.ackAt ? <DetailList className="mt-4" items={[{ label: 'Acknowledged', value: fmtDateTime(open.ackAt) }]} /> : null}
        </Modal>
      ) : null}
    </>
  )
}
