import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { get, patch, post, uploadFile } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDate, fmtDateTime, timeAgo } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { kycStore } from '@/data/kyc'
import { GstSummary } from './ApplicationDocs'
import { csvDate, KYC_DOCS, KYC_LABEL, KYC_TONE, message, ToneBadge, useRights, type KycCase, type KycDocType, type KycStatus } from './shared'
import { DocViewer } from './DocViewer'
import { fromLocal, localCase, mockDecide, mockDocsChecked, mockMode, mockUpdate, mockVerify } from './kycLocal'
import { ONBOARDING_LINKS, QuickLinks } from './links'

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
const matchText = (c: KycCase, q: string) => [c.caseId, c.applicant, c.loi, c.region, c.franchiseId].some((v) => (v ?? '').toLowerCase().includes(q))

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
    () => (mockMode ? Promise.resolve(null) : get<{ items: { region: string; count: number }[] }>('/onboarding/kyc/regions').then((r) => r.items.map((x) => x.region))),
    [],
  )
  const regions = mockMode ? [...new Set((everything.data ?? []).map(regionOf).filter(Boolean))].sort((a, b) => a.localeCompare(b)) : regionList.data ?? []
  const q = values.q.trim().toLowerCase()
  const pool = mockMode && everything.data ? everything.data.filter((c) => (!values.region || regionOf(c).toLowerCase() === values.region.toLowerCase()) && (!q || matchText(c, q))) : null
  const localRows = pool ? pool.filter((c) => !tab.status || c.status === tab.status).sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? '')) : null

  const list = useApi(() => (mockMode ? Promise.resolve(null) : get<Page<KycCase>>('/onboarding/kyc', { ...query, page, limit })), [tab.value, values.q, values.region, page, limit])
  const serverCounts = useApi(
    () =>
      mockMode
        ? Promise.resolve(null)
        : Promise.all(TABS.map((t) => get<Page<KycCase>>('/onboarding/kyc', { status: t.status, q: values.q || undefined, region, limit: 1 }).then((r) => [t.value, r.total] as const))).then((p) => Object.fromEntries(p) as Record<string, number>),
    [values.q, values.region],
  )
  const counts: Record<string, number> | null = pool ? Object.fromEntries(TABS.map((t) => [t.value, pool.filter((c) => !t.status || c.status === t.status).length])) : serverCounts.data
  const total = localRows ? localRows.length : list.data?.total
  const rows = localRows ? localRows.slice((page - 1) * limit, page * limit) : list.data?.items ?? []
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
        ['Case ID', 'Franchise ID', 'Application ID', 'Applicant', 'Site / LOI', 'Region', 'Status', 'PAN', 'Submitted at'],
        out.map((c) => [c.caseId, c.franchiseId ?? '', c.applicationId ?? '', c.applicant, c.loi, c.region, c.status, c.fields?.pan ?? '', fmtDateTime(c.submittedAt)]),
      )
      toast.success(`${out.length} cases exported`)
    } catch (e) {
      toast.error('Could not export', message(e))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="KYC queue"
        meta={
          total != null ? (
            <span className="flex items-center gap-1.5 whitespace-nowrap">
              <Badge>{total.toLocaleString('en-IN')}</Badge>
              {counts?.open ? <Badge tone="warning">{counts.open.toLocaleString('en-IN')} awaiting check</Badge> : null}
              {counts?.resubmit ? <Badge tone="danger">{counts.resubmit.toLocaleString('en-IN')} resubmission requested</Badge> : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv}>
              Export CSV
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/kyc/upload')}>
                Open KYC case
              </Button>
            ) : null}
          </>
        }
      />
      <QuickLinks links={ONBOARDING_LINKS.filter((l) => l.to !== '/kyc')} />
      {mockMode ? (
        <Alert tone="info" className="mb-2 shrink-0 !py-1.5 text-[12px]">
          <span className="block truncate" title="No backend is connected: these are the demo KYC cases kept in this browser.">
            No backend is connected: these are the demo KYC cases kept in this browser.
          </span>
        </Alert>
      ) : null}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={tab.value} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ tab: e.target.value === 'all' ? '' : e.target.value })} aria-label="Status">
            {TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value === 'all' ? 'All cases' : t.label}
                {counts?.[t.value] != null ? ` (${counts[t.value].toLocaleString('en-IN')})` : ''}
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="Case, applicant, franchise, LOI or region" aria-label="Search KYC cases" />
          <Select value={values.region} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ region: e.target.value })} aria-label="Region" disabled={!regions.length && !values.region}>
            <option value="">All regions</option>
            {[...new Set([...(values.region ? [values.region] : []), ...regions])].map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </Select>
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
        {error && total == null ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            loading={loading}
            rows={rows}
            rowKey={(c: KycCase) => c.caseId}
            onRowClick={(c: KycCase) => navigate(`/kyc/verification/${encodeURIComponent(c.caseId)}`)}
            minWidth={1000}
            empty={
              <EmptyState
                icon={filtered ? 'search' : tab.value === 'open' ? 'checkCircle' : 'inbox'}
                title={filtered ? 'No matching cases' : tab.value === 'open' ? 'Nothing waiting for a check' : 'No cases here'}
                description={filtered ? 'Try another search or region.' : 'Cases open when an application moves to KYC pending, or from "Open KYC case".'}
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
                    <Link to={`/kyc/verification/${encodeURIComponent(c.caseId)}`} className="block font-medium whitespace-nowrap text-ink tabular-nums hover:text-brand-700">
                      {c.caseId}
                    </Link>
                    <span className="block max-w-[14rem] truncate text-[11px] text-muted" title={c.loi || undefined}>{c.loi || '—'}</span>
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
                    <span className="block text-[11px] whitespace-nowrap text-muted tabular-nums">{c.franchiseId ?? c.applicationId ?? '—'}</span>
                  </span>
                ),
              },
              { key: 'region', header: 'Region', cell: (c: KycCase) => <span className="block max-w-[14rem] truncate text-ink-soft" title={c.region || undefined}>{c.region || '—'}</span> },
              { key: 'pan', header: 'PAN', cell: (c: KycCase) => <span className="whitespace-nowrap tabular-nums">{c.fields?.pan || '—'}</span> },
              {
                key: 'docs',
                header: 'Documents Verified',
                cell: (c: KycCase) => {
                  const up = (c.docs ?? []).filter((d) => d.versions?.length).length
                  const ok = (c.docs ?? []).filter((d) => d.checked).length
                  return (
                    <span className="block text-[12px] whitespace-nowrap">
                      <span className="block">{up} of {KYC_DOCS.length} uploaded</span>
                      <span className="block text-[11px] text-muted">{ok} checked</span>
                    </span>
                  )
                },
              },
              { key: 'sub', header: 'Submitted', cell: (c: KycCase) => <span className="whitespace-nowrap text-muted" title={fmtDateTime(c.submittedAt)}>{timeAgo(c.submittedAt)}</span> },
              { key: 'status', header: 'Status', cell: (c: KycCase) => <ToneBadge map={KYC_TONE} value={c.status} label={KYC_LABEL[c.status]} /> },
            ]}
          />
        )}
        {total ? <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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
        <PageHeader title={id} breadcrumbs={[{ label: 'KYC queue', to: '/kyc' }]} />
        <ErrorState message={c.error} onRetry={c.reload} />
      </div>
    )
  if (!c.data) return <Loading />
  const k = c.data
  return (
    <div>
      <PageHeader title={k.applicant} breadcrumbs={[{ label: 'KYC queue', to: '/kyc' }]} meta={<ToneBadge map={KYC_TONE} value={k.status} label={KYC_LABEL[k.status]} />} />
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
            <Link className="text-brand-700 hover:underline" to={`/onboarding/applications/${encodeURIComponent(k.applicationId)}`}>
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

const CHECKS: [keyof KycCase['checklist'], string][] = [
  ['panActive', 'PAN is active and verified in the ITD registry'],
  ['aadhaarConsent', 'Aadhaar consent verified and UID matched'],
  ['addressLegible', 'Premises address proof is legible'],
  ['rentValid', 'Rent / lease agreement is legally valid'],
]

/** The KYC review: documents, identity check, extracted details, reviewer note, checklist and decision. */
export function KycReview({ k, onChange, onDecided }: { k: KycCase; onChange: (k: KycCase) => void; onDecided?: (k: KycCase) => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const allow = useRights('Onboarding')
  const canReview = allow('Edit') || allow('Approve')
  const awaitingAdmin = k.status === 'Awaiting admin approval'
  const canDecide = allow('Approve') && !awaitingAdmin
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
  const allChecked = CHECKS.every(([key]) => k.checklist?.[key])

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
  const setCheck = (key: keyof KycCase['checklist']) => {
    const checklist = { ...k.checklist, [key]: !k.checklist?.[key] }
    return run(`chk-${key}`, () => (mockMode ? Promise.resolve(mockUpdate(k.caseId, { checklist })) : patch<KycCase>(`/onboarding/kyc/${enc}`, { checklist })))
  }
  const setDocChecked = (type: KycDocType) => {
    const checked = k.docs.filter((d) => (d.type === type ? !d.checked : d.checked)).map((d) => d.type)
    return run(`doc-${type}`, () => (mockMode ? Promise.resolve(mockDocsChecked(k, checked)) : patch<KycCase>(`/onboarding/kyc/${enc}`, { checkedDocs: checked })))
  }
  const saveNote = () => {
    if (note === (k.note ?? '')) return
    const text = note.slice(0, 1000)
    void run('note', () => (mockMode ? Promise.resolve(mockUpdate(k.caseId, { note: text })) : patch<KycCase>(`/onboarding/kyc/${enc}`, { note: text })), 'Note saved')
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
      const checkedDocs = [...new Set([...r.docs.filter((d) => d.checked).map((d) => d.type), 'PAN Card', 'Aadhaar'])]
      const next = await patch<KycCase>(`/onboarding/kyc/${enc}`, { checklist: { ...r.checklist, panActive: true, aadhaarConsent: true }, checkedDocs })
      onChange(next)
      toast.success('PAN and Aadhaar verified', `Name match ${next.api?.nameMatch ?? r.api?.nameMatch ?? '—'}%`)
    } catch (e) {
      toast.error('Verification failed', message(e))
    } finally {
      setBusy(null)
    }
  }
  const decide = async (approve: boolean) => {
    if (!approve && reason.trim().length < 3) return setReasonError('Tell the applicant what to fix (at least 3 characters)')
    const why = approve ? undefined : reason.trim()
    const next = await run(approve ? 'approve' : 'reject', () => (mockMode ? Promise.resolve(mockDecide(k.caseId, approve, why)) : post<KycCase>(`/onboarding/kyc/${enc}/decision`, { approve, reason: why })), approve ? `${k.applicant} KYC approved` : 'Resubmission requested · applicant notified')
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
    if (reset) toast.success('Details saved', 'The PAN details changed, so the PAN check was cleared. Run the PAN check again before approving.')
    else toast.success('Details saved', 'The change is recorded in the case history and the audit trail.')
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
      <div className="flex min-w-0 flex-col gap-4">
        {awaitingAdmin ? (
          <Alert tone="warning" title="Waiting for admin approval of the application">
            The applicant's data and documents are shown here from registration, but KYC checks, verification and the decision open only after an Admin verifies and approves
            {k.applicationId ? (
              <>
                {' '}application{' '}
                <Link className="font-medium underline" to={`/onboarding/applications/${encodeURIComponent(k.applicationId)}`}>
                  {k.applicationId}
                </Link>
              </>
            ) : ' the application'}
            .
          </Alert>
        ) : null}
        {k.status === 'Approved' ? <Alert tone="success" title="KYC approved">The case is locked. Approved by {k.decision?.by ?? '—'} on {k.decision?.at ? fmtDateTime(k.decision.at) : '—'}.</Alert> : null}
        {k.status === 'Resubmission requested' ? (
          <Alert tone="warning" title="Resubmission requested">
            {k.decision?.reason ? `“${k.decision.reason}”` : null} {k.decision?.by ? `— ${k.decision.by}, ${k.decision.at ? fmtDateTime(k.decision.at) : ''}` : null}
          </Alert>
        ) : null}

        {k.applicationId || k.appGst ? (
          <Card>
            <CardHeader title="GST certificate" icon="receipt" description="From the onboarding application — GST can be uploaded later and is verified by an Admin there." />
            <div className="px-4 pb-3">
              <GstSummary gst={k.appGst} appId={k.applicationId} />
            </div>
          </Card>
        ) : null}
        <Card className="overflow-hidden">
          <CardHeader title="Documents" icon="fileText" description={`${k.docs.filter((d) => d.checked).length} of ${KYC_DOCS.length} checked`} />
          <div className="divide-y divide-line">
            {KYC_DOCS.map((type) => {
              const d = k.docs.find((x) => x.type === type) ?? { type, checked: false, versions: [] }
              const versions = [...(d.versions ?? [])].sort((a, b) => b.v - a.v)
              const latest = versions[0]
              return (
                <div key={type} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex min-w-0 flex-1 items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={!!d.checked} disabled={locked || !canReview || !latest || busy === `doc-${type}`} onChange={() => setDocChecked(type)} aria-label={`${type} checked`} />
                      <span className="font-medium text-ink">{type}</span>
                      {latest ? <Badge tone={d.checked ? 'success' : 'neutral'}>{d.checked ? 'Checked' : `v${latest.v}`}</Badge> : <Badge tone="warning">Missing</Badge>}
                    </label>
                    {latest ? (
                      <Button size="sm" variant="ghost" icon="eye" onClick={() => open(type, latest)}>
                        View
                      </Button>
                    ) : null}
                    {canUpload && !mockMode && k.status !== 'Approved' ? (
                      <Button size="sm" variant="secondary" icon="file" loading={busy === `up-${type}`} onClick={() => (setUploadFor(type), fileRef.current?.click())}>
                        {latest ? 'Upload new version' : 'Upload'}
                      </Button>
                    ) : null}
                  </div>
                  {versions.length ? (
                    <ul className="mt-2 ml-6 space-y-1 text-[12px] text-muted">
                      {versions.map((v) => (
                        <li key={v.v} className="flex flex-wrap items-center gap-x-2">
                          <span className="font-medium text-ink-soft">v{v.v}</span>
                          {v.fileId ? (
                            <button type="button" className="max-w-[20rem] truncate text-brand-700 hover:underline" onClick={() => open(type, v)} title={v.file}>
                              {v.file}
                            </button>
                          ) : (
                            <span className="max-w-[20rem] truncate" title={v.file}>
                              {v.file}
                            </span>
                          )}
                          <span>· {v.by} · {fmtDateTime(v.at)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              )
            })}
          </div>
        </Card>

        <Card>
          <CardHeader
            title="Details on the case"
            icon="user"
            description="As on the case (corrections are recorded in the case history)"
            action={
              !locked && canReview ? (
                <Button size="sm" variant="ghost" icon="edit" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              ) : null
            }
          />
          <DetailList
            items={[
              { label: 'PAN', value: <span className="tabular-nums">{fields?.pan}</span> },
              { label: 'Entity type', value: fields?.entityType },
              { label: 'Name on PAN', value: fields?.nameOnPan },
              { label: "Father's name", value: fields?.fatherName },
              { label: 'Date of birth', value: fields?.dob ? fmtDate(fields.dob) : undefined },
              { label: 'Aadhaar', value: fields?.aadhaarLast4 ? <span className="tabular-nums">•••• •••• {fields.aadhaarLast4}</span> : undefined },
              { label: 'Address', value: fields?.address },
            ]}
          />
        </Card>

        {k.history?.length ? (
          <Card>
            <CardHeader title="Case history" icon="history" />
            <ul className="divide-y divide-line">
              {[...k.history].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2 text-[13px]">
                  <span className="w-32 shrink-0 text-muted">{fmtDateTime(h.at)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="text-ink">{h.action}</span>
                    {h.detail ? <span className="text-muted"> · {h.detail}</span> : null}
                  </span>
                  <span className="text-muted">{h.by}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>

      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader
            title="Identity check"
            icon="shield"
            action={
              k.api ? (
                <Badge tone="success" dot>
                  Matched
                </Badge>
              ) : (
                <Button size="sm" icon="sparkles" loading={busy === 'verify'} disabled={locked || !canReview} onClick={verify}>
                  Run PAN check
                </Button>
              )
            }
          />
          <div className="px-4 py-3 text-[13px]">
            {k.api ? (
              <p className="text-ink-soft">
                PAN {k.api.panStatus ? k.api.panStatus.toLowerCase() : 'active and valid'} · name match <strong className="text-ink">{k.api.nameMatch}%</strong> · checked {fmtDateTime(k.api.at)}
                {k.api.provider ? ` · ${k.api.provider}` : ''}
                {k.api.providerRef ? ` (${k.api.providerRef})` : ''}
              </p>
            ) : (
              <p className="text-muted">Checks the PAN with the provider (ITD) and compares the name on PAN.</p>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Checklist" icon="listChecks" description={`${CHECKS.filter(([key]) => k.checklist?.[key]).length} of ${CHECKS.length}`} />
          <div className="flex flex-col gap-2 px-4 py-3">
            {CHECKS.map(([key, label]) => (
              <label key={key} className="flex items-start gap-2 text-[13px] text-ink">
                <input type="checkbox" className="mt-0.5" checked={!!k.checklist?.[key]} disabled={locked || !canReview || busy === `chk-${key}`} onChange={() => setCheck(key)} />
                {label}
              </label>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Reviewer note" icon="message" />
          <div className="px-4 py-3">
            <Textarea rows={3} value={note} maxLength={1000} disabled={locked || !canReview} placeholder="Notes on document quality or remarks" onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} onBlur={saveNote} aria-label="Reviewer note" />
            <p className="mt-1 text-[11px] text-muted">Saved when you leave the box.</p>
          </div>
        </Card>

        {!locked ? (
          <Card>
            <div className="flex flex-col gap-2 p-4">
              {!canDecide ? <p className="text-xs text-muted">Approving or asking for resubmission needs Onboarding › Approve.</p> : !allChecked ? <p className="text-xs text-muted">Tick all four checklist items to approve.</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" className="flex-1" disabled={!canDecide} onClick={() => (setReason(''), setReasonError(''), setRejecting(true))}>
                  Request resubmission
                </Button>
                <Button className="flex-1" icon="check" disabled={!canDecide || !allChecked} onClick={() => setApproving(true)}>
                  Approve KYC
                </Button>
              </div>
            </div>
          </Card>
        ) : null}
        {k.franchiseId || k.applicationId ? (
          <Button variant="ghost" size="sm" iconRight="arrowRight" onClick={() => navigate(k.applicationId ? `/onboarding/applications/${encodeURIComponent(k.applicationId)}` : `/franchise/master-data/${encodeURIComponent(k.franchiseId!)}?tab=kyc`)}>
            {k.applicationId ? 'Open the application' : 'Open the franchise'}
          </Button>
        ) : null}
      </div>

      {viewing ? <DocViewer doc={viewing} onClose={() => setViewing(null)} /> : null}
      {editing ? <DetailsModal fields={fields} onClose={() => setEditing(false)} onSave={saveDetails} /> : null}
      <Modal
        open={approving}
        title="Approve KYC"
        description={`${k.applicant} · ${k.caseId}`}
        onClose={busy ? undefined : () => setApproving(false)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setApproving(false)} disabled={!!busy}>
              Cancel
            </Button>
            <Button icon="check" loading={busy === 'approve'} onClick={() => decide(true)}>
              Approve KYC
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-soft">The case is locked after approval and the franchise KYC becomes Verified.</p>
      </Modal>
      <Modal
        open={rejecting}
        title="Request resubmission"
        description="The applicant is told what to fix"
        onClose={busy ? undefined : () => setRejecting(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejecting(false)} disabled={!!busy}>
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

const ENTITY_TYPES = ['Proprietorship', 'Individual', 'Partnership', 'Private Limited', 'LLP', 'Public Limited', 'HUF', 'Firm', 'Other']

/** Edit the case details (current KYC workspace: PAN, entity, name, father's name, DOB, Aadhaar last 4, address). Saves only what changed. */
function DetailsModal({ fields, onClose, onSave }: { fields: KycCase['fields']; onClose: () => void; onSave: (changes: Partial<KycCase['fields']>) => Promise<void> | void }) {
  const initial: KycCase['fields'] = { ...fields, pan: fields.pan ?? '', entityType: fields.entityType ?? '', nameOnPan: fields.nameOnPan ?? '', fatherName: fields.fatherName ?? '', dob: fields.dob ?? '', aadhaarLast4: fields.aadhaarLast4 ?? '', address: fields.address ?? '' }
  const [form, setForm] = useState<KycCase['fields']>(initial)
  const [errors, setErrors] = useState<Partial<Record<keyof KycCase['fields'], string>>>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const set = (key: keyof KycCase['fields'], map: (v: string) => string = (v) => v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const v = map(e.target.value)
    setForm((x) => ({ ...x, [key]: v }))
    setErrors((x) => ({ ...x, [key]: undefined }))
  }
  const panChanged = form.pan !== initial.pan || form.nameOnPan.trim() !== initial.nameOnPan || form.dob !== initial.dob
  const save = async () => {
    const clean: KycCase['fields'] = { ...form, nameOnPan: form.nameOnPan.trim(), fatherName: form.fatherName?.trim() ?? '', address: form.address.trim(), entityType: form.entityType.trim() }
    const changes = Object.fromEntries((Object.keys(clean) as (keyof KycCase['fields'])[]).filter((key) => (clean[key] ?? '') !== (initial[key] ?? '')).map((key) => [key, clean[key] ?? ''])) as Partial<KycCase['fields']>
    // Same formats as the server (only the fields that changed are sent and checked).
    const e: typeof errors = {}
    if ('pan' in changes && !/^[A-Z]{5}\d{4}[A-Z]$/.test(clean.pan)) e.pan = 'Enter a valid PAN, like ABCDE1234F'
    if ('entityType' in changes && clean.entityType.length < 2) e.entityType = 'Select the entity type'
    if ('nameOnPan' in changes && clean.nameOnPan.length < 2) e.nameOnPan = 'Enter the name as on the PAN'
    if ('aadhaarLast4' in changes && !/^\d{4}$/.test(clean.aadhaarLast4)) e.aadhaarLast4 = 'Enter the last 4 digits of the Aadhaar only'
    if ('dob' in changes && !/^\d{4}-\d{2}-\d{2}$/.test(clean.dob)) e.dob = 'Enter the date of birth'
    else if ('dob' in changes && clean.dob > new Date().toISOString().slice(0, 10)) e.dob = 'Date of birth cannot be in the future'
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
          <Button variant="secondary" onClick={onClose} disabled={busy}>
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
          <Input value={form.pan} maxLength={10} className="uppercase tabular-nums" invalid={!!errors.pan} onChange={set('pan', (v) => v.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        </Field>
        <Field label="Entity type" error={errors.entityType}>
          <Select value={form.entityType} invalid={!!errors.entityType} onChange={set('entityType')}>
            {[...new Set([form.entityType, ...ENTITY_TYPES])].filter(Boolean).map((t) => (
              <option key={t} value={t}>
                {t}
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
          <Input type="date" value={form.dob} max={new Date().toISOString().slice(0, 10)} invalid={!!errors.dob} onChange={set('dob')} />
        </Field>
        <Field label="Aadhaar (Last 4)" required error={errors.aadhaarLast4} hint="Only the last 4 digits are kept; shown as •••• •••• 1234">
          <Input value={form.aadhaarLast4} inputMode="numeric" maxLength={4} className="tabular-nums" invalid={!!errors.aadhaarLast4} onChange={set('aadhaarLast4', (v) => v.replace(/\D/g, '').slice(0, 4))} />
        </Field>
        <Field label="Registered Address" className="sm:col-span-2" error={errors.address}>
          <Textarea rows={2} value={form.address} maxLength={300} invalid={!!errors.address} onChange={set('address')} />
        </Field>
      </div>
    </Modal>
  )
}
