import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { del, get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import {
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
  FormGrid,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import { useApi } from '@/lib/useApi'
import {
  CertUploadDialog,
  ComplianceBadge,
  LEVEL_TONE,
  MODIFICATION_REASONS,
  NOTE_TYPE,
  PVC_API,
  PvcPill,
  daysLabel,
  reasonLabel,
  usePvcPolicy,
  usePvcRoles,
  type Cert,
  type PersonDetail,
  type Reminder,
} from './pvc'
import { EventsCard, FileButton, day, enc, errText, istDay, when } from './shared'

type Act = {
  kind: 'verify' | 'approve' | 'reject-verify' | 'reject-approve' | 'modify' | 'exit' | 'reactivate' | 'override' | 'remind' | 'delete'
  cert?: Cert
} | null

/** One person's PVC compliance: requirement, current (locked) certificate, workflow, versions, reminders, overrides, audit. */
export default function PvcPersonRecord() {
  const { personId = '' } = useParams()
  const toast = useToast()
  const allow = useCanIn('Legal')
  const res = useApi(() => get<PersonDetail>(`${PVC_API}/persons/${enc(personId)}`), [personId])
  const pol = usePvcPolicy()
  const can = usePvcRoles(pol.data)
  const [uploading, setUploading] = useState(false)
  const [act, setAct] = useState<Act>(null)
  const [editing, setEditing] = useState(false)
  const [acking, setAcking] = useState<Reminder | null>(null)
  const p = res.data && res.data.personId === personId ? res.data : null
  if (res.error && !p) return <ErrorState title="Could not load this PVC record" message={res.error} onRetry={res.reload} />
  if (!p) return <Loading />
  const c = p.compliance
  const current = p.certificates.find((x) => x.certId === c.currentPvcId) ?? null
  const pending = p.certificates.find((x) => x.certId === c.pendingPvcId) ?? null
  const exited = p.status === 'Exited'
  const done = (msg: string) => {
    setAct(null)
    toast.success(msg)
    res.reload()
  }
  const startVerification = async (cert: Cert) => {
    try {
      await post(`${PVC_API}/certificates/${enc(cert.certId)}/start-verification`)
      done('Verification started')
    } catch (e) {
      toast.error('Could not start verification', errText(e))
    }
  }
  const submitDraft = async (cert: Cert) => {
    try {
      await post(`${PVC_API}/certificates/${enc(cert.certId)}/submit`)
      done('PVC submitted for verification')
    } catch (e) {
      toast.error('Could not submit', errText(e))
    }
  }
  const workflowButtons = (cert: Cert) => {
    if (exited) return null
    const b: React.ReactNode[] = []
    if (cert.status === 'Draft' && allow('Create'))
      b.push(
        <Button key="s" size="sm" icon="send" onClick={() => submitDraft(cert)}>
          Submit
        </Button>,
      )
    if (cert.status === 'Submitted' && can.verify && allow('Approve'))
      b.push(
        <Button key="sv" size="sm" variant="success-outline" icon="shield" onClick={() => startVerification(cert)}>
          Start verification
        </Button>,
      )
    if ((cert.status === 'Submitted' || cert.status === 'Under verification') && can.verify && (allow('Approve') || allow('Reject'))) {
      b.push(
        <Button key="v" size="sm" variant="success-outline" icon="check" onClick={() => setAct({ kind: 'verify', cert })}>
          Verify
        </Button>,
      )
      b.push(
        <Button key="rv" size="sm" variant="danger-outline" icon="x" onClick={() => setAct({ kind: 'reject-verify', cert })}>
          Reject
        </Button>,
      )
    }
    if (cert.status === 'Verified' && can.approve && (allow('Approve') || allow('Reject'))) {
      b.push(
        <Button key="a" size="sm" variant="success-outline" icon="checkCircle" onClick={() => setAct({ kind: 'approve', cert })}>
          Approve and lock
        </Button>,
      )
      b.push(
        <Button key="ra" size="sm" variant="danger-outline" icon="x" onClick={() => setAct({ kind: 'reject-approve', cert })}>
          Reject
        </Button>,
      )
    }
    if (['Approved', 'Expired', 'Verified'].includes(cert.status) && can.modify && allow('Approve'))
      b.push(
        <Button key="m" size="sm" variant="edit-outline" icon="edit" onClick={() => setAct({ kind: 'modify', cert })}>
          Request modification
        </Button>,
      )
    if (['Draft', 'Submitted'].includes(cert.status) && (allow('Edit') || allow('Delete')))
      b.push(
        <Button key="d" size="sm" variant="danger-outline" icon="trash" onClick={() => setAct({ kind: 'delete', cert })}>
          Delete
        </Button>,
      )
    return b.length ? <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">{b}</div> : null
  }
  const inFlight = p.certificates.some((x) => ['Draft', 'Submitted', 'Under verification', 'Verified'].includes(x.status))
  const lockedEarly =
    !!current &&
    current.status === 'Approved' &&
    !!pol.data?.reuploadAfterApprovalRestricted &&
    !p.reuploadAllowed &&
    (current.daysRemaining ?? 0) > (pol.data?.expiringSoonDays ?? 30)
  const canUpload = allow('Create') && !exited && !inFlight && !lockedEarly
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Police Verification Report (PVC)', to: '/legal/pvc' },
          { label: 'Person register', to: '/legal/pvc/persons' },
        ]}
        title={p.name}
        meta={
          <span className="flex flex-wrap items-center gap-1.5">
            {exited ? <PvcPill status="Person exited" /> : <ComplianceBadge c={c} />}
            <PvcPill status={c.status} />
          </span>
        }
        actions={
          <>
            {canUpload ? (
              <Button size="sm" icon="send" onClick={() => setUploading(true)}>
                {current ? 'Upload renewal' : 'Upload PVC'}
              </Button>
            ) : null}
            {allow('Edit') && !exited ? (
              <Button size="sm" variant="secondary" icon="bell" onClick={() => setAct({ kind: 'remind' })}>
                Send reminder
              </Button>
            ) : null}
            {can.override && !exited && c.required ? (
              <Button size="sm" variant="secondary" icon="key" onClick={() => setAct({ kind: 'override' })}>
                Override
              </Button>
            ) : null}
            {allow('Edit') ? (
              <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEditing(true)}>
                Edit person
              </Button>
            ) : null}
            {allow('Edit') ? (
              <Button
                size="sm"
                variant={exited ? 'success-outline' : 'danger-outline'}
                icon={exited ? 'refresh' : 'logOut'}
                onClick={() => setAct({ kind: exited ? 'reactivate' : 'exit' })}
              >
                {exited ? 'Re-activate' : 'Mark exited'}
              </Button>
            ) : null}
          </>
        }
      />
      {c.required && !c.compliant ? (
        <Alert
          tone={c.level === 'Warning' || c.level === 'None' ? 'warning' : 'error'}
          title={`PVC compliance required · ${c.status}`}
          className="mb-3"
        >
          {c.message} {c.level !== 'None' ? `Blocking level: ${c.level}.` : ''}
          {c.override ? ` ${c.override.kind} until ${day(c.override.endDate)} (${c.override.reason}).` : ''}
        </Alert>
      ) : null}
      {lockedEarly && allow('Create') && !inFlight ? (
        <Alert tone="info" className="mb-3">
          The approved PVC is locked. A new PVC can be uploaded from {pol.data?.expiringSoonDays ?? 30} days before expiry, or after a
          modification request.
        </Alert>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="PVC compliance" icon="shield" description={p.personId} />
            <DetailList
              items={[
                { label: 'PVC required', value: c.required ? 'Yes' : exited ? 'No (person exited)' : 'No' },
                { label: 'Compliance', value: exited ? <PvcPill status="Person exited" /> : <ComplianceBadge c={c} /> },
                {
                  label: 'Current PVC',
                  value: current ? `${current.certificateNumber || current.certId} (v${current.versionNo})` : 'Not available',
                },
                { label: 'Expiry date', value: day(c.expiryDate) },
                {
                  label: 'Days remaining',
                  value:
                    c.daysRemaining === null
                      ? '—'
                      : c.daysRemaining < 0
                        ? `Expired ${daysLabel(c.daysRemaining)}`
                        : daysLabel(c.daysRemaining),
                },
                { label: 'Blocking level', value: <Badge tone={LEVEL_TONE[c.level] ?? 'neutral'}>{c.level}</Badge> },
                { label: 'Action required', value: c.actionRequired ? reasonLabel(c.actionRequired) : '—' },
                { label: 'Re-upload allowed', value: p.reuploadAllowed ? 'Yes (modification requested)' : 'No' },
              ]}
            />
          </Card>
          {pending ? <CertCard title={`Pending PVC · v${pending.versionNo}`} cert={pending} footer={workflowButtons(pending)} /> : null}
          {current ? <CertCard title={`Current PVC · v${current.versionNo}`} cert={current} footer={workflowButtons(current)} /> : null}
          {!current && !pending ? (
            <Card>
              <EmptyState
                icon="shield"
                title="No PVC on record"
                description={c.required ? 'This person needs a valid, verified and approved PVC.' : 'PVC is not mandatory for this person.'}
                action={
                  canUpload ? (
                    <Button size="sm" icon="send" onClick={() => setUploading(true)}>
                      Upload PVC
                    </Button>
                  ) : null
                }
              />
            </Card>
          ) : null}
          <Card className="overflow-hidden">
            <CardHeader title="All versions" icon="history" description="Old certificates are never deleted" />
            <DataTable
              rows={p.certificates}
              rowKey={(x: Cert) => x.certId}
              minWidth={760}
              empty={<EmptyState icon="file" title="No certificates yet" />}
              columns={[
                { key: 'v', header: 'Version', cell: (x: Cert) => <span className="tabular-nums">v{x.versionNo}</span> },
                {
                  key: 'n',
                  header: 'Certificate',
                  cell: (x: Cert) => <span className="text-xs tabular-nums">{x.certificateNumber || '—'}</span>,
                },
                {
                  key: 'd',
                  header: 'Valid',
                  cell: (x: Cert) => (
                    <span className="text-xs whitespace-nowrap">
                      {day(x.issueDate)} → {day(x.expiryDate)}
                    </span>
                  ),
                },
                { key: 's', header: 'Status', cell: (x: Cert) => <PvcPill status={x.displayStatus} /> },
                {
                  key: 'b',
                  header: 'Submitted / verified / approved',
                  cell: (x: Cert) => (
                    <span className="text-xs text-muted">
                      {[x.submitted?.name, x.verified?.name, x.approved?.name].map((n) => n ?? '—').join(' / ')}
                    </span>
                  ),
                },
                {
                  key: 'f',
                  header: 'Actions',
                  cell: (x: Cert) =>
                    x.fileName && allow('Download') ? (
                      <FileButton file={{ fileId: x.fileId, name: x.fileName }} size="icon-sm" label="" />
                    ) : null,
                },
              ]}
            />
          </Card>
          <EventsCard events={p.events} exportName={`${p.personId}-pvc-audit`} showVersions={false} title="PVC audit trail" />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="Person" icon="user" />
            <DetailList
              items={[
                { label: 'Person type', value: p.personType },
                { label: 'Employee', value: p.employeeId ?? '—' },
                { label: 'Franchise', value: p.franchiseName ? `${p.franchiseName} (${p.frId})` : (p.frId ?? '—') },
                { label: 'Master franchise', value: p.masterFrId ?? '—' },
                { label: 'Mobile', value: p.mobile ?? '—' },
                { label: 'Email', value: p.email ?? '—' },
                { label: 'Manager (escalation)', value: p.managerEmployeeId ?? '—' },
                { label: 'PVC mandatory', value: p.pvcMandatory ? 'Yes' : 'No' },
                { label: 'Status', value: exited ? `Exited ${day(p.exitedAt)}${p.exitReason ? ` · ${p.exitReason}` : ''}` : 'Active' },
              ]}
            />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Reminders" icon="bell" description="Delivered → viewed → acknowledged" />
            {p.notifications.length ? (
              <ul className="divide-y divide-line text-body">
                {p.notifications.slice(0, 12).map((n) => (
                  <li key={n.notificationId} className="px-4 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{NOTE_TYPE[n.type] ?? n.type}</span>
                      <PvcPill status={n.status} />
                    </div>
                    <p className="text-xs text-muted">
                      {when(n.sentAt ?? n.scheduledAt)}
                      {n.escalationLevel ? ` · escalated (level ${n.escalationLevel})` : ''}
                      {n.acknowledgedBy ? ` · by ${n.acknowledgedBy}` : ''}
                    </p>
                    {allow('Edit') && !['Acknowledged', 'Cancelled'].includes(n.status) ? (
                      <Button size="sm" variant="brand-outline" icon="check" className="mt-1.5" onClick={() => setAcking(n)}>
                        Record acknowledgement
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-body text-muted">No reminders yet.</p>
            )}
          </Card>
          <Card>
            <CardHeader title="Overrides" icon="key" />
            {p.overrides.length ? (
              <ul className="divide-y divide-line text-body">
                {p.overrides.map((o) => (
                  <li key={o.overrideId} className="px-4 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">
                        {o.kind} · {day(o.startDate)} → {day(o.endDate)}
                      </span>
                      <PvcPill status={o.status} />
                    </div>
                    <p className="text-xs text-muted">{o.reason}</p>
                    <p className="text-xs text-muted">Approved by {o.approvedBy?.name}</p>
                    {can.override && ['Active', 'Scheduled'].includes(o.status) ? (
                      <RevokeButton id={o.overrideId} onDone={() => done('Override revoked')} />
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-3 text-body text-muted">No overrides.</p>
            )}
          </Card>
          {p.sitePvc.length ? (
            <Card>
              <CardHeader title="Site PVC records" icon="atm" description="Per-site register entries linked to this person" />
              <ul className="divide-y divide-line text-body">
                {p.sitePvc.map((s) => (
                  <li key={s.pvcId} className="flex items-center justify-between gap-2 px-4 py-2">
                    <Link to={`/legal/pvc/${enc(s.pvcId)}`} className="text-brand-700 hover:underline">
                      {s.siteId} · {s.pvcId}
                    </Link>
                    <span className="text-xs text-muted">
                      {s.status} · {day(s.expiryDate)}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>
      </div>
      <CertUploadDialog
        open={uploading}
        allowDraft
        title={current ? 'Upload renewal PVC' : 'Upload PVC'}
        description={`${p.name} · the new version is verified, then approved; the current version stays in force until then.`}
        onClose={() => setUploading(false)}
        send={(body) => post(`${PVC_API}/persons/${enc(p.personId)}/certificates`, body)}
        onDone={() => {
          setUploading(false)
          res.reload()
        }}
      />
      <ActionDialog act={act} person={p} maxOverrideDays={pol.data?.maxOverrideDays ?? 90} onClose={() => setAct(null)} onDone={done} />
      <EditPersonDialog
        open={editing}
        person={p}
        onClose={() => setEditing(false)}
        onDone={() => {
          setEditing(false)
          toast.success('Person updated')
          res.reload()
        }}
      />
      <AckDialog
        n={acking}
        onClose={() => setAcking(null)}
        onDone={() => {
          setAcking(null)
          toast.success('Acknowledgement recorded')
          res.reload()
        }}
      />
    </div>
  )
}

function CertCard({ title, cert, footer }: { title: string; cert: Cert; footer: React.ReactNode }) {
  const allow = useCanIn('Legal')
  return (
    <Card>
      <CardHeader
        title={title}
        icon={cert.locked ? 'lock' : 'file'}
        description={cert.certId}
        action={<PvcPill status={cert.displayStatus} />}
      />
      {cert.locked ? (
        <p className="mx-4 mt-1 flex items-center gap-1.5 text-xs font-medium text-ink-soft">
          Certificate locked: dates, number and file cannot change.
        </p>
      ) : null}
      <DetailList
        items={[
          { label: 'Certificate number', value: cert.certificateNumber || '—' },
          { label: 'Issuing authority', value: cert.issuingAuthority || '—' },
          { label: 'Police station', value: cert.policeStation || '—' },
          { label: 'Issue date', value: day(cert.issueDate) },
          { label: 'Expiry date', value: day(cert.expiryDate) },
          { label: 'Days remaining', value: cert.daysRemaining === null ? '—' : daysLabel(cert.daysRemaining) },
          {
            label: 'Verification',
            value: `${cert.verificationStatus}${cert.verified ? ` · ${cert.verified.name}, ${when(cert.verified.at)}` : ''}`,
          },
          {
            label: 'Approval',
            value: `${cert.approvalStatus}${cert.approved ? ` · ${cert.approved.name}, ${when(cert.approved.at)}` : ''}`,
          },
          { label: 'Submitted', value: cert.submitted ? `${cert.submitted.name}, ${when(cert.submitted.at)} (${cert.source})` : '—' },
          cert.rejectionReason ? { label: 'Rejection reason', value: cert.rejectionReason } : null,
          cert.modificationReason
            ? { label: 'Modification', value: `${reasonLabel(cert.modificationCode ?? 'OTHER')}: ${cert.modificationReason}` }
            : null,
          {
            label: 'File',
            value: cert.fileName ? (
              allow('Download') ? (
                <FileButton file={{ fileId: cert.fileId, name: cert.fileName }} label={cert.fileName} />
              ) : (
                cert.fileName
              )
            ) : (
              '—'
            ),
          },
        ].filter(Boolean)}
      />
      {footer}
    </Card>
  )
}

function RevokeButton({ id, onDone }: { id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button size="sm" variant="danger-outline" icon="x" className="mt-1.5" onClick={() => setOpen(true)}>
        Revoke
      </Button>
      <ReasonDialog
        open={open}
        title="Revoke override"
        confirmLabel="Revoke"
        icon="x"
        tone="danger"
        minLength={3}
        closeOnSuccess
        onClose={() => setOpen(false)}
        onConfirm={async (reason) => {
          await post(`${PVC_API}/overrides/${enc(id)}/revoke`, { reason })
          onDone()
        }}
      />
    </>
  )
}

const ACT_META: Record<NonNullable<Act>['kind'], { title: string; button: string; tone: 'primary' | 'danger'; needReason: boolean }> = {
  verify: { title: 'Verify PVC', button: 'Verify', tone: 'primary', needReason: false },
  approve: { title: 'Approve and lock PVC', button: 'Approve and lock', tone: 'primary', needReason: false },
  'reject-verify': { title: 'Reject PVC', button: 'Reject', tone: 'danger', needReason: true },
  'reject-approve': { title: 'Reject PVC at approval', button: 'Reject', tone: 'danger', needReason: true },
  modify: { title: 'Request modification', button: 'Request modification', tone: 'primary', needReason: true },
  exit: { title: 'Mark person exited', button: 'Mark exited', tone: 'danger', needReason: true },
  reactivate: { title: 'Re-activate person', button: 'Re-activate', tone: 'primary', needReason: false },
  override: { title: 'Compliance override', button: 'Grant', tone: 'primary', needReason: true },
  remind: { title: 'Send PVC reminder', button: 'Send reminder', tone: 'primary', needReason: false },
  delete: { title: 'Delete PVC', button: 'Delete', tone: 'danger', needReason: true },
}
function ActionDialog({
  act,
  person,
  maxOverrideDays,
  onClose,
  onDone,
}: {
  act: Act
  person: PersonDetail
  maxOverrideDays: number
  onClose: () => void
  onDone: (msg: string) => void
}) {
  const [code, setCode] = useState<string>('INCORRECT_DETAILS')
  // admin-editable master 'pvcModificationReasons' (stored codes; 'OTHER' locked); fallback = the code list with derived labels
  const reasonOptions = useMasterOptions('pvcModificationReasons', {
    fallback: MODIFICATION_REASONS.map((r) => ({ value: r, label: reasonLabel(r) })),
  }).options
  const [kind, setKind] = useState<'Override' | 'Waiver'>('Override')
  const [endDate, setEndDate] = useState('')
  useEffect(() => {
    if (!act) return
    setEndDate('')
    setKind('Override')
  }, [act])
  if (!act) return null
  const m = ACT_META[act.kind]
  const cert = act.cert
  const submit = async (t: string) => {
    if (act.kind === 'override' && !endDate) throw new Error('Pick the end date')
    const c = cert ? enc(cert.certId) : ''
    const id = enc(person.personId)
    const msg = await (async () => {
      switch (act.kind) {
        case 'verify':
          await post(`${PVC_API}/certificates/${c}/verify`, { decision: 'Verified', remark: t || undefined })
          return 'PVC verified — waiting for final approval'
        case 'reject-verify':
          await post(`${PVC_API}/certificates/${c}/verify`, { decision: 'Rejected', remark: t })
          return 'PVC rejected'
        case 'approve':
          await post(`${PVC_API}/certificates/${c}/approve`, { decision: 'Approved', remark: t || undefined })
          return 'PVC approved and locked'
        case 'reject-approve':
          await post(`${PVC_API}/certificates/${c}/approve`, { decision: 'Rejected', remark: t })
          return 'PVC rejected'
        case 'modify':
          await post(`${PVC_API}/certificates/${c}/request-modification`, { code, remark: t })
          return 'Modification requested — re-upload allowed'
        case 'delete':
          await del(`${PVC_API}/certificates/${c}`, { reason: t })
          return 'PVC deleted'
        case 'exit':
          await post(`${PVC_API}/persons/${id}/exit`, { reason: t })
          return 'Person marked exited — monitoring stopped'
        case 'reactivate':
          await post(`${PVC_API}/persons/${id}/reactivate`, { note: t || undefined })
          return 'Person re-activated'
        case 'override':
          await post(`${PVC_API}/persons/${id}/overrides`, { kind, reason: t, endDate })
          return `${kind} granted until ${day(endDate)}`
        case 'remind':
          await post(`${PVC_API}/persons/${id}/remind`, { note: t || undefined })
          return 'Reminder sent'
      }
    })()
    onDone(msg)
  }
  const label =
    act.kind === 'modify'
      ? 'Remarks'
      : act.kind === 'remind'
        ? 'Note'
        : act.kind === 'override'
          ? 'Reason'
          : m.needReason
            ? 'Reason'
            : 'Remark'
  return (
    <ReasonDialog
      title={m.title}
      description={cert ? `${person.name} · v${cert.versionNo} · ${cert.certificateNumber || cert.certId}` : person.name}
      confirmLabel={m.button}
      tone={m.tone}
      label={label}
      required={m.needReason}
      minLength={act.kind === 'override' ? 10 : 3}
      maxLength={500}
      onClose={onClose}
      onConfirm={submit}
    >
      {act.kind === 'approve' ? (
        <Alert tone="info">
          After approval the certificate is locked: dates, number and file can no longer change, and it cannot be deleted.
        </Alert>
      ) : null}
      {act.kind === 'exit' ? <Alert tone="warning">PVC monitoring, reminders and escalation stop. History is kept.</Alert> : null}
      {act.kind === 'modify' ? (
        <Field label="Reason code" required htmlFor="pa-code">
          <Select id="pa-code" value={code} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setCode(e.target.value)}>
            {reasonOptions.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      {act.kind === 'override' ? (
        <>
          <Field label="Type" htmlFor="pa-kind" hint="Override lifts the operational block; a waiver also counts as compliant (policy).">
            <Select
              id="pa-kind"
              value={kind}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setKind(e.target.value as 'Override' | 'Waiver')}
            >
              <option>Override</option>
              <option>Waiver</option>
            </Select>
          </Field>
          <Field label="Valid until" required htmlFor="pa-end" hint={`Starts today; at most ${maxOverrideDays} days. Ends automatically.`}>
            <Input
              id="pa-end"
              type="date"
              min={istDay()}
              max={istDay(maxOverrideDays)}
              value={endDate}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEndDate(e.target.value)}
            />
          </Field>
        </>
      ) : null}
    </ReasonDialog>
  )
}

function EditPersonDialog({
  open,
  person,
  onClose,
  onDone,
}: {
  open: boolean
  person: PersonDetail
  onClose: () => void
  onDone: () => void
}) {
  const [mobile, setMobile] = useState('')
  const [email, setEmail] = useState('')
  const [manager, setManager] = useState('')
  const [mandatory, setMandatory] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setMobile(person.mobile ?? '')
    setEmail(person.email ?? '')
    setManager(person.managerEmployeeId ?? '')
    setMandatory(person.pvcMandatory)
    setErr(null)
  }, [open, person])
  const submit = async () => {
    setBusy(true)
    setErr(null)
    try {
      await patch(`${PVC_API}/persons/${enc(person.personId)}`, { mobile, email, managerEmployeeId: manager, pvcMandatory: mandatory })
      onDone()
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      size="lg"
      title="Edit person"
      description={person.name}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <FormGrid>
        {err ? <Alert className="col-span-full">{err}</Alert> : null}
        <Field label="Mobile" htmlFor="ep-mob">
          <Input
            id="ep-mob"
            value={mobile}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
        </Field>
        <Field label="Email" htmlFor="ep-mail">
          <Input id="ep-mail" type="email" value={email} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(e.target.value)} />
        </Field>
        <Field
          label="Manager employee ID"
          className="col-span-full"
          htmlFor="ep-mgr"
          hint="Unacknowledged reminders escalate to this manager first, then to compliance"
        >
          <Input
            id="ep-mgr"
            value={manager}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setManager(e.target.value.toUpperCase())}
            placeholder="EMP-003"
          />
        </Field>
        <div className="col-span-full flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-body">
          <span className="font-medium text-ink">PVC mandatory</span>
          <Switch checked={mandatory} onChange={setMandatory} label="PVC mandatory" />
        </div>
      </FormGrid>
    </Modal>
  )
}

function AckDialog({ n, onClose, onDone }: { n: Reminder | null; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setNote('')
    setErr(null)
  }, [n])
  if (!n) return null
  return (
    <Modal
      open
      onClose={busy ? undefined : onClose}
      title="Record acknowledgement"
      description={n.text}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            icon="check"
            loading={busy}
            onClick={async () => {
              if (note.trim().length < 3) return setErr('Say how it was acknowledged (phone, visit …)')
              setBusy(true)
              try {
                await post(`${PVC_API}/notifications/${enc(n.notificationId)}/acknowledge`, { note: note.trim() })
                onDone()
              } catch (e) {
                setErr(errText(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            Record
          </Button>
        </>
      }
    >
      <Field label="How was it acknowledged" required htmlFor="ack-note" error={err ?? undefined}>
        <Textarea id="ack-note" rows={3} value={note} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNote(e.target.value)} />
      </Field>
    </Modal>
  )
}
