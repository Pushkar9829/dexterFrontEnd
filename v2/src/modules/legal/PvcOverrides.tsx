import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, PageHeader, Select } from '~/ds/ui'
import { useApi } from '~/lib/useApi'
import { useUrlFilters } from '~/lib/listState'
import { PageSwitch } from '~/shell/PageSwitch'
import { PVC_API, PVC_PAGES, PvcPill, type Override } from './pvc'
import { day, enc, when } from './shared'

/** Management override report (spec §29 / §33): person, reason, validity, approved by, status. Granted on the person record. */
export default function PvcOverrides() {
  const allow = useCanIn('Legal')
  const { values, update } = useUrlFilters(['status'] as const)
  const list = useApi(() => get<{ items: Override[] }>(`${PVC_API}/overrides`, { status: values.status || undefined }), [values.status])
  const rows = list.data?.items ?? []
  const exportCsv = () =>
    downloadCsv('pvc-override-report', ['Override', 'Person', 'Person type', 'Franchise', 'Type', 'Reason', 'Start', 'End', 'Approved by', 'Status', 'Revoked'], rows.map((o) => [o.overrideId, o.person?.name ?? o.personId, o.person?.personType ?? '', o.person?.franchiseName ?? '', o.kind, o.reason, o.startDate, o.endDate, o.approvedBy?.name ?? '', o.status, o.revoked ? `${o.revoked.name}: ${o.revoked.reason}` : '']))
  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[{ label: 'Legal documents', to: '/legal' }]}
        title="PVC compliance overrides"
        meta={list.data ? <Badge>{rows.length}</Badge> : null}
        singleLine
        actions={
          <>
            <Select className="w-36" value={values.status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })} aria-label="Status">
              <option value="">Any status</option>
              {['Active', 'Scheduled', 'Expired', 'Revoked'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
            {allow('Export') ? <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>Export CSV</Button> : null}
          </>
        }
      />
      <PageSwitch items={PVC_PAGES} active="/legal/pvc/overrides" />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={rows}
            rowKey={(o: Override) => o.overrideId}
            minWidth={1000}
            empty={<EmptyState icon="key" title="No overrides" description="Overrides are time-limited, need a reason and are granted from the person record by the roles named in the PVC policy." />}
            columns={[
              { key: 'p', header: 'Person', cell: (o: Override) => <Link to={`/legal/pvc/persons/${enc(o.personId)}`} className="font-medium text-ink hover:text-brand-700">{o.person?.name ?? o.personId}</Link> },
              { key: 'k', header: 'Type', cell: (o: Override) => o.kind },
              { key: 'r', header: 'Reason', cell: (o: Override) => <span className="block max-w-[22rem] text-xs text-muted">{o.reason}</span> },
              { key: 'd', header: 'Valid', cell: (o: Override) => <span className="text-xs whitespace-nowrap">{day(o.startDate)} → {day(o.endDate)}</span> },
              { key: 'a', header: 'Approved by', cell: (o: Override) => <span className="text-xs">{o.approvedBy?.name} · {when(o.approvedBy?.at)}</span> },
              { key: 's', header: 'Status', cell: (o: Override) => <PvcPill status={o.status} /> },
            ]}
          />
        )}
      </Card>
    </div>
  )
}
