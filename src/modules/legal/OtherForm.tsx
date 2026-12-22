import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Button,
  Card,
  CardHeader,
  ErrorState,
  Field,
  FormGrid,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useApi } from '@/lib/useApi'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import { OTHER_BASE, OTHER_NEW_CATEGORIES, OTHER_REASON_STATUSES, OTHER_STATUSES, otherStatusLabel } from './OtherList'
import { StatusSelectFields } from './OtherRecord'
import {
  FilePicker,
  SitePicker,
  StatusPill,
  ViewOnlyNote,
  enc,
  errText,
  uploadLegal,
  useLegalAccess,
  type FileRef,
  type OtherRec,
  type SiteInfo,
} from './shared'

const v = (e: { target: { value: string } }) => e.target.value

/** Add / edit another legal document (POST /legal/other-docs, PATCH /legal/other-docs/:id). Verification is on the record. */
export default function OtherForm() {
  const { id } = useParams()
  const existing = useApi(() => (id ? get<OtherRec>(`/legal/other-docs/${enc(id)}`) : Promise.resolve(null)), [id])
  if (id && existing.error) return <ErrorState title="Could not load this document" message={existing.error} onRetry={existing.reload} />
  // useApi keeps the previous record while the next id loads; the body seeds its state once, so wait for this id's record.
  const rec = existing.data && existing.data.otherId === id ? existing.data : null
  if (id && !rec) return <Loading />
  return <OtherFormBody key={id ?? 'new'} rec={rec} />
}

function OtherFormBody({ rec }: { rec: OtherRec | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const [site, setSite] = useState(rec?.atmId || rec?.siteId || '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  // admin-editable master 'legalOtherCategories'. Not offered for new documents: the values flagged "Hide on forms"
  // (meta.hideOnForm — seeded on 'Legal Notice', recorded through the notice upload, and on the older categories this
  // form stopped offering); the admin toggles the flag on Setup › Masters. The record's stored category stays.
  const categoryOptions = useMasterOptions('legalOtherCategories', {
    current: rec?.category || undefined,
    fallback: OTHER_NEW_CATEGORIES,
  }).options
  const [f, setF] = useState({
    franchiseeName: rec?.franchiseeName ?? '',
    mobileNumber: rec?.mobileNumber ?? '',
    model: rec?.model ?? '',
    email: rec?.email ?? '',
    category: rec?.category ?? '',
    docTitle: rec?.docTitle ?? '',
    docRefNumber: rec?.docRefNumber ?? '',
    issuingAuthority: rec?.issuingAuthority ?? '',
    issueDate: rec?.issueDate ?? '',
    expiryDate: rec?.expiryDate ?? '',
    remark: rec?.remark ?? '',
  })
  const [stored, setStored] = useState<FileRef[]>(rec?.documents ?? [])
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: v(e) }))
  useEffect(() => {
    if (!resolved || rec) return
    setF((x) => ({
      ...x,
      franchiseeName: x.franchiseeName || resolved.franchiseName || '',
      mobileNumber: x.mobileNumber || resolved.contact?.phone || '',
      model: x.model || resolved.model || '',
      email: x.email || resolved.contact?.email || '',
    }))
  }, [resolved, rec])

  const locked = rec?.status === 'Verified'
  // Details: Create (new) / Edit (existing, not verified). Status (existing only): Edit or Approve; Verified needs Approve.
  const canFields = (rec ? a.edit : a.create) && !locked
  const canStatus = !!rec && (a.edit || a.approve)
  const [status, setStatus] = useState(rec?.status ?? 'Pending Review')
  const [statusReason, setStatusReason] = useState('')
  const statusChanged = !!rec && status !== rec.status
  const statusOptions = OTHER_STATUSES.filter((s) => s !== 'Verified' || a.approve || rec?.status === 'Verified')
  const allowed = canFields || canStatus
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const x: Record<string, string> = {}
    if (canFields) {
      if (!rec && !resolved) x.site = site.trim() ? 'This ATM is not in Site Master' : 'Enter the ATM ID'
      if (!f.category) x.category = 'Choose the document category'
      if (f.docTitle.trim().length < 2) x.docTitle = 'Enter the document title'
      if (f.issueDate && f.expiryDate && f.expiryDate < f.issueDate) x.expiryDate = 'Expiry must be after the issue date'
    } else if (!statusChanged) x.status = 'Choose a different status (the details cannot be edited)'
    if (statusChanged && OTHER_REASON_STATUSES.includes(status) && statusReason.trim().length < 3)
      x.reason = `Give a reason for ${otherStatusLabel(status).toLowerCase()}`
    setErr(x)
    if (Object.keys(x).length) return
    setBusy(true)
    try {
      const statusBody = statusChanged ? { status, statusReason: statusReason.trim() || undefined } : {}
      if (rec && !canFields) {
        const saved = await patch<OtherRec>(`/legal/other-docs/${enc(rec.otherId)}`, statusBody)
        toast.success(`Status set to ${otherStatusLabel(saved.status).toLowerCase()}`, 'Recorded in the history.')
        navigate(`${OTHER_BASE}/${enc(saved.otherId)}`)
        return
      }
      const uploaded: FileRef[] = []
      for (const file of files) uploaded.push(await uploadLegal(file, { entity: 'LegalOtherDoc', ref: rec?.otherId ?? resolved?.siteId }))
      const body = {
        franchiseeName: f.franchiseeName.trim() || undefined,
        mobileNumber: f.mobileNumber.replace(/[^\d+]/g, '').slice(-15),
        model: f.model.trim(),
        email: f.email.trim(),
        category: f.category,
        docTitle: f.docTitle.trim(),
        docRefNumber: f.docRefNumber.trim(),
        issuingAuthority: f.issuingAuthority.trim(),
        issueDate: f.issueDate,
        expiryDate: f.expiryDate,
        documents: [...stored, ...uploaded].map((d) => ({
          fileId: d.fileId,
          name: d.name,
          sizeKb: Math.max(0, Math.round(d.sizeKb || 0)),
          type: d.type || 'application/pdf',
        })),
        remark: f.remark.trim(),
      }
      const saved = rec
        ? await patch<OtherRec>(`/legal/other-docs/${enc(rec.otherId)}`, { ...body, ...statusBody })
        : await post<OtherRec>('/legal/other-docs', { siteId: resolved!.siteId, ...body })
      toast.success(
        rec ? 'Document updated' : 'Document recorded',
        saved.status === 'Pending Review'
          ? 'It waits for verification by another person.'
          : `Status: ${otherStatusLabel(saved.status).toLowerCase()}.`,
      )
      navigate(`${OTHER_BASE}/${enc(saved.otherId)}`)
    } catch (y) {
      setErr({ form: errText(y) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Other legal documents', to: OTHER_BASE },
          ...(rec ? [{ label: rec.docTitle, to: `${OTHER_BASE}/${enc(rec.otherId)}` }] : []),
        ]}
        title={rec ? 'Edit document' : 'New legal document'}
      />
      <ViewOnlyNote />
      {locked ? (
        <Alert tone="info" className="mb-3">
          Verified documents are locked: only the status can be changed.
        </Alert>
      ) : rec && !canFields && canStatus ? (
        <Alert tone="info" className="mb-3">
          Your role can change the status only.
        </Alert>
      ) : null}
      {rec?.status === 'Action Required' ? (
        <Alert tone="warning" className="mb-3">
          Returned: {rec.statusReason || rec.remark || 'see the history'}. Saving the details sends it back for review.
        </Alert>
      ) : null}
      {err.form ? <Alert className="mb-3">{err.form}</Alert> : null}
      <div className="grid gap-4">
        <Card>
          <CardHeader title="1. Site" icon="atm" />
          {/* client 14.12.2026: sequence ATM ID → Site ID → FR name → mobile number → model → email; box 1 searches by ATM ID. */}
          <FormGrid page>
            <div className="sm:col-span-2">
              <SitePicker
                id="od-site"
                label="ATM ID"
                value={site}
                onChange={setSite}
                onResolved={setResolved}
                error={err.site}
                disabled={!!rec}
              />
            </div>
            <Field label="Site ID" htmlFor="od-siteid" hint="From Site Master.">
              <Input id="od-siteid" disabled value={resolved?.siteId || rec?.siteId || ''} placeholder="Fills in from the ATM ID" />
            </Field>
            <Field label="FR Name" htmlFor="od-fr" hint="Filled from the franchise when left empty.">
              <Input id="od-fr" disabled={!canFields} maxLength={150} value={f.franchiseeName} onChange={set('franchiseeName')} />
            </Field>
            <Field label="Mobile number" htmlFor="od-mob">
              <Input
                id="od-mob"
                disabled={!canFields}
                inputMode="tel"
                maxLength={15}
                value={f.mobileNumber}
                onChange={set('mobileNumber')}
              />
            </Field>
            <Field label="Model" htmlFor="od-model">
              <Input id="od-model" disabled={!canFields} maxLength={20} value={f.model} onChange={set('model')} />
            </Field>
            <Field label="Email" htmlFor="od-email">
              <Input id="od-email" type="email" disabled={!canFields} maxLength={120} value={f.email} onChange={set('email')} />
            </Field>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader title="2. Document" icon="folder" />
          <FormGrid page>
            <Field label="Document Category" required htmlFor="od-cat" error={err.category}>
              <Select id="od-cat" disabled={!canFields} value={f.category} invalid={!!err.category} onChange={set('category')}>
                <option value="">Choose category</option>
                {(f.category && !categoryOptions.some((o) => o.value === f.category)
                  ? [{ value: f.category, label: f.category }, ...categoryOptions]
                  : categoryOptions
                ).map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Document title" required htmlFor="od-title" error={err.docTitle}>
              <Input
                id="od-title"
                disabled={!canFields}
                maxLength={150}
                value={f.docTitle}
                invalid={!!err.docTitle}
                onChange={set('docTitle')}
              />
            </Field>
            <Field label="Reference number" htmlFor="od-ref">
              <Input id="od-ref" disabled={!canFields} maxLength={60} value={f.docRefNumber} onChange={set('docRefNumber')} />
            </Field>
            <Field label="Issuing Authority" htmlFor="od-auth">
              <Input id="od-auth" disabled={!canFields} maxLength={150} value={f.issuingAuthority} onChange={set('issuingAuthority')} />
            </Field>
            <Field label="Issue date" htmlFor="od-iss">
              <Input id="od-iss" disabled={!canFields} type="date" value={f.issueDate} onChange={set('issueDate')} />
            </Field>
            <Field
              label="Expiry date"
              htmlFor="od-exp"
              error={err.expiryDate}
              hint="Past the expiry date the document is marked Expired overnight."
            >
              <Input
                id="od-exp"
                disabled={!canFields}
                type="date"
                min={f.issueDate || undefined}
                value={f.expiryDate}
                invalid={!!err.expiryDate}
                onChange={set('expiryDate')}
              />
            </Field>
            {rec && canStatus ? (
              <StatusSelectFields
                id="od"
                status={status}
                reason={statusReason}
                current={rec.status}
                options={statusOptions}
                errors={err}
                onStatus={(s) => (setStatus(s), setErr(({ status: _, reason: __, ...rest }) => rest))}
                onReason={(s) => (setStatusReason(s), setErr(({ reason: _, ...rest }) => rest))}
              />
            ) : (
              <Field
                label="Verification Status"
                htmlFor="od-status"
                hint={rec ? 'Your role cannot change the status.' : 'New documents start as Pending review; another person verifies them.'}
              >
                <div id="od-status" className="flex h-8 items-center">
                  <StatusPill status={rec?.status ?? 'Pending Review'} />
                </div>
              </Field>
            )}
            {rec ? (
              <Field label="Verified By Staff" htmlFor="od-verified-by" hint="Recorded when another person verifies the document.">
                <div id="od-verified-by" className="flex h-8 items-center text-body text-ink">
                  {rec.verifiedBy || '—'}
                </div>
              </Field>
            ) : null}
            <div className="col-span-full">
              {canFields ? (
                <FilePicker
                  id="od-files"
                  label="Attached Files"
                  multiple
                  files={files}
                  onFiles={setFiles}
                  stored={stored}
                  onRemoveStored={(i) => setStored((s) => s.filter((_, j) => j !== i))}
                />
              ) : (
                <p className="text-xs text-muted">
                  {stored.length} file{stored.length === 1 ? '' : 's'} attached (open the record to download).
                </p>
              )}
            </div>
            <div className="col-span-full">
              <Field label="Remark" htmlFor="od-rm">
                <Textarea id="od-rm" disabled={!canFields} rows={3} maxLength={500} value={f.remark} onChange={set('remark')} />
              </Field>
            </div>
          </FormGrid>
        </Card>
        {/* 19.12.2026: Cancel / save pinned to the bottom while the sections scroll (as the HR forms' bottom bar) */}
        <div className={FORM_BAR}>
          <Button
            icon="x"
            onClick={() => navigate(rec ? `${OTHER_BASE}/${enc(rec.otherId)}` : OTHER_BASE)}
            disabled={busy}
            variant="danger-outline"
          >
            Cancel
          </Button>
          <Button type="submit" icon="check" loading={busy} disabled={!allowed}>
            {rec ? 'Save changes' : 'Record document'}
          </Button>
        </div>
      </div>
    </form>
  )
}
