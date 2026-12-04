import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, PageHeader, Pagination, Select } from '~/ds/ui'
import { useApi } from '~/lib/useApi'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { PageSwitch } from '~/shell/PageSwitch'
import { NOTE_TYPE, PVC_API, PVC_PAGES, PvcPill, type Reminder } from './pvc'
import { enc, when } from './shared'

const FILTERS = ['status', 'type', 'escalated', 'open'] as const
const OPEN = ['Pending', 'Sent', 'Delivered', 'Viewed']

/** Notification & acknowledgement report (spec §16-17): sent, viewed, acknowledged, escalated. */
export default function PvcReminders() {
  const allow = useCanIn('Legal')
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const query = { status: values.status || undefined, type: values.type || undefined, escalated: values.escalated || undefined }
  const list = useApi(() => get<{ items: Reminder[] }>(`${PVC_API}/notifications`, query), [JSON.stringify(query)])
  const rows = useMemo(() => (list.data?.items ?? []).filter((n) => !values.open || OPEN.includes(n.status)), [list.data, values.open])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => values[k])
  const counts = useMemo(() => {
    const all = list.data?.items ?? []
    return { sent: all.filter((n) => n.sentAt).length, viewed: all.filter((n) => n.viewedAt).length, ack: all.filter((n) => n.status === 'Acknowledged').length, pending: all.filter((n) => OPEN.includes(n.status)).length, escalated: all.filter((n) => n.escalationLevel > 0).length }
  }, [list.data])
  const exportCsv = () =>
    downloadCsv(
      'pvc-acknowledgement-report',
      ['Reminder', 'Person', 'Person type', 'Franchise', 'Alert', 'Priority', 'Sent', 'Viewed', 'Acknowledged', 'Acknowledged by', 'Status', 'Escalation level', 'Escalated to'],
      rows.map((n) => [n.notificationId, n.person?.name ?? n.personId, n.person?.personType ?? '', n.person?.franchiseName ?? '', NOTE_TYPE[n.type] ?? n.type, n.priority, n.sentAt ?? '', n.viewedAt ?? '', n.acknowledgedAt ?? '', n.acknowledgedBy ?? '', n.status, String(n.escalationLevel), n.escalations.map((e) => e.to.join(' + ')).join(' → ')]),
    )
  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: 'Legal documents', to: '/legal' }]}
        title="PVC reminders and acknowledgement"
        meta={list.data ? <Badge>{rows.length} reminders</Badge> : null}
        singleLine
        actions={allow('Export') ? <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>Export CSV</Button> : null}
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/reminders" />
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        <Badge tone="info">Sent {counts.sent}</Badge>
        <Badge tone="sky">Viewed {counts.viewed}</Badge>
        <Badge tone="success">Acknowledged {counts.ack}</Badge>
        <Badge tone="warning">Pending {counts.pending}</Badge>
        <Badge tone="danger">Escalated {counts.escalated}</Badge>
      </div>
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Select className="w-40" value={values.status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value, open: '' })} aria-label="Status">
            <option value="">Any status</option>
            {['Pending', 'Delivered', 'Viewed', 'Acknowledged', 'Cancelled'].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select className="w-44" value={values.type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })} aria-label="Alert">
            <option value="">Any alert</option>
            {Object.entries(NOTE_TYPE).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select className="w-40" value={values.escalated} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ escalated: e.target.value })} aria-label="Escalation">
            <option value="">Escalated or not</option>
            <option value="true">Escalated</option>
            <option value="false">Not escalated</option>
          </Select>
          {values.open ? <Badge tone="warning">Not yet acknowledged</Badge> : null}
          {filtered ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clear}>
              Clear
            </Button>
          ) : null}
        </div>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(n: Reminder) => n.notificationId}
            minWidth={1100}
            empty={<EmptyState icon="bell" title="No PVC reminders" description="The daily PVC check sends 30-day, 15-day, 7-day and daily reminders." />}
            columns={[
              { key: 'p', header: 'Person', cell: (n: Reminder) => <Link to={`/legal/pvc/persons/${enc(n.personId)}`} className="font-medium text-ink hover:text-brand-700">{n.person?.name ?? n.personId}</Link> },
              { key: 'f', header: 'Franchise / type', cell: (n: Reminder) => <span className="text-xs text-muted">{n.person?.franchiseName ?? n.person?.personType ?? '—'}</span> },
              { key: 't', header: 'Alert', cell: (n: Reminder) => <span className="whitespace-nowrap">{NOTE_TYPE[n.type] ?? n.type} <Badge tone={n.priority === 'Critical' ? 'danger' : n.priority === 'High' ? 'warning' : 'neutral'}>{n.priority}</Badge></span> },
              { key: 's', header: 'Sent', cell: (n: Reminder) => <span className="text-xs whitespace-nowrap">{when(n.sentAt)}</span> },
              { key: 'v', header: 'Viewed', cell: (n: Reminder) => <span className="text-xs whitespace-nowrap">{when(n.viewedAt)}</span> },
              { key: 'a', header: 'Acknowledged', cell: (n: Reminder) => <span className="text-xs whitespace-nowrap">{n.acknowledgedAt ? `${when(n.acknowledgedAt)} · ${n.acknowledgedBy}` : '—'}</span> },
              { key: 'st', header: 'Status', cell: (n: Reminder) => <PvcPill status={n.status} /> },
              { key: 'e', header: 'Escalated', cell: (n: Reminder) => (n.escalationLevel ? <span className="text-xs">Level {n.escalationLevel}: {n.escalations.map((e) => e.to.join(', ')).join(' → ')}</span> : <span className="text-subtle">No</span>) },
            ]}
          />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
    </div>
  )
}
