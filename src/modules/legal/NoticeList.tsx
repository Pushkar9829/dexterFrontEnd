// client 14.12.2026 (4:07 pm): Notice tab of Legal documents — notices (other documents, category "Legal Notice")
// in the client's table format: S.N., ATM ID & Site ID, Franchise & Location, City / State, Notice type, Issuing
// authority, Notice date, Reply due date, Status, View.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { CRISP_CARD, CRISP_SCOPE, Card, DataTable, EmptyState, ErrorState, Pagination, Select } from '@/ds/ui'
import { ListBar } from '@/ds/ListBar'
import { useMasterOptions } from '@/lib/masters'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { OTHER_BASE, OTHER_STATUSES } from './OtherList'
import { registerPath } from './data'
import { FileButton, StatusPill, day, enc, istDay, useLegalAccess, type OtherRec } from './shared'

/** Fallback of the admin-editable 'noticeTypes' master. */
const NOTICE_TYPES = ['Legal Notice', 'Demand Notice', 'Show Cause Notice', 'Termination Notice', 'Other']
const FILTERS = ['nstatus', 'ntype', 'q', 'due'] as const
type DirSite = { siteId: string; location?: string; district?: string; city?: string; state?: string }
const CLOSED = ['Verified', 'Archived']
const overdue = (r: OtherRec) => !!r.replyDueDate && r.replyDueDate < istDay() && !CLOSED.includes(r.status)

export default function NoticeList() {
  const pick = useColumnPick('legal-notices')
  const navigate = useNavigate()
  const a = useLegalAccess()
  const { values, page, update } = useUrlFilters(FILTERS)
  const noticeTypes = useMasterOptions('noticeTypes', { current: values.ntype || undefined, fallback: NOTICE_TYPES }).options
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const list = useApi(
    () =>
      fetchAll<OtherRec>(registerPath(a.franchisee, 'other-docs'), { sort: '-createdAt' }).then((x) =>
        x.filter((r) => r.category === 'Legal Notice'),
      ),
    [a.franchisee],
  )
  const dir = useApi(
    () =>
      a.franchisee
        ? Promise.resolve([] as DirSite[])
        : get<{ items: DirSite[] }>('/sites/directory')
            .then((x) => x.items)
            .catch(() => [] as DirSite[]),
    [a.franchisee],
  )
  const sites = useMemo(() => new Map((dir.data ?? []).map((s) => [s.siteId, s])), [dir.data])
  const all = list.data ?? []
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return [...all]
      .sort((x, y) => String(y.issueDate ?? '').localeCompare(String(x.issueDate ?? '')))
      .filter((r) => {
        if (values.nstatus && r.status !== values.nstatus) return false
        if (values.ntype && (r.noticeType || '') !== values.ntype) return false
        if (values.due === 'overdue' && !overdue(r)) return false
        if (
          q &&
          !`${r.otherId} ${r.siteId} ${r.atmId} ${r.franchiseeName} ${r.docTitle} ${r.docRefNumber} ${r.issuingAuthority} ${r.noticeType ?? ''}`
            .toLowerCase()
            .includes(q)
        )
          return false
        return true
      })
  }, [all, values])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.nstatus || values.ntype || values.due)
  const open = (r: OtherRec) => `${OTHER_BASE}/${enc(r.otherId)}${a.report ? '?source=report' : ''}`
  const place = (r: OtherRec) => sites.get(r.siteId)

  return (
    // 19.12.2026 (design system): crisp card; one-line toolbar (count, status, search, Filters)
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} ${CRISP_SCOPE}`}>
      <ListBar
        count={rows.length}
        noun={['notice', 'notices']}
        view={
          <Select
            className="w-44! shrink-0"
            value={values.nstatus}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ nstatus: e.target.value })}
            aria-label="Status"
          >
            <option value="">Any status ({all.length})</option>
            {OTHER_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s} ({all.filter((r) => r.status === s).length})
              </option>
            ))}
          </Select>
        }
        search={{
          value: search.draft,
          onChange: search.onChange,
          placeholder: 'Search site, ATM, franchise, notice or reference number',
          label: 'Search notices',
        }}
      >
        <FiltersButton count={[values.ntype, values.due].filter(Boolean).length} onReset={() => update({ ntype: '', due: '' })}>
          <FilterField label="Notice type">
            <Select
              value={values.ntype}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ ntype: e.target.value })}
              aria-label="Notice type"
            >
              <option value="">Any notice type</option>
              {noticeTypes.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </FilterField>
          <FilterField label="Reply due date">
            <Select
              value={values.due}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ due: e.target.value })}
              aria-label="Reply due date"
            >
              <option value="">Any due date</option>
              <option value="overdue">Reply overdue ({all.filter(overdue).length})</option>
            </Select>
          </FilterField>
        </FiltersButton>
        <ColumnsPick pick={pick} />
      </ListBar>
      {list.error && !list.data ? (
        <ErrorState message={list.error} onRetry={list.reload} />
      ) : (
        <DataTable
          numberFrom={(page - 1) * limit}
          loading={list.loading && !list.data}
          rows={pageRows}
          rowKey={(r: OtherRec) => r.otherId}
          onRowClick={(r: OtherRec) => navigate(open(r))}
          minWidth={1180}
          empty={
            <EmptyState
              icon={filtered ? 'search' : 'fileText'}
              title={filtered ? 'No matching notices' : 'No notices yet'}
              description={filtered ? 'Try another search or filter.' : 'Notices uploaded with "+ Notice" show up here.'}
            />
          }
          columns={pickColumns(pick, [
            {
              key: 'sn',
              header: 'S.N.',
              cell: (r: OtherRec) => <span className="tabular-nums text-muted">{(page - 1) * limit + pageRows.indexOf(r) + 1}</span>,
            },
            {
              key: 'site',
              header: 'ATM ID & Site ID',
              cell: (r: OtherRec) => (
                <span className="block">
                  <span className="block font-medium text-ink tabular-nums">{r.atmId || 'ATM pending'}</span>
                  <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{r.siteId}</span>
                </span>
              ),
            },
            {
              key: 'fr',
              header: 'Franchise & Location',
              cell: (r: OtherRec) => (
                <span className="block max-w-[14rem]">
                  <span className="block truncate text-ink" title={r.franchiseeName}>
                    {r.franchiseeName || '—'}
                  </span>
                  <span className="block truncate text-caption text-muted">{place(r)?.location || '—'}</span>
                </span>
              ),
            },
            {
              key: 'city',
              header: 'City / State',
              cell: (r: OtherRec) => {
                const s = place(r)
                return (
                  <span className="block max-w-[9rem] text-ink-soft">
                    {s ? [s.city || s.district, s.state].filter(Boolean).join(', ') : '—'}
                  </span>
                )
              },
            },
            {
              key: 'type',
              header: 'Notice Type',
              cell: (r: OtherRec) => <span className="block max-w-[9rem] text-ink">{r.noticeType || 'Legal Notice'}</span>,
            },
            {
              key: 'auth',
              header: 'Issuing Authority',
              cell: (r: OtherRec) => <span className="block max-w-[12rem] text-ink-soft">{r.issuingAuthority || '—'}</span>,
            },
            {
              key: 'date',
              header: 'Notice Date',
              cell: (r: OtherRec) => <span className="whitespace-nowrap tabular-nums">{r.issueDate ? day(r.issueDate) : '—'}</span>,
            },
            {
              key: 'reply',
              header: 'Reply Due Date',
              cell: (r: OtherRec) => (
                <span
                  className={overdue(r) ? 'whitespace-nowrap font-medium text-danger-700 tabular-nums' : 'whitespace-nowrap tabular-nums'}
                >
                  {r.replyDueDate ? day(r.replyDueDate) : '—'}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              cell: (r: OtherRec) => (
                <span className="whitespace-nowrap">{overdue(r) ? <StatusPill status="Overdue" /> : <StatusPill status={r.status} />}</span>
              ),
            },
            {
              key: 'view',
              header: 'Notice',
              cell: (r: OtherRec) => {
                const f = r.documents?.[0]
                return f ? (
                  <span onClick={(e) => e.stopPropagation()}>
                    <FileButton file={{ fileId: f.fileId, name: f.name }} />
                  </span>
                ) : (
                  <span className="text-subtle">—</span>
                )
              },
            },
          ])}
        />
      )}
      {rows.length > 0 ? (
        <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
      ) : null}
    </Card>
  )
}
