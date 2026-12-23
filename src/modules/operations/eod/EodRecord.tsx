// One EOD request: progress, request and counter slip, docket and OTC, vault openings, cash acknowledgement,
// corrections and timeline, with the same actions and rights as the current EOD record page.
import { isReportView } from '@/lib/reportView'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { actorName, useWorkflow } from '@/data/workflow'
import { useAccess, ownEntryOk } from '@/lib/access'
import {
  AUDIT_REASONS,
  EOD_CATEGORIES,
  EOD_CORRECTABLE_FIELDS,
  EOD_DATA_COLS,
  acknowledgeCashAsync,
  addEventAsync,
  approveEodAsync,
  completeness,
  correctEodAsync,
  eodLoader,
  emptyEvent,
  ledgerOf,
  rejectEodAsync,
  purposeOf,
  returnEodAsync,
  reviewExceptionAsync,
  useEod,
  validateEvent,
  verifyEodAsync,
  verifyEventAsync,
  type EodCorrectableKey,
  type EodRecord,
  type EventInput,
} from '@/data/eodStore'
import { apiEnabled } from '@/data/opsApi'
import { FLOW_STEPS, nextActionOf, stepOf } from './flow'
import { PickFile } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DetailList,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import { siteAccounts } from '@/modules/finance/lookup'
import { openFile } from '@/modules/finance/lib'
import { AckBlock, MiniTable, NoAccess, StatusPill, day, inr, onSelect, signedInr, when } from '../shared'
import { useEodRights } from './common'
import { Panel } from '@/ds/Panel'
import { Stepper } from '@/ds/Stepper'
import { MoneyInput } from '@/ds/RupeeInput'

type Dialog = null | 'verify' | 'return' | 'reject' | 'clear' | 'exReturn' | 'event' | 'cash' | 'approve' | 'correct'

export default function EodRecordPage() {
  const { id } = useParams()
  const { records } = useEod()
  const wf = useWorkflow()
  const toast = useToast()
  const navigate = useNavigate()
  const r = records.find((x) => x.id === id)
  const rights = useEodRights(r?.type === 'Cash Audit' ? 'Cash Audit EOD' : 'Routine EOD')
  const [dialog, setDialog] = useState<Dialog>(null)
  const { canChain } = useAccess()
  // RBAC phase 6: approval chain by the record's module (legacy / shadow → today's rights, unchanged)
  const chain = r?.type === 'Cash Audit' ? 'ops.cash-audit-eod.request' : 'ops.routine-eod.request'
  const load = eodLoader.use()
  const crumbs = [{ label: 'CRM EOD request', to: '/operations/crm-eod-request' }]

  if (!rights.view) return <NoAccess what="EOD" />
  if (!r && (load.loading || (apiEnabled && !load.loaded && !load.error))) return <Loading label="Loading the EOD request…" />
  if (!r)
    return (
      <>
        <PageHeader title={id ?? 'EOD'} breadcrumbs={crumbs} />
        <Card className="p-6">
          <EmptyState
            icon="search"
            title="EOD request not found"
            description={`There is no EOD request with ID “${id}”.`}
            action={
              <Button icon="arrowLeft" variant="secondary" size="sm" onClick={() => navigate('/operations/crm-eod-request')}>
                Back to CRM EOD request
              </Button>
            }
          />
        </Card>
      </>
    )

  const step = stepOf(r)
  const miss = completeness(r)
  const emails = wf.emails.filter((e) => e.refId === r.id)
  const tasks = wf.tasks.filter((t) => t.refId === r.id)
  const otcUrl = r.otcLinkToken ? `/operations/eod/otc/${r.otcLinkToken}` : ''
  const own = !ownEntryOk() && [r.trail.createdBy, r.trail.submittedBy].includes(actorName())
  const canEvent =
    (r.stage === 'OTC Generated' || (r.stage === 'Vault Opened' && r.type === 'Cash Audit')) && (rights.create || rights.edit)
  const docketMail = emails.find((e) => e.templateCode === 'EOD_DOCKET')

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title={r.id}
        breadcrumbs={crumbs}
        meta={
          <>
            <Badge tone={r.type === 'Routine' ? 'sky' : 'violet'}>{purposeOf(r)}</Badge>
            <StatusPill status={r.stage} />
            <Badge>{r.status}</Badge>
          </>
        }
        actions={
          <>
            {r.stage === 'Exception Review' && rights.verify ? (
              <>
                <Button variant="success-outline" size="sm" icon="check" onClick={() => setDialog('clear')}>
                  Clear exception
                </Button>
                <Button size="sm" variant="edit-outline" icon="arrowLeft" onClick={() => setDialog('exReturn')}>
                  Return to franchise
                </Button>
              </>
            ) : null}
            {r.stage === 'Pending Verification' && canChain(chain, 'Verify', rights.verify) ? (
              <Button variant="success-outline" size="sm" icon="listChecks" onClick={() => setDialog('verify')}>
                Verify and generate docket
              </Button>
            ) : null}
            {r.stage === 'Pending Verification' && canChain(chain, ['Verify', 'Approve'], rights.verify) ? (
              <Button size="sm" variant="edit-outline" icon="arrowLeft" onClick={() => setDialog('return')}>
                Return for correction
              </Button>
            ) : null}
            {['Pending Verification', 'Exception Review', 'Docket Generated', 'OTC Generated', 'Vault Opened'].includes(r.stage) &&
            canChain(chain, ['Verify', 'Approve'], rights.verify) ? (
              <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setDialog('reject')}>
                Reject Request
              </Button>
            ) : null}
            {r.stage === 'Vault Opened' && (rights.create || rights.edit) ? (
              <Button
                size="sm"
                icon="shield"
                disabled={miss.length > 0}
                title={miss.length ? `Missing ${miss.join(', ')}` : undefined}
                onClick={() => setDialog('cash')}
              >
                Acknowledge cash (on behalf)
              </Button>
            ) : null}
            {r.stage === 'Cash Acknowledged' && canChain(chain, 'Approve', rights.approve) ? (
              <Button variant="success-outline" size="sm" icon="lock" onClick={() => setDialog('approve')}>
                Approve and lock
              </Button>
            ) : null}
            {r.stage === 'Approved' && apiEnabled && rights.approve && !own ? (
              <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setDialog('correct')}>
                Controlled correction
              </Button>
            ) : null}
            {isReportView() ? null : <EmailButton r={r} />}
          </>
        }
      />

      <Card className="px-4 py-3">
        <Stepper className="px-0! pt-0! pb-1!" steps={FLOW_STEPS} current={step.current} failedAt={step.failedAt} />
        <p className="mt-2 text-xs text-muted">
          {r.atmId} · {r.siteId} · {r.franchiseName} · {r.funding} · next: <span className="text-ink">{nextActionOf(r)}</span>
        </p>
      </Card>

      {own && ['Pending Verification', 'Exception Review'].includes(r.stage) ? (
        <Alert tone="warning" title="Maker-checker">
          You submitted this request, so you cannot verify, return or reject it.
        </Alert>
      ) : null}
      {r.stage === 'Approved' && apiEnabled && rights.approve && own ? (
        <Alert tone="warning">You created or submitted this request, so you cannot correct it (maker-checker).</Alert>
      ) : null}
      {r.stage === 'Cash Acknowledged' && !canChain(chain, 'Approve', rights.approve) ? (
        <Alert tone="info">Waiting for Admin approval.</Alert>
      ) : null}
      {r.stage === 'Approved' ? (
        <Alert tone="success">
          Approved by {r.trail.approvedBy} · {when(r.trail.approvedAt)}. Record locked
          {(r.version ?? 1) > 1 ? ` · version ${r.version} (corrected)` : ''}.
        </Alert>
      ) : null}
      {r.stage === 'Returned for Correction' ? (
        <Alert tone="warning">Waiting for the franchise to resubmit from the mobile app.</Alert>
      ) : null}
      {r.stage === 'Docket Generated' ? (
        <Alert tone="info">Waiting for the franchise’s authorised user to generate the OTC through the link.</Alert>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* client UAT 15.12.2026: Sumit's "EOD Request Details" sequence (CrmEodDocketForm) — left column, then right column */}
          <Panel flush title="EOD Request Details">
            <div className="grid md:grid-cols-2 md:divide-x md:divide-line">
              <DetailList
                items={[
                  { label: 'ATM ID', value: <span className="font-medium">{r.atmId}</span> },
                  {
                    label: 'Purpose',
                    value: `${purposeOf(r)}${r.purpose && r.purpose !== (r.type === 'Routine' ? 'Routine EOD' : 'Cash Audit') ? ` (${r.type} EOD)` : ''}`,
                  },
                  {
                    label: 'Docket Number',
                    value: r.docket ? (
                      <span className="font-medium">{r.docket.no}</span>
                    ) : (
                      <span className="text-muted">Generated on verification</span>
                    ),
                  },
                  {
                    label: 'CBR - For Physical Cash Summary',
                    value: (
                      <span className="flex flex-col gap-0.5">
                        {r.cbrRecord ? (
                          <Link
                            className="text-brand-700 hover:underline"
                            to={`${r.cbrRecord.ledger === 'CBR' ? '/operations/cbr-register' : '/operations/cash-loading-register'}?record=${encodeURIComponent(r.cbrRecord.recordId)}`}
                          >
                            Available &amp; Attached · {r.cbrRecord.recordId} ({r.cbrRecord.status})
                          </Link>
                        ) : (
                          <span className="text-muted">No {r.funding === 'Self Funding' ? 'cash loading' : 'CBR'} entry attached</span>
                        )}
                        {r.cbrSummary ? (
                          <span className="text-xs text-ink-soft">
                            Physical: {inr(r.cbrSummary.physicalTotal)} · Replenished: {inr(r.cbrSummary.replenishTotal)} · Dispensed:{' '}
                            {inr(r.cbrSummary.dispensedTotal)} · Closing: {inr(r.cbrSummary.closingTotal)}
                            {r.cbrSummary.remarks ? ` · ${r.cbrSummary.remarks}` : ''}
                          </span>
                        ) : null}
                      </span>
                    ),
                  },
                  { label: 'Remark', value: r.remark || null },
                ]}
              />
              <DetailList
                items={[
                  { label: 'Franchise', value: r.franchiseName },
                  { label: 'Mobile No.', value: r.mobileNo || null },
                  { label: 'Counter Slip', value: <FileValue name={r.counterSlip.file} fileId={r.counterSlip.fileId} /> },
                  { label: 'EOD Date', value: day(r.eodDate) },
                  { label: 'Site Type', value: `${r.funding === 'Full Funding' ? 'FFM' : 'SF'} (${r.funding})` },
                ]}
              />
            </div>
            <div className="border-t border-line">
              <DetailList
                items={[
                  r.category || r.channel === 'Mobile App'
                    ? {
                        label: 'EOD category',
                        value:
                          r.category ??
                          (r.funding === 'Full Funding' ? <span className="text-danger-700">Missing</span> : 'Not needed (Self Funding)'),
                      }
                    : null,
                  r.type === 'Cash Audit'
                    ? { label: 'Audit reason', value: `${r.auditReason}${r.auditReasonOther ? `: ${r.auditReasonOther}` : ''}` }
                    : null,
                  { label: 'History ledger', value: ledgerOf(r.funding) },
                  { label: 'Channel', value: r.channel },
                  r.exceptionalReason ? { label: 'Why CRM raised it', value: r.exceptionalReason } : null,
                ]}
              />
            </div>
          </Panel>

          {/* client UAT 16.12.2026: EOD data table and the counters taken at EOD time */}
          {r.eodData || r.counterFile || r.counter2File ? (
            <Panel flush title="EOD Data" description={r.eodData?.at ? `EOD date & time: ${when(r.eodData.at)}` : undefined}>
              {r.eodData ? (
                <MiniTable
                  heads={['Denomination', ...EOD_DATA_COLS.map((c) => c.label)]}
                  empty=""
                  rows={[
                    ...r.eodData.rows.map((x) => [`₹${x.denom}`, ...EOD_DATA_COLS.map((c) => inr(x[c.key]))]),
                    [<b key="t">Total</b>, ...EOD_DATA_COLS.map((c) => <b key={c.key}>{inr(r.eodData!.totals[c.key])}</b>)],
                  ]}
                />
              ) : null}
              <DetailList
                items={[
                  {
                    label: 'Counter 1',
                    value: r.counterFile ? <FileValue name={r.counterFile.name} fileId={r.counterFile.fileId} /> : null,
                  },
                  {
                    label: 'Counter 2',
                    value: r.counter2File ? <FileValue name={r.counter2File.name} fileId={r.counter2File.fileId} /> : null,
                  },
                ]}
              />
            </Panel>
          ) : null}

          {r.rule.skipped ? (
            r.trail.returnReason ? (
              <Alert tone="error">
                {r.stage === 'Rejected' ? 'Rejected' : 'Returned'} by {r.trail.returnedBy}: {r.trail.returnReason}
              </Alert>
            ) : null
          ) : (
            <Panel flush title="Counter slip and ₹40,000 rule">
              <DetailList
                items={[
                  { label: 'Slip no.', value: r.counterSlip.slipNo },
                  { label: 'Slip date', value: day(r.counterSlip.slipDate) },
                  { label: 'Slip amount', value: inr(r.counterSlip.amount) },
                  { label: 'Declared cash', value: inr(r.declaredCash) },
                  {
                    label: 'Rule',
                    value: (
                      <Badge tone={r.rule.passed ? 'success' : 'danger'} dot>
                        {r.rule.passed ? 'Passed' : 'Failed'}
                      </Badge>
                    ),
                  },
                  {
                    label: 'Exception decision',
                    value: r.rule.decision
                      ? `${r.rule.decision} by ${r.rule.reviewedBy}${r.rule.remark ? `: ${r.rule.remark}` : ''}`
                      : r.rule.passed
                        ? null
                        : 'Pending',
                  },
                ]}
              />
              <div className="space-y-2 border-t border-line px-4 py-3">
                <Alert tone={r.rule.passed ? 'success' : 'warning'}>{r.rule.message}</Alert>
                {r.trail.returnReason ? (
                  <Alert tone="error">
                    {r.stage === 'Rejected' ? 'Rejected' : 'Returned'} by {r.trail.returnedBy}: {r.trail.returnReason}
                  </Alert>
                ) : null}
              </div>
            </Panel>
          )}

          <Panel
            flush
            title="Docket and OTC"
            description="The OTC is generated once by the franchise’s authorised user and stays view-only"
          >
            <DetailList
              items={[
                { label: 'Docket number', value: r.docket ? <span className="font-medium">{r.docket.no}</span> : null },
                { label: 'Docket by', value: r.docket ? `${r.docket.by} · ${when(r.docket.at)}` : null },
                { label: 'Email', value: docketMail ? `Sent to ${docketMail.to.join(', ')}` : r.docket ? 'Sent (seed)' : null },
                { label: 'OTC', value: r.otc ? <span className="font-mono font-semibold text-brand-700">{r.otc.code}</span> : null },
                { label: 'OTC generated by', value: r.otc ? `${r.otc.generatedBy} (${r.otc.designation}) · ${r.otc.mobile}` : null },
                { label: 'OTC generated at', value: r.otc ? when(r.otc.generatedAt) : null },
              ]}
            />
            {r.otcLinkToken && !r.otc ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-3 text-body">
                <span className="text-ink-soft">OTC link issued {when(r.otcLinkIssuedAt)}:</span>
                <code className="rounded bg-sunken px-1.5 py-0.5 text-xs">{otcUrl}</code>
                <Button
                  size="sm"
                  variant="secondary"
                  icon="copy"
                  onClick={() => (void navigator.clipboard?.writeText(`${location.origin}${otcUrl}`), toast.success('OTC link copied'))}
                >
                  Copy
                </Button>
                <Link to={otcUrl} className="inline-flex items-center gap-1 text-xs font-medium text-brand-700 hover:underline">
                  Open link <Icon name="externalLink" size={12} />
                </Link>
              </div>
            ) : null}
          </Panel>

          <Panel
            flush
            title={r.type === 'Cash Audit' ? 'Cash audit events' : 'Vault opening'}
            description={r.type === 'Cash Audit' ? 'One row per vault or bolt opening' : undefined}
            action={
              canEvent ? (
                <Button size="sm" variant="secondary" icon="plus" onClick={() => setDialog('event')}>
                  Record {r.events.length ? 'another ' : ''}opening
                </Button>
              ) : null
            }
          >
            <MiniTable
              heads={[
                '#',
                'When',
                'Opened',
                'Closed',
                'Authorised by',
                'Counted by',
                'Expected',
                'Found',
                'Difference',
                'Documents',
                'Verified',
                'Approved',
                '',
              ]}
              empty="No openings recorded yet."
              rows={r.events.map((e) => [
                e.seq,
                <span key="w" className="whitespace-nowrap">
                  {when(e.at)}
                </span>,
                <span key="o" className="font-medium">
                  {e.boltOpenedAt}
                </span>,
                e.boltClosedAt ?? '—',
                e.authorizedBy,
                e.countedBy,
                inr(e.expectedCash),
                inr(e.actualCash),
                <span
                  key="d"
                  className={`whitespace-nowrap ${e.diffType === 'Shortage' ? 'text-danger-700' : e.diffType === 'Overage' ? 'text-warning-700' : ''}`}
                >
                  {signedInr(e.difference)} {e.diffType === 'Nil' ? '' : e.diffType.toLowerCase()}
                </span>,
                e.docs.join(', '),
                e.verifiedBy ? (
                  `${e.verifiedBy} · ${when(e.verifiedAt)}`
                ) : (
                  <span key="p" className="text-warning-700">
                    Pending
                  </span>
                ),
                e.approvedBy ? `${e.approvedBy} · ${when(e.approvedAt)}` : '—',
                !e.verifiedBy && rights.verify ? (
                  <Button
                    icon="check"
                    key="v"
                    size="sm"
                    variant="success-outline"
                    onClick={() =>
                      void verifyEventAsync(r.id, e.id).then((err) =>
                        !err ? toast.success(`Opening #${e.seq} verified`) : !apiEnabled ? toast.error(err) : undefined,
                      )
                    }
                  >
                    Verify
                  </Button>
                ) : null,
              ])}
            />
          </Panel>

          <Panel flush title={`Cash ${r.funding === 'Full Funding' ? 'replacement' : 'loading'} and history`}>
            {r.cash ? (
              <DetailList
                items={[
                  { label: 'Mode', value: r.cash.mode },
                  { label: 'Amount', value: inr(r.cash.amount) },
                  { label: 'Acknowledged by', value: `${r.cash.by} · ${when(r.cash.at)}` },
                  { label: 'Acknowledgement', value: `${r.cash.ack.lang} · ${r.cash.ack.version}` },
                  {
                    label: 'History entry',
                    value: r.historyRef ? (
                      <Link
                        className="text-brand-700 hover:underline"
                        to={`/operations/crm-eod-request/history?${new URLSearchParams({ ...(r.historyRef.ledger === 'CBR History' ? {} : { ledger: r.historyRef.ledger }), q: r.id })}`}
                      >
                        {r.historyRef.ledger} · {r.historyRef.entryId}
                      </Link>
                    ) : null,
                  },
                  { label: 'Remarks', value: r.cash.remarks || null },
                ]}
              />
            ) : (
              <p className="px-4 py-3 text-body text-muted">
                Not acknowledged yet. On acknowledgement the request is written to the {ledgerOf(r.funding)} straight away.
              </p>
            )}
          </Panel>

          {(r.corrections?.length ?? 0) > 0 ? (
            <Panel
              flush
              title={`Controlled corrections · version ${r.version ?? 1}`}
              description="Each correction creates a new version; earlier values stay in the history"
            >
              <MiniTable
                heads={['Version', 'Field', 'Old', 'New', 'Reason', 'By', 'When']}
                empty=""
                rows={r.corrections!.map((c) => [
                  `v${c.version}`,
                  c.label,
                  c.oldValue || '—',
                  <span key="n" className="font-medium">
                    {c.newValue || '—'}
                  </span>,
                  c.reason,
                  c.by,
                  when(c.at),
                ])}
              />
            </Panel>
          ) : null}

          <Panel flush title="Timeline">
            <Timeline className="px-4 py-3" oldestFirst items={r.log} />
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <Panel flush title="Mandatory record check" description="OTC and vault opening time are needed on every EOD">
            <ul className="space-y-1.5 px-4 py-3 text-body">
              {(
                [
                  ['OTC on record', !!r.otc],
                  ['Vault opening time recorded', r.events.length > 0 && r.events.every((e) => !!e.boltOpenedAt)],
                  ['Every opening verified', r.events.length > 0 && r.events.every((e) => !!e.verifiedBy)],
                  // franchise app requests only: the CRM form has no category / acknowledgement (client UAT 16.12.2026)
                  ...(r.channel === 'Mobile App'
                    ? [
                        ['EOD category (Full Funding CRM)', r.funding !== 'Full Funding' || !!r.category],
                        ['Acknowledgement stored', !!r.trail.acknowledgement],
                      ]
                    : []),
                ] as [string, boolean][]
              ).map(([l, ok]) => (
                <li key={l} className="flex items-center gap-2">
                  <Icon name={ok ? 'checkCircle' : 'alertCircle'} size={14} className={ok ? 'text-success-600' : 'text-danger-600'} /> {l}
                </li>
              ))}
            </ul>
            {miss.length > 0 && r.stage === 'Vault Opened' ? (
              <div className="px-4 pb-3">
                <Alert tone="error">Incomplete: missing {miss.join(', ')}.</Alert>
              </div>
            ) : null}
          </Panel>

          <Panel flush title="Audit trail">
            <DetailList
              items={[
                { label: 'Created', value: `${r.trail.createdBy} · ${when(r.trail.createdAt)}` },
                { label: 'Submitted', value: r.trail.submittedBy ? `${r.trail.submittedBy} · ${when(r.trail.submittedAt)}` : null },
                { label: 'Verified', value: r.trail.verifiedBy ? `${r.trail.verifiedBy} · ${when(r.trail.verifiedAt)}` : null },
                { label: 'Approved', value: r.trail.approvedBy ? `${r.trail.approvedBy} · ${when(r.trail.approvedAt)}` : null },
                {
                  label: 'Acknowledgement',
                  value: r.trail.acknowledgement
                    ? `${r.trail.acknowledgement.lang} · ${r.trail.acknowledgement.version} · ${r.trail.acknowledgement.by}`
                    : null,
                },
                { label: 'Tasks', value: tasks.length ? tasks.map((t) => `${t.id} (${t.status})`).join(', ') : null },
              ]}
            />
            {r.trail.documents.length ? (
              <TrailList title="Documents" items={r.trail.documents.map((d) => `${d.action}: ${d.name} · ${d.by} · ${when(d.at)}`)} />
            ) : null}
            {r.trail.modifications.length ? (
              <TrailList
                title="Changes"
                items={r.trail.modifications.map((m) => `${m.field}: ${m.oldValue} → ${m.newValue} (${m.reason}) · ${m.by}`)}
              />
            ) : null}
            {emails.length ? (
              <TrailList
                title="Emails"
                items={emails.map((e) => `${e.templateCode} v${e.templateVersion}: ${e.subject} → ${e.to.join(', ') || '—'} (${e.status})`)}
              />
            ) : null}
          </Panel>
        </div>
      </div>

      <div>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate('/operations/crm-eod-request')}>
          Back
        </Button>
      </div>

      {dialog === 'correct' ? (
        <CorrectDialog r={r} onClose={() => setDialog(null)} />
      ) : dialog ? (
        <ActionDialog r={r} kind={dialog} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  )
}

/** Saved file name with a view button (API mode: opens the stored file). */
function FileValue({ name, fileId }: { name: string; fileId?: string }) {
  const toast = useToast()
  if (!name) return null
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="truncate" title={name}>
        {name}
      </span>
      {fileId && apiEnabled ? (
        <Button
          size="sm"
          variant="secondary"
          icon="eye"
          aria-label={`View ${name}`}
          title="View Uploaded File"
          onClick={() => void openFile(fileId).catch((e: Error) => toast.error(e.message))}
        />
      ) : null}
    </span>
  )
}

/** Sumit's "Email" button: a mail to the franchise (mapped e-mail) with the request and docket details. The docket e-mail
 *  itself is still sent automatically on verification (template EOD_DOCKET). */
function EmailButton({ r }: { r: EodRecord }) {
  const contact = useApi(() => siteAccounts({ atmId: r.atmId }), [r.atmId]).data
  const subject = `CRM EOD ${r.id}${r.docket ? ` · Docket ${r.docket.no}` : ''} · ATM ${r.atmId}`
  const body = [
    `ATM ID: ${r.atmId}`,
    `Franchise: ${r.franchiseName}`,
    `Purpose: ${purposeOf(r)}`,
    `EOD Date: ${day(r.eodDate)}`,
    `Docket Number: ${r.docket?.no ?? 'generated on verification'}`,
    `Status: ${r.stage}`,
    r.remark ? `Remark: ${r.remark}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const href = `mailto:${encodeURIComponent(contact?.frEmail ?? '')}?${new URLSearchParams({ subject, body }).toString().replace(/\+/g, '%20')}`
  return (
    <Button
      size="sm"
      variant="secondary"
      icon="mail"
      title={contact?.frEmail ? `Email ${contact.frEmail}` : 'No franchise e-mail mapped; the mail opens without a recipient'}
      onClick={() => (window.location.href = href)}
    >
      Email
    </Button>
  )
}

function TrailList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="border-t border-line px-4 py-2.5">
      <p className="mb-1 text-xs font-medium text-ink-soft">{title}</p>
      <ul className="space-y-1 text-xs text-ink-soft">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </div>
  )
}

/** Controlled correction of an approved (locked) EOD: changed fields plus a reason create a new version (API mode). */
function CorrectDialog({ r, onClose }: { r: EodRecord; onClose: () => void }) {
  const toast = useToast()
  const [vals, setVals] = useState<Partial<Record<EodCorrectableKey, string>>>({})
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const current: Record<EodCorrectableKey, string> = {
    declaredCashPaise: inr(r.declaredCash),
    slipNo: r.counterSlip.slipNo,
    slipDate: day(r.counterSlip.slipDate),
    slipAmountPaise: inr(r.counterSlip.amount),
    cashAmountPaise: r.cash ? inr(r.cash.amount) : '—',
    cashRemarks: r.cash?.remarks ?? '—',
    category: r.category ?? '—',
    auditReason: r.auditReason ?? '—',
    auditReasonOther: r.auditReasonOther ?? '—',
  }
  const fields = EOD_CORRECTABLE_FIELDS.filter(
    (f) => (r.type === 'Cash Audit' || !f.key.startsWith('audit')) && (r.cash || !f.key.startsWith('cash')),
  )
  // admin-editable masters; the record's stored value stays listed (marked inactive) when it was deactivated
  const masterOpts = {
    category: useMasterOptions('eodCategories', { current: r.category, fallback: EOD_CATEGORIES }).options,
    auditReason: useMasterOptions('eodAuditReasons', { current: r.auditReason, fallback: AUDIT_REASONS }).options,
  }
  const set = (k: EodCorrectableKey) => (v: string) => (setVals((p) => ({ ...p, [k]: v })), setErr(''))
  const save = async () => {
    setBusy(true)
    const e = await correctEodAsync(r.id, vals, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${r.id} corrected. New version saved.`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Controlled correction"
      description={`${r.id} · ${r.atmId} · approved and locked (version ${r.version ?? 1})`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save correction
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Alert tone="info">
          Fill only the fields to correct. The original checks apply (₹40,000 counter-slip rule, category, no future dates). A new version
          is created and audited.
        </Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map((f) => (
            <Field key={f.key} label={f.label} hint={`Now: ${current[f.key]}`}>
              {f.key === 'category' || f.key === 'auditReason' ? (
                <Select value={vals[f.key] ?? ''} onChange={onSelect(set(f.key))}>
                  <option value="">No change</option>
                  {masterOpts[f.key].map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input
                  type={'money' in f ? 'number' : 'date' in f ? 'date' : 'text'}
                  min={'money' in f ? 0 : undefined}
                  value={vals[f.key] ?? ''}
                  onChange={onSelect(set(f.key))}
                />
              )}
            </Field>
          ))}
        </div>
        <Field label="Reason for the correction" required>
          <Textarea rows={2} value={reason} onChange={onSelect((v) => (setReason(v), setErr('')))} />
        </Field>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

const META: Record<Exclude<Dialog, null | 'correct'>, { title: string; button: string; label?: string; required?: boolean }> = {
  verify: { title: 'Verify EOD request', button: 'Verify and generate docket', label: 'Verification remark (optional)' },
  return: { title: 'Return for correction', button: 'Return', label: 'Reason (sent to the franchise)', required: true },
  reject: { title: 'Reject EOD request', button: 'Reject', label: 'Rejection reason', required: true },
  clear: { title: 'Clear counter-slip exception', button: 'Clear exception', label: 'Why the exception is acceptable', required: true },
  exReturn: { title: 'Return exception to the franchise', button: 'Return', label: 'Reason', required: true },
  event: { title: 'Record vault / bolt opening', button: 'Save opening' },
  cash: { title: 'Cash acknowledgement', button: 'Acknowledge and update history' },
  approve: { title: 'Approve EOD', button: 'Approve and lock', label: 'Approval remark (optional)' },
}

function ActionDialog({ r, kind, onClose }: { r: EodRecord; kind: Exclude<Dialog, null | 'correct'>; onClose: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [err, setErr] = useState('')
  const [ev, setEv] = useState<EventInput>(() => emptyEvent(r.eodDate))
  const [evErr, setEvErr] = useState<Record<string, string>>({})
  const [docName, setDocName] = useState('')
  const [amount, setAmount] = useState<number | null>(null)
  const [lang, setLang] = useState<'Hindi' | 'English'>('Hindi')
  const [ack, setAck] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [busy, setBusy] = useState(false)
  const m = META[kind]
  const title =
    kind === 'event'
      ? `${m.title} #${r.events.length + 1}`
      : kind === 'cash'
        ? `Cash ${r.funding === 'Full Funding' ? 'replacement' : 'loading'} acknowledgement`
        : m.title

  const save = async () => {
    if (kind === 'event') {
      const v = validateEvent(ev)
      setEvErr(v)
      if (Object.keys(v).length) return
    }
    setBusy(true)
    let e: string | null | undefined = null
    if (kind === 'verify') e = await verifyEodAsync(r.id, text)
    if (kind === 'return') e = await returnEodAsync(r.id, text)
    if (kind === 'reject') e = await rejectEodAsync(r.id, text)
    if (kind === 'clear') e = await reviewExceptionAsync(r.id, 'Cleared', text)
    if (kind === 'exReturn') e = await reviewExceptionAsync(r.id, 'Returned', text)
    if (kind === 'approve') e = await approveEodAsync(r.id, text)
    if (kind === 'cash')
      e = await acknowledgeCashAsync(
        r.id,
        { amount: (amount ?? 0) / 100, remarks: text, ackLang: lang, ackChecked: ack },
        `${actorName()} (on behalf of franchise)`,
      )
    if (kind === 'event') e = await addEventAsync(r.id, ev, actorName(), files)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${title}: done`)
    onClose()
  }
  const setE = (k: keyof EventInput) => (v: string) => setEv((p) => ({ ...p, [k]: v }))
  const money = (k: 'expectedCash' | 'actualCash') => (
    <MoneyInput
      value={ev[k] === '' ? null : Math.round(Number(ev[k]) * 100)}
      invalid={!!evErr[k]}
      onChange={(p: number | null) => setE(k)(p == null ? '' : String(p / 100))}
    />
  )
  const diff = ev.expectedCash !== '' && ev.actualCash !== '' ? Number(ev.actualCash) - Number(ev.expectedCash) : null

  return (
    <Modal
      open
      size={kind === 'event' ? 'lg' : 'md'}
      title={title}
      description={`${r.id} · ${r.atmId}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon={kind === 'reject' ? 'x' : 'check'}
            variant={kind === 'reject' ? 'danger' : 'primary'}
            loading={busy}
            disabled={!!m.required && !text.trim()}
            onClick={() => void save()}
          >
            {m.button}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {m.label ? (
          <Field label={m.label} required={m.required}>
            <Textarea rows={3} value={text} onChange={onSelect((v) => (setText(v), setErr('')))} />
          </Field>
        ) : null}
        {kind === 'event' ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Audit date" required error={evErr.date}>
                <Input type="date" value={ev.date} onChange={onSelect(setE('date'))} invalid={!!evErr.date} />
              </Field>
              <Field label="Vault / bolt opened at" required error={evErr.boltOpenedAt}>
                <Input type="time" value={ev.boltOpenedAt} onChange={onSelect(setE('boltOpenedAt'))} invalid={!!evErr.boltOpenedAt} />
              </Field>
              <Field label="Closed at" error={evErr.boltClosedAt}>
                <Input type="time" value={ev.boltClosedAt} onChange={onSelect(setE('boltClosedAt'))} invalid={!!evErr.boltClosedAt} />
              </Field>
              <Field label="Authorised by" required error={evErr.authorizedBy}>
                <Input value={ev.authorizedBy} onChange={onSelect(setE('authorizedBy'))} invalid={!!evErr.authorizedBy} />
              </Field>
              <Field label="Cash counted by" required error={evErr.countedBy}>
                <Input value={ev.countedBy} onChange={onSelect(setE('countedBy'))} invalid={!!evErr.countedBy} />
              </Field>
              <div />
              <Field label="Expected cash" required error={evErr.expectedCash}>
                {money('expectedCash')}
              </Field>
              <Field label="Actual cash found" required error={evErr.actualCash}>
                {money('actualCash')}
              </Field>
              <Field label="Difference">
                <p
                  className={`flex h-8 items-center text-body font-medium ${diff == null ? 'text-muted' : diff < 0 ? 'text-danger-700' : diff > 0 ? 'text-warning-700' : 'text-success-700'}`}
                >
                  {diff == null ? '—' : `${signedInr(diff)} ${diff < 0 ? 'shortage' : diff > 0 ? 'overage' : 'nil'}`}
                </p>
              </Field>
            </div>
            <Field label="Documents / photos" required error={evErr.docs} hint={ev.docs.length ? ev.docs.join(', ') : 'PDF, JPG or PNG'}>
              <div className="flex flex-wrap items-center gap-2">
                <PickFile
                  label="Add file"
                  accept=".jpg,.jpeg,.png,.pdf"
                  onFiles={([f]) => {
                    setEv((p) => ({ ...p, docs: [...p.docs, f.name] }))
                    setFiles((x) => [...x, f])
                  }}
                />
                {!apiEnabled ? (
                  <>
                    <Input className="w-48!" value={docName} onChange={onSelect(setDocName)} placeholder="or type a file name" />
                    <Button
                      icon="plus"
                      size="sm"
                      variant="secondary"
                      onClick={() => docName.trim() && (setEv((p) => ({ ...p, docs: [...p.docs, docName.trim()] })), setDocName(''))}
                    >
                      Add
                    </Button>
                  </>
                ) : null}
              </div>
            </Field>
            <Field label="Remarks">
              <Textarea rows={2} value={ev.remarks} onChange={onSelect(setE('remarks'))} />
            </Field>
            <Alert tone="info">
              OTC on record: {r.otc?.code ?? 'none'}. Each opening is saved as its own row and is never overwritten.
            </Alert>
          </>
        ) : null}
        {kind === 'cash' ? (
          <>
            <Field label={`${r.funding === 'Full Funding' ? 'Replaced' : 'Loaded'} amount`} required>
              <MoneyInput value={amount} onChange={(v: number | null) => (setAmount(v), setErr(''))} />
            </Field>
            <Field label="Remarks">
              <Textarea rows={2} value={text} onChange={onSelect((v) => (setText(v), setErr('')))} />
            </Field>
            <AckBlock lang={lang} onLang={setLang} checked={ack} onChecked={setAck} />
            <Alert tone="info">
              The entry goes to the {ledgerOf(r.funding)} only ({r.funding}).
            </Alert>
          </>
        ) : null}
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}
