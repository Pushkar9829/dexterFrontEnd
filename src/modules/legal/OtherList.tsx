import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { del } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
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
  LinkButton,
  PageHeader,
  Pagination,
  Segmented,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useMasterOptions } from '@/lib/masters'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { DateFilter } from './PvcList'
import { registerPath } from './data'
import { DeleteDialog, StatusPill, ViewOnlyNote, day, enc, useLegalAccess, type OtherRec } from './shared'

/** Every category a stored record can carry (list filter). */
export const OTHER_CATEGORIES = [
  'Bank Mandate',
  'Power of Attorney',
  'NOC Clearance',
  'Indemnity Bond',
  'Rent Agreement',
  'Board Resolution',
  'Property Deed',
  'Legal Notice',
  'Other',
  'MF Agreement',
  'SMF Agreement',
]
/** client 14.12.2026: new documents no longer use Bank Mandate, Power of Attorney, Board Resolution or Legal Notice. */
export const OTHER_NEW_CATEGORIES = ['NOC Clearance', 'Indemnity Bond', 'Rent Agreement', 'Property Deed', 'Other']
export const OTHER_STATUSES = ['Pending Review', 'Action Required', 'Verified', 'Expired', 'Archived']
/** Status words as people read them ('Action Required' is a returned document). */
export const otherStatusLabel = (s: string) => (s === 'Action Required' ? 'Returned' : s === 'Pending Review' ? 'Pending review' : s)
/** Statuses that need a reason when set by hand (server rule). */
export const OTHER_REASON_STATUSES = ['Action Required', 'Archived']
export const OTHER_BASE = '/legal/other-documents'
const FILTERS = ['q', 'status', 'site', 'category', 'franchise', 'from', 'to'] as const

/** Other legal documents register: bank mandates, POA, NOC, deeds… (GET /legal/other-docs). */
export default function OtherList() {
  const pick = useColumnPick('legal-other')
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const { values, page, update } = useUrlFilters(FILTERS)
  const categories = useMasterOptions('legalOtherCategories', {
    current: values.category || undefined,
    fallback: OTHER_CATEGORIES,
    includeHidden: true,
  }).options // filter: every category
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [deleting, setDeleting] = useState<OtherRec | null>(null)
  const list = useApi(() => fetchAll<OtherRec>(registerPath(a.franchisee, 'other-docs'), { sort: '-createdAt' }), [a.franchisee])
  const all = list.data ?? []
  const siteIds = useMemo(() => [...new Set(all.map((r) => r.siteId).filter(Boolean))].sort(), [all])
  const franchises = useMemo(() => [...new Set(all.map((r) => r.franchiseeName).filter(Boolean))].sort(), [all])
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return all.filter((r) => {
      if (values.status && r.status !== values.status) return false
      if (values.site && r.siteId !== values.site) return false
      if (values.category && r.category !== values.category) return false
      if (values.franchise && r.franchiseeName !== values.franchise) return false
      if (values.from && (!r.issueDate || r.issueDate < values.from)) return false
      if (values.to && (!r.issueDate || r.issueDate > values.to)) return false
      if (
        q &&
        !`${r.otherId} ${r.siteId} ${r.atmId} ${r.franchiseeName} ${r.docTitle} ${r.docRefNumber} ${r.issuingAuthority}`
          .toLowerCase()
          .includes(q)
      )
        return false
      return true
    })
  }, [all, values])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const count = (st: string) => all.filter((r) => r.status === st).length
  const filtered = Boolean(values.q || values.site || values.category || values.franchise || values.from || values.to)
  // One update (react-router 7: two setSearchParams calls in one tick overwrite each other): empty the filters, keep the tab.
  const clearAll = () => {
    search.reset()
    update(Object.fromEntries(FILTERS.map((k) => [k, k === 'status' ? values.status : ''])))
  }
  const rec = (r: OtherRec) => `${OTHER_BASE}/${enc(r.otherId)}${a.report ? '?source=report' : ''}`
  const exportCsv = () => {
    downloadCsv(
      'other-legal-documents',
      [
        'S.N.',
        'Record',
        'Site ID',
        'ATM ID',
        'Franchisee name',
        'Category',
        'Document title',
        'Ref number',
        'Issuing authority',
        'Issue date',
        'Expiry date',
        'Status',
        'Verified by',
        'Remark',
      ],
      rows.map((r, i) => [
        String(i + 1),
        r.otherId,
        r.siteId,
        r.atmId,
        r.franchiseeName,
        r.category,
        r.docTitle,
        r.docRefNumber,
        r.issuingAuthority,
        r.issueDate,
        r.expiryDate,
        r.status,
        r.verifiedBy ?? '',
        r.remark,
      ]),
    )
    toast.success(`Exported ${rows.length} documents`)
  }

  return (
    // 19.12.2026 (design system): crisp page; one-line toolbar (count, status, search, Filters, Export); pinned Actions
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Other legal documents"
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {count('Pending Review') ? <Badge tone="warning">{count('Pending Review')} pending review</Badge> : null}
              {count('Action Required') ? <Badge tone="warning">{count('Action Required')} returned</Badge> : null}
              {count('Expired') ? <Badge tone="danger">{count('Expired')} expired</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
              Refresh
            </Button>
            {a.create ? (
              <LinkButton to={`${OTHER_BASE}/new`} size="sm" icon="plus">
                New document
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['document', 'documents']}
          view={
            <Segmented
              neutral
              label="Status"
              value={values.status || 'all'}
              onChange={(v: string) => update({ status: v === 'all' ? '' : v })}
              options={[
                { value: 'all', label: 'All', count: all.length },
                ...OTHER_STATUSES.map((s) => ({ value: s, label: otherStatusLabel(s), count: count(s) })),
              ]}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search site, ATM, title, reference or authority',
            label: 'Search documents',
          }}
        >
          <FiltersButton
            count={[values.site, values.category, values.franchise, values.from, values.to].filter(Boolean).length}
            onReset={() => update({ site: '', category: '', franchise: '', from: '', to: '' })}
          >
            <FilterField label="Site ID">
              <Select
                value={values.site}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ site: e.target.value })}
                aria-label="Site ID"
              >
                <option value="">Site ID: all</option>
                {siteIds.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Category">
              <Select
                value={values.category}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ category: e.target.value })}
                aria-label="Category"
              >
                <option value="">Any category</option>
                {categories.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Franchisee Name">
              <Select
                value={values.franchise}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ franchise: e.target.value })}
                aria-label="Franchisee Name"
              >
                <option value="">Any franchise</option>
                {franchises.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <DateFilter
                fields={[{ key: 'iss', label: 'Issued', from: values.from, to: values.to }]}
                onChange={(_k, f, t) => update({ from: f, to: t })}
              />
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          {a.exportCsv ? (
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
            rowKey={(r: OtherRec) => r.otherId}
            onRowClick={(r: OtherRec) => navigate(rec(r))}
            minWidth={1180}
            empty={
              <EmptyState
                icon={filtered || values.status ? 'search' : 'folder'}
                title={filtered || values.status ? 'No matching documents' : 'No other legal documents yet'}
                description={
                  filtered
                    ? 'Try another search or filter.'
                    : 'Record bank mandates, powers of attorney, NOCs, deeds and similar documents per site.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" icon="x" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : a.create ? (
                    <LinkButton to={`${OTHER_BASE}/new`} size="sm" icon="plus">
                      New document
                    </LinkButton>
                  ) : null
                }
              />
            }
            columns={pickColumns(pick, [
              { key: 'sn', header: 'S.N.', cell: (r: OtherRec) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
              {
                key: 'doc',
                header: 'Document Title',
                cell: (r: OtherRec) => (
                  <span className="block max-w-[18rem]">
                    <Link to={rec(r)} className="block truncate font-medium text-ink hover:text-brand-700" title={r.docTitle}>
                      {r.docTitle}
                    </Link>
                    <span className="block truncate text-caption text-muted">
                      {r.category} · {r.otherId}
                    </span>
                  </span>
                ),
              },
              {
                key: 'site',
                header: 'Site',
                cell: (r: OtherRec) => (
                  <span className="block">
                    <span className="block whitespace-nowrap tabular-nums">{r.siteId}</span>
                    <span className="block whitespace-nowrap text-caption text-muted tabular-nums">ATM {r.atmId || 'pending'}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'Franchisee Name',
                cell: (r: OtherRec) => (
                  <span className="block max-w-[12rem] truncate" title={r.franchiseeName}>
                    {r.franchiseeName || '—'}
                  </span>
                ),
              },
              {
                key: 'ref',
                header: 'Reference',
                cell: (r: OtherRec) => (
                  <span className="block max-w-[12rem]">
                    <span className="block truncate tabular-nums" title={r.docRefNumber}>
                      {r.docRefNumber || '—'}
                    </span>
                    <span className="block truncate text-caption text-muted" title={r.issuingAuthority}>
                      {r.issuingAuthority}
                    </span>
                  </span>
                ),
              },
              { key: 'iss', header: 'Issued', cell: (r: OtherRec) => <span className="whitespace-nowrap">{day(r.issueDate)}</span> },
              { key: 'exp', header: 'Expires', cell: (r: OtherRec) => <span className="whitespace-nowrap">{day(r.expiryDate)}</span> },
              {
                key: 'st',
                header: 'Status',
                cell: (r: OtherRec) => (
                  <span className="whitespace-nowrap">
                    <StatusPill status={r.status} />
                  </span>
                ),
              },
              {
                key: 'vb',
                header: 'Verified By Staff',
                cell: (r: OtherRec) => <span className="whitespace-nowrap text-muted">{r.verifiedBy || '—'}</span>,
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: OtherRec) => (
                  <span className="flex gap-1 whitespace-nowrap" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
                    {r.status === 'Pending Review' && a.verifyOther ? (
                      <LinkButton to={rec(r)} size="sm" icon="check" variant="success-outline">
                        Verify
                      </LinkButton>
                    ) : null}
                    {a.edit && r.status !== 'Verified' ? (
                      <LinkButton
                        to={`${OTHER_BASE}/${enc(r.otherId)}/edit`}
                        size="sm"
                        icon="edit"
                        aria-label={`Edit ${r.otherId}`}
                        variant="edit-outline"
                      >
                        Edit
                      </LinkButton>
                    ) : null}
                    {a.remove ? (
                      <Button
                        size="sm"
                        icon="trash"
                        aria-label={`Delete ${r.otherId}`}
                        onClick={() => setDeleting(r)}
                        variant="danger-outline"
                      >
                        Delete
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ])}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      <DeleteDialog
        open={!!deleting}
        what={deleting ? `“${deleting.docTitle}”` : 'document'}
        onClose={() => setDeleting(null)}
        onDelete={async (reason) => {
          if (!deleting) return
          await del(`/legal/other-docs/${enc(deleting.otherId)}`, { reason })
          list.setData((d) => (d ? d.filter((x) => x.otherId !== deleting.otherId) : d))
          setDeleting(null)
          toast.success('Document deleted')
        }}
      />
    </div>
  )
}
