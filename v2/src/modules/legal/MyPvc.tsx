import { useState } from 'react'
import { get, post } from '@/lib/api'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Loading, PageHeader } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { CertUploadDialog, ComplianceBadge, NOTE_TYPE, PvcPill, ackMine, daysLabel, type Cert, type Compliance, type Reminder } from './pvc'
import { FileButton, day, errText, when } from './shared'

type MyPerson = { personId: string; name: string; personType: string; status: string; pvcMandatory: boolean; reuploadAllowed: boolean; franchiseName?: string; compliance: Compliance; certificates?: Cert[] }
type Mine = { policy: { mandatory: boolean; expiringSoonDays: number; acknowledgementRequired: boolean; applicable: boolean }; person: MyPerson | null; team: MyPerson[]; reports: { personId: string; name: string; personType: string; compliance: Compliance }[]; notifications: Reminder[] }

/**
 * My PVC (Workspace): every signed-in staff user sees and uploads their OWN police verification certificate here
 * (GET /my/pvc, POST /my/pvc/upload). No Legal rights are needed; the Legal register stays with the Legal team.
 */
export default function MyPvc() {
  const toast = useToast()
  const res = useApi(() => get<Mine>('/my/pvc'), [])
  const [uploading, setUploading] = useState(false)
  if (res.error && !res.data) return <ErrorState title="Could not load your PVC" message={res.error} onRetry={res.reload} />
  if (!res.data) return <Loading />
  const { person, notifications, reports, policy } = res.data
  const c = person?.compliance
  const certs = person?.certificates ?? []
  const current = certs.find((x) => x.certId === c?.currentPvcId) ?? null
  const inFlight = certs.some((x) => ['Draft', 'Submitted', 'Under verification', 'Verified'].includes(x.status))
  const lockedEarly = !!current && current.status === 'Approved' && !person?.reuploadAllowed && (current.daysRemaining ?? 0) > policy.expiringSoonDays
  const canUpload = !inFlight && !lockedEarly && person?.status !== 'Exited'
  const critical = c && c.daysRemaining !== null && c.daysRemaining >= 0 && c.daysRemaining <= 7
  const ack = async (n: Reminder) => {
    try {
      await ackMine(n.notificationId)
      toast.success('Reminder acknowledged')
      res.reload()
    } catch (e) {
      toast.error('Could not acknowledge', errText(e))
    }
  }
  const open = notifications.filter((n) => !['Acknowledged', 'Cancelled'].includes(n.status))
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="My Police Verification Report (PVC)"
        meta={c ? <ComplianceBadge c={c} /> : null}
        actions={
          canUpload && (person || policy.mandatory) ? (
            <Button size="sm" icon="send" onClick={() => setUploading(true)}>
              {current ? 'Upload new PVC' : 'Upload PVC'}
            </Button>
          ) : null
        }
      />
      {c && c.required && !c.compliant ? (
        <Alert tone="error" title={c.reason === 'PVC_EXPIRED' ? 'Your PVC has expired' : 'PVC compliance required'} className="mb-3">
          {c.message}
          {c.restricted ? ' Some operations (for example new task assignments) are blocked until a valid PVC is approved.' : ''}
        </Alert>
      ) : null}
      {critical ? (
        <Alert tone="warning" title={`Your PVC expires in ${daysLabel(c!.daysRemaining)}`} className="mb-3">
          Renewal is mandatory. Please obtain and upload your new PVC.
        </Alert>
      ) : null}
      {inFlight ? <Alert tone="info" className="mb-3">Your new PVC is with the Legal team for verification and approval.</Alert> : null}
      {lockedEarly ? <Alert tone="info" className="mb-3">Your approved PVC is locked. You can upload the renewal from {policy.expiringSoonDays} days before expiry.</Alert> : null}
      {!person ? (
        <Card>
          <EmptyState
            icon="shield"
            title="No PVC on record"
            description={policy.mandatory && policy.applicable ? 'A police verification certificate is mandatory for your role. Upload it here; the Legal team verifies it.' : 'Upload your police verification certificate if your manager asked for it.'}
            action={policy.mandatory ? <Button size="sm" icon="send" onClick={() => setUploading(true)}>Upload PVC</Button> : null}
          />
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <CardHeader title="PVC compliance" icon="shield" />
              <DetailList
                items={[
                  { label: 'PVC requirement', value: c!.required ? 'Mandatory' : 'Not mandatory' },
                  { label: 'Compliance status', value: <ComplianceBadge c={c!} /> },
                  { label: 'Status', value: <PvcPill status={c!.status} /> },
                  { label: 'Certificate number', value: current?.certificateNumber || '—' },
                  { label: 'Issue date', value: day(current?.issueDate) },
                  { label: 'Expiry date', value: day(c!.expiryDate) },
                  { label: 'Days remaining', value: c!.daysRemaining === null ? '—' : c!.daysRemaining < 0 ? `Expired ${daysLabel(c!.daysRemaining)}` : daysLabel(c!.daysRemaining) },
                  { label: 'Verification', value: current ? `${current.verificationStatus === 'Verified' ? '✓ ' : ''}${current.verificationStatus}` : '—' },
                  { label: 'Approval', value: current ? `${current.approvalStatus === 'Approved' ? '✓ ' : ''}${current.approvalStatus}` : '—' },
                  { label: 'Certificate', value: current?.locked ? 'Locked' : '—' },
                ]}
              />
              {current?.fileName ? (
                <div className="border-t border-line px-4 py-3">
                  <FileButton file={{ fileId: current.fileId, name: current.fileName }} label="View certificate" />
                </div>
              ) : null}
            </Card>
            <Card className="overflow-hidden">
              <CardHeader title="My certificates" icon="history" />
              <DataTable
                rows={certs}
                rowKey={(x: Cert) => x.certId}
                minWidth={560}
                empty={<EmptyState icon="file" title="No certificates yet" />}
                columns={[
                  { key: 'v', header: 'Version', cell: (x: Cert) => `v${x.versionNo}` },
                  { key: 'n', header: 'Certificate', cell: (x: Cert) => x.certificateNumber || '—' },
                  { key: 'd', header: 'Valid', cell: (x: Cert) => <span className="text-xs whitespace-nowrap">{day(x.issueDate)} → {day(x.expiryDate)}</span> },
                  { key: 's', header: 'Status', cell: (x: Cert) => <PvcPill status={x.displayStatus} /> },
                  { key: 'r', header: 'Note', cell: (x: Cert) => <span className="text-xs text-muted">{x.rejectionReason || x.modificationReason || ''}</span> },
                ]}
              />
            </Card>
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            <Card>
              <CardHeader title="PVC reminders" icon="bell" description={policy.acknowledgementRequired ? 'Please acknowledge each reminder' : undefined} />
              {notifications.length ? (
                <ul className="divide-y divide-line text-[13px]">
                  {notifications.map((n) => (
                    <li key={n.notificationId} className="px-4 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink">{NOTE_TYPE[n.type] ?? n.type}</span>
                        <PvcPill status={n.status} />
                      </div>
                      <p className="text-xs text-muted">{n.text}</p>
                      <p className="text-[11px] text-subtle">{when(n.sentAt ?? n.scheduledAt)}</p>
                      {open.includes(n) ? (
                        <Button size="sm" variant="secondary" icon="check" className="mt-1" onClick={() => ack(n)}>
                          Acknowledge
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-[13px] text-muted">No reminders.</p>
              )}
            </Card>
            {reports.length ? (
              <Card>
                <CardHeader title="My team's PVC" icon="users" />
                <ul className="divide-y divide-line text-[13px]">
                  {reports.map((r) => (
                    <li key={r.personId} className="flex items-center justify-between gap-2 px-4 py-2">
                      <span>
                        <span className="block text-ink">{r.name}</span>
                        <span className="text-xs text-muted">{r.compliance.status}{r.compliance.expiryDate ? ` · ${day(r.compliance.expiryDate)}` : ''}</span>
                      </span>
                      <ComplianceBadge c={r.compliance} />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        </div>
      )}
      <CertUploadDialog
        open={uploading}
        title={current ? 'Upload new PVC' : 'Upload PVC'}
        description="The Legal team verifies it, then management approves it. Your current PVC stays in force until then."
        onClose={() => setUploading(false)}
        send={(body) => post('/my/pvc/upload', body)}
        onDone={() => {
          setUploading(false)
          res.reload()
        }}
      />
      {person?.status === 'Exited' ? <Badge className="mt-3">Exited</Badge> : null}
    </div>
  )
}
