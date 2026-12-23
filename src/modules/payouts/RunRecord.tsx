// /finance/payouts/monthly/:batchId: one payout run. Same rules and calls as the current batch screen:
// submit → approve / reject (maker-checker), hold / release hold, adjustment entries with a second-user decision,
// release to the bank, UTRs, failures and line holds (Release & UTR tab), approval trail, line and original-file downloads.
import { isReportView } from '@/lib/reportView'
import { useMemo, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { can, useRole } from '@/lib/rbac'
import { apiEnabled } from '@/lib/api'
import { useAccess, ownEntryOk } from '@/lib/access'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'
import { DEDUCTION_LABELS, ZERO_DED, toPaise, usePayout, type PayoutLine } from '@/data/payout'
import {
  PRE_APPROVAL,
  adjOf,
  approvalBlock,
  approvedLike,
  batchAdj,
  buildRecon,
  downloadOriginal,
  effNet,
  exportBatch,
  extStore,
  isOwnAdjustment,
  releaseOf,
  useExt,
  type Adjustment,
  type Mode,
} from './monthly/lib'
import { toast } from '@/lib/toast'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { Timeline } from '@/ds/Timeline'
import { Tabs } from '@/ds/kit'
import {
  AreaTabs,
  PayoutDataNotice,
  Status,
  dateOnly,
  dateTime,
  inr,
  monthName,
  useFirstLoad,
  type InputEvent,
  type SelectEvent,
} from './shared'
import { ReleaseCard } from './Release'
import { decideAdjustmentOn, requestAdjustment, runAction, type Outcome } from './actions'
import { currentUserName } from '@/lib/auth'
import { DED_KEYS } from '@/modules/payouts/overview/compute'

const TYPE_LABEL = {
  'File-Based Payout': 'File upload',
  'Manual Payout': 'Manual entry',
  'Auto Reconciliation': 'Auto reconciliation',
} as const
/** Processing mode of a run's type (the current batch screen's "← Monthly Payout" opens processing in it). */
const MODE_OF: Record<keyof typeof TYPE_LABEL, Mode> = {
  'File-Based Payout': 'file',
  'Manual Payout': 'manual',
  'Auto Reconciliation': 'auto',
}

type Dialog = null | 'approve' | 'reject' | 'hold' | 'adjust'

export default function RunRecord() {
  const { batchId = '' } = useParams()
  // Keyed on the run id: dialogs, reasons and line paging never carry over from the previous run.
  return <RunRecordView key={batchId} batchId={batchId} />
}

function RunRecordView({ batchId }: { batchId: string }) {
  useRole()
  const [params, setParams] = useSearchParams()
  const state = usePayout()
  const ext = useExt()
  const loading = useFirstLoad()
  const batch = state.batches.find((b) => b.id === batchId)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [reason, setReason] = useState('')
  const [adjLine, setAdjLine] = useState('')
  const [adjAmt, setAdjAmt] = useState('')
  const [adjKind, setAdjKind] = useState<Adjustment['kind']>('Adjustment')
  const [error, setError] = useState('')
  const [adjReject, setAdjReject] = useState<{ a: Adjustment; remark: string; error: string } | null>(null)
  const [adjBusy, setAdjBusy] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [linePage, setLinePage] = useState(1)
  const [lineLimit, setLineLimit] = useState(25)
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  // pending multi-sign approval: disable "Approve" for a user who already signed or may not sign the next step
  const signoff = useChainApproveState(
    'finance.payouts.batch',
    batch && PRE_APPROVAL.includes(batch.status) ? batch.id : null,
    'Approve',
    `${signKey}-${batch?.status}`,
  )
  const unresolved = useMemo(
    () => (batch && batch.type === 'Auto Reconciliation' ? buildRecon(state, ext, batch).filter((r) => r.critical).length : 0),
    [state, ext, batch],
  )

  if (!batch) {
    return (
      <div className="flex flex-col">
        <AreaTabs current="/finance/payouts/monthly" />
        <PayoutDataNotice />
        <PageHeader
          title={loading ? 'Loading payout run…' : 'Payout run not found'}
          breadcrumbs={[{ label: 'Payout runs', to: '/finance/payouts/monthly' }]}
        />
        {loading ? null : (
          <Card>
            <EmptyState
              icon="search"
              title={`No payout run ${batchId}`}
              description="It may have been removed, or the link is wrong."
              action={
                <LinkButton icon="list" to="/finance/payouts/monthly" variant="brand-outline" size="sm">
                  Back to payout runs
                </LinkButton>
              }
            />
          </Card>
        )}
      </div>
    )
  }

  const lines = state.lines.filter((l) => l.batchId === batch.id)
  const file = ext.files[batch.id]
  const meta = ext.meta[batch.id]
  const trail = ext.trail.filter((t) => t.batchId === batch.id)
  const adjs = ext.adjustments.filter((a) => a.batchId === batch.id)
  const pendingAdjs = adjs.filter((a) => a.status === 'Pending').length
  const adjTotal = batchAdj(batch.id, ext.adjustments)
  // RBAC phase 6: chain finance.payouts.batch — submit / approve & reject (legacy / shadow → today's rights, unchanged)
  const PB = 'finance.payouts.batch'
  const block = approvalBlock(batch, canChain(PB, 'Approve', can('Approve')), unresolved)
  const afterApproval = approvedLike(batch.status) || (batch.status === 'On Hold' && approvedLike(meta?.holdFrom ?? 'Draft'))
  const canDl = can('Download') || can('Export')
  const trailItems = [
    ...trail,
    ...(!trail.some((t) => t.action === 'Created' || t.action.startsWith('Draft') || t.action === 'Submitted for approval')
      ? [
          {
            id: 'created',
            batchId: batch.id,
            at: batch.createdAt,
            by: batch.maker,
            action: 'Created',
            note: undefined as string | undefined,
          },
        ]
      : []),
  ]
  const tabs = [
    { value: 'summary', label: 'Summary' },
    { value: 'lines', label: 'Lines', count: lines.length },
    { value: 'adjustments', label: 'Adjustments', count: pendingAdjs ? `${pendingAdjs} waiting` : adjs.length },
    ...(afterApproval ? [{ value: 'release', label: 'Release & UTR' }] : []),
    { value: 'trail', label: 'Approval trail', count: trailItems.length },
  ]
  // A link may ask for a tab this run does not have (e.g. ?tab=release before approval): fall back to the first tab.
  const asked = params.get('tab') || 'summary'
  const tab = tabs.some((t) => t.value === asked) ? asked : 'summary'
  const setTab = (next: string) =>
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (next === 'summary') q.delete('tab')
        else q.set('tab', next)
        return q
      },
      { replace: true },
    )
  const mode = MODE_OF[batch.type]
  const release = afterApproval
    ? lines.reduce(
        (m, l) => {
          const r = releaseOf(l, batch, ext)
          const amt = effNet(l, ext.adjustments)
          const add = (k: keyof typeof m) => ((m[k].n += 1), (m[k].amt += amt))
          if (r.pay === 'Released') add(r.utrStatus === 'Pending' ? 'utrPending' : 'paid')
          else if (r.pay === 'Failed') add('failed')
          else if (r.pay === 'On Hold') add('held')
          else add('ready')
          return m
        },
        { paid: { n: 0, amt: 0 }, utrPending: { n: 0, amt: 0 }, failed: { n: 0, amt: 0 }, held: { n: 0, amt: 0 }, ready: { n: 0, amt: 0 } },
      )
    : null

  const close = () => {
    setDialog(null)
    setReason('')
    setAdjAmt('')
    setAdjKind('Adjustment')
    setError('')
  }
  // The lines may have failed to load (the loader records the error and resolves): never export an empty file as a success.
  const downloadLines = () => {
    if (batch.records > 0 && !lines.length)
      return toast(`Could not download ${batch.name}: its lines did not load. Reload the page and try again.`, 'error')
    exportBatch(batch, extStore.get())
  }
  // Each action waits for the server: success is shown only when it accepted the action, its message otherwise.
  const run = async (name: string, fn: () => Promise<Outcome>, done: string, onFail?: (error: string) => void) => {
    if (busy) return false
    setBusy(name)
    const out = await fn()
    setBusy(null)
    setSignKey((k) => k + 1)
    if (!out.ok && out.pending) {
      // 202: the approval is recorded, the next approver must sign (runs already re-read) — not a failure
      toast(out.error, 'info')
      return true
    }
    if (out.ok) toast(done)
    else if (onFail) onFail(out.error)
    else toast(out.error, 'error')
    return out.ok
  }
  const submit = () => {
    if (!canChain(PB, 'Submit', () => can('Create') || can('Edit'))) return toast('Your role cannot submit payout runs.', 'error')
    if (!lines.length) return toast('No lines to submit yet.', 'error')
    void run('submit', () => runAction(batch, 'submit'), `${batch.name} submitted for approval`)
  }
  const approve = async () => {
    if (block) return toast(block, 'error')
    if (
      await run(
        'approve',
        () => runAction(batch, 'approve', undefined, { lines: lines.length, checker: currentUserName() }),
        `${batch.name} approved`,
      )
    )
      close()
  }
  const unhold = () => void run('unhold', () => runAction(batch, 'unhold'), 'Hold released')
  const confirmDialog = async () => {
    if (dialog === 'adjust') {
      const line = lines.find((l) => l.id === adjLine)
      if (!line) return setError('Choose the ATM line.')
      if (adjKind === 'Adjustment' && !adjAmt) return setError('Enter the corrected net amount.')
      if (reason.trim().length < 5) return setError('Give a reason of at least 5 characters.')
      const after = adjKind === 'Reversal' ? 0 : toPaise(adjAmt)
      if (after === effNet(line, ext.adjustments)) return setError('The amount is unchanged.')
      if (ext.adjustments.some((a) => a.lineId === line.id && a.status === 'Pending'))
        return setError('This line already has an adjustment waiting for approval.')
      const ok = await run(
        'dialog',
        () => requestAdjustment(batch, line, after, reason.trim(), adjKind),
        apiEnabled ? `${adjKind} requested for ${line.atmId}. Another checker must approve it.` : `${adjKind} recorded for ${line.atmId}`,
        setError,
      )
      if (ok) close()
    } else {
      if (reason.trim().length < 5) return setError('Give a reason of at least 5 characters.')
      const action = dialog === 'reject' ? 'reject' : 'hold'
      const ok = await run(
        'dialog',
        () => runAction(batch, action, reason.trim(), { checker: currentUserName() }),
        action === 'reject' ? `${batch.name} rejected` : `${batch.name} put on hold`,
        setError,
      )
      if (ok) close()
    }
  }
  const decide = async (a: Adjustment, decision: 'Approved' | 'Rejected', remark?: string) => {
    if (decision === 'Rejected' && !remark?.trim())
      return setAdjReject({ a, remark: remark ?? '', error: 'A remark is required to reject.' })
    setAdjBusy(true)
    const out = await decideAdjustmentOn(batch, a, decision, remark)
    setAdjBusy(false)
    if (out.ok) {
      setAdjReject(null)
      toast(`${a.kind} ${a.id} ${decision.toLowerCase()}`)
    } else if (decision === 'Rejected') setAdjReject({ a, remark: remark ?? '', error: out.error })
    else toast(out.error, 'error')
  }

  // MIS & Reports shows the run only: no button that changes it, no way into the processing screens (client 23.12.2026)
  const report = isReportView()
  const draftLike = batch.status === 'Draft' || batch.status === 'Uploaded' || batch.status === 'Validated'
  const preApproval = PRE_APPROVAL.includes(batch.status)
  const lineRows = lines.slice((linePage - 1) * lineLimit, linePage * lineLimit)

  return (
    <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/monthly" />
      <PayoutDataNotice />
      <PageHeader
        title={batch.name}
        breadcrumbs={[{ label: 'Payout runs', to: '/finance/payouts/monthly' }]}
        meta={
          <>
            <Status value={batch.status} />
            {/* current batch screen's "← Monthly Payout": processing in this run's own mode */}
            {report ? null : (
              <LinkButton
                to={`/finance/payouts/monthly?mode=${mode}`}
                variant="brand-outline"
                size="sm"
                icon="play"
                title={`Open ${TYPE_LABEL[batch.type].toLowerCase()} processing`}
              >
                Monthly payout
              </LinkButton>
            )}
          </>
        }
        actions={
          <>
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!canDl}
              title={canDl ? undefined : 'Your role cannot download'}
              onClick={downloadLines}
            >
              Download lines
            </Button>
            {file?.stored ? (
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() =>
                  downloadOriginal(batch.id) ? undefined : toast('The original file is not available in this browser.', 'error')
                }
              >
                Original file
              </Button>
            ) : null}
            {report ? null : (
              <>
                {batch.status !== 'Rejected' ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon="plus"
                    disabled={!can('Edit') || !lines.length}
                    onClick={() => (setAdjLine(lines[0]?.id ?? ''), setDialog('adjust'))}
                  >
                    Adjustment entry
                  </Button>
                ) : null}
                {batch.status === 'On Hold' ? (
                  <Button variant="secondary" size="sm" icon="play" disabled={!can('Approve')} loading={busy === 'unhold'} onClick={unhold}>
                    Release hold
                  </Button>
                ) : batch.status !== 'Completed' && batch.status !== 'Rejected' ? (
                  <Button variant="secondary" size="sm" icon="pause" disabled={!can('Edit')} onClick={() => setDialog('hold')}>
                    Hold
                  </Button>
                ) : null}
                {draftLike ? (
                  <Button size="sm" icon="send" loading={busy === 'submit'} onClick={submit}>
                    Submit for approval
                  </Button>
                ) : null}
                {preApproval ? (
                  <>
                    <Button
                      variant="danger-outline"
                      size="sm"
                      icon="x"
                      disabled={
                        !canChain(PB, 'Approve', () => can('Approve') || can('Reject')) ||
                        (batch.maker === currentUserName() && !ownEntryOk('finance.payouts.batch'))
                      }
                      onClick={() => setDialog('reject')}
                    >
                      Reject
                    </Button>
                    <Button
                      variant="success-outline"
                      size="sm"
                      icon="check"
                      disabled={!!(signoff.reason ?? block)}
                      title={signoff.reason ?? block ?? undefined}
                      onClick={() => setDialog('approve')}
                    >
                      Approve
                    </Button>
                  </>
                ) : null}
              </>
            )}
          </>
        }
      />

      {block && preApproval && !report ? (
        <Alert tone="warning" className="mb-3" title="Cannot approve yet">
          {block}
          {batch.type === 'Auto Reconciliation' && unresolved > 0 ? (
            <LinkButton icon="listChecks" to="/finance/payouts/monthly/new?mode=auto" variant="brand-outline" size="sm" className="mt-2">
              Resolve {unresolved} mismatch{unresolved === 1 ? '' : 'es'}
            </LinkButton>
          ) : null}
        </Alert>
      ) : null}
      {batch.remarks ? (
        <Alert tone="info" className="mb-3">
          Remarks: {batch.remarks}
        </Alert>
      ) : null}

      {preApproval ? <ChainSignoffs className="mb-3" chain={PB} refId={batch.id} data={signoff.signoffs} /> : null}
      <Tabs chips value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'summary' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Run and amounts" icon="wallet" />
            <DetailList
              items={[
                { label: 'Run type', value: TYPE_LABEL[batch.type] },
                { label: 'Payout month', value: `${monthName(batch.month)} · FY ${batch.fy}` },
                { label: 'Business vertical', value: batch.vertical },
                { label: 'Lines', value: batch.records.toLocaleString('en-IN') },
                { label: 'Gross payout', value: <span className="tabular-nums">{inr(batch.gross)}</span> },
                { label: 'GST', value: <span className="tabular-nums">{inr(batch.gst)}</span> },
                { label: 'TDS', value: <span className="tabular-nums">{inr(batch.tds)}</span> },
                { label: 'Net payout', value: <span className="tabular-nums">{inr(batch.net)}</span> },
                {
                  label: 'Adjustments',
                  value: <span className={adjTotal ? 'font-medium text-warning-700 tabular-nums' : 'tabular-nums'}>{inr(adjTotal)}</span>,
                },
                { label: 'Net after adjustments', value: <span className="font-semibold tabular-nums">{inr(batch.net + adjTotal)}</span> },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="People and payment" icon="users" />
            <DetailList
              items={[
                { label: 'Maker', value: `${batch.maker} · ${dateTime(batch.createdAt)}` },
                { label: 'Checker', value: batch.checker },
                { label: 'Payment date', value: dateOnly(batch.paymentDate) },
                { label: 'Payment mode', value: batch.paymentMode },
                { label: 'Bank account', value: batch.bankAccount },
                { label: 'Site category', value: meta?.siteCategory ?? 'All' },
                { label: 'Beneficiary', value: meta?.beneficiary ?? 'Franchisee' },
              ]}
            />
          </Card>
          {release ? (
            <Card className="lg:col-span-2">
              <CardHeader
                title="Release & UTR"
                icon="banknote"
                description={
                  batch.status === 'On Hold'
                    ? 'The run is on hold. Release the hold to continue payment.'
                    : 'Payment status of every line, net after approved adjustments.'
                }
                action={
                  <Button icon="eye" variant="brand-outline" size="sm" iconRight="arrowRight" onClick={() => setTab('release')}>
                    Open release & UTR
                  </Button>
                }
              />
              <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-5">
                {(
                  [
                    ['paid', 'Paid (UTR received)', 'success'],
                    ['utrPending', 'Released, UTR pending', 'warning'],
                    ['failed', 'Failed', 'danger'],
                    ['held', 'On hold', 'warning'],
                    ['ready', 'Ready to release', 'brand'],
                  ] as const
                ).map(([k, label, tone]) => (
                  <div key={k} className="rounded-md border border-line px-3 py-2">
                    <span className="flex items-center justify-between gap-2 text-xs text-muted">
                      {label}
                      <Badge tone={release[k].n ? tone : 'neutral'}>{release[k].n.toLocaleString('en-IN')}</Badge>
                    </span>
                    <span className="mt-1 block text-title font-semibold text-ink tabular-nums">{inr(release[k].amt)}</span>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
          {file ? (
            <Card className="lg:col-span-2">
              <CardHeader
                title="Source file"
                icon="file"
                action={
                  <Badge tone={file.status === 'Extracted' ? 'success' : file.status === 'Failed' ? 'danger' : 'warning'}>
                    {file.status}
                  </Badge>
                }
              />
              <DetailList
                items={[
                  { label: 'File name', value: file.name },
                  { label: 'File type', value: file.type },
                  { label: 'Size', value: `${file.sizeKb.toLocaleString('en-IN')} KB` },
                  { label: 'Source', value: file.kind },
                  { label: 'Uploaded', value: `${dateTime(file.uploadedAt)} · ${file.uploadedBy}` },
                  file.issues.length
                    ? {
                        label: 'Validation',
                        value: Object.entries(
                          file.issues.reduce<Record<string, number>>((m, i) => ({ ...m, [i.kind]: (m[i.kind] ?? 0) + 1 }), {}),
                        )
                          .map(([k, n]) => `${k}: ${n}`)
                          .join(' · '),
                      }
                    : null,
                  file.note ? { label: 'Note', value: file.note } : null,
                ]}
              />
            </Card>
          ) : null}
        </div>
      ) : null}

      {tab === 'lines' ? (
        <Card className="flex h-[65vh] min-h-80 flex-col overflow-hidden">
          <CardHeader
            title="Payout lines"
            description="All amounts in ₹. Approved lines are never edited; corrections are adjustment entries."
            tone="neutral"
          />
          <DataTable
            numberFrom={(linePage - 1) * lineLimit}
            rows={lineRows}
            rowKey={(l: PayoutLine) => l.id}
            minWidth={2900}
            empty={
              <EmptyState
                icon="list"
                title="No lines"
                description={
                  file?.status === 'Processing' ? 'Waiting for the server to read the PDF.' : 'This run has no payout lines yet.'
                }
              />
            }
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                align: 'right',
                cell: (l: PayoutLine) => (
                  <span className="tabular-nums text-muted">{(linePage - 1) * lineLimit + lineRows.indexOf(l) + 1}</span>
                ),
              },
              {
                key: 'atm',
                header: 'ATM ID',
                cell: (l: PayoutLine) => (
                  <span className="flex flex-wrap items-center gap-1 whitespace-nowrap">
                    <span className="font-medium text-ink">{l.atmId}</span>
                    {(ext.lineMeta[l.id]?.flags ?? []).map((f) => (
                      <Badge key={f} tone="danger">
                        {f}
                      </Badge>
                    ))}
                  </span>
                ),
              },
              { key: 'site', header: 'Site ID', cell: (l: PayoutLine) => l.siteId },
              { key: 'model', header: 'Model', cell: (l: PayoutLine) => <span className="whitespace-nowrap">{l.model}</span> },
              { key: 'fr', header: 'Franchisee', cell: (l: PayoutLine) => <span className="whitespace-nowrap">{l.frName}</span> },
              { key: 'mf', header: 'MF', cell: (l: PayoutLine) => <span className="whitespace-nowrap">{l.mfName}</span> },
              { key: 'smf', header: 'Super MF', cell: (l: PayoutLine) => <span className="whitespace-nowrap">{l.smfName}</span> },
              { key: 'plan', header: 'Plan', cell: (l: PayoutLine) => l.planCode ?? '—' },
              { key: 'cash', header: 'Cash', align: 'right', cell: (l: PayoutLine) => <span className="tabular-nums">{l.txn.cash}</span> },
              {
                key: 'nc',
                header: 'Non cash',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{l.txn.nonCash}</span>,
              },
              {
                key: 'pc',
                header: 'Post cash',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{l.txn.postCash}</span>,
              },
              {
                key: 'pnc',
                header: 'Post non cash',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{l.txn.postNonCash}</span>,
              },
              {
                key: 'dep',
                header: 'Deposit',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{l.txn.deposit}</span>,
              },
              {
                key: 'mfr',
                header: 'MF revenue',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{inr(l.mfRevenue)}</span>,
              },
              {
                key: 'gross',
                header: 'Gross revenue',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{inr(l.gross)}</span>,
              },
              ...DED_KEYS.map((k) => ({
                key: k,
                header: DEDUCTION_LABELS[k],
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{inr({ ...ZERO_DED, ...l.ded }[k])}</span>,
              })),
              {
                key: 'nf',
                header: 'Net franchisee',
                align: 'right',
                cell: (l: PayoutLine) => {
                  const d = { ...ZERO_DED, ...l.ded }
                  return (
                    <span className="tabular-nums">
                      {inr(l.gross - d.fixedFee - d.iciciSr - d.ntPenalty - d.alf - d.recovery + d.negativeFixedFee + d.waiver)}
                    </span>
                  )
                },
              },
              {
                key: 'wt',
                header: 'Payout before TDS',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{inr(l.withoutTds)}</span>,
              },
              { key: 'tp', header: 'TDS/GST %', align: 'right', cell: (l: PayoutLine) => `${l.taxPct}%` },
              {
                key: 'ta',
                header: 'TDS/GST amount',
                align: 'right',
                cell: (l: PayoutLine) => <span className="tabular-nums">{inr(l.taxAmt)}</span>,
              },
              {
                key: 'net',
                header: 'Net payout',
                align: 'right',
                cell: (l: PayoutLine) => <span className="font-medium tabular-nums">{inr(l.net)}</span>,
              },
              {
                key: 'adj',
                header: 'Adjustment',
                align: 'right',
                cell: (l: PayoutLine) => {
                  const a = adjOf(l.id, ext.adjustments)
                  return <span className={a ? 'text-warning-700 tabular-nums' : 'tabular-nums'}>{inr(a)}</span>
                },
              },
              {
                key: 'na',
                header: 'Net after adjustment',
                align: 'right',
                cell: (l: PayoutLine) => <span className="font-semibold tabular-nums">{inr(l.net + adjOf(l.id, ext.adjustments))}</span>,
              },
              { key: 'pan', header: 'PAN', cell: (l: PayoutLine) => <span className="font-mono text-caption">{l.pan || '—'}</span> },
              {
                key: 'utr',
                header: 'UTR',
                cell: (l: PayoutLine) => <span className="font-mono text-caption">{ext.release[l.id]?.utr ?? l.utr ?? '—'}</span>,
              },
              {
                key: 'ovr',
                header: 'Override',
                cell: (l: PayoutLine) => (l.overriddenBy ? <Badge tone="warning">{l.overriddenBy}</Badge> : '—'),
              },
            ]}
          />
          {lines.length > 0 ? (
            <Pagination
              page={linePage}
              limit={lineLimit}
              total={lines.length}
              onPage={setLinePage}
              onLimit={(n: number) => (setLineLimit(n), setLinePage(1))}
            />
          ) : null}
        </Card>
      ) : null}

      {tab === 'adjustments' ? (
        <Card className="flex max-h-[70vh] flex-col overflow-hidden">
          <CardHeader
            title="Adjustment entries"
            tone="neutral"
            description={
              apiEnabled
                ? 'Pending entries count only after a different checker approves them. Lines with a pending entry are not released.'
                : 'Corrections never overwrite the run.'
            }
          />
          <DataTable
            rows={adjs}
            rowKey={(a: Adjustment) => a.id}
            minWidth={1100}
            empty={
              <EmptyState
                icon="edit"
                title="No adjustment entries"
                description="Use “Adjustment entry” to correct or reverse a line without changing the approved run."
              />
            }
            columns={[
              {
                key: 'at',
                header: 'Date',
                cell: (a: Adjustment) => <span className="whitespace-nowrap text-muted">{dateTime(a.at)}</span>,
              },
              { key: 'atm', header: 'ATM ID', cell: (a: Adjustment) => <span className="font-medium">{a.atmId}</span> },
              {
                key: 'kind',
                header: 'Type',
                cell: (a: Adjustment) => <Badge tone={a.kind === 'Reversal' ? 'danger' : 'warning'}>{a.kind}</Badge>,
              },
              {
                key: 'b',
                header: 'Before',
                align: 'right',
                cell: (a: Adjustment) => <span className="tabular-nums">{inr(a.before)}</span>,
              },
              { key: 'af', header: 'After', align: 'right', cell: (a: Adjustment) => <span className="tabular-nums">{inr(a.after)}</span> },
              {
                key: 'd',
                header: 'Change',
                align: 'right',
                cell: (a: Adjustment) => (
                  <span className={a.delta < 0 ? 'font-medium text-danger-700 tabular-nums' : 'font-medium text-success-700 tabular-nums'}>
                    {inr(a.delta)}
                  </span>
                ),
              },
              {
                key: 'r',
                header: 'Reason',
                cell: (a: Adjustment) => (
                  <span className="block max-w-72 truncate" title={a.reason}>
                    {a.reason}
                  </span>
                ),
              },
              { key: 'by', header: 'Requested by', cell: (a: Adjustment) => a.by },
              {
                key: 's',
                header: 'Status',
                // entries made before maker-checker carry no status: they were applied directly (current app: "Applied")
                cell: (a: Adjustment) =>
                  a.status ? (
                    <Status value={a.status} />
                  ) : (
                    <Badge tone="success" dot>
                      Applied
                    </Badge>
                  ),
              },
              {
                key: 'dec',
                header: 'Decision',
                cell: (a: Adjustment) =>
                  a.status === 'Pending' ? (
                    isOwnAdjustment(a) ? (
                      <span className="text-xs text-muted">Your request. Another checker decides.</span>
                    ) : canChain('finance.payouts.adjustment', 'Approve', () => can('Approve')) ? (
                      <span className="flex gap-1.5">
                        <Button
                          size="sm"
                          variant="success-outline"
                          icon="check"
                          disabled={adjBusy}
                          onClick={() => void decide(a, 'Approved')}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger-outline"
                          icon="x"
                          disabled={adjBusy}
                          onClick={() => setAdjReject({ a, remark: '', error: '' })}
                        >
                          Reject
                        </Button>
                      </span>
                    ) : (
                      <span className="text-xs text-muted">Waiting for a checker</span>
                    )
                  ) : a.decidedBy ? (
                    <span className="text-xs">
                      {a.decidedBy}
                      {a.decidedAt ? ` · ${dateTime(a.decidedAt)}` : ''}
                      {a.remark ? ` · ${a.remark}` : ''}
                    </span>
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
        </Card>
      ) : null}

      {tab === 'release' && afterApproval ? <ReleaseCard batch={batch} /> : null}

      {tab === 'trail' ? (
        <Card>
          <CardHeader title="Approval trail" icon="history" />
          <Timeline
            className="px-4 py-3"
            items={[
              ...trailItems.map((t) => ({ at: t.at, by: t.by, text: t.action, detail: t.note })),
              ...(batch.checker && !trail.some((t) => t.action === 'Approved' || t.action === 'Rejected')
                ? [{ by: batch.checker, text: 'Checked' }]
                : []),
            ]}
          />
        </Card>
      ) : null}

      <ConfirmDialog
        open={dialog === 'approve'}
        tone="primary"
        title={`Approve ${batch.name}?`}
        description={`${lines.length.toLocaleString('en-IN')} lines, net ${inr(batch.net + adjTotal)}. After approval the run can be released to the bank; lines are never edited again.`}
        confirmLabel="Approve run"
        busy={busy === 'approve'}
        onConfirm={() => void approve()}
        onClose={close}
      />

      <Modal
        open={dialog === 'reject' || dialog === 'hold' || dialog === 'adjust'}
        onClose={close}
        title={dialog === 'reject' ? 'Reject payout run' : dialog === 'hold' ? 'Hold payout run' : 'Adjustment entry'}
        description={
          dialog === 'adjust' ? 'Records a traceable correction beside the line. The line itself stays as approved.' : batch.name
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={close}>
              Cancel
            </Button>
            <Button variant={dialog === 'adjust' ? 'primary' : 'danger'} loading={busy === 'dialog'} onClick={() => void confirmDialog()}>
              {dialog === 'reject' ? 'Reject run' : dialog === 'hold' ? 'Hold run' : 'Record entry'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {dialog === 'adjust' ? (
            <>
              <Field label="ATM line" required htmlFor="adj-line">
                <Select id="adj-line" value={adjLine} onChange={(e: SelectEvent) => (setAdjLine(e.target.value), setError(''))}>
                  {lines.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.atmId} · {l.frName} · net {inr(effNet(l, ext.adjustments))}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Entry type">
                <Tabs
                  chips
                  inline
                  value={adjKind}
                  onChange={(v: Adjustment['kind']) => (setAdjKind(v), setError(''))}
                  tabs={[
                    { value: 'Adjustment', label: 'Adjustment' },
                    { value: 'Reversal', label: 'Reversal' },
                  ]}
                />
              </Field>
              {adjKind === 'Adjustment' ? (
                <Field label="Corrected net payable (₹)" required htmlFor="adj-amt">
                  <Input
                    id="adj-amt"
                    inputMode="decimal"
                    value={adjAmt}
                    placeholder="0.00"
                    onChange={(e: InputEvent) => (setAdjAmt(e.target.value.replace(/[^\d.-]/g, '')), setError(''))}
                  />
                </Field>
              ) : (
                <p className="text-xs text-muted">A reversal brings the line’s payable to ₹0 through an offsetting entry.</p>
              )}
            </>
          ) : null}
          <Field label="Reason" required htmlFor="run-reason" error={error || undefined} hint="At least 5 characters.">
            <Textarea
              id="run-reason"
              value={reason}
              maxLength={250}
              rows={3}
              invalid={!!error}
              onChange={(e: InputEvent) => (setReason(e.target.value), setError(''))}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={!!adjReject}
        onClose={() => setAdjReject(null)}
        title={adjReject ? `Reject ${adjReject.a.kind.toLowerCase()} ${adjReject.a.id}` : ''}
        description={
          adjReject ? `${adjReject.a.atmId}: ${inr(adjReject.a.before)} → ${inr(adjReject.a.after)} · ${adjReject.a.reason}` : undefined
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setAdjReject(null)}>
              Cancel
            </Button>
            <Button
              icon="x"
              variant="danger"
              loading={adjBusy}
              onClick={() => adjReject && void decide(adjReject.a, 'Rejected', adjReject.remark)}
            >
              Reject entry
            </Button>
          </>
        }
      >
        {adjReject ? (
          <Field label="Remark" required htmlFor="adj-remark" error={adjReject.error || undefined}>
            <Textarea
              id="adj-remark"
              value={adjReject.remark}
              maxLength={300}
              rows={3}
              invalid={!!adjReject.error}
              onChange={(e: InputEvent) => setAdjReject({ ...adjReject, remark: e.target.value, error: '' })}
            />
          </Field>
        ) : null}
      </Modal>
    </div>
  )
}
