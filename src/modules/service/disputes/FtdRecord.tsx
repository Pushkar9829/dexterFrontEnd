// Failed-transaction dispute record (/operations/reconciliation/failed-txns/:id).
// Current app: pages/operations/recon2/FtdDetail.tsx. Same store, API helpers, maker-checker rules and stages.
import { isReportView } from '@/lib/reportView'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useAccess, ownEntryOk } from '@/lib/access'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'
import { useHierarchy, useWorkflow } from '@/data/workflow'
import {
  FTD_EDITABLE,
  FTD_OUTCOMES,
  FTD_STEPS,
  RESPONSE_FROM,
  addFtdFollowUp,
  addFtdResponseAsync,
  approveFtdAsync,
  closeFtdAsync,
  completeFtdFollowUp,
  ftdStep,
  isOwnFtd,
  processFtdAsync,
  refreshFtd,
  rejectFtdAsync,
  resolveFtdAsync,
  returnFtdAsync,
  sendFtdToBankAsync,
  submitFtdAsync,
  useFailedTxnDisputes,
  useFtdLoad,
  verifyFtdAsync,
  type FailedTxnDisputeRecord,
  type ResponseFrom,
} from '@/data/failedTxnDisputes'
import { canApprove, canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { sourceLabel, sourceRecordsFor } from '@/modules/operations/recon/atmDirectory'
import { uploadPicked } from '@/modules/operations/recon/util'
import { AuditPanel } from '@/modules/common/AuditPanel'
import { Timeline } from '@/ds/Timeline'
import { fmtDay } from '@/lib/format'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { MasterSelect } from '@/lib/MasterSelect'
import { FTD_BASE, SiteLink, SourceBox, fmtDt, ftdEmailStatus, must, rupees, useFreshRecord, useNow, useRep } from './shared'
import { Fact } from '@/ds/Facts'
import { Stepper } from '@/ds/Stepper'
import { SignedInAs } from '@/modules/common/SignedInAs'
import { FilePick, type PickedFile } from '@/modules/common/PickedFiles'
import { errMsg } from '@/lib/helpers'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>
type Res = { ok: boolean; error?: string; pending?: true }

const STATUS_TONE: Record<string, string> = { Verified: 'info' }

type Ask = {
  title: string
  label: string
  confirm: string
  tone: 'primary' | 'danger'
  run: (reason: string) => Promise<Res>
  done: string
}

export default function FtdRecord() {
  const { id = '' } = useParams()
  const rep = useRep()
  const list = useFailedTxnDisputes()
  const load = useFtdLoad()
  const fresh = useFreshRecord(id, refreshFtd)
  const r = list.find((x) => x.id === id)

  if (!fresh.done) return <Loading label={`Loading ${id}…`} />
  if (!r)
    return (
      <div>
        <PageHeader title={id} breadcrumbs={[{ label: 'Disputes', to: rep(FTD_BASE) }]} />
        <Card>
          {fresh.error || load.error ? (
            <ErrorState title={`Could not open ${id}`} message={fresh.error ?? load.error} onRetry={fresh.retry} />
          ) : (
            <EmptyState
              icon="search"
              title={`Dispute ${id} not found`}
              action={
                <LinkButton icon="arrowLeft" to={rep(FTD_BASE)} variant="secondary" size="sm">
                  Back to disputes
                </LinkButton>
              }
            />
          )}
        </Card>
      </div>
    )
  return <Record key={r.id} r={r} />
}

function Record({ r }: { r: FailedTxnDisputeRecord }) {
  const rep = useRep()
  const toast = useToast()
  const wf = useWorkflow()
  const h = useHierarchy()
  const u = useOpsUser()
  const now = useNow(60_000)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState<Ask | null>(null)
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  // pending multi-sign approval: hide the approve action for a user who already signed or may not sign the next step
  const signoff = useChainApproveState('ops.field-dispute.case', r.id, 'Approve', `${signKey}-${r.status}`)
  const [procNote, setProcNote] = useState('')
  const [respFrom, setRespFrom] = useState<ResponseFrom>('Bank')
  const [respText, setRespText] = useState('')
  const [respFile, setRespFile] = useState<PickedFile | null>(null)
  const [fuNote, setFuNote] = useState('')
  const [fuDue, setFuDue] = useState('')
  const [fuOwner, setFuOwner] = useState('Kiran Rao')
  const [outcome, setOutcome] = useState('')
  const [resNote, setResNote] = useState('')
  const sources = useMemo(() => sourceRecordsFor(r.fundingModel, r.atmId, r.txnDate), [r])

  const own = !ownEntryOk('ops.field-dispute.case') && isOwnFtd(r, u.name)
  const crm = canCrmAct(u)
  const admin = canApprove(u)
  // RBAC phase 6: chain-aware step buttons; the legacy argument is today's rule for that stage (unchanged)
  const FTD = 'ops.field-dispute.case'
  const stageRule = r.status === 'Processed' || r.status === 'Pending Approval' ? admin : crm
  const cVerify = canChain(FTD, 'Verify', crm)
  const cProcess = canChain(FTD, 'Process', crm)
  const cApprove = canChain(FTD, 'Approve', admin) && !signoff.hide
  const cReturn = canChain(FTD, ['Verify', 'Process', 'Approve'], stageRule)
  const cReject = canChain(FTD, ['Verify', 'Approve'], stageRule)
  const tasks = wf.tasks.filter((t) => t.refId === r.id)
  const emails = wf.emails.filter((m) => m.refId === r.id)
  const owners = h.employees.filter((e) => e.status === 'Active' && ['Operations', 'Administration'].includes(e.department))

  /** Runs a server / store action; success is shown only after it answered ok. */
  const run = async (fn: () => Res | Promise<Res>, msg: string, after?: () => void) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await fn()
      if (!res.ok && res.pending) {
        // 202: the approval is recorded, the next approver must sign — not a failure; re-read the record + sign-offs
        toast.info(res.error ?? 'Your approval is recorded')
        await refreshFtd(r.id).catch(() => undefined)
        setSignKey((k) => k + 1)
        return
      }
      if (!res.ok) return toast.error('Action failed', res.error)
      toast.success(msg)
      setSignKey((k) => k + 1)
      after?.()
    } catch (e) {
      toast.error('Action failed', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const sendResponse = async () => {
    const fileId = await uploadPicked(respFile, { entity: 'FailedTxnDispute', ref: r.id })
    return addFtdResponseAsync(r.id, respFrom, respText, respFile ? { name: respFile.name, fileId } : undefined)
  }
  const askReturn = (): Ask => ({
    title: `Return ${r.id} for correction`,
    label: 'Return reason',
    confirm: 'Return for correction',
    tone: 'danger',
    run: (x) => returnFtdAsync(r.id, x),
    done: 'Returned for correction',
  })
  const askReject = (): Ask => ({
    title: `Reject ${r.id}`,
    label: 'Rejection reason',
    confirm: 'Reject',
    tone: 'danger',
    run: (x) => rejectFtdAsync(r.id, x),
    done: 'Rejected',
  })
  const makerBlock = (text: string) => (
    <Alert tone="error" className="mb-2">
      {text}
    </Alert>
  )

  const actions = (() => {
    if (r.status === 'Draft' || r.status === 'Returned for Correction')
      return (
        <div className="space-y-2">
          {r.trail.returnReason && r.status === 'Returned for Correction' ? (
            <Alert tone="warning">
              Returned by {r.trail.returnedBy}: {r.trail.returnReason}
            </Alert>
          ) : null}
          <Button
            size="sm"
            icon="send"
            loading={busy}
            onClick={() => void run(() => submitFtdAsync(r.id), 'Submitted for CRM verification')}
          >
            Submit for CRM verification
          </Button>
        </div>
      )
    if (r.status === 'Pending Verification')
      return cVerify || cReturn || cReject ? (
        <div>
          {own ? makerBlock('Maker-checker: you raised / submitted this dispute. Another CRM executive must verify it.') : null}
          <div className="flex flex-wrap gap-2">
            {cVerify ? (
              <Button
                variant="success-outline"
                size="sm"
                icon="checkCircle"
                disabled={own}
                loading={busy}
                onClick={() =>
                  void run(
                    () => verifyFtdAsync(r.id),
                    apiEnabled ? 'Verified, sent to Operations for processing' : 'Verified, sent for Admin approval',
                  )
                }
              >
                {apiEnabled ? 'Verify, send for processing' : 'Verify and submit for approval'}
              </Button>
            ) : null}
            {cReturn ? (
              <Button icon="arrowLeft" size="sm" variant="edit-outline" disabled={own || busy} onClick={() => setAsk(askReturn())}>
                Return for correction
              </Button>
            ) : null}
            {apiEnabled && cReject ? (
              <Button size="sm" variant="danger-outline" icon="x" disabled={own || busy} onClick={() => setAsk(askReject())}>
                Reject
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Awaiting CRM Executive verification.</p>
      )
    if (r.status === 'Verified')
      return cProcess || cReturn || cReject ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Verified by {r.trail.verifiedBy}. Operations checks the source record
            {r.cashSource ? ` (${r.cashSource.kind} ${r.cashSource.refId})` : ' / EJ'} and processes the dispute.
          </p>
          <Field label="Processing note" required htmlFor="ftd-proc">
            <Input id="ftd-proc" value={procNote} onChange={(e: InputEv) => setProcNote(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {cProcess ? (
              <Button
                size="sm"
                icon="checkCircle"
                loading={busy}
                disabled={procNote.trim().length < 3}
                onClick={() =>
                  void run(
                    () => processFtdAsync(r.id, procNote),
                    'Processed, sent for Admin approval',
                    () => setProcNote(''),
                  )
                }
              >
                Mark processed
              </Button>
            ) : null}
            {cReturn ? (
              <Button icon="arrowLeft" size="sm" variant="edit-outline" disabled={busy} onClick={() => setAsk(askReturn())}>
                Return
              </Button>
            ) : null}
            {cReject ? (
              <Button icon="x" size="sm" variant="danger-outline" disabled={busy} onClick={() => setAsk(askReject())}>
                Reject
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Awaiting Operations processing.</p>
      )
    if (r.status === 'Processed')
      return cApprove || cReturn || cReject ? (
        <div className="space-y-2">
          {r.processed ? (
            <p className="text-xs text-muted">
              Processed by {r.processed.by}: {r.processed.note}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {cApprove ? (
              <Button
                variant="success-outline"
                size="sm"
                icon="check"
                loading={busy}
                onClick={() => void run(() => approveFtdAsync(r.id), 'Approved, record locked')}
              >
                Approve
              </Button>
            ) : null}
            {cReject ? (
              <Button icon="x" size="sm" variant="danger-outline" disabled={busy} onClick={() => setAsk(askReject())}>
                Reject
              </Button>
            ) : null}
            {cReturn ? (
              <Button icon="arrowLeft" size="sm" variant="edit-outline" disabled={busy} onClick={() => setAsk(askReturn())}>
                Return
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Awaiting Admin approval.</p>
      )
    if (apiEnabled && r.status === 'Approved')
      return crm ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">
            Approved by {r.trail.approvedBy}. Email the dispute to <b className="text-ink">{r.recipient.name || 'the bank'}</b>{' '}
            {r.recipient.email ? `<${r.recipient.email}>` : ''}.
          </p>
          <Button
            size="sm"
            icon="mail"
            loading={busy}
            disabled={!r.recipient.email}
            onClick={() => void run(() => sendFtdToBankAsync(r.id), `Sent to ${r.recipient.name}`)}
          >
            Send to bank
          </Button>
          {!r.recipient.email ? (
            <p className="text-label text-warning-700">No recipient email on the dispute. An Admin correction must add one.</p>
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-muted">Approved, awaiting dispatch to the bank.</p>
      )
    if (r.status === 'Pending Approval') {
      const blocked = own || (r.trail.verifiedBy === u.name && !ownEntryOk('ops.field-dispute.case'))
      return cApprove || cReturn || cReject ? (
        <div>
          {blocked ? makerBlock('Maker-checker: you raised or verified this dispute and cannot approve it.') : null}
          <div className="flex flex-wrap gap-2">
            {cApprove ? (
              <Button
                variant="success-outline"
                size="sm"
                icon="mail"
                disabled={blocked}
                loading={busy}
                onClick={() => void run(() => approveFtdAsync(r.id), `Approved, email sent to ${r.recipient.name}`)}
              >
                Approve and trigger email
              </Button>
            ) : null}
            {cReject ? (
              <Button icon="x" size="sm" variant="danger-outline" disabled={blocked || busy} onClick={() => setAsk(askReject())}>
                Reject
              </Button>
            ) : null}
            {cReturn ? (
              <Button icon="arrowLeft" size="sm" variant="edit-outline" disabled={blocked || busy} onClick={() => setAsk(askReturn())}>
                Return
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">Awaiting Admin approval.</p>
      )
    }
    if ((apiEnabled ? r.status === 'Sent to Bank' : r.status === 'In Progress' || r.status === 'Approved') && crm)
      return (
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-2 rounded-lg border border-line p-3">
            <p className="flex items-center gap-1.5 text-body font-semibold text-ink">Bank / recipient response</p>
            <Field label="From" htmlFor="ftd-resp-from">
              <MasterSelect
                id="ftd-resp-from"
                masterKey="ftdResponseFrom"
                value={respFrom}
                onChange={(v) => v && setRespFrom(v as ResponseFrom)}
                fallback={RESPONSE_FROM}
              />
            </Field>
            <Field label="Response" htmlFor="ftd-resp-text">
              <Textarea id="ftd-resp-text" rows={3} value={respText} onChange={(e: TextEv) => setRespText(e.target.value)} />
            </Field>
            <div className="flex items-center gap-2">
              <FilePick label={respFile ? 'Replace attachment' : 'Attach reply'} onPick={(f) => setRespFile(f[0])} />
              {respFile ? <span className="truncate text-caption text-muted">{respFile.name}</span> : null}
            </div>
            <Button
              icon="check"
              size="sm"
              loading={busy}
              onClick={() =>
                void run(sendResponse, 'Response recorded', () => {
                  setRespText('')
                  setRespFile(null)
                })
              }
            >
              Record response
            </Button>
          </div>
          {!apiEnabled ? (
            <div className="space-y-2 rounded-lg border border-line p-3">
              <p className="text-body font-semibold text-ink">Follow-up task</p>
              <Field label="Follow-up action" htmlFor="ftd-fu-note">
                <Input id="ftd-fu-note" value={fuNote} onChange={(e: InputEv) => setFuNote(e.target.value)} />
              </Field>
              <Field label="Due" htmlFor="ftd-fu-due">
                <Input id="ftd-fu-due" type="datetime-local" value={fuDue} onChange={(e: InputEv) => setFuDue(e.target.value)} />
              </Field>
              <Field label="Owner" htmlFor="ftd-fu-owner">
                <Select id="ftd-fu-owner" value={fuOwner} onChange={(e: SelectEv) => setFuOwner(e.target.value)}>
                  {[...new Set([fuOwner, ...owners.map((o) => o.name)])].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </Select>
              </Field>
              <Button
                icon="plus"
                size="sm"
                onClick={() =>
                  void run(
                    () => addFtdFollowUp(r.id, fuNote, fuDue, owners.find((o) => o.name === fuOwner)?.id ?? 'EMP-005', fuOwner),
                    'Follow-up task created',
                    () => {
                      setFuNote('')
                      setFuDue('')
                    },
                  )
                }
              >
                Create task
              </Button>
            </div>
          ) : null}
          <div className="space-y-2 rounded-lg border border-line p-3 md:col-span-2">
            <p className="text-body font-semibold text-ink">Resolution</p>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label="Outcome" htmlFor="ftd-outcome">
                <MasterSelect id="ftd-outcome" masterKey="ftdOutcomes" value={outcome} onChange={setOutcome} fallback={FTD_OUTCOMES} />
              </Field>
              <Field label="Note / reference" htmlFor="ftd-res-note">
                <Input id="ftd-res-note" value={resNote} onChange={(e: InputEv) => setResNote(e.target.value)} />
              </Field>
            </div>
            <Button
              size="sm"
              icon="checkCircle"
              loading={busy}
              onClick={() => void run(() => resolveFtdAsync(r.id, outcome, resNote), 'Dispute resolved')}
            >
              Mark resolved
            </Button>
          </div>
        </div>
      )
    if (r.status === 'Resolved' || r.status === 'Rejected')
      return (
        <div className="space-y-2">
          {r.resolution ? (
            <Alert tone="success">
              Resolution: <b>{r.resolution.outcome}</b> {r.resolution.note ? `— ${r.resolution.note}` : ''} · {r.resolution.by},{' '}
              {fmtDt(r.resolution.at)}
            </Alert>
          ) : null}
          {crm || admin ? (
            <Button icon="x" size="sm" loading={busy} onClick={() => void run(() => closeFtdAsync(r.id), 'Dispute closed')}>
              Close dispute
            </Button>
          ) : null}
        </div>
      )
    if (r.status === 'Closed') return <p className="text-xs text-success-700">Closed{r.resolution ? ` — ${r.resolution.outcome}` : ''}.</p>
    return <p className="text-xs text-muted">No action for your role at this stage.</p>
  })()

  return (
    <div data-crisp-page className={`mx-auto w-full max-w-[1280px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        title={r.id}
        breadcrumbs={[{ label: 'Disputes', to: rep(FTD_BASE) }]}
        meta={
          <>
            <Badge tone={r.fundingModel === 'Self Funding' ? 'violet' : 'indigo'}>{r.fundingModel}</Badge>
            <StatusBadge value={r.status} map={STATUS_TONE} />
          </>
        }
        actions={
          FTD_EDITABLE.includes(r.status) && (crm || own) ? (
            <LinkButton size="sm" variant="edit-outline" icon="edit" to={rep(`${FTD_BASE}/${encodeURIComponent(r.id)}/edit`)}>
              Edit
            </LinkButton>
          ) : null
        }
      />
      <p className="mb-2 text-body text-muted">
        {r.atmId} · {r.franchiseName} · {rupees(r.amount)} · raised via {r.raisedVia} by {r.raisedBy}
      </p>
      <SignedInAs hint="Maker ≠ verifier ≠ approver" />
      <Card className="mb-4">
        <Stepper steps={FTD_STEPS} current={ftdStep(r)} done={r.status === 'Closed'} />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="Next step" icon="listChecks" />
            <div className="p-4">{actions}</div>
          </Card>
          <ChainSignoffs chain={FTD} refId={r.id} data={signoff.signoffs} />

          <Card>
            <CardHeader title="Transaction and customer" icon="receipt" />
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
              <Fact label="ATM ID">
                <SiteLink atmId={r.atmId} siteId={r.siteId} />
              </Fact>
              <Fact label="Site ID">{r.siteId}</Fact>
              <Fact label="Machine">{r.machineType}</Fact>
              <Fact label="Txn type">{r.txnType}</Fact>
              <Fact label="Txn ID">{r.txnId}</Fact>
              <Fact label="UTR">{r.utr}</Fact>
              <Fact label="RRN">{r.rrn}</Fact>
              <Fact label="TXN Date & Time">
                {fmtDay(r.txnDate)} {r.txnTime}
              </Fact>
              <Fact label="Amount">{rupees(r.amount)}</Fact>
              <Fact label="Customer">
                {r.customerName}
                <div className="text-caption text-muted">{r.customerMobile}</div>
              </Fact>
              <Fact label="Bank / IFSC">
                {r.bankName}
                <div className="text-caption text-muted">{r.ifscCode}</div>
              </Fact>
              <Fact label="Account No">{r.accountNo}</Fact>
              <Fact label="Card Details">{r.cardDetails}</Fact>
              <Fact label="Branch">{r.branch}</Fact>
              <Fact label="TXN Slip">{r.txnSlipName}</Fact>
              <Fact label="Recipient (email)" className="sm:col-span-2">
                {r.recipient.name}
                <div className="text-caption text-muted">{r.recipient.email}</div>
              </Fact>
              <Fact label="Remarks" className="sm:col-span-2 lg:col-span-4">
                {r.remarks}
              </Fact>
            </div>
          </Card>

          <Card>
            <CardHeader title="Source records" description={`${r.fundingModel}: ${sourceLabel(r.fundingModel)}`} icon="database" />
            <div className="space-y-2 p-4">
              {apiEnabled ? (
                <SourceBox found={!!r.cashSource}>
                  {r.cashSource ? (
                    <>
                      <b>{r.cashSource.kind}</b> <span className="text-muted">· {r.cashSource.refId}</span>
                      <div className="text-ink-soft">
                        {r.cashSource.atmId} · {fmtDay(r.cashSource.date)} · {r.cashSource.status}
                      </div>
                    </>
                  ) : (
                    <>
                      No CBR / Cash Loading / EOD record found for {r.atmId} on {fmtDay(r.txnDate)}.
                    </>
                  )}
                </SourceBox>
              ) : (
                sources.map((s) => (
                  <SourceBox key={s.source} found={s.found}>
                    <b>{s.source}</b> <span className="text-muted">· {s.ref}</span>
                    <div className="text-ink-soft">{s.detail}</div>
                  </SourceBox>
                ))
              )}
            </div>
          </Card>

          {r.responses.length > 0 || r.followUps.length > 0 ? (
            <Card>
              <CardHeader title="Responses and follow-ups" icon="message" />
              <div className="space-y-2 p-4">
                {r.responses.map((x) => (
                  <div key={x.id} className="rounded-md border border-line px-3 py-2 text-xs">
                    <b>{x.from}</b> · {fmtDt(x.at)} · recorded by {x.by}
                    <div className="text-ink-soft">{x.text}</div>
                    {x.attachment ? <div className="text-caption text-muted">Attachment: {x.attachment}</div> : null}
                  </div>
                ))}
                {r.followUps.map((f) => {
                  const overdue = !f.done && new Date(f.dueAt).getTime() < now
                  return (
                    <div
                      key={f.id}
                      className={`flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-xs ${overdue ? 'border-danger-600/20 bg-danger-50' : 'border-line'}`}
                    >
                      <span className="font-semibold">{f.id}</span> {f.note}
                      <span className="text-muted">
                        → {f.owner} · due {fmtDt(f.dueAt)} {f.taskId ? `· ${f.taskId}` : ''}
                      </span>
                      <Badge tone={f.done ? 'success' : overdue ? 'danger' : 'warning'}>
                        {f.done ? 'Done' : overdue ? 'Overdue' : 'Open'}
                      </Badge>
                      {!f.done && crm ? (
                        <Button
                          icon="check"
                          size="sm"
                          variant="secondary"
                          className="ml-auto"
                          onClick={() => {
                            completeFtdFollowUp(r.id, f.id)
                            toast.success(`${f.id} marked done`)
                          }}
                        >
                          Mark done
                        </Button>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="History" icon="history" />
            <div className="p-4">
              <Timeline oldestFirst items={r.history} />
            </div>
          </Card>
          <Card>
            {/* client UAT 16.12.2026: Email Status */}
            <CardHeader
              title="Emails and tasks"
              icon="mail"
              action={<Badge tone={ftdEmailStatus(r).tone}>Email: {ftdEmailStatus(r).label}</Badge>}
            />
            <div className="space-y-2 p-4 text-xs">
              {(r.emailsSent ?? []).map((m, i) => (
                <div key={`${m.at}-${i}`} className="rounded-md bg-sunken px-2.5 py-1.5">
                  {m.subject}
                  <div className="text-caption text-muted">
                    → {m.to.join(', ')} · {fmtDt(m.at)} · {m.ok ? 'Sent' : 'Failed'}
                  </div>
                </div>
              ))}
              {emails.map((m) => (
                <div key={m.id} className="rounded-md bg-sunken px-2.5 py-1.5">
                  {m.subject}
                  <div className="text-caption text-muted">
                    {m.templateCode} v{m.templateVersion} → {m.to.join(', ') || '—'} · {m.status}
                  </div>
                </div>
              ))}
              {tasks.map((t) => (
                <div key={t.id} className="rounded-md border border-line px-2.5 py-1.5">
                  {t.title}
                  <div className="text-caption text-muted">
                    {t.id} · {t.assignedTo} · due {fmtDt(t.dueAt)} · <b>{t.status}</b>
                  </div>
                </div>
              ))}
              {!emails.length && !tasks.length && !(r.emailsSent ?? []).length ? (
                <p className="text-muted">
                  {apiEnabled ? (
                    <>
                      No emails sent for this dispute yet.
                      {isReportView() ? null : (
                        <>
                          {' '}
                          Workflow tasks are in{' '}
                          <Link className="text-brand-700 hover:underline" to={rep('/communication-hub/team-tasks')}>
                            Team tasks
                          </Link>
                          .
                        </>
                      )}
                    </>
                  ) : (
                    'No workflow emails / tasks logged in this browser yet.'
                  )}
                </p>
              ) : null}
            </div>
          </Card>
          <Card>
            <CardHeader title="Audit" icon="shield" />
            <div className="p-4">
              <AuditPanel trail={r.trail} />
            </div>
          </Card>
        </div>
      </div>

      <ReasonDialog
        open={!!ask}
        title={ask?.title ?? ''}
        label={ask?.label ?? 'Reason'}
        confirmLabel={ask?.confirm ?? 'Confirm'}
        tone={ask?.tone}
        onClose={() => setAsk(null)}
        onConfirm={async (reason) => {
          if (!ask) return
          await must(ask.run(reason))
          toast.success(ask.done)
          setSignKey((k) => k + 1)
        }}
        closeOnSuccess
      />
    </div>
  )
}
