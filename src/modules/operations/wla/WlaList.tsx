// WLA statements (`/operations/wla-statements`, `/operations/wla-statements`): verification queue, WLA Statement
// Master and all uploads, with the same review / process / withdraw / replace rules, export and statement view as
// the current page. The open statement is kept in the URL (`?open=ID`).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { actorName, useWorkflow } from '@/data/workflow'
import {
  REVIEW_LABELS,
  WLA_STATUSES,
  canWithdrawWla,
  logWlaAccessAsync,
  periodLabel,
  processWlaAsync,
  reviewWlaAsync,
  useWlaStatements,
  wlaLoader,
  withdrawWlaAsync,
  type WlaReviewCheck,
  type WlaStatement,
} from '@/data/wlaStatements'
import { Timeline } from '@/ds/Timeline'
import { statusTone } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { MiniTable, NoAccess, contains, day, fmtSize, onSelect, useFranchiseContacts, when } from '../shared'
import { CheckList } from '../kit'
import { RolesModal, useEodRights } from '../eod/common'
import { WLA_TONE, WlaStatus, exportWlaTable, useWlaColumns } from './wlaTable'
import { useViewFile } from '../viewFile'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'

const FILTERS = ['tab', 'q', 'period', 'status', 'open', 'hc'] as const
const TABS = [
  { value: 'queue', label: 'Verification queue', match: (x: WlaStatement) => x.status === 'Pending Verification' },
  { value: 'master', label: 'WLA Statement Master', match: (x: WlaStatement) => x.status === 'Accepted' },
  { value: 'all', label: 'All uploads and history', match: () => true },
]
export { WlaStatus }

export default function WlaList() {
  const list = useWlaStatements()
  const load = wlaLoader.use()
  const rights = useEodRights('WLA Statement')
  const contacts = useFranchiseContacts()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [reviewId, setReviewId] = useState<string | null>(null)
  const [processId, setProcessId] = useState<string | null>(null)
  const [withdrawId, setWithdrawId] = useState<string | null>(null)
  const [roles, setRoles] = useState(false)
  // client 13.12.2026: one list like Sumit's WLA Statement page (no verification-queue / master view switch)
  const tab = TABS[2]
  const periods = useMemo(() => [...new Set(list.map((x) => x.period))].sort().reverse(), [list])
  const base = useMemo(
    () =>
      list.filter(
        (x) =>
          (!values.period || x.period === values.period) &&
          (!values.hc || x.hitachiCode === values.hc) &&
          contains(values.q, x.id, x.franchiseName, x.atmId, x.siteId, x.wlaAccount, x.file.name, x.hitachiCode),
      ),
    [list, values.period, values.hc, values.q],
  )
  const hitachiCodes = useMemo(() => [...new Set(list.map((x) => x.hitachiCode).filter((x): x is string => !!x))].sort(), [list])
  // the status filter exists on "All uploads" only, as in the current app
  const rows = useMemo(
    () => base.filter(tab.match).filter((x) => tab.value !== 'all' || !values.status || x.status === values.status),
    [base, tab, values.status],
  )
  // client 14.12.2026: S.N. | Month | ATM ID | Franchise Name & Location | Mobile Number | State | Statement | Action Taken | Remark;
  // the operations actions sit under Action Taken (the MIS & Reports copy of this table has none)
  // client 15.12.2026: Review / Process / Withdraw / Replace open from the ATM ID (statement popup), not as row buttons
  const columns = useWlaColumns({ rows, contacts, onAtm: (x) => update({ open: x.id, page }) })

  if (!rights.view) return <NoAccess what="WLA statements" />
  const open = list.find((x) => x.id === values.open)
  const reviewing = list.find((x) => x.id === reviewId)
  const filtered = Boolean(values.q || values.period || values.status || values.hc)
  const openIt = (id: string) => update({ open: id, page: page })

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info="Franchises upload the bank statement of their mapped WLA account; CRM / Finance verify it and accepted statements are stored in the WLA Statement Master."
        title="WLA statements"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'WLA statements' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {WLA_STATUSES.map((st) => {
              const n = list.filter((x) => x.status === st).length
              if (!n || !['Pending Verification', 'Returned', 'Rejected'].includes(st)) return null
              return (
                <button
                  key={st}
                  type="button"
                  title={`Show ${st.toLowerCase()} statements`}
                  className="rounded-full hover:opacity-80"
                  onClick={() => update({ tab: 'all', status: st })}
                >
                  <Badge tone={statusTone(st, WLA_TONE)}>
                    {n} {st.toLowerCase()}
                  </Badge>
                </button>
              )
            })}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void wlaLoader.reload()}>
              Refresh
            </Button>
            {rights.verify || rights.create ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/operations/wla-statements/upload')}>
                Upload on behalf of franchise
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['statement', 'statements']}
          view={
            <Select
              className="w-48! shrink-0"
              value={values.status}
              onChange={onSelect((status) => update({ status }))}
              aria-label="Upload Status"
              title="Upload Status"
            >
              <option value="">All statuses</option>
              {WLA_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s} ({list.filter((x) => x.status === s).length})
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search statement ID, franchise, ATM, account, file',
            label: 'Search statements',
          }}
        >
          <FiltersButton count={[values.period, values.hc].filter(Boolean).length} onReset={() => update({ period: '', hc: '' })}>
            <FilterField label="Period">
              <Select value={values.period} onChange={onSelect((period) => update({ period }))} aria-label="Period">
                <option value="">All periods</option>
                {periods.map((p) => (
                  <option key={p} value={p}>
                    {periodLabel(p)}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Hitachi Code">
              <Select value={values.hc} onChange={onSelect((hc) => update({ hc }))} aria-label="Hitachi Code" title="Hitachi Code">
                <option value="">All Codes (Hitachi Code)</option>
                {hitachiCodes.map((h) => (
                  <option key={h}>{h}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {rights.export ? (
            <Button
              className="shrink-0"
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!rows.length}
              onClick={() => exportWlaTable(rows, contacts)}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {load.error && list.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void wlaLoader.reload()}>
                Retry
              </Button>
            }
          >
            Could not load WLA statements: {load.error}
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load WLA statements: ${load.error}`} onRetry={() => void wlaLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !list.length}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(x: WlaStatement) => x.id}
            onRowClick={(x: WlaStatement) => openIt(x.id)}
            minWidth={1300}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'fileText'}
                title={filtered ? 'No matching statements' : tab.value === 'queue' ? 'Nothing waiting for verification' : 'No statements'}
                description={
                  filtered
                    ? 'Try another search or period.'
                    : 'Statements uploaded from the franchise app or on behalf of a franchise show up here.'
                }
              />
            }
            columns={columns}
          />
        )}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      <RolesModal open={roles} modules={['WLA Statement']} onClose={() => setRoles(false)} />
      {open ? (
        <StatementModal
          key={open.id}
          x={open}
          all={list}
          onClose={() => update({ open: '', page })}
          onReview={
            rights.verify && open.status === 'Pending Verification' ? () => (update({ open: '', page }), setReviewId(open.id)) : undefined
          }
          onWithdraw={canWithdrawWla(open) ? () => (update({ open: '', page }), setWithdrawId(open.id)) : undefined}
          onProcess={
            open.status === 'Accepted' && rights.process && open.uploadedBy !== actorName() && open.verifiedBy !== actorName()
              ? () => (update({ open: '', page }), setProcessId(open.id))
              : undefined
          }
          onReplace={
            (open.status === 'Withdrawn' || open.status === 'Returned') && !open.replacedBy && (rights.verify || rights.create)
              ? () => navigate(`/operations/wla-statements/upload?replace=${encodeURIComponent(open.id)}`)
              : undefined
          }
          onError={(m) => toast.error(m)}
        />
      ) : null}
      {reviewing ? <ReviewModal key={reviewing.id} x={reviewing} onClose={() => setReviewId(null)} /> : null}
      {processId ? <NoteModal key={`p-${processId}`} id={processId} kind="process" onClose={() => setProcessId(null)} /> : null}
      {withdrawId ? <NoteModal key={`w-${withdrawId}`} id={withdrawId} kind="withdraw" onClose={() => setWithdrawId(null)} /> : null}
    </div>
  )
}

function StatementModal({
  x,
  all,
  onClose,
  onReview,
  onWithdraw,
  onProcess,
  onReplace,
}: {
  x: WlaStatement
  all: WlaStatement[]
  onClose: () => void
  onReview?: () => void
  onWithdraw?: () => void
  onProcess?: () => void
  onReplace?: () => void
  onError: (m: string) => void
}) {
  const wf = useWorkflow()
  const viewFile = useViewFile()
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
          {onWithdraw ? (
            <Button icon="trash" variant="danger-outline" onClick={onWithdraw}>
              Withdraw
            </Button>
          ) : null}
          {onReplace ? (
            <Button variant="edit-outline" icon="refresh" onClick={onReplace}>
              Replace
            </Button>
          ) : null}
          {onProcess ? (
            <Button icon="check" variant="success-outline" onClick={onProcess}>
              Process
            </Button>
          ) : null}
          {/* client 14.12.2026: statements are view-only (no download) */}
          <Button
            variant="brand-outline"
            icon="eye"
            onClick={() => viewFile({ fileId: x.fileId, name: x.file.name }, () => logWlaAccessAsync(x.id, actorName(), 'View'))}
          >
            View statement
          </Button>
          {onReview ? (
            <Button icon="eye" onClick={onReview}>
              Review statement
            </Button>
          ) : (
            <Button icon="x" variant="secondary" onClick={onClose}>
              Close
            </Button>
          )}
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
              {
                label: 'Withdrawn',
                value: x.withdrawnAt ? `${x.withdrawnBy ?? ''} · ${when(x.withdrawnAt)} · ${x.withdrawReason ?? ''}` : '—',
              },
              { label: 'Remark', value: x.remarks ?? '—' },
              { label: 'Hitachi Code', value: x.hitachiCode ?? '—' },
              { label: 'CL Date', value: x.clDate ? day(x.clDate) : '—' },
              { label: 'Action Taken', value: x.actionTaken ?? '—' },
              { label: 'CRM task', value: task ? `${task.id} · ${task.status}` : (x.taskId ?? '—') },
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
                <CheckList
                  items={(Object.keys(REVIEW_LABELS) as (keyof WlaReviewCheck)[]).map((k) => ({
                    key: k,
                    label: REVIEW_LABELS[k],
                    ok: !!x.review![k],
                  }))}
                />
              ) : (
                <p className="text-body text-muted">Not reviewed yet.</p>
              )}
            </div>
          </Card>
        </div>
        <Card>
          <CardHeader title="Replacement history" />
          <MiniTable
            heads={['Version', 'ID', 'File', 'Uploaded', 'Status', 'Reason / verifier']}
            rows={chain.map((y) => [
              `v${y.version}`,
              y.id,
              y.file.name,
              when(y.uploadedAt),
              <WlaStatus key="s" status={y.status} />,
              y.reason ?? (y.verifiedBy ? `by ${y.verifiedBy}` : '—'),
            ])}
            empty="No versions."
          />
        </Card>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader title="Activity" />
            <div className="p-4">
              <Timeline
                oldestFirst
                items={x.history.map((h) => ({ at: h.at, by: h.by, text: `${h.action}${h.remark ? ` · ${h.remark}` : ''}` }))}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="View / download log" description={`${views} views · ${downloads} downloads`} />
            <div className="p-4">
              <Timeline
                oldestFirst
                items={x.access.map((a) => ({ at: a.at, by: a.by, text: a.action }))}
                empty="No views or downloads yet."
              />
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
  const isProcess = kind === 'process'
  return (
    <ReasonDialog
      title={`${isProcess ? 'Process' : 'Withdraw'} ${id}`}
      description={
        isProcess
          ? 'Finance processing. The statement is locked afterwards.'
          : 'Only the uploader can withdraw, and only before Finance processes the statement.'
      }
      confirmLabel={isProcess ? 'Mark processed' : 'Withdraw statement'}
      icon="check"
      tone={isProcess ? 'primary' : 'danger'}
      label={isProcess ? 'Processing note' : 'Reason for withdrawal'}
      closeOnSuccess
      onClose={onClose}
      onConfirm={async (text) => {
        const e = isProcess ? await processWlaAsync(id, text) : await withdrawWlaAsync(id, text)
        if (e) throw new Error(e)
        toast.success(isProcess ? `${id} processed and locked` : `${id} withdrawn. Upload a replacement when ready.`)
      }}
    />
  )
}

function ReviewModal({ x, onClose }: { x: WlaStatement; onClose: () => void }) {
  const toast = useToast()
  const [check, setCheck] = useState<WlaReviewCheck>({
    readable: false,
    accountVisible: false,
    periodVisible: false,
    chequeVisible: false,
    documentCorrect: false,
  })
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
          <Button icon="x" variant="danger-outline" loading={busy === 'Rejected'} disabled={!!busy} onClick={() => void decide('Rejected')}>
            Reject
          </Button>
          <Button
            icon="arrowLeft"
            variant="edit-outline"
            loading={busy === 'Returned'}
            disabled={!!busy}
            onClick={() => void decide('Returned')}
          >
            Return
          </Button>
          <Button icon="check" loading={busy === 'Accepted'} disabled={!allOk || !!busy} onClick={() => void decide('Accepted')}>
            Accept
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="rounded-lg border border-dashed border-line bg-sunken p-4 text-center text-body text-muted">
          Statement: <b className="text-ink">{x.file.name}</b>
          {x.passwordProtected ? (
            <div className="mt-1 text-warning-700">Password-protected. The franchise shared the password at upload.</div>
          ) : null}
        </div>
        <div className="space-y-2">
          {(Object.keys(REVIEW_LABELS) as (keyof WlaReviewCheck)[]).map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 text-body">
              <input
                type="checkbox"
                checked={check[k]}
                onChange={(e) => setCheck((c) => ({ ...c, [k]: e.target.checked }))}
                className="h-4 w-4 accent-brand-600"
              />
              {REVIEW_LABELS[k]}
            </label>
          ))}
        </div>
        <p className="text-label text-muted">Accept needs every check ticked.</p>
        <Field label="Reason / remark" hint="Required to return or reject">
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} />
        </Field>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}
