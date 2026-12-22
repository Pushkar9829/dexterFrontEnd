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
import {
  nameFrom,
  refLabel,
  stageText,
  TRANSFER_STATUSES,
  TRANSFER_TYPE_LIST,
  useFranchiseLookup,
  type ApiTransfer,
} from './transferShared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { ALL_SCOPES } from '@/modules/franchise/transfer/model'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Transfer & Portability list (/franchise/mapping). Same data as the current screen (GET /transfers, all requests,
// filtered in the browser as before): status tiles → tabs with counts, search (ID, type, party, parents, reason,
// requester), type, status, scope and request-date range, Export CSV, Mapping history, New transfer request.
// Filters, tab and page live in the URL. Without a backend the current screen is shown.

const FILTERS = ['tab', 'q', 'type', 'status', 'scope', 'from', 'to'] as const

export default function TransferListPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <TransferList />
}

function TransferList() {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useRights('Franchise')
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [exporting, setExporting] = useState(false)

  const list = useApi(() => fetchAll<ApiTransfer>('/transfers', { sort: '-requestedOn' }), [])
  const all = list.data ?? []
  const names = useFranchiseLookup(all.flatMap((t) => t.subjectIds))
  const subjectText = (t: ApiTransfer) => t.subjectIds.map((id) => nameFrom(names, id)).join(', ')

  const tab = (TRANSFER_STATUSES as string[]).includes(values.tab) ? values.tab : 'all'
  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    return all.filter((t) => {
      if (tab !== 'all' && t.status !== tab) return false
      if (values.type && t.type !== values.type) return false
      if (values.scope && t.scope !== values.scope) return false
      const d = (t.requestedOn ?? '').slice(0, 10)
      if (values.from && d < values.from) return false
      if (values.to && d > values.to) return false
      if (q) {
        const hay = [
          t.transferId,
          t.type,
          t.current?.name,
          t.current?.id,
          t.next?.name,
          t.next?.id,
          t.reason,
          t.requestedBy,
          ...t.subjectIds,
          ...t.subjectIds.map((id) => nameFrom(names, id)),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [all, names, tab, values.q, values.type, values.scope, values.from, values.to])
  const rows = filtered.slice((page - 1) * limit, page * limit)
  const filteredOn = Boolean(values.q || values.type || values.scope || values.from || values.to)
  const clearAll = () => {
    search.reset()
    clear()
  }

  const exportCsv = () => {
    if (!filtered.length) return void toast.info('No records to export')
    setExporting(true)
    try {
      downloadCsv(
        `transfer-requests-${csvDate()}`,
        [
          'Request ID',
          'Request Date',
          'Type',
          'Subject',
          'Scope',
          'Current Parent',
          'New Parent',
          'Stage',
          'Status',
          'Effective Date',
          'Reason',
          'Requested By',
        ],
        filtered.map((t) => [
          t.transferId,
          (t.requestedOn ?? '').slice(0, 10),
          t.type,
          t.subjectIds.map((id) => `${nameFrom(names, id)} (${id})`).join('; '),
          t.scope,
          refLabel(t.current),
          refLabel(t.next),
          stageText(t),
          t.status,
          t.effectiveDate,
          t.reason,
          t.requestedBy,
        ]),
      )
      toast.success(`${filtered.length} transfer request(s) exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  const tabs = [
    { value: 'all', label: 'All requests', count: list.data ? all.length : undefined },
    ...TRANSFER_STATUSES.map((s) => ({ value: s, label: s, count: list.data ? all.filter((t) => t.status === s).length : undefined })),
  ]

  const waiting = all.filter((t) => t.status === 'Pending' || t.status === 'Under Review').length

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Franchise mapping"
        breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]}
        info="NOC-based transfer of SMF, MF and FR networks with Super Admin approval. Old mappings are never deleted."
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
            <Button variant="brand-outline" size="sm" icon="history" onClick={() => navigate('/franchise/mapping/history')}>
              Mapping history
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/franchise/mapping/new')}>
                New transfer request
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['request', 'requests']}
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
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search iD, party, parent, reason…',
            label: 'Search transfers',
          }}
        >
          <FiltersButton
            count={[values.type, values.scope, values.from, values.to].filter(Boolean).length}
            onReset={() => update({ type: '', scope: '', from: '', to: '' })}
          >
            <FilterField label="Transfer type">
              <Select
                value={values.type}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })}
                aria-label="Transfer type"
              >
                <option value="">All types</option>
                {TRANSFER_TYPE_LIST.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Scope">
              <Select
                value={values.scope}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ scope: e.target.value })}
                aria-label="Scope"
              >
                <option value="">All scopes</option>
                {ALL_SCOPES.map((s) => (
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
            rowKey={(t: ApiTransfer) => t.transferId}
            onRowClick={(t: ApiTransfer) => navigate(`/franchise/mapping/${encodeURIComponent(t.transferId)}`)}
            minWidth={1150}
            empty={
              <EmptyState
                icon={filteredOn ? 'search' : 'arrowLeftRight'}
                title={filteredOn || tab !== 'all' ? 'No transfer requests match the filters' : 'No transfer requests yet'}
                description={
                  filteredOn || tab !== 'all' ? 'Try another search, tab or filter.' : 'NOC-based transfers to a new parent show up here.'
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
                header: 'Request',
                cell: (t: ApiTransfer) => (
                  <span className="block">
                    <Link
                      to={`/franchise/mapping/${encodeURIComponent(t.transferId)}`}
                      className="font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                    >
                      {t.transferId}
                    </Link>
                    <span className="block text-caption whitespace-nowrap text-muted">{fmtDate(t.requestedOn)}</span>
                  </span>
                ),
              },
              { key: 'type', header: 'Type', cell: (t: ApiTransfer) => <span className="whitespace-nowrap">{t.type}</span> },
              {
                key: 'subject',
                header: 'Subject',
                cell: (t: ApiTransfer) => (
                  <span className="block max-w-[16rem] truncate" title={subjectText(t)}>
                    {subjectText(t)}
                  </span>
                ),
              },
              {
                key: 'scope',
                header: 'Scope',
                cell: (t: ApiTransfer) => <span className="whitespace-nowrap text-ink-soft">{t.scope}</span>,
              },
              {
                key: 'cur',
                header: 'Current parent',
                cell: (t: ApiTransfer) => (
                  <span className="block max-w-[12rem] truncate text-ink-soft" title={refLabel(t.current)}>
                    {t.current?.name || t.current?.id || '—'}
                  </span>
                ),
              },
              {
                key: 'next',
                header: 'New parent',
                cell: (t: ApiTransfer) => (
                  <span className="block max-w-[12rem] truncate text-ink-soft" title={refLabel(t.next)}>
                    {t.next?.name || t.next?.id || '—'}
                  </span>
                ),
              },
              {
                key: 'stage',
                header: 'Stage',
                cell: (t: ApiTransfer) => <span className="whitespace-nowrap text-ink-soft">{stageText(t)}</span>,
              },
              {
                key: 'eff',
                header: 'Effective',
                cell: (t: ApiTransfer) => (
                  <span className="whitespace-nowrap text-muted">{t.effectiveDate ? fmtDate(t.effectiveDate) : '—'}</span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                cell: (t: ApiTransfer) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={t.status} />
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (t: ApiTransfer) => (
                  <Button
                    size="sm"
                    icon="eye"
                    onClick={() => navigate(`/franchise/mapping/${encodeURIComponent(t.transferId)}`)}
                    variant="brand-outline"
                  >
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
