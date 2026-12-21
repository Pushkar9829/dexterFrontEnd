import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { del, get, patch, post } from '@/lib/api'
import { CRISP_SCOPE, Alert, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Field, LinkButton, Loading, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { OTHER_BASE, OTHER_REASON_STATUSES, OTHER_STATUSES, otherStatusLabel } from './OtherList'
import { registerPath, rq } from './data'
import { DeleteDialog, EventsCard, FileButton, StatusPill, ViewOnlyNote, day, enc, errText, sizeLabel, useLegalAccess, when, type FileRef, type OtherRec } from './shared'

/** One other legal document: details, files, verify / return (maker-checker) and history. */
export default function OtherRecord() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const res = useApi(() => get<OtherRec>(`${registerPath(a.franchisee, 'other-docs')}/${enc(id)}`), [id, a.franchisee])
  const [deleting, setDeleting] = useState(false)
  const [decision, setDecision] = useState<'Verified' | 'Action Required' | null>(null)
  const [changing, setChanging] = useState(false)
  // useApi keeps the previous record while the next id loads: only show the record the URL asks for.
  const r = res.data && res.data.otherId === id ? res.data : null
  if (res.error && !r) return <ErrorState title="Could not load this document" message={res.error} onRetry={res.reload} />
  if (!r) return <Loading />
  const back = a.report ? `${OTHER_BASE}?source=report` : OTHER_BASE
  const pending = r.status === 'Pending Review'
  const notice = r.category === 'Legal Notice'
  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Legal documents', to: rq('/legal', a.report) },
          { label: 'Other documents', to: back },
        ]}
        title={r.docTitle}
        meta={<StatusPill status={r.status} />}
        actions={
          <>
            {a.remove ? (
              <Button size="sm" variant="danger-outline" icon="trash" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            {a.edit && r.status !== 'Verified' ? (
              <LinkButton to={`${OTHER_BASE}/${enc(r.otherId)}/edit`} size="sm" variant="edit-outline" icon="edit">
                Edit
              </LinkButton>
            ) : null}
            {a.edit || a.approve ? (
              <Button size="sm" variant="edit-outline" icon="refresh" onClick={() => setChanging(true)}>
                Change status
              </Button>
            ) : null}
            {pending && a.reject ? (
              <Button size="sm" variant="edit-outline" icon="x" onClick={() => setDecision('Action Required')}>
                Return
              </Button>
            ) : null}
            {pending && a.approve ? (
              <Button size="sm" variant="success" icon="check" onClick={() => setDecision('Verified')}>
                Verify
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      {r.status === 'Verified' ? <Alert tone="success" className="mb-3">Verified by {r.verifiedBy ?? '—'} on {day(r.verificationDate)}. Verified documents are locked.</Alert> : null}
      {r.status === 'Action Required' ? <Alert tone="warning" className="mb-3" title="Returned for correction">{r.remark || 'Correct the record; saving sends it back for review.'}</Alert> : null}
      {r.status === 'Expired' ? <Alert className="mb-3">{r.statusChangedBy && !r.statusReason ? `Marked expired by ${r.statusChangedBy} on ${day(r.statusChangedAt)}.` : `This document expired on ${day(r.expiryDate)}.`}</Alert> : null}
      {r.status === 'Archived' ? <Alert tone="info" className="mb-3" title="Archived">{r.statusReason || 'Kept for the record; no longer in use.'}{r.statusChangedBy ? ` · ${r.statusChangedBy}, ${day(r.statusChangedAt)}` : ''}</Alert> : null}
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="Document details" icon="folder" description={r.otherId} />
          <DetailList
            items={[
              { label: 'Category', value: r.category },
              ...(notice
                ? [
                    { label: 'Notice title / subject', value: r.docTitle },
                    { label: 'Notice reference no.', value: r.docRefNumber || '—' },
                    { label: 'Issuing authority', value: r.issuingAuthority },
                    { label: 'Notice type', value: r.noticeType || '—' },
                    { label: 'Notice date', value: day(r.issueDate) },
                    { label: 'Date of receipt', value: r.receivedDate ? day(r.receivedDate) : '—' },
                    { label: 'Reply due date', value: r.replyDueDate ? day(r.replyDueDate) : '—' },
                    { label: 'Expiry / validity date', value: r.expiryDate ? day(r.expiryDate) : '—' },
                  ]
                : [
                    { label: 'Document title', value: r.docTitle },
                    { label: 'Reference number', value: r.docRefNumber },
                    { label: 'Issuing authority', value: r.issuingAuthority },
                    { label: 'Issue date', value: day(r.issueDate) },
                    { label: 'Expiry date', value: day(r.expiryDate) },
                  ]),
              { label: 'ATM ID', value: r.atmId },
              { label: 'Site ID', value: <Link to={rq(`/legal/${enc(r.siteId)}`, a.report)} className="text-brand-700 hover:underline">{r.siteId}</Link> },
              { label: 'FR Name', value: r.franchiseeName },
              { label: 'Mobile number', value: r.mobileNumber },
              { label: 'Model', value: r.model },
              { label: 'Email', value: r.email },
              { label: 'Status', value: <StatusPill status={r.status} /> },
              { label: 'Verified by', value: r.verifiedBy ? `${r.verifiedBy} · ${day(r.verificationDate)}` : null },
              { label: 'Status changed', value: r.statusChangedBy ? `${r.statusChangedBy} · ${when(r.statusChangedAt)}${r.statusReason ? ` · “${r.statusReason}”` : ''}` : null },
              { label: 'Remark', value: r.remark },
              { label: 'Created', value: when(r.createdAt) },
              { label: 'Last updated', value: when(r.updatedAt) },
            ]}
          />
        </Card>
        <Card className="overflow-hidden">
          <CardHeader title="Files" icon="file" description={`${r.documents.length} file${r.documents.length === 1 ? '' : 's'}`} />
          <DataTable
            rows={r.documents}
            rowKey={(d: FileRef) => `${d.fileId ?? ''}${d.name}`}
            minWidth={520}
            empty={<EmptyState icon="file" title="No files attached" />}
            columns={[
              { key: 'n', header: 'File', cell: (d: FileRef) => <span className="block max-w-[24rem] truncate text-ink" title={d.name}>{d.name}</span> },
              { key: 's', header: 'Size', align: 'right', cell: (d: FileRef) => <span className="tabular-nums">{sizeLabel(d.sizeKb)}</span> },
              { key: 'a', header: 'Actions', cell: (d: FileRef) => (a.download ? <FileButton file={d} /> : null) },
            ]}
          />
        </Card>
        {a.franchisee ? null : <EventsCard events={r.events ?? []} exportName={`${r.otherId}-history`} showVersions={false} />}
      </div>
      <DecisionModal
        rec={r}
        decision={decision}
        onClose={() => setDecision(null)}
        onDone={(x) => {
          setDecision(null)
          res.setData({ ...x, events: r.events })
          res.reload()
        }}
      />
      <StatusModal
        rec={r}
        open={changing}
        canVerify={a.approve}
        onClose={() => setChanging(false)}
        onDone={(x) => {
          setChanging(false)
          res.setData({ ...x, events: r.events })
          res.reload()
        }}
      />
      <DeleteDialog
        open={deleting}
        what={`“${r.docTitle}”`}
        onClose={() => setDeleting(false)}
        onDelete={async (reason) => {
          await del(`/legal/other-docs/${enc(r.otherId)}`, { reason })
          toast.success('Document deleted')
          navigate(back)
        }}
      />
    </div>
  )
}

/** POST /legal/other-docs/:id/verify. The person who recorded or last edited it cannot verify (maker-checker). */
function DecisionModal({ rec, decision, onClose, onDone }: { rec: OtherRec; decision: 'Verified' | 'Action Required' | null; onClose: () => void; onDone: (r: OtherRec) => void }) {
  const toast = useToast()
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const verify = decision === 'Verified'
  // Always mounted: start clean each time it opens (a Return remark or error must not carry into Verify).
  useEffect(() => {
    if (!decision) return
    setRemark('')
    setErr(null)
  }, [decision])
  const submit = async () => {
    if (!verify && remark.trim().length < 3) return setErr('Say what needs correcting')
    setBusy(true)
    setErr(null)
    try {
      const r = await post<OtherRec>(`/legal/other-docs/${enc(rec.otherId)}/verify`, { decision, remark: remark.trim() || undefined })
      toast.success(verify ? 'Document verified' : 'Document returned', verify ? 'The record is now locked.' : 'Status set to Action required.')
      setRemark('')
      onDone(r)
    } catch (e) {
      setErr(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!decision}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={verify ? 'Verify document' : 'Return document'}
      description={`${rec.category} · ${rec.docTitle}`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={verify ? 'success' : 'danger'} icon={verify ? 'check' : 'x'} loading={busy} onClick={submit}>
            {verify ? 'Verify' : 'Return'}
          </Button>
        </>
      }
    >
      <Field label="Remark" required={!verify} htmlFor="od-remark" error={err ?? undefined} hint={verify ? 'Optional. Saved on the record.' : 'Shown on the record and in the history.'}>
        <Textarea id="od-remark" rows={3} maxLength={500} value={remark} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setRemark(e.target.value), setErr(null))} />
      </Field>
    </Modal>
  )
}

/**
 * Set the status by hand (PATCH /legal/other-docs/:id { status, statusReason }): Legal Edit or Approve; Verified needs
 * Approve and another person than the one who recorded it; Returned and Archived need a reason. Audited on the server.
 */
function StatusModal({ rec, open, canVerify, onClose, onDone }: { rec: OtherRec; open: boolean; canVerify: boolean; onClose: () => void; onDone: (r: OtherRec) => void }) {
  const toast = useToast()
  const [status, setStatus] = useState(rec.status)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setStatus(rec.status)
    setReason('')
    setErr({})
  }, [open, rec.status])
  const needsReason = OTHER_REASON_STATUSES.includes(status)
  const options = OTHER_STATUSES.filter((s) => s !== 'Verified' || canVerify || rec.status === 'Verified')
  const submit = async () => {
    const e: Record<string, string> = {}
    if (status === rec.status) e.status = 'Choose a different status'
    if (needsReason && reason.trim().length < 3) e.reason = `Give a reason for ${otherStatusLabel(status).toLowerCase()}`
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const r = await patch<OtherRec>(`/legal/other-docs/${enc(rec.otherId)}`, { status, statusReason: reason.trim() || undefined })
      toast.success(`Status set to ${otherStatusLabel(r.status).toLowerCase()}`, 'Recorded in the history.')
      onDone(r)
    } catch (x) {
      setErr({ form: errText(x) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title="Change status"
      description={`${rec.category} · ${rec.docTitle} · now ${otherStatusLabel(rec.status).toLowerCase()}`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={submit}>
            Set status
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        <StatusSelectFields id="os" status={status} reason={reason} onStatus={(v) => (setStatus(v), setErr({}))} onReason={(v) => (setReason(v), setErr({}))} options={options} errors={err} />
        {status === 'Verified' && status !== rec.status ? <p className="text-xs text-muted">Verifying locks the details. The person who recorded or last edited the document cannot verify it.</p> : null}
      </div>
    </Modal>
  )
}

/** Status select + reason (required for Returned / Archived), shared by the record dialog and the edit form. */
export function StatusSelectFields({ id, status, reason, onStatus, onReason, options, errors, current }: { id: string; status: string; reason: string; onStatus: (v: string) => void; onReason: (v: string) => void; options: string[]; errors: Record<string, string>; current?: string }) {
  const changed = current === undefined || status !== current
  return (
    <>
      <Field label="Verification Status" required htmlFor={`${id}-status`} error={errors.status} hint="Past the expiry date a document turns Expired overnight (archived ones stay archived).">
        <Select id={`${id}-status`} value={status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onStatus(e.target.value)}>
          {options.map((s) => (
            <option key={s} value={s}>
              {otherStatusLabel(s)}
            </option>
          ))}
        </Select>
      </Field>
      {changed && OTHER_REASON_STATUSES.includes(status) ? (
        <Field label="Reason" required htmlFor={`${id}-reason`} error={errors.reason} hint="Shown on the record and in the history.">
          <Textarea id={`${id}-reason`} rows={2} maxLength={500} value={reason} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onReason(e.target.value)} />
        </Field>
      ) : null}
    </>
  )
}
