// TDS letters (`/operations/tds`): TDS Document Master, access audit log and visibility check, with the same data,
// rights (§17 matrix + backend overrides), review / withdraw / replace actions and CSV export as the current page.
import { useEffect, useMemo, useState } from 'react'
import { PageSwitch, TDS_PAGES } from '~/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName } from '@/data/workflow'
import { FINANCIAL_YEARS, TDS_DOC_TYPES, exportTdsCsv, loadTdsAccessLog, loadTdsAccessLogs, openTdsAsync, reviewTdsAsync, tdsLoader, useTdsLetters, withdrawTdsAsync, type TdsDoc } from '@/data/tdsLetters'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Stat, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { NoAccess, contains, fmtSize, inr, onSelect, when } from '../shared'
import { RolesModal, useEodRights } from '../eod/common'

const FILTERS = ['tab', 'q', 'fy', 'type', 'status', 'probe'] as const
type LogRow = TdsDoc['access'][number] & { key: string; doc: TdsDoc }

export default function TdsList() {
  const docs = useTdsLetters()
  const load = tdsLoader.use()
  const role = useRole()
  const rights = useEodRights('TDS Letter')
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [withdraw, setWithdraw] = useState<TdsDoc | null>(null)
  const [review, setReview] = useState<TdsDoc | null>(null)
  const [roles, setRoles] = useState(false)
  const tab = values.tab === 'log' || values.tab === 'visibility' ? values.tab : 'master'
  // as in the current app the master opens on Active documents; "all" shows every status
  const status = values.status === 'all' ? '' : values.status || 'Active'

  const rows = useMemo(
    () => docs.filter((d) => (!values.fy || d.fy === values.fy) && (!values.type || d.docType === values.type) && (!status || d.status === status) && contains(values.q, d.id, d.frId, d.franchiseName, d.file.name)),
    [docs, values.fy, values.type, status, values.q],
  )
  const log = useMemo<LogRow[]>(
    () => docs.flatMap((d) => d.access.map((a, i) => ({ ...a, key: `${d.id}-${i}`, doc: d }))).filter((a) => contains(values.q, a.doc.id, a.doc.franchiseName, a.by)).sort((a, b) => b.at.localeCompare(a.at)),
    [docs, values.q],
  )
  const franchises = useMemo(() => [...new Map(docs.map((d) => [d.frId, d.franchiseName])).entries()], [docs])
  // API mode: the list omits access logs; load them for the audit tab (reading the log is not a view)
  const docIds = docs.map((d) => d.id).join(',')
  useEffect(() => {
    if (apiEnabled && tab === 'log' && docIds) void loadTdsAccessLogs(docIds.split(','))
  }, [tab, docIds])

  if (!rights.view || role === 'Franchisee') return <NoAccess what="TDS letters" />

  const filtered = Boolean(values.q || values.fy || values.type || values.status)
  const clearAll = () => {
    search.reset()
    update({ q: '', fy: '', type: '', status: '' })
  }
  const probeDocs = docs.filter((d) => d.frId === values.probe && d.status === 'Active')
  const logAndToast = (p: Promise<unknown>) => void p.catch((e) => toast.error((e as Error).message))

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="TDS"
        singleLine
        meta={<Badge>{docs.length} documents</Badge>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportTdsCsv(rows)}>
                Export CSV
              </Button>
            ) : null}
            {rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/tds/upload')}>
                Upload TDS PDF
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={TDS_PAGES} active="/operations/tds" />
      <p className="-mt-2 mb-3 text-[13px] text-muted">
        CRM / Finance upload TDS PDFs mapped to a franchise and financial year. Each document is visible only to its mapped franchise in the mobile app; every view and download is logged.
      </p>

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
        <Stat label="Active documents" value={docs.filter((d) => d.status === 'Active').length} />
        <Stat label="Franchises mapped" value={new Set(docs.map((d) => d.frId)).size} />
        <Stat label="Franchise views / downloads" value={docs.reduce((s, d) => s + d.access.length, 0)} />
        <Stat label="Superseded / withdrawn" value={docs.filter((d) => d.status !== 'Active').length} />
      </div>
      {apiEnabled ? (
        <Alert tone="info" className="mb-3 shrink-0">
          Access logs come from the server: open the Access audit log tab or use Log on a row. Reading the log does not count as a view.
        </Alert>
      ) : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={tab}
            onChange={(v: string) => update({ tab: v === 'master' ? '' : v })}
            tabs={[
              { value: 'master', label: 'TDS Document Master', count: rows.length },
              { value: 'log', label: 'Access audit log', count: log.length },
              { value: 'visibility', label: 'Visibility check' },
            ]}
          />
        </div>
        {tab !== 'visibility' ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder={tab === 'log' ? 'Document, franchise, user' : 'Document ID, franchise, file'} aria-label="Search" />
            {tab === 'master' ? (
              <>
                <Select className="w-36!" value={values.fy} onChange={onSelect((fy) => update({ fy }))} aria-label="Financial year">
                  <option value="">All years</option>
                  {FINANCIAL_YEARS.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
                <Select className="w-56!" value={values.type} onChange={onSelect((type) => update({ type }))} aria-label="Document type">
                  <option value="">All document types</option>
                  {TDS_DOC_TYPES.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
                <Select className="w-36!" value={values.status || 'Active'} onChange={onSelect((v) => update({ status: v === 'Active' ? '' : v }))} aria-label="Status">
                  <option value="all">All statuses</option>
                  {['Active', 'Superseded', 'Withdrawn'].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </>
            ) : null}
            {filtered ? (
              <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
                Clear
              </Button>
            ) : null}
          </div>
        ) : null}

        {load.error ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void tdsLoader.reload()}>Retry</Button>}>
            Could not load TDS documents: {load.error}
          </Alert>
        ) : null}

        {tab === 'master' ? (
          load.error && !docs.length ? (
            <ErrorState message={load.error} onRetry={() => void tdsLoader.reload()} />
          ) : (
            <>
              <DataTable
                loading={load.loading && !docs.length}
                rows={rows.slice((page - 1) * limit, page * limit)}
                rowKey={(d: TdsDoc) => d.id}
                minWidth={1250}
                empty={<EmptyState icon={filtered ? 'search' : 'fileText'} title={filtered ? 'No matching documents' : 'No TDS documents'} description={filtered ? 'Try another search or filter.' : 'Uploaded TDS letters show up here.'} />}
                columns={[
                  {
                    key: 'id',
                    header: 'Document',
                    cell: (d: TdsDoc) => (
                      <span className="block">
                        <span className="block font-medium text-ink">{d.id}</span>
                        <span className="block text-[11px] text-muted">v{d.version}{d.replaces ? ` · replaces ${d.replaces}` : ''}</span>
                      </span>
                    ),
                  },
                  { key: 'fr', header: 'Mapped franchise (only viewer)', cell: (d: TdsDoc) => <span className="block"><span className="block">{d.franchiseName}</span><span className="block text-[11px] text-muted">{d.frId}</span></span> },
                  { key: 'fy', header: 'FY / period', cell: (d: TdsDoc) => <span className="block whitespace-nowrap"><span className="block">FY {d.fy}</span><span className="block text-[11px] text-muted">{d.period}</span></span> },
                  { key: 'type', header: 'Type', cell: (d: TdsDoc) => d.docType },
                  { key: 'amt', header: 'TDS amount', align: 'right', cell: (d: TdsDoc) => <span className="tabular-nums">{d.tdsAmount == null ? '—' : inr(d.tdsAmount)}</span> },
                  { key: 'file', header: 'File', cell: (d: TdsDoc) => <span className="block"><span className="block max-w-[12rem] truncate" title={d.file.name}>{d.file.name}</span><span className="block text-[11px] text-muted">{fmtSize(d.file.size)}</span></span> },
                  { key: 'up', header: 'Uploaded', cell: (d: TdsDoc) => <span className="block"><span className="block">{d.uploadedBy}</span><span className="block text-[11px] whitespace-nowrap text-muted">{d.uploaderRole} · {when(d.uploadedAt)}</span></span> },
                  {
                    key: 'st',
                    header: 'Status',
                    cell: (d: TdsDoc) => (
                      <span className="block">
                        <Badge tone={d.status === 'Active' ? 'success' : 'neutral'} dot>{d.status}</Badge>
                        {d.withdrawnReason ? <span className="block text-[11px] text-muted">{d.withdrawnReason}</span> : null}
                        {d.reviewedBy ? <span className="block text-[11px] text-muted">Reviewed by {d.reviewedBy}</span> : null}
                      </span>
                    ),
                  },
                  { key: 'views', header: 'Views / downloads', align: 'right', cell: (d: TdsDoc) => <span className="tabular-nums">{d.access.filter((a) => a.action === 'View').length} / {d.access.filter((a) => a.action === 'Download').length}</span> },
                  {
                    key: 'act',
                    header: '',
                    cell: (d: TdsDoc) => (
                      <span className="flex flex-wrap justify-end gap-1">
                        {apiEnabled ? (
                          <>
                            <Button size="sm" variant="ghost" onClick={() => logAndToast(loadTdsAccessLog(d.id))}>
                              Log
                            </Button>
                            {d.fileId ? <Button size="sm" variant="ghost" icon="download" aria-label="Download PDF" onClick={() => logAndToast(openTdsAsync(d.id, 'Download').then(() => loadTdsAccessLog(d.id)))} /> : null}
                            {d.status === 'Active' && rights.verify && !d.reviewedAt ? (
                              <Button size="sm" disabled={d.uploadedBy === actorName()} title={d.uploadedBy === actorName() ? 'The uploader cannot review their own document' : undefined} onClick={() => setReview(d)}>
                                Review
                              </Button>
                            ) : null}
                          </>
                        ) : null}
                        {d.status === 'Active' && (rights.create || rights.verify) ? (
                          <>
                            <Button size="sm" variant="secondary" icon="refresh" onClick={() => navigate(`/operations/tds/upload?replace=${d.id}`)}>
                              Replace
                            </Button>
                            {rights.verify || rights.approve ? (
                              <Button size="sm" variant="danger" onClick={() => setWithdraw(d)}>
                                Withdraw
                              </Button>
                            ) : null}
                          </>
                        ) : null}
                      </span>
                    ),
                  },
                ]}
              />
              {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
            </>
          )
        ) : null}

        {tab === 'log' ? (
          <>
            <DataTable
              rows={log.slice((page - 1) * limit, page * limit)}
              rowKey={(a: LogRow) => a.key}
              minWidth={900}
              empty={<EmptyState icon="history" title="No views or downloads yet" description="Every time a franchise opens or downloads its TDS letter, it is logged here." />}
              columns={[
                { key: 'at', header: 'When', cell: (a: LogRow) => <span className="whitespace-nowrap">{when(a.at)}</span> },
                { key: 'by', header: 'Who', cell: (a: LogRow) => a.by },
                { key: 'action', header: 'Action', cell: (a: LogRow) => <Badge tone={a.action === 'Download' ? 'info' : 'neutral'}>{a.action}</Badge> },
                { key: 'ch', header: 'Channel', cell: (a: LogRow) => a.channel },
                { key: 'doc', header: 'Document', cell: (a: LogRow) => a.doc.id },
                { key: 'fr', header: 'Franchise', cell: (a: LogRow) => a.doc.franchiseName },
                { key: 'fy', header: 'FY / period', cell: (a: LogRow) => `${a.doc.fy} · ${a.doc.period}` },
              ]}
            />
            {log.length ? <Pagination page={page} limit={limit} total={log.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
          </>
        ) : null}

        {tab === 'visibility' ? (
          <div className="space-y-3 p-4">
            <div>
              <p className="text-[13px] font-medium text-ink">What does a franchise see in its app?</p>
              <p className="text-[12px] text-muted">Documents are filtered by the mapped franchise ID; nobody else can open them.</p>
            </div>
            <Field label="Franchise" className="max-w-md">
              <Select value={values.probe} onChange={onSelect((probe) => update({ probe }, { replace: true }))}>
                <option value="">Select franchise</option>
                {franchises.map(([id, name]) => (
                  <option key={id} value={id}>
                    {id} · {name}
                  </option>
                ))}
              </Select>
            </Field>
            {values.probe ? (
              <>
                <Alert tone="info">
                  {franchises.find(([id]) => id === values.probe)?.[1]} sees {probeDocs.length} document(s): {probeDocs.map((d) => `${d.id} (FY ${d.fy} ${d.period})`).join(', ') || 'none'}.
                </Alert>
                <Alert tone="warning">Hidden from this franchise: {docs.filter((d) => d.frId !== values.probe).length} document(s) mapped to other franchises.</Alert>
              </>
            ) : null}
          </div>
        ) : null}
      </Card>

      <RolesModal open={roles} modules={['TDS Letter']} onClose={() => setRoles(false)} />
      {withdraw ? <WithdrawModal key={withdraw.id} d={withdraw} onClose={() => setWithdraw(null)} /> : null}
      {review ? <ReviewModal key={review.id} d={review} onClose={() => setReview(null)} /> : null}
    </div>
  )
}

function WithdrawModal({ d, onClose }: { d: TdsDoc; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e = await withdrawTdsAsync(d.id, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${d.id} withdrawn. It is hidden from the franchise app.`)
    onClose()
  }
  return (
    <Modal
      open
      title={`Withdraw ${d.id}`}
      description={`${d.franchiseName} · FY ${d.fy}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void save()}>Withdraw</Button>
        </>
      }
    >
      <Field label="Reason" required>
        <Textarea rows={3} value={reason} onChange={onSelect(setReason)} autoFocus />
      </Field>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}

function ReviewModal({ d, onClose }: { d: TdsDoc; onClose: () => void }) {
  const toast = useToast()
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e = await reviewTdsAsync(d.id, note)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${d.id} reviewed`)
    onClose()
  }
  return (
    <Modal
      open
      title={`Review ${d.id}`}
      description={`${d.franchiseName} · FY ${d.fy} · ${d.period}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Mark reviewed</Button>
        </>
      }
    >
      <Field label="Review note" hint="Optional">
        <Textarea rows={3} value={note} onChange={onSelect(setNote)} autoFocus />
      </Field>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}
