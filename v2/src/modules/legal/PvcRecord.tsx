import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { del, get, post } from '@/lib/api'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DetailList, ErrorState, Field, LinkButton, Loading, Modal, PageHeader, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { registerPath, rq } from './data'
import { isPvcLocked } from './PvcList'
import { DeleteDialog, EventsCard, FileButton, StatusPill, ViewOnlyNote, day, enc, errText, istDay, sizeLabel, useLegalAccess, when, type PvcRec } from './shared'

/** One PVC record: details, certificate and history (GET /legal/pvc/:id). */
export default function PvcRecord() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const res = useApi(() => get<PvcRec>(`${registerPath(a.franchisee, 'pvc')}/${enc(id)}`), [id, a.franchisee])
  const [deleting, setDeleting] = useState(false)
  const [modifying, setModifying] = useState(false)
  // useApi keeps the previous record while the next id loads: only show the record the URL asks for.
  const r = res.data && res.data.pvcId === id ? res.data : null
  if (res.error && !r) return <ErrorState title="Could not load this PVC record" message={res.error} onRetry={res.reload} />
  if (!r) return <Loading />
  const back = a.report ? '/legal/pvc?source=report' : '/legal/pvc'
  const expired = !!r.expiryDate && r.expiryDate < istDay()
  const locked = isPvcLocked(r.status)
  const extra = r as PvcRec & { personId?: string; modificationReason?: string }
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Legal documents', to: rq('/legal', a.report) },
          { label: 'Police verification (PVC)', to: back },
        ]}
        title={r.siteId ? `PVC · ${r.siteId}` : r.pvcId}
        meta={<StatusPill status={r.status} />}
        actions={
          <>
            {a.download && r.fileName ? <FileButton file={{ fileId: r.fileId, name: r.fileName }} label="View certificate" /> : null}
            {locked ? <Badge>Locked</Badge> : null}
            {locked && a.approve ? (
              <Button size="sm" variant="secondary" icon="edit" onClick={() => setModifying(true)}>
                Request modification
              </Button>
            ) : null}
            {a.remove && !locked ? (
              <Button size="sm" variant="danger-outline" icon="trash" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            {a.edit && !locked ? (
              <LinkButton to={`/legal/pvc/${enc(r.pvcId)}/edit`} size="sm" variant="edit-outline" icon="edit">
                {r.status === 'Not Generated' ? 'Generate' : 'Edit'}
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      {locked && !a.franchisee ? (
        <Alert tone="info" className="mb-3 shrink-0">
          This PVC is {r.status === 'Expired' ? 'expired' : 'approved'} and locked: it cannot be edited or deleted. A Legal approver can request a modification, which keeps the current version in the history and reopens the record.
        </Alert>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Certificate details" icon="shield" description={r.pvcId} />
          <DetailList
            items={[
              { label: 'Site ID', value: <Link to={rq(`/legal/${enc(r.siteId)}`, a.report)} className="text-brand-700 hover:underline">{r.siteId}</Link> },
              { label: 'ATM ID', value: r.atmId },
              { label: 'Franchise name', value: r.franchiseName },
              { label: 'Mobile number', value: r.mobileNumber },
              { label: 'Email', value: r.email },
              { label: 'Model', value: r.model },
              { label: 'PVC issued', value: day(r.pvcDate) },
              { label: 'Expiry date', value: <span className={expired ? 'font-medium text-danger-700' : undefined}>{day(r.expiryDate)}{expired ? ' · expired' : ''}</span> },
              { label: 'Status', value: <StatusPill status={r.status} /> },
              { label: 'Remark', value: r.remark },
              ...(extra.personId ? [{ label: 'Person PVC record', value: <Link to={`/legal/pvc/persons/${enc(extra.personId)}`} className="text-brand-700 hover:underline">{extra.personId}</Link> }] : []),
              ...(extra.modificationReason ? [{ label: 'Last modification reason', value: extra.modificationReason }] : []),
              { label: 'Created', value: when(r.createdAt) },
              { label: 'Last updated', value: when(r.updatedAt) },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Certificate file" icon="file" />
          <div className="px-4 py-3 text-body">
            {r.fileName ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{r.fileName}</span>
                  <span className="text-xs text-muted">{sizeLabel(r.fileSizeKb)}</span>
                </span>
                {a.download ? <FileButton file={{ fileId: r.fileId, name: r.fileName }} /> : null}
              </div>
            ) : (
              <p className="text-muted">No certificate uploaded yet.</p>
            )}
          </div>
        </Card>
      </div>
      {a.franchisee ? null : (
        <div className="mt-4">
          <EventsCard events={r.events ?? []} exportName={`${r.pvcId}-history`} showVersions={false} />
        </div>
      )}
      <RequestModification
        open={modifying}
        pvcId={r.pvcId}
        onClose={() => setModifying(false)}
        onDone={() => {
          setModifying(false)
          toast.success('Modification requested: the record is open for correction')
          res.reload()
        }}
      />
      <DeleteDialog
        open={deleting}
        what={`the PVC record for ${r.siteId}`}
        onClose={() => setDeleting(false)}
        onDelete={async (reason) => {
          await del(`/legal/pvc/${enc(r.pvcId)}`, { reason })
          toast.success('PVC record deleted')
          navigate(back)
        }}
      />
    </div>
  )
}

/** Unlocks an Active / Expired record (POST /legal/pvc/:id/request-modification): the current values are kept as a version. */
function RequestModification({ open, pvcId, onClose, onDone }: { open: boolean; pvcId: string; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const submit = async () => {
    if (reason.trim().length < 3) return setErr('Give the reason for the modification')
    setBusy(true)
    setErr(null)
    try {
      await post(`/legal/pvc/${enc(pvcId)}/request-modification`, { reason: reason.trim() })
      setReason('')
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
      dismissible={!busy}
      title="Request modification"
      description={pvcId}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Request modification
          </Button>
        </>
      }
    >
      <Field label="Reason" required htmlFor="pvc-mod-reason" error={err ?? undefined}>
        <Textarea id="pvc-mod-reason" rows={3} value={reason} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setReason(e.target.value)} placeholder="For example: wrong expiry date entered" />
      </Field>
    </Modal>
  )
}
