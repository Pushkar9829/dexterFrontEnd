// Dialogs for sequence documents: upload signed copy, share original, share revision, review, courier.
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import { Alert, Button, Field, FormGrid, Input, Modal, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import {
  COURIER_DIRECTIONS,
  COURIER_STATUSES,
  DOC_KINDS,
  DOC_META,
  FilePicker,
  SiteDetailsPanel,
  SitePicker,
  day,
  enc,
  errText,
  istDay,
  pendingUpload,
  uploadLegal,
  type CourierEntry,
  type DocKind,
  type LegalDoc,
  type SiteInfo,
} from './shared'
import { PVC_API, type Person } from './pvc'

/** client 13.12.2026: agreement e-sign link status. */
/** Fallback of the admin-editable 'legalLinkStatuses' master (stored only in the upload note; keep labels ≤ 40 chars). */
const LINK_STATUS = [
  'Link Pending at WLAO End',
  'Link Shared',
  'E-Sign Pending at FR End',
  'E-Sign Pending at WLAO End',
  'Both E-Signs Completed – Upload Pending',
  'Completed Done',
]
const val = (e: { target: { value: string } }) => e.target.value
/** Drop one field's error (and the form-level one) once the user changes that field. */
const dropErr = (k: string) => (e: Record<string, string>) => {
  if (!e[k] && !e.form) return e
  const { [k]: _, form: __, ...rest } = e
  return rest
}

/** Document types offered by "Upload signed copy" (client 13–14.12.2026): LOI, Affidavit, Franchise / MF / SMF agreement,
 * PVC, Cheques and Notice. KYC, Bank mandate and "Other legal document" are not offered here. MF / SMF agreements follow
 * the Franchise Agreement procedure (own document kinds MFA / SMFA); notices go to the other-documents register. */
export type UploadChoice = DocKind | 'CHQ' | 'NOT' | 'OTH'
const AGREEMENTS: UploadChoice[] = ['AGR', 'MFA', 'SMFA']
/** client 14.12.2026: notice fields. */
/** Fallback of the admin-editable 'noticeTypes' master. */
const NOTICE_TYPES = ['Legal Notice', 'Demand Notice', 'Show Cause Notice', 'Termination Notice', 'Other']
/** client 14.12.2026: PVC "Type" — Franchise uses the site; the others are picked from the PVC person register. */
const PVC_TYPES: { key: string; label: string }[] = [
  { key: 'FR', label: 'Franchise' },
  { key: 'MF', label: 'MF' },
  { key: 'SMF', label: 'SMF' },
  { key: 'Employee', label: 'Employee' },
  { key: 'Vendor', label: 'Vendor' },
]
const UPLOAD_CHOICES: { key: UploadChoice; label: string }[] = [
  { key: 'LOI', label: 'Letter of Intent (LOI)' },
  { key: 'AFF', label: 'Affidavit' },
  { key: 'AGR', label: 'Franchise Agreement' },
  { key: 'MFA', label: 'MF Agreement' },
  { key: 'SMFA', label: 'SMF Agreement' },
  { key: 'PVC', label: 'Police Verification Certificate (PVC)' },
  { key: 'CHQ', label: 'Cheques' },
  { key: 'NOT', label: 'Notice' },
]
const NOTICE_EMPTY = {
  docTitle: '',
  docRefNumber: '',
  issuingAuthority: '',
  noticeType: '',
  issueDate: '',
  receivedDate: '',
  replyDueDate: '',
  expiryDate: '',
}
/** The chosen person's details (PVC of an MF / SMF / Employee / Vendor) in place of the site boxes. */
function PersonPanel({ p }: { p: Person }) {
  const rows: [string, string | undefined][] = [
    ['Person ID', p.personId],
    ['Name', p.name],
    ['Type', p.personType],
    ['Mobile', p.mobile],
    ['Email', p.email],
    ['Employee ID', p.employeeId],
    ['Franchise', p.franchiseName],
  ]
  return (
    <div className="grid gap-x-4 gap-y-2 rounded-lg border border-line bg-sunken/50 p-3 text-body sm:grid-cols-3">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <div className="text-caption uppercase tracking-wide text-muted">{k}</div>
            <div className="text-ink">{v}</div>
          </div>
        ))}
    </div>
  )
}
/** client 13.12.2026: shown when uploading an affidavit. */
function AffidavitCaution() {
  return (
    <Alert tone="warning" title="महत्वपूर्ण सावधानी (Important Caution)">
      <ul className="mt-1 space-y-1.5 text-body">
        <li>
          शपथ-पत्र (Affidavit): ₹100 के स्टाम्प पेपर पर नोटरी करवाएं।
          <br />
          Get the Affidavit notarized on a ₹100 stamp paper.
        </li>
        <li>
          फ़ोटो एवं आधार कार्ड: इसके साथ एक रंगीन पासपोर्ट साइज़ फ़ोटो और आधार कार्ड की फ़ोटोकॉपी संलग्न करें।
          <br />
          Attach one colour passport-size photograph and a photocopy of your Aadhaar Card.
        </li>
        <li>
          दस्तावेज़ अपलोड करने से पहले अपने Dexter India Representative से पहले बात कर लें।
          <br />
          Before uploading the documents, please speak with your Dexter India Representative.
        </li>
        <li>
          महत्वपूर्ण निर्देश: किसी भी प्रकार की गलती होने पर दस्तावेज़ दोबारा तैयार करवाने होंगे।
          <br />
          In case of any errors, the documents will have to be prepared again.
        </li>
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
export function UploadSignedModal({
  open,
  onClose,
  onDone,
  kind: fixedKind,
  siteRef: fixedSite,
  initialKind,
}: {
  open: boolean
  onClose: () => void
  onDone: (d: LegalDoc) => void
  kind?: DocKind
  siteRef?: string
  initialKind?: UploadChoice
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const linkOptions = useMasterOptions('legalLinkStatuses', { fallback: LINK_STATUS }).options
  const noticeOptions = useMasterOptions('noticeTypes', { fallback: NOTICE_TYPES }).options
  const start = (initialKind === 'OTH' || initialKind === 'BNK' || initialKind === 'KYC' ? 'LOI' : initialKind) ?? 'LOI'
  const [choice, setChoice] = useState<UploadChoice>(fixedKind ?? start)
  const [site, setSite] = useState(fixedSite ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  const [linkStatus, setLinkStatus] = useState('Link Shared')
  const [pvcDate, setPvcDate] = useState('')
  const [expiryDate, setExpiryDate] = useState('')
  const [other, setOther] = useState({ ...NOTICE_EMPTY })
  const [pvcType, setPvcType] = useState('FR')
  const [personId, setPersonId] = useState('')
  const [persons, setPersons] = useState<Person[] | null>(null)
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
    setOther({ ...NOTICE_EMPTY })
    setPvcType('FR')
    setPersonId('')
  }, [open, fixedKind, fixedSite, start])
  const isOther = choice === 'NOT'
  const isSeq = choice !== 'CHQ' && !isOther
  const kind = (isSeq ? choice : 'LOI') as DocKind
  const m = DOC_META[kind]
  /** PVC of an MF / SMF / Employee / Vendor: no site, the person comes from the PVC person register. */
  const personPvc = choice === 'PVC' && pvcType !== 'FR'
  const person = persons?.find((x) => x.personId === personId) ?? null
  useEffect(() => {
    if (!open || !personPvc) return
    let live = true
    setPersons(null)
    get<{ items: Person[] }>(`${PVC_API}/persons?personType=${enc(pvcType)}&status=Active`)
      .then((r) => live && setPersons(r.items))
      .catch(() => live && setPersons([]))
    return () => {
      live = false
    }
  }, [open, personPvc, pvcType])
  const fileLabel = isOther ? 'Upload notice file' : choice === 'PVC' ? 'Police verification certificate' : `Upload ${m.short} file`
  const setO = (k: keyof typeof other) => (e: { target: { value: string } }) => (
    setOther((x) => ({ ...x, [k]: val(e) })),
    setErr(dropErr(k))
  )
  const submit = async () => {
    const e: Record<string, string> = {}
    if (personPvc) {
      if (!personId) e.person = `Choose the ${pvcType} from the PVC person register`
    } else if (!site.trim()) e.site = 'Enter a Site ID or ATM ID'
    else if (!resolved) e.site = 'This site is not in Site Master'
    if (choice === 'CHQ') {
      setErr(e)
      if (Object.keys(e).length || !resolved) return
      onClose()
      navigate(`/legal/cheques/new?site=${enc(resolved.siteId)}`)
      return
    }
    if (!files[0])
      e.file = isOther
        ? 'Choose the notice file (PDF, JPG or PNG)'
        : `Choose the signed ${choice === 'PVC' ? 'PVC' : m.short} (PDF, JPG or PNG)`
    if (AGREEMENTS.includes(choice) && !linkStatus) e.link = 'Choose the link status'
    if (choice === 'PVC') {
      if (!pvcDate) e.pvcDate = 'Enter the PVC issuance date'
      if (!expiryDate) e.expiryDate = 'Enter the expiry date'
      else if (pvcDate && expiryDate < pvcDate) e.expiryDate = 'Expiry must be after the issuance date'
    }
    if (isOther) {
      if (!other.docTitle.trim()) e.docTitle = 'Enter the notice title or subject'
      if (!other.issuingAuthority.trim()) e.issuingAuthority = 'Enter the issuing authority'
      if (!other.noticeType) e.noticeType = 'Choose the notice type'
      if (!other.issueDate) e.issueDate = 'Enter the notice date'
      if (other.issueDate && other.receivedDate && other.receivedDate < other.issueDate)
        e.receivedDate = 'Receipt must be on or after the notice date'
      if (other.issueDate && other.expiryDate && other.expiryDate < other.issueDate) e.otherExpiry = 'Expiry must be after the notice date'
    }
    setErr(e)
    if (Object.keys(e).length) return
    if (personPvc) {
      if (!person) return
      setBusy(true)
      try {
        const f = await uploadLegal(files[0]!, { entity: 'LegalPvc', ref: person.personId })
        const saved = await post<{ pvcId: string }>('/legal/pvc', {
          personId: person.personId,
          type: pvcType,
          franchiseName: person.name,
          mobileNumber: (person.mobile ?? '').replace(/[^\d+]/g, '').slice(-15),
          email: person.email ?? '',
          pvcDate,
          expiryDate,
          remark: remarks.trim(),
          fileId: f.fileId,
          fileName: f.name,
          fileSizeKb: f.sizeKb,
          status: 'Active',
        })
        toast.success('PVC recorded', `${person.name} (${pvcType}) added to the PVC register.`)
        onClose()
        navigate(`/legal/pvc/${enc(saved.pvcId)}`)
      } catch (x) {
        setErr({ form: errText(x) })
      } finally {
        setBusy(false)
      }
      return
    }
    if (!resolved) return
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
          category: 'Legal Notice',
          docTitle: other.docTitle.trim(),
          docRefNumber: other.docRefNumber.trim(),
          issuingAuthority: other.issuingAuthority.trim(),
          noticeType: other.noticeType,
          issueDate: other.issueDate,
          receivedDate: other.receivedDate || undefined,
          replyDueDate: other.replyDueDate || undefined,
          expiryDate: other.expiryDate,
          documents: uploaded.map((d) => ({
            fileId: d.fileId,
            name: d.name,
            sizeKb: Math.max(0, Math.round(d.sizeKb || 0)),
            type: d.type || 'application/pdf',
          })),
          remark: remarks.trim(),
        })
        toast.success('Notice recorded', 'It waits for verification by another person.')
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
        linkStatus: AGREEMENTS.includes(kind) ? linkStatus : undefined,
      })
      if (choice === 'PVC') {
        // Keep the PVC register (issuance / expiry, reminders) in step with the signed copy.
        await post('/legal/pvc', {
          siteId: resolved.siteId,
          franchiseName: resolved.franchiseName || undefined,
          mobileNumber: (resolved.contact?.phone ?? '').replace(/[^\d+]/g, '').slice(-15),
          model: resolved.model ?? '',
          email: resolved.contact?.email ?? '',
          type: 'FR',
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
      size="lg"
      title="Upload signed copy"
      description={
        choice === 'CHQ'
          ? 'Cheques have their own form (courier, POD and handover details). Pick the site and continue.'
          : isOther
            ? 'Recorded as Pending review. A different person verifies it.'
            : 'The document goes to Under review. A different person approves or rejects it.'
      }
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon={choice === 'CHQ' ? 'arrowRight' : 'send'} loading={busy} onClick={submit}>
            {choice === 'CHQ' ? 'Continue to cheque form' : isOther ? 'Record notice' : personPvc ? 'Record PVC' : 'Upload for review'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        {/* client 13.12.2026: document type and site side by side; no Site/LOI number. 14.12: PVC asks the Type first. */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Document type" required htmlFor="up-kind">
            <Select
              id="up-kind"
              value={choice}
              disabled={!!fixedKind}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setChoice(val(e) as UploadChoice), setErr({}))}
            >
              {(UPLOAD_CHOICES.some((c) => c.key === choice)
                ? UPLOAD_CHOICES
                : [{ key: choice, label: DOC_META[choice as DocKind]?.title ?? choice }, ...UPLOAD_CHOICES]
              ).map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          {choice === 'PVC' ? (
            <Field label="Type" required htmlFor="up-pvc-type">
              <Select
                id="up-pvc-type"
                value={pvcType}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setPvcType(val(e)), setPersonId(''), setErr({}))}
              >
                {PVC_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          {personPvc ? (
            <Field
              label={`${PVC_TYPES.find((t) => t.key === pvcType)?.label} (PVC person register)`}
              required
              htmlFor="up-person"
              error={err.person}
              hint={persons && !persons.length ? `No active ${pvcType} in the PVC person register. Add the person there first.` : undefined}
            >
              <Select
                id="up-person"
                value={personId}
                disabled={!persons}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setPersonId(val(e)), setErr(dropErr('person')))}
              >
                <option value="">{persons ? 'Choose a person' : 'Loading…'}</option>
                {(persons ?? []).map((x) => (
                  <option key={x.personId} value={x.personId}>
                    {x.name} · {x.personId}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <SitePicker
              id="up-site"
              label="Site ID"
              value={site}
              onChange={(x) => (setSite(x), setErr(dropErr('site')))}
              onResolved={setResolved}
              error={err.site}
              disabled={!!fixedSite}
            />
          )}
        </div>
        {!personPvc && resolved ? <SiteDetailsPanel site={resolved} /> : null}
        {personPvc && person ? <PersonPanel p={person} /> : null}
        {choice === 'AFF' ? <AffidavitCaution /> : null}
        {AGREEMENTS.includes(choice) ? (
          <Field label="Link status" required htmlFor="up-link" error={err.link}>
            <Select id="up-link" value={linkStatus} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setLinkStatus(val(e))}>
              {linkOptions.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {choice === 'PVC' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="PVC issuance date" required htmlFor="up-pvc-date" error={err.pvcDate}>
              <Input
                id="up-pvc-date"
                type="date"
                value={pvcDate}
                max={istDay()}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setPvcDate(val(e)), setErr(dropErr('pvcDate')))}
              />
            </Field>
            <Field label="Expiry date" required htmlFor="up-pvc-exp" error={err.expiryDate}>
              <Input
                id="up-pvc-exp"
                type="date"
                value={expiryDate}
                min={pvcDate || undefined}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setExpiryDate(val(e)), setErr(dropErr('expiryDate')))}
              />
            </Field>
          </div>
        ) : null}
        {isOther ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Notice title / subject" required htmlFor="up-not-title" error={err.docTitle}>
              <Input id="up-not-title" value={other.docTitle} maxLength={120} onChange={setO('docTitle')} />
            </Field>
            <Field label="Notice reference no." htmlFor="up-not-ref" hint="Optional.">
              <Input id="up-not-ref" value={other.docRefNumber} maxLength={60} onChange={setO('docRefNumber')} />
            </Field>
            <Field label="Issuing authority" required htmlFor="up-not-auth" error={err.issuingAuthority}>
              <Input id="up-not-auth" value={other.issuingAuthority} maxLength={120} onChange={setO('issuingAuthority')} />
            </Field>
            <Field label="Notice type" required htmlFor="up-not-type" error={err.noticeType}>
              <Select id="up-not-type" value={other.noticeType} onChange={setO('noticeType')}>
                <option value="">Choose</option>
                {noticeOptions.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Notice date" required htmlFor="up-not-date" error={err.issueDate}>
              <Input id="up-not-date" type="date" value={other.issueDate} max={istDay()} onChange={setO('issueDate')} />
            </Field>
            <Field label="Date of receipt" htmlFor="up-not-rcv" error={err.receivedDate} hint="Optional.">
              <Input
                id="up-not-rcv"
                type="date"
                value={other.receivedDate}
                min={other.issueDate || undefined}
                onChange={setO('receivedDate')}
              />
            </Field>
            <Field label="Reply due date" htmlFor="up-not-due" hint="Optional.">
              <Input
                id="up-not-due"
                type="date"
                value={other.replyDueDate}
                min={other.issueDate || undefined}
                onChange={setO('replyDueDate')}
              />
            </Field>
            <Field label="Expiry / validity date" htmlFor="up-not-exp" error={err.otherExpiry} hint="Optional.">
              <Input
                id="up-not-exp"
                type="date"
                value={other.expiryDate}
                min={other.issueDate || undefined}
                onChange={setO('expiryDate')}
              />
            </Field>
          </div>
        ) : null}
        {choice !== 'CHQ' ? (
          <>
            <FilePicker
              id="up-file"
              label={fileLabel}
              required
              multiple={isOther}
              files={files}
              onFiles={(x) => (setFiles(x), setErr(dropErr('file')))}
              error={err.file}
            />
            <Field label={isOther ? 'Remarks / description' : 'Remarks'} htmlFor="up-remarks" hint="Optional.">
              <Textarea
                id="up-remarks"
                rows={2}
                maxLength={500}
                value={remarks}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemarks(val(e))}
              />
            </Field>
          </>
        ) : null}
      </div>
    </Modal>
  )
}

/** Share an original for signature (POST /legal/docs) → Action Required; the franchisee is notified. */
export function ShareOriginalModal({
  open,
  onClose,
  onDone,
  siteRef: fixedSite,
  kind: fixedKind,
}: {
  open: boolean
  onClose: () => void
  onDone: (d: LegalDoc) => void
  siteRef?: string
  kind?: DocKind
}) {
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
      const d = await post<LegalDoc>('/legal/docs', {
        siteId: resolved.siteId,
        kind,
        instructions: instructions.trim(),
        dueDate: due,
        fileId: f?.fileId,
        fileName: f?.name,
      })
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
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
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
          <Select
            id="sh-kind"
            value={kind}
            disabled={!!fixedKind}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setKind(val(e) as DocKind)}
          >
            {DOC_KINDS.map((k) => (
              <option key={k} value={k}>
                {DOC_META[k].title}
              </option>
            ))}
          </Select>
        </Field>
        <SitePicker
          id="sh-site"
          value={site}
          onChange={(x) => (setSite(x), setErr(dropErr('site')))}
          onResolved={setResolved}
          error={err.site}
          disabled={!!fixedSite}
          details
        />
        <Field label="Instructions to franchisee" required htmlFor="sh-ins" error={err.instructions}>
          <Textarea
            id="sh-ins"
            rows={3}
            maxLength={1000}
            value={instructions}
            placeholder={`Download, sign every page of the ${m.short} and upload all ${m.pages} pages as one clear PDF.`}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setInstructions(val(e)), setErr(dropErr('instructions')))}
          />
        </Field>
        <Field label="Signed copy due" required htmlFor="sh-due" error={err.due}>
          <Input
            id="sh-due"
            type="date"
            min={istDay()}
            value={due}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setDue(val(e)), setErr(dropErr('due')))}
          />
        </Field>
        <FilePicker id="sh-file" label="Original file" files={files} onFiles={setFiles} hint="Optional. PDF, JPG or PNG, up to 10 MB." />
      </div>
    </Modal>
  )
}

/** 'Signed upload rejected' is locked in the 'legalRevisionReasons' master: pre-selected when the upload was rejected. */
const REJECTED_REASON = 'Signed upload rejected'
/** Fallback of the admin-editable 'legalRevisionReasons' master. */
const REVISION_REASONS = [
  'Signed upload rejected',
  'Commercial terms revised',
  'Clause correction requested by legal',
  'Signatory details changed',
  'Original corrected during review',
]

/** Share a revised original (POST /legal/docs/:id/revision): supersedes the current version, unlocks, Action Required. */
export function ShareRevisionModal({
  doc,
  open,
  onClose,
  onDone,
}: {
  doc: LegalDoc
  open: boolean
  onClose: () => void
  onDone: (d: LegalDoc) => void
}) {
  const toast = useToast()
  const reasonOptions = useMasterOptions('legalRevisionReasons', { fallback: REVISION_REASONS }).options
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
    setReason(rejected ? REJECTED_REASON : '')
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
      const d = await post<LegalDoc>(`/legal/docs/${enc(doc.docId)}/revision`, {
        instructions: instructions.trim(),
        dueDate: due,
        reason,
        fileId: f?.fileId,
        fileName: f?.name,
      })
      toast.success(
        `${m.short} ${d.version} shared`,
        underReview ? `${doc.version} and the signed copy under review are superseded.` : `${doc.version} is superseded.`,
      )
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
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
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
        {doc.status === 'Approved' ? (
          <Alert tone="warning">This document is approved. Sharing a revision unlocks it and sets it back to Action required.</Alert>
        ) : null}
        {underReview ? (
          <Alert tone="warning" title="A signed copy is under review">
            {waiting ? `${waiting.file} (uploaded ${day(waiting.uploadedAt)}${waiting.by ? ` by ${waiting.by}` : ''})` : 'The signed copy'}{' '}
            will not be reviewed: it is marked Superseded with your reason, its review task is cancelled, and the franchisee signs {next}{' '}
            instead. Both steps are recorded in the history.
          </Alert>
        ) : null}
        <Field label="Reason for revision" required htmlFor="rv-reason" error={err.reason}>
          <Select
            id="rv-reason"
            value={reason}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setReason(val(e)), setErr(dropErr('reason')))}
          >
            <option value="">Choose a reason</option>
            {reasonOptions.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Instructions to franchisee" required htmlFor="rv-ins" error={err.instructions}>
          <Textarea
            id="rv-ins"
            rows={3}
            maxLength={1000}
            value={instructions}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setInstructions(val(e)), setErr(dropErr('instructions')))}
          />
        </Field>
        <Field label="Signed copy due" required htmlFor="rv-due" error={err.due}>
          <Input
            id="rv-due"
            type="date"
            min={istDay()}
            value={due}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setDue(val(e)), setErr(dropErr('due')))}
          />
        </Field>
        <FilePicker id="rv-file" label="Revised original" files={files} onFiles={setFiles} hint="Optional. PDF, JPG or PNG, up to 10 MB." />
        <p className="text-xs text-muted">The previous original stays read-only and is marked superseded.</p>
        {underReview ? (
          <Field error={err.confirm}>
            <label className="flex items-start gap-2 text-body text-ink">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={confirmed}
                onChange={(e) => (setConfirmed(e.target.checked), setErr(dropErr('confirm')))}
              />
              <span>Supersede the signed copy under review and share {next}</span>
            </label>
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}

/** Approve or reject the pending signed upload (POST /legal/docs/:id/review; the uploader cannot review). */
export function ReviewModal({
  doc,
  decision,
  onClose,
  onDone,
  signatory,
}: {
  doc: LegalDoc
  decision: 'Approved' | 'Rejected' | null
  onClose: () => void
  onDone: (d: LegalDoc) => void
  signatory?: string
}) {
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
      toast.success(
        decision === 'Approved' ? `${m.short} ${doc.version} approved` : `${m.short} ${doc.version} rejected`,
        decision === 'Approved' ? 'The document is now locked.' : 'Status set to Resubmission required.',
      )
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
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          {decision === 'Approved' ? (
            <Button icon="check" loading={busy} onClick={submit}>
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
        <Field
          label="Reason (shared with the franchisee)"
          required
          htmlFor="rj-reason"
          error={err ?? undefined}
          hint="The status changes to Resubmission required. The reason stays on the audit event."
        >
          <Textarea
            id="rj-reason"
            rows={4}
            maxLength={500}
            placeholder={
              doc.kind === 'AGR'
                ? 'e.g. Firm stamp missing on page 8. Upload the complete signed PDF.'
                : 'e.g. Scan is not legible. Upload a clearer copy.'
            }
            value={reason}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(val(e)), setErr(null))}
          />
        </Field>
      )}
    </Modal>
  )
}

/** Record an originals courier dispatch (POST /legal/docs/:id/couriers). */
export function CourierAddModal({
  doc,
  open,
  onClose,
  onDone,
}: {
  doc: LegalDoc
  open: boolean
  onClose: () => void
  onDone: (d: LegalDoc) => void
}) {
  const toast = useToast()
  // admin-editable masters: directions ('legalCourierDirections'; To / From Franchise locked) and courier companies (dak 'couriers', suggestions)
  const directions = useMasterOptions('legalCourierDirections', { fallback: COURIER_DIRECTIONS }).options
  const couriers = useMasterOptions('couriers').options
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
      const d = await post<LegalDoc>(`/legal/docs/${enc(doc.docId)}/couriers`, {
        direction,
        courier: courier.trim(),
        awb: awb.trim(),
        dispatchedAt: dispatchedAt || undefined,
        remark: remark.trim() || undefined,
      })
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
      size="lg"
      title="Record courier dispatch"
      description={`Physical originals of ${DOC_META[doc.kind].short} ${doc.version}`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="truck" loading={busy} onClick={submit}>
            Record dispatch
          </Button>
        </>
      }
    >
      <FormGrid>
        {err.form ? <Alert className="col-span-full">{err.form}</Alert> : null}
        <Field label="Direction" required htmlFor="cr-dir">
          <Select id="cr-dir" value={direction} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setDirection(val(e))}>
            {directions.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Courier company" required htmlFor="cr-co" error={err.courier}>
          <Input
            id="cr-co"
            maxLength={60}
            list="cr-co-list"
            autoComplete="off"
            value={courier}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setCourier(val(e)), setErr(dropErr('courier')))}
          />
          <datalist id="cr-co-list">
            {couriers.map((c) => (
              <option key={c.value} value={c.value} />
            ))}
          </datalist>
        </Field>
        <Field label="AWB number" required htmlFor="cr-awb" error={err.awb}>
          <Input
            id="cr-awb"
            maxLength={40}
            value={awb}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setAwb(val(e)), setErr(dropErr('awb')))}
          />
        </Field>
        <Field label="Dispatched on" htmlFor="cr-at">
          <Input
            id="cr-at"
            type="date"
            max={istDay()}
            value={dispatchedAt}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDispatchedAt(val(e))}
          />
        </Field>
        <Field label="Remark" className="col-span-full" htmlFor="cr-rm">
          <Textarea
            id="cr-rm"
            rows={2}
            maxLength={300}
            value={remark}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(val(e))}
          />
        </Field>
      </FormGrid>
    </Modal>
  )
}

/** Update a courier entry's status (PATCH /legal/docs/:id/couriers/:courierId). */
export function CourierUpdateModal({
  doc,
  entry,
  onClose,
  onDone,
}: {
  doc: LegalDoc
  entry: CourierEntry | null
  onClose: () => void
  onDone: (d: LegalDoc) => void
}) {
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
      size="lg"
      title="Update courier status"
      description={entry ? `${entry.direction} · ${entry.courier} AWB ${entry.awb}` : undefined}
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
        <Field label="Status" required htmlFor="cu-st">
          <Select id="cu-st" value={status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(val(e))}>
            {COURIER_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        {status === 'Delivered' ? (
          <Field label="Delivered on" htmlFor="cu-at">
            <Input
              id="cu-at"
              type="date"
              max={istDay()}
              value={deliveredAt}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDeliveredAt(val(e))}
            />
          </Field>
        ) : null}
        <Field label="Received by" htmlFor="cu-by">
          <Input
            id="cu-by"
            maxLength={100}
            value={receivedBy}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setReceivedBy(val(e))}
          />
        </Field>
        <Field label="Remark" className="col-span-full" htmlFor="cu-rm">
          <Textarea
            id="cu-rm"
            rows={2}
            maxLength={300}
            value={remark}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(val(e))}
          />
        </Field>
      </FormGrid>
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
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Submit for review
          </Button>
        </>
      }
    >
      <FilePicker
        id="my-up-file"
        label={`Signed ${m.short}`}
        required
        files={files}
        onFiles={(x) => (setFiles(x), setErr(null))}
        error={err ?? undefined}
      />
    </Modal>
  )
}
