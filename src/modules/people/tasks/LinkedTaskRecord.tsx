import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { complaintStore, maintenanceStore } from '@/data/complaints'
import { Card, CardHeader, CRISP_SCOPE, DetailList, EmptyState, ErrorState, LinkButton, Loading, PageHeader } from '@/ds/ui'
import { StatusBadge } from '@/ds/StatusBadge'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { errMsg } from '../lib'
import { loadPeople } from './taskTypes'
import { entityHref } from './taskExtras'

// /communication-hub/team-tasks/my/:id for ids that are not Work Management tasks (WT-…): complaint tasks, preventive maintenance tasks
// (MNT-…) and workflow follow-up tasks (TSK-…), as the current TaskDetail does. They are tracked on their complaint,
// so this page shows them read-only with a link there. A work task is never looked up for these ids.

type Found = {
  kind: string
  title: string
  owner?: string
  due?: string
  status: string
  extra?: { label: string; value: string }
  link?: { to: string; label: string }
  note: string
}
type WfTask = {
  taskId: string
  module: string
  refId: string
  atmId?: string
  siteId?: string
  title: string
  assignedTo: string
  dueAt: string
  priority: string
  status: string
  remarks?: string
  completedAt?: string
}
type ApiMaint = {
  maintenanceId: string
  atmId: string
  siteId: string
  title: string
  ownerName?: string
  owner: string
  due: string
  complaintId?: string
  status: 'Open' | 'Done'
  source: string
}

const complaintLink = (id: string) => ({ to: `/operations/complaints/${encodeURIComponent(id)}`, label: `Open complaint ${id}` })
const assetsLink = { to: '/operations/complaints/assets', label: 'Open the asset dashboard' }

async function find(id: string): Promise<Found | null> {
  // 1. Complaint tasks and maintenance tasks kept with the complaints (same lookup as the current screen).
  const cmp = complaintStore.get().find((c) => c.tasks.some((x) => x.id === id))
  const ct = cmp?.tasks.find((x) => x.id === id)
  if (cmp && ct)
    return {
      kind: `Complaint task · ${cmp.id}`,
      title: ct.title,
      owner: ct.owner,
      due: ct.due,
      status: ct.done ? 'Done' : 'Open',
      extra: { label: 'Dependency', value: ct.dependency },
      link: complaintLink(cmp.id),
      note: 'This task is tracked on its complaint. Update it from the complaint record.',
    }
  const mt = maintenanceStore.get().find((m) => m.id === id)
  if (mt)
    return {
      kind: 'Preventive maintenance task',
      title: mt.title,
      owner: mt.owner,
      due: mt.due,
      status: 'Open',
      extra: { label: 'ATM', value: mt.atmId },
      link: assetsLink,
      note: 'Maintenance tasks are updated from the asset dashboard.',
    }

  // 2. Server records, chosen by id prefix so an unrelated record with a similar number is never shown.
  if (/^MNT-\d+$/i.test(id)) {
    const all = await fetchAll<ApiMaint>('/complaints/maintenance')
    const m = all.find((x) => x.maintenanceId.toUpperCase() === id.toUpperCase())
    if (m)
      return {
        kind: m.complaintId ? `Maintenance task · ${m.complaintId}` : 'Preventive maintenance task',
        title: m.title,
        owner: m.ownerName ?? m.owner,
        due: m.due,
        status: m.status,
        extra: { label: 'ATM', value: m.atmId },
        link: m.complaintId ? complaintLink(m.complaintId) : assetsLink,
        note: m.complaintId
          ? 'This task is tracked on its complaint. Update it from the complaint record.'
          : 'Maintenance tasks are updated from the asset dashboard.',
      }
  }
  if (/^TSK-\d+$/i.test(id)) {
    try {
      const w = await get<WfTask>(`/workflow/tasks/${encodeURIComponent(id)}`)
      const people = await loadPeople()
      const owner = people.find((p) => p.employeeId === w.assignedTo)?.name ?? w.assignedTo
      const to = /^CMP-/i.test(w.refId)
        ? complaintLink(w.refId)
        : (() => {
            const h = entityHref(w.refId)
            return h ? { to: h, label: `Open ${w.refId}` } : undefined
          })()
      return {
        kind: `${w.module} follow-up · ${w.refId}`,
        title: w.title,
        owner,
        due: w.dueAt,
        status: w.status,
        extra: w.atmId ? { label: 'ATM', value: w.atmId } : w.siteId ? { label: 'Site', value: w.siteId } : undefined,
        link: to,
        note: /^CMP-/i.test(w.refId)
          ? 'This task is tracked on its complaint. Update it from the complaint record.'
          : `This follow-up belongs to ${w.refId}. Update it from that record.`,
      }
    } catch (e) {
      if (/not found|404/i.test(errMsg(e, '')) || (e as { status?: number })?.status === 404) return null
      throw e
    }
  }
  return null
}

export default function LinkedTaskRecord({ taskId }: { taskId: string }) {
  const r = useApi(() => find(taskId), [taskId])
  const header = <PageHeader title={taskId} breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]} />
  if (r.error && !r.data)
    return (
      <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
        {header}
        <Card>
          <ErrorState message={r.error} onRetry={r.reload} />
        </Card>
      </div>
    )
  if (r.loading) return <Loading />
  const f = r.data
  if (!f)
    return (
      <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
        {header}
        <Card>
          <EmptyState
            icon="search"
            title={`Task ${taskId} not found`}
            description="It may have been removed or the link is incorrect."
            action={
              <LinkButton to="/communication-hub/team-tasks/my" variant="secondary" size="sm" icon="arrowLeft">
                Back to my tasks
              </LinkButton>
            }
          />
        </Card>
      </div>
    )
  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={`${taskId} · ${f.title}`}
        breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]}
        meta={<StatusBadge value={f.status} />}
        actions={
          f.link ? (
            <LinkButton to={f.link.to} size="sm" iconRight="arrowRight">
              {f.link.label}
            </LinkButton>
          ) : null
        }
      />
      <Card>
        <CardHeader title={f.kind} icon="wrench" />
        <DetailList
          items={[
            { label: 'Owner', value: f.owner || null },
            { label: 'Due', value: f.due ? fmtDateTime(f.due) : null },
            { label: 'Status', value: <StatusBadge value={f.status} /> },
            ...(f.extra ? [{ label: f.extra.label, value: f.extra.value || null }] : []),
          ]}
        />
        <p className="border-t border-line px-4 py-3 text-label text-muted">
          {f.note}
          {f.link ? (
            <>
              {' '}
              <Link to={f.link.to} className="font-medium text-brand-700 hover:underline">
                {f.link.label}
              </Link>
            </>
          ) : null}
        </p>
      </Card>
    </div>
  )
}
