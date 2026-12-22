import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import {
  Badge,
  Button,
  CRISP_SCOPE,
  Card,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Modal,
  PIN_ACTIONS,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { SelectionBar, selectColumn } from '@/ds/selection'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime, timeAgo } from '@/lib/dates'
import { screenFor } from '@/lib/modules'
import { refreshUnread } from '@/lib/unread'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { isoDay, todayIso } from '@/lib/format'

type ApiNote = { notificationId: string; at: string; module?: string; refId?: string; text?: string; read?: boolean }
type Category =
  'KYC' | 'EOD' | 'Stage' | 'SLA breach' | 'SLA warning' | 'Reminder' | 'Escalation' | 'Complaint' | 'Assignment' | 'Application'
type Note = { id: string; at: string; category: Category; title: string; module?: string; refId?: string; read: boolean }

const CATEGORY: Record<Category, { label: string; tone: string }> = {
  KYC: { label: 'KYC document', tone: 'violet' },
  EOD: { label: 'EOD reporting', tone: 'teal' },
  Stage: { label: 'Stage progress', tone: 'info' },
  'SLA breach': { label: 'SLA breach', tone: 'danger' },
  'SLA warning': { label: 'SLA warning', tone: 'warning' },
  Reminder: { label: 'Reminder', tone: 'sky' },
  Escalation: { label: 'Escalation', tone: 'danger' },
  Complaint: { label: 'Complaint', tone: 'brand' },
  Assignment: { label: 'Task assignment', tone: 'indigo' },
  Application: { label: 'Onboarding application', tone: 'success' },
}
const CRITICAL: Category[] = ['SLA breach', 'Escalation', 'SLA warning']

function categoryOf(n: ApiNote): Category {
  const t = `${n.module ?? ''} ${n.text ?? ''}`.toLowerCase()
  if (/escalat/.test(t)) return 'Escalation'
  if (/overdue|breach/.test(t)) return 'SLA breach'
  if (/sla|due soon/.test(t)) return 'SLA warning'
  if (/kyc/.test(t)) return 'KYC'
  if (/eod/.test(t)) return 'EOD'
  if (/complaint/.test(t)) return 'Complaint'
  if (/remind/.test(t)) return 'Reminder'
  if (/application|onboard/.test(t)) return 'Application'
  if (/stage/.test(t)) return 'Stage'
  return 'Assignment'
}
const toNote = (n: ApiNote): Note => ({
  id: n.notificationId,
  at: n.at,
  category: categoryOf(n),
  title: n.text ?? `${n.module ?? 'Notification'} ${n.refId ?? ''}`.trim(),
  module: n.module,
  refId: n.refId,
  read: !!n.read,
})

const FILTERS = ['q', 'read', 'when', 'priority', 'category'] as const

export default function Notifications() {
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [selected, setSelected] = useState<string[]>([])
  const [open, setOpen] = useState<Note | null>(null)
  const [busy, setBusy] = useState(false)

  // Same window as the current app: the latest 200 notifications, filtered here.
  const list = useApi(() => get<{ items: ApiNote[] }>('/notifications', { limit: 200 }).then((r) => r.items.map(toNote)))
  const items = list.data ?? []
  const today = todayIso()

  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return items.filter((n) => {
      if (values.read === 'unread' && n.read) return false
      if (values.read === 'read' && !n.read) return false
      if (values.when === 'today' && isoDay(n.at) !== today) return false
      if (values.when === 'earlier' && isoDay(n.at) >= today) return false
      const critical = CRITICAL.includes(n.category)
      if (values.priority === 'critical' && !critical) return false
      if (values.priority === 'normal' && critical) return false
      if (values.category && n.category !== values.category) return false
      if (q && !`${n.title} ${n.module ?? ''} ${n.refId ?? ''} ${n.id}`.toLowerCase().includes(q)) return false
      return true
    })
  }, [items, values.read, values.when, values.priority, values.category, values.q, today])

  const unread = items.filter((n) => !n.read).length
  const critical = items.filter((n) => CRITICAL.includes(n.category)).length
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  // the Read / Unread tab is the view, not a filter: Clear keeps it
  const filtered = Boolean(values.q || values.when || values.priority || values.category)
  // a selection never outlives the page, tab or filters it was made on
  const viewKey = JSON.stringify([values, page, limit])
  useEffect(() => setSelected([]), [viewKey])

  /** Marks rows read / unread here and records "read" on the server; returns the ids the server refused (shown unread again). */
  const setRead = async (ids: string[], read: boolean): Promise<string[]> => {
    const toSend = read && apiEnabled ? ids.filter((id) => items.find((n) => n.id === id && !n.read)) : []
    list.setData((d) => (d ? d.map((n) => (ids.includes(n.id) ? { ...n, read } : n)) : d))
    // The server only records "read"; "mark unread" changes this view only (same as the current app).
    if (!toSend.length) return []
    const res = await Promise.allSettled(toSend.map((id) => post(`/notifications/${encodeURIComponent(id)}/read`)))
    const failed = toSend.filter((_, i) => res[i]!.status === 'rejected')
    refreshUnread()
    if (failed.length) {
      list.setData((d) => (d ? d.map((n) => (failed.includes(n.id) ? { ...n, read: false } : n)) : d))
      const why = (res.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined)?.reason
      toast.error(
        `Could not mark ${failed.length === 1 ? 'it' : `${failed.length} notifications`} as read`,
        why instanceof Error ? why.message : undefined,
      )
    }
    return failed
  }
  const markSelectedRead = async () => {
    const ids = [...selected]
    const failed = await setRead(ids, true)
    if (ids.length > failed.length) toast.success(`${ids.length - failed.length} marked as read`)
    // keep only the failed ones selected, so a retry sends just those
    setSelected(failed)
  }
  const markAll = async () => {
    setBusy(true)
    try {
      await post('/notifications/read-all')
      list.setData((d) => (d ? d.map((n) => ({ ...n, read: true })) : d))
      refreshUnread()
      toast.success('All notifications marked as read')
    } catch (e) {
      toast.error('Could not mark as read', e instanceof Error ? e.message : undefined)
    } finally {
      setBusy(false)
    }
  }
  const exportCsv = () => {
    downloadCsv(
      `notifications-${today}`,
      ['#', 'Notice ID', 'Category', 'Notice', 'Module', 'Reference', 'When (IST)', 'Status', 'Open in'],
      rows.map((n, i) => [
        String(i + 1),
        n.id,
        CATEGORY[n.category].label,
        n.title,
        n.module ?? '',
        n.refId ?? '',
        fmtDateTime(n.at),
        n.read ? 'Read' : 'Unread',
        screenFor(n.module),
      ]),
    )
    toast.success(`Exported ${rows.length} notifications`)
  }
  const go = (n: Note) => {
    if (!n.read) void setRead([n.id], true)
    navigate(screenFor(n.module))
  }
  // Clear resets search and filters only, in one URL update; the All / Unread / Read tab stays
  const clearAll = () => {
    search.reset()
    update({ q: '', when: '', priority: '', category: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Notifications"
        meta={list.data ? <Badge tone={unread ? 'brand' : 'neutral'}>{unread} unread</Badge> : null}
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => (list.reload(), refreshUnread())}>
              Refresh
            </Button>
            <Button size="sm" icon="check" loading={busy} onClick={markAll} disabled={!unread}>
              Mark all read
            </Button>
          </>
        }
      />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={list.data ? rows.length : null}
          of={items.length}
          noun={['notification', 'notifications']}
          view={
            <Select
              className="w-40! shrink-0"
              value={values.read || ''}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ read: e.target.value })}
              aria-label="Read state"
            >
              <option value="">All ({items.length})</option>
              <option value="unread">Unread ({unread})</option>
              <option value="read">Read</option>
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search notice, module, reference or ID',
            label: 'Search notifications',
          }}
        >
          <FiltersButton
            count={[values.priority, values.category, values.when].filter(Boolean).length}
            onReset={() => update({ priority: '', category: '', when: '' })}
          >
            <FilterField label="Priority">
              <Select
                value={values.priority}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ priority: e.target.value })}
                aria-label="Priority"
              >
                <option value="">Any priority</option>
                <option value="critical">Critical / SLA ({critical})</option>
                <option value="normal">Standard</option>
              </Select>
            </FilterField>
            <FilterField label="Category">
              <Select
                value={values.category}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ category: e.target.value })}
                aria-label="Category"
              >
                <option value="">Any category</option>
                {(Object.keys(CATEGORY) as Category[]).map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY[c].label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="When">
              <Select
                value={values.when}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ when: e.target.value })}
                aria-label="When"
              >
                <option value="">Any time</option>
                <option value="today">Today</option>
                <option value="earlier">Earlier</option>
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>

        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          <Button size="sm" variant="secondary" icon="check" onClick={() => void markSelectedRead()}>
            Mark read
          </Button>
          <Button size="sm" variant="secondary" icon="mail" onClick={() => (void setRead(selected, false), setSelected([]))}>
            Mark unread
          </Button>
        </SelectionBar>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(n: Note) => n.id}
            onRowClick={(n: Note) => setOpen(n)}
            numberFrom={(page - 1) * limit}
            minWidth={980}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'bell'}
                title={filtered ? 'No matching notifications' : 'No notifications yet'}
                description={filtered ? 'Try another search or filter.' : 'Assignments, approvals and escalations for you show up here.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              selectColumn<Note>(
                pageRows.map((n) => n.id),
                selected,
                setSelected,
                (n) => n.id,
              ),
              {
                key: 'notice',
                header: 'Notice',
                cell: (n: Note) => (
                  <span className="flex min-w-0 items-start gap-2">
                    <span
                      className={
                        n.read ? 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-line-strong' : 'mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500'
                      }
                      aria-label={n.read ? 'Read' : 'Unread'}
                    />
                    <span className="min-w-0">
                      <span
                        className={
                          n.read ? 'block max-w-[28rem] truncate text-ink-soft' : 'block max-w-[28rem] truncate font-medium text-ink'
                        }
                        title={n.title}
                      >
                        {n.title}
                      </span>
                      <span className="block text-caption text-muted tabular-nums">{n.id}</span>
                    </span>
                  </span>
                ),
              },
              {
                key: 'cat',
                header: 'Category',
                cell: (n: Note) => <Badge tone={CATEGORY[n.category].tone}>{CATEGORY[n.category].label}</Badge>,
              },
              {
                key: 'mod',
                header: 'Module',
                cell: (n: Note) => (
                  <span className="block">
                    <span className="block text-ink-soft">{n.module ?? '—'}</span>
                    {n.refId ? <span className="block text-caption text-muted tabular-nums">{n.refId}</span> : null}
                  </span>
                ),
              },
              {
                key: 'when',
                header: 'When',
                cell: (n: Note) => (
                  <span className="whitespace-nowrap text-muted" title={fmtDateTime(n.at)}>
                    {isoDay(n.at) === today ? `Today, ${fmtDateTime(n.at).split(', ').pop()}` : timeAgo(n.at)}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                align: 'right',
                ...PIN_ACTIONS,
                cell: (n: Note) => (
                  <span className="flex justify-end gap-1">
                    {!n.read ? (
                      <Button size="sm" variant="secondary" icon="check" onClick={() => void setRead([n.id], true)}>
                        Mark read
                      </Button>
                    ) : null}
                    <Button size="sm" variant="brand-outline" iconRight="arrowRight" onClick={() => go(n)}>
                      Open
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      <Modal
        size="lg"
        open={!!open}
        onClose={() => setOpen(null)}
        title="Notification"
        description={open ? CATEGORY[open.category].label : undefined}
        footer={
          open ? (
            <>
              {!open.read ? (
                <Button
                  variant="secondary"
                  icon="check"
                  onClick={() => (
                    setOpen({ ...open, read: true }),
                    void setRead([open.id], true).then(
                      (f) => f.length && setOpen((o) => (o && o.id === open.id ? { ...o, read: false } : o)),
                    )
                  )}
                >
                  Mark read
                </Button>
              ) : null}
              <Button iconRight="arrowRight" onClick={() => (go(open), setOpen(null))}>
                Open in {open.module ?? 'module'}
              </Button>
            </>
          ) : null
        }
      >
        {open ? (
          <>
            <p className="mb-3 text-body text-ink">{open.title}</p>
            <DetailList
              items={[
                { label: 'Notice ID', value: <span className="tabular-nums">{open.id}</span> },
                { label: 'Category', value: <Badge tone={CATEGORY[open.category].tone}>{CATEGORY[open.category].label}</Badge> },
                { label: 'Priority', value: CRITICAL.includes(open.category) ? <Badge tone="danger">Critical / SLA</Badge> : 'Standard' },
                { label: 'Module', value: open.module ?? '—' },
                open.refId ? { label: 'Reference', value: <span className="tabular-nums">{open.refId}</span> } : null,
                { label: 'Received', value: `${fmtDateTime(open.at)} (${timeAgo(open.at)})` },
                {
                  label: 'Status',
                  value: open.read ? (
                    'Read'
                  ) : (
                    <Badge tone="brand" dot>
                      Unread
                    </Badge>
                  ),
                },
              ]}
            />
          </>
        ) : null}
      </Modal>
    </div>
  )
}
