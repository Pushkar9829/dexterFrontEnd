// Server MIS report (API mode): GET /ops-intel/mis/reports/:key — approved / locked data only, paginated on the
// server (no 5,000-row cap), exported by the server as CSV or Excel (audited).
import { useState } from 'react'
import { get } from '@/lib/api'
import { downloadAuthed } from '@/data/docsApi'
import { opsCan } from './opsData'
import type { ReportDef } from './misReports'
import { Alert, Button, EmptyState, Input, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { fmtDay, fromRupees } from '@/lib/format'
import { usePageSize } from '@/lib/listState'
import { useApi } from '@/lib/useApi'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { onSelect } from '../shared'
import { AccessDenied, Panel } from './common'
import { Table } from '@/ds/Table'

/** Client report key → server report key (reports the server builds from approved data). */
const SERVER_KEY: Record<string, string> = {
  'cbr-master': 'cbr',
  'cbr-daily': 'cbr-daily',
  'cbr-monthly': 'cbr-monthly',
  'eod-1': 'eod-ff',
  'eod-2': 'eod-sf',
  'meod-1': 'monthly-eod',
  'meod-2': 'monthly-eod',
  'cl-master': 'cash-loading',
  alf: 'alf',
  txn: 'txn',
  'field-dispute': 'field-dispute',
  chargeback: 'chargeback',
  complaint: 'complaint',
  wla: 'wla',
  tds: 'tds',
  'postal-in': 'postal-in',
  'postal-out': 'postal-out',
  task: 'task',
}
export const serverReportKey = (clientKey: string): string | undefined => SERVER_KEY[clientKey]

type Col = { key: string; label: string }
type ServerReport = {
  key: string
  name: string
  basis: string
  funding?: string
  cols: Col[]
  total: number
  page: number
  limit: number
  pages: number
  rows: Record<string, string | number>[]
}
const fmt = (v: string | number | undefined) =>
  typeof v === 'number' ? v.toLocaleString('en-IN') : v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmtDay(v) : v || '—'

export function ServerMisReport({ def }: { def: ReportDef }) {
  const key = SERVER_KEY[def.key]!
  const toast = useToast()
  const [limit, setLimit] = usePageSize(25)
  const [page, setPage] = useState(1)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const fixedFunding = def.key === 'meod-1' ? 'Full Funding' : def.key === 'meod-2' ? 'Self Funding' : ''
  const [funding, setFunding] = useState(fixedFunding)
  const needFunding = !!def.fundingFilter && !funding
  const query = { page, limit, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(funding ? { funding } : {}) }
  const r = useApi<ServerReport | null>(
    () => (needFunding ? Promise.resolve(null) : get<ServerReport>(`/ops-intel/mis/reports/${key}`, query)),
    [key, page, limit, from, to, funding, needFunding],
  )
  const canExport = opsCan('MIS & Reports', 'Export')
  const exportAs = async (format: 'csv' | 'xlsx') => {
    const q = new URLSearchParams({ format, ...(from ? { from } : {}), ...(to ? { to } : {}), ...(funding ? { funding } : {}) })
    try {
      await downloadAuthed(`/ops-intel/mis/reports/${key}?${q}`, `${key}.${format}`)
      toast.success(`Report exported from the server (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch {
      /* the data layer already showed the error */
    }
  }
  if (!opsCan(def.module, 'View'))
    return (
      <AccessDenied
        what={def.name}
        reason={`Your role / user permissions have no “View” access to ${def.module}. Reports read only from modules you are authorised for.`}
      />
    )
  const d = r.data
  return (
    <Panel
      kind="live"
      title={d?.name ?? def.name}
      flush
      sub={<>{d ? `${d.basis} · ${d.total.toLocaleString('en-IN')} records` : 'Server report'}</>}
      action={
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            disabled={!canExport || needFunding || !d?.total}
            onClick={() => void exportAs('csv')}
            title={canExport ? 'Export CSV' : 'No export permission'}
          >
            CSV
          </Button>
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            disabled={!canExport || needFunding || !d?.total}
            onClick={() => void exportAs('xlsx')}
            title={canExport ? 'Export Excel (XLSX)' : 'No export permission'}
          >
            Excel
          </Button>
        </div>
      }
    >
      <ListBar
        summary={needFunding ? 'Select a funding model' : undefined}
        count={needFunding ? undefined : (d?.total ?? null)}
        noun={['row', 'rows']}
        view={
          def.fundingFilter && !fixedFunding ? (
            <Select
              className="w-44! shrink-0"
              invalid={needFunding}
              aria-label="Funding model (mandatory)"
              value={funding}
              onChange={onSelect((v) => (setFunding(v), setPage(1)))}
            >
              <option value="">Funding model *</option>
              <option>Full Funding</option>
              <option>Self Funding</option>
            </Select>
          ) : null
        }
      >
        <FiltersButton count={[from, to].filter(Boolean).length} onReset={() => (setFrom(''), setTo(''), setPage(1))}>
          <FilterField label="From date">
            <Input
              type="date"
              value={from}
              max={to || undefined}
              onChange={onSelect((v) => (setFrom(v), setPage(1)))}
              aria-label="From date"
            />
          </FilterField>
          <FilterField label="To date">
            <Input type="date" value={to} min={from || undefined} onChange={onSelect((v) => (setTo(v), setPage(1)))} aria-label="To date" />
          </FilterField>
        </FiltersButton>
      </ListBar>
      {r.error ? <Alert className="m-3">{r.error}</Alert> : null}
      {needFunding ? (
        <EmptyState
          icon="filter"
          title="Select a funding model"
          description="Select a funding model to load this report. Full Funding (CBR) and Self Funding (cash loading) figures are never shown together."
        />
      ) : d ? (
        <>
          <div className="scrollbar-thin max-h-[60vh] overflow-auto">
            <Table minWidth={Math.max(760, d.cols.length * 120)} className="pin-id">
              <thead>
                <tr>
                  {d.cols.map((c) => (
                    <th key={c.key} className={`sticky top-0 z-10 ${/\(INR\)/i.test(c.label) ? 'text-right' : ''}`}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.rows.map((row, i) => (
                  <tr key={i} className="hover:bg-brand-50/30">
                    {d.cols.map((c) => (
                      <td
                        key={c.key}
                        className={`whitespace-nowrap ${typeof row[c.key] === 'number' || /\(INR\)/i.test(c.label) ? 'text-right tabular-nums' : ''}`}
                      >
                        {/\(INR\)/i.test(c.label) ? fromRupees(row[c.key]) : fmt(row[c.key])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
            {d.rows.length === 0 ? (
              <EmptyState icon="search" title="No records" description="No approved records match the filters." />
            ) : null}
          </div>
          {d.total ? (
            <Pagination page={page} limit={limit} total={d.total} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} />
          ) : null}
        </>
      ) : (
        <p className="px-4 py-6 text-body text-muted">{r.loading ? 'Loading…' : ''}</p>
      )}
    </Panel>
  )
}
