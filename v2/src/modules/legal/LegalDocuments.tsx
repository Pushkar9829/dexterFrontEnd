import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, LinkButton, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { dueIn, timeAgo } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { ShareOriginalModal, UploadSignedModal } from './DocDialogs'
import { myDocs, mySites, rq, useNetworkIndex } from './data'
import { DOC_KINDS, DOC_META, LEGAL_STATUSES, StatusPill, ViewOnlyNote, day, docPath, enc, errText, isOverdue, useLegalAccess, type DocKind, type LegalDoc } from './shared'

// One list for every sequence document (LOI, affidavit, agreement, KYC, PVC, bank mandate). Replaces the
// Legal hub tiles and the separate LOI / Affidavit / Agreement lists (same data: GET /legal/docs).
//
// Loading (staff): always the server list (GET /legal/docs, paged). The server searches ids plus franchise name, site
// location / district / state and signatory (`q`), takes "Needs action" (`needsAction=true`: action required or
// resubmission) and narrows the status with `overdue`. Only franchise users get a client-side view (GET /my/legal/docs
// returns their own documents in one call).

type Overview = { byStatus: Record<string, number>; byKind: { kind: DocKind; status: string; count: number }[]; overdue: number; sites: number; sitesCleared: number; cheques: number; chequesPendingAck: number; pvcExpiringIn30Days: number; otherDocsPendingReview: number }
type DirSite = { siteId: string; frId?: string; location?: string; district?: string; state?: string }

const FILTERS = ['kind', 'status', 'q', 'due', 'upload'] as const
/** Status filter value for "action required or resubmission required" (the "Action required" tile). */
const NEEDS = 'needs-action'
const needsAction = (s: string) => s === 'Action Required' || s === 'Resubmission Required'

/** Site directory (location / district / state / franchise) cached for the session. */
let dirCache: Promise<Map<string, DirSite>> | null = null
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
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const fr = a.franchisee
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const kind = (DOC_KINDS as string[]).includes(values.kind) ? (values.kind as DocKind) : ''
  const status = values.status === NEEDS || (LEGAL_STATUSES as string[]).includes(values.status) ? values.status : ''
  const overdue = values.due === 'overdue'
  const q = values.q.trim()
  const [sharing, setSharing] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [sites, setSites] = useState<Map<string, DirSite>>(new Map())
  const net = useNetworkIndex()
  const uploadKind = values.upload ? ((DOC_KINDS as string[]).includes(values.upload) ? (values.upload as DocKind) : 'LOI') : null

  useEffect(() => {
    void (fr ? myDirectory() : directory()).then(setSites)
  }, [fr])

  const clientMode = fr
  const query = { kind: kind || undefined, status: status && status !== NEEDS ? status : undefined, needsAction: status === NEEDS ? 'true' : undefined, overdue: overdue ? 'true' : undefined, q: q || undefined }

  const mine = useApi(() => (fr ? myDocs() : Promise.resolve(null)), [fr])
  const list = useApi(() => (clientMode ? Promise.resolve(null) : get<Page<LegalDoc>>('/legal/docs', { ...query, page, limit, sort: '-updatedAt' })), [clientMode, kind, status, overdue, q, page, limit])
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
    const rows: { kind: DocKind; status: string; count: number }[] = fr ? (mine.data ?? []).map((d) => ({ kind: d.kind, status: d.status, count: 1 })) : (overview.data?.byKind ?? [])
    const byKind: Record<string, number> = {}
    const byStatus: Record<string, number> = {}
    for (const r of rows) {
      byKind[r.kind] = (byKind[r.kind] ?? 0) + r.count
      if (!kind || r.kind === kind) byStatus[r.status] = (byStatus[r.status] ?? 0) + r.count
    }
    const overdueCount = fr ? (mine.data ?? []).filter(isOverdue).length : (overview.data?.overdue ?? 0)
    return { byKind, byStatus, all: Object.values(byKind).reduce((n, c) => n + c, 0), overdue: overdueCount, ready: fr ? !!mine.data : !!overview.data }
  }, [fr, mine.data, overview.data, kind])
  const kindTotal = kind ? (counts.byKind[kind] ?? 0) : counts.all
  const tiles = [
    { value: '', label: kind ? `${DOC_META[kind].short} documents` : 'Total documents', count: kindTotal, tone: 'text-ink' },
    { value: 'Approved', label: 'Approved', count: counts.byStatus.Approved ?? 0, tone: 'text-success-700' },
    { value: 'Under Review', label: 'Under review', count: counts.byStatus['Under Review'] ?? 0, tone: 'text-info-700' },
    { value: NEEDS, label: 'Action required', count: (counts.byStatus['Action Required'] ?? 0) + (counts.byStatus['Resubmission Required'] ?? 0), tone: 'text-warning-700', hint: `incl. ${counts.byStatus['Resubmission Required'] ?? 0} resubmission` },
  ]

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
        ['Document ID', 'Document', 'Site ID', 'Site/LOI number', 'ATM ID', 'Franchise ID', 'Franchise name', 'Signatory', 'Location', 'City', 'State', 'Version', 'Status', 'Due date', 'Signed uploads', 'Approved at'],
        rows.map((d) => {
          const s = dir.get(d.siteId)
          return [d.docId, DOC_META[d.kind].title, d.siteId, d.siteLoi ?? '', d.atmId ?? '', d.frId ?? '', frName(d), (fr ? getSession()?.name : d.signatory) ?? '', s?.location ?? '', s?.district ?? '', s?.state ?? '', d.version, d.status, d.dueDate ?? '', String(d.uploads?.length ?? 0), d.approvedAt ? day(d.approvedAt) : '']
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
  const tabs = [{ value: 'all', label: 'All', count: counts.ready ? counts.all : undefined }, ...DOC_KINDS.map((k) => ({ value: k, label: DOC_META[k].short, count: counts.ready ? (counts.byKind[k] ?? 0) : undefined }))]
  const open = (d: LegalDoc) => rq(docPath(d), a.report)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={a.report ? 'Legal documents report' : fr ? 'My legal documents' : 'Legal documents'}
        meta={loaded ? <Badge>{total} {total === 1 ? 'document' : 'documents'}</Badge> : null}
        singleLine
        actions={
          <>
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Site, ATM, franchise, city, signatory or ID" aria-label="Search documents" />
            <Select className="w-44 shrink-0" value={status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })} aria-label="Status">
              <option value="">Any status</option>
              <option value={NEEDS}>Needs action (action required or resubmission)</option>
              {LEGAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.charAt(0) + s.slice(1).toLowerCase()}
                </option>
              ))}
            </Select>
            <Select className="w-36 shrink-0" value={values.due} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ due: e.target.value })} aria-label="Due date">
              <option value="">Any due date</option>
              <option value="overdue">Overdue{counts.ready ? ` (${counts.overdue})` : ''}</option>
            </Select>
            {filtered ? (
              <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
                Clear
              </Button>
            ) : null}
            <LinkButton to={rq('/legal/data', a.report)} variant="ghost" size="sm" icon="building">
              Sites
            </LinkButton>
            {a.exportCsv ? (
              <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv} disabled={!total}>
                Export CSV
              </Button>
            ) : null}
            {a.create ? (
              <>
                <Button variant="secondary" size="sm" icon="send" onClick={() => setSharing(true)}>
                  Share original
                </Button>
                <Button size="sm" icon="plus" onClick={() => update({ upload: kind || 'LOI' }, { replace: true })}>
                  Upload signed copy
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => {
          const active = status === t.value
          return (
            <button
              key={t.label}
              type="button"
              aria-pressed={active}
              onClick={() => update({ status: active && t.value ? '' : t.value })}
              className={`rounded-lg border bg-paper p-3.5 text-left shadow-card transition hover:border-line-strong hover:shadow-md ${active ? 'border-brand-300 ring-1 ring-brand-200' : 'border-line'}`}
            >
              <span className="block text-xs font-medium text-muted">{t.label}</span>
              <span className={`mt-0.5 block text-[22px] leading-7 font-semibold tracking-tight tabular-nums ${t.tone}`}>{counts.ready ? t.count : '—'}</span>
              {t.hint && counts.ready ? <span className="mt-0.5 block text-[11px] text-muted">{t.hint}</span> : null}
            </button>
          )
        })}
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 py-2">
          <Tabs inline tabs={tabs} value={kind || 'all'} onChange={(v: string) => update({ kind: v === 'all' ? '' : v })} />
        </div>
        {error && !loaded ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            loading={loading && !loaded}
            rows={pageRows}
            rowKey={(d: LegalDoc) => d.docId}
            onRowClick={(d: LegalDoc) => navigate(open(d))}
            minWidth={1240}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'fileText'}
                title={filtered ? 'No matching documents' : kind ? `No ${DOC_META[kind].short} documents yet` : 'No legal documents yet'}
                description={filtered ? 'Try another search or filter.' : fr ? 'Documents shared with your franchise show up here.' : 'Share an original for signature, or upload a signed copy received from the franchisee.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : a.create ? (
                    <Button size="sm" icon="plus" onClick={() => update({ upload: kind || 'LOI' }, { replace: true })}>
                      Upload signed copy
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'doc',
                header: 'Document',
                cell: (d: LegalDoc) => (
                  <span className="block min-w-0">
                    <span className="block font-medium text-ink">{DOC_META[d.kind].title}</span>
                    <span className="block text-[11px] text-muted tabular-nums">{d.docId}</span>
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
                      <Link to={rq(`/legal/${enc(d.siteId)}`, a.report)} className="block font-medium text-ink tabular-nums hover:text-brand-700">
                        {d.siteId}
                      </Link>
                      <span className="block max-w-[16rem] truncate text-[11px] text-muted">
                        ATM {d.atmId || '—'}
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
                      <span className="text-[11px] text-muted tabular-nums">{id || ''}</span>
                    </span>
                  )
                },
              },
              { key: 'sig', header: 'Signatory', cell: (d: LegalDoc) => <span className="block max-w-[12rem] truncate text-ink-soft">{(fr ? getSession()?.name : d.signatory) || '—'}</span> },
              { key: 'ver', header: 'Version', cell: (d: LegalDoc) => <span className="tabular-nums">{d.version}</span> },
              { key: 'status', header: 'Status', cell: (d: LegalDoc) => <StatusPill status={d.status} /> },
              {
                key: 'due',
                header: 'Due',
                cell: (d: LegalDoc) => {
                  if (d.status === 'Approved') return <span className="whitespace-nowrap text-muted">Approved {day(d.approvedAt)}</span>
                  if (!d.dueDate) return <span className="text-subtle">—</span>
                  if (d.status === 'Under Review') return <span className="whitespace-nowrap text-muted">{day(d.dueDate)}</span>
                  const late = isOverdue(d)
                  return (
                    <span title={day(d.dueDate)} className={late ? 'whitespace-nowrap font-medium text-danger-700' : 'whitespace-nowrap text-ink-soft'}>
                      {late ? dueIn(`${d.dueDate}T23:59:59+05:30`).text : day(d.dueDate)}
                    </span>
                  )
                },
              },
              { key: 'up', header: 'Signed uploads', align: 'right', cell: (d: LegalDoc) => <span className="tabular-nums">{d.uploads?.length ?? 0}</span> },
              { key: 'upd', header: 'Updated', cell: (d: LegalDoc) => <span className="whitespace-nowrap text-muted">{d.updatedAt ? timeAgo(d.updatedAt) : '—'}</span> },
              {
                key: 'act',
                header: '',
                align: 'right',
                cell: (d: LegalDoc) => (
                  <LinkButton to={open(d)} size="sm" variant="secondary" iconRight="arrowRight">
                    {d.status === 'Under Review' && a.approve ? 'Review' : 'Open'}
                  </LinkButton>
                ),
              },
            ]}
          />
        )}
        {total > 0 ? <Pagination page={page} limit={clientMode ? limit : list.data?.limit || limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      <UploadSignedModal open={!!uploadKind && a.create} initialKind={uploadKind ?? undefined} onClose={closeUpload} onDone={(d) => navigate(docPath(d))} />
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
