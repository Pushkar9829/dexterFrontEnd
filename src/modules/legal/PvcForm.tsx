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
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { PVC_STATUSES, isPvcLocked } from './PvcList'
import { PERSON_TYPES, PERSON_TYPE_LABEL } from './pvc'
import {
  FilePicker,
  StatusPill,
  SitePicker,
  ViewOnlyNote,
  enc,
  errText,
  uploadLegal,
  useLegalAccess,
  type FileRef,
  type PvcRec,
  type SiteInfo,
} from './shared'

const v = (e: { target: { value: string } }) => e.target.value

/** Add / edit a PVC record (POST /legal/pvc, PATCH /legal/pvc/:id). Same rules as the current form. */
export default function PvcForm() {
  const { id } = useParams()
  const editing = !!id
  const existing = useApi(() => (id ? get<PvcRec>(`/legal/pvc/${enc(id)}`) : Promise.resolve(null)), [id])
  if (editing && existing.error)
    return <ErrorState title="Could not load this PVC record" message={existing.error} onRetry={existing.reload} />
  // useApi keeps the previous record while the next id loads; the body seeds its state once, so wait for this id's record.
  const rec = existing.data && existing.data.pvcId === id ? existing.data : null
  if (editing && !rec) return <Loading />
  return <PvcFormBody key={id ?? 'new'} rec={rec} />
}

function PvcFormBody({ rec }: { rec: PvcRec | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const [site, setSite] = useState(rec?.siteId ?? '')
  const [resolved, setResolved] = useState<SiteInfo | null>(null)
  // client 13.12.2026: no Site/LOI number anywhere in the CRM; a stored one is kept as is.
  const siteLoi = rec?.siteLoi ?? ''
  const [franchiseName, setFranchiseName] = useState(rec?.franchiseName ?? '')
  const [mobile, setMobile] = useState(rec?.mobileNumber ?? '')
  const [model, setModel] = useState(rec?.model ?? '')
  const [type, setType] = useState(rec?.type ?? '')
  const [email, setEmail] = useState(rec?.email ?? '')
  const [pvcDate, setPvcDate] = useState(rec?.pvcDate ?? '')
  const [expiryDate, setExpiryDate] = useState(rec?.expiryDate ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [remark, setRemark] = useState(rec?.remark ?? '')
  // Current form's rule as the starting value (a certificate makes it Active; "Not generated" becomes Active once generated); can be changed.
  const [status, setStatus] = useState(rec ? (rec.status === 'Not Generated' ? 'Active' : rec.status) : 'Active')
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  // New record: fill franchise details from Site Master when a site is picked (only empty fields).
  useEffect(() => {
    if (!resolved || rec) return
    setFranchiseName((x) => x || resolved.franchiseName || '')
    setMobile((x) => x || resolved.contact?.phone || '')
    setEmail((x) => x || resolved.contact?.email || '')
    setModel((x) => x || resolved.model || '')
  }, [resolved, rec])

  const locked = !!rec && isPvcLocked(rec.status)
  const allowed = rec ? a.edit && !locked : a.create
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const x: Record<string, string> = {}
    if (!rec && !resolved) x.site = site.trim() ? 'This site is not in Site Master' : 'Enter a Site ID or ATM ID'
    if (!pvcDate) x.pvcDate = 'Enter the PVC issue date'
    if (!expiryDate) x.expiryDate = 'Enter the expiry date'
    else if (pvcDate && expiryDate < pvcDate) x.expiryDate = 'Expiry must be after the issue date'
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) x.email = 'Enter a valid email or leave it empty'
    if (!files[0] && !rec?.fileName) x.file = 'Upload the police verification certificate (PDF, JPG or PNG)'
    setErr(x)
    if (Object.keys(x).length) return
    setBusy(true)
    try {
      let f: FileRef | undefined
      if (files[0]) f = await uploadLegal(files[0], { entity: 'LegalPvc', ref: rec?.pvcId ?? resolved?.siteId })
      const body = {
        siteLoi: siteLoi.trim() || undefined,
        franchiseName: franchiseName.trim() || undefined,
        mobileNumber: mobile.replace(/[^\d+]/g, '').slice(-15),
        model: model.trim(),
        type: type || undefined,
        email: email.trim(),
        pvcDate,
        expiryDate,
        remark: remark.trim(),
        ...(f ? { fileId: f.fileId, fileName: f.name, fileSizeKb: f.sizeKb } : {}),
      }
      const saved = rec
        ? await patch<PvcRec>(`/legal/pvc/${enc(rec.pvcId)}`, { ...body, status })
        : await post<PvcRec>('/legal/pvc', { siteId: resolved!.siteId, ...body, status })
      toast.success(rec ? 'PVC record updated' : 'PVC record created')
      navigate(`/legal/pvc/${enc(saved.pvcId)}`)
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
          { label: 'Police Verification Report (PVC)', to: '/legal/pvc' },
          ...(rec ? [{ label: rec.siteId ? `PVC · ${rec.siteId}` : rec.pvcId, to: `/legal/pvc/${enc(rec.pvcId)}` }] : []),
        ]}
        title={rec ? (rec.status === 'Not Generated' ? 'Generate PVC' : 'Edit PVC') : 'New PVC'}
      />
      <ViewOnlyNote />
      {locked ? (
        <Alert tone="info" className="mb-3">
          This PVC is {rec!.status === 'Expired' ? 'expired' : 'approved'} and locked. Open the record and use “Request modification” to
          change it.
        </Alert>
      ) : null}
      {err.form ? <Alert className="mb-3">{err.form}</Alert> : null}
      <div className="grid gap-4">
        <Card>
          <CardHeader title="1. Site details" icon="atm" />
          <FormGrid page>
            <div className="sm:col-span-2">
              <SitePicker
                id="pvc-site"
                label="Site ID"
                value={site}
                onChange={setSite}
                onResolved={setResolved}
                error={err.site}
                disabled={!!rec}
              />
            </div>
            <Field label="ATM ID" htmlFor="pvc-atm">
              <Input id="pvc-atm" value={resolved?.atmId ?? rec?.atmId ?? ''} readOnly disabled />
            </Field>
            <Field label="Franchisee Name" htmlFor="pvc-fr" hint="Filled from the franchise when left empty.">
              <Input
                id="pvc-fr"
                maxLength={150}
                value={franchiseName}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFranchiseName(v(e))}
              />
            </Field>
            <Field label="Mobile Number" htmlFor="pvc-mob">
              <Input
                id="pvc-mob"
                inputMode="tel"
                maxLength={15}
                value={mobile}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMobile(v(e))}
              />
            </Field>
            {/* client 13.12.2026: police verification type */}
            <Field label="Type" htmlFor="pvc-type">
              <Select id="pvc-type" value={type} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setType(v(e))}>
                <option value="">Select type</option>
                {PERSON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {PERSON_TYPE_LABEL[t]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Model" htmlFor="pvc-model">
              <Input id="pvc-model" maxLength={20} value={model} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setModel(v(e))} />
            </Field>
            <Field label="Email ID" htmlFor="pvc-email" error={err.email}>
              <Input
                id="pvc-email"
                type="email"
                value={email}
                invalid={!!err.email}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setEmail(v(e))}
              />
            </Field>
          </FormGrid>
        </Card>
        <Card>
          <CardHeader title="2. PVC details" icon="shield" />
          <FormGrid page>
            <Field label="PVC Date" required htmlFor="pvc-date" error={err.pvcDate}>
              <Input
                id="pvc-date"
                type="date"
                value={pvcDate}
                invalid={!!err.pvcDate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPvcDate(v(e))}
              />
            </Field>
            <Field label="Expiry date" required htmlFor="pvc-exp" error={err.expiryDate}>
              <Input
                id="pvc-exp"
                type="date"
                min={pvcDate || undefined}
                value={expiryDate}
                invalid={!!err.expiryDate}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setExpiryDate(v(e))}
              />
            </Field>
            <Field
              label="Status"
              required
              htmlFor="pvc-status"
              hint={
                rec && rec.status !== status ? (
                  <>
                    Was <StatusPill status={rec.status} />
                  </>
                ) : undefined
              }
            >
              <Select id="pvc-status" value={status} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(v(e))}>
                {PVC_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s.charAt(0) + s.slice(1).toLowerCase()}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="col-span-full">
              <FilePicker
                id="pvc-file"
                label="Police verification certificate"
                required
                files={files}
                onFiles={setFiles}
                stored={
                  rec?.fileName && !files.length
                    ? [{ name: rec.fileName, sizeKb: rec.fileSizeKb ?? 0, type: 'application/pdf', fileId: rec.fileId }]
                    : []
                }
                error={err.file}
              />
            </div>
            <div className="col-span-full">
              <Field label="Remark" htmlFor="pvc-rm">
                <Textarea
                  id="pvc-rm"
                  rows={3}
                  maxLength={500}
                  value={remark}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setRemark(v(e))}
                />
              </Field>
            </div>
          </FormGrid>
        </Card>
        {/* 19.12.2026: Cancel / save pinned to the bottom while the sections scroll (as the HR forms' bottom bar) */}
        <div className={FORM_BAR}>
          <Button
            icon="x"
            onClick={() => navigate(rec ? `/legal/pvc/${enc(rec.pvcId)}` : '/legal/pvc')}
            disabled={busy}
            variant="danger-outline"
          >
            Cancel
          </Button>
          <Button type="submit" icon="check" loading={busy} disabled={!allowed}>
            {rec ? 'Save changes' : 'Create PVC'}
          </Button>
        </div>
      </div>
    </form>
  )
}
