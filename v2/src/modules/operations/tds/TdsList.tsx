// TDS letters (`/operations/tds-letters`): TDS Document Master, access audit log and visibility check, with the same data,
// rights (§17 matrix + backend overrides), review / withdraw / replace actions and CSV export as the current page.
import { useEffect, useMemo, useState } from 'react'
import { PageSwitch, TDS_PAGES } from '~/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName } from '@/data/workflow'
import { TDS_ACTIONS, loadTdsAccessLogs, reviewTdsAsync, tdsLoader, useTdsLetters, withdrawTdsAsync, type TdsDoc } from '@/data/tdsLetters'
import { CRISP_SCOPE, CRISP_CARD, Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, Select, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { contains, NoAccess, onSelect, siteInfo, todayIso, useFranchiseContacts, when } from '../shared'
import { useEodRights } from '../eod/common'
import { periodLabel } from '@/data/wlaStatements'
import { monthOptions } from '../sumitForm'
import { TDS_ROW_STATUSES, exportTdsTable, useTdsColumns, useTdsRows, type TdsRow } from './tdsTable'

const FILTERS = ['tab', 'q', 'probe', 'month', 'atm', 'fr', 'state', 'up', 'hc', 'ac', 'act'] as const
type LogRow = TdsDoc['access'][number] & { key: string; doc: TdsDoc }
// client 14.12.2026: for the chosen month only the current letter of each ATM shows (older superseded versions are
// left out) and the ones under rectification (withdrawn, waiting for a corrected upload). No Site ID column / filter.
const DRAFT_KEYS = ['month', 'atm', 'fr', 'state', 'up', 'hc', 'ac', 'act'] as const
type Draft = Record<(typeof DRAFT_KEYS)[number], string>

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
  const tab = values.tab === 'log' || values.tab === 'visibility' ? values.tab : 'master'
  const month = values.month || todayIso().slice(0, 7)
  const [draft, setDraft] = useState<Draft>(() => ({ ...(Object.fromEntries(DRAFT_KEYS.map((k) => [k, values[k] ?? ''])) as Draft), month }))
  const dset = (k: keyof Draft) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))

  const allRows = useTdsRows(docs, month)
  const rows = useMemo(
    () =>
      allRows.filter((r) => {
        const info = siteInfo(r.d.atmId)
        return (
          (!values.atm || r.d.atmId === values.atm) &&
          (!values.fr || r.d.franchiseName === values.fr) &&
          (!values.state || info.state === values.state) &&
          (!values.up || r.status === values.up) &&
          (!values.hc || r.d.hitachiCode === values.hc) &&
          (!values.ac || info.acStatus === values.ac) &&
          (!values.act || r.action === values.act) &&
          contains(values.q, r.d.id, r.d.atmId, r.d.franchiseName, r.d.file.name)
        )
      }),
    [allRows, values.atm, values.fr, values.state, values.up, values.hc, values.ac, values.act, values.q],
  )
  // client 15.12.2026: Review / Replace / Withdraw open from the ATM ID, not as row buttons
  const [acting, setActing] = useState<TdsDoc | null>(null)
  const columns = useTdsColumns({ rows, contacts, onAtm: (r: TdsRow) => setActing(r.d) })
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
    update({ q: '', month: '', atm: '', fr: '', state: '', up: '', hc: '', ac: '', act: '' })
  }
  const exportRows = () => {
    if (!rows.length) return toast.error('No letters to download for these filters.')
    exportTdsTable(rows, contacts, `tds-letters-${month}`)
  }
  const probeDocs = docs.filter((d) => d.frId === values.probe && d.status === 'Active')

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader info="View and manage TDS letters uploaded by franchises for the selected month."
        title="TDS Letters – Monthly Upload Status"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'TDS Letters' }]}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void tdsLoader.reload()}>
              Refresh
            </Button>
            {rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/tds-letters/upload')}>
                Upload TDS Letter
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={TDS_PAGES} active="/operations/tds-letters" />

      <Card className={`mb-3 shrink-0 ${CRISP_CARD}`}>
        <CardHeader icon="filter" tone="brand" title="Filter" description="Use below filters to search and manage TDS letter records." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Field label="Month & Year" required>
            <Select value={draft.month} onChange={dset('month')}>
              {monthOptions(draft.month).map((m) => (
                <option key={m} value={m}>{periodLabel(m)}</option>
              ))}
            </Select>
          </Field>
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={dset('atm')}>
              <option value="">Select ATM ID</option>
              {opts(allRows.map((r) => r.d.atmId ?? '')).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Franchise Name">
            <Select value={draft.fr} onChange={dset('fr')}>
              <option value="">Select franchise</option>
              {opts(allRows.map((r) => r.d.franchiseName)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="State">
            <Select value={draft.state} onChange={dset('state')}>
              <option value="">Select state</option>
              {opts(allRows.map((r) => siteInfo(r.d.atmId).state)).map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={draft.up} onChange={dset('up')}>
              <option value="">Select status</option>
              {TDS_ROW_STATUSES.map((x) => <option key={x}>{x}</option>)}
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
                {opts(allRows.map((r) => siteInfo(r.d.atmId).acStatus)).map((x) => <option key={x}>{x}</option>)}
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
          <Button className="mr-auto" variant="secondary" size="sm" icon={extra ? 'x' : 'plus'} onClick={() => setExtra((o) => !o)}>
            {extra ? 'Hide extra filters' : 'Add Filter Option'}
          </Button>
          {rights.export ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportRows}>
              Export CSV
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" icon="search" onClick={() => update({ ...draft, month: draft.month === todayIso().slice(0, 7) ? '' : draft.month })}>Search</Button>
          <Button variant="edit-outline" size="sm" icon="x" onClick={clearAll}>Reset</Button>
        </div>
      </Card>

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <CardHeader icon="fileText" tone="brand" title={`TDS Letters Upload Status – ${periodLabel(month)}`} action={<span className="text-label text-muted">Total Records: <strong className="text-ink">{rows.length}</strong></span>} />
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            chips
            className="mb-2!"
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
                rowKey={(r: TdsRow) => r.key}
                minWidth={1300}
                empty={<EmptyState icon={filtered ? 'search' : 'fileText'} title={filtered ? 'No records found matching filters' : 'No TDS letters for this month'} description={filtered ? 'Try resetting or modifying filter criteria.' : 'Current letters and the ones under rectification show here.'} />}
                columns={columns}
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
              <p className="text-body font-medium text-ink">What does a franchise see in its app?</p>
              <p className="text-label text-muted">Documents are filtered by the mapped franchise ID; nobody else can open them.</p>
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
      {acting ? (
        <Modal
          open
          onClose={() => setActing(null)}
          title={`${acting.atmId || acting.franchiseName} · ${acting.id}`}
          footer={<Button icon="x" variant="secondary" onClick={() => setActing(null)}>Close</Button>}
        >
          <div className="space-y-3 text-body">
            <p className="text-muted">
              {acting.franchiseName} · {acting.status === 'Active' ? 'Uploaded' : acting.status} · {acting.file.name}
            </p>
            <div className="flex flex-wrap gap-2">
              {acting.status === 'Active' && !acting.reviewedAt && apiEnabled && rights.verify ? (
                <Button icon="eye" size="sm" disabled={acting.uploadedBy === actorName()} title={acting.uploadedBy === actorName() ? 'The uploader cannot review their own document' : undefined} onClick={() => (setReview(acting), setActing(null))}>
                  Review
                </Button>
              ) : null}
              {rights.create || rights.verify ? (
                <Button size="sm" variant="edit-outline" icon={acting.status === 'Active' ? 'refresh' : 'file'} onClick={() => navigate(acting.status === 'Active' ? `/operations/tds-letters/upload?replace=${acting.id}` : '/operations/tds-letters/upload')}>
                  {acting.status === 'Active' ? 'Replace' : 'Re-upload'}
                </Button>
              ) : null}
              {acting.status === 'Active' && (rights.verify || rights.approve) ? (
                <Button icon="trash" size="sm" variant="danger-outline" onClick={() => (setWithdraw(acting), setActing(null))}>
                  Withdraw
                </Button>
              ) : null}
            </div>
          </div>
        </Modal>
      ) : null}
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
          <Button variant="danger-outline" icon="x" onClick={onClose}>Cancel</Button>
          <Button icon="trash" variant="danger" loading={busy} onClick={() => void save()}>Withdraw</Button>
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
          <Button variant="danger-outline" icon="x" onClick={onClose}>Cancel</Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>Mark reviewed</Button>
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
