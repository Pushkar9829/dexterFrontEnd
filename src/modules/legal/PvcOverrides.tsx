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
import { PVC_API, PVC_PAGES, PvcPill, type Override } from './pvc'
import { day, enc, when } from './shared'

/** Management override report (spec §29 / §33): person, reason, validity, approved by, status. Granted on the person record. */
export default function PvcOverrides() {
  const allow = useCanIn('Legal')
  const { values, page, update } = useUrlFilters(['status'] as const)
  const [limit, setLimit] = usePageSize(25)
  const list = useApi(() => get<{ items: Override[] }>(`${PVC_API}/overrides`, { status: values.status || undefined }), [values.status])
  const rows = list.data?.items ?? []
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const active = rows.filter((o) => o.status === 'Active').length
  const exportCsv = () =>
    downloadCsv(
      'pvc-override-report',
      ['Override', 'Person', 'Person type', 'Franchise', 'Type', 'Reason', 'Start', 'End', 'Approved by', 'Status', 'Revoked'],
      rows.map((o) => [
        o.overrideId,
        o.person?.name ?? o.personId,
        o.person?.personType ?? '',
        o.person?.franchiseName ?? '',
        o.kind,
        o.reason,
        o.startDate,
        o.endDate,
        o.approvedBy?.name ?? '',
        o.status,
        o.revoked ? `${o.revoked.name}: ${o.revoked.reason}` : '',
      ]),
    )
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[{ label: 'Police Verification Report (PVC)', to: '/legal/pvc' }]}
        title="Overrides"
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {active ? <Badge tone="warning">{active} active</Badge> : null}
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
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/overrides" />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar count={rows.length} noun={['override', 'overrides']}>
          <FiltersButton count={values.status ? 1 : 0} onReset={() => update({ status: '' })}>
            <FilterField label="Status">
              <Select
                value={values.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
                aria-label="Status"
              >
                <option value="">Any status</option>
                {['Active', 'Scheduled', 'Expired', 'Revoked'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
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
            rowKey={(o: Override) => o.overrideId}
            minWidth={1000}
            empty={
              <EmptyState
                icon="key"
                title="No overrides"
                description="Overrides are time-limited, need a reason and are granted from the person record by the roles named in the PVC policy."
              />
            }
            columns={[
              {
                key: 'p',
                header: 'Person',
                cell: (o: Override) => (
                  <Link
                    to={`/legal/pvc/persons/${enc(o.personId)}`}
                    className="block max-w-[14rem] truncate font-medium text-ink hover:text-brand-700"
                    title={o.person?.name ?? o.personId}
                  >
                    {o.person?.name ?? o.personId}
                  </Link>
                ),
              },
              { key: 'k', header: 'Type', cell: (o: Override) => <span className="whitespace-nowrap">{o.kind}</span> },
              {
                key: 'r',
                header: 'Reason',
                cell: (o: Override) => (
                  <span className="block max-w-[22rem] truncate text-xs text-muted" title={o.reason}>
                    {o.reason}
                  </span>
                ),
              },
              {
                key: 'd',
                header: 'Valid',
                cell: (o: Override) => (
                  <span className="text-xs whitespace-nowrap">
                    {day(o.startDate)} → {day(o.endDate)}
                  </span>
                ),
              },
              {
                key: 'a',
                header: 'Approved by',
                cell: (o: Override) => (
                  <span className="text-xs whitespace-nowrap">
                    {o.approvedBy?.name} · {when(o.approvedBy?.at)}
                  </span>
                ),
              },
              {
                key: 's',
                header: 'Status',
                cell: (o: Override) => (
                  <span className="whitespace-nowrap">
                    <PvcPill status={o.status} />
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
    </div>
  )
}
