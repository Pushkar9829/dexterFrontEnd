import { PRIORITY_TONE } from '@/lib/helpers'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { getServerRights, useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { getSession, isNetworkCrm } from '@/lib/auth'
import { accessCan } from '@/lib/access'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PIN_ACTIONS,
  PageHeader,
  Pagination,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { dueIn, fmtDateTime } from '@/lib/dates'
import { MODULE_SCREEN, screenFor } from '@/lib/modules'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'

export type WfTask = {
  taskId: string
  module: string
  refId?: string
  siteId?: string
  atmId?: string
  frId?: string
  title: string
  assignedTo?: string
  dueAt?: string
  priority: string
  status: string
  escalationLevel?: number
  createdAt?: string
}

const TABS = [
  { value: 'Pending', label: 'To do' },
  { value: 'In Progress', label: 'In progress' },
  { value: 'Overdue', label: 'Overdue' },
  { value: 'Completed', label: 'Done' },
  { value: 'Cancelled', label: 'Cancelled' },
]
const MODULES = Object.keys(MODULE_SCREEN).filter((m) => m !== 'Uploads')
const FILTERS = ['tab', 'q', 'module', 'everyone'] as const

const right = (action: string) =>
  isNetworkCrm() ? accessCan('comm.tasks', action, false) : (getServerRights()?.modules?.Tasks ?? []).includes(action as never)

export default function MyWork() {
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const status = values.tab || 'Pending'
  // Everyone's workflow tasks have their own page (Communication Hub › Workflow tasks). Roles that can open it see only
  // their own tasks here; roles that cannot keep the team switch (people with no employee record start on it).
  const role = useRole()
  const teamPage = !routeGate('/communication-hub/workflow-tasks', role)
  const everyone = teamPage ? false : values.everyone ? values.everyone === '1' : !getSession()?.employeeId
  const [closing, setClosing] = useState<WfTask | null>(null)

  const list = useApi(
    () =>
      get<Page<WfTask>>('/workflow/tasks', {
        ...(everyone ? {} : { mine: true }),
        status,
        module: values.module || undefined,
        q: values.q || undefined,
        page,
        limit,
        sort: status === 'Completed' || status === 'Cancelled' ? '-updatedAt' : 'dueAt',
      }),
    [status, values.q, values.module, page, limit, everyone],
  )
  const canClose = right('Close')
  const filtered = Boolean(values.q || values.module)
  // Clear resets search and module only; the status tab and "Everyone's tasks" stay (one URL update)
  const clearAll = () => {
    search.reset()
    update({ q: '', module: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader title="My work" singleLine />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={list.data?.total ?? null}
          noun={['task', 'tasks']}
          view={
            <Select
              className="w-40! shrink-0"
              value={status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tab: e.target.value === 'Pending' ? '' : e.target.value })}
              aria-label="Status"
            >
              {TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search task, ATM ID, site or reference',
            label: 'Search tasks',
          }}
        >
          <FiltersButton count={values.module ? 1 : 0} onReset={() => update({ module: '' })}>
            <FilterField label="Module">
              <Select
                value={values.module}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ module: e.target.value })}
                aria-label="Module"
              >
                <option value="">Any module</option>
                {MODULES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {teamPage ? null : (
            <label className="flex shrink-0 items-center gap-2 text-body whitespace-nowrap text-ink-soft">
              <Switch checked={everyone} onChange={(v: boolean) => update({ everyone: v ? '1' : '0' })} label="Show everyone's tasks" />
              Everyone's tasks
            </label>
          )}
        </ListBar>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading}
            rows={list.data?.items ?? []}
            rowKey={(t: WfTask) => t.taskId}
            numberFrom={(page - 1) * limit}
            minWidth={980}
            empty={
              <EmptyState
                icon={filtered ? 'search' : status === 'Overdue' ? 'checkCircle' : 'inbox'}
                title={filtered ? 'No matching tasks' : status === 'Overdue' ? 'Nothing overdue' : 'Nothing here'}
                description={
                  filtered
                    ? 'Try another search or module.'
                    : everyone
                      ? 'No tasks in this list.'
                      : teamPage
                        ? 'Nothing in this list is assigned to you. Everyone’s tasks are in Communication Hub › Workflow tasks.'
                        : 'Nothing in this list is assigned to you.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : !everyone && !teamPage ? (
                    <Button variant="secondary" size="sm" icon="users" onClick={() => update({ everyone: '1' })}>
                      Show everyone’s tasks
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'title',
                header: 'Task',
                cell: (t: WfTask) => (
                  <span className="block min-w-0">
                    <Link
                      to={screenFor(t.module)}
                      className="block max-w-[26rem] truncate font-medium text-ink hover:text-brand-700"
                      title={t.title}
                    >
                      {t.title}
                    </Link>
                    <span className="block text-caption text-muted tabular-nums">{t.taskId}</span>
                  </span>
                ),
              },
              { key: 'module', header: 'Module', cell: (t: WfTask) => <Badge>{t.module}</Badge> },
              {
                key: 'ref',
                header: 'Reference',
                cell: (t: WfTask) => (
                  <span className="whitespace-nowrap text-ink-soft tabular-nums">
                    {t.atmId || t.siteId || t.refId || <span className="text-subtle">—</span>}
                  </span>
                ),
              },
              {
                key: 'due',
                header: 'Due',
                cell: (t: WfTask) => {
                  if (!t.dueAt) return <span className="text-subtle">—</span>
                  if (t.status === 'Completed' || t.status === 'Cancelled')
                    return <span className="whitespace-nowrap text-muted">{fmtDateTime(t.dueAt)}</span>
                  const d = dueIn(t.dueAt)
                  return (
                    <span
                      title={fmtDateTime(t.dueAt)}
                      className={d.overdue ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-ink-soft'}
                    >
                      {d.text}
                    </span>
                  )
                },
              },
              {
                key: 'priority',
                header: 'Priority',
                cell: (t: WfTask) => <Badge tone={PRIORITY_TONE[t.priority] ?? 'neutral'}>{t.priority}</Badge>,
              },
              {
                key: 'status',
                header: 'Status',
                cell: (t: WfTask) => (
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <StatusBadge value={t.status} />
                    {t.escalationLevel ? <Badge tone="danger">Escalated L{t.escalationLevel}</Badge> : null}
                  </span>
                ),
              },
              ...(canClose && status !== 'Completed' && status !== 'Cancelled'
                ? [
                    {
                      key: 'act',
                      header: 'Actions',
                      align: 'right',
                      ...PIN_ACTIONS,
                      cell: (t: WfTask) =>
                        t.status !== 'Completed' && t.status !== 'Cancelled' ? (
                          <Button size="sm" variant="success-outline" icon="check" onClick={() => setClosing(t)}>
                            Mark done
                          </Button>
                        ) : null,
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

      <CompleteDialog
        task={closing}
        onClose={() => setClosing(null)}
        onDone={() => {
          setClosing(null)
          toast.success('Task marked done')
          list.reload()
        }}
      />
    </div>
  )
}

function CompleteDialog({ task, onClose, onDone }: { task: WfTask | null; onClose: () => void; onDone: () => void }) {
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // a new task opens with empty remarks and no error from the previous one
  const [forId, setForId] = useState<string | null>(null)
  if ((task?.taskId ?? null) !== forId) {
    setForId(task?.taskId ?? null)
    setRemarks('')
    setError(null)
  }
  const submit = async () => {
    if (!task) return
    setBusy(true)
    setError(null)
    try {
      await post(`/workflow/tasks/${encodeURIComponent(task.taskId)}/complete`, { remarks: remarks.trim() || undefined })
      setRemarks('')
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update the task')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      size="lg"
      open={!!task}
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      title="Mark task done"
      description={task?.title}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={submit}>
            Mark done
          </Button>
        </>
      }
    >
      <Field label="Remarks" hint="Optional. Saved on the task history." error={error ?? undefined} htmlFor="task-remarks">
        <Textarea
          id="task-remarks"
          rows={3}
          value={remarks}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(e.target.value)}
        />
      </Field>
    </Modal>
  )
}
