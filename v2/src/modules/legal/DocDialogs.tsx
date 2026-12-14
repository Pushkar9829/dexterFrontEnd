// Dialogs for sequence documents: upload signed copy, share original, share revision, review, courier.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { patch, post } from '@/lib/api'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import {
  COURIER_DIRECTIONS, COURIER_STATUSES, DOC_KINDS, DOC_META, FilePicker, SiteDetailsPanel, SitePicker, day, enc, errText, istDay, pendingUpload, uploadLegal,
  type CourierEntry, type DocKind, type LegalDoc, type SiteInfo,
} from './shared'

/** client 13.12.2026: agreement e-sign link status. */
const LINK_STATUS = ['Link Pending at WLAO End', 'Link Shared', 'E-Sign Pending at FR End', 'E-Sign Pending at WLAO End', 'Both E-Signs Completed – Upload Pending', 'Completed Done']
const val = (e: { target: { value: string } }) => e.target.value
/** Drop one field's error (and the form-level one) once the user changes that field. */
const dropErr = (k: string) => (e: Record<string, string>) => {
  if (!e[k] && !e.form) return e
  const { [k]: _, form: __, ...rest } = e
  return rest
}

/** Document types offered by "Upload signed copy" (client 13.12.2026): LOI, Affidavit, Franchise / MF / SMF agreement,
 * KYC, PVC, Cheques and Notice. Bank mandate and "Other legal document" are no longer offered here (other documents have
 * their own register). MF / SMF agreements and notices are recorded in the other-documents register under that category. */
export type UploadChoice = DocKind | 'CHQ' | 'MFA' | 'SMFA' | 'NOT' | 'OTH'
const OTHER_CHOICE: Partial<Record<UploadChoice, string>> = { MFA: 'MF Agreement', SMFA: 'SMF Agreement', NOT: 'Legal Notice' }
const UPLOAD_CHOICES: { key: UploadChoice; label: string }[] = [
  { key: 'LOI', label: 'Letter of Intent (LOI)' },
  { key: 'AFF', label: 'Affidavit' },
  { key: 'AGR', label: 'Franchise Agreement' },
  { key: 'MFA', label: 'MF Agreement' },
  { key: 'SMFA', label: 'SMF Agreement' },
  { key: 'KYC', label: 'KYC documents' },
  { key: 'PVC', label: 'Police Verification Certificate (PVC)' },
  { key: 'CHQ', label: 'Cheques' },
  { key: 'NOT', label: 'Notice' },
]
/** client 13.12.2026: shown when uploading an affidavit. */
function AffidavitCaution() {
  return (
    <Alert tone="warning" title="महत्वपूर्ण सावधानी (Important Caution)">
      <ul className="mt-1 space-y-1.5 text-[13px]">
        <li>शपथ-पत्र (Affidavit): ₹100 के स्टाम्प पेपर पर नोटरी करवाएं।<br />Get the Affidavit notarized on a ₹100 stamp paper.</li>
        <li>फ़ोटो एवं आधार कार्ड: इसके साथ एक रंगीन पासपोर्ट साइज़ फ़ोटो और आधार कार्ड की फ़ोटोकॉपी संलग्न करें।<br />Attach one colour passport-size photograph and a photocopy of your Aadhaar Card.</li>
        <li>दस्तावेज़ अपलोड करने से पहले अपने Dexter India Representative से पहले बात कर लें।<br />Before uploading the documents, please speak with your Dexter India Representative.</li>
        <li>महत्वपूर्ण निर्देश: किसी भी प्रकार की गलती होने पर दस्तावेज़ दोबारा तैयार करवाने होंगे।<br />In case of any errors, the documents will have to be prepared again.</li>
      </ul>
    </Alert>
  )
}

/**
 * Upload a signed document from the workspace. Sequence documents (LOI, Affidavit, Agreement, KYC, PVC, Bank mandate)
 * go to POST /legal/docs/upload → Under Review (the server checks Site Master, the LOI → Affidavit → Agreement → KYC → PVC
 * order and the approval lock). Per type, as in Sumit's forms:
 *  - LOI / Affidavit / KYC / Bank mandate: site (franchise details auto-filled), file, remarks
 *  - Agreement: + Link status
 *  - PVC: + PVC issuance date and expiry date (also saved to the PVC register, POST /legal/pvc)
 *  - Other legal document: category, title, reference no., issuing authority, issue / expiry date, files (POST /legal/other-docs)
 *  - Cheques: opens the full Cheques form for the site (many courier / POD fields)
 */
export function UploadSignedModal({ open, onClose, onDone, kind: fixedKind, siteRef: fixedSite, initialKind }: { open: boolean; onClose: () => void; onDone: (d: LegalDoc) => void; kind?: DocKind; siteRef?: string; initialKind?: UploadChoice }) {
  const toast = useToast()
  const navigate = useNavigate()
  const start = (initialKind === 'OTH' || initialKind === 'BNK' ? 'LOI' : initialKind) ?? 'LOI'
  const [choice, setChoice] = useState<UploadChoice>(fixedKind ?? start)
  const [site, setSite] = useState(fixedSite ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  const [linkStatus, setLinkStatus] = useState('Link Shared')
  const [pvcDate, setPvcDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [other, setOther] = useState({ category: '', docTitle: '', docRefNumber: '', issuingAuthority: '', issueDate: '', expiryDate: '' })
  const [files, setFiles] = useState<File[]>([])
  const [remarks, setRemarks] = useState('')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setChoice(fixedKind ?? start)
    setSite(fixedSite ?? '')
    setFiles([])
    setRemarks('')
    setErr({})
    setLinkStatus('Link Shared')
    setPvcDate('')
    setExpiryDate('')
    setOther({ category: '', docTitle: '', docRefNumber: '', issuingAuthority: '', issueDate: '', expiryDate: '' })
  }, [open, fixedKind, fixedSite, start])
  const otherCat = OTHER_CHOICE[choice]
  const isOther = !!otherCat
  const isSeq = choice !== 'CHQ' && !isOther
  const kind = (isSeq ? choice : 'LOI') as DocKind
  const m = DOC_META[kind]
  const fileLabel = isOther ? `Upload ${UPLOAD_CHOICES.find((c) => c.key === choice)?.label ?? 'document'} file` : choice === 'PVC' ? 'Police verification certificate' : `Upload ${m.short} file`
  const setO = (k: keyof typeof other) => (e: { target: { value: string } }) => (setOther((x) => ({ ...x, [k]: val(e) })), setErr(dropErr(k)))
  const submit = async () => {
    const e: Record<string, string> = {}
    if (!site.trim()) e.site = 'Enter a Site ID or ATM ID'
    else if (!resolved) e.site = 'This site is not in Site Master'
    if (choice === 'CHQ') {
      setErr(e)
      if (Object.keys(e).length || !resolved) return
      onClose()
      navigate(`/legal/cheques/new?site=${enc(resolved.siteId)}`)
      return
    }
    if (!files[0]) e.file = isOther ? 'Choose the file (PDF, JPG or PNG)' : `Choose the signed ${choice === 'PVC' ? 'PVC' : m.short} (PDF, JPG or PNG)`
    if (choice === 'AGR' && !linkStatus) e.link = 'Choose the link status'
    if (choice === 'PVC') {
      if (!pvcDate) e.pvcDate = 'Enter the PVC issuance date'
      if (!expiryDate) e.expiryDate = 'Enter the expiry date'
      else if (pvcDate && expiryDate < pvcDate) e.expiryDate = 'Expiry must be after the issuance date'
    }
    if (isOther) {
      if (other.issueDate && other.expiryDate && other.expiryDate < other.issueDate) e.otherExpiry = 'Expiry must be after the issue date'
    }
    setErr(e)
    if (Object.keys(e).length || !resolved) return
    setBusy(true)
    try {
      if (isOther) {
        const uploaded = []
        for (const file of files) uploaded.push(await uploadLegal(file, { entity: 'LegalOtherDoc', ref: resolved.siteId }))
        const saved = await post<{ otherId: string }>('/legal/other-docs', {
          siteId: resolved.siteId,
          franchiseeName: resolved.franchiseName || undefined,
          mobileNumber: (resolved.contact?.phone ?? '').replace(/[^\d+]/g, '').slice(-15),
          model: resolved.model ?? '',
          email: resolved.contact?.email ?? '',
          category: otherCat,
          docTitle: other.docTitle.trim() || UPLOAD_CHOICES.find((c) => c.key === choice)?.label || otherCat,
          docRefNumber: other.docRefNumber.trim(),
          issuingAuthority: other.issuingAuthority.trim(),
          issueDate: other.issueDate,
          expiryDate: other.expiryDate,
          documents: uploaded.map((d) => ({ fileId: d.fileId, name: d.name, sizeKb: Math.max(0, Math.round(d.sizeKb || 0)), type: d.type || 'application/pdf' })),
          remark: remarks.trim(),
        })
        toast.success('Document recorded', 'It waits for verification by another person.')
        onClose()
        navigate(`/legal/other-documents/${enc(saved.otherId)}`)
        return
      }
      const f = await uploadLegal(files[0]!, { entity: 'LegalDocument', ref: `${kind}:${resolved.siteId}` })
      const d = await post<LegalDoc>('/legal/docs/upload', {
        siteId: resolved.siteId,
        kind,
        fileId: f.fileId,
        fileName: f.name,
        fileSizeKb: f.sizeKb,
        remarks: [remarks.trim(), choice === 'PVC' ? `PVC ${pvcDate} → ${expiryDate}` : ''].filter(Boolean).join(' · ') || undefined,
        linkStatus: kind === 'AGR' ? linkStatus : undefined,
      })
      if (choice === 'PVC') {
        // Keep the PVC register (issuance / expiry, reminders) in step with the signed copy.
        await post('/legal/pvc', {
          siteId: resolved.siteId,
          franchiseName: resolved.franchiseName || undefined,
          mobileNumber: (resolved.contact?.phone ?? '').replace(/[^\d+]/g, '').slice(-15),
          model: resolved.model ?? '',
          email: resolved.contact?.email ?? '',
          pvcDate,
          expiryDate,
          remark: remarks.trim(),
          fileId: f.fileId,
          fileName: f.name,
          fileSizeKb: f.sizeKb,
          status: 'Active',
        }).catch((x) => toast.error('PVC register not updated', errText(x)))
      }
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
      size="2xl"
      title="Upload signed copy"
      description={choice === 'CHQ' ? 'Cheques have their own form (courier, POD and handover details). Pick the site and continue.' : isOther ? 'Recorded as Pending review. A different person verifies it.' : 'The document goes to Under review. A different person approves or rejects it.'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={choice === 'CHQ' ? 'arrowRight' : 'send'} loading={busy} onClick={submit}>
            {choice === 'CHQ' ? 'Continue to cheque form' : isOther ? 'Record document' : 'Upload for review'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        {/* client 13.12.2026: document type and site side by side; no Site/LOI number. */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Document type" required htmlFor="up-kind">
            <Select id="up-kind" value={choice} disabled={!!fixedKind} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setChoice(val(e) as UploadChoice), setErr({}))}>
              {(UPLOAD_CHOICES.some((c) => c.key === choice) ? UPLOAD_CHOICES : [{ key: choice, label: DOC_META[choice as DocKind]?.title ?? choice }, ...UPLOAD_CHOICES]).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <SitePicker id="up-site" label="Site ID" value={site} onChange={(x) => (setSite(x), setErr(dropErr('site')))} onResolved={setResolved} error={err.site} disabled={!!fixedSite} />
        </div>
        {resolved ? <SiteDetailsPanel site={resolved} /> : null}
        {choice === 'AFF' ? <AffidavitCaution /> : null}
        {choice === 'AGR' ? (
          <Field label="Link status" required htmlFor="up-link" error={err.link}>
            <Select id="up-link" value={linkStatus} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLinkStatus(val(e))}>
              {LINK_STATUS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
        ) : null}
        {choice === 'PVC' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="PVC issuance date" required htmlFor="up-pvc-date" error={err.pvcDate}>
              <Input id="up-pvc-date" type="date" value={pvcDate} max={istDay()} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setPvcDate(val(e)), setErr(dropErr('pvcDate')))} />
            </Field>
            <Field label="Expiry date" required htmlFor="up-pvc-exp" error={err.expiryDate}>
              <Input id="up-pvc-exp" type="date" value={expiryDate} min={pvcDate || undefined} onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setExpiryDate(val(e)), setErr(dropErr('expiryDate')))} />
            </Field>
          </div>
        ) : null}
        {isOther ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Document title" htmlFor="up-oth-title" hint={`Leave empty for "${UPLOAD_CHOICES.find((c) => c.key === choice)?.label}".`}>
              <Input id="up-oth-title" value={other.docTitle} maxLength={120} onChange={setO('docTitle')} />
            </Field>
            <Field label="Reference number" htmlFor="up-oth-ref">
              <Input id="up-oth-ref" value={other.docRefNumber} maxLength={60} onChange={setO('docRefNumber')} />
            </Field>
            <Field label="Issuing Authority" htmlFor="up-oth-auth">
              <Input id="up-oth-auth" value={other.issuingAuthority} maxLength={120} onChange={setO('issuingAuthority')} />
            </Field>
            <Field label="Issue date" htmlFor="up-oth-iss">
              <Input id="up-oth-iss" type="date" value={other.issueDate} onChange={setO('issueDate')} />
            </Field>
            <Field label="Expiry date" htmlFor="up-oth-exp" error={err.otherExpiry}>
              <Input id="up-oth-exp" type="date" value={other.expiryDate} min={other.issueDate || undefined} onChange={setO('expiryDate')} />
            </Field>
          </div>
        ) : null}
        {choice !== 'CHQ' ? (
          <>
            <FilePicker id="up-file" label={fileLabel} required multiple={isOther} files={files} onFiles={(x) => (setFiles(x), setErr(dropErr('file')))} error={err.file} />
            <Field label="Remarks" htmlFor="up-remarks" hint="Optional.">
              <Textarea id="up-remarks" rows={2} maxLength={500} value={remarks} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(val(e))} />
            </Field>
          </>
        ) : null}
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
        <Field label="Instructions to franchisee" required htmlFor="sh-ins" error={err.instructions}>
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
        <Field label="Instructions to franchisee" required htmlFor="rv-ins" error={err.instructions}>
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
