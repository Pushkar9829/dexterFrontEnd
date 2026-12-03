import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Input, Loading, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { fmtDate } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { csvDate, message, ToneBadge, useRights } from './shared'
import { ALL_SCOPES, nameFrom, refLabel, stageText, TRANSFER_STATUSES, TRANSFER_TONE, TRANSFER_TYPE_LIST, useFranchiseLookup, type ApiTransfer } from './transferShared'

// Transfer & Portability list (/franchise/transfers). Same data as the current screen (GET /transfers, all requests,
// filtered in the browser as before): status tiles → tabs with counts, search (ID, type, party, parents, reason,
// requester), type, status, scope and request-date range, Export CSV, Transfer history, New transfer request.
// Filters, tab and page live in the URL. Without a backend the current screen is shown.
const LegacyTransferList = lazy(() => import('@/pages/franchise/transfer/TransferList'))

const FILTERS = ['tab', 'q', 'type', 'status', 'scope', 'from', 'to'] as const

export default function TransferListPage() {
  if (!apiEnabled)
    return (
      <Suspense fallback={<Loading />}>
        <LegacyTransferList />
      </Suspense>
    )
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
      if (values.status && t.status !== values.status) return false
      if (values.scope && t.scope !== values.scope) return false
      const d = (t.requestedOn ?? '').slice(0, 10)
      if (values.from && d < values.from) return false
      if (values.to && d > values.to) return false
      if (q) {
        const hay = [t.transferId, t.type, t.current?.name, t.current?.id, t.next?.name, t.next?.id, t.reason, t.requestedBy, ...t.subjectIds, ...t.subjectIds.map((id) => nameFrom(names, id))].join(' ').toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [all, names, tab, values.q, values.type, values.status, values.scope, values.from, values.to])
  const rows = filtered.slice((page - 1) * limit, page * limit)
  const filteredOn = Boolean(values.q || values.type || values.status || values.scope || values.from || values.to)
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
        ['Request ID', 'Request Date', 'Type', 'Subject', 'Scope', 'Current Parent', 'New Parent', 'Stage', 'Status', 'Effective Date', 'Reason', 'Requested By'],
        filtered.map((t) => [t.transferId, (t.requestedOn ?? '').slice(0, 10), t.type, t.subjectIds.map((id) => `${nameFrom(names, id)} (${id})`).join('; '), t.scope, refLabel(t.current), refLabel(t.next), stageText(t), t.status, t.effectiveDate, t.reason, t.requestedBy]),
      )
      toast.success(`${filtered.length} transfer request(s) exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  const tabs = [{ value: 'all', label: 'All requests', count: list.data ? all.length : undefined }, ...TRANSFER_STATUSES.map((s) => ({ value: s, label: s, count: list.data ? all.filter((t) => t.status === s).length : undefined }))]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Transfer & portability"
        breadcrumbs={[{ label: 'Franchises', to: '/franchise' }]}
        meta={list.data ? <Badge>{all.length.toLocaleString('en-IN')}</Badge> : null}
        singleLine
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="ID, party, parent, reason…" aria-label="Search transfers" />
            <Button variant="secondary" size="sm" icon="history" onClick={() => navigate('/franchise/transfers/history')}>
              Transfer history
            </Button>
            <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
              Export CSV
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/franchise/transfers/new')}>
                New transfer request
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted">NOC-based transfer of SMF, MF and FR networks with Super Admin approval. Old mappings are never deleted.</p>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <Tabs inline value={tab} onChange={(v: string) => update({ tab: v === 'all' ? '' : v })} tabs={tabs} />
          <Select className="w-44" value={values.type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ type: e.target.value })} aria-label="Transfer type">
            <option value="">All types</option>
            {TRANSFER_TYPE_LIST.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
          <Select className="w-36" value={values.status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })} aria-label="Status">
            <option value="">All status</option>
            {TRANSFER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <Select className="w-36" value={values.scope} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ scope: e.target.value })} aria-label="Scope">
            <option value="">All scopes</option>
            {ALL_SCOPES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
          <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
            Requested
            <Input type="date" className="w-34!" value={values.from} max={values.to || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })} aria-label="Request date from" />
            –
            <Input type="date" className="w-34!" value={values.to} min={values.from || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })} aria-label="Request date to" />
          </span>
          {filteredOn || tab !== 'all' ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={rows}
            rowKey={(t: ApiTransfer) => t.transferId}
            onRowClick={(t: ApiTransfer) => navigate(`/franchise/transfers/${encodeURIComponent(t.transferId)}`)}
            minWidth={1150}
            empty={
              <EmptyState
                icon={filteredOn ? 'search' : 'arrowLeftRight'}
                title={filteredOn || tab !== 'all' ? 'No transfer requests match the filters' : 'No transfer requests yet'}
                description={filteredOn || tab !== 'all' ? 'Try another search, tab or filter.' : 'NOC-based transfers to a new parent show up here.'}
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
                    <Link to={`/franchise/transfers/${encodeURIComponent(t.transferId)}`} className="font-medium text-ink tabular-nums hover:text-brand-700">
                      {t.transferId}
                    </Link>
                    <span className="block text-[11px] text-muted">{fmtDate(t.requestedOn)}</span>
                  </span>
                ),
              },
              { key: 'type', header: 'Type', cell: (t: ApiTransfer) => <span className="whitespace-nowrap">{t.type}</span> },
              { key: 'subject', header: 'Subject', cell: (t: ApiTransfer) => <span className="block max-w-[16rem] truncate" title={subjectText(t)}>{subjectText(t)}</span> },
              { key: 'scope', header: 'Scope', cell: (t: ApiTransfer) => <span className="whitespace-nowrap text-ink-soft">{t.scope}</span> },
              { key: 'cur', header: 'Current parent', cell: (t: ApiTransfer) => <span className="block max-w-[12rem] truncate text-ink-soft" title={refLabel(t.current)}>{t.current?.name || t.current?.id || '—'}</span> },
              { key: 'next', header: 'New parent', cell: (t: ApiTransfer) => <span className="block max-w-[12rem] truncate text-ink-soft" title={refLabel(t.next)}>{t.next?.name || t.next?.id || '—'}</span> },
              { key: 'stage', header: 'Stage', cell: (t: ApiTransfer) => <span className="whitespace-nowrap text-ink-soft">{stageText(t)}</span> },
              { key: 'eff', header: 'Effective', cell: (t: ApiTransfer) => <span className="whitespace-nowrap text-muted">{t.effectiveDate ? fmtDate(t.effectiveDate) : '—'}</span> },
              { key: 'status', header: 'Status', cell: (t: ApiTransfer) => <ToneBadge map={TRANSFER_TONE} value={t.status} /> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (t: ApiTransfer) => (
                  <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => navigate(`/franchise/transfers/${encodeURIComponent(t.transferId)}`)}>
                    Open
                  </Button>
                ),
              },
            ]}
          />
        )}
        {filtered.length ? <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
    </div>
  )
}
