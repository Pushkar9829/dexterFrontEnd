// Dialogs for sequence documents: upload signed copy, share original, share revision, review, courier.
import { useEffect, useState } from 'react'
import { patch, post } from '@/lib/api'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import {
  COURIER_DIRECTIONS, COURIER_STATUSES, DOC_KINDS, DOC_META, FilePicker, SitePicker, day, enc, errText, istDay, pendingUpload, uploadLegal,
  type CourierEntry, type DocKind, type LegalDoc, type SiteInfo,
} from './shared'

const LINK_STATUS = ['Shared', 'Not generated', 'Pending', 'Signature Pending']
const val = (e: { target: { value: string } }) => e.target.value
/** Drop one field's error (and the form-level one) once the user changes that field. */
const dropErr = (k: string) => (e: Record<string, string>) => {
  if (!e[k] && !e.form) return e
  const { [k]: _, form: __, ...rest } = e
  return rest
}

/**
 * Upload a signed document from the workspace (POST /legal/docs/upload) → Under Review.
 * Replaces the current Add LOI / Add affidavit / Add agreement forms; the server checks Site Master,
 * the LOI → Affidavit → Agreement → KYC → PVC order and the approval lock.
 */
export function UploadSignedModal({ open, onClose, onDone, kind: fixedKind, siteRef: fixedSite, initialKind }: { open: boolean; onClose: () => void; onDone: (d: LegalDoc) => void; kind?: DocKind; siteRef?: string; initialKind?: DocKind }) {
  const toast = useToast()
  const [kind, setKind] = useState<DocKind>(fixedKind ?? initialKind ?? 'LOI')
  const [site, setSite] = useState(fixedSite ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  const [siteLoi, setSiteLoi] = useState('')
  const [linkStatus, setLinkStatus] = useState('Shared')
  const [files, setFiles] = useState<File[]>([])
  const [remarks, setRemarks] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setKind(fixedKind ?? initialKind ?? 'LOI')
    setSite(fixedSite ?? '')
    setFiles([])
    setRemarks('')
    setErr({})
    setSiteLoi('')
    setLinkStatus('Shared')
  }, [open, fixedKind, fixedSite, initialKind])
  const m = DOC_META[kind]
  const submit = async () => {
    const e: Record<string, string> = {}
    if (!site.trim()) e.site = 'Enter a Site ID or ATM ID'
    else if (!resolved) e.site = 'This site is not in Site Master'
    if (!files[0]) e.file = `Choose the signed ${m.short} (PDF, JPG or PNG)`
    if (kind === 'AGR' && !linkStatus) e.link = 'Choose the link status'
    setErr(e)
    if (Object.keys(e).length || !resolved) return
    setBusy(true)
    try {
      const f = await uploadLegal(files[0], { entity: 'LegalDocument', ref: `${kind}:${resolved.siteId}` })
      const d = await post<LegalDoc>('/legal/docs/upload', {
        siteId: resolved.siteId,
        kind,
        fileId: f.fileId,
        fileName: f.name,
        fileSizeKb: f.sizeKb,
        siteLoi: siteLoi.trim() || undefined,
        remarks: remarks.trim() || undefined,
        linkStatus: kind === 'AGR' ? linkStatus : undefined,
      })
      toast.success(`${m.short} uploaded`, 'Sent to Legal for verification.')
      onDone(d)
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
      size="lg"
      title="Upload signed copy"
      description="The document goes to Under review. A different person approves or rejects it."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Upload for review
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        <Field label="Document" required htmlFor="up-kind">
          <Select id="up-kind" value={kind} disabled={!!fixedKind} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setKind(val(e) as DocKind)}>
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOC_META[k].title}
              </option>
            ))}
          </Select>
        </Field>
        <SitePicker id="up-site" value={site} onChange={(x) => (setSite(x), setErr(dropErr('site')))} onResolved={setResolved} error={err.site} disabled={!!fixedSite} details />
        {!fixedSite ? (
          <Field label="Site/LOI number" htmlFor="up-loi" hint={resolved ? `Leave empty for LOI-${resolved.siteId}.` : 'Optional.'}>
            <Input id="up-loi" value={siteLoi} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSiteLoi(val(e))} maxLength={60} />
          </Field>
        ) : null}
        {kind === 'AGR' ? (
          <Field label="Link status" required htmlFor="up-link" error={err.link}>
            <Select id="up-link" value={linkStatus} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLinkStatus(val(e))}>
              {LINK_STATUS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
        ) : null}
        <FilePicker id="up-file" label={`Signed ${m.short}`} required files={files} onFiles={(x) => (setFiles(x), setErr(dropErr('file')))} error={err.file} />
        <Field label="Remarks" htmlFor="up-remarks" hint="Optional. Saved on the upload event.">
          <Textarea id="up-remarks" rows={2} maxLength={500} value={remarks} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(val(e))} />
        </Field>
      </div>
    </Modal>
  )
}

/** Share an original for signature (POST /legal/docs) → Action Required; the franchisee is notified. */
export function ShareOriginalModal({ open, onClose, onDone, siteRef: fixedSite, kind: fixedKind }: { open: boolean; onClose: () => void; onDone: (d: LegalDoc) => void; siteRef?: string; kind?: DocKind }) {
  const toast = useToast()
  const [kind, setKind] = useState<DocKind>(fixedKind ?? 'LOI')
  const [site, setSite] = useState(fixedSite ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  const [instructions, setInstructions] = useState('')
  const [due, setDue] = useState(istDay(7))
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const m = DOC_META[kind]
  useEffect(() => {
    if (!open) return
    setKind(fixedKind ?? 'LOI')
    setSite(fixedSite ?? '')
    setInstructions('')
    setDue(istDay(7))
    setFiles([])
    setErr({})
  }, [open, fixedKind, fixedSite])
  const submit = async () => {
    const e: Record<string, string> = {}
    if (!site.trim()) e.site = 'Enter a Site ID or ATM ID'
    else if (!resolved) e.site = 'This site is not in Site Master'
    if (instructions.trim().length < 3) e.instructions = 'Tell the franchisee what to sign and upload'
    if (!due || due < istDay()) e.due = 'Due date must be today or later'
    setErr(e)
    if (Object.keys(e).length || !resolved) return
    setBusy(true)
    try {
      const f = files[0] ? await uploadLegal(files[0], { entity: 'LegalDocument', ref: `${kind}:${resolved.siteId}` }) : undefined
      const d = await post<LegalDoc>('/legal/docs', { siteId: resolved.siteId, kind, instructions: instructions.trim(), dueDate: due, fileId: f?.fileId, fileName: f?.name })
      toast.success(`${m.short} shared`, `The franchisee is asked to sign and upload it by ${day(due)}.`)
      onDone(d)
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
      size="lg"
      title="Share original for signature"
      description="Creates v1.0 of the document with status Action required and notifies the franchisee app users."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Share original
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        <Field label="Document" required htmlFor="sh-kind">
          <Select id="sh-kind" value={kind} disabled={!!fixedKind} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setKind(val(e) as DocKind)}>
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOC_META[k].title}
              </option>
            ))}
          </Select>
        </Field>
        <SitePicker id="sh-site" value={site} onChange={(x) => (setSite(x), setErr(dropErr('site')))} onResolved={setResolved} error={err.site} disabled={!!fixedSite} details />
        <Field label="Instructions to the franchisee" required htmlFor="sh-ins" error={err.instructions}>
          <Textarea id="sh-ins" rows={3} maxLength={1000} value={instructions} placeholder={`Download, sign every page of the ${m.short} and upload all ${m.pages} pages as one clear PDF.`} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setInstructions(val(e)), setErr(dropErr('instructions')))} />
        </Field>
        <Field label="Signed copy due" required htmlFor="sh-due" error={err.due}>
          <Input id="sh-due" type="date" min={istDay()} value={due} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setDue(val(e)), setErr(dropErr('due')))} />
        </Field>
        <FilePicker id="sh-file" label="Original file" files={files} onFiles={setFiles} hint="Optional. PDF, JPG or PNG, up to 10 MB." />
      </div>
    </Modal>
  )
}

const REVISION_REASONS = ['Signed upload rejected', 'Commercial terms revised', 'Clause correction requested by legal', 'Signatory details changed', 'Original corrected during review']

/** Share a revised original (POST /legal/docs/:id/revision): supersedes the current version, unlocks, Action Required. */
export function ShareRevisionModal({ doc, open, onClose, onDone }: { doc: LegalDoc; open: boolean; onClose: () => void; onDone: (d: LegalDoc) => void }) {
  const toast = useToast()
  const m = DOC_META[doc.kind]
  const next = `v${(Number(doc.version.replace(/^v/, '')) || 1) + 1}.0`
  const rejected = doc.uploads.some((u) => u.version === doc.version && u.decision === 'Rejected')
  // A signed copy is waiting for review: sharing a revision supersedes it (never decided) and cancels its review task.
  const underReview = doc.status === 'Under Review'
  const waiting = underReview ? pendingUpload(doc) : undefined
  const [confirmed, setConfirmed] = useState(false)
  const [reason, setReason] = useState('')
  const [instructions, setInstructions] = useState('')
  const [due, setDue] = useState(istDay(5))
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setReason(rejected ? REVISION_REASONS[0] : '')
    setInstructions(`Download ${next}, sign every page and upload all ${m.pages} pages as one clear PDF.`)
    setDue(istDay(5))
    setFiles([])
    setErr({})
    setConfirmed(false)
  }, [open, rejected, next, m.pages])
  const submit = async () => {
    const e: Record<string, string> = {}
    if (!reason) e.reason = 'Choose why the original is being revised'
    if (instructions.trim().length < 15) e.instructions = 'Add clear instructions for the franchisee'
    if (!due || due < istDay()) e.due = 'Due date must be today or later'
    if (underReview && !confirmed) e.confirm = 'Confirm that the signed copy under review will be superseded'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const f = files[0] ? await uploadLegal(files[0], { entity: 'LegalDocument', ref: doc.docId }) : undefined
      const d = await post<LegalDoc>(`/legal/docs/${enc(doc.docId)}/revision`, { instructions: instructions.trim(), dueDate: due, reason, fileId: f?.fileId, fileName: f?.name })
      toast.success(`${m.short} ${d.version} shared`, underReview ? `${doc.version} and the signed copy under review are superseded.` : `${doc.version} is superseded.`)
      onDone(d)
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
      size="lg"
      title="Share revised original"
      description={`${m.title} · creates ${next} and supersedes ${doc.version}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Share {next}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        {doc.status === 'Approved' ? <Alert tone="warning">This document is approved. Sharing a revision unlocks it and sets it back to Action required.</Alert> : null}
        {underReview ? (
          <Alert tone="warning" title="A signed copy is under review">
            {waiting ? `${waiting.file} (uploaded ${day(waiting.uploadedAt)}${waiting.by ? ` by ${waiting.by}` : ''})` : 'The signed copy'} will not be reviewed: it is marked Superseded with your reason, its review task is cancelled, and the franchisee signs {next} instead. Both steps are recorded in the history.
          </Alert>
        ) : null}
        <Field label="Reason for revision" required htmlFor="rv-reason" error={err.reason}>
          <Select id="rv-reason" value={reason} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setReason(val(e)), setErr(dropErr('reason')))}>
            <option value="">Choose a reason</option>
            {REVISION_REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
        <Field label="Instructions to the franchisee" required htmlFor="rv-ins" error={err.instructions}>
          <Textarea id="rv-ins" rows={3} maxLength={1000} value={instructions} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setInstructions(val(e)), setErr(dropErr('instructions')))} />
        </Field>
        <Field label="Signed copy due" required htmlFor="rv-due" error={err.due}>
          <Input id="rv-due" type="date" min={istDay()} value={due} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setDue(val(e)), setErr(dropErr('due')))} />
        </Field>
        <FilePicker id="rv-file" label="Revised original" files={files} onFiles={setFiles} hint="Optional. PDF, JPG or PNG, up to 10 MB." />
        <p className="text-xs text-muted">The previous original stays read-only and is marked superseded.</p>
        {underReview ? (
          <Field error={err.confirm}>
            <label className="flex items-start gap-2 text-[13px] text-ink">
              <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => (setConfirmed(e.target.checked), setErr(dropErr('confirm')))} />
              <span>Supersede the signed copy under review and share {next}</span>
            </label>
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}

/** Approve or reject the pending signed upload (POST /legal/docs/:id/review; the uploader cannot review). */
export function ReviewModal({ doc, decision, onClose, onDone, signatory }: { doc: LegalDoc; decision: 'Approved' | 'Rejected' | null; onClose: () => void; onDone: (d: LegalDoc) => void; signatory?: string }) {
  const toast = useToast()
  const m = DOC_META[doc.kind]
  const up = pendingUpload(doc)
  const [reason, setReason] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setReason('')
    setErr(null)
  }, [decision])
  const submit = async () => {
    if (decision === 'Rejected' && reason.trim().length < 10) return setErr('Give the franchisee a clear reason (at least 10 characters)')
    setBusy(true)
    setErr(null)
    try {
      const d = await post<LegalDoc>(`/legal/docs/${enc(doc.docId)}/review`, { decision, reason: reason.trim() || undefined })
      toast.success(decision === 'Approved' ? `${m.short} ${doc.version} approved` : `${m.short} ${doc.version} rejected`, decision === 'Approved' ? 'The document is now locked.' : 'Status set to Resubmission required.')
      onDone(d)
    } catch (x) {
      setErr(errText(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!decision && !!up}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={decision === 'Approved' ? 'Approve signed upload' : 'Reject signed upload'}
      description={`${m.title} · ${doc.version} · ${up?.file ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {decision === 'Approved' ? (
            <Button variant="success" icon="check" loading={busy} onClick={submit}>
              Approve
            </Button>
          ) : (
            <Button variant="danger" icon="x" loading={busy} onClick={submit}>
              Reject upload
            </Button>
          )}
        </>
      }
    >
      {decision === 'Approved' ? (
        <>
          <p>
            Confirm that every page is signed by the authorised signatory{signatory ? ` (${signatory})` : ''}
            {doc.kind === 'AGR' ? ' and the firm stamp is present' : ''}. The status changes to Approved and the document is locked.
          </p>
          {err ? <Alert className="mt-3">{err}</Alert> : null}
        </>
      ) : (
        <Field label="Reason (shared with the franchisee)" required htmlFor="rj-reason" error={err ?? undefined} hint="The status changes to Resubmission required. The reason stays on the audit event.">
          <Textarea
            id="rj-reason"
            rows={4}
            maxLength={500}
            placeholder={doc.kind === 'AGR' ? 'e.g. Firm stamp missing on page 8. Upload the complete signed PDF.' : 'e.g. Scan is not legible. Upload a clearer copy.'}
            value={reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(val(e)), setErr(null))}
          />
        </Field>
      )}
    </Modal>
  )
}

/** Record an originals courier dispatch (POST /legal/docs/:id/couriers). */
export function CourierAddModal({ doc, open, onClose, onDone }: { doc: LegalDoc; open: boolean; onClose: () => void; onDone: (d: LegalDoc) => void }) {
  const toast = useToast()
  const [direction, setDirection] = useState<string>(COURIER_DIRECTIONS[0])
  const [courier, setCourier] = useState('')
  const [awb, setAwb] = useState('')
  const [dispatchedAt, setDispatchedAt] = useState(istDay())
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setDirection(COURIER_DIRECTIONS[0])
    setCourier('')
    setAwb('')
    setDispatchedAt(istDay())
    setRemark('')
    setErr({})
  }, [open])
  const submit = async () => {
    const e: Record<string, string> = {}
    if (courier.trim().length < 2) e.courier = 'Enter the courier company'
    if (awb.trim().length < 3) e.awb = 'Enter the AWB / tracking number'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const d = await post<LegalDoc>(`/legal/docs/${enc(doc.docId)}/couriers`, { direction, courier: courier.trim(), awb: awb.trim(), dispatchedAt: dispatchedAt || undefined, remark: remark.trim() || undefined })
      toast.success('Dispatch recorded', `${courier.trim()} AWB ${awb.trim()}`)
      onDone(d)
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
      title="Record courier dispatch"
      description={`Physical originals of ${DOC_META[doc.kind].short} ${doc.version}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="truck" loading={busy} onClick={submit}>
            Record dispatch
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        <Field label="Direction" required htmlFor="cr-dir">
          <Select id="cr-dir" value={direction} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDirection(val(e))}>
            {COURIER_DIRECTIONS.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Courier company" required htmlFor="cr-co" error={err.courier}>
            <Input id="cr-co" maxLength={60} value={courier} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setCourier(val(e)), setErr(dropErr('courier')))} />
          </Field>
          <Field label="AWB number" required htmlFor="cr-awb" error={err.awb}>
            <Input id="cr-awb" maxLength={40} value={awb} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setAwb(val(e)), setErr(dropErr('awb')))} />
          </Field>
        </div>
        <Field label="Dispatched on" htmlFor="cr-at">
          <Input id="cr-at" type="date" max={istDay()} value={dispatchedAt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDispatchedAt(val(e))} />
        </Field>
        <Field label="Remark" htmlFor="cr-rm">
          <Textarea id="cr-rm" rows={2} maxLength={300} value={remark} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(val(e))} />
        </Field>
      </div>
    </Modal>
  )
}

/** Update a courier entry's status (PATCH /legal/docs/:id/couriers/:courierId). */
export function CourierUpdateModal({ doc, entry, onClose, onDone }: { doc: LegalDoc; entry: CourierEntry | null; onClose: () => void; onDone: (d: LegalDoc) => void }) {
  const toast = useToast()
  const [status, setStatus] = useState<string>('In Transit')
  const [deliveredAt, setDeliveredAt] = useState(istDay())
  const [receivedBy, setReceivedBy] = useState('')
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!entry) return
    setStatus(entry.status === 'Dispatched' ? 'In Transit' : entry.status)
    setDeliveredAt(istDay())
    setReceivedBy(entry.receivedBy ?? '')
    setRemark('')
    setErr(null)
  }, [entry])
  const submit = async () => {
    if (!entry) return
    setBusy(true)
    setErr(null)
    try {
      const d = await patch<LegalDoc>(`/legal/docs/${enc(doc.docId)}/couriers/${enc(entry.courierId)}`, {
        status,
        deliveredAt: status === 'Delivered' ? deliveredAt || undefined : undefined,
        receivedBy: receivedBy.trim() || undefined,
        remark: remark.trim() || undefined,
      })
      toast.success('Courier updated', `${entry.courier} AWB ${entry.awb}: ${status.toLowerCase()}`)
      onDone(d)
    } catch (x) {
      setErr(errText(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={!!entry}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title="Update courier status"
      description={entry ? `${entry.direction} · ${entry.courier} AWB ${entry.awb}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err ? <Alert>{err}</Alert> : null}
        <Field label="Status" required htmlFor="cu-st">
          <Select id="cu-st" value={status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(val(e))}>
            {COURIER_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        {status === 'Delivered' ? (
          <Field label="Delivered on" htmlFor="cu-at">
            <Input id="cu-at" type="date" max={istDay()} value={deliveredAt} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDeliveredAt(val(e))} />
          </Field>
        ) : null}
        <Field label="Received by" htmlFor="cu-by">
          <Input id="cu-by" maxLength={100} value={receivedBy} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setReceivedBy(val(e))} />
        </Field>
        <Field label="Remark" htmlFor="cu-rm">
          <Textarea id="cu-rm" rows={2} maxLength={300} value={remark} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(val(e))} />
        </Field>
      </div>
    </Modal>
  )
}


/**
 * Franchise user: submit the signed copy of their own document (POST /my/legal/docs/:docId/upload, same call as the
 * current app's submitSignedUpload) → Under Review; the legal team then approves or rejects it.
 */
export function MyUploadModal({ doc, open, onClose, onDone }: { doc: LegalDoc; open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const m = DOC_META[doc.kind]
  useEffect(() => {
    if (!open) return
    setFiles([])
    setErr(null)
  }, [open])
  const submit = async () => {
    if (!files[0]) return setErr(`Choose the signed ${m.short} (PDF, JPG or PNG)`)
    setBusy(true)
    setErr(null)
    try {
      const f = await uploadLegal(files[0], { entity: 'LegalDocument', ref: doc.docId })
      await post(`/my/legal/docs/${enc(doc.docId)}/upload`, { fileId: f.fileId, name: f.name, sizeKb: f.sizeKb })
      toast.success(`${m.short} submitted`, 'The legal team will review it.')
      onDone()
    } catch (x) {
      setErr(errText(x))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={`Submit signed ${m.short}`}
      description={`${doc.siteId} · ${doc.version}${doc.dueDate ? ` · due ${day(doc.dueDate)}` : ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Submit for review
          </Button>
        </>
      }
    >
      <FilePicker id="my-up-file" label={`Signed ${m.short}`} required files={files} onFiles={(x) => (setFiles(x), setErr(null))} error={err ?? undefined} />
    </Modal>
  )
}
