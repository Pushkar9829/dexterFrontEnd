import AnnouncementInbox from './AnnouncementInbox'
import BroadcastMis from './BroadcastMis'
import { isNetworkCrm } from '@/lib/auth'
import { isReportView } from '@/lib/reportView'
import { accessCanChain } from '@/lib/access'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  LinkButton,
  PIN_ACTIONS,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { downloadServerCsv, errMsg, istToday, type SelectEv } from '../lib'
import { SelectionBar, selectColumn } from '@/ds/selection'
import {
  B_DEPARTMENTS,
  B_PRIORITIES,
  B_PRIORITY_TONE,
  B_STATUS_LABEL,
  B_TYPES,
  EDITABLE,
  isOwnBroadcast,
  type BStatus,
  type Broadcast,
} from './broadcastTypes'
import { ScheduleDialog, useCanChangeSchedule, type ScheduleAction } from './ScheduleActions'

// Announcements list (current Broadcast overview / all / scheduled / drafts / published / approval queue): GET /broadcasts
// with status tabs and counts, read and acknowledgement %, approve / reject / request changes (Broadcast › Approve,
// never your own), bulk approve, and the server CSV export.

const FILTERS = ['tab', 'status', 'q', 'priority', 'type', 'audience'] as const
/** v1 ?tab= (BroadcastScheduled: drafts / pending / published / rejected / scheduled / all, any case) → v2 status tab. */
const TAB_MAP: Record<string, string> = {
  drafts: 'Draft',
  pending: 'Pending Approval',
  published: 'Published',
  rejected: 'Rejected',
  scheduled: 'Scheduled',
  all: 'all',
}
/** Audience filter values ("staff", "franchisees" or "dept:<department>") go to the server as GET /broadcasts?audience=…:
 * a department is reached when it is named or when the announcement goes to all staff. */
type Decision = 'Approve' | 'Reject' | 'Request Changes'
const TABS: { value: string; label: string; status?: BStatus }[] = [
  { value: 'all', label: 'All' },
  { value: 'Pending Approval', label: 'Awaiting approval', status: 'Pending Approval' },
  { value: 'Scheduled', label: 'Scheduled', status: 'Scheduled' }, // approved ones waiting for their time are listed here too, as in the current screen
  { value: 'Published', label: 'Published', status: 'Published' },
  { value: 'Draft', label: 'Drafts', status: 'Draft' },
  { value: 'Changes Requested', label: 'Changes requested', status: 'Changes Requested' },
  { value: 'Rejected', label: 'Rejected', status: 'Rejected' },
  { value: 'Cancelled', label: 'Cancelled', status: 'Cancelled' },
]
export { isOwnBroadcast }

/** MIS & Reports has its own view-only page (BroadcastMis); the register is for the Communication Hub. */
export default function BroadcastList(props: { preset?: string }) {
  if (isNetworkCrm()) return <AnnouncementInbox /> // an SMF, MF or franchise reads what was sent to it
  return isReportView() ? <BroadcastMis /> : <BroadcastRegister {...props} />
}

function BroadcastRegister({ preset = 'all' }: { preset?: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Broadcast')
  const { values, page, update } = useUrlFilters(FILTERS)
  // filters read the same admin-editable masters as the compose form
  const priorityOpts = useMasterOptions('broadcastPriorities', { fallback: B_PRIORITIES }).options
  const typeOpts = useMasterOptions('broadcastTypes', { fallback: B_TYPES }).options
  const deptOpts = useMasterOptions('departments', { fallback: B_DEPARTMENTS }).options
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const status = values.status || preset
  // v1 links: ?tab=… → the matching status tab, in one replace update (the route preset stays the default)
  useEffect(() => {
    if (!values.tab) return
    const st = TAB_MAP[values.tab.toLowerCase()]
    update({ tab: '', ...(st ? { status: st === preset ? '' : st } : {}) }, { replace: true })
  }, [values.tab]) // eslint-disable-line react-hooks/exhaustive-deps
  const [selected, setSelected] = useState<string[]>([])
  const [decide, setDecide] = useState<{ ids: string[]; decision: Decision } | null>(null)
  const [exporting, setExporting] = useState(false)
  const [sched, setSched] = useState<{ b: Broadcast; action: ScheduleAction } | null>(null)
  const canChangeSchedule = useCanChangeSchedule()
  // All filters are server filters: Scheduled also lists Approved (status is a comma list, soonest first), the audience
  // filter is GET /broadcasts?audience=staff | franchisees | <department>. Every view is paged by the server.
  const query = {
    q: values.q || undefined,
    priority: values.priority || undefined,
    type: values.type || undefined,
    audience: values.audience ? values.audience.replace(/^dept:/, '') : undefined,
    status: status === 'all' ? undefined : status === 'Scheduled' ? 'Scheduled,Approved' : status,
    sort: status === 'Scheduled' ? 'scheduledFor' : undefined,
  }
  const list = useApi<Page<Broadcast> & { counts: Record<BStatus, number> }>(
    () => get<Page<Broadcast> & { counts: Record<BStatus, number> }>('/broadcasts', { ...query, page, limit }),
    [status, values.q, values.priority, values.type, values.audience, page, limit],
  )
  const rows = list.data?.items ?? []
  const counts = list.data?.counts
  const filtered = Boolean(values.q || values.priority || values.type || values.audience)
  // Clear resets search and filters only, in one URL update; the status tab stays
  const clearAll = () => {
    search.reset()
    update({ q: '', priority: '', type: '', audience: '' })
  }
  // a selection never outlives the tab, filters or page it was made on
  const viewKey = JSON.stringify([status, values.q, values.priority, values.type, values.audience, page, limit])
  useEffect(() => setSelected([]), [viewKey])
  const canDecide = (b: Broadcast) =>
    b.status === 'Pending Approval' && accessCanChain('comm.announcements.publish', 'Approve', () => allow('Approve')) && !isOwnBroadcast(b)
  const decidable = rows.filter(canDecide).map((b) => b.broadcastId)

  const exportCsv = async () => {
    if (list.data && !list.data.total) return toast.info('Nothing to export', 'No announcements match the current view.')
    setExporting(true)
    try {
      // GET /broadcasts/export.csv takes the same tab and filters as the list
      await downloadServerCsv(
        '/broadcasts/export.csv',
        query,
        `announcements-${status === 'all' ? 'all' : status.toLowerCase().replace(/\s+/g, '-')}-${istToday()}`,
      )
      toast.success(list.data ? `${list.data.total} announcement${list.data.total === 1 ? '' : 's'} exported` : 'Announcements exported')
    } catch (e) {
      toast.error('Could not export', errMsg(e))
    } finally {
      setExporting(false)
    }
  }
  const runDecision = async (remarks: string) => {
    if (!decide) return
    const failedIds: string[] = []
    let last = ''
    for (const id of decide.ids) {
      try {
        await post(`/broadcasts/${encodeURIComponent(id)}/decision`, { decision: decide.decision, ...(remarks ? { remarks } : {}) })
      } catch (e) {
        failedIds.push(id)
        last = errMsg(e)
      }
    }
    const done = decide.ids.length - failedIds.length
    const okIds = decide.ids.filter((id) => !failedIds.includes(id))
    const verb = decide.decision === 'Approve' ? 'approved' : decide.decision === 'Reject' ? 'rejected' : 'sent back for changes'
    if (done)
      toast.success(
        `${done === 1 ? okIds[0] : `${done} announcements`} ${verb}`,
        decide.decision === 'Approve' ? 'Instant ones are published now; scheduled ones go out at their time.' : undefined,
      )
    // only the failed ones stay selected (and in the open dialog), so a retry decides just those
    setSelected(failedIds)
    if (done) list.reload()
    if (failedIds.length) {
      setDecide({ ids: failedIds, decision: decide.decision })
      throw new Error(`${failedIds.length} could not be decided: ${last}`)
    }
  }

  const actions = (b: Broadcast) =>
    canDecide(b) ? (
      <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="success-outline" icon="check" onClick={() => setDecide({ ids: [b.broadcastId], decision: 'Approve' })}>
          Approve
        </Button>
        <Button
          size="sm"
          variant="edit-outline"
          icon="edit"
          onClick={() => setDecide({ ids: [b.broadcastId], decision: 'Request Changes' })}
        >
          Changes
        </Button>
        <Button size="sm" variant="danger-outline" icon="x" onClick={() => setDecide({ ids: [b.broadcastId], decision: 'Reject' })}>
          Reject
        </Button>
      </span>
    ) : b.status === 'Pending Approval' && isOwnBroadcast(b) ? (
      <span className="text-label text-muted">Yours: another approver decides</span>
    ) : canChangeSchedule(b) ? (
      // approved / scheduled, not yet published: POST /:id/reschedule | /:id/cancel (author or Broadcast › Approve)
      <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button size="sm" variant="edit-outline" icon="calendar" onClick={() => setSched({ b, action: 'reschedule' })}>
          Reschedule
        </Button>
        <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setSched({ b, action: 'cancel' })}>
          Cancel
        </Button>
      </span>
    ) : EDITABLE.includes(b.status) && b.publishType === 'Scheduled' && isOwnBroadcast(b) && allow('Edit') ? (
      <span className="flex justify-end" onClick={(e) => e.stopPropagation()}>
        <LinkButton
          to={`/communication-hub/announcements/b/${encodeURIComponent(b.broadcastId)}/edit`}
          size="sm"
          variant="edit-outline"
          icon="calendar"
        >
          Reschedule
        </LinkButton>
      </span>
    ) : null

  const columns = [
    ...(accessCanChain('comm.announcements.publish', 'Approve', () => allow('Approve')) &&
    (status === 'Pending Approval' || status === 'all')
      ? [
          selectColumn<Broadcast>(
            decidable,
            selected,
            setSelected,
            (b) => b.broadcastId,
            (b) => !canDecide(b),
          ),
        ]
      : []),
    {
      key: 'title',
      header: 'Announcement',
      cell: (b: Broadcast) => (
        <span className="block max-w-[18rem]">
          <span className="block truncate font-medium text-ink">{b.title}</span>
          <span className="block truncate text-label text-muted">
            {b.broadcastId} · {b.type}
          </span>
        </span>
      ),
    },
    {
      key: 'aud',
      header: 'Audience',
      cell: (b: Broadcast) => (
        <span className="block max-w-[12rem] truncate text-ink-soft" title={b.audienceLabel}>
          {b.audienceLabel || '—'} · <span className="tabular-nums">{b.recipientsCount.toLocaleString('en-IN')}</span>
        </span>
      ),
    },
    { key: 'pri', header: 'Priority', cell: (b: Broadcast) => <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge> },
    { key: 'status', header: 'Status', cell: (b: Broadcast) => <StatusBadge value={b.status} label={B_STATUS_LABEL[b.status]} /> },
    {
      key: 'when',
      header: 'When',
      cell: (b: Broadcast) => (
        <span className="block whitespace-nowrap text-label text-ink-soft tabular-nums">
          {b.publishedAt
            ? `Published ${fmtDateTime(b.publishedAt)}`
            : b.scheduledFor
              ? `For ${fmtDateTime(b.scheduledFor)}`
              : b.submittedAt
                ? `Submitted ${fmtDateTime(b.submittedAt)}`
                : `Created ${fmtDateTime(b.createdAt)}`}
          <span className="block text-muted">by {b.createdByName}</span>
        </span>
      ),
    },
    {
      key: 'read',
      header: 'Read',
      align: 'right',
      cell: (b: Broadcast) =>
        b.status === 'Published' ? <span className="tabular-nums">{b.readPct ?? 0}%</span> : <span className="text-subtle">—</span>,
    },
    {
      key: 'ack',
      header: 'Acknowledged',
      align: 'right',
      cell: (b: Broadcast) =>
        b.status === 'Published' && b.ackRequired ? (
          <span className="tabular-nums">{b.ackPct ?? 0}%</span>
        ) : (
          <span className="text-subtle">{b.ackRequired ? '—' : 'Not needed'}</span>
        ),
    },
    ...(rows.some((b) => actions(b)) ? [{ key: 'act', header: 'Actions', align: 'right', ...PIN_ACTIONS, cell: actions }] : []),
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Announcements"
        singleLine
        actions={
          <>
            {
              <>
                <LinkButton to="/communication-hub/announcements/reports" variant="secondary" size="sm" icon="chart">
                  Reports
                </LinkButton>
                {allow('Create') ? (
                  <LinkButton to="/communication-hub/announcements/create" size="sm" icon="plus">
                    New announcement
                  </LinkButton>
                ) : null}
              </>
            }
          </>
        }
      />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={list.data?.total ?? null}
          noun={['announcement', 'announcements']}
          view={
            <Select
              className="w-52! shrink-0"
              value={status}
              onChange={(e: SelectEv) => {
                setSelected([])
                update({ status: e.target.value === preset ? '' : e.target.value })
              }}
              aria-label="Status"
            >
              {TABS.map((t) => {
                const n = counts
                  ? t.status === 'Scheduled'
                    ? (counts.Scheduled ?? 0) + (counts.Approved ?? 0)
                    : t.status
                      ? (counts[t.status] ?? 0)
                      : Object.values(counts).reduce((s, n) => s + n, 0)
                  : undefined
                return (
                  <option key={t.value} value={t.value}>
                    {t.label}
                    {n != null ? ` (${n})` : ''}
                  </option>
                )
              })}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search title, ID, audience or author',
            label: 'Search announcements',
          }}
        >
          <FiltersButton
            count={[values.priority, values.type, values.audience].filter(Boolean).length}
            onReset={() => update({ priority: '', type: '', audience: '' })}
          >
            <FilterField label="Priority">
              <Select value={values.priority} onChange={(e: SelectEv) => update({ priority: e.target.value })} aria-label="Priority">
                <option value="">Any priority</option>
                {priorityOpts.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Type">
              <Select value={values.type} onChange={(e: SelectEv) => update({ type: e.target.value })} aria-label="Type">
                <option value="">Any type</option>
                {typeOpts.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Audience">
              <Select value={values.audience} onChange={(e: SelectEv) => update({ audience: e.target.value })} aria-label="Audience">
                <option value="">Any audience</option>
                <option value="staff">All staff</option>
                <option value="franchisees">Franchisees</option>
                {deptOpts.map((d) => (
                  <option key={d.value} value={`dept:${d.value}`}>
                    {d.label} department
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {allow('Export') ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              loading={exporting}
              onClick={exportCsv}
              title="Exports the current tab and filters"
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          <Button size="sm" variant="success-outline" icon="check" onClick={() => setDecide({ ids: selected, decision: 'Approve' })}>
            Approve {selected.length}
          </Button>
        </SelectionBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading}
            rows={rows}
            rowKey={(b: Broadcast) => b.broadcastId}
            onRowClick={(b: Broadcast) => navigate(`/communication-hub/announcements/b/${encodeURIComponent(b.broadcastId)}`)}
            numberFrom={(page - 1) * (list.data?.limit || limit)}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'megaphone'}
                title={
                  filtered
                    ? 'No matching announcements'
                    : status === 'Pending Approval'
                      ? 'Nothing waiting for approval'
                      : 'No announcements here'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={columns}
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
      <ReasonDialog
        open={!!decide}
        title={
          !decide
            ? ''
            : decide.decision === 'Approve'
              ? `Approve ${decide.ids.length === 1 ? decide.ids[0] : `${decide.ids.length} announcements`}`
              : decide.decision === 'Reject'
                ? `Reject ${decide.ids[0]}`
                : `Request changes on ${decide.ids[0]}`
        }
        description={
          decide?.decision === 'Approve'
            ? 'Instant announcements are published to every recipient straight away.'
            : 'The author sees your remarks and can edit and resubmit.'
        }
        confirmLabel={decide?.decision === 'Approve' ? 'Approve' : decide?.decision === 'Reject' ? 'Reject' : 'Request changes'}
        tone={decide?.decision === 'Approve' ? 'success' : decide?.decision === 'Reject' ? 'danger' : 'primary'}
        label="Remarks"
        required={decide?.decision !== 'Approve'}
        onClose={() => setDecide(null)}
        onConfirm={runDecision}
        closeOnSuccess
      />
      <ScheduleDialog
        broadcast={sched?.b ?? null}
        action={sched?.action ?? null}
        onClose={() => setSched(null)}
        onDone={() => list.reload()}
      />
    </div>
  )
}
