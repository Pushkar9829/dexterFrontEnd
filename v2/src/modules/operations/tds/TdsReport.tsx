// MIS & Reports › TDS letters (`/operations/tds/report`), client 14.12.2026: the TDS letters table as a report — view
// only. No upload, review, replace or withdraw here; the letter opens read-only and the table downloads as CSV (opens
// in Excel) for follow-up. Same rows as the operations list: the current letter per ATM + month and rectifications.
import { useMemo, useState } from 'react'
import { tdsLoader, useTdsLetters } from '@/data/tdsLetters'
import { periodLabel } from '@/data/wlaStatements'
import { useRole } from '@/lib/rbac'
import { opsCan } from '@/pages/operations/intel/opsData'
import { CRISP_CARD, CRISP_SCOPE, Alert, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Field, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { REPORTS_CRUMB } from '~/modules/reports/shared'
import { NoAccess, contains, onSelect, siteInfo, todayIso, useFranchiseContacts } from '../shared'
import { useEodRights } from '../eod/common'
import { monthOptions } from '../sumitForm'
import { TDS_ROW_STATUSES, exportTdsTable, useTdsColumns, useTdsRows, type TdsRow } from './tdsTable'

const FILTERS = ['q', 'month', 'atm', 'state', 'up'] as const

export default function TdsReport() {
  const docs = useTdsLetters()
  const load = tdsLoader.use()
  const role = useRole()
  const rights = useEodRights('TDS Letter')
  const contacts = useFranchiseContacts()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(20)
  const month = values.month || todayIso().slice(0, 7)
  const [q, setQ] = useState(values.q)
  const allRows = useTdsRows(docs, month)
  const rows = useMemo(
    () =>
      allRows.filter(
        (r) =>
          (!values.atm || r.d.atmId === values.atm) &&
          (!values.state || siteInfo(r.d.atmId).state === values.state) &&
          (!values.up || r.status === values.up) &&
          contains(values.q, r.d.atmId, r.d.franchiseName, r.d.file.name, siteInfo(r.d.atmId).location),
      ),
    [allRows, values.atm, values.state, values.up, values.q],
  )
  const columns = useTdsColumns({ rows, contacts })

  if (!rights.view || role === 'Franchisee') return <NoAccess what="the TDS letters report" />
  const canDownload = rights.export || opsCan('MIS & Reports', 'Export')
  const opts = (xs: (string | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort()
  const filtered = Boolean(values.q || values.atm || values.state || values.up)

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="TDS letters report"
        singleLine
        breadcrumbs={[REPORTS_CRUMB, { label: 'TDS letters' }]}
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void tdsLoader.reload()}>
            Refresh
          </Button>
        }
      />
      <p className="-mt-1 mb-2 shrink-0 truncate text-[12px] text-muted">View only. Current letters and the ones under rectification; letters open read-only.</p>

      <Card className={`mb-3 shrink-0 ${CRISP_CARD}`}>
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Field label="Month & Year">
            <Select value={month} onChange={onSelect((m) => update({ month: m === todayIso().slice(0, 7) ? '' : m }))}>
              {monthOptions(month).map((m) => (
                <option key={m} value={m}>
                  {periodLabel(m)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="ATM ID">
            <Select value={values.atm} onChange={onSelect((atm) => update({ atm }))}>
              <option value="">All ATMs</option>
              {opts(allRows.map((r) => r.d.atmId)).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="State">
            <Select value={values.state} onChange={onSelect((state) => update({ state }))}>
              <option value="">All states</option>
              {opts(allRows.map((r) => siteInfo(r.d.atmId).state)).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={values.up} onChange={onSelect((up) => update({ up }))}>
              <option value="">All</option>
              {TDS_ROW_STATUSES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Search">
            <SearchInput value={q} onChange={(v: string) => (setQ(v), update({ q: v }, { replace: true }))} placeholder="Franchise, ATM, file" aria-label="Search letters" />
          </Field>
        </div>
        {filtered ? (
          <div className="flex justify-end px-4 pb-3">
            <Button
              variant="secondary"
              size="sm"
              icon="x"
              onClick={() => {
                setQ('')
                update({ q: '', atm: '', state: '', up: '' })
              }}
            >
              Reset
            </Button>
          </div>
        ) : null}
      </Card>

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <CardHeader
          icon="fileText"
          tone="brand"
          title={`TDS Letters – ${periodLabel(month)}`}
          action={
            <span className="flex items-center gap-3">
              <span className="text-[12px] text-muted">Total Records: <strong className="text-ink">{rows.length}</strong></span>
              {canDownload ? (
                <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportTdsTable(rows, contacts, `tds-letters-report-${month}`)}>
                  Export CSV
                </Button>
              ) : null}
            </span>
          }
        />
        {load.error && docs.length ? <Alert tone="error" className="m-3 mb-0 shrink-0">Could not refresh TDS letters: {load.error}</Alert> : null}
        {load.error && !docs.length ? (
          <ErrorState message={load.error} onRetry={() => void tdsLoader.reload()} />
        ) : (
          <DataTable
            loading={load.loading && !docs.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(r: TdsRow) => r.key}
            minWidth={1200}
            empty={<EmptyState icon={filtered ? 'search' : 'fileText'} title={filtered ? 'No matching letters' : 'No TDS letters for this month'} description={filtered ? 'Try resetting the filters.' : 'Current letters and the ones under rectification show here.'} />}
            columns={columns}
          />
        )}
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
    </div>
  )
}
