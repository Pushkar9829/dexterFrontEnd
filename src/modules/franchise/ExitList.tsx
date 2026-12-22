import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { fmtDate } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { csvDate, message, useRights } from './shared'
import { EXIT_STATUSES, HANDOVER, nameFrom, refLabel, useFranchiseLookup, type ApiExit } from './transferShared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { TIERS } from '@/data/franchises'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Exit management list (/franchise/exits). Same data as the current screen (GET /exits, all requests, filtered in the
// browser as before): status tiles → tabs with counts, search (exit ID, party, reason, hand-over, approver), tier,
// status, network hand-over and request-date range, Export CSV, New exit request. Filters live in the URL.
// Without a backend the current screen is shown.

const FILTERS = ['tab', 'q', 'tier', 'status', 'handover', 'from', 'to'] as const

export default function ExitListPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <ExitList />
}

function ExitList() {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useRights('Franchise')
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [exporting, setExporting] = useState(false)

  const list = useApi(() => fetchAll<ApiExit>('/exits', { sort: '-requestedOn' }), [])
  const all = list.data ?? []
  const names = useFranchiseLookup(all.map((e) => e.frId))
  const tab = (EXIT_STATUSES as string[]).includes(values.tab) ? values.tab : 'all'

  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    return all.filter((e) => {
      if (tab !== 'all' && e.status !== tab) return false
      if (values.tier && e.tier !== values.tier) return false
      if (values.handover && (e.networkTo?.kind ?? 'None') !== values.handover) return false
      const d = (e.requestedOn ?? '').slice(0, 10)
      if (values.from && d < values.from) return false
      if (values.to && d > values.to) return false
      if (q && ![e.exitId, e.frId, nameFrom(names, e.frId), e.reason, e.networkTo?.name, e.approvedBy].join(' ').toLowerCase().includes(q))
        return false
      return true
    })
  }, [all, names, tab, values.q, values.tier, values.handover, values.from, values.to])
  const rows = filtered.slice((page - 1) * limit, page * limit)
  const filteredOn = Boolean(values.q || values.tier || values.handover || values.from || values.to)
  const clearAll = () => {
    search.reset()
    clear()
  }

  const exportCsv = () => {
    if (!filtered.length) return void toast.info('No records to export')
    setExporting(true)
    try {
      downloadCsv(
        `exit-requests-${csvDate()}`,
        [
          'Exit ID',
          'Request Date',
          'Party ID',
          'Party',
          'Tier',
          'Reason',
          'Effective Date',
          'Network Hand-over To',
          'Settlement Cleared',
          'Documents Returned',
          'NOC Issued',
          'Status',
          'Approved By',
        ],
        filtered.map((e) => [
          e.exitId,
          (e.requestedOn ?? '').slice(0, 10),
          e.frId,
          nameFrom(names, e.frId),
          e.tier,
          e.reason,
          e.effectiveDate ?? '',
          e.networkTo ? refLabel(e.networkTo) : '',
          e.settlementCleared ? 'Yes' : 'No',
          e.documentsReturned ? 'Yes' : 'No',
          e.nocIssued ? 'Yes' : 'No',
          e.status,
          e.approvedBy ?? '',
        ]),
      )
      toast.success(`${filtered.length} exit request(s) exported`)
    } catch (err) {
      toast.error('Could not export', message(err))
    } finally {
      setExporting(false)
    }
  }

  const tabs = [
    { value: 'all', label: 'All exits', count: list.data ? all.length : undefined },
    ...EXIT_STATUSES.map((s) => ({ value: s, label: s, count: list.data ? all.filter((e) => e.status === s).length : undefined })),
  ]
  const open = (e: ApiExit) => navigate(`/franchise/exits/${encodeURIComponent(e.exitId)}`)

  const waiting = all.filter((e) => e.status === 'Requested' || e.status === 'Under Review').length

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Franchise exits"
        info="One exit flow for SMF, MF and FR. The network of an exiting party is handed over and every step is kept in history."
        breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]}
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {waiting ? <Badge tone="warning">{waiting.toLocaleString('en-IN')} awaiting decision</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
              Refresh
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/franchise/exits/new')}>
                New exit request
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['exit request', 'exit requests']}
          view={
            <Select
              className="w-48! shrink-0"
              value={tab}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tab: e.target.value === 'all' ? '' : e.target.value })}
              aria-label="View"
            >
              {tabs.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                  {t.count != null ? ` (${t.count.toLocaleString('en-IN')})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search exit ID, party, reason…', label: 'Search exits' }}
        >
          <FiltersButton
            count={[values.tier, values.handover, values.from, values.to].filter(Boolean).length}
            onReset={() => update({ tier: '', handover: '', from: '', to: '' })}
          >
            <FilterField label="Tier">
              <Select
                value={values.tier}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tier: e.target.value })}
                aria-label="Tier"
              >
                <option value="">All tiers</option>
                {TIERS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Network hand-over">
              <Select
                value={values.handover}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ handover: e.target.value })}
                aria-label="Network hand-over"
              >
                <option value="">Any hand-over</option>
                {HANDOVER.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Request date">
              <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
                  aria-label="Request date from"
                />
                –
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
                  aria-label="Request date to"
                />
              </span>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={rows}
            rowKey={(e: ApiExit) => e.exitId}
            onRowClick={open}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filteredOn ? 'search' : 'logOut'}
                title={filteredOn || tab !== 'all' ? 'No exit requests match the filters' : 'No exit requests yet'}
                description={
                  filteredOn || tab !== 'all'
                    ? 'Try another search, tab or filter.'
                    : 'An exit hands the network over to a new parent and closes the franchise.'
                }
                action={
                  filteredOn || tab !== 'all' ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'id',
                header: 'Exit',
                cell: (e: ApiExit) => (
                  <span className="block">
                    <Link
                      to={`/franchise/exits/${encodeURIComponent(e.exitId)}`}
                      className="font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                    >
                      {e.exitId}
                    </Link>
                    <span className="block text-caption whitespace-nowrap text-muted">{fmtDate(e.requestedOn)}</span>
                  </span>
                ),
              },
              {
                key: 'party',
                header: 'Party',
                cell: (e: ApiExit) => (
                  <span className="block">
                    <span className="block max-w-[16rem] truncate font-medium" title={nameFrom(names, e.frId)}>
                      {nameFrom(names, e.frId)}
                    </span>
                    <span className="block text-caption whitespace-nowrap text-muted tabular-nums">{e.frId}</span>
                  </span>
                ),
              },
              { key: 'tier', header: 'Tier', cell: (e: ApiExit) => <span className="whitespace-nowrap">{e.tier}</span> },
              {
                key: 'reason',
                header: 'Reason',
                cell: (e: ApiExit) => (
                  <span className="block max-w-[14rem] truncate" title={e.reason}>
                    {e.reason}
                  </span>
                ),
              },
              {
                key: 'eff',
                header: 'Effective',
                cell: (e: ApiExit) => (
                  <span className="whitespace-nowrap text-muted">{e.effectiveDate ? fmtDate(e.effectiveDate) : '—'}</span>
                ),
              },
              {
                key: 'ho',
                header: 'Network hand-over',
                cell: (e: ApiExit) => {
                  const ho = e.networkTo ? `${e.networkTo.name || e.networkTo.id} (${e.networkTo.kind})` : '—'
                  return (
                    <span className="block max-w-[14rem] truncate" title={ho}>
                      {ho}
                    </span>
                  )
                },
              },
              {
                key: 'chk',
                header: 'Checklist',
                cell: (e: ApiExit) => (
                  <span className="tabular-nums">{[e.settlementCleared, e.documentsReturned, e.nocIssued].filter(Boolean).length}/3</span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                cell: (e: ApiExit) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={e.status} />
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (e: ApiExit) => (
                  <Button size="sm" icon="eye" onClick={() => open(e)} variant="brand-outline">
                    Open
                  </Button>
                ),
              },
            ]}
          />
        )}
        {filtered.length ? (
          <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
