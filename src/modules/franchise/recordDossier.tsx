import { useState, type ReactNode } from 'react'
import { patch } from '@/lib/api'
import {
  APPLICANT_TYPES_OPTIONS,
  BUSINESS_TYPES,
  DOCUMENTS,
  IMAGE_SLOTS,
  imagesOf,
  LOCATIONS,
  PLANS,
  PROJECT_TYPES,
  RBI_CATEGORIES,
  SITE_TYPES,
  STATES,
  TIS_TYPES,
  type AtmRow,
} from '@/data/applications'
import { RBI_LABEL } from '@/data/franchises'
import { Badge, Button, Card, CardHeader, Field, Input, Modal, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import { Pills } from './portability'
import { maskTail, message, openFile, type ApiFranchise } from './shared'
import { FileBox, fmtSize, type WizFile } from './wizard/fields'
import { AtmTable } from './wizard/unitSteps'
import { Table } from '@/ds/Table'

// Franchise record › dossier fields. Unit franchises show the whole WLA Franchise Application Form as Sumit's dossier
// does (at commit 8d8afe2: numbered fields 1–48, State / City / Circle / Zone,
// applicant photograph, 19 Correspondence Address, Shop Owner, meter type, the 47 / 48 ATM tables, Franchise
// Signature, the 8-document checklist, the 10 PPT images and Office Use). Master / Super Master show the master-form
// fields kept on the franchise (17 Proposed Operational Territory, 22 Applicant Type, 146 Dexter ERP User ID). Stored
// on the franchise (PATCH /franchises/:id { dossier }); 14 / 16 / 18 and the bank fields 20 / 22 / 23 are the
// franchise's own name, contact mobile, email and bank details. Approving an application copies its form in.

export type Dossier = Partial<
  Record<
    | 'siteName'
    | 'district'
    | 'pinCode'
    | 'landmark'
    | 'rbiCategory'
    | 'siteAddress'
    | 'latitude'
    | 'longitude'
    | 'siteType'
    | 'tisType'
    | 'projectType'
    | 'businessType'
    | 'plan'
    | 'existingAtmId'
    | 'nameOnCheque'
    | 'alternateNumber'
    | 'branchName'
    | 'shopStatus'
    | 'totalArea'
    | 'offeredArea'
    | 'carpetArea'
    | 'depth'
    | 'width'
    | 'height'
    | 'totalFrontage'
    | 'frontageOffered'
    | 'signageWidth'
    | 'signageHeight'
    | 'lSignage'
    | 'vsat'
    | 'acOdu'
    | 'shutter'
    | 'powerAvailable'
    | 'powerHours'
    | 'craCoverage'
    | 'craAgency'
    | 'wlaBankName'
    | 'proposedBranch'
    | 'branchManager'
    | 'branchManagerNumber'
    | 'solIfsc'
    | 'branchDistance'
    | 'proposedOperationalTerritory'
    | 'applicantType'
    | 'dexterErpUserId'
    | 'siteState'
    | 'siteCity'
    | 'circle'
    | 'corrAddress'
    | 'corrLandmark'
    | 'corrDistrict'
    | 'corrState'
    | 'corrPin'
    | 'shopOwnerName'
    | 'shopOwnerNumber'
    | 'meterType'
    | 'permanentMeter'
    | 'meterDetail'
    | 'sourcedBy'
    | 'siteNumber'
    | 'siteSourcedBy'
    | 'sourcingCode',
    string
  >
> &
  Partial<Struct>
type FileRef = NonNullable<WizFile>
type DocRow = { status?: '' | 'Yes' | 'No'; file?: FileRef | null }
/** Structured dossier fields (server: franchises/dossier.ts; bounded A–E / A–B rows, 8 documents, 10 images). */
type Struct = {
  applicantPhoto: FileRef | null
  signature: FileRef | null
  nearestAtms: Partial<AtmRow>[] | null
  hitachiAtms: Partial<AtmRow>[] | null
  documents: DocRow[] | null
  images: (FileRef | null)[] | null
}
type SKey = keyof Struct
type DKey = Exclude<keyof Dossier, SKey>
export type DossierFranchise = ApiFranchise & { dossier?: Dossier; bank?: { name?: string; ifsc?: string; accountNo?: string } }

/** Form keys: dossier keys plus the franchise's own fields used as 14 / 16 / 18 / 20 / 22 / 23. */
type FKey = DKey | 'name' | 'contactMobile' | 'contactEmail' | 'bankName' | 'accountNumber' | 'ifsc'
type Form = Record<FKey, string>

type Kind = 'text' | 'select' | 'radio'
type Def = {
  k: FKey
  label: string
  kind?: Kind
  options?: readonly string[]
  /** options that depend on other fields (City / Circle by State) */
  optionsOf?: (form: Form) => readonly string[]
  /** admin-editable master the options come from (System Configuration › Masters); options / optionsOf = offline fallback */
  master?: string
  /** dependent master: parent value (e.g. circles of the site state) */
  masterParentOf?: (form: Form) => string
  /** label that depends on other fields ("Permanent meter detail") */
  labelOf?: (v: (k: FKey) => string | undefined) => string
  inputMode?: 'numeric' | 'decimal' | 'tel' | 'email'
  placeholder?: string
  required?: boolean
  wide?: boolean
}
/** A field group, optionally followed by structured parts (photo, tables, checklist, images) in Sumit's order. */
type Group = { title: string; description: string; fields: Def[]; parts?: SKey[] }

const YN = ['Yes', 'No'] as const
const RBI_OPTIONS = RBI_CATEGORIES

/** Sumit's dossier, in his on-screen order. */
const UNIT_GROUPS: Group[] = [
  {
    title: 'Site Details',
    description: 'Location, applicant photograph and geographic coordinates',
    fields: [
      { k: 'siteName', label: '1. Proposed Site Location Name', required: true },
      { k: 'siteState', label: 'State', kind: 'select', options: STATES, master: 'states' },
      { k: 'siteCity', label: 'City', kind: 'select', optionsOf: (f) => LOCATIONS[f.siteState]?.cities ?? [] },
      {
        k: 'circle',
        label: 'Circle / Zone',
        kind: 'select',
        optionsOf: (f) => LOCATIONS[f.siteState]?.circles ?? [],
        master: 'circles',
        masterParentOf: (f) => f.siteState,
      },
      { k: 'district', label: 'District', required: true },
      { k: 'pinCode', label: '2. Pin Code', inputMode: 'numeric', required: true },
      { k: 'landmark', label: '3. Landmark', required: true },
      { k: 'rbiCategory', label: '4. RBI Category', kind: 'select', options: RBI_OPTIONS, required: true, master: 'rbiCategories' },
      { k: 'siteAddress', label: '5. Site Complete Address', required: true, wide: true },
      { k: 'latitude', label: '6. Site Latitude', inputMode: 'decimal', required: true },
      { k: 'longitude', label: '7. Site Longitude', inputMode: 'decimal', required: true },
    ],
    parts: ['applicantPhoto'],
  },
  {
    title: 'Site configuration',
    description: 'Operating format and WLA franchise model selection',
    fields: [
      { k: 'siteType', label: '8. Site Type', kind: 'radio', options: SITE_TYPES, required: true, master: 'shopFormats' },
      { k: 'tisType', label: '9. TIS Type', kind: 'radio', options: TIS_TYPES, required: true, master: 'tisTypes' },
      { k: 'projectType', label: '10. Project Type', kind: 'select', options: PROJECT_TYPES, required: true, master: 'projectTypes' },
      {
        k: 'businessType',
        label: '11. Business Type',
        kind: 'select',
        options: BUSINESS_TYPES,
        required: true,
        master: 'franchiseEntityTypes',
      },
      { k: 'plan', label: '12. Strategy / Plan / Model Name', kind: 'radio', options: PLANS, required: true, master: 'plans' },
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
    title: '19. Correspondence Address',
    description: 'Address for franchise communication and correspondence',
    fields: [
      { k: 'corrAddress', label: 'Correspondence Address', wide: true },
      { k: 'corrLandmark', label: 'Landmark' },
      { k: 'corrDistrict', label: 'District' },
      { k: 'corrState', label: 'State', kind: 'select', options: STATES, master: 'states' },
      { k: 'corrPin', label: 'Pin', inputMode: 'numeric' },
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
    description: 'Ownership, offered area and physical measurements',
    fields: [
      { k: 'shopOwnerName', label: 'Shop Owner Name' },
      { k: 'shopOwnerNumber', label: 'Shop Owner Number', inputMode: 'tel' },
      { k: 'shopStatus', label: '38. Shop Status', kind: 'radio', options: ['Rented', 'Owned'], master: 'premisesOwnership' },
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
      { k: 'meterType', label: 'Meter type', kind: 'radio', options: ['Permanent', 'Temporary'], master: 'meterTypes' },
      { k: 'powerHours', label: '36. Power Available (in Hours)', inputMode: 'numeric' },
      { k: 'permanentMeter', label: 'Permanent meter detail', labelOf: (v) => `${v('meterType') || 'Permanent'} meter detail` },
      { k: 'meterDetail', label: 'Meter / rating detail' },
    ],
  },
  {
    title: 'CRA / Nearest Branch Details',
    description: 'Cash replenishment coverage and proposed servicing branch',
    fields: [
      { k: 'craCoverage', label: '40. CRA Coverage', kind: 'radio', options: YN },
      { k: 'craAgency', label: '41. CRA Agency Name' },
      { k: 'wlaBankName', label: '42. WLA ATM (settlement) account proposed bank' },
      { k: 'proposedBranch', label: '42. WLA ATM account proposed branch name' },
      { k: 'branchManager', label: '43. Branch Manager Name' },
      { k: 'branchManagerNumber', label: '44. Branch Manager Number', inputMode: 'tel' },
      { k: 'solIfsc', label: '45. Branch SOL ID / IFSC Code' },
      { k: 'branchDistance', label: '46. Site distance from nearest branch (KM)', inputMode: 'decimal' },
    ],
    parts: ['nearestAtms', 'hitachiAtms', 'signature', 'documents', 'images'],
  },
  {
    title: 'Office Use Only',
    description: 'Internal sourcing record',
    fields: [
      { k: 'sourcedBy', label: 'Site Sourcing SSE / SSM Details', wide: true },
      { k: 'siteNumber', label: 'Site Number' },
      { k: 'siteSourcedBy', label: 'Site Sourced By' },
      { k: 'sourcingCode', label: 'Site Sourcing Code' },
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
      {
        k: 'applicantType',
        label: 'Applicant Type',
        kind: 'select',
        options: APPLICANT_TYPES_OPTIONS,
        required: true,
        master: 'applicantTypes',
      },
    ],
  },
]

const isMasterTier = (f: ApiFranchise) => f.tier !== 'Franchise'

function initialForm(f: DossierFranchise): Form {
  const d = f.dossier ?? {}
  const form = {} as Form
  for (const g of [...UNIT_GROUPS, ...MASTER_GROUPS])
    for (const x of g.fields)
      form[x.k] = typeof (d as Record<string, unknown>)[x.k] === 'string' ? ((d as Record<string, string>)[x.k] as string) : ''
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

// ── Structured parts (photo, 47 / 48 tables, signature, checklist, PPT images) ──
const PART_TITLE: Record<SKey, string> = {
  applicantPhoto: 'Latest Color Photograph of Applicant',
  nearestAtms: '47. Nearest ATM Details',
  hitachiAtms: '48. Nearby Hitachi ATM Details',
  signature: 'Franchise Signature',
  documents: 'Checklist for WLA Site',
  images: 'Site Images for PPT',
}
const ROWS = { nearestAtms: 5, hitachiAtms: 2 } as const
const EMPTY_ROW: AtmRow = { atmId: '', bank: '', siteType: '', distance: '', direction: '', avgTxn: '' }
const pad = <T,>(xs: T[] | null | undefined, n: number, empty: () => T): T[] => Array.from({ length: n }, (_, i) => xs?.[i] ?? empty())
const fullRows = (xs: Partial<AtmRow>[] | null | undefined, n: number): AtmRow[] =>
  pad(xs, n, () => ({})).map((r) => ({ ...EMPTY_ROW, ...r }))
const ATM_COLS: { k: keyof AtmRow; h: string }[] = [
  { k: 'atmId', h: 'ATM ID' },
  { k: 'bank', h: 'Bank Name' },
  { k: 'siteType', h: 'Onsite / Offsite' },
  { k: 'distance', h: 'Distance' },
  { k: 'direction', h: 'Direction' },
  { k: 'avgTxn', h: 'Per day Avg. Approx TXN' },
]

function initialStruct(f: DossierFranchise): Struct {
  const d = f.dossier ?? {}
  return {
    applicantPhoto: d.applicantPhoto ?? null,
    signature: d.signature ?? null,
    nearestAtms: fullRows(d.nearestAtms, ROWS.nearestAtms),
    hitachiAtms: fullRows(d.hitachiAtms, ROWS.hitachiAtms),
    documents: pad(d.documents, DOCUMENTS.length, () => ({ status: '' as const, file: null })).map((x) => ({
      status: x.status ?? '',
      file: x.file ?? null,
    })),
    images: imagesOf(d.images),
  }
}

/** A stored file: name, size and Open (authenticated download) when it has a server file id. */
function FileLink({ file, empty = 'Not attached' }: { file?: FileRef | null; empty?: string }) {
  const toast = useToast()
  if (!file) return <span className="text-subtle">{empty}</span>
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
      <span className="min-w-0 break-all text-ink">{file.name}</span>
      <span className="text-caption text-muted">{fmtSize(file.size)}</span>
      {file.fileId ? (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          onClick={() => openFile(file.fileId!).catch((e) => toast.error('Could not open the file', message(e)))}
        >
          Open
        </Button>
      ) : (
        <Badge tone="neutral">Name only</Badge>
      )}
    </span>
  )
}

function AtmRowsView({ rows, n }: { rows?: Partial<AtmRow>[] | null; n: number }) {
  const all = fullRows(rows, n)
  if (!all.some((r) => Object.values(r).some(Boolean)))
    return <p className="text-body text-subtle">No rows entered (A–{String.fromCharCode(64 + n)})</p>
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <Table dense minWidth={640}>
        <thead>
          <tr>
            <th className="w-10">S.N.</th>
            {ATM_COLS.map((c) => (
              <th key={c.k}>{c.h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {all.map((r, i) => (
            <tr key={i}>
              <td className="font-semibold text-brand-700">{String.fromCharCode(65 + i)}</td>
              {ATM_COLS.map((c) => (
                <td key={c.k} className="text-ink">
                  {r[c.k] ? c.k === 'distance' ? `${r[c.k]} km` : r[c.k] : <span className="text-subtle">—</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

function PartView({ d, k }: { d: Dossier; k: SKey }) {
  switch (k) {
    case 'applicantPhoto':
    case 'signature':
      return <FileLink file={d[k]} />
    case 'nearestAtms':
    case 'hitachiAtms':
      return <AtmRowsView rows={d[k]} n={ROWS[k]} />
    case 'documents': {
      const docs = pad(d.documents, DOCUMENTS.length, () => ({}) as DocRow)
      return (
        <ol className="divide-y divide-line rounded-lg border border-line text-body">
          {DOCUMENTS.map((name, i) => (
            <li key={name} className="grid gap-1.5 px-3 py-2 sm:grid-cols-[minmax(0,1fr)_80px_minmax(0,1fr)] sm:items-center">
              <span className="text-ink">
                <span className="mr-1 text-subtle tabular-nums">{i + 1}.</span>
                {name}
              </span>
              <span>
                {docs[i].status ? (
                  <Badge tone={docs[i].status === 'Yes' ? 'success' : 'neutral'}>{docs[i].status}</Badge>
                ) : (
                  <span className="text-subtle">—</span>
                )}
              </span>
              <FileLink file={docs[i].file} empty="No attachment" />
            </li>
          ))}
        </ol>
      )
    }
    case 'images': {
      const imgs = imagesOf(d.images)
      return (
        <div>
          <p className="mb-2 text-xs text-muted">
            {imgs.filter(Boolean).length} of {IMAGE_SLOTS.length} images · keep this order in the PPT
          </p>
          <ol className="grid gap-x-5 gap-y-2 text-body sm:grid-cols-2 lg:grid-cols-3">
            {IMAGE_SLOTS.map((slot, i) => (
              <li key={slot} className="min-w-0">
                <div className="text-xs text-muted">
                  {i + 1}. {slot}
                </div>
                <FileLink file={imgs[i]} />
              </li>
            ))}
          </ol>
        </div>
      )
    }
  }
}

// ── Display ──
// Adds the unit only to a plain number ("12" → "12 ft."); a value that already carries one ("12 ft") is shown as typed.
const unit = (v: string | undefined, u: string) => (v ? (/^\d+(\.\d+)?$/.test(v.trim()) ? `${v} ${u}` : v) : undefined)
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
      return f.bank?.accountNo ? (
        <span className="tabular-nums">{/[Xx•*]/.test(f.bank.accountNo) ? f.bank.accountNo : maskTail(f.bank.accountNo)}</span>
      ) : undefined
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
      return d.signageWidth || d.signageHeight
        ? `Width: ${unit(d.signageWidth, 'ft.') ?? '—'}  /  Height: ${unit(d.signageHeight, 'ft.') ?? '—'}`
        : undefined
    case 'powerHours':
      return d.powerHours ? `${d.powerHours} hours / day` : undefined
    case 'branchDistance':
      return unit(d.branchDistance, 'km')
    default: {
      const v = (d as Record<string, unknown>)[k]
      return typeof v === 'string' && v ? v : undefined
    }
  }
}

const labelOf = (x: Def, v: (k: FKey) => string | undefined) => x.labelOf?.(v) ?? x.label

function GroupView({ f, g, narrow }: { f: DossierFranchise; g: Group; narrow?: boolean }) {
  const raw = (k: FKey) => (f.dossier as Record<string, unknown> | undefined)?.[k] as string | undefined
  return (
    <>
      {g.fields.length ? (
        <div className="border-t border-line px-4 py-3 first:border-t-0">
          <h3 className="mb-2 text-xs font-semibold text-ink">{g.title}</h3>
          <dl className={`grid gap-x-5 gap-y-2.5 sm:grid-cols-2 ${narrow ? '' : 'lg:grid-cols-3'}`}>
            {g.fields.map((x) => {
              const v = display(f, x.k)
              return (
                <div key={x.k} className={x.wide ? (narrow ? 'sm:col-span-2' : 'sm:col-span-2 lg:col-span-3') : undefined}>
                  <dt className="text-xs text-muted">{labelOf(x, raw)}</dt>
                  <dd className="min-w-0 text-body break-words text-ink">{v ?? <span className="text-subtle">—</span>}</dd>
                </div>
              )
            })}
          </dl>
        </div>
      ) : null}
      {g.parts?.map((k) => (
        <div key={k} className="border-t border-line px-4 py-3">
          <h3 className="mb-2 text-xs font-semibold text-ink">{PART_TITLE[k]}</h3>
          <PartView d={f.dossier ?? {}} k={k} />
        </div>
      ))}
    </>
  )
}

/** One section: a header band, then its fields in a 4-column grid (label over value), then its tables / files. */
function Section({ f, g }: { f: DossierFranchise; g: Group }) {
  const raw = (k: FKey) => (f.dossier as Record<string, unknown> | undefined)?.[k] as string | undefined
  return (
    <section className="overflow-hidden rounded-lg border border-line">
      {g.fields.length ? (
        <>
          <h3 className="border-b border-line bg-brand-50 px-4 py-2 text-body font-semibold text-brand-800">{g.title}</h3>
          <dl className="grid gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
            {g.fields.map((x) => {
              const v = display(f, x.k)
              return (
                <div key={x.k} className={x.wide ? 'sm:col-span-2 md:col-span-3 xl:col-span-4' : 'min-w-0'}>
                  <dt className="text-label text-muted">{labelOf(x, raw)}</dt>
                  <dd className="mt-0.5 min-w-0 text-body font-medium break-words text-ink">
                    {v ?? <span className="font-normal text-subtle">—</span>}
                  </dd>
                </div>
              )
            })}
          </dl>
        </>
      ) : null}
      {g.parts?.map((k, i) => (
        <div key={k} className={g.fields.length || i > 0 ? 'border-t border-line' : ''}>
          <h3 className="border-b border-line bg-brand-50 px-4 py-2 text-body font-semibold text-brand-800">{PART_TITLE[k]}</h3>
          <div className="px-4 py-3">
            <PartView d={f.dossier ?? {}} k={k} />
          </div>
        </div>
      ))}
    </section>
  )
}

/**
 * Dossier (client 10.12.2026, "data separation not readable"): three views instead of one long page — Site Details,
 * Franchise Details, Documents & Images. Every section is full width with its own header band, so tables and file
 * names are no longer squeezed. "Office Use Only" (Site ID, Sourced By, Sourcing Code) sits in the strip above.
 */
function DossierSections({ f, groups }: { f: DossierFranchise; groups: Group[] }) {
  const [view, setView] = useState<'site' | 'franchise' | 'docs'>('site')
  const pick = (titles: string[]) => titles.map((t) => groups.find((g) => g.title === t)).filter((g): g is Group => !!g)
  const cra = groups.find((g) => g.title === CRA)
  const views: Record<'site' | 'franchise' | 'docs', Group[]> = {
    site: [
      ...pick(SITE_SIDE.filter((t) => t !== CRA)),
      ...(cra ? [{ ...cra, parts: cra.parts?.filter((k) => k === 'nearestAtms' || k === 'hitachiAtms') }] : []),
    ],
    franchise: [...pick(FR_SIDE), { title: 'Franchise Signature', description: '', fields: [], parts: ['signature'] }],
    docs: [
      { title: 'Checklist for WLA Site', description: '', fields: [], parts: ['documents'] },
      { title: 'Site Images for PPT', description: '', fields: [], parts: ['images'] },
    ],
  }
  const TABS = [
    { v: 'site', label: 'Site Details' },
    { v: 'franchise', label: 'Franchise Details' },
    { v: 'docs', label: 'Documents & Images' },
  ] as const
  return (
    <div className="flex flex-col gap-3 p-3">
      <div role="tablist" className="flex flex-wrap gap-1 rounded-lg bg-surface-2 p-1">
        {TABS.map((t) => (
          <button
            key={t.v}
            type="button"
            role="tab"
            aria-selected={view === t.v}
            onClick={() => setView(t.v)}
            className={`flex-1 rounded-md px-3 py-1.5 text-body font-medium whitespace-nowrap transition ${view === t.v ? 'bg-white text-brand-700 shadow-card' : 'text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {views[view].map((g) => (
        <Section key={g.title} f={f} g={g} />
      ))}
    </div>
  )
}

const CRA = 'CRA / Nearest Branch Details'
const SITE_SIDE = [
  'Site Details',
  'Site configuration',
  'Shop / Site Dimensional Details',
  'Installation readiness',
  'Power availability',
  CRA,
]
const FR_SIDE = ['Franchise Details', '19. Correspondence Address', 'Franchise Bank’s Details']

/** Dossier fields card on the franchise record overview. */
export function DossierCard({ f, onEdit }: { f: DossierFranchise; onEdit?: () => void }) {
  const master = isMasterTier(f)
  const groups = master ? MASTER_GROUPS : UNIT_GROUPS
  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="Dossier details"
        icon="fileText"
        description={
          master
            ? 'Master franchise form fields'
            : 'WLA Franchise Application Form: site, franchise, bank, shop, CRA and nearby ATMs, documents, PPT images (10)'
        }
        action={
          onEdit ? (
            <Button size="sm" variant="edit-outline" icon="edit" onClick={onEdit}>
              Edit dossier
            </Button>
          ) : null
        }
      />
      {master ? groups.map((g) => <GroupView key={g.title} f={f} g={g} />) : <DossierSections f={f} groups={groups} />}
      {master ? (
        <div className="border-t border-line px-4 py-3">
          <dt className="text-xs text-muted">146 Dexter ERP User ID</dt>
          <dd className="text-body text-ink tabular-nums">
            {f.dossier?.dexterErpUserId || <span className="text-subtle">Not provisioned yet</span>}
          </dd>
        </div>
      ) : null}
    </Card>
  )
}

// ── Edit ──
const PIN = /^\d{6}$/
const PHONE = /^[6-9]\d{9}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const IFSC = /^[A-Z]{4}[A-Z0-9]{7}$/i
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
  if (form.corrPin && !PIN.test(form.corrPin)) e.corrPin = 'Enter a 6-digit pin code'
  if (form.shopOwnerNumber && !PHONE.test(digits(form.shopOwnerNumber))) e.shopOwnerNumber = 'Enter a valid 10-digit number'
  if (form.contactEmail && !EMAIL.test(form.contactEmail)) e.contactEmail = 'Enter a valid email'
  if (form.ifsc && !IFSC.test(form.ifsc)) e.ifsc = 'IFSC looks like HDFC0001234'
  if (form.accountNumber && !masked(form.accountNumber) && !/^\d{9,18}$/.test(form.accountNumber))
    e.accountNumber = 'Account number is 9–18 digits'
  for (const k of ['totalArea', 'offeredArea', 'carpetArea', 'powerHours'] as const)
    if (form[k] && Number.isNaN(Number(form[k]))) e[k] = 'Enter a number'
  if (form.powerHours && (Number(form.powerHours) < 0 || Number(form.powerHours) > 24)) e.powerHours = 'Between 0 and 24'
  if (form.offeredArea && form.totalArea && Number(form.offeredArea) > Number(form.totalArea))
    e.offeredArea = 'Cannot exceed total shop area'
  if (form.branchManagerNumber && !PHONE.test(digits(form.branchManagerNumber))) e.branchManagerNumber = 'Enter a valid 10-digit number'
  if (form.branchDistance && Number.isNaN(Number(form.branchDistance))) e.branchDistance = 'Enter distance in KM'
  return e
}

/** A select / radio dossier field whose options come from an admin-editable master (the stored value stays selectable). */
function MasterControl({
  x,
  id,
  form,
  stored,
  put,
  invalid,
}: {
  x: Def
  id: string
  form: Form
  stored?: string
  put: (k: FKey, v: string) => void
  invalid: boolean
}) {
  const parent = x.masterParentOf?.(form)
  const fallback = x.optionsOf?.(form) ?? x.options ?? []
  const got = useMasterOptions(x.master!, { current: [stored, form[x.k]].filter((v): v is string => !!v), parent, fallback }).options
  // a master with no active value yet (e.g. a location list never uploaded) keeps the built-in list
  const opts =
    got.some((o) => !o.inactive) || parent !== undefined ? got : [...fallback.map((v) => ({ value: v, label: v, inactive: false })), ...got]
  if (x.kind === 'radio')
    return (
      <div role="radiogroup" className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
        {opts.map((o) => (
          <label key={o.value} className="flex cursor-pointer items-center gap-2 text-body text-ink">
            <input
              type="radio"
              name={id}
              checked={form[x.k] === o.value}
              onChange={() => put(x.k, o.value)}
              className="h-4 w-4 accent-brand-600"
            />
            {o.label}
          </label>
        ))}
      </div>
    )
  return (
    <Select id={id} value={form[x.k]} onChange={(ev: React.ChangeEvent<HTMLSelectElement>) => put(x.k, ev.target.value)} invalid={invalid}>
      <option value="">Select</option>
      {opts.map((o) => (
        <option key={o.value} value={o.value} disabled={o.inactive && o.value !== form[x.k]}>
          {x.k === 'rbiCategory' && RBI_LABEL[o.value] ? `${o.label} · ${RBI_LABEL[o.value]}` : o.label}
        </option>
      ))}
    </Select>
  )
}

function Radios({
  name,
  value,
  options,
  onChange,
}: {
  name: string
  value: string
  options: readonly string[]
  onChange: (v: string) => void
}) {
  return (
    <div role="radiogroup" className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
      {options.map((o) => (
        <label key={o} className="flex cursor-pointer items-center gap-2 text-body text-ink">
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
  const [initialParts] = useState(() => initialStruct(f))
  const [parts, setParts] = useState<Struct>(initialParts)
  const putPart = <K extends SKey>(k: K, v: Struct[K]) => setParts((x) => ({ ...x, [k]: v }))
  const [errors, setErrors] = useState<Partial<Record<FKey, string>>>({})
  const [busy, setBusy] = useState(false)
  const put = (k: FKey, v: string) => {
    // City and Circle / Zone lists follow the site State (as Sumit's dossier resets them)
    setForm((x) => ({ ...x, [k]: v, ...(k === 'siteState' && v !== x.siteState ? { siteCity: '', circle: '' } : {}) }))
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
    for (const g of groups)
      for (const x of g.fields)
        if (!['name', 'contactMobile', 'contactEmail', 'bankName', 'accountNumber', 'ifsc'].includes(x.k)) keys.push(x.k as DKey)
    if (!master) keys.push('signageHeight')
    for (const k of keys) if (changed(k)) dossier[k] = form[k].trim()
    if (!master)
      for (const g of groups)
        for (const k of g.parts ?? [])
          if (JSON.stringify(parts[k]) !== JSON.stringify(initialParts[k])) Object.assign(dossier, { [k]: parts[k] })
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
          <Input
            id={id}
            aria-label="Width (ft.)"
            placeholder="Width (ft.)"
            value={form.signageWidth}
            onChange={(ev: React.ChangeEvent<HTMLInputElement>) => put('signageWidth', ev.target.value)}
            maxLength={20}
          />
          <Input
            aria-label="Height (ft.)"
            placeholder="Height (ft.)"
            value={form.signageHeight}
            onChange={(ev: React.ChangeEvent<HTMLInputElement>) => put('signageHeight', ev.target.value)}
            maxLength={20}
          />
        </div>
      )
    if (x.master)
      return (
        <MasterControl
          x={x}
          id={id}
          form={form}
          stored={(f.dossier as Record<string, unknown> | undefined)?.[x.k] as string | undefined}
          put={put}
          invalid={!!errors[x.k]}
        />
      )
    if (x.kind === 'radio') return <Radios name={id} value={form[x.k]} options={x.options ?? []} onChange={(v) => put(x.k, v)} />
    if (x.kind === 'select')
      return (
        <Select
          id={id}
          value={form[x.k]}
          onChange={(ev: React.ChangeEvent<HTMLSelectElement>) => put(x.k, ev.target.value)}
          invalid={!!errors[x.k]}
        >
          <option value="">Select</option>
          {[...new Set([form[x.k], ...(x.optionsOf?.(form) ?? x.options ?? [])])].filter(Boolean).map((o) => (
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

  const fileHint = 'PDF / JPG / PNG up to 5 MB'
  const partEdit = (k: SKey): ReactNode => {
    switch (k) {
      case 'applicantPhoto':
      case 'signature':
        return (
          <FileBox
            value={parts[k]}
            onChange={(v) => putPart(k, v)}
            accept={k === 'applicantPhoto' ? 'image/png,image/jpeg' : 'image/png,image/jpeg,application/pdf'}
            hint={k === 'applicantPhoto' ? 'JPG or PNG up to 5 MB' : 'PNG, JPG or PDF · Max 5 MB'}
            entity="Franchise"
            appRef={f.frId}
          />
        )
      case 'nearestAtms':
      case 'hitachiAtms':
        return <AtmTable label={PART_TITLE[k]} rows={fullRows(parts[k], ROWS[k])} onChange={(rows) => putPart(k, rows)} readOnly={false} />
      case 'documents': {
        const docs = parts.documents ?? []
        const upd = (i: number, p: DocRow) =>
          putPart(
            'documents',
            docs.map((d, j) => (j === i ? { ...d, ...p } : d)),
          )
        return (
          <ol className="divide-y divide-line rounded-lg border border-line text-body">
            {DOCUMENTS.map((name, i) => (
              <li key={name} className="grid gap-2 px-3 py-2 md:grid-cols-[minmax(0,1fr)_120px_minmax(0,280px)] md:items-center">
                <span className="text-ink">
                  <span className="mr-1 text-subtle tabular-nums">{i + 1}.</span>
                  {name}
                </span>
                <Pills options={['Yes', 'No'] as const} value={docs[i]?.status || ''} onChange={(v) => upd(i, { status: v })} />
                <FileBox
                  value={docs[i]?.file ?? null}
                  onChange={(v) => upd(i, { file: v, status: v ? 'Yes' : docs[i]?.status })}
                  accept={i === 0 ? '.ppt,.pptx,.pdf' : 'image/*,application/pdf'}
                  maxMb={i === 0 ? 25 : 5}
                  hint={i === 0 ? 'PPT/PDF up to 25 MB' : fileHint}
                  entity="Franchise"
                  appRef={f.frId}
                />
              </li>
            ))}
          </ol>
        )
      }
      case 'images': {
        const imgs = parts.images ?? []
        return (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {IMAGE_SLOTS.map((slot, i) => (
              <div key={slot} className="min-w-0">
                <div className="mb-1 truncate text-xs text-muted" title={slot}>
                  {i + 1}. {slot}
                </div>
                <FileBox
                  value={imgs[i] ?? null}
                  onChange={(v) =>
                    putPart(
                      'images',
                      imgs.map((x, j) => (j === i ? v : x)),
                    )
                  }
                  accept="image/png,image/jpeg"
                  maxMb={10}
                  hint="JPG/PNG up to 10 MB"
                  entity="Franchise"
                  appRef={f.frId}
                />
              </div>
            ))}
          </div>
        )
      }
    }
  }

  return (
    <Modal
      title="Edit dossier"
      description={`${f.frId} · ${f.name}`}
      onClose={busy ? undefined : onClose}
      size="2xl"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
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
                  label={labelOf(x, (k) => form[k])}
                  htmlFor={`dossier-${x.k}`}
                  required={x.required}
                  error={errors[x.k]}
                  hint={
                    x.k === 'accountNumber' && masked(form.accountNumber) ? 'Masked · leave as is to keep the stored number' : undefined
                  }
                  className={x.wide ? 'sm:col-span-2 lg:col-span-3' : undefined}
                >
                  {control(x)}
                </Field>
              ))}
            </div>
            {g.parts?.map((k) => (
              <div key={k} className="mt-4">
                <h4 className="mb-2 text-xs font-semibold text-ink">{PART_TITLE[k]}</h4>
                {partEdit(k)}
              </div>
            ))}
          </section>
        ))}
        {master ? (
          <p className="text-xs text-muted">
            146 Dexter ERP User ID: <span className="tabular-nums text-ink">{f.dossier?.dexterErpUserId || 'Not provisioned yet'}</span> ·
            system provisioned, not editable here.
          </p>
        ) : null}
      </div>
    </Modal>
  )
}
