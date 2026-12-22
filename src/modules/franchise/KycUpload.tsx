import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, patch, post, uploadFile } from '@/lib/api'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  FORM_BAR,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import { FranchisePicker } from './portability'
import { KYC_LABEL, message, useRights, type ApiFranchise, type KycCase, type KycDocType } from './shared'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// KYC document upload (/kyc/upload, ?franchiseId= pre-selects the franchise). Same form as the current screen:
// franchise, applicant & identity (name on PAN, entity type, father's name, PAN, Aadhaar last 4, DOB, address),
// six document slots, bank & GST details, uploader note, authenticity declaration, recent cases and the success dialog.
// Same server calls (POST /onboarding/kyc, POST /files + POST /onboarding/kyc/:id/documents, PATCH note), each awaited.
// Differences: the franchise is searched on the server; the previous case of the franchise pre-fills the identity
// fields (as before, but read from the server); the GSTIN certificate, cancelled cheque and electricity bill — which the
// current screen accepted but never sent — are stored as files on the case and listed in the note, with bank, account
// (last 4), IFSC and GSTIN (the current screen kept only the bank name). Without a backend the current screen is shown.

/** offline fallback of the 'kycEntityTypes' master (upload list) */
const ENTITY_TYPES = ['Proprietorship', 'Partnership', 'Private Limited', 'Individual', 'LLP']
type DocKey = 'pan' | 'aadhaar' | 'rent' | 'gst' | 'msme' | 'cheque' | 'electricity'
const SLOTS: { key: DocKey; title: string; hint: string; required?: boolean; type?: KycDocType }[] = [
  { key: 'pan', title: 'PAN card scan', hint: 'Colour scan of the front side', required: true, type: 'PAN Card' },
  { key: 'aadhaar', title: 'Aadhaar card scan', hint: 'Front & back (UIDAI masked acceptable)', required: true, type: 'Aadhaar' },
  { key: 'rent', title: 'Rent agreement / deed', hint: 'Registered lease copy or property deed', required: true, type: 'Rent Agreement' },
  {
    key: 'electricity',
    title: 'EB bill (premises electricity bill)',
    hint: 'Recent utility bill (under 90 days)',
    required: true,
    type: 'EB Bill',
  },
  { key: 'gst', title: 'GST certificate', hint: 'Form REG-06 (optional)', type: 'GST' },
  { key: 'msme', title: 'MSME / Udyam certificate', hint: 'Udyam registration (optional)', type: 'MSME' },
  { key: 'cheque', title: 'Cancelled cheque / passbook', hint: 'Showing A/C number & IFSC clearly' },
]
const MAX = 10 * 1024 * 1024
const PAN_RX = /^[A-Z]{5}\d{4}[A-Z]$/
const IFSC_RX = /^[A-Z]{4}[A-Z0-9]{7}$/

export default function KycUploadPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <KycUpload />
}

type Form = {
  applicant: string
  pan: string
  aadhaarLast4: string
  entityType: string
  fatherName: string
  dob: string
  address: string
  gstin: string
  bankName: string
  accountNumber: string
  ifsc: string
  note: string
}
const EMPTY: Form = {
  applicant: '',
  pan: '',
  aadhaarLast4: '',
  entityType: 'Proprietorship',
  fatherName: '',
  dob: '1988-06-15',
  address: '',
  gstin: '',
  bankName: 'State Bank of India',
  accountNumber: '',
  ifsc: '',
  note: '',
}

function KycUpload() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const allow = useRights('Onboarding')
  const frParam = params.get('franchiseId') ?? ''
  const [fr, setFr] = useState<ApiFranchise | null>(null)
  const [form, setForm] = useState<Form>(EMPTY)
  // Masters: 'kycEntityTypes' (upload list); a value carried over from the previous case stays selectable
  const entityTypes = useMasterOptions('kycEntityTypes', {
    current: form.entityType || undefined,
    fallback: ENTITY_TYPES,
    filter: { field: 'lists', value: 'upload' },
  }).options
  const [docs, setDocs] = useState<Partial<Record<DocKey, File>>>({})
  const [confirmed, setConfirmed] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof Form | 'fr' | 'confirmed', string>>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [done, setDone] = useState<{ caseId: string; warnings: string[] } | null>(null)

  const set = (k: keyof Form) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }))
    setErrors((e) => ({ ...e, [k]: undefined }))
  }

  /** Pick a franchise: pre-fill from it, and from its latest KYC case when there is one (as the current screen did). */
  const pick = async (f: ApiFranchise | null) => {
    setFr(f)
    setErrors((e) => ({ ...e, fr: undefined }))
    if (!f) return
    const base: Form = { ...EMPTY, applicant: f.owner || f.name, address: `${f.city}, ${f.state}` }
    setForm(base)
    try {
      const prev = (await get<Page<KycCase>>('/onboarding/kyc', { franchiseId: f.frId, limit: 1 })).items[0]
      if (prev)
        setForm((cur) => ({
          ...cur,
          pan: prev.fields.pan || '',
          aadhaarLast4: prev.fields.aadhaarLast4 || '',
          entityType: prev.fields.entityType || 'Proprietorship',
          fatherName: prev.fields.fatherName || '',
          dob: prev.fields.dob || cur.dob,
          address: prev.fields.address || cur.address,
        }))
    } catch {
      /* no previous case visible: keep the franchise defaults */
    }
  }
  const initial = useApi(async () => {
    if (!frParam) return null
    const f = await get<ApiFranchise>(`/franchises/${encodeURIComponent(frParam)}`).catch(() => null)
    if (f) await pick(f)
    else toast.error('Franchise not found', `${frParam} could not be loaded; pick the franchise below.`)
    return f
  }, [frParam])
  const recent = useApi(() => get<Page<KycCase>>('/onboarding/kyc', { limit: 5 }).then((r) => r.items), [done?.caseId])

  const validate = () => {
    const e: typeof errors = {}
    if (!fr) e.fr = 'Select a franchise entity'
    if (!form.applicant.trim() || form.applicant.trim().length < 2) e.applicant = 'Enter the applicant name (as on PAN)'
    if (!PAN_RX.test(form.pan.trim().toUpperCase()))
      e.pan = form.pan.trim()
        ? 'PAN must look like ABCDE1234F'
        : docs.pan
          ? 'Enter the PAN number from the uploaded card (the server records the number)'
          : 'Enter the PAN number'
    if (!/^\d{4}$/.test(form.aadhaarLast4.trim())) e.aadhaarLast4 = 'Enter the last 4 digits of the Aadhaar'
    if (form.ifsc && !IFSC_RX.test(form.ifsc)) e.ifsc = 'IFSC looks like SBIN0001234'
    if (form.accountNumber && !/^\d{9,18}$/.test(form.accountNumber)) e.accountNumber = 'Account number must be 9–18 digits'
    if (!confirmed) e.confirmed = 'Confirm the document authentication declaration'
    setErrors(e)
    const first = Object.values(e).find(Boolean)
    if (first) toast.error('Check the form', first)
    return !first
  }

  const submit = async () => {
    if (!allow('Create')) return void toast.error('Not allowed', 'Submitting KYC needs Onboarding › Create.')
    if (!validate() || !fr) return
    const warnings: string[] = []
    setBusy('Opening the KYC case…')
    try {
      let k = await post<KycCase>('/onboarding/kyc', {
        franchiseId: fr.frId,
        applicant: fr.name,
        fields: {
          pan: form.pan.trim().toUpperCase(),
          entityType: form.entityType,
          nameOnPan: form.applicant.trim(),
          fatherName: form.fatherName.trim() || undefined,
          dob: form.dob,
          aadhaarLast4: form.aadhaarLast4.trim(),
          address: form.address.trim(),
        },
      })
      const extra: string[] = []
      for (const slot of SLOTS) {
        const file = docs[slot.key]
        if (!file) continue
        setBusy(`Uploading ${slot.title.toLowerCase()}…`)
        try {
          const { fileId } = await uploadFile(file, { purpose: 'kyc', entity: 'KycCase', ref: k.caseId })
          if (slot.type)
            k = await post<KycCase>(`/onboarding/kyc/${encodeURIComponent(k.caseId)}/documents`, {
              type: slot.type,
              name: file.name,
              fileId,
            })
          else extra.push(`${slot.title}: ${file.name} (file ${fileId})`)
        } catch (err) {
          warnings.push(`${slot.title} (${file.name}): ${message(err)}`)
        }
      }
      const details = [
        form.note.trim(),
        `Bank: ${form.bankName || 'N/A'}${form.accountNumber ? `, A/C ending ${form.accountNumber.slice(-4)}` : ''}${form.ifsc ? `, IFSC ${form.ifsc}` : ''}; GST: ${form.gstin || 'N/A'}`,
        ...(extra.length ? [`Other documents: ${extra.join('; ')}`] : []),
      ]
        .filter(Boolean)
        .join('\n')
      setBusy('Saving the note…')
      try {
        k = await patch<KycCase>(`/onboarding/kyc/${encodeURIComponent(k.caseId)}`, { note: details.slice(0, 1000) })
      } catch (err) {
        warnings.push(`Note: ${message(err)}`)
      }
      toast.success(
        `KYC package for ${fr.frId} submitted`,
        warnings.length ? `${warnings.length} item(s) could not be saved — see the dialog.` : undefined,
      )
      setDone({ caseId: k.caseId, warnings })
    } catch (err) {
      toast.error('KYC submission failed', message(err))
    } finally {
      setBusy(null)
    }
  }

  const resetForm = () => {
    setFr(null)
    setForm(EMPTY)
    setDocs({})
    setConfirmed(false)
    setErrors({})
  }

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title="KYC document upload"
        breadcrumbs={[{ label: 'KYC queue', to: '/franchise/kyc' }]}
        info="Identification, business registration, premises agreement and bank details for verification. PDF, JPG or PNG, up to 10 MB each. Verification SLA 24–48 business hours."
        actions={
          <>
            <Button variant="brand-outline" size="sm" icon="shield" onClick={() => navigate('/franchise/kyc')}>
              Verification queue
            </Button>
          </>
        }
      />
      {!allow('Create') ? (
        <Alert tone="warning" className="mb-3">
          View only: submitting KYC needs Onboarding › Create.
        </Alert>
      ) : null}
      {initial.loading && frParam ? <Loading /> : null}

      {/* 20.12.2026 (UI): minmax(0,1fr) so the form column can shrink and Recent KYC cases stays on screen (no sideways scroll) */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader title="1. Franchise entity" icon="building" />
            <div className="grid gap-3 px-4 py-3 md:grid-cols-2">
              <Field label="Franchise partner" required error={errors.fr}>
                <FranchisePicker value={fr} onChange={(f) => void pick(f)} error={errors.fr} />
              </Field>
              {fr ? (
                <div className="rounded-md border border-brand-100 bg-brand-50/50 px-3 py-2 text-body">
                  <p className="font-medium text-ink">{fr.name}</p>
                  <p className="text-label text-muted">
                    {fr.tier} · {fr.city}, {fr.state} · KYC: {fr.kyc}
                  </p>
                  <p className="text-caption text-muted">Owner: {fr.owner || '—'}</p>
                </div>
              ) : null}
            </div>
          </Card>

          <Card>
            <CardHeader title="2. Applicant & identity" icon="user" />
            <div className="grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Applicant name (as on PAN)" required error={errors.applicant}>
                <Input
                  value={form.applicant}
                  maxLength={150}
                  placeholder="e.g. Ramesh Kumar Sharma"
                  invalid={!!errors.applicant}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('applicant')(e.target.value)}
                />
              </Field>
              <Field label="Entity type">
                <Select value={form.entityType} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set('entityType')(e.target.value)}>
                  {entityTypes.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Father's name">
                <Input
                  value={form.fatherName}
                  maxLength={150}
                  placeholder="e.g. Mahesh Sharma"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('fatherName')(e.target.value)}
                />
              </Field>
              <Field label="PAN number" required error={errors.pan}>
                <Input
                  value={form.pan}
                  maxLength={10}
                  placeholder="ABCDE1234F"
                  className="font-mono uppercase"
                  invalid={!!errors.pan}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('pan')(e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="Aadhaar (last 4 digits)" required error={errors.aadhaarLast4}>
                <Input
                  value={form.aadhaarLast4}
                  maxLength={4}
                  inputMode="numeric"
                  placeholder="e.g. 4826"
                  invalid={!!errors.aadhaarLast4}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('aadhaarLast4')(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              <Field label="Date of birth">
                <Input type="date" value={form.dob} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('dob')(e.target.value)} />
              </Field>
              <Field label="Address" className="sm:col-span-2 lg:col-span-3">
                <Input
                  value={form.address}
                  maxLength={300}
                  placeholder="Shop no, street, landmark, city, state, PIN"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('address')(e.target.value)}
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="3. Documents"
              description="PAN, Aadhaar, rent agreement, EB bill, GST and MSME are reviewed one by one on the case; the cancelled cheque is stored on the case and listed in its note."
              icon="file"
            />
            <div className="grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
              {SLOTS.map((s) => (
                <DropSlot
                  key={s.key}
                  slot={s}
                  file={docs[s.key]}
                  onPick={(f) => setDocs((d) => ({ ...d, [s.key]: f }))}
                  onRemove={() => setDocs((d) => ({ ...d, [s.key]: undefined }))}
                />
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="4. Bank & GST" icon="landmark" />
            <div className="grid gap-3 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Bank name">
                <Input
                  value={form.bankName}
                  maxLength={80}
                  placeholder="e.g. State Bank of India"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('bankName')(e.target.value)}
                />
              </Field>
              <Field label="Account number" error={errors.accountNumber} hint="Only the last 4 digits are kept on the case.">
                <Input
                  value={form.accountNumber}
                  maxLength={18}
                  inputMode="numeric"
                  placeholder="e.g. 38291048592"
                  invalid={!!errors.accountNumber}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('accountNumber')(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              <Field label="IFSC" error={errors.ifsc}>
                <Input
                  value={form.ifsc}
                  maxLength={11}
                  placeholder="SBIN0001234"
                  className="font-mono uppercase"
                  invalid={!!errors.ifsc}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('ifsc')(e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="GSTIN">
                <Input
                  value={form.gstin}
                  maxLength={15}
                  placeholder="27ABCDE1234F1Z5"
                  className="font-mono uppercase"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('gstin')(e.target.value.toUpperCase())}
                />
              </Field>
              <Field label="Uploader notes / remarks" className="sm:col-span-2 lg:col-span-4">
                <Textarea
                  rows={2}
                  maxLength={600}
                  value={form.note}
                  placeholder="Observations or comments for the compliance reviewer…"
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => set('note')(e.target.value)}
                />
              </Field>
            </div>
          </Card>

          {/* 20.12.2026 (UI): the declaration stays in its own card; the buttons move to the standard pinned bar below */}
          <Card className="px-4 py-3">
            <label className="flex max-w-2xl cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 accent-brand-600"
                checked={confirmed}
                onChange={(e) => (setConfirmed(e.target.checked), setErrors((x) => ({ ...x, confirmed: undefined })))}
              />
              <span className={`text-body leading-snug ${errors.confirmed ? 'text-danger-600' : 'text-ink-soft'}`}>
                I certify that all uploaded identity and registration files have been cross-verified with original documents and are
                authentic copies.
              </span>
            </label>
          </Card>
          <div className={FORM_BAR}>
            <Button variant="danger-outline" icon="x" onClick={() => navigate('/franchise/kyc')} disabled={!!busy}>
              Cancel
            </Button>
            {busy ? <span className="text-label text-muted">{busy}</span> : null}
            <Button icon="send" loading={!!busy} disabled={!allow('Create')} onClick={submit}>
              Upload & submit for verification
            </Button>
          </div>
        </div>

        <Card className="h-fit overflow-hidden">
          <CardHeader
            title="Recent KYC cases"
            icon="history"
            action={
              <Button size="sm" variant="brand-outline" icon="listChecks" onClick={() => navigate('/franchise/kyc')}>
                View full queue
              </Button>
            }
          />
          <DataTable
            loading={recent.loading && !recent.data}
            rows={recent.data ?? []}
            rowKey={(c: KycCase) => c.caseId}
            onRowClick={(c: KycCase) => navigate(`/franchise/kyc/${encodeURIComponent(c.caseId)}`)}
            minWidth={340}
            skeletonRows={3}
            empty={
              <EmptyState
                icon="inbox"
                title={recent.error ? 'Could not load recent cases' : 'No KYC cases yet'}
                description={recent.error ?? undefined}
              />
            }
            columns={[
              {
                key: 'case',
                header: 'Case',
                cell: (c: KycCase) => (
                  <span className="block">
                    <span className="block font-medium tabular-nums">{c.caseId}</span>
                    <span className="block max-w-[10rem] truncate text-caption text-muted">
                      {c.applicant} · {c.franchiseId ?? '—'}
                    </span>
                    <span className="block max-w-[10rem] truncate text-caption text-muted">{c.region}</span>
                  </span>
                ),
              },
              {
                key: 'docs',
                header: 'Docs',
                cell: (c: KycCase) => (
                  <span className="tabular-nums">
                    {c.docs.filter((d) => d.versions.length).length}/{c.docs.length}
                  </span>
                ),
              },
              { key: 'st', header: 'Status', cell: (c: KycCase) => <StatusBadge value={c.status} label={KYC_LABEL[c.status]} /> },
            ]}
          />
        </Card>
      </div>

      {done ? (
        <Modal
          title="KYC package submitted"
          onClose={() => setDone(null)}
          size="sm"
          footer={
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setDone(null)
                  resetForm()
                }}
              >
                Upload another
              </Button>
              <Button
                variant="brand-outline"
                icon="arrowRight"
                onClick={() => navigate(`/franchise/kyc/${encodeURIComponent(done.caseId)}`)}
              >
                Open in verification queue
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-soft">
            Case <b className="tabular-nums">{done.caseId}</b> is <Badge tone="info">Under verification</Badge>.
          </p>
          {done.warnings.length ? (
            <Alert tone="warning" className="mt-3">
              Not saved — add these on the case:
              <ul className="mt-1 list-disc pl-4">
                {done.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </Modal>
      ) : null}
    </div>
  )
}

function DropSlot({
  slot,
  file,
  onPick,
  onRemove,
}: {
  slot: (typeof SLOTS)[number]
  file?: File
  onPick: (f: File) => void
  onRemove: () => void
}) {
  const toast = useToast()
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-body font-medium text-ink">
        {slot.title}
        {slot.required ? <span className="text-danger-600"> *</span> : null}
      </p>
      {file ? (
        <FileRow name={file.name} size={file.size} onRemove={onRemove} />
      ) : (
        <FileDrop
          aria-label={slot.title}
          accept=".pdf,.jpg,.jpeg,.png"
          maxMb={MAX / 1024 / 1024}
          hint={slot.hint}
          onFiles={([f]) => {
            onPick(f)
            toast.success(`Added: ${f.name}`)
          }}
        />
      )}
    </div>
  )
}
