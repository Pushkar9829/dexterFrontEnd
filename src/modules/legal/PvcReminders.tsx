import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { CRISP_CARD, CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, ErrorState, PageHeader, Pagination, Select } from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { PageSwitch } from '@/shell/PageSwitch'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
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
  const counts = useMemo(() => {
    const all = list.data?.items ?? []
    return {
      sent: all.filter((n) => n.sentAt).length,
      viewed: all.filter((n) => n.viewedAt).length,
      ack: all.filter((n) => n.status === 'Acknowledged').length,
      pending: all.filter((n) => OPEN.includes(n.status)).length,
      escalated: all.filter((n) => n.escalationLevel > 0).length,
    }
  }, [list.data])
  const exportCsv = () =>
    downloadCsv(
      'pvc-acknowledgement-report',
      [
        'Reminder',
        'Person',
        'Person type',
        'Franchise',
        'Alert',
        'Priority',
        'Sent',
        'Viewed',
        'Acknowledged',
        'Acknowledged by',
        'Status',
        'Escalation level',
        'Escalated to',
      ],
      rows.map((n) => [
        n.notificationId,
        n.person?.name ?? n.personId,
        n.person?.personType ?? '',
        n.person?.franchiseName ?? '',
        NOTE_TYPE[n.type] ?? n.type,
        n.priority,
        n.sentAt ?? '',
        n.viewedAt ?? '',
        n.acknowledgedAt ?? '',
        n.acknowledgedBy ?? '',
        n.status,
        String(n.escalationLevel),
        n.escalations.map((e) => e.to.join(' + ')).join(' → '),
      ]),
    )
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Police Verification Report (PVC)', to: '/legal/pvc' }]}
        title="Reminders"
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge tone="info">{counts.sent} sent</Badge>
              <Badge tone="sky">{counts.viewed} viewed</Badge>
              <Badge tone="success">{counts.ack} acknowledged</Badge>
              {counts.pending ? <Badge tone="warning">{counts.pending} pending</Badge> : null}
              {counts.escalated ? <Badge tone="danger">{counts.escalated} escalated</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
            Refresh
          </Button>
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/reminders" />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['reminder', 'reminders']}
          view={
            values.open ? (
              <span className="!min-w-0 !flex-none whitespace-nowrap">
                <Badge tone="warning">Not yet acknowledged</Badge>
              </span>
            ) : null
          }
        >
          <FiltersButton count={FILTERS.filter((k) => values[k]).length} onReset={clear}>
            <FilterField label="Status">
              <Select
                value={values.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value, open: '' })}
                aria-label="Status"
              >
                <option value="">Any status</option>
                {['Pending', 'Delivered', 'Viewed', 'Acknowledged', 'Cancelled'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Alert">
              <Select
                value={values.type}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })}
                aria-label="Alert"
              >
                <option value="">Any alert</option>
                {Object.entries(NOTE_TYPE).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Escalation">
              <Select
                value={values.escalated}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ escalated: e.target.value })}
                aria-label="Escalation"
              >
                <option value="">Escalated or not</option>
                <option value="true">Escalated</option>
                <option value="false">Not escalated</option>
              </Select>
            </FilterField>
          </FiltersButton>
          {allow('Export') ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(n: Reminder) => n.notificationId}
            minWidth={1100}
            empty={
              <EmptyState
                icon="bell"
                title="No PVC reminders"
                description="The daily PVC check sends 30-day, 15-day, 7-day and daily reminders."
              />
            }
            columns={[
              {
                key: 'p',
                header: 'Person',
                cell: (n: Reminder) => (
                  <Link
                    to={`/legal/pvc/persons/${enc(n.personId)}`}
                    className="block max-w-[14rem] truncate font-medium text-ink hover:text-brand-700"
                    title={n.person?.name ?? n.personId}
                  >
                    {n.person?.name ?? n.personId}
                  </Link>
                ),
              },
              {
                key: 'f',
                header: 'Franchise / type',
                cell: (n: Reminder) => (
                  <span className="block max-w-[14rem] truncate text-xs text-muted" title={n.person?.franchiseName ?? n.person?.personType}>
                    {n.person?.franchiseName ?? n.person?.personType ?? '—'}
                  </span>
                ),
              },
              {
                key: 't',
                header: 'Alert',
                cell: (n: Reminder) => (
                  <span className="whitespace-nowrap">
                    {NOTE_TYPE[n.type] ?? n.type}{' '}
                    <Badge tone={n.priority === 'Critical' ? 'danger' : n.priority === 'High' ? 'warning' : 'neutral'}>{n.priority}</Badge>
                  </span>
                ),
              },
              { key: 's', header: 'Sent', cell: (n: Reminder) => <span className="text-xs whitespace-nowrap">{when(n.sentAt)}</span> },
              { key: 'v', header: 'Viewed', cell: (n: Reminder) => <span className="text-xs whitespace-nowrap">{when(n.viewedAt)}</span> },
              {
                key: 'a',
                header: 'Acknowledged',
                cell: (n: Reminder) => (
                  <span className="text-xs whitespace-nowrap">
                    {n.acknowledgedAt ? `${when(n.acknowledgedAt)} · ${n.acknowledgedBy}` : '—'}
                  </span>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                cell: (n: Reminder) => (
                  <span className="whitespace-nowrap">
                    <PvcPill status={n.status} />
                  </span>
                ),
              },
              {
                key: 'e',
                header: 'Escalated',
                cell: (n: Reminder) =>
                  n.escalationLevel ? (
                    <span
                      className="block max-w-[16rem] truncate text-xs"
                      title={`Level ${n.escalationLevel}: ${n.escalations.map((e) => e.to.join(', ')).join(' → ')}`}
                    >
                      Level {n.escalationLevel}: {n.escalations.map((e) => e.to.join(', ')).join(' → ')}
                    </span>
                  ) : (
                    <span className="text-subtle">No</span>
                  ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
