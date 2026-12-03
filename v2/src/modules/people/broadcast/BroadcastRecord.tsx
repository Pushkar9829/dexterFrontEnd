import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, LinkButton, Loading, PageHeader, Pagination, PersonCell, SearchInput, StatCard } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDateTime } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { downloadFileById, errMsg } from '../lib'
import { DecisionDialog, Toolbar } from '../ui'
import { B_PRIORITY_TONE, B_STATUS_LABEL, B_STATUS_TONE, EDITABLE, describeAudience, isOwnBroadcast, type BStats, type Broadcast, type Recipient } from './broadcastTypes'
import { ScheduleDialog, useCanChangeSchedule, type ScheduleAction } from './ScheduleActions'

// Announcement record: GET /broadcasts/:id (+ stats), recipients (GET /:id/recipients, paginated, acknowledged filter),
// history, approve / reject / request changes, edit / resubmit for the author while Draft, Changes requested or Rejected,
// and reschedule / cancel (with a reason) while Approved or Scheduled, for the author or Broadcast › Approve.

type Decision = 'Approve' | 'Reject' | 'Request Changes'

export default function BroadcastRecord() {
  const { id = '' } = useParams()
  // keyed on the id: another announcement never shows the previous one (or its open decision) while it loads
  return <BroadcastRecordView key={id} id={id} />
}

function BroadcastRecordView({ id }: { id: string }) {
  const toast = useToast()
  const allow = useCanIn('Broadcast')
  const [params] = useSearchParams()
  const rec = useApi(() => get<Broadcast & { stats: BStats }>(`/broadcasts/${encodeURIComponent(id)}`), [id])
  const [decide, setDecide] = useState<Decision | null>(null)
  const [sched, setSched] = useState<ScheduleAction | null>(null)
  const canChangeSchedule = useCanChangeSchedule()
  const [busy, setBusy] = useState(false)
  const b = rec.data

  if (rec.error && !b)
    return (
      <div>
        <PageHeader title={id} breadcrumbs={[{ label: 'Announcements', to: '/work-management/broadcast' }]} />
        <Card>
          <ErrorState message={rec.error} onRetry={rec.reload} />
        </Card>
      </div>
    )
  if (!b) return <Loading />

  const own = isOwnBroadcast(b)
  const editable = own && EDITABLE.includes(b.status) && allow('Edit')
  const canDecide = b.status === 'Pending Approval' && allow('Approve') && !own
  const s = b.stats

  const resubmit = async () => {
    setBusy(true)
    try {
      await patch(`/broadcasts/${encodeURIComponent(b.broadcastId)}`, { submit: true })
      toast.success(`${b.broadcastId} sent for approval`)
      rec.reload()
    } catch (e) {
      toast.error('Could not submit', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const openAttachment = async () => {
    if (!b.attachment?.fileId) return toast.info('No stored file for this attachment')
    try {
      await downloadFileById(b.attachment.fileId, b.attachment.name)
    } catch (e) {
      toast.error('Could not open the attachment', errMsg(e))
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={b.title}
        breadcrumbs={[{ label: 'Announcements', to: '/work-management/broadcast' }]}
        meta={
          <>
            <Badge tone={B_STATUS_TONE[b.status]} dot>
              {B_STATUS_LABEL[b.status]}
            </Badge>
            <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge>
          </>
        }
        actions={
          <>
            {editable ? (
              <>
                <LinkButton to={`/work-management/broadcast/b/${encodeURIComponent(b.broadcastId)}/edit`} variant="secondary" size="sm" icon="edit">
                  Edit
                </LinkButton>
                <Button size="sm" icon="send" loading={busy} onClick={resubmit}>
                  {b.status === 'Draft' ? 'Submit for approval' : 'Resubmit'}
                </Button>
              </>
            ) : null}
            {canChangeSchedule(b) ? (
              // content is locked once approved (PATCH → 409 LOCKED); the time can still move, or it can be cancelled
              <>
                <Button size="sm" variant="secondary" icon="calendar" onClick={() => setSched('reschedule')}>
                  Reschedule
                </Button>
                <Button size="sm" variant="danger-soft" icon="ban" onClick={() => setSched('cancel')}>
                  Cancel
                </Button>
              </>
            ) : null}
            {canDecide ? (
              <>
                <Button size="sm" variant="danger-soft" icon="x" onClick={() => setDecide('Reject')}>
                  Reject
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setDecide('Request Changes')}>
                  Request changes
                </Button>
                <Button size="sm" variant="success" icon="check" onClick={() => setDecide('Approve')}>
                  {b.publishType === 'Scheduled' ? 'Approve and schedule' : 'Approve and publish'}
                </Button>
              </>
            ) : null}
          </>
        }
      />
      {b.status === 'Pending Approval' && own ? <p className="-mt-2 text-[12px] text-muted">You wrote this announcement: another approver decides it.</p> : null}
      {b.status === 'Cancelled' ? (
        <Card className="border-line bg-sunken px-4 py-2.5 text-[13px] text-ink-soft">
          <span className="font-medium text-ink">Cancelled{b.cancelledBy ? ` by ${b.cancelledBy}` : ''}{b.cancelledAt ? ` · ${fmtDateTime(b.cancelledAt)}` : ''}:</span> {b.cancelReason ?? '—'}. Nothing was sent.
        </Card>
      ) : null}
      {b.reviewerRemarks && (b.status === 'Changes Requested' || b.status === 'Rejected') ? (
        <Card className="border-warning-200 bg-warning-50 px-4 py-2.5 text-[13px] text-warning-800">
          <span className="font-medium">{b.reviewedBy}:</span> {b.reviewerRemarks}
        </Card>
      ) : null}

      {b.status === 'Published' ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatCard label="Recipients" value={s.recipients.toLocaleString('en-IN')} icon="users" />
          <StatCard label="Read" value={`${s.readPercentage}%`} hint={`${s.read.toLocaleString('en-IN')} people`} icon="eye" tone="info" />
          <StatCard label="Acknowledged" value={b.ackRequired ? `${s.ackPercentage}%` : 'Not needed'} hint={b.ackRequired ? `${s.acknowledged.toLocaleString('en-IN')} people` : undefined} icon="checkCircle" tone="success" />
          <StatCard label="Not read yet" value={(s.recipients - s.read).toLocaleString('en-IN')} icon="clock" tone="warning" />
        </div>
      ) : null}

      <Tabs
        param="tab"
        tabs={[
          { value: 'details', label: 'Details' },
          ...(b.status === 'Published' ? [{ value: 'recipients', label: 'Recipients', count: s.recipients }] : []),
          { value: 'history', label: 'History', count: b.history?.length ?? 0 },
        ]}
      />
      {params.get('tab') === 'recipients' && b.status === 'Published' ? (
        <Recipients id={b.broadcastId} ackRequired={b.ackRequired} />
      ) : params.get('tab') === 'history' ? (
        <Card>
          <CardHeader title="History" description="Newest first (IST)" icon="history" />
          <ol className="divide-y divide-line">
            {[...(b.history ?? [])].reverse().map((h, i) => (
              <li key={i} className="grid gap-0.5 px-4 py-2 sm:grid-cols-[150px_minmax(0,1fr)]">
                <span className="text-[12px] text-muted tabular-nums">{fmtDateTime(h.at)}</span>
                <span>
                  <span className="block text-[13px] font-medium text-ink">
                    {h.action} <span className="font-normal text-muted">· {h.by}</span>
                  </span>
                  {h.detail ? <span className="block text-[12px] text-ink-soft">{h.detail}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card>
            <CardHeader title="Message" description={b.subject || undefined} icon="megaphone" />
            <div className="px-4 py-4 text-[13px] leading-6 whitespace-pre-wrap text-ink">{b.message}</div>
            {b.attachment ? (
              <div className="border-t border-line px-4 py-3">
                <Button size="sm" variant="secondary" icon="file" onClick={openAttachment}>
                  {b.attachment.name} · {b.attachment.sizeKb.toLocaleString('en-IN')} KB
                </Button>
              </div>
            ) : null}
          </Card>
          <Card className="self-start">
            <CardHeader title="Delivery" icon="send" />
            <DetailList
              items={[
                { label: 'ID', value: b.broadcastId },
                { label: 'Type', value: b.type },
                { label: 'Audience', value: b.audienceLabel || describeAudience(b.audience) },
                { label: 'Targets', value: describeAudience(b.audience) || '—' },
                { label: 'Recipients', value: b.recipientsCount.toLocaleString('en-IN') },
                { label: 'Channels', value: b.channels.join(', ') },
                { label: 'Language', value: b.language },
                { label: 'Publish', value: b.publishType === 'Scheduled' && b.scheduledFor ? `Scheduled · ${fmtDateTime(b.scheduledFor)}` : 'Instantly on approval' },
                { label: 'Acknowledgement', value: b.ackRequired ? 'Required' : 'Not required' },
                b.approvalLevel ? { label: 'Approval level', value: b.approvalLevel } : null,
                { label: 'Author', value: `${b.createdByName} · ${fmtDateTime(b.createdAt)}` },
                b.approvedBy ? { label: 'Approved', value: `${b.approvedBy}${b.approvedAt ? ` · ${fmtDateTime(b.approvedAt)}` : ''}` } : null,
                b.publishedAt ? { label: 'Published', value: fmtDateTime(b.publishedAt) } : null,
              ]}
            />
          </Card>
        </div>
      )}

      <DecisionDialog
        open={!!decide}
        title={decide === 'Approve' ? `Approve ${b.broadcastId}` : decide === 'Reject' ? `Reject ${b.broadcastId}` : `Request changes on ${b.broadcastId}`}
        description={decide === 'Approve' ? (b.publishType === 'Scheduled' ? `It goes out ${b.scheduledFor ? fmtDateTime(b.scheduledFor) : 'at the scheduled time'}.` : `It is published now to ${b.recipientsCount.toLocaleString('en-IN')} recipients.`) : 'The author sees your remarks.'}
        confirmLabel={decide === 'Approve' ? 'Approve' : decide === 'Reject' ? 'Reject' : 'Request changes'}
        tone={decide === 'Approve' ? 'success' : decide === 'Reject' ? 'danger' : 'primary'}
        remarkLabel="Remarks"
        remarkRequired={decide !== 'Approve'}
        onClose={() => setDecide(null)}
        onConfirm={async (remarks) => {
          await post(`/broadcasts/${encodeURIComponent(b.broadcastId)}/decision`, { decision: decide, ...(remarks ? { remarks } : {}) })
          toast.success(decide === 'Approve' ? `${b.broadcastId} approved` : decide === 'Reject' ? `${b.broadcastId} rejected` : 'Changes requested')
          rec.reload()
        }}
      />
      <ScheduleDialog broadcast={sched ? b : null} action={sched} onClose={() => setSched(null)} onDone={() => rec.reload()} />
    </div>
  )
}

function Recipients({ id, ackRequired }: { id: string; ackRequired: boolean }) {
  const { values, page, update } = useUrlFilters(['rq', 'ack'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.rq, (rq) => update({ rq }, { replace: true }))
  const list = useApi(
    () => get<Page<Recipient>>(`/broadcasts/${encodeURIComponent(id)}/recipients`, { q: values.rq || undefined, acknowledged: values.ack || undefined, page, limit }),
    [id, values.rq, values.ack, page, limit],
  )
  return (
    <Card className="flex min-h-72 flex-col overflow-hidden">
      <Toolbar>
        {ackRequired ? (
          <Tabs
            inline
            value={values.ack || 'all'}
            onChange={(v: string) => update({ ack: v === 'all' ? '' : v })}
            tabs={[
              { value: 'all', label: 'Everyone' },
              { value: 'true', label: 'Acknowledged' },
              { value: 'false', label: 'Not acknowledged' },
            ]}
          />
        ) : null}
        <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Name, email or franchise ID" aria-label="Search recipients" />
      </Toolbar>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : (
        <DataTable
          loading={list.loading}
          rows={list.data?.items ?? []}
          rowKey={(r: Recipient) => r.userId}
          minWidth={820}
          empty={<EmptyState icon="users" title="No recipients match" />}
          columns={[
            { key: 'name', header: 'Recipient', cell: (r: Recipient) => <PersonCell name={r.name} secondary={r.email} /> },
            { key: 'role', header: 'Role', cell: (r: Recipient) => <span className="text-ink-soft">{r.role}{r.frId ? ` · ${r.frId}` : ''}</span> },
            { key: 'del', header: 'Delivered', cell: (r: Recipient) => <span className="whitespace-nowrap tabular-nums">{fmtDateTime(r.deliveredAt)}</span> },
            { key: 'read', header: 'Read', cell: (r: Recipient) => (r.readAt ? <span className="whitespace-nowrap tabular-nums">{fmtDateTime(r.readAt)}</span> : <Badge tone="warning">Unread</Badge>) },
            ...(ackRequired
              ? [{ key: 'ack', header: 'Acknowledged', cell: (r: Recipient) => (r.ackAt ? <Badge tone="success" dot>{fmtDateTime(r.ackAt)}</Badge> : <Badge tone="neutral">Pending</Badge>) }]
              : []),
          ]}
        />
      )}
      {list.data && list.data.total > 0 ? <Pagination page={page} limit={list.data.limit || limit} total={list.data.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
    </Card>
  )
}
