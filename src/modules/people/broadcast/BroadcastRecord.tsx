import { isReportView } from '@/lib/reportView'
import { accessCanChain } from '@/lib/access'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CRISP_SCOPE,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  LinkButton,
  Loading,
  PageHeader,
  Pagination,
  PersonCell,
  Segmented,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { downloadFileById, errMsg } from '../lib'
import {
  B_PRIORITY_TONE,
  B_STATUS_LABEL,
  EDITABLE,
  describeAudience,
  isOwnBroadcast,
  type BStats,
  type Broadcast,
  type Recipient,
} from './broadcastTypes'
import { ScheduleDialog, useCanChangeSchedule, type ScheduleAction } from './ScheduleActions'
import { Strip, StripItem } from '@/ds/Strip'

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
        <PageHeader title={id} breadcrumbs={[{ label: 'Announcements', to: '/communication-hub/announcements' }]} />
        <Card>
          <ErrorState message={rec.error} onRetry={rec.reload} />
        </Card>
      </div>
    )
  if (!b) return <Loading />

  const own = isOwnBroadcast(b)
  const editable = own && EDITABLE.includes(b.status) && allow('Edit')
  const canDecide =
    b.status === 'Pending Approval' && accessCanChain('comm.announcements.publish', 'Approve', () => allow('Approve')) && !own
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
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={b.title}
        breadcrumbs={[{ label: 'Announcements', to: '/communication-hub/announcements' }]}
        meta={
          <>
            <StatusBadge value={b.status} label={B_STATUS_LABEL[b.status]} />
            <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge>
          </>
        }
        actions={
          <>
            {editable ? (
              <>
                <LinkButton
                  to={`/communication-hub/announcements/b/${encodeURIComponent(b.broadcastId)}/edit`}
                  variant="edit-outline"
                  size="sm"
                  icon="edit"
                >
                  Edit
                </LinkButton>
                <Button size="sm" icon="send" loading={busy} onClick={resubmit}>
                  {b.status === 'Draft' ? 'Submit for approval' : 'Resubmit'}
                </Button>
              </>
            ) : null}
            {!isReportView() && canChangeSchedule(b) ? (
              // content is locked once approved (PATCH → 409 LOCKED); the time can still move, or it can be cancelled
              <>
                <Button size="sm" variant="edit-outline" icon="calendar" onClick={() => setSched('reschedule')}>
                  Reschedule
                </Button>
                <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setSched('cancel')}>
                  Cancel
                </Button>
              </>
            ) : null}
            {canDecide ? (
              <>
                <Button size="sm" variant="danger-outline" icon="x" onClick={() => setDecide('Reject')}>
                  Reject
                </Button>
                <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setDecide('Request Changes')}>
                  Request changes
                </Button>
                <Button size="sm" variant="success-outline" icon="check" onClick={() => setDecide('Approve')}>
                  {b.publishType === 'Scheduled' ? 'Approve and schedule' : 'Approve and publish'}
                </Button>
              </>
            ) : null}
          </>
        }
      />
      {b.status === 'Pending Approval' && own && !isReportView() ? (
        <Alert tone="info">You wrote this announcement: another approver decides it.</Alert>
      ) : null}
      {b.status === 'Cancelled' ? (
        <Alert
          tone="info"
          title={`Cancelled${b.cancelledBy ? ` by ${b.cancelledBy}` : ''}${b.cancelledAt ? ` · ${fmtDateTime(b.cancelledAt)}` : ''}`}
        >
          {b.cancelReason ?? '—'}. Nothing was sent.
        </Alert>
      ) : null}
      {b.reviewerRemarks && (b.status === 'Changes Requested' || b.status === 'Rejected') ? (
        <Alert tone="warning" title={b.reviewedBy}>
          {b.reviewerRemarks}
        </Alert>
      ) : null}

      {b.status === 'Published' ? (
        <Strip>
          <StripItem label="Recipients" value={s.recipients.toLocaleString('en-IN')} />
          <StripItem label="Read" value={`${s.readPercentage}%`} title={`${s.read.toLocaleString('en-IN')} people`} />
          <StripItem
            label="Acknowledged"
            value={b.ackRequired ? `${s.ackPercentage}%` : 'Not needed'}
            title={b.ackRequired ? `${s.acknowledged.toLocaleString('en-IN')} people` : undefined}
          />
          <StripItem label="Not read yet" value={(s.recipients - s.read).toLocaleString('en-IN')} />
        </Strip>
      ) : null}

      <Tabs
        chips
        className="mb-0!"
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
          <Timeline
            className="px-4 py-3"
            oldestFirst
            items={(b.history ?? []).map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.detail }))}
          />
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <Card>
            <CardHeader title="Message" description={b.subject || undefined} icon="megaphone" />
            <div className="px-4 py-4 text-body leading-6 whitespace-pre-wrap text-ink">{b.message}</div>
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
                {
                  label: 'Publish',
                  value:
                    b.publishType === 'Scheduled' && b.scheduledFor
                      ? `Scheduled · ${fmtDateTime(b.scheduledFor)}`
                      : 'Instantly on approval',
                },
                { label: 'Acknowledgement', value: b.ackRequired ? 'Required' : 'Not required' },
                b.approvalLevel ? { label: 'Approval level', value: b.approvalLevel } : null,
                { label: 'Author', value: `${b.createdByName} · ${fmtDateTime(b.createdAt)}` },
                b.approvedBy
                  ? { label: 'Approved', value: `${b.approvedBy}${b.approvedAt ? ` · ${fmtDateTime(b.approvedAt)}` : ''}` }
                  : null,
                b.publishedAt ? { label: 'Published', value: fmtDateTime(b.publishedAt) } : null,
                ...(isReportView() ? reportFacts(b, s) : []),
              ]}
            />
          </Card>
        </div>
      )}

      <ReasonDialog
        open={!!decide}
        title={
          decide === 'Approve'
            ? `Approve ${b.broadcastId}`
            : decide === 'Reject'
              ? `Reject ${b.broadcastId}`
              : `Request changes on ${b.broadcastId}`
        }
        description={
          decide === 'Approve'
            ? b.publishType === 'Scheduled'
              ? `It goes out ${b.scheduledFor ? fmtDateTime(b.scheduledFor) : 'at the scheduled time'}.`
              : `It is published now to ${b.recipientsCount.toLocaleString('en-IN')} recipients.`
            : 'The author sees your remarks.'
        }
        confirmLabel={decide === 'Approve' ? 'Approve' : decide === 'Reject' ? 'Reject' : 'Request changes'}
        tone={decide === 'Approve' ? 'success' : decide === 'Reject' ? 'danger' : 'primary'}
        label="Remarks"
        required={decide !== 'Approve'}
        onClose={() => setDecide(null)}
        onConfirm={async (remarks) => {
          await post(`/broadcasts/${encodeURIComponent(b.broadcastId)}/decision`, { decision: decide, ...(remarks ? { remarks } : {}) })
          toast.success(
            decide === 'Approve' ? `${b.broadcastId} approved` : decide === 'Reject' ? `${b.broadcastId} rejected` : 'Changes requested',
          )
          rec.reload()
        }}
        closeOnSuccess
      />
      <ScheduleDialog broadcast={sched ? b : null} action={sched} onClose={() => setSched(null)} onDone={() => rec.reload()} />
    </div>
  )
}

/** MIS & Reports shows every step of the flow, also the ones this announcement has not reached. */
const reportFacts = (b: Broadcast, s: BStats) => [
  { label: 'Subject', value: b.subject },
  { label: 'Roles', value: b.audience.roles.join(', ') },
  { label: 'Departments', value: b.audience.departments.join(', ') },
  { label: 'States', value: b.audience.states.join(', ') },
  { label: 'Franchises', value: b.audience.franchiseIds.join(', ') },
  { label: 'Submitted', value: b.submittedAt ? fmtDateTime(b.submittedAt) : null },
  { label: 'Reviewed', value: b.reviewedBy ? `${b.reviewedBy}${b.reviewedAt ? ` · ${fmtDateTime(b.reviewedAt)}` : ''}` : null },
  { label: 'Reviewer remarks', value: b.reviewerRemarks },
  { label: 'Read', value: b.status === 'Published' ? `${s.read.toLocaleString('en-IN')} (${s.readPercentage}%)` : null },
  {
    label: 'Acknowledged',
    value: b.status === 'Published' && b.ackRequired ? `${s.acknowledged.toLocaleString('en-IN')} (${s.ackPercentage}%)` : null,
  },
  { label: 'Cancelled', value: b.cancelledBy ? `${b.cancelledBy}${b.cancelledAt ? ` · ${fmtDateTime(b.cancelledAt)}` : ''}` : null },
  { label: 'Cancel reason', value: b.cancelReason },
]

function Recipients({ id, ackRequired }: { id: string; ackRequired: boolean }) {
  const { values, page, update } = useUrlFilters(['rq', 'ack'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.rq, (rq) => update({ rq }, { replace: true }))
  const list = useApi(
    () =>
      get<Page<Recipient>>(`/broadcasts/${encodeURIComponent(id)}/recipients`, {
        q: values.rq || undefined,
        acknowledged: values.ack || undefined,
        page,
        limit,
      }),
    [id, values.rq, values.ack, page, limit],
  )
  return (
    <Card className="flex min-h-72 flex-col overflow-hidden">
      <ListBar
        count={list.data?.total ?? null}
        noun={['recipient', 'recipients']}
        view={
          ackRequired ? (
            <Segmented
              neutral
              label="Acknowledged"
              value={values.ack || 'all'}
              onChange={(v: string) => update({ ack: v === 'all' ? '' : v })}
              options={[
                { value: 'all', label: 'Everyone' },
                { value: 'true', label: 'Acknowledged' },
                { value: 'false', label: 'Not acknowledged' },
              ]}
            />
          ) : null
        }
        search={{
          value: search.draft,
          onChange: search.onChange,
          placeholder: 'Search name, email or franchise ID',
          label: 'Search recipients',
        }}
      />
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : (
        <DataTable
          loading={list.loading}
          rows={list.data?.items ?? []}
          rowKey={(r: Recipient) => r.userId}
          numberFrom={(page - 1) * (list.data?.limit || limit)}
          minWidth={820}
          empty={<EmptyState icon="users" title="No recipients match" />}
          columns={[
            { key: 'name', header: 'Recipient', cell: (r: Recipient) => <PersonCell name={r.name} secondary={r.email} /> },
            {
              key: 'role',
              header: 'Role',
              cell: (r: Recipient) => (
                <span className="text-ink-soft">
                  {r.role}
                  {r.frId ? ` · ${r.frId}` : ''}
                </span>
              ),
            },
            {
              key: 'del',
              header: 'Delivered',
              cell: (r: Recipient) => <span className="whitespace-nowrap tabular-nums">{fmtDateTime(r.deliveredAt)}</span>,
            },
            {
              key: 'read',
              header: 'Read',
              cell: (r: Recipient) =>
                r.readAt ? <span className="whitespace-nowrap tabular-nums">{fmtDateTime(r.readAt)}</span> : <StatusBadge value="Unread" />,
            },
            ...(ackRequired
              ? [
                  {
                    key: 'ack',
                    header: 'Acknowledged',
                    cell: (r: Recipient) =>
                      r.ackAt ? (
                        <Badge tone="success" dot>
                          {fmtDateTime(r.ackAt)}
                        </Badge>
                      ) : (
                        <StatusBadge value="Pending" />
                      ),
                  },
                ]
              : []),
          ]}
        />
      )}
      {list.data && list.data.total > 0 ? (
        <Pagination
          page={page}
          limit={list.data.limit || limit}
          total={list.data.total}
          onPage={(p: number) => update({ page: p })}
          onLimit={setLimit}
        />
      ) : null}
    </Card>
  )
}
