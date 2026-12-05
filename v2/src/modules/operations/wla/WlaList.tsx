// WLA statements (`/operations/wla-statement`, `/operations/bank-statement`): verification queue, WLA Statement
// Master and all uploads, with the same review / process / withdraw / replace rules, export and statement view as
// the current page. The open statement is kept in the URL (`?open=ID`).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { apiEnabled } from '@/data/opsApi'
import { actorName, useWorkflow } from '@/data/workflow'
import { REVIEW_LABELS, WLA_STATUSES, canWithdrawWla, exportWlaCsv, logWlaAccessAsync, periodLabel, processWlaAsync, reviewWlaAsync, useWlaStatements, wlaLoader, withdrawWlaAsync, type WlaReviewCheck, type WlaStatement } from '@/data/wlaStatements'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Field, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { MiniTable, NoAccess, contains, day, fmtSize, onSelect, when } from '../shared'
import { CheckList, Timeline } from '../kit'
import { RolesModal, useEodRights } from '../eod/common'

const FILTERS = ['tab', 'q', 'period', 'status', 'open', 'hc'] as const
const TABS = [
  { value: 'queue', label: 'Verification queue', match: (x: WlaStatement) => x.status === 'Pending Verification' },
  { value: 'master', label: 'WLA Statement Master', match: (x: WlaStatement) => x.status === 'Accepted' },
  { value: 'all', label: 'All uploads and history', match: () => true },
]
const tone = (s: string) => (s === 'Accepted' || s === 'Processed' ? 'success' : s === 'Rejected' ? 'danger' : s === 'Returned' ? 'warning' : s === 'Replaced' || s === 'Withdrawn' ? 'neutral' : 'info')
export const WlaStatus = ({ status }: { status: string }) => (
  <Badge tone={tone(status)} dot>
    {status}
  </Badge>
)

export default function WlaList() {
  const list = useWlaStatements()
  const load = wlaLoader.use()
  const role = useRole()
  const rights = useEodRights('WLA Statement')
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [processId, setProcessId] = useState<string | null>(null)
  const [withdrawId, setWithdrawId] = useState<string | null>(null)
  const [roles, setRoles] = useState(false)
  const tab = TABS.find((t) => t.value === values.tab) ?? TABS[0]
  const periods = useMemo(() => [...new Set(list.map((x) => x.period))].sort().reverse(), [list])
  const base = useMemo(
    () => list.filter((x) => (!values.period || x.period === values.period) && (!values.hc || x.hitachiCode === values.hc) && contains(values.q, x.id, x.franchiseName, x.atmId, x.siteId, x.wlaAccount, x.file.name, x.hitachiCode)),
    [list, values.period, values.hc, values.q],
  )
  const hitachiCodes = useMemo(() => [...new Set(list.map((x) => x.hitachiCode).filter((x): x is string => !!x))].sort(), [list])
  // the status filter exists on "All uploads" only, as in the current app
  const rows = useMemo(() => base.filter(tab.match).filter((x) => tab.value !== 'all' || !values.status || x.status === values.status), [base, tab, values.status])

  if (!rights.view) return <NoAccess what="WLA statements" />
  const open = list.find((x) => x.id === values.open)
  const reviewing = list.find((x) => x.id === reviewId)
  const filtered = Boolean(values.q || values.period || values.status || values.hc)
  const clearAll = () => {
    search.reset()
    update({ q: '', period: '', status: '', hc: '' })
  }
  const openIt = (id: string) => update({ open: id, page: page })
  const view = (x: WlaStatement) => {
    void logWlaAccessAsync(x.id, actorName(), 'View').catch(() => undefined)
    openIt(x.id)
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="WLA statements"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'WLA statements' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>{list.length} uploads</Badge>
            {WLA_STATUSES.map((st) => {
              const n = list.filter((x) => x.status === st).length
              if (!n || !['Pending Verification', 'Returned', 'Rejected'].includes(st)) return null
              return (
                <button key={st} type="button" title={`Show ${st.toLowerCase()} statements`} className="rounded-full hover:opacity-80" onClick={() => update({ tab: 'all', status: st })}>
                  <Badge tone={st === 'Pending Verification' ? 'warning' : tone(st)}>
                    {n} {st.toLowerCase()}
                  </Badge>
                </button>
              )
            })}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportWlaCsv(rows)}>
                Export CSV
              </Button>
            ) : null}
            {rights.verify || rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/wla-statement/upload')}>
                Upload on behalf of franchise
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-1 mb-2 shrink-0 truncate text-[12px] text-muted" title="Franchises upload the bank statement of their mapped WLA account; CRM / Finance verify it and accepted statements are stored in the WLA Statement Master.">
        Franchises upload the bank statement of their mapped WLA account; CRM / Finance verify it and accepted statements are stored in the WLA Statement Master.
      </p>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={tab.value} onChange={onSelect((v) => update({ tab: v === 'queue' ? '' : v, status: '' }))} aria-label="View">
            {TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label} ({list.filter(t.match).length})
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="Statement ID, franchise, ATM, account, file" aria-label="Search statements" />
          <Select value={values.period} onChange={onSelect((period) => update({ period }))} aria-label="Period">
            <option value="">All periods</option>
            {periods.map((p) => (
              <option key={p} value={p}>
                {periodLabel(p)}
              </option>
            ))}
          </Select>
          <Select value={values.hc} onChange={onSelect((hc) => update({ hc }))} aria-label="Hitachi Code" title="Hitachi Code">
            <option value="">All Codes (Hitachi Code)</option>
            {hitachiCodes.map((h) => (
              <option key={h}>{h}</option>
            ))}
          </Select>
          {tab.value === 'all' ? (
            <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Upload Status" title="Upload Status">
              <option value="">All statuses</option>
              {WLA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s} ({list.filter((x) => x.status === s).length})
                </option>
              ))}
            </Select>
          ) : null}
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
        {load.error && list.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0" action={<Button size="sm" variant="secondary" icon="refresh" onClick={() => void wlaLoader.reload()}>Retry</Button>}>
            Could not load WLA statements: {load.error}
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load WLA statements: ${load.error}`} onRetry={() => void wlaLoader.reload()} />
        ) : (
          <DataTable
            loading={load.loading && !list.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(x: WlaStatement) => x.id}
            onRowClick={(x: WlaStatement) => openIt(x.id)}
            minWidth={1700}
            empty={<EmptyState icon={filtered ? 'search' : 'fileText'} title={filtered ? 'No matching statements' : tab.value === 'queue' ? 'Nothing waiting for verification' : 'No statements'} description={filtered ? 'Try another search or period.' : 'Statements uploaded from the franchise app or on behalf of a franchise show up here.'} />}
            columns={[
              {
                key: 'id',
                header: 'ID / version',
                cell: (x: WlaStatement) => (
                  <span className="block whitespace-nowrap">
                    <span className="block font-medium text-brand-700">{x.id}</span>
                    <span className="block text-[11px] text-muted">v{x.version}{x.replaces ? ` · replaces ${x.replaces}` : ''}</span>
                  </span>
                ),
              },
              { key: 'hc', header: 'Hitachi Code', cell: (x: WlaStatement) => <span className="whitespace-nowrap">{x.hitachiCode || '—'}</span> },
              { key: 'fr', header: 'Franchise Name', cell: (x: WlaStatement) => <span className="block max-w-[12rem] truncate" title={x.franchiseName}>{x.franchiseName}</span> },
              { key: 'atm', header: 'ATM / site', cell: (x: WlaStatement) => <span className="block whitespace-nowrap"><span className="block">{x.atmId}</span><span className="block text-[11px] text-muted">{x.siteId}</span></span> },
              { key: 'acc', header: 'WLA account', cell: (x: WlaStatement) => <span className="block whitespace-nowrap"><span className="block">{x.wlaAccount}</span><span className="block text-[11px] text-muted">{x.bank}</span></span> },
              { key: 'period', header: 'Period', cell: (x: WlaStatement) => <span className="whitespace-nowrap">{periodLabel(x.period)}</span> },
              { key: 'cl', header: 'CL Date', cell: (x: WlaStatement) => <span className="whitespace-nowrap">{x.clDate ? day(x.clDate) : '—'}</span> },
              { key: 'file', header: 'File', cell: (x: WlaStatement) => <span className="block"><span className="block max-w-[11rem] truncate" title={x.file.name}>{x.file.name}</span><span className="block text-[11px] whitespace-nowrap text-muted">{fmtSize(x.file.size)}{x.passwordProtected ? ' · password' : ''}</span></span> },
              { key: 'up', header: 'Uploaded', cell: (x: WlaStatement) => <span className="block whitespace-nowrap"><span className="block">{when(x.uploadedAt)}</span><span className="block text-[11px] text-muted">{x.channel}</span></span> },
              { key: 'val', header: 'Validation', cell: (x: WlaStatement) => (x.checks.every((c) => c.ok) ? <Badge tone="success">All checks passed</Badge> : <Badge tone="danger">{x.checks.filter((c) => !c.ok).length} failed</Badge>) },
              { key: 'st', header: 'Upload Status', cell: (x: WlaStatement) => <WlaStatus status={x.status} /> },
              { key: 'rmk', header: 'Remark', cell: (x: WlaStatement) => <span className="block max-w-[12rem] truncate text-xs" title={x.remarks}>{x.remarks || '—'}</span> },
              { key: 'at', header: 'Action Taken', cell: (x: WlaStatement) => <span className={`whitespace-nowrap font-medium ${x.actionTaken === 'Verified' ? 'text-success-700' : x.actionTaken ? 'text-warning-700' : 'text-muted'}`}>{x.actionTaken || '—'}</span> },
              { key: 'ver', header: 'Verifier', cell: (x: WlaStatement) => <span className="text-[12px] whitespace-nowrap">{x.verifiedBy ? `${x.verifiedBy} · ${when(x.verifiedAt)}` : '—'}</span> },
              {
                key: 'act',
                header: '',
                cell: (x: WlaStatement) => (
                  <span className="flex justify-end gap-1 whitespace-nowrap">
                    {x.status === 'Pending Verification' && rights.verify ? (
                      <Button size="sm" disabled={x.uploadedBy === actorName()} title={x.uploadedBy === actorName() ? 'The uploader cannot verify their own statement' : undefined} onClick={() => setReviewId(x.id)}>
                        Review
                      </Button>
                    ) : null}
                    {x.status === 'Accepted' && rights.process ? (
                      <Button size="sm" disabled={x.uploadedBy === actorName() || x.verifiedBy === actorName()} onClick={() => setProcessId(x.id)}>
                        Process
                      </Button>
                    ) : null}
                    <Button size="sm" variant="secondary" icon="eye" onClick={() => view(x)}>
                      View
                    </Button>
                    {canWithdrawWla(x) ? (
                      <Button size="sm" variant="secondary" onClick={() => setWithdrawId(x.id)}>
                        Withdraw
                      </Button>
                    ) : null}
                    {(x.status === 'Withdrawn' || x.status === 'Returned') && !x.replacedBy && (rights.verify || rights.create) ? (
                      <Button size="sm" variant="secondary" icon="refresh" onClick={() => navigate(`/operations/wla-statement/upload?replace=${encodeURIComponent(x.id)}`)}>
                        Replace
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      <RolesModal open={roles} modules={['WLA Statement']} onClose={() => setRoles(false)} />
      {open ? (
        <StatementModal
          key={open.id}
          x={open}
          all={list}
          onClose={() => update({ open: '', page })}
          onReview={rights.verify && open.status === 'Pending Verification' ? () => (update({ open: '', page }), setReviewId(open.id)) : undefined}
          onWithdraw={canWithdrawWla(open) ? () => (update({ open: '', page }), setWithdrawId(open.id)) : undefined}
          onError={(m) => toast.error(m)}
        />
      ) : null}
      {reviewing ? <ReviewModal key={reviewing.id} x={reviewing} onClose={() => setReviewId(null)} /> : null}
      {processId ? <NoteModal key={`p-${processId}`} id={processId} kind="process" onClose={() => setProcessId(null)} /> : null}
      {withdrawId ? <NoteModal key={`w-${withdrawId}`} id={withdrawId} kind="withdraw" onClose={() => setWithdrawId(null)} /> : null}
    </div>
  )
}

function StatementModal({ x, all, onClose, onReview, onWithdraw, onError }: { x: WlaStatement; all: WlaStatement[]; onClose: () => void; onReview?: () => void; onWithdraw?: () => void; onError: (m: string) => void }) {
  const wf = useWorkflow()
  const chain = all.filter((y) => y.rootId === x.rootId).sort((a, b) => a.version - b.version)
  const task = x.taskId ? wf.tasks.find((t) => t.id === x.taskId) : undefined
  const views = x.access.filter((a) => a.action === 'View').length
  const downloads = x.access.filter((a) => a.action === 'Download').length
  return (
    <Modal
      open
      size="2xl"
      title={`${x.id} · ${periodLabel(x.period)}`}
      description={`${x.franchiseName} · ${x.atmId}`}
      onClose={onClose}
      footer={
        <>
          {onWithdraw ? <Button variant="secondary" onClick={onWithdraw}>Withdraw</Button> : null}
          {apiEnabled && x.fileId ? (
            <Button variant="secondary" icon="download" onClick={() => void logWlaAccessAsync(x.id, actorName(), 'Download').catch((e) => onError((e as Error).message))}>
              Download statement
            </Button>
          ) : null}
          {onReview ? <Button onClick={onReview}>Review statement</Button> : <Button variant="secondary" onClick={onClose}>Close</Button>}
        </>
      }
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Status', value: <WlaStatus status={x.status} /> },
              { label: 'WLA account', value: `${x.bank} · ${x.wlaAccount}` },
              { label: 'Period', value: `${x.periodFrom} → ${x.periodTo}` },
              { label: 'File', value: `${x.file.name} (${fmtSize(x.file.size)})` },
              { label: 'Uploaded by', value: `${x.uploadedBy} · ${when(x.uploadedAt)} · ${x.channel}` },
              { label: 'Verifier', value: x.verifiedBy ? `${x.verifiedBy} · ${when(x.verifiedAt)}` : '—' },
              { label: 'Processed', value: x.processedBy ? `${x.processedBy} · ${when(x.processedAt)}` : '—' },
              { label: 'Reason', value: x.reason ?? '—' },
              { label: 'Withdrawn', value: x.withdrawnAt ? `${x.withdrawnBy ?? ''} · ${when(x.withdrawnAt)} · ${x.withdrawReason ?? ''}` : '—' },
              { label: 'Remark', value: x.remarks ?? '—' },
              { label: 'Hitachi Code', value: x.hitachiCode ?? '—' },
              { label: 'CL Date', value: x.clDate ? day(x.clDate) : '—' },
              { label: 'Action Taken', value: x.actionTaken ?? '—' },
              { label: 'CRM task', value: task ? `${task.id} · ${task.status}` : x.taskId ?? '—' },
            ]}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader title="Upload validation" />
            <div className="p-4">
              <CheckList items={x.checks} />
            </div>
          </Card>
          <Card>
            <CardHeader title="CRM / Finance review" />
            <div className="p-4">
              {x.review ? (
                <CheckList items={(Object.keys(REVIEW_LABELS) as (keyof WlaReviewCheck)[]).map((k) => ({ key: k, label: REVIEW_LABELS[k], ok: !!x.review![k] }))} />
              ) : (
                <p className="text-[13px] text-muted">Not reviewed yet.</p>
              )}
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Replacement history" />
          <MiniTable
            heads={['Version', 'ID', 'File', 'Uploaded', 'Status', 'Reason / verifier']}
            rows={chain.map((y) => [`v${y.version}`, y.id, y.file.name, when(y.uploadedAt), <WlaStatus key="s" status={y.status} />, y.reason ?? (y.verifiedBy ? `by ${y.verifiedBy}` : '—')])}
            empty="No versions."
          />
        </Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader title="Activity" />
            <div className="p-4">
              <Timeline items={x.history.map((h) => ({ at: h.at, by: h.by, text: `${h.action}${h.remark ? ` · ${h.remark}` : ''}` }))} />
            </div>
          </Card>
          <Card>
            <CardHeader title="View / download log" description={`${views} views · ${downloads} downloads`} />
            <div className="p-4">
              <Timeline items={x.access.map((a) => ({ at: a.at, by: a.by, text: a.action }))} empty="No views or downloads yet." />
            </div>
          </Card>
        </div>
      </div>
    </Modal>
  )
}

/** Finance processing (statement is locked afterwards) or withdrawal by the uploader (before processing). */
function NoteModal({ id, kind, onClose }: { id: string; kind: 'process' | 'withdraw'; onClose: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const isProcess = kind === 'process'
  const go = async () => {
    setBusy(true)
    const e = isProcess ? await processWlaAsync(id, text) : await withdrawWlaAsync(id, text)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(isProcess ? `${id} processed and locked` : `${id} withdrawn. Upload a replacement when ready.`)
    onClose()
  }
  return (
    <Modal
      open
      title={`${isProcess ? 'Process' : 'Withdraw'} ${id}`}
      description={isProcess ? 'Finance processing. The statement is locked afterwards.' : 'Only the uploader can withdraw, and only before Finance processes the statement.'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant={isProcess ? 'primary' : 'danger'} loading={busy} onClick={() => void go()}>
            {isProcess ? 'Mark processed' : 'Withdraw statement'}
          </Button>
        </>
      }
    >
      <Field label={isProcess ? 'Processing note' : 'Reason for withdrawal'} required>
        <Textarea rows={3} value={text} onChange={onSelect(setText)} autoFocus />
      </Field>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}

function ReviewModal({ x, onClose }: { x: WlaStatement; onClose: () => void }) {
  const toast = useToast()
  const [check, setCheck] = useState<WlaReviewCheck>({ readable: false, accountVisible: false, periodVisible: false, chequeVisible: false, documentCorrect: false })
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const decide = async (d: 'Accepted' | 'Returned' | 'Rejected') => {
    setBusy(d)
    const e = await reviewWlaAsync(x.id, d, check, reason)
    setBusy(null)
    if (e) return setErr(e)
    toast.success(`${x.id} marked ${d}`)
    onClose()
  }
  const allOk = Object.values(check).every(Boolean)
  return (
    <Modal
      open
      size="lg"
      title={`Review ${x.id}`}
      description={`${x.franchiseName} · ${x.atmId} · ${periodLabel(x.period)} · ${x.bank} ${x.wlaAccount}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger" loading={busy === 'Rejected'} disabled={!!busy} onClick={() => void decide('Rejected')}>Reject</Button>
          <Button variant="secondary" loading={busy === 'Returned'} disabled={!!busy} onClick={() => void decide('Returned')}>Return</Button>
          <Button icon="check" loading={busy === 'Accepted'} disabled={!allOk || !!busy} onClick={() => void decide('Accepted')}>Accept</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg border border-dashed border-line bg-sunken p-4 text-center text-[13px] text-muted">
          Statement: <b className="text-ink">{x.file.name}</b>
          {x.passwordProtected ? <div className="mt-1 text-warning-700">Password-protected. The franchise shared the password at upload.</div> : null}
        </div>
        <div className="space-y-2">
          {(Object.keys(REVIEW_LABELS) as (keyof WlaReviewCheck)[]).map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="checkbox" checked={check[k]} onChange={(e) => setCheck((c) => ({ ...c, [k]: e.target.checked }))} className="h-4 w-4 accent-brand-600" />
              {REVIEW_LABELS[k]}
            </label>
          ))}
        </div>
        <p className="text-[12px] text-muted">Accept needs every check ticked.</p>
        <Field label="Reason / remark" hint="Required to return or reject">
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} />
        </Field>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}
