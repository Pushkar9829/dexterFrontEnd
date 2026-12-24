import { onLiveChange } from '@/lib/live'
import { isNetworkCrm } from '@/lib/auth'
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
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
  Select,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useApi, type Page } from '@/lib/useApi'
import { dueIn, timeAgo } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { ShareOriginalModal, UploadSignedModal, type UploadChoice } from './DocDialogs'
import { myDocs, mySites, rq, useNetworkIndex } from './data'
import {
  DOC_KINDS,
  DOC_META,
  FileButton,
  StatusPill,
  ViewOnlyNote,
  day,
  docPath,
  enc,
  errText,
  isOverdue,
  useLegalAccess,
  type DocKind,
  type LegalDoc,
} from './shared'
import { LEGAL_STATUSES } from '@/data/legal'

// One list for every sequence document (LOI, affidavit, agreement, KYC, PVC, bank mandate). Replaces the
// Legal hub tiles and the separate LOI / Affidavit / Agreement lists (same data: GET /legal/docs).
//
// Loading (staff): always the server list (GET /legal/docs, paged). The server searches ids plus franchise name, site
// location / district / state and signatory (`q`), takes "Needs action" (`needsAction=true`: action required or
// resubmission) and narrows the status with `overdue`. Only franchise users get a client-side view (GET /my/legal/docs
// returns their own documents in one call).

const HIDDEN_TABS: DocKind[] = ['KYC', 'BNK']
const PvcList = lazy(() => import('./PvcList'))
const NoticeList = lazy(() => import('./NoticeList'))
/** client 14.12.2026 (4:06 pm): PVC (register) and Notice tabs in the Legal documents table. */
const NOTICE_TAB = 'NOT'
type Overview = {
  byStatus: Record<string, number>
  byKind: { kind: DocKind; status: string; count: number }[]
  overdue: number
  sites: number
  sitesCleared: number
  cheques: number
  chequesPendingAck: number
  pvcExpiringIn30Days: number
  otherDocsPendingReview: number
}
type DirSite = { siteId: string; frId?: string; location?: string; district?: string; state?: string }

const FILTERS = ['kind', 'status', 'q', 'due', 'upload'] as const
/** Status filter value for "action required or resubmission required" (the "Action required" tile). */
const NEEDS = 'needs-action'
/** Tabs that show the client's (Sumit's) data table, 13.12.2026. */
const SUMIT_KINDS: string[] = ['LOI', 'AFF', 'AGR']
const needsAction = (s: string) => s === 'Action Required' || s === 'Resubmission Required'

/** Site directory (location / district / state / franchise) cached for the session. */
let dirCache: Promise<Map<string, DirSite>> | null = null
onLiveChange(() => (dirCache = null))
const directory = () =>
  (dirCache ??= get<{ items: DirSite[] }>('/sites/directory')
    .then((r) => new Map(r.items.map((s) => [s.siteId, s])))
    .catch(() => {
      dirCache = null
      return new Map<string, DirSite>()
    }))
const myDirectory = () =>
  mySites()
    .then((items) => new Map(items.map((s) => [s.siteId, s as DirSite])))
    .catch(() => new Map<string, DirSite>())

export default function LegalDocuments() {
  const pick = useColumnPick('legal-documents')
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const fr = a.franchisee
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  // client 14.12.2026: no KYC or Bank mandate tab (old ?kind=KYC / BNK links show All); PVC has its own box.
  const kind =
    (DOC_KINDS as string[]).includes(values.kind) && !HIDDEN_TABS.includes(values.kind as DocKind) ? (values.kind as DocKind) : ''
  const register = kind === 'PVC' || values.kind === NOTICE_TAB ? (values.kind as 'PVC' | 'NOT') : null
  const status = values.status === NEEDS || (LEGAL_STATUSES as string[]).includes(values.status) ? values.status : ''
  const overdue = values.due === 'overdue'
  const q = values.q.trim()
  const [sharing, setSharing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [sites, setSites] = useState<Map<string, DirSite>>(new Map())
  const net = useNetworkIndex()
  const uploadKind: UploadChoice | null = values.upload
    ? ([...DOC_KINDS, 'CHQ', 'OTH', NOTICE_TAB] as string[]).includes(values.upload)
      ? (values.upload as UploadChoice)
      : 'LOI'
    : null

  useEffect(() => {
    void (fr ? myDirectory() : directory()).then(setSites)
  }, [fr])

  const clientMode = fr
  const query = {
    kind: kind || undefined,
    status: status && status !== NEEDS ? status : undefined,
    needsAction: status === NEEDS ? 'true' : undefined,
    overdue: overdue ? 'true' : undefined,
    q: q || undefined,
  }

  const mine = useApi(() => (fr ? myDocs() : Promise.resolve(null)), [fr])
  const list = useApi(
    () => (clientMode ? Promise.resolve(null) : get<Page<LegalDoc>>('/legal/docs', { ...query, page, limit, sort: '-updatedAt' })),
    [clientMode, kind, status, overdue, q, page, limit],
  )
  const overview = useApi(() => (fr ? Promise.resolve(null) : get<Overview>('/legal/overview')), [fr])

  const pool = fr ? mine.data : null
  // /my/legal/docs carries no frId: a franchise user's documents all belong to their own franchise (the one index entry).
  const own = fr && net ? [...net.values()][0] : undefined
  // staff rows carry franchiseName / signatory from GET /legal/docs (batched on the server)
  const frName = (d: LegalDoc) => d.franchiseName ?? (d.frId ? net?.get(d.frId)?.name : own?.name) ?? ''

  const clientRows = useMemo(() => {
    if (!clientMode || !pool) return null
    const t = q.toLowerCase()
    const has = (v?: string | null) => !!v && v.toLowerCase().includes(t)
    return pool.filter((d) => {
      if (kind && d.kind !== kind) return false
      if (status === NEEDS ? !needsAction(d.status) : status && d.status !== status) return false
      if (overdue && !isOverdue(d)) return false
      if (t) {
        const s = sites.get(d.siteId)
        const name = frName(d)
        if (![d.docId, d.siteId, d.atmId, d.frId, d.siteLoi, s?.location, s?.district, s?.state, name].some(has)) return false
      }
      return true
    })
  }, [clientMode, pool, kind, status, overdue, q, sites, net]) // eslint-disable-line react-hooks/exhaustive-deps

  const total = clientMode ? (clientRows?.length ?? 0) : (list.data?.total ?? 0)
  const pageRows = clientMode ? (clientRows ?? []).slice((page - 1) * limit, page * limit) : (list.data?.items ?? [])
  const loaded = clientMode ? !!clientRows : !!list.data
  const loading = clientMode ? mine.loading : list.loading
  const error = clientMode ? mine.error : list.error
  const reload = clientMode ? mine.reload : list.reload

  // Counts per kind / status: GET /legal/overview (staff) or the franchisee's own documents.
  const counts = useMemo(() => {
    const rows: { kind: DocKind; status: string; count: number }[] = fr
      ? (mine.data ?? []).map((d) => ({ kind: d.kind, status: d.status, count: 1 }))
      : (overview.data?.byKind ?? [])
    const byKind: Record<string, number> = {}
    const byStatus: Record<string, number> = {}
    for (const r of rows) {
      byKind[r.kind] = (byKind[r.kind] ?? 0) + r.count
      if (!kind || r.kind === kind) byStatus[r.status] = (byStatus[r.status] ?? 0) + r.count
    }
    const overdueCount = fr ? (mine.data ?? []).filter(isOverdue).length : (overview.data?.overdue ?? 0)
    return {
      byKind,
      byStatus,
      all: Object.values(byKind).reduce((n, c) => n + c, 0),
      overdue: overdueCount,
      ready: fr ? !!mine.data : !!overview.data,
    }
  }, [fr, mine.data, overview.data, kind])
  const kindTotal = kind ? (counts.byKind[kind] ?? 0) : counts.all
  const needsCount = (counts.byStatus['Action Required'] ?? 0) + (counts.byStatus['Resubmission Required'] ?? 0)
  const n = (v: number) => (counts.ready ? ` (${v})` : '')

  const filtered = Boolean(q || status || values.due)
  // One update (react-router 7: two setSearchParams calls in one tick overwrite each other): empty the filters, keep the tab.
  const clearAll = () => {
    search.reset()
    update({ q: '', status: '', due: '', upload: '', kind })
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = clientMode ? (clientRows ?? []) : await fetchAll<LegalDoc>('/legal/docs', { ...query, sort: 'siteId' })
      const dir = clientMode ? sites : await directory()
      downloadCsv(
        `legal-documents${kind ? `-${kind.toLowerCase()}` : ''}`,
        [
          'Document ID',
          'Document',
          'Site ID',
          'ATM ID',
          'Franchise ID',
          'Franchise name',
          'Signatory',
          'Location',
          'City',
          'State',
          'Version',
          'Status',
          'Due date',
          'Signed uploads',
          'Approved at',
        ],
        rows.map((d) => {
          const s = dir.get(d.siteId)
          return [
            d.docId,
            DOC_META[d.kind].title,
            d.siteId,
            d.atmId ?? '',
            d.frId ?? '',
            frName(d),
            (fr ? getSession()?.name : d.signatory) ?? '',
            s?.location ?? '',
            s?.district ?? '',
            s?.state ?? '',
            d.version,
            d.status,
            d.dueDate ?? '',
            String(d.uploads?.length ?? 0),
            d.approvedAt ? day(d.approvedAt) : '',
          ]
        }),
      )
      toast.success(`Exported ${rows.length} documents`)
    } catch (e) {
      toast.error('Export failed', errText(e))
    } finally {
      setExporting(false)
    }
  }

  const closeUpload = () => update({ upload: '' }, { replace: true })
  const open = (d: LegalDoc) => rq(docPath(d), a.report)
  const place = (d: LegalDoc) => sites.get(d.siteId)
  // client 13.12.2026 (LOI / Affidavit / Agreement data tables): S.N. | ATM ID & Site ID | Franchise & Location |
  // City / State | Status | Due / Updated | <document> (View) | Action
  const sumitColumns = [
    {
      key: 'sn',
      header: 'S.N.',
      cell: (d: LegalDoc) => <span className="text-muted tabular-nums">{(page - 1) * limit + pageRows.indexOf(d) + 1}</span>,
    },
    {
      key: 'site',
      header: kind === 'AGR' ? 'ATM ID & Site Code' : 'ATM ID & Site ID',
      cell: (d: LegalDoc) => (
        <span className="block">
          <Link
            to={rq(`/legal/sites/${enc(d.siteId)}`, a.report)}
            className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
          >
            {d.atmId || 'ATM pending'}
          </Link>
          <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{d.siteId}</span>
        </span>
      ),
    },
    {
      key: 'fr',
      header: 'Franchise & Location',
      cell: (d: LegalDoc) => (
        <span className="block max-w-[15rem]">
          <span className="block truncate text-ink" title={frName(d)}>
            {frName(d) || '—'}
          </span>
          <span className="block truncate text-caption text-muted">{place(d)?.location || '—'}</span>
        </span>
      ),
    },
    {
      key: 'city',
      header: kind === 'AGR' ? 'City & State' : 'City / State',
      cell: (d: LegalDoc) => (
        <span className="whitespace-nowrap">{[place(d)?.district, place(d)?.state].filter(Boolean).join(', ') || '—'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (d: LegalDoc) => (
        <span className="whitespace-nowrap">
          <StatusPill status={d.status} />
        </span>
      ),
    },
    {
      key: 'due',
      header: 'Due / Updated',
      cell: (d: LegalDoc) => {
        const late = d.status !== 'Approved' && isOverdue(d)
        return (
          <span className="block whitespace-nowrap">
            <span className={late ? 'block font-medium text-danger-700' : 'block text-ink-soft'}>
              {d.status === 'Approved' ? `Approved ${day(d.approvedAt)}` : d.dueDate ? day(d.dueDate) : '—'}
            </span>
            <span className="block text-caption text-muted">{d.updatedAt ? timeAgo(d.updatedAt) : ''}</span>
          </span>
        )
      },
    },
    {
      key: 'view',
      header: kind ? DOC_META[kind].short : 'Document',
      cell: (d: LegalDoc) => {
        const up = d.uploads?.[d.uploads.length - 1]
        const ver = d.versions?.[d.versions.length - 1]
        const file = up ? { fileId: up.fileId, name: up.file } : ver ? { fileId: ver.fileId, name: ver.file } : null
        return file ? (
          <span onClick={(e) => e.stopPropagation()}>
            <FileButton file={file} label="View" />
          </span>
        ) : (
          <span className="text-subtle">—</span>
        )
      },
    },
    {
      key: 'act',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (d: LegalDoc) => (
        <LinkButton
          to={open(d)}
          size="sm"
          variant={d.status === 'Under Review' && a.approveDoc ? 'success-outline' : 'brand-outline'}
          icon={d.status === 'Under Review' && a.approveDoc ? 'checkCircle' : 'eye'}
        >
          {d.status === 'Under Review' && a.approveDoc ? 'Review' : 'Open'}
        </LinkButton>
      ),
    },
  ]

  return (
    // 19.12.2026 (design system): crisp page; type tabs as grey chips; one-line toolbar; pinned Actions
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={a.report ? 'Legal documents report' : fr ? 'My legal documents' : 'Legal documents'}
        meta={
          loaded && !register ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {counts.ready && counts.byStatus['Under Review'] ? (
                <Badge tone="info">{counts.byStatus['Under Review']} under review</Badge>
              ) : null}
              {counts.ready && needsCount ? (
                <span title={`incl. ${counts.byStatus['Resubmission Required'] ?? 0} resubmission`}>
                  <Badge tone="warning">{needsCount} need action</Badge>
                </span>
              ) : null}
              {counts.ready && counts.overdue ? <Badge tone="danger">{counts.overdue} overdue</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
            <LinkButton to={rq('/legal/sites', a.report)} variant="brand-outline" size="sm" icon="building">
              Sites
            </LinkButton>
            {kind === 'PVC' && !fr ? (
              <LinkButton to="/legal/pvc/persons" variant="brand-outline" size="sm" icon="shield">
                Persons & compliance
              </LinkButton>
            ) : null}
            {a.create ? (
              <>
                <Button variant="secondary" size="sm" icon="send" onClick={() => setSharing(true)}>
                  Share original
                </Button>
                {/* client 13.12.2026: the button follows the tab (+ LOI, + Affidavit …) */}
                {kind === 'PVC' ? (
                  <LinkButton to="/legal/pvc/new" size="sm" icon="plus">
                    PVC
                  </LinkButton>
                ) : (
                  <Button
                    size="sm"
                    icon="plus"
                    onClick={() => update({ upload: register === NOTICE_TAB ? NOTICE_TAB : kind || 'LOI' }, { replace: true })}
                  >
                    {register === NOTICE_TAB ? 'Notice' : kind ? DOC_META[kind].short : 'Upload signed copy'}
                  </Button>
                )}
              </>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      {/* client 13.12.2026: one tab per document type; the table follows the tab */}
      <Tabs
        chips
        value={register ?? kind}
        onChange={(v: string) => (search.reset(), update({ kind: v, status: '', q: '', due: '' }))}
        tabs={[
          { value: '', label: 'All', count: counts.ready ? counts.all : undefined },
          ...DOC_KINDS.filter((k) => !HIDDEN_TABS.includes(k) && k !== 'PVC').map((k) => ({
            value: k,
            label: DOC_META[k].short,
            count: counts.ready ? (counts.byKind[k] ?? 0) : undefined,
          })),
          // police checks and notices are Dexter's own registers
          ...(isNetworkCrm()
            ? []
            : [
                { value: 'PVC', label: 'PVC' },
                { value: NOTICE_TAB, label: 'Notice' },
              ]),
        ]}
      />

      {/* client 14.12.2026: the PVC tab shows the PVC register, the Notice tab the notices table. */}
      {register ? (
        <Suspense fallback={<Card className="min-h-72 flex-1" />}>{register === 'PVC' ? <PvcList embedded /> : <NoticeList />}</Suspense>
      ) : (
        <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
          <ListBar
            count={total}
            noun={['document', 'documents']}
            search={{
              value: search.draft,
              onChange: search.onChange,
              placeholder: 'Search site, ATM, franchise, city, signatory or ID',
              label: 'Search documents',
            }}
          >
            <FiltersButton count={[status, values.due].filter(Boolean).length} onReset={() => update({ status: '', due: '' })}>
              <FilterField label="Status">
                <Select
                  value={status}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
                  aria-label="Status"
                >
                  <option value="">Any status{n(kindTotal)}</option>
                  <option value={NEEDS}>Needs action{n(needsCount)}</option>
                  {LEGAL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s.charAt(0) + s.slice(1).toLowerCase()}
                      {n(counts.byStatus[s] ?? 0)}
                    </option>
                  ))}
                </Select>
              </FilterField>
              <FilterField label="Due date">
                <Select
                  value={values.due}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ due: e.target.value })}
                  aria-label="Due date"
                >
                  <option value="">Any due date</option>
                  <option value="overdue">Overdue{n(counts.overdue)}</option>
                </Select>
              </FilterField>
            </FiltersButton>
            <ColumnsPick pick={pick} />
            {a.exportCsv ? (
              <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv} disabled={!total}>
                Export CSV
              </Button>
            ) : null}
          </ListBar>
          {error && !loaded ? (
            <ErrorState message={error} onRetry={reload} />
          ) : (
            <DataTable
              numberFrom={(page - 1) * (clientMode ? limit : list.data?.limit || limit)}
              loading={loading && !loaded}
              rows={pageRows}
              rowKey={(d: LegalDoc) => d.docId}
              onRowClick={(d: LegalDoc) => navigate(open(d))}
              minWidth={1240}
              empty={
                <EmptyState
                  icon={filtered ? 'search' : 'fileText'}
                  title={filtered ? 'No matching documents' : kind ? `No ${DOC_META[kind].short} documents yet` : 'No legal documents yet'}
                  description={
                    filtered
                      ? 'Try another search or filter.'
                      : fr
                        ? 'Documents shared with your franchise show up here.'
                        : 'Share an original for signature, or upload a signed copy received from the franchisee.'
                  }
                  action={
                    filtered ? (
                      <Button variant="secondary" size="sm" icon="x" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : null
                  }
                />
              }
              columns={pickColumns(
                pick,
                SUMIT_KINDS.includes(kind)
                  ? sumitColumns
                  : [
                      {
                        key: 'doc',
                        header: 'Document',
                        cell: (d: LegalDoc) => (
                          <span className="block min-w-0">
                            <span className="block max-w-[14rem] truncate font-medium text-ink" title={DOC_META[d.kind].title}>
                              {DOC_META[d.kind].title}
                            </span>
                            <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{d.docId}</span>
                          </span>
                        ),
                      },
                      {
                        key: 'site',
                        header: 'Site',
                        cell: (d: LegalDoc) => {
                          const s = sites.get(d.siteId)
                          return (
                            <span className="block min-w-0">
                              <Link
                                to={rq(`/legal/sites/${enc(d.siteId)}`, a.report)}
                                className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                              >
                                {d.siteId}
                              </Link>
                              <span
                                className="block max-w-[16rem] truncate text-caption text-muted"
                                title={s ? [s.location, s.district, s.state].filter(Boolean).join(', ') : undefined}
                              >
                                ATM {d.atmId || 'pending'}
                                {s ? ` · ${[s.location, s.district, s.state].filter(Boolean).join(', ')}` : ''}
                              </span>
                            </span>
                          )
                        },
                      },
                      {
                        key: 'fr',
                        header: 'Franchise',
                        cell: (d: LegalDoc) => {
                          const name = frName(d)
                          const id = d.frId
                          return (
                            <span className="block max-w-[14rem]">
                              <span className="block truncate text-ink" title={name}>
                                {name || '—'}
                              </span>
                              <span className="block whitespace-nowrap text-caption text-muted tabular-nums">{id || ''}</span>
                            </span>
                          )
                        },
                      },
                      {
                        key: 'sig',
                        header: 'Signatory',
                        cell: (d: LegalDoc) => (
                          <span
                            className="block max-w-[12rem] truncate text-ink-soft"
                            title={(fr ? getSession()?.name : d.signatory) || undefined}
                          >
                            {(fr ? getSession()?.name : d.signatory) || '—'}
                          </span>
                        ),
                      },
                      {
                        key: 'ver',
                        header: 'Version',
                        cell: (d: LegalDoc) => <span className="whitespace-nowrap tabular-nums">{d.version}</span>,
                      },
                      {
                        key: 'status',
                        header: 'Status',
                        cell: (d: LegalDoc) => (
                          <span className="whitespace-nowrap">
                            <StatusPill status={d.status} />
                          </span>
                        ),
                      },
                      {
                        key: 'due',
                        header: 'Due',
                        cell: (d: LegalDoc) => {
                          if (d.status === 'Approved')
                            return <span className="whitespace-nowrap text-muted">Approved {day(d.approvedAt)}</span>
                          if (!d.dueDate) return <span className="text-subtle">—</span>
                          if (d.status === 'Under Review') return <span className="whitespace-nowrap text-muted">{day(d.dueDate)}</span>
                          const late = isOverdue(d)
                          return (
                            <span
                              title={day(d.dueDate)}
                              className={late ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-ink-soft'}
                            >
                              {late ? dueIn(`${d.dueDate}T23:59:59+05:30`).text : day(d.dueDate)}
                            </span>
                          )
                        },
                      },
                      {
                        key: 'up',
                        header: 'Signed uploads',
                        align: 'right',
                        cell: (d: LegalDoc) => <span className="tabular-nums">{d.uploads?.length ?? 0}</span>,
                      },
                      {
                        key: 'upd',
                        header: 'Updated',
                        cell: (d: LegalDoc) => (
                          <span className="whitespace-nowrap text-muted">{d.updatedAt ? timeAgo(d.updatedAt) : '—'}</span>
                        ),
                      },
                      {
                        key: 'act',
                        header: 'Actions',
                        ...PIN_ACTIONS,
                        cell: (d: LegalDoc) => (
                          <LinkButton
                            to={open(d)}
                            size="sm"
                            variant={d.status === 'Under Review' && a.approveDoc ? 'success-outline' : 'brand-outline'}
                            icon={d.status === 'Under Review' && a.approveDoc ? 'checkCircle' : 'eye'}
                          >
                            {d.status === 'Under Review' && a.approveDoc ? 'Review' : 'Open'}
                          </LinkButton>
                        ),
                      },
                    ],
              )}
            />
          )}
          {total > 0 ? (
            <Pagination
              page={page}
              limit={clientMode ? limit : list.data?.limit || limit}
              total={total}
              onPage={(p: number) => update({ page: p })}
              onLimit={setLimit}
            />
          ) : null}
        </Card>
      )}

      <UploadSignedModal
        open={!!uploadKind && a.create}
        initialKind={uploadKind ?? undefined}
        onClose={closeUpload}
        onDone={(d) => navigate(docPath(d))}
      />
      <ShareOriginalModal
        open={sharing}
        onClose={() => setSharing(false)}
        onDone={(d) => {
          setSharing(false)
          navigate(docPath(d))
        }}
      />
    </div>
  )
}
