// MIS & Reports › WLA statement (`/operations/wla-statements/report`), client 14.12.2026: the WLA statement table as a
// report — view only. No upload, review, process, withdraw or replace here; the statement opens read-only and the
// table downloads as CSV (opens in Excel) for follow-up.
import { useMemo } from 'react'
import { periodLabel, useWlaStatements, wlaLoader, WLA_STATUSES, type WlaStatement } from '@/data/wlaStatements'
import { opsCan } from '../intel/opsData'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { REPORTS_CRUMB } from '@/modules/reports/shared'
import { NoAccess, contains, onSelect, siteInfo, useFranchiseContacts } from '../shared'
import { useEodRights } from '../eod/common'
import { exportWlaTable, useWlaColumns } from './wlaTable'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'

const FILTERS = ['q', 'period', 'status', 'state'] as const

export default function WlaReport() {
  const list = useWlaStatements()
  const load = wlaLoader.use()
  const rights = useEodRights('WLA Statement')
  const contacts = useFranchiseContacts()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(20)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const periods = useMemo(() => [...new Set(list.map((x) => x.period))].sort().reverse(), [list])
  const states = useMemo(() => [...new Set(list.map((x) => siteInfo(x.atmId || x.siteId).state).filter(Boolean))].sort(), [list])
  const rows = useMemo(
    () =>
      list.filter(
        (x) =>
          (!values.period || x.period === values.period) &&
          (!values.status || x.status === values.status) &&
          (!values.state || siteInfo(x.atmId || x.siteId).state === values.state) &&
          contains(values.q, x.id, x.franchiseName, x.atmId, x.siteId, x.file.name, siteInfo(x.atmId || x.siteId).location),
      ),
    [list, values.period, values.status, values.state, values.q],
  )
  const columns = useWlaColumns({ rows, contacts })

  if (!rights.view) return <NoAccess what="the WLA statement report" />
  const canDownload = rights.export || opsCan('MIS & Reports', 'Export')
  const filtered = Boolean(values.q || values.period || values.status || values.state)

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info="View only. Statements open read-only; download the MIS to follow up in Operations."
        title="WLA statement report"
        singleLine
        breadcrumbs={[REPORTS_CRUMB, { label: 'WLA statement' }]}
        meta={<Badge>{rows.length} statements</Badge>}
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void wlaLoader.reload()}>
            Refresh
          </Button>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['statement', 'statements']}
          view={
            <Select
              className="w-48! shrink-0"
              value={values.status}
              onChange={onSelect((status) => update({ status }))}
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {WLA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search franchise, ATM, location, file',
            label: 'Search statements',
          }}
        >
          <FiltersButton count={[values.period, values.state].filter(Boolean).length} onReset={() => update({ period: '', state: '' })}>
            <FilterField label="Month">
              <Select value={values.period} onChange={onSelect((period) => update({ period }))} aria-label="Month">
                <option value="">All months</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {periodLabel(p)}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="State">
              <Select value={values.state} onChange={onSelect((state) => update({ state }))} aria-label="State">
                <option value="">All states</option>
                {states.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {canDownload ? (
            <Button
              className="shrink-0"
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!rows.length}
              onClick={() => exportWlaTable(rows, contacts, `wla-statement-report${values.period ? `-${values.period}` : ''}`)}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {load.error && list.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0">
            Could not refresh WLA statements: {load.error}
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load WLA statements: ${load.error}`} onRetry={() => void wlaLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !list.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(x: WlaStatement) => x.id}
            minWidth={1200}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'fileText'}
                title={filtered ? 'No matching statements' : 'No statements'}
                description={filtered ? 'Try another search or month.' : 'Uploaded WLA statements show up here.'}
              />
            }
            columns={columns}
          />
        )}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
