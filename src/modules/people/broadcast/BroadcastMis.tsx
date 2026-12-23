import { useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { fetchAll } from '@/data/opsApi'
import { get } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { fmtDay } from '@/lib/format'
import { Panel } from '@/ds/Panel'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, DetailList, Modal, Select } from '@/ds/ui'
import { RankBars } from '@/modules/reports/charts'
import { countOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, TwoLines, addUp, at, count, joined, percent, type MisColumn } from '@/modules/reports/MisReport'
import type { SelectEv } from '../lib'
import { B_PRIORITY_TONE, B_STATUS_LABEL, describeAudience, type Broadcast } from './broadcastTypes'

// MIS & Reports › Notifications broadcast (client 23.12.2026: "in this mis reports we display all the data which is there
// for any flow"). Two data sets: announcements, with every step of their flow (written, submitted, reviewed, approved,
// scheduled, published, read, acknowledged, cancelled), and push notifications with their targets and sends.

type Push = {
  campaignId: string
  campaignName: string
  title: string
  description: string
  organizationUnits: string[]
  departments: string[]
  designations: string[]
  audience: string
  fromDate: string
  toDate: string
  enabled: boolean
  status: string
  priority: string
  sentAt?: string
  sentCount: number
  createdBy?: string
  createdAt: string
  updatedAt?: string
}
const published = (b: Broadcast) => b.status === 'Published'
const audienceOf = (b: Broadcast) => b.audienceLabel || describeAudience(b.audience)
const hours = (h: number) =>
  h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} days`

/** The register's columns first, under their own names, then the rest of the flow. */
const COLUMNS: MisColumn<Broadcast>[] = [
  {
    header: 'Announcement',
    text: (b) => `${b.title} (${b.broadcastId} · ${b.type})`,
    cell: (b) => <TwoLines top={b.title} sub={`${b.broadcastId} · ${b.type}`} />,
  },
  { header: 'Audience', text: audienceOf, wide: true },
  { header: 'Priority', text: (b) => b.priority, cell: (b) => <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge> },
  {
    header: 'Status',
    text: (b) => B_STATUS_LABEL[b.status],
    cell: (b) => <StatusBadge value={b.status} label={B_STATUS_LABEL[b.status]} />,
  },
  { header: 'Subject', text: (b) => b.subject, wide: true },
  { header: 'Message', text: (b) => b.message, wide: true },
  { header: 'Language', text: (b) => b.language },
  { header: 'Channels', text: (b) => joined(b.channels) },
  { header: 'Attachment', text: (b) => b.attachment?.name ?? '', wide: true },
  { header: 'Created by', text: (b) => b.createdByName },
  { header: 'Created on', text: (b) => at(b.createdAt) },
  { header: 'Submitted on', text: (b) => at(b.submittedAt) },
  { header: 'Approval level', text: (b) => b.approvalLevel ?? '' },
  { header: 'Reviewed by', text: (b) => b.reviewedBy ?? '' },
  { header: 'Reviewed on', text: (b) => at(b.reviewedAt) },
  { header: 'Reviewer remarks', text: (b) => b.reviewerRemarks ?? '', wide: true },
  { header: 'Approved by', text: (b) => b.approvedBy ?? '' },
  { header: 'Approved on', text: (b) => at(b.approvedAt) },
  { header: 'Publish', text: (b) => (b.publishType === 'Scheduled' ? 'Scheduled' : 'Instantly on approval') },
  { header: 'Scheduled for', text: (b) => at(b.scheduledFor) },
  { header: 'Published on', text: (b) => at(b.publishedAt) },
  { header: 'Recipients', align: 'right', text: (b) => count(b.recipientsCount) },
  { header: 'Read', align: 'right', text: (b) => (published(b) ? `${count(b.readCount)} (${b.readPct ?? 0}%)` : '') },
  {
    header: 'Acknowledged',
    align: 'right',
    text: (b) => (!b.ackRequired ? 'Not needed' : published(b) ? `${count(b.ackCount)} (${b.ackPct ?? 0}%)` : ''),
  },
  { header: 'Cancelled by', text: (b) => b.cancelledBy ?? '' },
  { header: 'Cancelled on', text: (b) => at(b.cancelledAt) },
  { header: 'Cancel reason', text: (b) => b.cancelReason ?? '', wide: true },
]
const PUSH_COLUMNS: MisColumn<Push>[] = [
  { header: 'ID', text: (p) => p.campaignId },
  { header: 'Campaign', text: (p) => p.campaignName, wide: true },
  { header: 'Title', text: (p) => p.title, wide: true },
  { header: 'Message', text: (p) => p.description, wide: true },
  { header: 'Status', text: (p) => p.status, cell: (p) => <StatusBadge value={p.status} /> },
  { header: 'Priority', text: (p) => p.priority },
  { header: 'Audience', text: (p) => p.audience, wide: true },
  { header: 'Organization units', text: (p) => joined(p.organizationUnits), wide: true },
  { header: 'Departments', text: (p) => joined(p.departments), wide: true },
  { header: 'Designations', text: (p) => joined(p.designations), wide: true },
  { header: 'From', text: (p) => fmtDay(p.fromDate) },
  { header: 'To', text: (p) => fmtDay(p.toDate) },
  { header: 'Active', text: (p) => (p.enabled ? 'Yes' : 'No') },
  { header: 'Sent on', text: (p) => at(p.sentAt) },
  { header: 'Sent to', align: 'right', text: (p) => count(p.sentCount) },
  { header: 'Created by', text: (p) => p.createdBy ?? '' },
  { header: 'Created on', text: (p) => at(p.createdAt) },
  { header: 'Updated on', text: (p) => at(p.updatedAt) },
]

const INFO = 'Every announcement with its approval, delivery, read and acknowledgement details, and every push notification. View only.'
const TITLE = 'Notifications broadcast'

export default function BroadcastMis() {
  const [params, setParams] = useSearchParams()
  const push = params.get('data') === 'push'
  const view = (
    <Select
      className="w-48! shrink-0"
      value={push ? 'push' : ''}
      onChange={(e: SelectEv) => {
        // the two data sets have their own filters: only the view (Analytics / Records) is kept
        const q = new URLSearchParams()
        if (params.get('show')) q.set('show', params.get('show')!)
        if (e.target.value) q.set('data', e.target.value)
        setParams(q)
      }}
      aria-label="Data"
    >
      <option value="">Announcements</option>
      <option value="push">Push notifications</option>
    </Select>
  )
  return push ? <Pushes key="push" view={view} /> : <Announcements key="announcements" view={view} />
}

function Announcements({ view }: { view: ReactNode }) {
  const navigate = useNavigate()
  const allow = useCanIn('Broadcast')
  const load = useApi(() => fetchAll<Broadcast>('/broadcasts'), [])
  const open = (id: string) => navigate(`/communication-hub/announcements/b/${encodeURIComponent(id)}`)
  /** Read rate of each group of published announcements, lowest first: where a reminder is needed. */
  const readBy = (out: Broadcast[], by: (b: Broadcast) => string, label = (key: string) => key) =>
    [...new Set(out.map(by))]
      .map((key) => {
        const same = out.filter((b) => by(b) === key)
        const [to, read] = [addUp(same, (b) => b.recipientsCount), addUp(same, (b) => b.readCount)]
        return { key, label: label(key), sub: `${count(read)} of ${count(to)} people`, value: percent(read, to) }
      })
      .sort((a, b) => a.value - b.value)
      .slice(0, 10)
  return (
    <MisReport
      title={TITLE}
      info={INFO}
      file="notifications-broadcast"
      noun={['announcement', 'announcements']}
      load={load}
      view={view}
      columns={COLUMNS}
      canExport={allow('Export')}
      rowKey={(b) => b.broadcastId}
      onOpen={(b) => open(b.broadcastId)}
      date={(b) => b.createdAt}
      dateLabel="Created"
      search={(b) => [b.broadcastId, b.title, b.subject, b.message, b.createdByName, audienceOf(b)]}
      searchHint="Search title, message or ID"
      filters={[
        { key: 'status', label: 'Status', any: 'All statuses', of: (b) => B_STATUS_LABEL[b.status], bar: true },
        { key: 'priority', label: 'Priority', any: 'All priorities', of: (b) => b.priority },
        { key: 'type', label: 'Type', any: 'All types', of: (b) => b.type },
        { key: 'audience', label: 'Audience', any: 'Everyone', of: audienceOf },
        { key: 'channel', label: 'Channel', any: 'All channels', of: (b) => b.channels },
        { key: 'language', label: 'Language', any: 'All languages', of: (b) => b.language },
        { key: 'by', label: 'Created by', any: 'Anyone', of: (b) => b.createdByName },
        { key: 'ack', label: 'Acknowledgement', any: 'All', of: (b) => (b.ackRequired ? 'Required' : 'Not required') },
      ]}
      facts={(rows) => {
        const out = rows.filter(published)
        const ackOut = out.filter((b) => b.ackRequired)
        const waits = rows.flatMap((b) =>
          b.submittedAt && b.approvedAt ? [(Date.parse(b.approvedAt) - Date.parse(b.submittedAt)) / 3_600_000] : [],
        )
        const [reached, read] = [addUp(out, (b) => b.recipientsCount), addUp(out, (b) => b.readCount)]
        return [
          { label: 'Announcements', value: count(rows.length), icon: 'fileText' },
          { label: 'Published', value: count(out.length), icon: 'checkCircle' },
          { label: 'Awaiting approval', value: countOf(rows, (b) => b.status === 'Pending Approval'), icon: 'clock', tone: 'warning' },
          { label: 'Scheduled', value: countOf(rows, (b) => b.status === 'Scheduled' || b.status === 'Approved'), icon: 'calendar' },
          {
            label: 'Rejected or cancelled',
            value: countOf(rows, (b) => b.status === 'Rejected' || b.status === 'Cancelled'),
            icon: 'alertTriangle',
          },
          { label: 'People reached', value: count(reached), icon: 'users', hint: 'Published announcements' },
          { label: 'Read rate', value: `${percent(read, reached)}%`, icon: 'mail', hint: `${count(read)} people read` },
          {
            label: 'Acknowledged',
            value: ackOut.length
              ? `${percent(
                  addUp(ackOut, (b) => b.ackCount),
                  addUp(ackOut, (b) => b.recipientsCount),
                )}%`
              : '—',
            icon: 'shield',
            hint: `Required on ${count(ackOut.length)} published`,
          },
          {
            label: 'Average time to approve',
            value: waits.length ? hours(waits.reduce((s, h) => s + h, 0) / waits.length) : '—',
            icon: 'history',
            hint: 'From submitted to approved',
          },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (b) => B_STATUS_LABEL[b.status], pick: 'status' },
        { title: 'By type', icon: 'fileText', by: (b) => b.type, pick: 'type' },
        { title: 'By priority', icon: 'alertCircle', by: (b) => b.priority, pick: 'priority' },
        { title: 'By channel', icon: 'send', by: (b) => b.channels, pick: 'channel' },
        { title: 'By audience', icon: 'users', by: audienceOf, pick: 'audience' },
        { title: 'Created by', icon: 'user', by: (b) => b.createdByName, pick: 'by' },
        { title: 'By language', icon: 'layers', by: (b) => b.language, pick: 'language' },
      ]}
      panels={(rows) => {
        const out = rows.filter(published)
        return out.length ? (
          <>
            <Panel title="Read rate by type" icon="mail" description="Lowest first">
              <RankBars rows={readBy(out, (b) => b.type)} format={(x) => `${x}%`} />
            </Panel>
            <Panel title="Least read announcements" icon="alertTriangle" description="Published, lowest first">
              <RankBars
                rows={readBy(
                  out,
                  (b) => b.broadcastId,
                  (id) => out.find((b) => b.broadcastId === id)?.title ?? id,
                )}
                format={(x) => `${x}%`}
                onPick={open}
                pickHint="Open the announcement"
              />
            </Panel>
          </>
        ) : null
      }}
    />
  )
}

function Pushes({ view }: { view: ReactNode }) {
  const allow = useCanIn('Broadcast')
  const load = useApi(() => get<{ items: Push[] }>('/broadcasts/push').then((r) => r.items), [])
  const [open, setOpen] = useState<Push | null>(null)
  return (
    <>
      <MisReport
        title={TITLE}
        info={INFO}
        file="push-notifications"
        noun={['push notification', 'push notifications']}
        load={load}
        view={view}
        columns={PUSH_COLUMNS}
        canExport={allow('Export')}
        rowKey={(p) => p.campaignId}
        onOpen={setOpen}
        date={(p) => p.createdAt}
        dateLabel="Created"
        search={(p) => [p.campaignId, p.campaignName, p.title, p.description]}
        searchHint="Search title, message or ID"
        filters={[
          { key: 'status', label: 'Status', any: 'All statuses', of: (p) => p.status, bar: true },
          { key: 'priority', label: 'Priority', any: 'All priorities', of: (p) => p.priority },
          { key: 'audience', label: 'Audience', any: 'Everyone', of: (p) => p.audience },
          { key: 'department', label: 'Department', any: 'All departments', of: (p) => p.departments },
        ]}
        facts={(rows) => [
          { label: 'Push notifications', value: count(rows.length), icon: 'bell' },
          { label: 'Active now', value: countOf(rows, (p) => p.status === 'Active'), icon: 'checkCircle' },
          { label: 'Sent', value: countOf(rows, (p) => p.sentAt), icon: 'send' },
          { label: 'People sent to', value: count(addUp(rows, (p) => p.sentCount)), icon: 'users' },
        ]}
        groups={[
          { title: 'By status', icon: 'listChecks', by: (p) => p.status, pick: 'status' },
          { title: 'By priority', icon: 'alertCircle', by: (p) => p.priority, pick: 'priority' },
          { title: 'By audience', icon: 'users', by: (p) => p.audience, pick: 'audience' },
          { title: 'By department', icon: 'building', by: (p) => p.departments, pick: 'department' },
        ]}
      />
      <Modal
        open={!!open}
        title={open?.campaignName ?? ''}
        description={open?.campaignId}
        icon="bell"
        size="xl"
        onClose={() => setOpen(null)}
      >
        {open ? <DetailList items={PUSH_COLUMNS.map((c) => ({ label: c.header, value: c.text(open) }))} /> : null}
      </Modal>
    </>
  )
}
