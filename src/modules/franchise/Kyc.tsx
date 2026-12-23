import { accessCanChain } from '@/lib/access'
import { isNetworkCrm } from '@/lib/auth'
import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { get, patch, post, uploadFile } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate, fmtDateTime, timeAgo } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { kycStore, KYC_DOCS } from '@/data/kyc'
import { GstSummary } from './ApplicationDocs'
import { csvDate, KYC_REQUIRED_DOCS, KYC_LABEL, message, useRights, type KycCase, type KycDocType, type KycStatus } from './shared'
import { Icon } from '@/ds/icons'
import { ListBar } from '@/ds/ListBar'
import { fromLocal, localCase, mockDecide, mockMode, mockUpdate, mockVerify } from './kycLocal'
import { useMasterOptions } from '@/lib/masters'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { todayIso } from '@/lib/format'
import { FilePreview, FileViewer } from '@/modules/common/FileViewer'

// One KYC queue (replaces KYC hub, Verification queue and the KYC tiles under Onboarding) and one KYC review,
// used both on its own page and inside an application record. API: /onboarding/kyc.

const FILTERS = ['tab', 'q', 'region'] as const
const TABS: { value: string; label: string; status?: KycStatus }[] = [
  { value: 'all', label: 'All' },
  { value: 'admin', label: 'Awaiting admin approval', status: 'Awaiting admin approval' },
  { value: 'open', label: 'Awaiting check', status: 'Under Verification' },
  { value: 'approved', label: 'Approved', status: 'Approved' },
  { value: 'resubmit', label: 'Resubmission requested', status: 'Resubmission requested' },
]
/** Region as the current queue offered it: the part after the city ("Pune, West Region" → "West Region"); same rule as the server. */
const regionOf = (c: KycCase) => {
  const r = (c.region ?? '').trim()
  const i = r.lastIndexOf(',')
  return (i >= 0 ? r.slice(i + 1) : r).trim()
}
const matchText = (c: KycCase, q: string) =>
  [c.caseId, c.applicant, c.loi, c.region, c.franchiseId].some((v) => (v ?? '').toLowerCase().includes(q))

// API: the list, tab counts and export are server-side (GET /onboarding/kyc with status, q and region); the region list
// comes from GET /onboarding/kyc/regions, so no page loads every case. Without a backend (mock mode) the queue reads the
// current app's KYC store and filters in the browser.
export function KycQueue() {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useRights('Onboarding')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const tab = TABS.find((t) => t.value === values.tab) ?? TABS[0]
  const [exporting, setExporting] = useState(false)
  const region = values.region || undefined
  const query = { status: tab.status, q: values.q || undefined, region }
  const store = kycStore.use()

  const everything = useApi(() => (mockMode ? Promise.resolve(store.map(fromLocal)) : Promise.resolve(null)), mockMode ? [store] : [])
  const regionList = useApi(
    () =>
      mockMode
        ? Promise.resolve(null)
        : get<{ items: { region: string; count: number }[] }>('/onboarding/kyc/regions').then((r) => r.items.map((x) => x.region)),
    [],
  )
  const regions = mockMode
    ? [...new Set((everything.data ?? []).map(regionOf).filter(Boolean))].sort((a, b) => a.localeCompare(b))
    : (regionList.data ?? [])
  const q = values.q.trim().toLowerCase()
  const pool =
    mockMode && everything.data
      ? everything.data.filter(
          (c) => (!values.region || regionOf(c).toLowerCase() === values.region.toLowerCase()) && (!q || matchText(c, q)),
        )
      : null
  const localRows = pool
    ? pool.filter((c) => !tab.status || c.status === tab.status).sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
    : null

  const list = useApi(
    () => (mockMode ? Promise.resolve(null) : get<Page<KycCase>>('/onboarding/kyc', { ...query, page, limit })),
    [tab.value, values.q, values.region, page, limit],
  )
  const serverCounts = useApi(
    () =>
      mockMode
        ? Promise.resolve(null)
        : Promise.all(
            TABS.map((t) =>
              get<Page<KycCase>>('/onboarding/kyc', { status: t.status, q: values.q || undefined, region, limit: 1 }).then(
                (r) => [t.value, r.total] as const,
              ),
            ),
          ).then((p) => Object.fromEntries(p) as Record<string, number>),
    [values.q, values.region],
  )
  const counts: Record<string, number> | null = pool
    ? Object.fromEntries(TABS.map((t) => [t.value, pool.filter((c) => !t.status || c.status === t.status).length]))
    : serverCounts.data
  const total = localRows ? localRows.length : list.data?.total
  const rows = localRows ? localRows.slice((page - 1) * limit, page * limit) : (list.data?.items ?? [])
  const loading = mockMode ? everything.loading : list.loading
  const error = mockMode ? everything.error : list.error
  const reload = mockMode ? everything.reload : () => (list.reload(), serverCounts.reload())
  const filtered = Boolean(values.q || values.region)

  // Clears search and region only; the status tab stays (one URL update).
  const clearAll = () => {
    search.reset()
    update({ q: '', region: '' })
  }
  const exportCsv = async () => {
    setExporting(true)
    try {
      const out = localRows ?? (await fetchAll<KycCase>('/onboarding/kyc', query))
      if (!out.length) return void toast.info('No cases to export')
      downloadCsv(
        `kyc-verification-queue-${csvDate()}`,
        ['Case ID', 'Franchise ID', 'Application ID', 'Applicant', 'Site ID', 'Region', 'Status', 'PAN', 'Submitted at'],
        out.map((c) => [
          c.caseId,
          c.franchiseId ?? '',
          c.applicationId ?? '',
          c.applicant,
          c.loi,
          c.region,
          c.status,
          c.fields?.pan ?? '',
          fmtDateTime(c.submittedAt),
        ]),
      )
      toast.success(`${out.length} cases exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="KYC queue"
        meta={
          total != null ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              {counts?.open ? <Badge tone="info">{counts.open.toLocaleString('en-IN')} awaiting check</Badge> : null}
              {counts?.resubmit ? <Badge tone="danger">{counts.resubmit.toLocaleString('en-IN')} resubmission requested</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
            {allow('Create') ? (
              <Button variant="brand-outline" size="sm" icon="plus" onClick={() => navigate('/franchise/kyc/upload')}>
                Open KYC case
              </Button>
            ) : null}
          </>
        }
      />
      {mockMode ? (
        <Alert tone="info" className="mb-2 shrink-0 !py-1.5 text-label">
          <span className="block truncate" title="No backend is connected: these are the demo KYC cases kept in this browser.">
            No backend is connected: these are the demo KYC cases kept in this browser.
          </span>
        </Alert>
      ) : null}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={total ?? 0}
          noun={['case', 'cases']}
          view={
            <Select
              className="w-48! shrink-0"
              value={tab.value}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tab: e.target.value === 'all' ? '' : e.target.value })}
              aria-label="Status"
            >
              {TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.value === 'all' ? 'All cases' : t.label}
                  {counts?.[t.value] != null ? ` (${counts[t.value].toLocaleString('en-IN')})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search case, applicant, franchise, LOI or region',
            label: 'Search KYC cases',
          }}
        >
          <FiltersButton count={[values.region].filter(Boolean).length} onReset={() => update({ region: '' })}>
            <FilterField label="Region">
              <Select
                value={values.region}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ region: e.target.value })}
                aria-label="Region"
                disabled={!regions.length && !values.region}
              >
                <option value="">All regions</option>
                {[...new Set([...(values.region ? [values.region] : []), ...regions])].map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        {error && total == null ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={loading}
            rows={rows}
            rowKey={(c: KycCase) => c.caseId}
            onRowClick={(c: KycCase) => navigate(`/franchise/kyc/${encodeURIComponent(c.caseId)}`)}
            minWidth={1000}
            empty={
              <EmptyState
                icon={filtered ? 'search' : tab.value === 'open' ? 'checkCircle' : 'inbox'}
                title={filtered ? 'No matching cases' : tab.value === 'open' ? 'Nothing waiting for a check' : 'No cases here'}
                description={
                  filtered
                    ? 'Try another search or region.'
                    : 'Cases open when an application moves to KYC pending, or from "Open KYC case".'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : tab.value === 'open' ? (
                    <Button variant="secondary" size="sm" onClick={() => update({ tab: 'all' })}>
                      Show all cases
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              {
                key: 'case',
                header: 'Case',
                cell: (c: KycCase) => (
                  <span className="block">
                    <Link
                      to={`/franchise/kyc/${encodeURIComponent(c.caseId)}`}
                      className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700"
                    >
                      {c.caseId}
                    </Link>
                    <span className="block max-w-[14rem] truncate text-caption text-muted" title={c.loi || undefined}>
                      {c.loi || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'applicant',
                header: 'Applicant Name',
                cell: (c: KycCase) => (
                  <span className="block">
                    <span className="block max-w-[18rem] truncate text-ink" title={c.applicant}>
                      {c.applicant}
                    </span>
                    <span className="block text-caption whitespace-nowrap text-muted tabular-nums">
                      {c.franchiseId ?? c.applicationId ?? '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'region',
                header: 'Region',
                cell: (c: KycCase) => (
                  <span className="block max-w-[14rem] truncate text-ink-soft" title={c.region || undefined}>
                    {c.region || '—'}
                  </span>
                ),
              },
              {
                key: 'pan',
                header: 'PAN',
                cell: (c: KycCase) => <span className="whitespace-nowrap tabular-nums">{c.fields?.pan || '—'}</span>,
              },
              {
                key: 'docs',
                header: 'Documents Verified',
                cell: (c: KycCase) => {
                  const up = (c.docs ?? []).filter((d) => d.versions?.length).length
                  const ok = (c.docs ?? []).filter((d) => d.review?.status === 'Verified').length
                  return (
                    <span className="block text-label whitespace-nowrap">
                      <span className="block">
                        {up} of {KYC_DOCS.length} uploaded
                      </span>
                      <span className="block text-caption text-muted">{ok} verified</span>
                    </span>
                  )
                },
              },
              {
                key: 'sub',
                header: 'Submitted',
                cell: (c: KycCase) => (
                  <span className="whitespace-nowrap text-muted" title={fmtDateTime(c.submittedAt)}>
                    {timeAgo(c.submittedAt)}
                  </span>
                ),
              },
              { key: 'status', header: 'Status', cell: (c: KycCase) => <StatusBadge value={c.status} label={KYC_LABEL[c.status]} /> },
            ]}
          />
        )}
        {total ? (
          <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}

export function KycCasePage() {
  const { caseId = '' } = useParams()
  const id = decodeURIComponent(caseId)
  const c = useApi(
    () =>
      mockMode
        ? Promise.resolve(localCase(id)).then((k) => {
            if (!k) throw new Error(`KYC case ${id} was not found in this browser's demo data.`)
            return k
          })
        : get<KycCase>(`/onboarding/kyc/${encodeURIComponent(id)}`),
    [id],
  )
  if (c.error && !c.data)
    return (
      <div>
        <PageHeader title={id} breadcrumbs={[{ label: 'KYC queue', to: '/franchise/kyc' }]} />
        <ErrorState message={c.error} onRetry={c.reload} />
      </div>
    )
  if (!c.data) return <Loading />
  const k = c.data
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={k.applicant}
        breadcrumbs={[{ label: 'KYC queue', to: '/franchise/kyc' }]}
        meta={<StatusBadge value={k.status} label={KYC_LABEL[k.status]} />}
      />
      <p className="-mt-2 mb-3 flex flex-wrap gap-x-2 text-xs text-muted">
        <span className="tabular-nums">{k.caseId}</span>
        {k.franchiseId ? (
          <span>
            · Franchise{' '}
            <Link className="text-brand-700 hover:underline" to={`/franchise/master-data/${encodeURIComponent(k.franchiseId)}`}>
              {k.franchiseId}
            </Link>
          </span>
        ) : null}
        {k.applicationId ? (
          <span>
            · Application{' '}
            <Link className="text-brand-700 hover:underline" to={`/franchise/registrations/${encodeURIComponent(k.applicationId)}`}>
              {k.applicationId}
            </Link>
          </span>
        ) : null}
        {k.loi ? <span>· LOI {k.loi}</span> : null}
        {k.region ? <span>· {k.region}</span> : null}
        <span>· Submitted {fmtDateTime(k.submittedAt)}</span>
      </p>
      <KycReview key={k.caseId} k={k} onChange={c.setData} />
    </div>
  )
}

/** The KYC review: documents, identity check, extracted details, reviewer note, checklist and decision. */
export function KycReview({ k, onChange, onDecided }: { k: KycCase; onChange: (k: KycCase) => void; onDecided?: (k: KycCase) => void }) {
  const toast = useToast()
  const allow = useRights('Onboarding')
  const canReview = !isNetworkCrm() && accessCanChain('franchise.kyc.case', 'Review', () => allow('Edit') || allow('Approve'))
  const awaitingAdmin = k.status === 'Awaiting admin approval'
  const canDecide = accessCanChain('franchise.kyc.case', 'Approve', () => allow('Approve')) && !awaitingAdmin
  const canUpload = allow('Edit')
  const locked = k.status !== 'Under Verification'
  const enc = encodeURIComponent(k.caseId)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState(k.note ?? '')
  const [seenNote, setSeenNote] = useState(k.note ?? '')
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [approving, setApproving] = useState(false)
  const [uploadFor, setUploadFor] = useState<KycDocType | null>(null)
  const [viewing, setViewing] = useState<{ fileId: string; name: string; title: string } | null>(null)
  const [editing, setEditing] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const fields = k.fields
  if ((k.note ?? '') !== seenNote) {
    setSeenNote(k.note ?? '')
    setNote(k.note ?? '')
  }
  // client 08.12.2026: every required document uploaded and every uploaded document verified one by one
  const docOf = (type: KycDocType) =>
    k.docs.find((x) => x.type === type) ?? { type, checked: false, versions: [] as KycCase['docs'][number]['versions'] }
  const reviewOf = (type: KycDocType) => docOf(type).review?.status ?? 'Pending'
  const missingDocs = KYC_REQUIRED_DOCS.filter((t) => !docOf(t as KycDocType).versions.length)
  // client 09.12.2026: optional documents (GST, MSME) don't need a check — only the required ones block the approval
  const unverified = KYC_DOCS.filter((t) => KYC_REQUIRED_DOCS.includes(t) && docOf(t).versions.length && reviewOf(t) !== 'Verified')
  const allChecked = !missingDocs.length && !unverified.length
  const reviewOpen = k.status === 'Under Verification' || k.status === 'Resubmission requested'
  const [docReject, setDocReject] = useState<{ type: KycDocType; reason: string; error: string } | null>(null)
  const reviewDoc = (type: KycDocType, status: 'Verified' | 'Rejected', why?: string) =>
    run(
      `rev-${type}`,
      () => post<KycCase>(`/onboarding/kyc/${enc}/document-review`, { type, status, ...(why ? { reason: why } : {}) }),
      status === 'Verified' ? `${type} verified` : `${type} rejected · applicant asked to re-upload`,
    )

  const run = async (key: string, fn: () => Promise<KycCase>, ok?: string) => {
    setBusy(key)
    try {
      const next = await fn()
      onChange(next)
      if (ok) toast.success(ok)
      return next
    } catch (e) {
      toast.error('Could not save', message(e))
      return null
    } finally {
      setBusy(null)
    }
  }
  // Without a backend every action goes through the current app's KYC store (kycLocal.ts).
  const saveNote = () => {
    if (note === (k.note ?? '')) return
    const text = note.slice(0, 1000)
    void run(
      'note',
      () => (mockMode ? Promise.resolve(mockUpdate(k.caseId, { note: text })) : patch<KycCase>(`/onboarding/kyc/${enc}`, { note: text })),
      'Note saved',
    )
  }
  // Provider PAN check. As in the current app, a passed check also ticks "PAN active", "Aadhaar consent" and the PAN / Aadhaar documents.
  const verify = async () => {
    if (mockMode) {
      onChange(mockVerify(k))
      return void toast.success('PAN and Aadhaar verified', 'Demo check (no backend): name match 98%')
    }
    setBusy('verify')
    try {
      const r = await post<KycCase & { check?: { ok: boolean; error?: string } }>(`/onboarding/kyc/${enc}/verify`)
      if (r.check && !r.check.ok) {
        onChange(r)
        toast.error('PAN check failed', r.check.error ?? 'The provider could not confirm the PAN.')
        return
      }
      onChange(r)
      const pan = r.docs.find((d) => d.type === 'PAN Card')
      toast.success(
        pan?.review?.status === 'Verified' ? 'PAN verified via API' : 'PAN check done',
        `${r.api?.panStatus ?? ''} · name match ${r.api?.nameMatch ?? '—'}%${pan?.versions.length ? '' : ' · upload the PAN card to mark it verified'}`,
      )
    } catch (e) {
      toast.error('Verification failed', message(e))
    } finally {
      setBusy(null)
    }
  }
  const decide = async (approve: boolean) => {
    if (!approve && reason.trim().length < 3) return setReasonError('Tell the applicant what to fix (at least 3 characters)')
    const why = approve ? undefined : reason.trim()
    const next = await run(
      approve ? 'approve' : 'reject',
      () =>
        mockMode
          ? Promise.resolve(mockDecide(k.caseId, approve, why))
          : post<KycCase>(`/onboarding/kyc/${enc}/decision`, { approve, reason: why }),
      approve ? `${k.applicant} KYC approved` : 'Resubmission requested · applicant notified',
    )
    if (next) {
      setRejecting(false)
      setApproving(false)
      setReason('')
      onDecided?.(next)
    }
  }
  const upload = async (file?: File) => {
    const type = uploadFor
    if (!file || !type) return
    setBusy(`up-${type}`)
    try {
      const f = await uploadFile(file, { entity: 'KycCase', purpose: 'kyc', ref: k.caseId })
      const next = await post<KycCase>(`/onboarding/kyc/${enc}/documents`, { type, name: f.name, fileId: f.fileId })
      onChange(next)
      toast.success(`${type} uploaded`, `Version ${next.docs.find((d) => d.type === type)?.versions.length ?? ''}`)
    } catch (e) {
      toast.error('Upload failed', message(e))
    } finally {
      setBusy(null)
      setUploadFor(null)
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  const open = (type: KycDocType, v?: { v: number; fileId?: string; file: string }) => {
    if (!v?.fileId) return toast.info('No stored file', 'This version was recorded by name only; the file was not uploaded.')
    setViewing({ fileId: v.fileId, name: v.file, title: `${type} · v${v.v}` })
  }
  // API: PATCH /onboarding/kyc/:id { fields } with the changed keys only (Onboarding › Edit or Approve, case not approved).
  // Changing PAN, name on PAN or DOB clears the PAN check on the server, so it has to be run again.
  const saveDetails = async (changes: Partial<KycCase['fields']>) => {
    if (!Object.keys(changes).length) return void setEditing(false)
    if (mockMode) {
      onChange(mockUpdate(k.caseId, { fields: { ...k.fields, ...changes } }))
      setEditing(false)
      return void toast.success('Details saved')
    }
    const next = await patch<KycCase>(`/onboarding/kyc/${enc}`, { fields: changes })
    onChange(next)
    setEditing(false)
    const reset = !!(k.api || k.checklist?.panActive) && !next.api && !next.checklist?.panActive
    if (reset)
      toast.success('Details saved', 'The PAN details changed, so the PAN check was cleared. Run the PAN check again before approving.')
    else toast.success('Details saved', 'The change is recorded in the case history and the audit trail.')
  }

  const firstToReview = unverified[0] ?? KYC_DOCS[0]
  const [picked, setPicked] = useState<KycDocType | null>(null)
  const sel: KycDocType = picked ?? firstToReview
  const selIdx = KYC_DOCS.indexOf(sel)
  const nextToReview = (after: KycDocType) => {
    const order = [...KYC_DOCS.slice(KYC_DOCS.indexOf(after) + 1), ...KYC_DOCS.slice(0, KYC_DOCS.indexOf(after))]
    return order.find((t) => unverified.includes(t))
  }
  const verifyAndNext = async (type: KycDocType) => {
    const next = await reviewDoc(type, 'Verified')
    if (next) {
      const after = [...KYC_DOCS.slice(KYC_DOCS.indexOf(type) + 1), ...KYC_DOCS.slice(0, KYC_DOCS.indexOf(type))].find((t) => {
        const d = next.docs.find((x) => x.type === t)
        return KYC_REQUIRED_DOCS.includes(t) && d?.versions.length && d.review?.status !== 'Verified'
      })
      if (after) setPicked(after)
    }
  }
  const docState = (t: KycDocType) => {
    const has = !!docOf(t).versions.length
    const st = reviewOf(t)
    const required = KYC_REQUIRED_DOCS.includes(t)
    if (!has)
      return required
        ? { tone: 'warning' as const, icon: 'alertTriangle', label: 'Missing', ring: 'text-warning-600 bg-warning-50' }
        : { tone: 'neutral' as const, icon: 'file', label: 'Not uploaded', ring: 'text-muted bg-surface' }
    if (st === 'Verified')
      return {
        tone: 'success' as const,
        icon: 'checkCircle',
        label: docOf(t).review?.method === 'API' ? 'Verified via API' : 'Verified',
        ring: 'text-success-700 bg-success-50',
      }
    if (st === 'Rejected') return { tone: 'danger' as const, icon: 'alertCircle', label: 'Rejected', ring: 'text-danger-700 bg-danger-50' }
    if (!required) return { tone: 'neutral' as const, icon: 'file', label: 'Uploaded · no check needed', ring: 'text-muted bg-surface' }
    return { tone: 'info' as const, icon: 'eye', label: 'To review', ring: 'text-brand-700 bg-brand-50' }
  }

  const d = docOf(sel)
  const versions = [...(d.versions ?? [])].sort((a, b) => b.v - a.v)
  const latest = versions[0]
  const rv = d.review
  const st = rv?.status ?? 'Pending'
  const can = !mockMode && reviewOpen && canReview && !!latest
  const s = docState(sel)
  const compare: { label: string; value?: React.ReactNode }[] =
    sel === 'PAN Card'
      ? [
          { label: 'PAN', value: fields?.pan ? <span className="font-mono">{fields.pan}</span> : undefined },
          { label: 'Name on PAN', value: fields?.nameOnPan },
          { label: "Father's name", value: fields?.fatherName },
          { label: 'Date of birth', value: fields?.dob ? fmtDate(fields.dob) : undefined },
        ]
      : sel === 'Aadhaar'
        ? [
            { label: 'Name', value: fields?.nameOnPan },
            {
              label: 'Aadhaar',
              value: fields?.aadhaarLast4 ? <span className="tabular-nums">•••• •••• {fields.aadhaarLast4}</span> : undefined,
            },
            { label: 'Date of birth', value: fields?.dob ? fmtDate(fields.dob) : undefined },
            { label: 'Address', value: fields?.address },
          ]
        : sel === 'MSME'
          ? [
              { label: 'Name', value: fields?.nameOnPan },
              { label: 'Entity type', value: fields?.entityType },
            ]
          : sel === 'GST'
            ? [
                { label: 'Name', value: fields?.nameOnPan },
                {
                  label: 'Certificate on application',
                  value: k.applicationId || k.appGst ? <GstSummary gst={k.appGst} appId={k.applicationId} /> : undefined,
                },
              ]
            : [
                { label: 'Name', value: fields?.nameOnPan },
                { label: 'Address', value: fields?.address },
              ]
  const hint: Record<string, string> = {
    'PAN Card': 'PAN number, name and date of birth match the details. Or use “Verify via API”.',
    Aadhaar: 'Name, last 4 digits and address match. Photo and print are clear.',
    GST: 'GSTIN and legal name match the applicant.',
    MSME: 'Udyam number and enterprise name match the applicant.',
    'Rent Agreement': 'Signed, stamped, covers the site address and is still valid.',
    'EB Bill': 'Shows the site address and is not older than 3 months.',
  }

  return (
    <div className="flex flex-col gap-4">
      <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      {awaitingAdmin ? (
        <Alert tone="warning" title="Waiting for admin approval of the application">
          Documents can be seen, but checks and the decision open once an Admin approves
          {k.applicationId ? (
            <>
              {' '}
              <Link className="font-medium underline" to={`/franchise/registrations/${encodeURIComponent(k.applicationId)}`}>
                {k.applicationId}
              </Link>
            </>
          ) : (
            ' the application'
          )}
          .
        </Alert>
      ) : null}
      {k.status === 'Approved' ? (
        <Alert tone="success" title="KYC approved">
          Locked. Approved by {k.decision?.by ?? '—'} on {k.decision?.at ? fmtDateTime(k.decision.at) : '—'}.
        </Alert>
      ) : null}
      {k.status === 'Resubmission requested' ? (
        <Alert tone="warning" title="Resubmission requested">
          {k.decision?.reason ? `“${k.decision.reason}”` : null}{' '}
          {k.decision?.by ? `— ${k.decision.by}, ${k.decision.at ? fmtDateTime(k.decision.at) : ''}` : null}
        </Alert>
      ) : null}

      {/* Step 1: document checklist + selected document */}
      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Card className="h-fit overflow-hidden">
          <div className="border-b border-line px-4 py-2.5">
            <p className="text-body font-semibold text-ink">Documents</p>
            <p className="text-label text-muted">Click one to review it</p>
          </div>
          <ul className="p-1.5">
            {KYC_DOCS.map((t) => {
              const x = docState(t)
              const on = t === sel
              return (
                <li key={t}>
                  <button
                    type="button"
                    onClick={() => setPicked(t)}
                    aria-current={on ? 'true' : undefined}
                    className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors ${on ? 'bg-brand-50 ring-1 ring-brand-200' : 'hover:bg-surface'}`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${x.ring}`}>
                      <Icon name={x.icon} size={15} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium text-ink">{t}</span>
                      <span className="block text-label text-muted">
                        {x.label}
                        {!KYC_REQUIRED_DOCS.includes(t) ? ' · optional' : ''}
                      </span>
                    </span>
                    {on ? <Icon name="chevronRight" size={14} /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </Card>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="text-title font-semibold text-ink">{sel}</span>
              <Badge tone={s.tone} dot>
                {s.label}
              </Badge>
              {latest ? <span className="text-label text-muted">v{latest.v}</span> : null}
            </span>
            {latest ? (
              <Button size="sm" variant="brand-outline" icon="eye" onClick={() => open(sel, latest)}>
                Open large
              </Button>
            ) : null}
            {canUpload && !mockMode && k.status !== 'Approved' ? (
              <Button
                size="sm"
                variant="edit-outline"
                icon="file"
                loading={busy === `up-${sel}`}
                onClick={() => (setUploadFor(sel), fileRef.current?.click())}
              >
                {latest ? 'Replace' : 'Upload'}
              </Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface/60 px-4 py-3">
            <Button size="sm" variant="secondary" icon="chevronLeft" disabled={selIdx <= 0} onClick={() => setPicked(KYC_DOCS[selIdx - 1])}>
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              iconRight="chevronRight"
              disabled={selIdx >= KYC_DOCS.length - 1}
              onClick={() => setPicked(KYC_DOCS[selIdx + 1])}
            >
              Next
            </Button>
            <span className="flex-1" />
            {!latest ? (
              <span className="text-label text-muted">Upload the document to review it</span>
            ) : !reviewOpen ? (
              <span className="text-label text-muted">{awaitingAdmin ? 'Opens after admin approval' : 'Case is closed for review'}</span>
            ) : !canReview ? (
              <span className="text-label text-muted">Needs Onboarding › Edit or Approve</span>
            ) : null}
            {can && st !== 'Rejected' ? (
              <Button variant="danger-outline" icon="x" onClick={() => setDocReject({ type: sel, reason: '', error: '' })}>
                Reject
              </Button>
            ) : null}
            {can && sel === 'PAN Card' && st !== 'Verified' ? (
              <Button variant="success-outline" icon="sparkles" loading={busy === 'verify'} onClick={verify}>
                Verify via API
              </Button>
            ) : null}
            {can && st !== 'Verified' ? (
              <Button variant="success-outline" icon="check" loading={busy === `rev-${sel}`} onClick={() => void verifyAndNext(sel)}>
                {nextToReview(sel) ? 'Verify & next' : 'Verify'}
              </Button>
            ) : null}
          </div>
          {st === 'Rejected' && rv ? (
            <div className="mx-4 mt-3 rounded-md border border-danger-600/30 bg-danger-50 px-3 py-2 text-body text-danger-700">
              <strong>Rejected:</strong> “{rv.reason}” · {rv.by}
              {rv.at ? `, ${fmtDateTime(rv.at)}` : ''} — waiting for a new upload.
            </div>
          ) : st === 'Verified' && rv ? (
            <div className="mx-4 mt-3 rounded-md bg-success-50 px-3 py-2 text-body text-success-700">
              <strong>{rv.method === 'API' ? 'Verified via API' : 'Verified'}</strong> by {rv.by}
              {rv.at ? `, ${fmtDateTime(rv.at)}` : ''}
            </div>
          ) : null}

          <div className="grid gap-4 p-4 md:grid-cols-[minmax(0,1fr)_260px]">
            <FilePreview
              key={latest?.fileId ?? sel}
              fileId={mockMode ? undefined : latest?.fileId}
              name={latest?.file}
              className="h-[440px]"
              empty={
                <span className="flex flex-col items-center gap-2 px-6 text-center text-body text-muted">
                  <Icon name="file" size={28} />
                  {latest ? 'This version was recorded by name only.' : `${sel} has not been uploaded yet.`}
                  {!latest && canUpload && !mockMode && k.status !== 'Approved' ? (
                    <Button size="sm" variant="secondary" icon="file" onClick={() => (setUploadFor(sel), fileRef.current?.click())}>
                      Upload {sel}
                    </Button>
                  ) : null}
                </span>
              }
            />
            <div className="flex flex-col gap-3">
              <div>
                <p className="mb-1.5 flex items-center text-caption font-semibold tracking-wide text-muted uppercase">
                  <span className="flex-1">Check it against</span>
                  {!locked && canReview ? (
                    <button
                      type="button"
                      className="text-label font-medium tracking-normal text-brand-700 normal-case hover:underline"
                      onClick={() => setEditing(true)}
                    >
                      Edit details
                    </button>
                  ) : null}
                </p>
                <dl className="space-y-2 rounded-md bg-surface px-3 py-2.5">
                  {compare.map((c) => (
                    <div key={c.label}>
                      <dt className="text-label text-muted">{c.label}</dt>
                      <dd className="text-body font-medium break-words text-ink">{c.value || '—'}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-2 flex gap-1.5 text-label text-muted">
                  <Icon name="info" size={13} />
                  <span>{hint[sel]}</span>
                </p>
              </div>
              {sel === 'PAN Card' ? (
                <div className="rounded-md border border-line px-3 py-2.5 text-body">
                  <p className="mb-1 font-semibold text-ink">Identity check (PAN API)</p>
                  {k.api ? (
                    <p className="text-ink-soft">
                      PAN {k.api.panStatus ? k.api.panStatus.toLowerCase() : 'active'} · name match{' '}
                      <strong className="text-ink">{k.api.nameMatch}%</strong>
                      <span className="block text-label text-muted">{fmtDateTime(k.api.at)}</span>
                    </p>
                  ) : (
                    <p className="text-muted">Not run yet.</p>
                  )}
                </div>
              ) : null}
              {versions.length > 1 ? (
                <details className="text-label">
                  <summary className="cursor-pointer text-muted hover:text-ink">Earlier versions ({versions.length - 1})</summary>
                  <ul className="mt-1.5 space-y-1">
                    {versions.slice(1).map((v) => (
                      <li key={v.v} className="flex flex-wrap gap-x-1.5 text-muted">
                        <button type="button" className="text-brand-700 hover:underline" onClick={() => open(sel, v)}>
                          v{v.v} · {v.file}
                        </button>
                        <span>· {v.by}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : latest ? (
                <p className="text-label text-muted">
                  Uploaded by {latest.by} · {fmtDateTime(latest.at)}
                </p>
              ) : null}
            </div>
          </div>
        </Card>
      </div>

      {/* Decision */}
      {!locked ? (
        <Card className={allChecked && canDecide ? 'ring-2 ring-success-600/30' : ''}>
          <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
            <div className="min-w-0 flex-1">
              <p className="text-body font-semibold text-ink">
                {allChecked ? 'All documents verified — ready to approve' : 'Finish the document check to approve'}
              </p>
              <p className={`text-body ${allChecked ? 'text-muted' : 'text-warning-700'}`}>
                {!canDecide
                  ? 'Approving needs Onboarding › Approve.'
                  : allChecked
                    ? 'Approving locks the case and marks the franchise KYC as Verified.'
                    : [
                        missingDocs.length ? `Missing: ${missingDocs.join(', ')}` : '',
                        unverified.length ? `To verify: ${unverified.join(', ')}` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
              </p>
            </div>
            <Input
              className="lg:w-72"
              value={note}
              maxLength={1000}
              disabled={!canReview}
              placeholder="Note (optional)"
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNote(e.target.value)}
              onBlur={saveNote}
              aria-label="Reviewer note"
            />
            <div className="flex gap-2">
              <Button
                variant="edit-outline"
                icon="arrowLeft"
                disabled={!canDecide}
                onClick={() => (setReason(''), setReasonError(''), setRejecting(true))}
              >
                Ask to fix
              </Button>
              <Button variant="success-outline" icon="check" disabled={!canDecide || !allChecked} onClick={() => setApproving(true)}>
                Approve KYC
              </Button>
            </div>
          </div>
        </Card>
      ) : null}

      {k.history?.length ? (
        <details className="rounded-lg border border-line bg-paper">
          <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-body font-medium text-ink-soft">
            <Icon name="history" size={15} />
            Case history <span className="text-muted">({k.history.length})</span>
          </summary>
          <ul className="divide-y divide-line border-t border-line">
            {[...k.history].reverse().map((h, i) => (
              <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2 text-body">
                <span className="w-32 shrink-0 text-muted">{fmtDateTime(h.at)}</span>
                <span className="min-w-0 flex-1">
                  <span className="text-ink">{h.action}</span>
                  {h.detail ? <span className="text-muted"> · {h.detail}</span> : null}
                </span>
                <span className="text-muted">{h.by}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {viewing ? <FileViewer title={viewing.title} fileId={viewing.fileId} name={viewing.name} onClose={() => setViewing(null)} /> : null}
      {editing ? <DetailsModal fields={fields} onClose={() => setEditing(false)} onSave={saveDetails} /> : null}
      <Modal
        open={approving}
        title="Approve KYC"
        description={`${k.applicant} · ${k.caseId}`}
        onClose={busy ? undefined : () => setApproving(false)}
        size="sm"
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setApproving(false)} disabled={!!busy}>
              Cancel
            </Button>
            <Button icon="check" loading={busy === 'approve'} onClick={() => decide(true)}>
              Approve KYC
            </Button>
          </>
        }
      >
        <p className="text-body text-ink-soft">The case is locked after approval and the franchise KYC becomes Verified.</p>
      </Modal>
      <Modal
        open={!!docReject}
        title={`Reject ${docReject?.type ?? ''}`}
        description="The applicant is asked to upload a new version of this document"
        onClose={busy ? undefined : () => setDocReject(null)}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setDocReject(null)} disabled={!!busy}>
              Cancel
            </Button>
            <Button
              variant="danger"
              loading={!!docReject && busy === `rev-${docReject.type}`}
              onClick={async () => {
                if (!docReject) return
                if (docReject.reason.trim().length < 3)
                  return setDocReject({ ...docReject, error: 'Give the reason (at least 3 characters)' })
                if (await reviewDoc(docReject.type, 'Rejected', docReject.reason.trim())) setDocReject(null)
              }}
            >
              Reject document
            </Button>
          </>
        }
      >
        <Field label="Reason" required error={docReject?.error}>
          <Textarea
            rows={3}
            maxLength={500}
            value={docReject?.reason ?? ''}
            invalid={!!docReject?.error}
            placeholder="For example: the EB bill is older than 3 months."
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
              setDocReject((x) => (x ? { ...x, reason: e.target.value, error: '' } : x))
            }
          />
        </Field>
      </Modal>
      <Modal
        open={rejecting}
        title="Request resubmission"
        description="The applicant is told what to fix"
        onClose={busy ? undefined : () => setRejecting(false)}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setRejecting(false)} disabled={!!busy}>
              Cancel
            </Button>
            <Button variant="danger" loading={busy === 'reject'} onClick={() => decide(false)}>
              Request resubmission
            </Button>
          </>
        }
      >
        <Field label="What needs fixing" required error={reasonError}>
          <Textarea
            rows={4}
            value={reason}
            maxLength={500}
            invalid={!!reasonError}
            placeholder="For example: the PAN scan is blurred. Upload a clear colour copy showing all four borders."
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setReasonError(''))}
          />
        </Field>
      </Modal>
    </div>
  )
}

/** offline fallback of the 'kycEntityTypes' master (review list) */
const ENTITY_TYPES = ['Proprietorship', 'Individual', 'Partnership', 'Private Limited', 'LLP', 'Public Limited', 'HUF', 'Firm', 'Other']

/** Edit the case details (current KYC workspace: PAN, entity, name, father's name, DOB, Aadhaar last 4, address). Saves only what changed. */
function DetailsModal({
  fields,
  onClose,
  onSave,
}: {
  fields: KycCase['fields']
  onClose: () => void
  onSave: (changes: Partial<KycCase['fields']>) => Promise<void> | void
}) {
  const initial: KycCase['fields'] = {
    ...fields,
    pan: fields.pan ?? '',
    entityType: fields.entityType ?? '',
    nameOnPan: fields.nameOnPan ?? '',
    fatherName: fields.fatherName ?? '',
    dob: fields.dob ?? '',
    aadhaarLast4: fields.aadhaarLast4 ?? '',
    address: fields.address ?? '',
  }
  const [form, setForm] = useState<KycCase['fields']>(initial)
  // Masters: 'kycEntityTypes' (review list); the case's stored entity type stays selectable
  const entityTypes = useMasterOptions('kycEntityTypes', {
    current: initial.entityType || undefined,
    fallback: ENTITY_TYPES,
    filter: { field: 'lists', value: 'review' },
  }).options
  const [errors, setErrors] = useState<Partial<Record<keyof KycCase['fields'], string>>>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const set =
    (key: keyof KycCase['fields'], map: (v: string) => string = (v) => v) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const v = map(e.target.value)
      setForm((x) => ({ ...x, [key]: v }))
      setErrors((x) => ({ ...x, [key]: undefined }))
    }
  const panChanged = form.pan !== initial.pan || form.nameOnPan.trim() !== initial.nameOnPan || form.dob !== initial.dob
  const save = async () => {
    const clean: KycCase['fields'] = {
      ...form,
      nameOnPan: form.nameOnPan.trim(),
      fatherName: form.fatherName?.trim() ?? '',
      address: form.address.trim(),
      entityType: form.entityType.trim(),
    }
    const changes = Object.fromEntries(
      (Object.keys(clean) as (keyof KycCase['fields'])[])
        .filter((key) => (clean[key] ?? '') !== (initial[key] ?? ''))
        .map((key) => [key, clean[key] ?? '']),
    ) as Partial<KycCase['fields']>
    // Same formats as the server (only the fields that changed are sent and checked).
    const e: typeof errors = {}
    if ('pan' in changes && !/^[A-Z]{5}\d{4}[A-Z]$/.test(clean.pan)) e.pan = 'Enter a valid PAN, like ABCDE1234F'
    if ('entityType' in changes && clean.entityType.length < 2) e.entityType = 'Select the entity type'
    if ('nameOnPan' in changes && clean.nameOnPan.length < 2) e.nameOnPan = 'Enter the name as on the PAN'
    if ('aadhaarLast4' in changes && !/^\d{4}$/.test(clean.aadhaarLast4)) e.aadhaarLast4 = 'Enter the last 4 digits of the Aadhaar only'
    if ('dob' in changes && !/^\d{4}-\d{2}-\d{2}$/.test(clean.dob)) e.dob = 'Enter the date of birth'
    else if ('dob' in changes && clean.dob > todayIso()) e.dob = 'Date of birth cannot be in the future'
    if ('address' in changes && clean.address.length < 3) e.address = 'Enter the address'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setFailure('')
    try {
      await onSave(changes)
    } catch (err) {
      setFailure(message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Edit case details"
      description="Corrections are saved to the case and recorded in its history and the audit trail"
      size="lg"
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            Save details
          </Button>
        </>
      }
    >
      {failure ? (
        <Alert tone="danger" className="mb-3" title="Could not save">
          {failure}
        </Alert>
      ) : null}
      {panChanged ? (
        <Alert tone="warning" className="mb-3">
          Changing the PAN, the name on PAN or the date of birth clears the PAN check. Run it again before approving.
        </Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="PAN" required error={errors.pan}>
          <Input
            value={form.pan}
            maxLength={10}
            className="uppercase tabular-nums"
            invalid={!!errors.pan}
            onChange={set('pan', (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          />
        </Field>
        <Field label="Entity type" error={errors.entityType}>
          <Select value={form.entityType} invalid={!!errors.entityType} onChange={set('entityType')}>
            {!form.entityType ? <option value="">Select</option> : null}
            {entityTypes.map((t) => (
              <option key={t.value} value={t.value} disabled={t.inactive && t.value !== form.entityType}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Name on PAN Card" required error={errors.nameOnPan}>
          <Input value={form.nameOnPan} maxLength={150} invalid={!!errors.nameOnPan} onChange={set('nameOnPan')} />
        </Field>
        <Field label="Father's name">
          <Input value={form.fatherName ?? ''} maxLength={150} onChange={set('fatherName')} />
        </Field>
        <Field label="Date of birth" error={errors.dob}>
          <Input type="date" value={form.dob} max={todayIso()} invalid={!!errors.dob} onChange={set('dob')} />
        </Field>
        <Field
          label="Aadhaar (Last 4)"
          required
          error={errors.aadhaarLast4}
          hint="Only the last 4 digits are kept; shown as •••• •••• 1234"
        >
          <Input
            value={form.aadhaarLast4}
            inputMode="numeric"
            maxLength={4}
            className="tabular-nums"
            invalid={!!errors.aadhaarLast4}
            onChange={set('aadhaarLast4', (v) => v.replace(/\D/g, '').slice(0, 4))}
          />
        </Field>
        <Field label="Registered Address" className="sm:col-span-2" error={errors.address}>
          <Textarea rows={2} value={form.address} maxLength={300} invalid={!!errors.address} onChange={set('address')} />
        </Field>
      </div>
    </Modal>
  )
}
