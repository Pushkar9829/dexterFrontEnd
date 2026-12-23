// One CBR / cash loading record: details, documents, history and the record controls
// (edit, verify, approve and lock, return, reject, controlled correction) with maker-checker.
import { useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useAccess } from '@/lib/access'
import { useReportMode } from '@/lib/useReportMode'
import { actorName, isOwnRecord, useWorkflow } from '@/data/workflow'
import {
  CORRECTABLE,
  canApproveRole,
  canCreateRole,
  canVerifyRole,
  clBalance,
  type CashRecord,
  type CorrectableKey,
  type Result,
} from '@/data/cbr'
import { apiEnabled } from '@/data/opsApi'
import { FileDrop } from '@/ds/FileDrop'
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
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { MiniTable, StatusPill, day, fmtSize, inr, onSelect, statusLabel, when } from '../shared'
import type { Register } from './kinds'
import { MAX_DOC_BYTES, makeDoc } from './docs'
import { timeLabelOf, useCashExtras } from './extras'
import { CashDetailsTable } from './CashDetailsTable'
import { WlaIndentRef } from '../wlaindent/WlaIndentRef'
import { ChainSignoffs, useChainApproveState } from '@/shell/ChainSignoffs'
import { Panel } from '@/ds/Panel'

type Dialog = null | 'return' | 'reject' | 'correct'

export default function CashRecordPage({ reg, id }: { reg: Register; id: string }) {
  const { master } = reg
  const m = master.meta
  const list = master.store.use()
  const load = master.loader.use()
  const wf = useWorkflow()
  const role = useRole()
  const { isReport } = useReportMode() // opened from MIS & Reports: view only
  const navigate = useNavigate()
  const toast = useToast()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [busy, setBusy] = useState(false)
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  const rec = list.find((r) => r.id === id)
  // pending multi-sign approval: hide "Approve and lock" for a user who already signed or may not sign the next step
  const signoff = useChainApproveState(
    rec?.kind === 'CBR' ? 'ops.cbr.record' : 'ops.cash-loading.record',
    rec?.id,
    'Approve',
    `${signKey}-${rec?.status}-${rec?.statusLog.length}`,
  )
  // opened from CBR overview (its own address): the breadcrumb leads back there
  const fromOverview = useLocation().pathname.startsWith('/operations/cbr-overview')
  const crumbs = [
    { label: 'Operations', to: '/operations' },
    ...(fromOverview ? [{ label: 'CBR overview', to: '/operations/cbr-overview' }] : reg.crumbs),
  ]

  if (!rec && load.loading) return <Loading label={`Loading ${id}…`} />
  if (!rec)
    return (
      <>
        <PageHeader title={id} breadcrumbs={crumbs} />
        <Card className="p-6">
          <EmptyState
            icon="search"
            title="Record not found"
            description={`${id} is not in the ${m.master}.`}
            action={
              <Button icon="arrowLeft" variant="secondary" size="sm" onClick={() => navigate(reg.listPath)}>
                Back to the register
              </Button>
            }
          />
        </Card>
      </>
    )

  const own = isOwnRecord(rec.trail)
  // RBAC phase 6: chain-aware step buttons (legacy / shadow → today's role rule, unchanged)
  const chain = rec.kind === 'CBR' ? 'ops.cbr.record' : 'ops.cash-loading.record'
  const checker = canVerifyRole(role)
  const approver = canApproveRole(role)
  const canVerify = canChain(chain, 'Verify', checker)
  const canApprove = canChain(chain, 'Approve', approver) && !signoff.hide
  const pending = rec.status === 'Pending Verification' || rec.status === 'Pending Approval'
  const canDecide = rec.status === 'Pending Verification' ? checker : approver
  const canReturn = canChain(chain, ['Verify', 'Approve'], canDecide)
  const canReject =
    rec.status === 'Pending Verification' ? canChain(chain, ['Verify', 'Approve'], canDecide) : canChain(chain, 'Approve', canDecide)
  const run = async (p: Promise<Result>, ok: string) => {
    setBusy(true)
    const res = await p
    setBusy(false)
    if (!res.ok && res.pending) {
      // 202: the sign-off is recorded, the next approver must sign — not a failure; re-read the record + sign-offs
      toast.info(res.error)
      void master.loader.reload()
      setSignKey((k) => k + 1)
      return true
    }
    if (!res.ok) toast.error(res.error)
    else toast.success(ok)
    setSignKey((k) => k + 1)
    return res.ok
  }
  const tasks = wf.tasks.filter((t) => t.refId === rec.id)
  const emails = wf.emails.filter((e) => e.refId === rec.id)

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title={rec.id}
        breadcrumbs={crumbs}
        meta={
          <>
            <StatusPill status={rec.status} locked={rec.locked} />
            <Badge tone={rec.kind === 'CBR' ? 'violet' : 'warning'}>{rec.fundingModel}</Badge>
          </>
        }
        actions={
          isReport ? undefined : (
            <>
              {(rec.status === 'Draft' || rec.status === 'Returned for Correction') && canCreateRole(role) ? (
                <Button size="sm" icon="edit" onClick={() => navigate(`${reg.formPath}?edit=${encodeURIComponent(rec.id)}`)}>
                  {rec.status === 'Draft' ? 'Edit and submit' : 'Correct and resubmit'}
                </Button>
              ) : null}
              {rec.status === 'Pending Verification' && checker && !own && !rec.locked && canCreateRole(role) ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="edit"
                  onClick={() => navigate(`${reg.formPath}?edit=${encodeURIComponent(rec.id)}`)}
                >
                  Check and edit
                </Button>
              ) : null}
              {rec.status === 'Pending Verification' && canVerify ? (
                <Button
                  variant="success-outline"
                  size="sm"
                  icon="check"
                  loading={busy}
                  onClick={() => void run(master.verifyAsync(rec.id), `${rec.id} verified. Admin approval task created.`)}
                >
                  Verify
                </Button>
              ) : null}
              {rec.status === 'Pending Approval' && canApprove ? (
                <Button
                  variant="success-outline"
                  size="sm"
                  icon="lock"
                  loading={busy}
                  onClick={() => void run(master.approveAsync(rec.id), `${rec.id} approved and locked in the ${m.master}`)}
                >
                  Approve and lock
                </Button>
              ) : null}
              {pending && canReturn ? (
                <Button size="sm" variant="edit-outline" icon="arrowLeft" onClick={() => setDialog('return')}>
                  Return for correction
                </Button>
              ) : null}
              {pending && canReject ? (
                <Button size="sm" variant="danger-outline" icon="x" onClick={() => setDialog('reject')}>
                  Reject
                </Button>
              ) : null}
              {rec.locked && approver ? (
                <Button size="sm" variant="secondary" icon="edit" onClick={() => setDialog('correct')}>
                  Controlled correction
                </Button>
              ) : null}
            </>
          )
        }
      />

      {own && pending && !isReport ? (
        <Alert tone="warning" title="Maker-checker">
          You ({actorName()}) created or submitted this record, so you cannot verify, approve, return or reject it.
        </Alert>
      ) : null}
      <ChainSignoffs chain={chain} refId={rec.id} data={signoff.signoffs} />
      {rec.status === 'Returned for Correction' ? (
        <Alert tone="warning" title={`Returned by ${rec.trail.returnedBy ?? '—'}`}>
          {rec.trail.returnReason}
        </Alert>
      ) : null}
      {rec.status === 'Rejected' ? (
        <Alert tone="error" title={`Rejected by ${rec.trail.returnedBy ?? '—'}`}>
          {rec.rejectReason}
        </Alert>
      ) : null}

      <Tabs
        chips
        param="view"
        tabs={[
          { value: 'details', label: 'Details' },
          { value: 'documents', label: 'Documents', count: rec.documents.length },
          { value: 'history', label: 'History', count: rec.statusLog.length },
        ]}
      />
      <RecordTabs reg={reg} rec={rec} tasks={tasks} emails={emails} />

      {/* mounted only while open, so the reason starts empty each time */}
      {dialog === 'return' ? (
        <ReasonDialog
          open
          title={`Return ${rec.id} for correction`}
          confirmLabel="Return for correction"
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={(reason) =>
            void run(master.returnAsync(rec.id, reason), `${rec.id} returned for correction`).then((ok) => ok && setDialog(null))
          }
          hint="Stored in the audit trail."
        />
      ) : null}
      {dialog === 'reject' ? (
        <ReasonDialog
          open
          title={`Reject ${rec.id}`}
          confirmLabel="Reject"
          tone="danger"
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={(reason) => void run(master.rejectAsync(rec.id, reason), `${rec.id} rejected`).then((ok) => ok && setDialog(null))}
          hint="Stored in the audit trail."
        />
      ) : null}
      {dialog === 'correct' ? <CorrectionModal reg={reg} rec={rec} onClose={() => setDialog(null)} /> : null}
    </div>
  )
}

function RecordTabs({
  reg,
  rec,
  tasks,
  emails,
}: {
  reg: Register
  rec: CashRecord
  tasks: { id: string; title: string; status: string }[]
  emails: { id: string; templateCode: string; to: string[]; subject: string }[]
}) {
  const [params] = useSearchParams()
  const view = params.get('view') || 'details'
  const m = reg.master.meta
  const ack = rec.trail.acknowledgement
  const x = useCashExtras(rec.kind)[rec.id]
  if (view === 'documents') return <Documents reg={reg} rec={rec} />
  if (view === 'history')
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel flush title="Status and approval trail">
          <Timeline
            className="px-4 py-3"
            oldestFirst
            items={rec.statusLog.map((s) => ({ at: s.at, by: s.by, text: statusLabel(s.status), detail: s.note }))}
          />
        </Panel>
        <Panel flush title="Modification log" description="Old value, new value and reason">
          <MiniTable
            heads={['When', 'By', 'Field', 'Old', 'New', 'Reason']}
            rows={rec.trail.modifications.map((x) => [when(x.at), x.by, x.field, x.oldValue, x.newValue, x.reason])}
            empty="No changes after approval."
          />
        </Panel>
        <Panel flush title="Workflow tasks">
          <MiniTable
            heads={['Task', 'Title', 'Status']}
            rows={tasks.map((t) => [t.id, t.title, t.status])}
            empty="No tasks yet (seeded records predate the workflow engine)."
          />
        </Panel>
        <Panel flush title="Emails">
          <MiniTable
            heads={['Email', 'Template', 'To', 'Subject']}
            rows={emails.map((e) => [e.id, e.templateCode, e.to.join(', '), e.subject])}
            empty="No emails yet."
          />
        </Panel>
      </div>
    )
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel flush title="Identification" description="From the site, franchise and account masters">
        <DetailList
          items={[
            { label: rec.kind === 'CBR' ? 'CBR date' : 'Loading date', value: day(rec.date) },
            { label: timeLabelOf(rec.kind), value: x?.eodTime || null },
            { label: 'Form', value: rec.formName },
            { label: 'CRA / MF Name', value: x?.craName || null },
            { label: 'Site ID', value: rec.siteId },
            { label: 'ATM ID', value: rec.atmId },
            { label: 'Franchise Firm Name', value: `${rec.franchiseName} · ${rec.frId}` },
            { label: 'ATM location', value: rec.atmLocation },
            { label: 'Bank', value: rec.bank },
            { label: 'WLA account', value: rec.wlaAccount },
            { label: 'Settlement', value: rec.settlementExercise },
            { label: 'Last Day TXN Count', value: x?.lastDayTxnCount ?? null },
            { label: 'Last Day TXN Amount (₹)', value: x?.lastDayTxnAmount == null ? null : inr(x.lastDayTxnAmount) },
            { label: 'Funding model', value: `${rec.fundingModel} (${rec.siteType})` },
            { label: 'Last date', value: day(rec.lastDate) },
            { label: 'Entry channel', value: rec.channel },
          ]}
        />
      </Panel>
      <div className="flex flex-col gap-4">
        <Panel flush title="Cash details">
          <DetailList
            items={[
              { label: m.amountLabel, value: <span className="font-medium tabular-nums">{inr(rec.amount)}</span> },
              { label: 'Daily indent', value: inr(rec.dailyIndent) },
              { label: 'Cash withdrawal', value: inr(rec.cashWithdrawal) },
              { label: 'Withdrawal Indent', value: x?.withdrawalIndent || null },
              { label: 'Axis Indent', value: <WlaIndentRef atmId={rec.atmId} date={rec.date} /> },
              rec.kind === 'Cash Loading' ? { label: 'Opening balance', value: inr(rec.openingBalance) } : null,
              rec.kind === 'Cash Loading'
                ? {
                    label: 'Balance (provisional)',
                    value: (
                      <span title="Opening + loading − withdrawal; formula to be frozen with Finance and Operations">
                        {inr(clBalance(rec))}
                      </span>
                    ),
                  }
                : null,
              { label: 'Remarks', value: rec.remarks || null },
            ]}
          />
        </Panel>
        <Panel flush title="Submitted, verified, approved">
          <DetailList
            items={[
              { label: 'Created', value: `${rec.trail.createdBy} · ${when(rec.trail.createdAt)}` },
              { label: 'Submitted', value: rec.trail.submittedBy ? `${rec.trail.submittedBy} · ${when(rec.trail.submittedAt)}` : null },
              { label: 'Verified', value: rec.trail.verifiedBy ? `${rec.trail.verifiedBy} · ${when(rec.trail.verifiedAt)}` : null },
              { label: 'Approved', value: rec.trail.approvedBy ? `${rec.trail.approvedBy} · ${when(rec.trail.approvedAt)}` : null },
              {
                label: 'Returned / rejected',
                value: rec.trail.returnedBy ? `${rec.trail.returnedBy}: ${rec.trail.returnReason ?? ''}` : null,
              },
            ]}
          />
        </Panel>
        <Panel flush title="Acknowledgement">
          {ack ? (
            <>
              <DetailList
                items={[
                  { label: 'Version', value: ack.version },
                  { label: 'Confirmed in', value: ack.lang },
                  { label: 'Confirmed by', value: ack.by },
                  { label: 'Time', value: when(ack.at) },
                ]}
              />
              <p className="border-t border-line px-4 py-2 text-xs whitespace-pre-line text-ink-soft">{ack.text}</p>
            </>
          ) : (
            <p className="px-4 py-3 text-body text-muted">Not acknowledged yet. The bilingual acknowledgement is taken on submit.</p>
          )}
        </Panel>
      </div>
      <Panel flush title="Cash & Transaction Details" className="lg:col-span-2">
        <CashDetailsTable kind={rec.kind} value={x?.cashDetails} />
      </Panel>
    </div>
  )
}

function Documents({ reg, rec }: { reg: Register; rec: CashRecord }) {
  const { master } = reg
  const role = useRole()
  const toast = useToast()
  const { isReport } = useReportMode()
  const approver = canApproveRole(role)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [fileError, setFileError] = useState('')
  const replaceRef = useRef<HTMLInputElement>(null)
  const [replacing, setReplacing] = useState<string | null>(null)
  const docLocked = rec.locked && !approver
  const editable =
    !isReport &&
    rec.status !== 'Rejected' &&
    !docLocked &&
    (rec.locked || ['Draft', 'Returned for Correction', 'Pending Verification'].includes(rec.status))

  const act = async (action: 'Uploaded' | 'Replaced' | 'Deleted', doc: { docId?: string; file?: File }) => {
    if (rec.locked && !reason.trim()) {
      toast.error('This record is locked. Enter the reason for the change first.')
      return
    }
    // 5 MB limit in both modes (makeDoc only runs when the API is on)
    if (doc.file && doc.file.size > MAX_DOC_BYTES) {
      const msg = `${doc.file.name} is ${fmtSize(doc.file.size)}. The limit is 5 MB.`
      setFileError(msg)
      toast.error(msg)
      return
    }
    setFileError('')
    setBusy(true)
    let fileId: string | undefined
    if (apiEnabled && doc.file) {
      const up = await makeDoc(doc.file, `${master.kind} document`, master.kind, rec.id)
      if (!up) return setBusy(false)
      fileId = up.id
    }
    const res = await master.docActionAsync(
      rec.id,
      action,
      { docId: doc.docId, name: doc.file?.name, size: doc.file?.size, fileId },
      reason,
    )
    setBusy(false)
    if (!res.ok) toast.error(res.error)
    else {
      toast.success(`Document ${action.toLowerCase()}. History updated.`)
      setReason('')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Panel flush title="Supporting documents" description={editable ? 'Any file type, up to 5 MB' : undefined}>
        <input
          ref={replaceRef}
          type="file"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f && replacing) void act('Replaced', { docId: replacing, file: f })
            setReplacing(null)
          }}
        />
        {editable ? (
          <div className="grid gap-3 border-b border-line px-4 py-3 sm:grid-cols-2">
            <div>
              <FileDrop
                label="Upload supporting document"
                hint="Drop a file here or click to choose · max 5 MB"
                busy={busy}
                onFiles={([file]) => void act('Uploaded', { file })}
              />
              {fileError ? <p className="mt-1 text-caption text-danger-700">{fileError}</p> : null}
            </div>
            {rec.locked ? (
              <Field
                label="Reason for the change"
                required
                hint="The record is approved and locked, so every document change needs a reason."
              >
                <Input value={reason} onChange={onSelect(setReason)} />
              </Field>
            ) : null}
          </div>
        ) : null}
        <MiniTable
          heads={['Document', 'Size', 'Uploaded by', 'When', '']}
          empty="No documents attached."
          rows={rec.documents.map((d) => [
            <span key="n" className="font-medium text-ink">
              {d.name}
            </span>,
            fmtSize(d.size),
            d.by,
            when(d.at),
            editable ? (
              <span key="a" className="flex justify-end gap-1">
                <Button
                  icon="refresh"
                  size="sm"
                  variant="edit-outline"
                  disabled={busy}
                  onClick={() => (setReplacing(d.id), replaceRef.current?.click())}
                >
                  Replace
                </Button>
                <Button
                  icon="trash"
                  size="sm"
                  variant="danger-outline"
                  disabled={busy}
                  onClick={() => void act('Deleted', { docId: d.id })}
                >
                  Delete
                </Button>
              </span>
            ) : null,
          ])}
        />
      </Panel>
      <Panel flush title="Document history" description="Uploads, replacements and deletions">
        <MiniTable
          heads={['When', 'By', 'Action', 'Document']}
          rows={rec.trail.documents.map((d) => [when(d.at), d.by, d.action, d.name])}
          empty="No document activity."
        />
      </Panel>
    </div>
  )
}

/** Admin-only correction of an approved (locked) record: field, old value, new value and reason are logged. */
function CorrectionModal({ reg, rec, onClose }: { reg: Register; rec: CashRecord; onClose: () => void }) {
  const toast = useToast()
  const fields = CORRECTABLE.filter((c) => !c.kinds || c.kinds.includes(rec.kind))
  const [field, setField] = useState<CorrectableKey>(fields[0].key)
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const def = fields.find((f) => f.key === field) ?? fields[0]
  const label = (k: CorrectableKey, l: string) => (k === 'amount' ? reg.master.meta.amountLabel : l)
  const save = async () => {
    setBusy(true)
    const res = await reg.master.correctAsync(rec.id, field, value, reason)
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    toast.success(`${rec.id}: correction saved`)
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Controlled correction"
      description={`${rec.id} is approved and locked. The field, old value, new value and reason are logged.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} disabled={!reason.trim() || value === ''} onClick={() => void save()}>
            Save correction
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Field" required className="sm:col-span-2">
          <Select value={field} onChange={onSelect((v) => (setField(v as CorrectableKey), setValue('')))}>
            {fields.map((f) => (
              <option key={f.key} value={f.key}>
                {label(f.key, f.label)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Old value">
          <Input value={String(rec[field])} disabled />
        </Field>
        <Field label="New value" required>
          <Input
            type={def.num ? 'number' : field === 'date' || field === 'lastDate' ? 'date' : 'text'}
            min={def.num ? 0 : undefined}
            value={value}
            onChange={onSelect(setValue)}
          />
        </Field>
        <Field label="Reason" required className="sm:col-span-2">
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} />
        </Field>
      </div>
    </Modal>
  )
}
