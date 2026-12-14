// TDS letters (`/operations/tds`): TDS Document Master, access audit log and visibility check, with the same data,
// rights (§17 matrix + backend overrides), review / withdraw / replace actions and CSV export as the current page.
import { useEffect, useMemo, useState } from 'react'
import { PageSwitch, TDS_PAGES } from '~/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName } from '@/data/workflow'
import { TDS_ACTIONS, exportTdsCsv, loadTdsAccessLog, loadTdsAccessLogs, openTdsAsync, reviewTdsAsync, tdsLoader, useTdsLetters, withdrawTdsAsync, type TdsDoc } from '@/data/tdsLetters'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Select, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { contains, day, NoAccess, onSelect, siteInfo, todayIso, useFranchiseContacts, when } from '../shared'
import { useEodRights } from '../eod/common'
import { useSites } from '@/data/network'
import { frNameOf } from '@/data/eodStore'
import { periodLabel } from '@/data/wlaStatements'
import { monthOptions } from '../sumitForm'
import { fyOf, quarterOf } from './period'

const FILTERS = ['tab', 'q', 'probe', 'month', 'site', 'atm', 'fr', 'state', 'up', 'hc', 'ac', 'act'] as const
type LogRow = TdsDoc['access'][number] & { key: string; doc: TdsDoc }
// client 14.12.2026: Sumit's "TDS Letters – Monthly Upload Status" (frontend-main TdsLettersList.tsx). For the chosen month
// (its financial year and quarter) every ATM shows once: Uploaded when its letter is in, otherwise Pending.
const DRAFT_KEYS = ['month', 'site', 'atm', 'fr', 'state', 'up', 'hc', 'ac', 'act'] as const
type Draft = Record<(typeof DRAFT_KEYS)[number], string>
type Row = { key: string; d?: TdsDoc; atmId: string; siteId: string; frName: string; status: string; action: string }

export default function TdsList() {
  const contacts = useFranchiseContacts()
  const docs = useTdsLetters()
  const load = tdsLoader.use()
  const role = useRole()
  const rights = useEodRights('TDS Letter')
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(20)
  const [withdraw, setWithdraw] = useState<TdsDoc | null>(null)
  const [review, setReview] = useState<TdsDoc | null>(null)
  const [extra, setExtra] = useState(false)
  const { sites } = useSites()
  const tab = values.tab === 'log' || values.tab === 'visibility' ? values.tab : 'master'
  const month = values.month || todayIso().slice(0, 7)
  const [draft, setDraft] = useState<Draft>(() => ({ ...(Object.fromEntries(DRAFT_KEYS.map((k) => [k, values[k] ?? ''])) as Draft), month }))
  const dset = (k: keyof Draft) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))

  const allRows = useMemo<Row[]>(() => {
    const fy = fyOf(month)
    const q = quarterOf(month)
    const inMonth = docs.filter((d) => d.fy === fy && d.period === q)
    const docRows: Row[] = inMonth.map((d) => ({
      key: d.id, d, atmId: d.atmId ?? '', siteId: siteInfoId(d.atmId, sites), frName: d.franchiseName,
      status: d.status === 'Active' ? 'Uploaded' : d.status, action: d.actionTaken ?? (d.reviewedAt ? 'Verified' : 'Review'),
    }))
    const covered = new Set(inMonth.filter((d) => d.status === 'Active').flatMap((d) => [d.atmId ? `a:${d.atmId}` : `f:${d.frId}`]))
    const pending: Row[] = sites
      .filter((s) => s.atmId && s.frId && !covered.has(`a:${s.atmId}`) && !covered.has(`f:${s.frId}`))
      .map((s) => ({ key: `p-${s.siteId}`, atmId: s.atmId, siteId: s.siteId, frName: frNameOf(s.frId), status: 'Pending', action: 'Send Reminder' }))
    return [...docRows, ...pending]
  }, [docs, sites, month])
  const rows = useMemo(
    () =>
      allRows.filter((r) => {
        const info = siteInfo(r.atmId)
        return (
          (!values.site || r.siteId === values.site) &&
          (!values.atm || r.atmId === values.atm) &&
          (!values.fr || r.frName === values.fr) &&
          (!values.state || info.state === values.state) &&
          (!values.up || r.status === values.up) &&
          (!values.hc || r.d?.hitachiCode === values.hc) &&
          (!values.ac || info.acStatus === values.ac) &&
          (!values.act || r.action === values.act) &&
          contains(values.q, r.d?.id, r.atmId, r.siteId, r.frName, r.d?.file.name)
        )
      }),
    [allRows, values.site, values.atm, values.fr, values.state, values.up, values.hc, values.ac, values.act, values.q],
  )
  const opts = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort()
  const log = useMemo<LogRow[]>(
    () => docs.flatMap((d) => d.access.map((a, i) => ({ ...a, key: `${d.id}-${i}`, doc: d }))).sort((a, b) => b.at.localeCompare(a.at)),
    [docs],
  )
  const franchises = useMemo(() => [...new Map(docs.map((d) => [d.frId, d.franchiseName])).entries()], [docs])
  // API mode: the list omits access logs; load them for the audit tab (reading the log is not a view)
  const docIds = docs.map((d) => d.id).join(',')
  useEffect(() => {
    if (apiEnabled && tab === 'log' && docIds) void loadTdsAccessLogs(docIds.split(','))
  }, [tab, docIds])

  if (!rights.view || role === 'Franchisee') return <NoAccess what="TDS letters" />

  const filtered = DRAFT_KEYS.some((k) => k !== 'month' && values[k]) || !!values.q
  const clearAll = () => {
    setDraft({ ...(Object.fromEntries(DRAFT_KEYS.map((k) => [k, ''])) as Draft), month: todayIso().slice(0, 7) })
    update({ q: '', month: '', site: '', atm: '', fr: '', state: '', up: '', hc: '', ac: '', act: '' })
  }
  const exportRows = () => {
    const ds = rows.filter((r) => r.d).map((r) => r.d!)
    if (!ds.length) return toast.error('No uploaded letters to download for these filters.')
    exportTdsCsv(ds)
  }
  const probeDocs = docs.filter((d) => d.frId === values.probe && d.status === 'Active')
  const logAndToast = (p: Promise<unknown>) => void p.catch((e) => toast.error((e as Error).message))

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="TDS Letters – Monthly Upload Status"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'TDS Letters' }]}
        actions={
          rights.create ? (
            <Button icon="plus" onClick={() => navigate('/operations/tds/upload')}>
              Upload TDS Letter
            </Button>
          ) : null
        }
      />
      <p className="-mt-2 mb-2 text-[13px] text-muted">View and manage TDS letters uploaded by franchises for the selected month.</p>
      <PageSwitch items={TDS_PAGES} active="/operations/tds" />

      <Card className="mb-3 shrink-0">
        <CardHeader icon="filter" tone="brand" title="Filter" description="Use below filters to search and manage TDS letter records." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Month & Year" required>
            <Select value={draft.month} onChange={dset('month')}>
              {monthOptions(draft.month).map((m) => (
                <option key={m} value={m}>{periodLabel(m)}</option>
              ))}
            </Select>
          </Field>
          <Field label="Site ID">
            <Select value={draft.site} onChange={dset('site')}>
              <option value="">Select site ID</option>
              {opts(allRows.map((r) => r.siteId)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={dset('atm')}>
              <option value="">Select ATM ID</option>
              {opts(allRows.map((r) => r.atmId)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Franchise Name">
            <Select value={draft.fr} onChange={dset('fr')}>
              <option value="">Select franchise</option>
              {opts(allRows.map((r) => r.frName)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="State">
            <Select value={draft.state} onChange={dset('state')}>
              <option value="">Select state</option>
              {opts(allRows.map((r) => siteInfo(r.atmId).state)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Upload Status">
            <Select value={draft.up} onChange={dset('up')}>
              <option value="">Select status</option>
              {['Uploaded', 'Pending', 'Superseded', 'Withdrawn'].map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
        </div>
        {extra ? (
          <div className="grid gap-3 border-t border-line px-4 py-3 sm:grid-cols-3">
            <Field label="Hitachi Code">
              <Select value={draft.hc} onChange={dset('hc')}>
                <option value="">All codes</option>
                {opts(docs.map((d) => d.hitachiCode ?? '')).map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
            <Field label="A/C Status">
              <Select value={draft.ac} onChange={dset('ac')}>
                <option value="">All</option>
                {opts(allRows.map((r) => siteInfo(r.atmId).acStatus)).map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
            <Field label="Action to be Taken">
              <Select value={draft.act} onChange={dset('act')}>
                <option value="">All</option>
                {TDS_ACTIONS.map((x) => <option key={x}>{x}</option>)}
              </Select>
            </Field>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 pb-4">
          <Button className="mr-auto" variant="ghost" size="sm" icon={extra ? 'x' : 'plus'} onClick={() => setExtra((o) => !o)}>
            {extra ? 'Hide extra filters' : 'Add Filter Option'}
          </Button>
          {rights.export ? (
            <Button variant="secondary" icon="download" onClick={exportRows}>
              Download
            </Button>
          ) : null}
          <Button icon="search" onClick={() => update({ ...draft, month: draft.month === todayIso().slice(0, 7) ? '' : draft.month })}>Search</Button>
          <Button variant="secondary" icon="refresh" onClick={clearAll}>Reset</Button>
        </div>
      </Card>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <CardHeader icon="fileText" tone="brand" title={`TDS Letters Upload Status – ${periodLabel(month)}`} action={<span className="text-[12px] text-muted">Total Records: <strong className="text-ink">{rows.length}</strong></span>} />
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={tab}
            onChange={(v: string) => update({ tab: v === 'master' ? '' : v })}
            tabs={[
              { value: 'master', label: 'Monthly upload status', count: rows.length },
              { value: 'log', label: 'Access audit log', count: log.length },
              { value: 'visibility', label: 'Visibility check' },
            ]}
          />
        </div>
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
                rowKey={(r: Row) => r.key}
                minWidth={1600}
                empty={<EmptyState icon={filtered ? 'search' : 'fileText'} title="No records found matching filters" description="Try resetting or modifying filter criteria." />}
                // client 13.12.2026: Sumit's TDS Letters columns, same order (frontend-main TdsLettersList.tsx)
                columns={[
                  { key: 'sn', header: 'S.N.', align: 'center', cell: (r: Row) => <span className="tabular-nums text-muted">{rows.indexOf(r) + 1}</span> },
                  { key: 'fy', header: 'Month', cell: (r: Row) => <span className="block whitespace-nowrap"><span className="block">{periodLabel(month)}</span>{r.d ? <span className="block text-[11px] text-muted">FY {r.d.fy} · {r.d.period}</span> : null}</span> },
                  { key: 'hc', header: 'Hitachi Code', cell: (r: Row) => <span className="whitespace-nowrap">{r.d?.hitachiCode || '—'}</span> },
                  { key: 'atm', header: 'ATM ID', cell: (r: Row) => <span className="whitespace-nowrap font-medium text-ink">{r.atmId || '—'}</span> },
                  { key: 'loc', header: 'Location', cell: (r: Row) => <span className="block max-w-[12rem] truncate">{siteInfo(r.atmId).location || '—'}</span> },
                  { key: 'fr', header: 'Franchise Name', cell: (r: Row) => <span className="block max-w-56 truncate" title={r.frName}>{r.frName}</span> },
                  { key: 'mob', header: 'Contact No.', cell: (r: Row) => <span className="whitespace-nowrap tabular-nums">{siteInfo(r.atmId, contacts).contact || '—'}</span> },
                  { key: 'state', header: 'State', cell: (r: Row) => <span className="whitespace-nowrap">{siteInfo(r.atmId).state || '—'}</span> },
                  { key: 'cl', header: 'CL Date', cell: (r: Row) => <span className="whitespace-nowrap">{r.d?.clDate ? day(r.d.clDate) : '—'}</span> },
                  { key: 'ac', header: 'A/C Status', cell: (r: Row) => <span className="whitespace-nowrap">{siteInfo(r.atmId).acStatus || '—'}</span> },
                  { key: 'st', header: 'Upload Status', cell: (r: Row) => <Badge tone={r.status === 'Uploaded' ? 'success' : r.status === 'Pending' ? 'danger' : 'neutral'}>{r.status}</Badge> },
                  { key: 'rmk', header: 'Remark', cell: (r: Row) => <span className="block max-w-[12rem] truncate text-xs" title={r.d?.remarks}>{r.d?.remarks || '—'}</span> },
                  {
                    key: 'at',
                    header: 'Action Taken',
                    cell: (r: Row) =>
                      r.action === 'Review' && r.d && apiEnabled && rights.verify && r.d.status === 'Active' ? (
                        <Button size="sm" variant="ghost" disabled={r.d.uploadedBy === actorName()} title={r.d.uploadedBy === actorName() ? 'The uploader cannot review their own document' : undefined} onClick={() => setReview(r.d!)}>
                          Review
                        </Button>
                      ) : (
                        <span className={`whitespace-nowrap font-medium ${r.action === 'Verified' ? 'text-success-700' : 'text-warning-700'}`}>{r.action}</span>
                      ),
                  },
                  {
                    key: 'act',
                    header: 'Action',
                    cell: (r: Row) => {
                      const d = r.d
                      if (!d) return rights.create ? <Button size="sm" variant="secondary" icon="plus" onClick={() => navigate('/operations/tds/upload')}>Upload</Button> : null
                      return (
                        <span className="flex justify-end gap-1 whitespace-nowrap">
                          {apiEnabled ? (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => logAndToast(loadTdsAccessLog(d.id))}>
                                Log
                              </Button>
                              {d.fileId ? <Button size="sm" variant="ghost" icon="eye" aria-label="View TDS Letter" title="View TDS Letter" onClick={() => logAndToast(openTdsAsync(d.id, 'Download').then(() => loadTdsAccessLog(d.id)))} /> : null}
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
                      )
                    },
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
                { key: 'doc', header: 'Document', cell: (a: LogRow) => <span className="whitespace-nowrap">{a.doc.id}</span> },
                { key: 'fr', header: 'Franchise Name', cell: (a: LogRow) => <span className="block max-w-56 truncate" title={a.doc.franchiseName}>{a.doc.franchiseName}</span> },
                { key: 'fy', header: 'FY / period', cell: (a: LogRow) => <span className="whitespace-nowrap">{`${a.doc.fy} · ${a.doc.period}`}</span> },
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
            <Field label="Franchise Name" className="max-w-md">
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

/** Site ID of an ATM from the site master (letters store only the ATM). */
function siteInfoId(atmId: string | undefined, sites: { atmId: string; siteId: string }[]) {
  return (atmId && sites.find((s) => s.atmId === atmId)?.siteId) || ''
}
