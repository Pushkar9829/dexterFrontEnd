import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Timeline } from '@/ds/Timeline'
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
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { fmtDate } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { csvDate, message } from './shared'
import {
  lookupFranchise,
  mappingIds,
  mappingView,
  nameFrom,
  refLabel,
  TRANSFER_TYPE_LIST,
  useFranchiseLookup,
  type ApiTransfer,
} from './transferShared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { ALL_SCOPES } from '@/modules/franchise/transfer/model'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Transfer history (/franchise/transfers/history): permanent record of every decided transfer (§6.3). Same columns,
// filters (search, type, status, scope, decision-date range) and CSV as the current screen; "View history" shows the
// mapping history of every node involved (the subjects plus every node the approval moved), read from each franchise
// record on the server. Without a backend the current screen is shown.

const HIST_STATUSES = ['Completed', 'Approved', 'Rejected'] as const
const FILTERS = ['q', 'type', 'status', 'scope', 'from', 'to'] as const
const nodesOf = (t: ApiTransfer) => [...new Set([...t.subjectIds, ...(t.result?.remapped ?? [])])]

export default function TransferHistoryPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <TransferHistory />
}

function TransferHistory() {
  const toast = useToast()
  const { values, page, update, clear } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [open, setOpen] = useState<ApiTransfer | null>(null)
  const [exporting, setExporting] = useState(false)

  const list = useApi(
    () =>
      fetchAll<ApiTransfer>('/transfers', { sort: '-requestedOn' }).then((all) =>
        all.filter((t) => (HIST_STATUSES as readonly string[]).includes(t.status)),
      ),
    [],
  )
  const all = list.data ?? []
  const names = useFranchiseLookup(all.flatMap((t) => [...t.subjectIds, ...mappingIds(t)]))
  const rows = useMemo(() => all.map((t) => ({ t, v: mappingView(t, names) })), [all, names])

  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    return rows.filter(({ t, v }) => {
      if (values.type && t.type !== values.type) return false
      if (values.status && t.status !== values.status) return false
      if (values.scope && t.scope !== values.scope) return false
      const d = (t.adminApproval?.at ?? t.requestedOn ?? '').slice(0, 10)
      if (values.from && d < values.from) return false
      if (values.to && d > values.to) return false
      if (q) {
        const hay = [
          t.transferId,
          t.type,
          t.current?.id,
          t.current?.name,
          t.next?.id,
          t.next?.name,
          v.curSmf?.name,
          v.curMf?.name,
          v.newSmf?.name,
          v.newMf?.name,
          t.reason,
          t.emailRef,
          t.adminApproval?.by,
          ...t.subjectIds,
          ...t.subjectIds.map((id) => nameFrom(names, id)),
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [rows, names, values.q, values.type, values.status, values.scope, values.from, values.to])
  const pageRows = filtered.slice((page - 1) * limit, page * limit)
  const filteredOn = Boolean(values.q || values.type || values.status || values.scope || values.from || values.to)
  const clearAll = () => {
    search.reset()
    clear()
  }

  // CSV: "Previous ownership history" needs each node's mapping history → read the franchises involved first.
  const exportCsv = async () => {
    if (!filtered.length) return void toast.info('No records to export')
    setExporting(true)
    try {
      const ids = [...new Set(filtered.flatMap(({ t }) => nodesOf(t)))]
      const full: Record<string, Awaited<ReturnType<typeof lookupFranchise>>> = {}
      for (let i = 0; i < ids.length; i += 8) {
        const part = ids.slice(i, i + 8)
        const got = await Promise.all(part.map((id) => lookupFranchise(id)))
        part.forEach((id, k) => (full[id] = got[k]))
      }
      const ownership = (t: ApiTransfer) =>
        nodesOf(t)
          .map((id) => {
            const f = full[id]
            if (!f) return ''
            return `${f.name}: ${[...(f.mappingHistory ?? [])]
              .reverse()
              .map((h) => `${h.to?.name ?? h.to?.id} (${(h.at ?? '').slice(0, 10)})`)
              .join(' → ')}`
          })
          .filter(Boolean)
          .join(' | ')
      downloadCsv(
        `transfer-history-${csvDate()}`,
        [
          'Transfer Request No',
          'Type',
          'Subject',
          'Old Parent ID',
          'Old Parent',
          'New Parent ID',
          'New Parent',
          'Old SMF',
          'Old MF',
          'New SMF',
          'New MF',
          'NOC Document',
          'Email Reference',
          'Correspondence',
          'Approved / Rejected By',
          'Decision Date',
          'Effective Date',
          'Transfer Reason',
          'Status',
          'Previous Ownership History',
        ],
        filtered.map(({ t, v }) => [
          t.transferId,
          t.type,
          t.subjectIds.map((id) => nameFrom(names, id)).join('; '),
          t.current?.id ?? '',
          t.current?.name ?? '',
          t.next?.id ?? '',
          t.next?.name ?? '',
          refLabel(v.curSmf),
          refLabel(v.curMf),
          refLabel(v.newSmf),
          refLabel(v.newMf),
          t.documents?.noc ?? (t.nocOverride ? 'Override — no NOC' : ''),
          t.emailRef ?? '',
          t.correspondence ?? '',
          t.adminApproval?.by ?? '',
          (t.adminApproval?.at ?? '').slice(0, 10),
          t.effectiveDate,
          t.reason,
          t.status,
          ownership(t),
        ]),
      )
      toast.success(`${filtered.length} history record(s) exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Mapping history"
        info="Permanent record of every decided transfer. No mapping is ever deleted; only the current mapping changes."
        breadcrumbs={[
          { label: 'Master data', to: '/franchise/master-data' },
          { label: 'Franchise mapping', to: '/franchise/mapping' },
        ]}
        singleLine
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
            Refresh
          </Button>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['transfer', 'transfers']}
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search tRF no, party, parent…',
            label: 'Search transfer history',
          }}
        >
          <FiltersButton
            count={[values.type, values.status, values.scope, values.from, values.to].filter(Boolean).length}
            onReset={() => update({ type: '', status: '', scope: '', from: '', to: '' })}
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
            <FilterField label="Status">
              <Select
                value={values.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
                aria-label="Status"
              >
                <option value="">All status</option>
                {HIST_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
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
            <FilterField label="Decision date">
              <span className="flex items-center gap-1.5 text-xs whitespace-nowrap text-muted">
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ from: e.target.value })}
                  aria-label="Decision date from"
                />
                –
                <Input
                  type="date"
                  className="min-w-0 flex-1"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ to: e.target.value })}
                  aria-label="Decision date to"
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
            rows={pageRows}
            rowKey={(r: { t: ApiTransfer }) => r.t.transferId}
            minWidth={1500}
            empty={
              <EmptyState
                icon={filteredOn ? 'search' : 'history'}
                title={filteredOn ? 'No transfer history matches the filters' : 'No decided transfers yet'}
                description={filteredOn ? 'Try another search or filter.' : 'Completed, approved and rejected transfers are kept here.'}
                action={
                  filteredOn ? (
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
                header: 'Request no',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <Link
                    to={`/franchise/mapping/${encodeURIComponent(t.transferId)}`}
                    className="font-medium whitespace-nowrap text-brand-700 tabular-nums hover:underline"
                  >
                    {t.transferId}
                  </Link>
                ),
              },
              { key: 'type', header: 'Type', cell: ({ t }: { t: ApiTransfer }) => <span className="whitespace-nowrap">{t.type}</span> },
              {
                key: 'old',
                header: 'Old parent',
                cell: ({ t }: { t: ApiTransfer }) => <IdName id={t.current?.id} name={t.current?.name} />,
              },
              { key: 'new', header: 'New parent', cell: ({ t }: { t: ApiTransfer }) => <IdName id={t.next?.id} name={t.next?.name} /> },
              {
                key: 'oldsm',
                header: 'Old SMF / MF',
                cell: ({ v }: { v: ReturnType<typeof mappingView> }) => <SmfMf smf={v.curSmf?.name} mf={v.curMf?.name} />,
              },
              {
                key: 'newsm',
                header: 'New SMF / MF',
                cell: ({ v }: { v: ReturnType<typeof mappingView> }) => <SmfMf smf={v.newSmf?.name} mf={v.newMf?.name} />,
              },
              {
                key: 'noc',
                header: 'NOC',
                cell: ({ t }: { t: ApiTransfer }) =>
                  t.documents?.noc ? (
                    <span className="block max-w-[10rem] truncate" title={t.documents.noc}>
                      {t.documents.noc}
                    </span>
                  ) : t.nocOverride ? (
                    <Badge tone="violet">Override</Badge>
                  ) : (
                    '—'
                  ),
              },
              {
                key: 'email',
                header: 'Email communication',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="block max-w-[10rem] truncate" title={t.emailRef || undefined}>
                    {t.emailRef || '—'}
                  </span>
                ),
              },
              {
                key: 'by',
                header: 'Approved by',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="whitespace-nowrap">{t.adminApproval?.decision === 'Approved' ? t.adminApproval.by : '—'}</span>
                ),
              },
              {
                key: 'at',
                header: 'Approval date',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="whitespace-nowrap">{t.adminApproval?.decision === 'Approved' ? fmtDate(t.adminApproval.at) : '—'}</span>
                ),
              },
              {
                key: 'eff',
                header: 'Effective',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="whitespace-nowrap">{t.effectiveDate ? fmtDate(t.effectiveDate) : '—'}</span>
                ),
              },
              {
                key: 'reason',
                header: 'Reason',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="block max-w-[14rem] truncate" title={t.reason}>
                    {t.reason}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                cell: ({ t }: { t: ApiTransfer }) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={t.status} />
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: ({ t }: { t: ApiTransfer }) => (
                  <Button size="sm" variant="brand-outline" icon="history" onClick={() => setOpen(t)}>
                    View history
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

      {open ? <OwnershipModal t={open} onClose={() => setOpen(null)} /> : null}
    </div>
  )
}

const IdName = ({ id, name }: { id?: string; name?: string }) => (
  <span className="block">
    <span className="block font-medium whitespace-nowrap tabular-nums">{id || '—'}</span>
    <span className="block max-w-[12rem] truncate text-caption text-muted" title={name}>
      {name}
    </span>
  </span>
)
const SmfMf = ({ smf, mf }: { smf?: string; mf?: string }) => (
  <span className="block max-w-[12rem] text-label">
    <span className="block truncate" title={smf}>
      SMF: {smf ?? '—'}
    </span>
    <span className="block truncate" title={mf}>
      MF: {mf ?? '—'}
    </span>
  </span>
)

/** Mapping history of every node involved (fresh from the server). */
function OwnershipModal({ t, onClose }: { t: ApiTransfer; onClose: () => void }) {
  const ids = nodesOf(t)
  const data = useApi(() => Promise.all(ids.map((id) => lookupFranchise(id, true).then((f) => [id, f] as const))), [t.transferId])
  return (
    <Modal
      title={`Previous ownership — ${t.transferId}`}
      description="Mapping history of every node involved; old mappings are never deleted."
      onClose={onClose}
      size="lg"
      footer={
        <Button icon="x" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {!data.data ? (
        data.error ? (
          <ErrorState message={data.error} onRetry={data.reload} />
        ) : (
          <Loading />
        )
      ) : (
        <div className="space-y-4">
          {data.data.map(([id, f]) => (
            <div key={id}>
              <p className="mb-1.5 text-body font-semibold text-ink">
                {f?.name ?? nameFrom({}, id)} <span className="font-normal text-muted">({f?.code ?? id})</span>
              </p>
              {f ? (
                f.mappingHistory?.length ? (
                  <Timeline
                    items={f.mappingHistory.map((h) => ({
                      at: h.at,
                      by: `${h.by}${h.approvedBy ? `, approved by ${h.approvedBy}` : ''}`,
                      text: `${h.from ? `${h.from.name ?? h.from.id} → ` : ''}${h.to?.name ?? h.to?.id ?? '—'}`,
                      detail: `${h.reason ?? ''}${h.transferId ? ` (${h.transferId})` : ''}`,
                    }))}
                  />
                ) : (
                  <p className="text-label text-muted">No mapping changes recorded.</p>
                )
              ) : (
                <p className="text-label text-muted">Not a network node (e.g. Team Leader), or not visible to your role.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </Modal>
  )
}
