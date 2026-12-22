import { accessCan, accessCanChain } from '@/lib/access'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { can, useRole } from '@/lib/rbac'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { FileField, todayIso, type StoredFile } from './portability'
import { message, useRights } from './shared'
import {
  ActivityLog,
  CheckRow,
  forgetFranchises,
  isFinal,
  mappingIds,
  mappingView,
  nameFrom,
  OverrideBadge,
  refLabel,
  stageOf,
  useFranchiseLookup,
  type ApiTransfer,
} from './transferShared'
import { Stepper } from '@/ds/Stepper'
import { TRANSFER_STAGES } from '@/data/network'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Transfer request record (/franchise/transfers/:id). Same workflow and endpoints as the current screen
//: NOC → POST /transfers/:id/noc, new-parent acceptance →
// /accept, CRM / admin verification → /verify, final approval (Super Admin) → /approve (the server applies the new
// mapping at once and completes the transfer), approve without NOC (Super Admin, NOC stage) → /noc-override,
// reject → /reject. Every step waits for the server and reloads the record. Without a backend the current screen is shown.

export default function TransferRecordPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <TransferRecord />
}

type Dialog = 'reject' | 'override' | null

function TransferRecord() {
  const { id = '' } = useParams()
  const transferId = decodeURIComponent(id)
  const navigate = useNavigate()
  const toast = useToast()
  const role = useRole()
  const allow = useRights('Franchise')
  const rec = useApi(() => get<ApiTransfer>(`/transfers/${encodeURIComponent(transferId)}`), [transferId])
  const t = rec.data && rec.data.transferId === transferId ? rec.data : null
  const names = useFranchiseLookup(
    t
      ? [...t.subjectIds, ...(t.memberIds ?? []), ...(t.result?.remapped ?? []), ...(t.targetFrId ? [t.targetFrId] : []), ...mappingIds(t)]
      : [],
  )

  const [noc, setNoc] = useState<StoredFile>(null)
  const [nocBy, setNocBy] = useState('')
  const [acceptRemark, setAcceptRemark] = useState('')
  const [checks, setChecks] = useState({ docs: false, noc: false, email: false })
  const [approveRemark, setApproveRemark] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  if (rec.error && !t)
    return (
      <div>
        <PageHeader title={transferId} breadcrumbs={[{ label: 'Franchise mapping', to: '/franchise/mapping' }]} />
        <ErrorState title="Transfer request not found or could not be loaded" message={rec.error} onRetry={rec.reload} />
        <p className="mt-3 text-center text-body">
          <Link to="/franchise/mapping" className="text-brand-700 hover:underline">
            Back to Franchise mapping
          </Link>
        </p>
      </div>
    )
  if (!t) return <Loading />

  const isSuper = accessCanChain('franchise.transfers.request', 'Approve', role === 'Super Admin', role)
  const final = isFinal(t)
  const stage = stageOf(t)
  const view = mappingView(t, names)
  const canReject =
    !final &&
    t.status !== 'Approved' &&
    (stage < 4 ? accessCanChain('franchise.transfers.request', 'Reject', () => can('Reject', role), role) : isSuper)
  const canOverride =
    accessCan('franchise.transfer-final-approval', 'Approve', role === 'Super Admin', role) &&
    !final &&
    t.status !== 'Approved' &&
    !t.documents?.noc &&
    stage <= 1
  const docs = [t.documents?.requestLetter, ...(t.documents?.supporting ?? [])].filter(Boolean)
  const nameList = (ids?: string[]) => (ids?.length ? ids.map((x) => `${nameFrom(names, x)} (${x})`).join(', ') : '—')

  /** Run one server step; reload the record on success (and on failure, so the screen shows the server's state). */
  const step = async (path: string, body: Record<string, unknown>, ok: string) => {
    setBusy(true)
    setErr('')
    try {
      const next = await post<ApiTransfer>(`/transfers/${encodeURIComponent(t.transferId)}/${path}`, body)
      if (next?.transferId) rec.setData(next)
      else rec.reload()
      toast.success(ok)
      return true
    } catch (e) {
      toast.error('The server rejected the step', message(e))
      rec.reload()
      return false
    } finally {
      setBusy(false)
    }
  }

  const uploadNoc = () => {
    if (!noc) return setErr('Upload the NOC document first')
    if (!nocBy.trim()) return setErr('Enter who issued the NOC')
    void step('noc', { noc: noc.name }, 'NOC recorded').then((ok) => ok && (setNoc(null), setNocBy('')))
  }
  const accept = () =>
    void step('accept', acceptRemark.trim() ? { remark: acceptRemark.trim() } : {}, 'New parent acceptance recorded').then(
      (ok) => ok && setAcceptRemark(''),
    )
  const verify = () => {
    if (!checks.docs || !checks.noc || !checks.email) return setErr('All three verification checks are required')
    void step('verify', {}, 'Verification recorded').then((ok) => ok && setChecks({ docs: false, noc: false, email: false }))
  }
  const approve = () => {
    if (!isSuper) return
    const remark = approveRemark.trim().length >= 3 ? approveRemark.trim() : 'Approved'
    void step('approve', { remark }, 'Transfer approved — new mapping applied').then((ok) => {
      if (!ok) return
      setApproveRemark('')
      forgetFranchises([...t.subjectIds, ...(t.memberIds ?? [])])
    })
  }

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={t.transferId}
        breadcrumbs={[{ label: 'Franchise mapping', to: '/franchise/mapping' }]}
        meta={
          <>
            <StatusBadge value={t.status} />
            {t.nocOverride ? <OverrideBadge /> : null}
          </>
        }
        actions={
          <Button variant="brand-outline" size="sm" icon="history" onClick={() => navigate('/franchise/mapping/history')}>
            Mapping history
          </Button>
        }
      />

      <Card className="mb-4">
        <CardHeader title="Workflow" description={`Requested ${fmtDate(t.requestedOn)} by ${t.requestedBy || '—'}`} icon="listChecks" />
        <Stepper
          steps={TRANSFER_STAGES}
          current={stage}
          done={t.status === 'Completed'}
          failedAt={t.status === 'Rejected' ? stage : undefined}
        />
      </Card>

      {!final ? (
        <Card className="mb-4">
          <CardHeader
            title={`Current step: ${TRANSFER_STAGES[stage]}`}
            icon="arrowRight"
            action={
              <span className="flex flex-wrap gap-2">
                {canOverride ? (
                  <Button size="sm" variant="success-outline" icon="shield" disabled={busy} onClick={() => setDialog('override')}>
                    Approve without NOC
                  </Button>
                ) : null}
                {canReject ? (
                  <Button size="sm" variant="danger-outline" icon="x" disabled={busy} onClick={() => setDialog('reject')}>
                    Reject
                  </Button>
                ) : null}
              </span>
            }
          />
          <div className="space-y-3 px-4 py-3">
            {stage <= 1 ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="NOC document" required>
                  <FileField value={noc} onChange={(v) => (setNoc(v), setErr(''))} entity="Transfer" purpose="noc" accept=".pdf,image/*" />
                </Field>
                <Field
                  label="NOC issued by (current parent)"
                  required
                  hint="Kept on this screen for the check; the server records the NOC document."
                >
                  <Input
                    value={nocBy}
                    placeholder={t.current?.name}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setNocBy(e.target.value), setErr(''))}
                  />
                </Field>
                <div className="md:col-span-2">
                  {allow('Edit') ? (
                    <Button icon="check" loading={busy} onClick={uploadNoc}>
                      Submit NOC
                    </Button>
                  ) : (
                    <p className="text-label text-warning-700">Submitting the NOC needs Franchise › Edit.</p>
                  )}
                </div>
              </div>
            ) : null}
            {stage === 2 ? (
              <>
                <p className="text-body text-ink-soft">
                  The new parent <b>{refLabel(t.next)}</b> must accept the incoming network.
                </p>
                <Field label="Acceptance remark">
                  <Input
                    value={acceptRemark}
                    maxLength={500}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAcceptRemark(e.target.value)}
                  />
                </Field>
                {allow('Edit') ? (
                  <Button icon="checkCircle" loading={busy} onClick={accept}>
                    Record acceptance by new parent
                  </Button>
                ) : (
                  <p className="text-label text-warning-700">Recording acceptance needs Franchise › Edit.</p>
                )}
              </>
            ) : null}
            {stage === 3 ? (
              <>
                <div className="grid gap-2 md:grid-cols-3">
                  <CheckRow
                    label={`Documents verified (${docs.length} file(s))`}
                    checked={checks.docs}
                    onChange={(v) => (setChecks((c) => ({ ...c, docs: v })), setErr(''))}
                  />
                  <CheckRow
                    label={t.documents?.noc ? `NOC verified (${t.documents.noc})` : 'NOC verified (no NOC on file)'}
                    checked={checks.noc}
                    disabled={!t.documents?.noc && !t.nocOverride}
                    onChange={(v) => (setChecks((c) => ({ ...c, noc: v })), setErr(''))}
                  />
                  <CheckRow
                    label={`Email communication verified (${t.emailRef || 'no ref'})`}
                    checked={checks.email}
                    onChange={(v) => (setChecks((c) => ({ ...c, email: v })), setErr(''))}
                  />
                </div>
                {!t.documents?.noc && !t.nocOverride ? (
                  <p className="text-label text-warning-700">No NOC on file — only a Super Admin can approve this transfer without NOC.</p>
                ) : null}
                {accessCanChain('franchise.transfers.request', 'Verify', () => allow('Approve')) ? (
                  <Button icon="shield" loading={busy} onClick={verify}>
                    Mark verified
                  </Button>
                ) : (
                  <p className="text-label text-warning-700">Verification needs Franchise › Approve.</p>
                )}
              </>
            ) : null}
            {stage === 4 ? (
              <>
                <Field label="Approval remark" hint={'Recorded with the approval ("Approved" when left empty).'}>
                  <Input
                    value={approveRemark}
                    maxLength={500}
                    disabled={!isSuper}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setApproveRemark(e.target.value)}
                  />
                </Field>
                <p className="text-body text-ink-soft">
                  Approving applies the new mapping at once
                  {t.effectiveDate > todayIso() ? ` (effective date ${fmtDate(t.effectiveDate)}; the change is recorded today)` : ''}. Old
                  mappings stay in each node's history.
                </p>
                <Button icon="checkCircle" loading={busy} disabled={!isSuper} onClick={approve}>
                  Final approval
                </Button>
                {!isSuper ? (
                  <p className="text-label text-warning-700">
                    Final approval of SMF / MF / FR transfers is limited to Super Admin (§25). You are signed in as {role}.
                  </p>
                ) : null}
              </>
            ) : null}
            {stage === 5 ? (
              <p className="text-body text-ink-soft">
                Approved by {t.adminApproval?.by ?? '—'} on {t.adminApproval?.at ? fmtDate(t.adminApproval.at) : '—'}. The server applies
                the new mapping with the approval.
              </p>
            ) : null}
            {err ? <p className="text-label text-danger-600">{err}</p> : null}
          </div>
        </Card>
      ) : null}

      {t.status === 'Rejected' ? (
        <Alert tone="error" className="mb-4">
          Rejected by {t.adminApproval?.by ?? '—'} on {t.adminApproval?.at ? fmtDateTime(t.adminApproval.at) : '—'} —{' '}
          {t.adminApproval?.remark || 'No reason recorded'}
        </Alert>
      ) : null}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Existing mapping" icon="layers" />
          <DetailList
            items={[
              { label: 'Current SMF', value: refLabel(view.curSmf) },
              { label: 'Current MF', value: refLabel(view.curMf) },
              { label: 'Current parent', value: t.current ? `${refLabel(t.current)} · ${t.current.kind}` : '—' },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="New mapping" icon="layers" />
          <DetailList
            items={[
              { label: 'New SMF', value: refLabel(view.newSmf) },
              { label: 'New MF', value: refLabel(view.newMf) },
              { label: 'New parent', value: t.next ? `${refLabel(t.next)} · ${t.next.kind}` : '—' },
              ...(t.targetFrId ? [{ label: 'Receiving franchise', value: `${nameFrom(names, t.targetFrId)} (${t.targetFrId})` }] : []),
            ]}
          />
        </Card>
      </div>

      <Card className="mb-4">
        <CardHeader title="Request details" icon="fileText" />
        <DetailList
          items={[
            { label: 'Transfer type', value: t.type },
            {
              label: 'Subject',
              value: (
                <span className="flex flex-wrap gap-x-2">
                  {t.subjectIds.map((s) => (
                    <Link key={s} to={`/franchise/master-data/${encodeURIComponent(s)}`} className="text-brand-700 hover:underline">
                      {nameFrom(names, s)} ({s})
                    </Link>
                  ))}
                </span>
              ),
            },
            { label: 'Transfer scope', value: t.scope },
            { label: 'Effective date', value: t.effectiveDate ? fmtDate(t.effectiveDate) : '—' },
            { label: 'Reason', value: t.reason },
            { label: 'Selected sites', value: t.siteIds?.length ? t.siteIds.join(', ') : '—' },
            { label: 'Selected MFs', value: nameList(t.memberIds) },
          ]}
        />
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Documents & communication" icon="file" />
          <DetailList
            items={[
              { label: 'NOC', value: t.documents?.noc ?? (t.nocOverride ? 'Not required (Super Admin override)' : 'Pending') },
              { label: 'Request letter', value: t.documents?.requestLetter ?? '—' },
              { label: 'Supporting documents', value: t.documents?.supporting?.length ? t.documents.supporting.join(', ') : '—' },
              { label: 'Email reference', value: t.emailRef || '—' },
              { label: 'Correspondence', value: t.correspondence || '—' },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Approval" icon="checkCircle" />
          <DetailList
            items={[
              { label: 'New parent acceptance', value: t.newParentAccepted ? 'Accepted' : 'Pending' },
              { label: 'CRM verification', value: t.crmVerified ? `Verified by ${t.crmVerifiedBy ?? '—'}` : 'Pending' },
              {
                label: 'Admin approval',
                value: t.adminApproval
                  ? `${t.adminApproval.decision} by ${t.adminApproval.by} · ${fmtDate(t.adminApproval.at)}`
                  : 'Pending',
              },
              { label: 'Approval remark', value: t.adminApproval?.remark ?? '—' },
              { label: 'NOC override', value: t.nocOverride ? 'Yes' : 'No' },
            ]}
          />
        </Card>
      </div>

      {t.status === 'Completed' && t.result ? (
        <Card className="mb-4">
          <CardHeader title="Applied mapping" description="Old mappings remain in each node's history." icon="layers" />
          <DataTable
            rows={[
              ...(t.result.remapped ?? []).map((x) => ({ key: `fr-${x}`, kind: 'Franchise', id: x })),
              ...(t.result.sitesMoved ?? []).map((x) => ({ key: `site-${x}`, kind: 'Site', id: x })),
            ]}
            rowKey={(r: { key: string }) => r.key}
            minWidth={480}
            empty={<p className="px-4 py-3 text-body text-muted">No node needed to move (already mapped to the new parent).</p>}
            columns={[
              {
                key: 'node',
                header: 'Node',
                cell: (r: { kind: string; id: string }) =>
                  r.kind === 'Franchise' ? (
                    <Link to={`/franchise/master-data/${encodeURIComponent(r.id)}`} className="text-brand-700 hover:underline">
                      {nameFrom(names, r.id)} ({r.id})
                    </Link>
                  ) : (
                    <span>Site {r.id}</span>
                  ),
              },
              {
                key: 'old',
                header: 'Old parent',
                cell: (r: { kind: string }) => (r.kind === 'Site' ? t.subjectIds.join(', ') : refLabel(t.current)),
              },
              {
                key: 'new',
                header: 'New parent',
                cell: (r: { kind: string }) => (r.kind === 'Site' ? (t.targetFrId ?? '—') : refLabel(t.next)),
              },
            ]}
          />
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Activity log" icon="history" />
        <ActivityLog log={t.log} />
      </Card>

      {dialog ? (
        <TextDialog
          kind={dialog}
          busy={busy}
          onClose={() => setDialog(null)}
          onConfirm={async (text) => {
            const ok =
              dialog === 'reject'
                ? await step('reject', { remark: text }, 'Transfer request rejected')
                : await step('noc-override', { remark: text }, 'NOC requirement overridden (recorded)')
            if (ok) setDialog(null)
          }}
        />
      ) : null}
    </div>
  )
}

/** Reject / approve-without-NOC dialog; the text is mandatory (server: at least 3 characters). Fresh fields on every open. */
function TextDialog({
  kind,
  busy,
  onClose,
  onConfirm,
}: {
  kind: 'reject' | 'override'
  busy: boolean
  onClose: () => void
  onConfirm: (text: string) => void
}) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const reject = kind === 'reject'
  return (
    <Modal
      title={reject ? 'Reject transfer request' : 'Approve without NOC'}
      description={
        reject
          ? 'The rejection reason is recorded in the activity log and audit trail.'
          : 'Super Admin / Director power (§6.1 note): the NOC step is skipped and the override and remark are recorded. Acceptance, verification and final approval still follow.'
      }
      onClose={busy ? undefined : onClose}
      size="sm"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={reject ? 'danger' : 'primary'}
            loading={busy}
            onClick={() =>
              text.trim().length < 3
                ? setError(
                    reject ? 'Rejection reason is required (at least 3 characters)' : 'Override remark is required (at least 3 characters)',
                  )
                : onConfirm(text.trim())
            }
          >
            {reject ? 'Reject' : 'Approve without NOC'}
          </Button>
        </>
      }
    >
      <Field label={reject ? 'Rejection reason' : 'Override remark'} required error={error}>
        <Textarea
          rows={3}
          maxLength={500}
          value={text}
          invalid={!!error}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setText(e.target.value), setError(''))}
        />
      </Field>
    </Modal>
  )
}
