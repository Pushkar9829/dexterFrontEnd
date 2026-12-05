import { useState } from 'react'
import { patch } from '@/lib/api'
import { APPLICANT_TYPES_OPTIONS, BUSINESS_TYPES, PLANS, PROJECT_TYPES, RBI_CATEGORIES, SITE_TYPES, TIS_TYPES } from '@/data/applications'
import { RBI_LABEL } from '@/data/franchises'
import { Button, Card, CardHeader, Field, Input, Modal, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { maskTail, message, type ApiFranchise } from './shared'

// Franchise record › dossier fields. Unit franchises show the v1 dossier's numbered fields (1–46, Sumit's labels and
// order; there is no 19 in the field list — "19. Correspondence Address" was a section title). Master / Super Master
// show the master-form fields kept on the franchise (17 Proposed Operational Territory, 22 Applicant Type,
// 146 Dexter ERP User ID). Stored on the franchise (PATCH /franchises/:id { dossier }); 14 / 16 / 18 and the bank
// fields 20 / 22 / 23 are the franchise's own name, contact mobile, email and bank details.

export type Dossier = Partial<Record<
  | 'siteName' | 'district' | 'pinCode' | 'landmark' | 'rbiCategory' | 'siteAddress' | 'latitude' | 'longitude'
  | 'siteType' | 'tisType' | 'projectType' | 'businessType' | 'plan' | 'existingAtmId'
  | 'nameOnCheque' | 'alternateNumber' | 'branchName'
  | 'shopStatus' | 'totalArea' | 'offeredArea' | 'carpetArea' | 'depth' | 'width' | 'height' | 'totalFrontage' | 'frontageOffered' | 'signageWidth' | 'signageHeight'
  | 'lSignage' | 'vsat' | 'acOdu' | 'shutter' | 'powerAvailable' | 'powerHours'
  | 'craCoverage' | 'craAgency' | 'proposedBranch' | 'branchManager' | 'branchManagerNumber' | 'solIfsc' | 'branchDistance'
  | 'proposedOperationalTerritory' | 'applicantType' | 'dexterErpUserId',
  string
>>
type DKey = keyof Dossier
export type DossierFranchise = ApiFranchise & { dossier?: Dossier; bank?: { name?: string; ifsc?: string; accountNo?: string } }

/** Form keys: dossier keys plus the franchise's own fields used as 14 / 16 / 18 / 20 / 22 / 23. */
type FKey = DKey | 'name' | 'contactMobile' | 'contactEmail' | 'bankName' | 'accountNumber' | 'ifsc'
type Form = Record<FKey, string>

type Kind = 'text' | 'select' | 'radio'
type Def = { k: FKey; label: string; kind?: Kind; options?: readonly string[]; inputMode?: 'numeric' | 'decimal' | 'tel' | 'email'; placeholder?: string; required?: boolean; wide?: boolean }
type Group = { title: string; description: string; fields: Def[] }

const YN = ['Yes', 'No'] as const
const RBI_OPTIONS = RBI_CATEGORIES

/** Sumit's dossier (src/pages/franchise/dossier/sections.tsx), in his on-screen order. */
const UNIT_GROUPS: Group[] = [
  {
    title: 'Site Details',
    description: 'Location and geographic coordinates',
    fields: [
      { k: 'siteName', label: '1. Proposed Site Location Name', required: true },
      { k: 'district', label: 'District', required: true },
      { k: 'pinCode', label: '2. Pin Code', inputMode: 'numeric', required: true },
      { k: 'landmark', label: '3. Landmark', required: true },
      { k: 'rbiCategory', label: '4. RBI Category', kind: 'select', options: RBI_OPTIONS, required: true },
      { k: 'siteAddress', label: '5. Site Complete Address', required: true, wide: true },
      { k: 'latitude', label: '6. Site Latitude', inputMode: 'decimal', required: true },
      { k: 'longitude', label: '7. Site Longitude', inputMode: 'decimal', required: true },
    ],
  },
  {
    title: 'Site configuration',
    description: 'Operating format and WLA franchise model selection',
    fields: [
      { k: 'siteType', label: '8. Site Type', kind: 'radio', options: SITE_TYPES, required: true },
      { k: 'tisType', label: '9. TIS Type', kind: 'radio', options: TIS_TYPES, required: true },
      { k: 'projectType', label: '10. Project Type', kind: 'select', options: PROJECT_TYPES, required: true },
      { k: 'businessType', label: '11. Business Type', kind: 'select', options: BUSINESS_TYPES, required: true },
      { k: 'plan', label: '12. Strategy / Plan / Model Name', kind: 'radio', options: PLANS, required: true },
      { k: 'existingAtmId', label: '13. Existing ATM ID' },
    ],
  },
  {
    title: 'Franchise Details',
    description: 'Legal name and primary communication channels',
    fields: [
      { k: 'name', label: '14. Franchise Name', required: true },
      { k: 'nameOnCheque', label: '15. Franchise Name on Cheque' },
      { k: 'contactMobile', label: '16. Contact Number', inputMode: 'tel' },
      { k: 'alternateNumber', label: '17. Alternate Number', inputMode: 'tel' },
      { k: 'contactEmail', label: '18. Email ID', inputMode: 'email' },
    ],
  },
  {
    title: 'Franchise Bank’s Details',
    description: 'Settlement account · account number masked',
    fields: [
      { k: 'bankName', label: '20. Bank Name' },
      { k: 'branchName', label: '21. Branch Name' },
      { k: 'accountNumber', label: '22. Account Number', inputMode: 'numeric' },
      { k: 'ifsc', label: '23. IFSC Code' },
    ],
  },
  {
    title: 'Shop / Site Dimensional Details',
    description: 'Offered area and physical measurements',
    fields: [
      { k: 'shopStatus', label: '38. Shop Status', kind: 'radio', options: ['Rented', 'Owned'] },
      { k: 'totalArea', label: '24. Total Shop Area (Sq.ft.)', inputMode: 'numeric' },
      { k: 'offeredArea', label: '25. Shop Area Offered (Sq.ft.)', inputMode: 'numeric' },
      { k: 'carpetArea', label: '26. Carpet Area (Sq.ft.)', inputMode: 'numeric' },
      { k: 'depth', label: '27. Depth', placeholder: 'ft.' },
      { k: 'width', label: '28. Width', placeholder: 'ft.' },
      { k: 'height', label: '29. Height', placeholder: 'ft.' },
      { k: 'totalFrontage', label: '30. Total Frontage', placeholder: 'ft.' },
      { k: 'frontageOffered', label: '31. Frontage Offered', placeholder: 'ft.' },
      // 37. Signage Dimension: width + height (rendered together)
      { k: 'signageWidth', label: '37. Signage Dimension' },
    ],
  },
  {
    title: 'Installation readiness',
    description: 'Space and fixture availability for the proposed ATM',
    fields: [
      { k: 'lSignage', label: '32. ‘L’ Shape Signage', kind: 'radio', options: YN },
      { k: 'vsat', label: '33. V-SAT', kind: 'radio', options: YN },
      { k: 'acOdu', label: '34. AC ODU Space', kind: 'radio', options: YN },
      { k: 'shutter', label: '39. Shutter Available', kind: 'radio', options: YN },
    ],
  },
  {
    title: 'Power availability',
    description: '35. Power Availability (confirm permanent meter and rating)',
    fields: [
      { k: 'powerAvailable', label: '35. Power Availability', kind: 'radio', options: YN },
      { k: 'powerHours', label: '36. Power Available (in Hours)', inputMode: 'numeric' },
    ],
  },
  {
    title: 'CRA / Nearest Branch Details',
    description: 'Cash replenishment coverage and proposed servicing branch',
    fields: [
      { k: 'craCoverage', label: '40. CRA Coverage', kind: 'radio', options: YN },
      { k: 'craAgency', label: '41. CRA Agency Name' },
      { k: 'proposedBranch', label: '42. WLA ATM account proposed branch name' },
      { k: 'branchManager', label: '43. Branch Manager Name' },
      { k: 'branchManagerNumber', label: '44. Branch Manager Number', inputMode: 'tel' },
      { k: 'solIfsc', label: '45. Branch SOL ID / IFSC Code' },
      { k: 'branchDistance', label: '46. Site distance from nearest branch (KM)', inputMode: 'decimal' },
    ],
  },
]

/** Master / Super Master form fields kept on the franchise (Sumit's MasterSteps.tsx). */
const MASTER_GROUPS: Group[] = [
  {
    title: 'Franchise & territory',
    description: 'From the master franchise form',
    fields: [
      { k: 'proposedOperationalTerritory', label: 'Proposed Operational Territory', required: true, wide: true },
      { k: 'applicantType', label: 'Applicant Type', kind: 'select', options: APPLICANT_TYPES_OPTIONS, required: true },
    ],
  },
]

const isMasterTier = (f: ApiFranchise) => f.tier !== 'Franchise'

function initialForm(f: DossierFranchise): Form {
  const d = f.dossier ?? {}
  const form = {} as Form
  for (const g of [...UNIT_GROUPS, ...MASTER_GROUPS]) for (const x of g.fields) form[x.k] = (d as Record<string, string | undefined>)[x.k] ?? ''
  form.signageHeight = d.signageHeight ?? ''
  form.dexterErpUserId = d.dexterErpUserId ?? ''
  form.name = f.name ?? ''
  form.contactMobile = f.contactMobile ?? ''
  form.contactEmail = f.contactEmail ?? ''
  form.bankName = f.bank?.name ?? ''
  form.accountNumber = f.bank?.accountNo ?? ''
  form.ifsc = f.bank?.ifsc ?? ''
  return form
}

// ── Display ──
const unit = (v: string | undefined, u: string) => (v ? `${v} ${u}` : undefined)
function display(f: DossierFranchise, k: FKey): React.ReactNode {
  const d = f.dossier ?? {}
  switch (k) {
    case 'name':
      return f.name
    case 'contactMobile':
      return f.contactMobile ? `+91 ${f.contactMobile.slice(0, 5)} ${f.contactMobile.slice(5)}` : undefined
    case 'contactEmail':
      return f.contactEmail
    case 'bankName':
      return f.bank?.name
    case 'accountNumber':
      return f.bank?.accountNo ? <span className="tabular-nums">{/[Xx•*]/.test(f.bank.accountNo) ? f.bank.accountNo : maskTail(f.bank.accountNo)}</span> : undefined
    case 'ifsc':
      return f.bank?.ifsc
    case 'rbiCategory':
      return d.rbiCategory ? (RBI_LABEL[d.rbiCategory] ? `${d.rbiCategory} · ${RBI_LABEL[d.rbiCategory]}` : d.rbiCategory) : undefined
    case 'totalArea':
    case 'offeredArea':
    case 'carpetArea':
      return unit(d[k], 'sq.ft.')
    case 'depth':
    case 'width':
    case 'height':
    case 'totalFrontage':
    case 'frontageOffered':
      return unit(d[k], 'ft.')
    case 'signageWidth':
      return d.signageWidth || d.signageHeight ? `Width: ${unit(d.signageWidth, 'ft.') ?? '—'}  /  Height: ${unit(d.signageHeight, 'ft.') ?? '—'}` : undefined
    case 'powerHours':
      return d.powerHours ? `${d.powerHours} hours / day` : undefined
    case 'branchDistance':
      return unit(d.branchDistance, 'km')
    default:
      return (d as Record<string, string | undefined>)[k] || undefined
  }
}

function GroupView({ f, g }: { f: DossierFranchise; g: Group }) {
  return (
    <div className="border-t border-line px-4 py-3 first:border-t-0">
      <h3 className="mb-2 text-xs font-semibold text-ink">{g.title}</h3>
      <dl className="grid gap-x-5 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {g.fields.map((x) => {
          const v = display(f, x.k)
          return (
            <div key={x.k} className={x.wide ? 'sm:col-span-2 lg:col-span-3' : undefined}>
              <dt className="text-xs text-muted">{x.label}</dt>
              <dd className="min-w-0 text-[13px] break-words text-ink">{v ?? <span className="text-subtle">—</span>}</dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

/** Dossier fields card on the franchise record overview. */
export function DossierCard({ f, onEdit }: { f: DossierFranchise; onEdit?: () => void }) {
  const master = isMasterTier(f)
  const groups = master ? MASTER_GROUPS : UNIT_GROUPS
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Dossier details"
        icon="fileText"
        description={master ? 'Master franchise form fields' : 'Site, franchise, bank, shop and CRA details (dossier fields 1–46)'}
        action={
          onEdit ? (
            <Button size="sm" variant="ghost" icon="edit" onClick={onEdit}>
              Edit dossier
            </Button>
          ) : null
        }
      />
      {groups.map((g) => (
        <GroupView key={g.title} f={f} g={g} />
      ))}
      {master ? (
        <div className="border-t border-line px-4 py-3">
          <dt className="text-xs text-muted">146 Dexter ERP User ID</dt>
          <dd className="text-[13px] text-ink tabular-nums">{f.dossier?.dexterErpUserId || <span className="text-subtle">Not provisioned yet</span>}</dd>
        </div>
      ) : null}
    </Card>
  )
}

// ── Edit ──
const PIN = /^\d{6}$/
const PHONE = /^[6-9]\d{9}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/i
const digits = (v: string) => v.replace(/\D/g, '')
const masked = (v: string) => /[•*]/.test(v) || /^[Xx]{2,}\d{0,4}$/.test(v.replace(/[\s-]/g, ''))

/** Sumit's dossier save checks (validateStep 1–4, photo optional) and the master form's required fields. */
function validate(form: Form, master: boolean): Partial<Record<FKey, string>> {
  const e: Partial<Record<FKey, string>> = {}
  const groups = master ? MASTER_GROUPS : UNIT_GROUPS
  for (const g of groups) for (const x of g.fields) if (x.required && !form[x.k].trim()) e[x.k] = 'Required'
  if (master) return e
  if (form.pinCode && !PIN.test(form.pinCode)) e.pinCode = 'Enter a 6-digit pin code'
  const lat = Number(form.latitude)
  if (form.latitude && (Number.isNaN(lat) || lat < -90 || lat > 90)) e.latitude = 'Latitude must be between -90 and 90'
  const lng = Number(form.longitude)
  if (form.longitude && (Number.isNaN(lng) || lng < -180 || lng > 180)) e.longitude = 'Longitude must be between -180 and 180'
  if (form.contactMobile && !PHONE.test(digits(form.contactMobile))) e.contactMobile = 'Enter a valid 10-digit number'
  if (form.alternateNumber && !PHONE.test(digits(form.alternateNumber))) e.alternateNumber = 'Enter a valid 10-digit number'
  if (form.contactEmail && !EMAIL.test(form.contactEmail)) e.contactEmail = 'Enter a valid email'
  if (form.ifsc && !IFSC.test(form.ifsc)) e.ifsc = 'IFSC looks like HDFC0001234'
  if (form.accountNumber && !masked(form.accountNumber) && !/^\d{9,18}$/.test(form.accountNumber)) e.accountNumber = 'Account number is 9–18 digits'
  for (const k of ['totalArea', 'offeredArea', 'carpetArea', 'powerHours'] as const) if (form[k] && Number.isNaN(Number(form[k]))) e[k] = 'Enter a number'
  if (form.powerHours && (Number(form.powerHours) < 0 || Number(form.powerHours) > 24)) e.powerHours = 'Between 0 and 24'
  if (form.offeredArea && form.totalArea && Number(form.offeredArea) > Number(form.totalArea)) e.offeredArea = 'Cannot exceed total shop area'
  if (form.branchManagerNumber && !PHONE.test(digits(form.branchManagerNumber))) e.branchManagerNumber = 'Enter a valid 10-digit number'
  if (form.branchDistance && Number.isNaN(Number(form.branchDistance))) e.branchDistance = 'Enter distance in KM'
  return e
}

function Radios({ name, value, options, onChange }: { name: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
      {options.map((o) => (
        <label key={o} className="flex cursor-pointer items-center gap-2 text-[13px] text-ink">
          <input type="radio" name={name} checked={value === o} onChange={() => onChange(o)} className="h-4 w-4 accent-brand-600" />
          {o}
        </label>
      ))}
    </div>
  )
}

export function DossierModal({ f, onClose, onSaved }: { f: DossierFranchise; onClose: () => void; onSaved: (f: ApiFranchise) => void }) {
  const toast = useToast()
  const master = isMasterTier(f)
  const groups = master ? MASTER_GROUPS : UNIT_GROUPS
  const [initial] = useState(() => initialForm(f))
  const [form, setForm] = useState<Form>(initial)
  const [errors, setErrors] = useState<Partial<Record<FKey, string>>>({})
  const [busy, setBusy] = useState(false)
  const put = (k: FKey, v: string) => {
    setForm((x) => ({ ...x, [k]: v }))
    setErrors((x) => ({ ...x, [k]: undefined }))
  }

  const save = async () => {
    const e = validate(form, master)
    setErrors(e)
    if (Object.keys(e).length) {
      toast.error('Please fix the highlighted fields')
      return
    }
    const changed = (k: FKey) => form[k].trim() !== initial[k].trim()
    const dossier: Dossier = {}
    const keys: DKey[] = []
    for (const g of groups) for (const x of g.fields) if (!['name', 'contactMobile', 'contactEmail', 'bankName', 'accountNumber', 'ifsc'].includes(x.k)) keys.push(x.k as DKey)
    if (!master) keys.push('signageHeight')
    for (const k of keys) if (changed(k)) dossier[k] = form[k].trim()
    const body: Record<string, unknown> = {}
    if (Object.keys(dossier).length) body.dossier = dossier
    if (!master) {
      if (changed('name')) body.name = form.name.trim()
      if (changed('contactMobile') && form.contactMobile.trim()) body.contactMobile = digits(form.contactMobile)
      if (changed('contactEmail') && form.contactEmail.trim()) body.contactEmail = form.contactEmail.trim()
      const bank: Record<string, string> = {}
      if (changed('bankName')) bank.name = form.bankName.trim()
      if (changed('ifsc')) bank.ifsc = form.ifsc.trim().toUpperCase()
      if (changed('accountNumber')) bank.accountNo = form.accountNumber.trim()
      if (Object.keys(bank).length) body.bank = bank
    }
    if (!Object.keys(body).length) {
      onClose()
      return
    }
    setBusy(true)
    try {
      const next = await patch<ApiFranchise>(`/franchises/${encodeURIComponent(f.frId)}`, body)
      toast.success('Dossier saved', 'The change is recorded in Governance › Audit.')
      onSaved(next)
    } catch (err) {
      toast.error('Could not save', message(err))
    } finally {
      setBusy(false)
    }
  }

  const control = (x: Def) => {
    const id = `dossier-${x.k}`
    if (x.k === 'signageWidth')
      return (
        <div className="grid grid-cols-2 gap-2">
          <Input id={id} aria-label="Width (ft.)" placeholder="Width (ft.)" value={form.signageWidth} onChange={(ev: React.ChangeEvent<HTMLInputElement>) => put('signageWidth', ev.target.value)} maxLength={20} />
          <Input aria-label="Height (ft.)" placeholder="Height (ft.)" value={form.signageHeight} onChange={(ev: React.ChangeEvent<HTMLInputElement>) => put('signageHeight', ev.target.value)} maxLength={20} />
        </div>
      )
    if (x.kind === 'radio') return <Radios name={id} value={form[x.k]} options={x.options ?? []} onChange={(v) => put(x.k, v)} />
    if (x.kind === 'select')
      return (
        <Select id={id} value={form[x.k]} onChange={(ev: React.ChangeEvent<HTMLSelectElement>) => put(x.k, ev.target.value)} invalid={!!errors[x.k]}>
          <option value="">Select</option>
          {[...new Set([form[x.k], ...(x.options ?? [])])].filter(Boolean).map((o) => (
            <option key={o} value={o}>
              {x.k === 'rbiCategory' && RBI_LABEL[o] ? `${o} · ${RBI_LABEL[o]}` : o}
            </option>
          ))}
        </Select>
      )
    return (
      <Input
        id={id}
        value={form[x.k]}
        inputMode={x.inputMode}
        type={x.inputMode === 'email' ? 'email' : undefined}
        placeholder={x.placeholder}
        maxLength={x.wide ? 500 : 150}
        onChange={(ev: React.ChangeEvent<HTMLInputElement>) => put(x.k, x.k === 'ifsc' ? ev.target.value.toUpperCase() : ev.target.value)}
        invalid={!!errors[x.k]}
      />
    )
  }

  return (
    <Modal
      title="Edit dossier"
      description={`${f.frId} · ${f.name}`}
      onClose={busy ? undefined : onClose}
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            Save dossier
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {groups.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-semibold text-ink">{g.title}</h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.fields.map((x) => (
                <Field
                  key={x.k}
                  label={x.label}
                  htmlFor={`dossier-${x.k}`}
                  required={x.required}
                  error={errors[x.k]}
                  hint={x.k === 'accountNumber' && masked(form.accountNumber) ? 'Masked · leave as is to keep the stored number' : undefined}
                  className={x.wide ? 'sm:col-span-2 lg:col-span-3' : undefined}
                >
                  {control(x)}
                </Field>
              ))}
            </div>
          </section>
        ))}
        {master ? (
          <p className="text-xs text-muted">
            146 Dexter ERP User ID: <span className="tabular-nums text-ink">{f.dossier?.dexterErpUserId || 'Not provisioned yet'}</span> · system provisioned, not editable here.
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
