// Charge-back dispute record (/operations/reconciliation/charge-back/:id).
// Current app: pages/operations/recon2/CbDetail.tsx. Same store, API helpers, maker-checker rules and stages.
import { isReportView } from '@/lib/reportView'
import { useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useAccess, ownEntryOk } from '@/lib/access'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'
import { useSchedules, useWorkflow, type FundingModel } from '@/data/workflow'
import {
  CB_OUTCOMES,
  CB_WORKFLOW,
  EVIDENCE_KINDS,
  EXTRACT_FIELDS,
  REPORT_DECISIONS,
  TXN_CONFIRMATIONS,
  addCbFollowUpAsync,
  approveCbReportAsync,
  cbStage,
  cbStatus,
  cbStep,
  closeCbAsync,
  isCbOverdue,
  prepareCbReportAsync,
  refreshCb,
  rejectCbReviewAsync,
  reminderPlan,
  returnCbEvidenceAsync,
  saveCbCommunicationAsync,
  sendCbDisputeEmailAsync,
  submitCbEvidenceAsync,
  submitCbToBankAsync,
  useCbLoad,
  useChargebacks,
  verifyCbDataAsync,
  verifyCbEvidenceAsync,
  type CbCommunication,
  type CbEditable,
  type CbFieldKey,
  type ChargeBackDisputeRecord,
} from '@/data/chargeBackDisputes'
import { canApprove, canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { sourceLabel, sourceRecordsFor } from '@/modules/operations/recon/atmDirectory'
import { uploadPicked, useReminderProcessor } from '@/modules/operations/recon/util'
import { AuditPanel } from '@/modules/common/AuditPanel'
import { Timeline } from '@/ds/Timeline'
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
import {
  CB_BASE,
  CbCommsFields,
  CbEmailPreview,
  cbEmailMeta,
  Countdown,
  ReasonBox,
  SiteLink,
  SourceBox,
  fmtDt,
  must,
  rupees,
  useFreshRecord,
  useNow,
  useRep,
  type CbComms,
} from './shared'
import { fmtDay, fmtTime } from '@/lib/format'
import { Fact } from '@/ds/Facts'
import { Stepper } from '@/ds/Stepper'
import { Table } from '@/ds/Table'
import { SignedInAs } from '@/modules/common/SignedInAs'
import { FilePick, FileChip, type PickedFile } from '@/modules/common/PickedFiles'
import { errMsg } from '@/lib/helpers'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>
type Res = { ok: boolean; error?: string; pending?: true }

const FIELD_MAP: Partial<Record<CbFieldKey, keyof CbEditable>> = {
  atmId: 'atmId',
  rrn: 'rrn',
  amount: 'disputeAmount',
  txnDate: 'txnDate',
  reason: 'reason',
  cardNumber: 'cardNumber',
  caseRef: 'caseRef',
  txnTime: 'txnTime',
}
const editableOf = (r: ChargeBackDisputeRecord): CbEditable => ({
  atmId: r.atmId,
  rrn: r.rrn,
  txnAmount: r.txnAmount,
  disputeAmount: r.disputeAmount,
  txnDate: r.txnDate,
  txnTime: r.txnTime,
  reason: r.reason,
  cardNumber: r.cardNumber,
  caseRef: r.caseRef,
  txnType: r.txnType,
  fundingModel: r.fundingModel,
})

/** Fallback of the admin-editable 'cbBankStatuses' master (offline / mock mode). */
const CB_BANK_STATUSES = ['Under review', 'Clarification sought', 'Pre-arbitration', 'Decision received']

export default function CbRecord() {
  const { id = '' } = useParams()
  const rep = useRep()
  const list = useChargebacks()
  const load = useCbLoad()
  const fresh = useFreshRecord(id, refreshCb)
  useReminderProcessor()
  const r = list.find((x) => x.id === id)

  if (!fresh.done) return <Loading label={`Loading ${id}…`} />
  if (!r)
    return (
      <div>
        <PageHeader title={id} breadcrumbs={[{ label: 'Charge-backs', to: rep(CB_BASE) }]} />
        <Card>
          {fresh.error || load.error ? (
            <ErrorState title={`Could not open ${id}`} message={fresh.error ?? load.error} onRetry={fresh.retry} />
          ) : (
            <EmptyState
              icon="search"
              title={`Charge-back ${id} not found`}
              action={
                <LinkButton icon="arrowLeft" to={rep(CB_BASE)} variant="secondary" size="sm">
                  Back to charge-backs
                </LinkButton>
              }
            />
          )}
        </Card>
      </div>
    )
  return <Record key={r.id} r={r} />
}

function Record({ r }: { r: ChargeBackDisputeRecord }) {
  const rep = useRep()
  const toast = useToast()
  const schedules = useSchedules()
  const wf = useWorkflow()
  const u = useOpsUser()
  const now = useNow(1000)
  const [busy, setBusy] = useState(false)
  const [checkNote, setCheckNote] = useState('')
  const [returning, setReturning] = useState(false)
  const [sendBack, setSendBack] = useState(false)
  const [decision, setDecision] = useState('')
  const [summary, setSummary] = useState('')
  const [fuNote, setFuNote] = useState('')
  const [fuStatus, setFuStatus] = useState('Under review')
  const [outcome, setOutcome] = useState('')
  const [closeNote, setCloseNote] = useState('')
  const [recovery, setRecovery] = useState('')
  const [channel, setChannel] = useState('NPCI DMS portal')
  const [reference, setReference] = useState('')
  const [apprNote, setApprNote] = useState('')
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  // pending multi-sign approval: hide "Approve response" for a user who already signed or may not sign the next step
  const signoff = useChainApproveState(
    'ops.chargeback.case',
    apiEnabled && r.apiStatus === 'Pending Approval' ? r.id : null,
    'Approve',
    `${signKey}-${r.apiStatus}`,
  )
  const sources = useMemo(() => sourceRecordsFor(r.fundingModel, r.atmId, r.txnDate), [r])
  const planNow = Math.floor(now / 30_000) * 30_000 // re-plan every 30 s, not every tick
  const plan = useMemo(() => reminderPlan(r, schedules, planNow), [r, schedules, planNow])

  const crm = canCrmAct(u)
  const admin = canApprove(u)
  const stage = cbStage(r)
  const status = cbStatus(r, now)
  const overdue = isCbOverdue(r, now)
  const st = r.apiStatus
  // API mode: Finance reviews (decision + recovery) once evidence is verified or the chargeback escalated without a response
  // RBAC phase 6: chain ops.chargeback.case — financial review = Review, approve / send back = Approve (legacy → today's rule)
  const CB = 'ops.chargeback.case'
  const canReview = apiEnabled
    ? canChain(CB, 'Review', u.isFinance || admin) && (st === 'Evidence Verified' || st === 'Escalated') && !r.report
    : canChain(CB, 'Review', crm) && !!r.evidenceCheck && !r.closure
  const cbApprove = canChain(CB, 'Approve', admin)
  const against = r.fundingModel === 'Full Funding' ? 'CBR Master' : r.fundingModel === 'Self Funding' ? 'Cash Loading Master' : '—'
  const visiblePlan = plan.filter((p) => p.state !== 'Stopped')
  const emails = wf.emails.filter((m) => m.refId === r.id)
  const tasks = wf.tasks.filter((t) => t.refId === r.id)

  const run = async (fn: () => Res | Promise<Res>, msg: string, after?: () => void) => {
    if (busy) return
    setBusy(true)
    try {
      const res = await fn()
      if (!res.ok && res.pending) {
        // 202: the approval is recorded, the next approver must sign — not a failure; re-read the record + sign-offs
        toast.info(res.error ?? 'Your approval is recorded')
        await refreshCb(r.id).catch(() => undefined)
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

  return (
    <div data-crisp-page className={`mx-auto w-full max-w-[1320px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        title={r.id}
        breadcrumbs={[{ label: 'Charge-backs', to: rep(CB_BASE) }]}
        meta={
          <>
            <Badge tone={r.fundingModel === 'Self Funding' ? 'violet' : 'indigo'}>{r.fundingModel}</Badge>
            <Badge tone="info">{stage}</Badge>
            <StatusBadge value={status} map={{ Verified: 'info' }} />
            <Countdown dueAt={r.dueAt} now={now} stoppedAt={r.report?.submittedAt} />
          </>
        }
      />
      {overdue ? (
        <Alert tone="error" className="mb-2">
          The 24 h response window has passed and the response report is not submitted.
        </Alert>
      ) : null}
      <p className="mb-2 text-body text-muted">
        {r.source} case {r.caseRef || '—'} · ATM {r.atmId} · {r.franchiseName} · dispute {rupees(r.disputeAmount)} · received{' '}
        {fmtDt(r.receivedAt)}
      </p>
      <SignedInAs hint="Kiran Rao / Sunil Yadav = CRM Ops · Meera Iyer = Admin approver" />
      <Card className="mb-4">
        <Stepper steps={CB_WORKFLOW} current={cbStep(r)} done={!!r.closure} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="3 · CRM Operations verification" description="Email data vs AI extraction" icon="checkCircle" />
            <div className="p-4">
              <DataVerification
                key={`${r.id}-${r.trail.modifications.length}-${r.dataVerified?.at ?? ''}`}
                r={r}
                canEdit={
                  crm &&
                  !r.closure &&
                  !(
                    apiEnabled &&
                    ((r.dataVerified && r.evidence) ||
                      !['Awaiting Franchise Response', 'Escalated', 'Evidence Submitted'].includes(st ?? ''))
                  )
                }
              />
            </div>
          </Card>

          <Communication key={`${r.id}-${JSON.stringify(commsOf(r))}`} r={r} canEdit={crm && !r.closure} />

          <Card>
            <CardHeader title="4–5 · Franchise notification, response and evidence" icon="store" />
            <div className="p-4">
              <p className="mb-3 text-xs text-muted">
                Franchise notified {fmtDt(r.franchiseNotifiedAt)} (before CRM verification); responds from the mobile app (Chargeback
                screen).
              </p>
              {r.escalation ? (
                <Alert tone="error" className="mb-3">
                  Escalated (L{r.escalation.level}) {fmtDt(r.escalation.at)} — {r.escalation.note}
                </Alert>
              ) : null}
              {r.evidenceLate ? <p className="mb-2 text-label text-danger-700">Evidence was submitted after the 24 h window.</p> : null}
              {r.evidence ? (
                <div className="space-y-2">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Fact label="Transaction confirmation">{r.evidence.txnConfirmation}</Fact>
                    <Fact label="Submitted">
                      {r.evidence.submittedBy} · {fmtDt(r.evidence.submittedAt)}
                    </Fact>
                    <Fact label="Remarks">{r.evidence.remarks}</Fact>
                    <Fact label="EOD details" className="sm:col-span-3">
                      {r.evidence.eodDetails}
                    </Fact>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {r.evidence.files.map((f) => (
                      <FileChip key={`${f.kind}-${f.name}`} name={f.name} sub={f.kind} />
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  <Alert tone="warning">
                    Awaiting franchise response and evidence (transaction confirmation, EOD details, video, documents).
                  </Alert>
                  {crm && !r.closure && (!apiEnabled || st === 'Awaiting Franchise Response' || st === 'Escalated') ? (
                    <OnBehalfEvidence r={r} />
                  ) : null}
                </>
              )}
              {r.priorEvidence.length > 0 ? (
                <p className="mt-2 text-label text-muted">
                  {r.priorEvidence.length} earlier submission(s) returned: {r.priorEvidence.map((p) => p.returnedReason).join('; ')}
                </p>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="6 · CRM evidence verification" icon="search" />
            <div className="p-4">
              <p className="mb-3 text-label text-muted">
                {r.fundingModel}: verify only against <b className="text-ink">{sourceLabel(r.fundingModel)}</b>. CBR and Cash Loading
                records never mix.
              </p>
              <div className="mb-3 space-y-2">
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
                        No {against} record found for {r.atmId} on {fmtDay(r.txnDate)}.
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
              {r.evidenceCheck ? (
                <Alert tone={r.evidenceCheck.result === 'Matched' ? 'success' : 'error'}>
                  {r.evidenceCheck.result} against {r.evidenceCheck.against} ({r.evidenceCheck.refs.join(', ') || '—'}){' '}
                  {r.evidenceCheck.note ? `— ${r.evidenceCheck.note}` : ''} · {r.evidenceCheck.by}, {fmtDt(r.evidenceCheck.at)}
                </Alert>
              ) : crm && r.evidence && !r.closure && (!apiEnabled || st === 'Evidence Submitted') ? (
                <div className="space-y-2">
                  {!r.dataVerified ? <p className="text-xs text-warning-700">Verify the email / extracted data above first.</p> : null}
                  <Field label={`Verification note (vs ${against})`} htmlFor="cb-check-note">
                    <Input id="cb-check-note" value={checkNote} onChange={(e: InputEv) => setCheckNote(e.target.value)} />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="success-outline"
                      size="sm"
                      icon="checkCircle"
                      loading={busy}
                      disabled={!r.dataVerified}
                      onClick={() =>
                        void run(
                          () => verifyCbEvidenceAsync(r.id, 'Matched', checkNote),
                          'Evidence matched',
                          () => setCheckNote(''),
                        )
                      }
                    >
                      Matched
                    </Button>
                    <Button
                      icon="x"
                      size="sm"
                      variant="danger-outline"
                      disabled={busy || !r.dataVerified}
                      onClick={() =>
                        void run(
                          () => verifyCbEvidenceAsync(r.id, 'Mismatch', checkNote),
                          'Mismatch recorded',
                          () => setCheckNote(''),
                        )
                      }
                    >
                      Mismatch
                    </Button>
                    <Button size="sm" variant="edit-outline" icon="arrowLeft" disabled={busy} onClick={() => setReturning(true)}>
                      Return evidence to franchise
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  {r.evidence ? 'Awaiting CRM evidence verification.' : 'Evidence verification starts after the franchise submits.'}
                </p>
              )}
            </div>
          </Card>

          <Card className={overdue ? 'border-danger-600/40' : ''}>
            <CardHeader
              title={`7 · Response report to ${r.source} (24 h)`}
              icon="send"
              action={<Countdown dueAt={r.dueAt} now={now} stoppedAt={r.report?.submittedAt} />}
            />
            <div className="p-4">
              {r.report ? (
                <div className="space-y-2 text-xs">
                  <p className="text-body">
                    <b>{r.report.decision}</b> — {r.report.summary}
                  </p>
                  <p className="text-muted">
                    Prepared by {r.report.preparedBy} · {fmtDt(r.report.preparedAt)}
                    {r.recovery ? ` · recovery ${rupees(r.recovery)}` : ''}
                    {r.report.submittedAt ? ` · approved by ${r.report.approvedBy} and submitted ${fmtDt(r.report.submittedAt)}` : ''}
                    {r.submission ? ` via ${r.submission.channel} (${r.submission.reference})` : ''}
                  </p>
                  {apiEnabled && st === 'Pending Approval' ? <ChainSignoffs chain={CB} refId={r.id} data={signoff.signoffs} /> : null}
                  {apiEnabled && st === 'Pending Approval' ? (
                    cbApprove ? (
                      <div className="space-y-2">
                        {r.report.preparedBy === u.name && !ownEntryOk('ops.chargeback.case') ? (
                          <Alert tone="error">Maker-checker: you reviewed this chargeback.</Alert>
                        ) : null}
                        <Field label="Approval note (optional)" htmlFor="cb-appr-note">
                          <Input id="cb-appr-note" value={apprNote} onChange={(e: InputEv) => setApprNote(e.target.value)} />
                        </Field>
                        <div className="flex flex-wrap gap-2">
                          {signoff.hide ? null : (
                            <Button
                              variant="success-outline"
                              size="sm"
                              icon="checkCircle"
                              loading={busy}
                              onClick={() =>
                                void run(
                                  () => approveCbReportAsync(r.id, apprNote || undefined),
                                  'Response approved, record locked',
                                  () => setApprNote(''),
                                )
                              }
                            >
                              Approve response
                            </Button>
                          )}
                          <Button size="sm" variant="edit-outline" icon="arrowLeft" disabled={busy} onClick={() => setSendBack(true)}>
                            Send back to Finance
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-warning-700">Awaiting Admin approval.</p>
                    )
                  ) : null}
                  {apiEnabled && st === 'Approved' ? (
                    crm ? (
                      <div className="grid gap-2 sm:grid-cols-3">
                        <Field label="Channel" htmlFor="cb-channel">
                          <Input id="cb-channel" value={channel} onChange={(e: InputEv) => setChannel(e.target.value)} />
                        </Field>
                        <Field label="Submission reference" htmlFor="cb-ref">
                          <Input id="cb-ref" value={reference} onChange={(e: InputEv) => setReference(e.target.value)} />
                        </Field>
                        <div className="flex items-end">
                          <Button
                            size="sm"
                            icon="send"
                            loading={busy}
                            disabled={reference.trim().length < 2}
                            onClick={() =>
                              void run(
                                () => submitCbToBankAsync(r.id, channel, reference),
                                `Response submitted to ${r.source}`,
                                () => setReference(''),
                              )
                            }
                          >
                            Record submission
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="text-warning-700">Approved. CRM submits the response to {r.source}.</p>
                    )
                  ) : null}
                  {!apiEnabled && !r.report.submittedAt ? (
                    cbApprove ? (
                      <>
                        {r.report.preparedBy === u.name && !ownEntryOk('ops.chargeback.case') ? (
                          <Alert tone="error">Maker-checker: you prepared this report.</Alert>
                        ) : null}
                        <Button
                          variant="success-outline"
                          size="sm"
                          icon="send"
                          loading={busy}
                          disabled={r.report.preparedBy === u.name}
                          onClick={() => void run(() => approveCbReportAsync(r.id), `Report approved and submitted to ${r.source}`)}
                        >
                          Approve and submit to {r.source}
                        </Button>
                      </>
                    ) : (
                      <p className="text-warning-700">Awaiting Admin approval before submission.</p>
                    )
                  ) : null}
                </div>
              ) : canReview ? (
                <div className="grid gap-2 sm:grid-cols-2">
                  <Field label="Decision" htmlFor="cb-decision">
                    <Select id="cb-decision" value={decision} onChange={(e: SelectEv) => setDecision(e.target.value)}>
                      <option value="">Select</option>
                      {REPORT_DECISIONS.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </Select>
                  </Field>
                  {apiEnabled ? (
                    <Field label="Recovery from franchise (₹)" htmlFor="cb-recovery">
                      <Input
                        id="cb-recovery"
                        type="number"
                        min={0}
                        value={recovery}
                        onChange={(e: InputEv) => setRecovery(e.target.value)}
                      />
                    </Field>
                  ) : null}
                  <Field label="Report summary" htmlFor="cb-summary" className="sm:col-span-2">
                    <Textarea id="cb-summary" rows={3} value={summary} onChange={(e: TextEv) => setSummary(e.target.value)} />
                  </Field>
                  <div>
                    <Button
                      icon="check"
                      size="sm"
                      loading={busy}
                      onClick={() =>
                        void run(
                          () => prepareCbReportAsync(r.id, decision, summary, Number(recovery) || 0),
                          apiEnabled ? 'Financial review saved, sent for Admin approval' : 'Report prepared, sent for Admin approval',
                        )
                      }
                    >
                      {apiEnabled ? 'Save financial review' : 'Prepare report'}
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted">
                  {apiEnabled
                    ? 'Finance reviews the chargeback after CRM evidence verification (or after escalation without a response).'
                    : 'The report is prepared after evidence verification.'}
                </p>
              )}
            </div>
          </Card>

          {r.report?.submittedAt ? (
            <Card>
              <CardHeader title="8–9 · Follow-up, status and closure" icon="listChecks" />
              <div className="p-4">
                <div className="mb-3 space-y-1.5">
                  {r.followUps.map((f) => (
                    <div key={f.id} className="rounded-md border border-line px-3 py-1.5 text-xs">
                      <b>{f.bankStatus}</b> — {f.note}
                      <span className="text-muted">
                        {' '}
                        · {f.by}, {fmtDt(f.at)}
                      </span>
                    </div>
                  ))}
                </div>
                {r.closure ? (
                  <Alert tone="success">
                    Closed — <b>{r.closure.outcome}</b> {r.closure.note ? `(${r.closure.note})` : ''} · {r.closure.by},{' '}
                    {fmtDt(r.closure.at)}
                  </Alert>
                ) : crm || admin ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="space-y-2 rounded-lg border border-line p-3">
                      <Field label="Bank / NPCI status" htmlFor="cb-fu-status">
                        <MasterSelect
                          id="cb-fu-status"
                          masterKey="cbBankStatuses"
                          value={fuStatus}
                          onChange={setFuStatus}
                          fallback={CB_BANK_STATUSES}
                        />
                      </Field>
                      <Field label="Follow-up note" htmlFor="cb-fu-note">
                        <Input id="cb-fu-note" value={fuNote} onChange={(e: InputEv) => setFuNote(e.target.value)} />
                      </Field>
                      <Button
                        icon="plus"
                        size="sm"
                        loading={busy}
                        onClick={() =>
                          void run(
                            () => addCbFollowUpAsync(r.id, fuNote, fuStatus),
                            'Follow-up logged',
                            () => setFuNote(''),
                          )
                        }
                      >
                        Log follow-up
                      </Button>
                    </div>
                    <div className="space-y-2 rounded-lg border border-line p-3">
                      <Field label="Final outcome" htmlFor="cb-outcome">
                        <MasterSelect id="cb-outcome" masterKey="cbOutcomes" value={outcome} onChange={setOutcome} fallback={CB_OUTCOMES} />
                      </Field>
                      <Field label="Closure note" htmlFor="cb-close-note">
                        <Input id="cb-close-note" value={closeNote} onChange={(e: InputEv) => setCloseNote(e.target.value)} />
                      </Field>
                      <Button
                        icon="x"
                        size="sm"
                        loading={busy}
                        onClick={() => void run(() => closeCbAsync(r.id, outcome, closeNote), 'Dispute closed')}
                      >
                        Close dispute
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title={apiEnabled ? 'Reminders and escalation' : 'Reminder schedule'} icon="bell" />
            <div className="p-4">
              {apiEnabled ? (
                <p className="text-xs text-muted">
                  Server jobs send reminders and escalate the case (Critical task) when the franchise does not respond by {fmtDt(r.dueAt)}.
                  Backend status: <b className="text-ink">{st}</b>.
                </p>
              ) : (
                <>
                  <p className="mb-2 text-caption text-muted">
                    From Setup:{' '}
                    {schedules
                      .map((s) => `${s.label.split('–')[1]?.trim() ?? s.label} ${s.perDay}/day @ ${s.times.join(', ')}`)
                      .join(' · ')}
                  </p>
                  <div className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto">
                    {visiblePlan.map((p) => (
                      <div key={p.key} className="flex items-center gap-2 text-label">
                        <Badge tone={p.audience === 'Franchise' ? 'violet' : 'info'}>{p.audience}</Badge>
                        <span className="tabular-nums">{fmtDt(p.slot)}</span>
                        <span
                          className={`ml-auto font-semibold ${p.state === 'Sent' ? 'text-success-700' : p.state === 'Due' ? 'text-danger-700' : 'text-muted'}`}
                        >
                          {p.state === 'Sent' ? `Logged ${fmtTime(p.loggedAt)}` : p.state}
                        </span>
                      </div>
                    ))}
                    {!visiblePlan.length ? <p className="text-xs text-muted">No reminders pending — responses complete.</p> : null}
                  </div>
                  {plan.some((p) => p.state === 'Stopped') ? (
                    <p className="mt-2 text-caption text-muted">
                      {plan.filter((p) => p.state === 'Stopped').length} slot(s) skipped: action already completed.
                    </p>
                  ) : null}
                </>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="Site" icon="atm" />
            <div className="p-4 text-body">
              <SiteLink atmId={r.atmId} siteId={r.siteId} />
            </div>
          </Card>
          <Card>
            <CardHeader title="History" icon="history" />
            <div className="scrollbar-thin max-h-[420px] overflow-y-auto p-4">
              <Timeline oldestFirst items={r.history} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Emails and tasks" icon="mail" />
            <div className="space-y-2 p-4 text-xs">
              {emails.map((m) => (
                <div key={m.id} className="rounded-md bg-sunken px-2.5 py-1.5">
                  {m.subject}
                  <div className="text-caption text-muted">
                    {m.templateCode} → {m.to.join(', ') || '—'} · {m.status}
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
              {!emails.length && !tasks.length ? (
                <p className="text-muted">No workflow emails / tasks for this case in this browser yet.</p>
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
        open={returning}
        title="Return evidence to the franchise"
        label="Reason (what more is needed)"
        confirmLabel="Return evidence"
        tone="danger"
        onClose={() => setReturning(false)}
        onConfirm={async (reason) => {
          await must(returnCbEvidenceAsync(r.id, reason))
          toast.success('Returned to franchise')
        }}
        closeOnSuccess
      />
      <ReasonDialog
        open={sendBack}
        title="Send the review back to Finance"
        label="Send-back note"
        minLength={3}
        confirmLabel="Send back"
        onClose={() => setSendBack(false)}
        onConfirm={async (note) => {
          await must(rejectCbReviewAsync(r.id, note))
          toast.success('Review sent back to Finance')
          setSignKey((k) => k + 1)
        }}
        closeOnSuccess
      />
    </div>
  )
}

/** CRM checks the email / file data against the AI extraction; a change (or a repeat verify) needs a reason. */
function DataVerification({ r, canEdit }: { r: ChargeBackDisputeRecord; canEdit: boolean }) {
  const toast = useToast()
  const [d, setD] = useState<CbEditable>(() => editableOf(r))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const base = editableOf(r)
  const changed = (Object.keys(d) as (keyof CbEditable)[]).filter((k) => String(d[k]) !== String(base[k]))
  // API mode: verify-data may be repeated before the franchise evidence arrives — a reason is then mandatory
  const again = apiEnabled && !!r.dataVerified
  const save = async () => {
    setBusy(true)
    try {
      const res = await verifyCbDataAsync(r.id, Object.fromEntries(changed.map((k) => [k, d[k]])) as Partial<CbEditable>, reason)
      if (!res.ok) return toast.error('Could not save', res.error)
      toast.success(r.dataVerified ? 'Modification saved with reason' : 'Data verified by CRM')
      setReason('')
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  const cell = 'h-8 w-full rounded-md border px-2 text-xs disabled:bg-sunken'
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="min-w-0">
        <p className="mb-1.5 text-xs font-semibold text-ink">
          Email / file data ({r.intake.kind}
          {r.intake.fileName ? ` · ${r.intake.fileName}` : ''})
        </p>
        <pre className="scrollbar-thin max-h-72 overflow-auto rounded-md border border-line bg-sunken p-3 text-label whitespace-pre-wrap">
          {r.intake.raw || '—'}
        </pre>
      </div>
      <div className="min-w-0">
        <p className="mb-1.5 text-xs font-semibold text-ink">AI extracted vs verified value</p>
        <div className="overflow-x-auto">
          <Table dense>
            <thead>
              <tr>
                <th>Field</th>
                <th>AI extracted</th>
                <th>Verified value</th>
              </tr>
            </thead>
            <tbody>
              {EXTRACT_FIELDS.map((f) => {
                const key = FIELD_MAP[f.key]!
                const ai = r.extracted[f.key]
                const diff = key && String(d[key] ?? '') !== String(ai ?? '')
                return (
                  <tr key={f.key}>
                    <td className="whitespace-nowrap">
                      {f.label}
                      {f.required ? ' *' : ''}
                    </td>
                    <td>{ai ? <span className="text-success-700">{ai}</span> : <span className="text-danger-700">not found</span>}</td>
                    <td>
                      <input
                        aria-label={f.label}
                        disabled={!canEdit}
                        value={String(d[key] ?? '')}
                        onChange={(e) =>
                          setD((x) => ({
                            ...x,
                            [key]:
                              key === 'disputeAmount'
                                ? Number(e.target.value.replace(/[^\d.]/g, ''))
                                : key === 'atmId'
                                  ? e.target.value.toUpperCase()
                                  : e.target.value,
                          }))
                        }
                        className={`${cell} ${diff ? 'border-warning-600/50 bg-warning-50' : 'border-line'}`}
                      />
                    </td>
                  </tr>
                )
              })}
              <tr>
                <td>Txn amount</td>
                <td className="text-muted">—</td>
                <td>
                  <input
                    aria-label="Txn amount"
                    disabled={!canEdit}
                    value={String(d.txnAmount)}
                    onChange={(e) => setD((x) => ({ ...x, txnAmount: Number(e.target.value.replace(/[^\d.]/g, '')) }))}
                    className={`${cell} border-line`}
                  />
                </td>
              </tr>
              <tr>
                <td>Funding model</td>
                <td className="text-muted">from ATM master</td>
                <td>
                  <select
                    aria-label="Funding model"
                    disabled={!canEdit}
                    value={d.fundingModel}
                    onChange={(e) => setD((x) => ({ ...x, fundingModel: e.target.value as FundingModel }))}
                    className={`${cell} border-line`}
                  >
                    {['Full Funding', 'Self Funding', 'Business Model', 'CRA'].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </td>
              </tr>
            </tbody>
          </Table>
        </div>
        {canEdit ? (
          <div className="mt-3 space-y-2">
            {changed.length > 0 || again ? (
              <ReasonBox
                value={reason}
                onChange={setReason}
                placeholder={
                  changed.length
                    ? `Reason for changing ${changed.join(', ')} (mandatory)`
                    : 'Reason for verifying the data again (mandatory)'
                }
              />
            ) : null}
            <Button
              size="sm"
              icon="checkCircle"
              loading={busy}
              disabled={(changed.length > 0 || again) && reason.trim().length < 3}
              onClick={() => void save()}
            >
              {again
                ? changed.length
                  ? 'Modify and re-verify'
                  : 'Re-verify data'
                : r.dataVerified
                  ? 'Save modification'
                  : changed.length
                    ? 'Modify and verify'
                    : 'Verify data'}
            </Button>
          </div>
        ) : null}
        {r.dataVerified ? (
          <p className="mt-2 text-label text-success-700">
            Verified by {r.dataVerified.by} · {fmtDt(r.dataVerified.at)}
          </p>
        ) : null}
      </div>
    </div>
  )
}

/** CRM staff submit the franchise response on its behalf (POST /:id/evidence with a mandatory onBehalfReason). */
function OnBehalfEvidence({ r }: { r: ChargeBackDisputeRecord }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [txn, setTxn] = useState<string>(TXN_CONFIRMATIONS[0])
  const [eod, setEod] = useState('')
  const [remarks, setRemarks] = useState('')
  const [why, setWhy] = useState('')
  const [kind, setKind] = useState<string>(EVIDENCE_KINDS[0])
  const [files, setFiles] = useState<(PickedFile & { kind: string })[]>([])
  const [busy, setBusy] = useState(false)
  if (!open)
    return (
      <div className="mt-2">
        <Button icon="send" size="sm" variant="secondary" onClick={() => setOpen(true)}>
          Submit evidence on behalf of the franchise
        </Button>
      </div>
    )
  const submit = async () => {
    if (why.trim().length < 3) return toast.error('Give the reason for submitting on behalf of the franchise')
    if (eod.trim().length < 2) return toast.error('EOD details are required')
    if (!files.some((f) => f.kind === 'Transaction confirmation' || f.kind === 'EOD details'))
      return toast.error('Add at least the transaction confirmation or EOD proof')
    setBusy(true)
    try {
      const up = await Promise.all(
        files.map(async (f) => ({
          name: f.name,
          size: f.size,
          kind: f.kind,
          fileId: await uploadPicked(f, { purpose: 'chargeback-evidence', entity: 'ChargeBack', ref: r.id }),
        })),
      )
      const res = await submitCbEvidenceAsync(
        r.id,
        { txnConfirmation: txn, eodDetails: eod.trim(), remarks: remarks.trim(), files: up },
        r.franchiseName,
        { onBehalfReason: why.trim() },
      )
      if (!res.ok) return toast.error('Could not submit the evidence', res.error)
      toast.success('Evidence submitted on behalf of the franchise')
      setOpen(false)
    } catch (e) {
      toast.error('Upload failed', errMsg(e, 'Upload failed'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-3 space-y-2 rounded-md border border-line p-3">
      <p className="text-xs font-semibold text-ink">Evidence on behalf of {r.franchiseName}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label="Transaction confirmation" required htmlFor="cb-ob-txn">
          <MasterSelect
            id="cb-ob-txn"
            masterKey="cbTxnConfirmations"
            value={txn}
            onChange={(v) => v && setTxn(v)}
            fallback={TXN_CONFIRMATIONS}
          />
        </Field>
        <Field label="Remarks" htmlFor="cb-ob-remarks">
          <Input id="cb-ob-remarks" value={remarks} onChange={(e: InputEv) => setRemarks(e.target.value)} />
        </Field>
        <Field label="EOD details" required htmlFor="cb-ob-eod" className="sm:col-span-2">
          <Textarea id="cb-ob-eod" rows={2} value={eod} onChange={(e: TextEv) => setEod(e.target.value)} />
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Select className="w-52!" aria-label="Evidence kind" value={kind} onChange={(e: SelectEv) => setKind(e.target.value)}>
          {EVIDENCE_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </Select>
        <FilePick
          label="Add file"
          multiple
          accept="image/*,.pdf,.mp4,video/mp4"
          onPick={(fs) => setFiles((x) => [...x, ...fs.map((f) => ({ ...f, kind }))])}
        />
        {files.map((f, i) => (
          <FileChip key={`${f.name}-${i}`} name={f.name} sub={f.kind} onRemove={() => setFiles((x) => x.filter((_, j) => j !== i))} />
        ))}
      </div>
      <ReasonBox value={why} onChange={setWhy} placeholder="Why CRM submits on behalf of the franchise (mandatory)" />
      <div className="flex flex-wrap gap-2">
        <Button icon="send" size="sm" loading={busy} onClick={() => void submit()}>
          Submit evidence
        </Button>
        <Button size="sm" variant="danger-outline" icon="x" disabled={busy} onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

const commsOf = (r: ChargeBackDisputeRecord): CbComms => ({
  wlaoRemark: r.wlaoRemark ?? '',
  hitachiEmailDate: r.hitachiEmailDate ?? '',
  emailResponseDate: r.emailResponseDate ?? '',
  frRemark: r.frRemark ?? '',
})

/** v1 "Communication & Remarks" (WLAO Remark, Email Received Date, Email Response Date, FR Remark) and the system-generated dispute email. */
function Communication({ r, canEdit }: { r: ChargeBackDisputeRecord; canEdit: boolean }) {
  const toast = useToast()
  const [c, setC] = useState<CbComms>(() => commsOf(r))
  const [busy, setBusy] = useState(false)
  const [showEmail, setShowEmail] = useState(false)
  const [sending, setSending] = useState(false)
  const emailData = {
    ...c,
    fundingModel: r.fundingModel,
    atmId: r.atmId,
    cardNumber: r.cardNumber,
    rrn: r.rrn,
    txnDate: r.txnDate,
    txnTime: r.txnTime,
    txnAmount: r.txnAmount,
    disputeAmount: r.disputeAmount,
    natureOfIncident: r.natureOfIncident,
    errorDescription: r.reason,
  }
  const sendEmail = async () => {
    setSending(true)
    try {
      const res = await sendCbDisputeEmailAsync(r.id, cbEmailMeta(emailData))
      if (!res.ok) return toast.error('Could not send the email', res.error)
      toast.success(
        'Dispute email recorded as sent to Hitachi / WLAO Ops',
        'Saved on the dispute history. The server does not mail it out.',
      )
    } catch (e) {
      toast.error('Could not send the email', errMsg(e))
    } finally {
      setSending(false)
    }
  }
  const base = commsOf(r)
  const dirty = (Object.keys(c) as (keyof CbComms)[]).some((k) => c[k].trim() !== base[k])
  const save = async () => {
    setBusy(true)
    try {
      const res = await saveCbCommunicationAsync(
        r.id,
        Object.fromEntries((Object.keys(c) as (keyof CbComms)[]).map((k) => [k, c[k].trim()])) as CbCommunication,
      )
      if (!res.ok) return toast.error('Could not save', res.error)
      toast.success('Communication & remarks saved')
    } catch (e) {
      toast.error('Could not save', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader
        title="Communication & Remarks"
        icon="mail"
        action={
          isReportView() ? null : (
            <Button size="sm" variant="secondary" icon="mail" onClick={() => setShowEmail((v) => !v)} aria-expanded={showEmail}>
              {showEmail ? 'Hide email' : 'Apply / Send Email'}
            </Button>
          )
        }
      />
      <div className="space-y-3 p-4">
        <CbCommsFields value={c} onChange={setC} disabled={!canEdit} idPrefix="cb-comms" />
        {r.natureOfIncident || r.adjustedAmount !== undefined ? (
          <div className="grid gap-3 sm:grid-cols-4">
            {r.natureOfIncident ? <Fact label="Nature of Incident">{r.natureOfIncident}</Fact> : null}
            {r.adjustedAmount !== undefined ? <Fact label="Adjusted Amt (₹)">{rupees(r.adjustedAmount)}</Fact> : null}
          </div>
        ) : null}
        {canEdit ? (
          <div className="flex justify-end">
            <Button size="sm" variant="secondary" icon="checkCircle" loading={busy} disabled={!dirty} onClick={() => void save()}>
              Save remarks
            </Button>
          </div>
        ) : null}
        {showEmail ? (
          <div className="border-t border-line pt-3">
            <p className="mb-2 text-xs font-semibold text-ink">System-Generated Dispute Email</p>
            <CbEmailPreview d={emailData} />
            <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
              {r.disputeEmail ? (
                <span className="text-xs text-muted">
                  Last sent {new Date(r.disputeEmail.at).toLocaleString('en-IN')} by {r.disputeEmail.by}
                </span>
              ) : null}
              {canEdit ? (
                <Button size="sm" icon="mail" loading={sending} onClick={() => void sendEmail()}>
                  Send Email Now
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  )
}
