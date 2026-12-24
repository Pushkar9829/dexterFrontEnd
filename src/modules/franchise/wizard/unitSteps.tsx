// Unit franchise (ATM site) application: steps 1–6 and the review (step 7). Same fields, options, order and rules as
// the current form; DS controls only.
import type { ReactNode } from 'react'
import {
  BUSINESS_TYPES,
  DOCUMENTS,
  IMAGE_SLOTS,
  LOCATIONS,
  PROJECT_TYPES,
  RBI_CATEGORIES,
  SITE_TYPES,
  TIS_TYPES,
  type ApplicationForm,
  type AppStatus,
  type AtmRow,
  type YesNo,
} from '@/data/applications'
import { stepStatus } from './validate'
import { Alert, Badge, Button, Card, Input, Select } from '@/ds/ui'
import { Stat } from '@/ds/kit'
import { Pills } from '../portability'
import { useMasterOptions } from '@/lib/masters'
import { useOnboardingOptions } from '@/data/onboardingMasters'
import { ChoiceF, ComboF, FileBox, FileF, fmtSize, grid2, grid3, Group, SelectF, StepIntro, TextF, type Ctx, type WizFile } from './fields'
import { SourcePicker } from './SourceBy'
import { Table } from '@/ds/Table'
import { Panel } from '@/ds/Panel'

const TONE = { green: 'success', amber: 'warning', red: 'danger' } as const

// ── Step 1 · Site details ──
export function SiteDetails({ c }: { c: Ctx }) {
  const loc = LOCATIONS[c.form.state]
  const o = useOnboardingOptions(c.form)
  const cities = [...new Set([...o.cities, ...(loc?.cities ?? [])])].sort((a, b) => a.localeCompare(b))
  return (
    <div>
      <StepIntro
        num="01"
        title="Site Details"
        sub="Please provide the proposed site location and related details."
        info="Enter accurate site location details to ensure smooth approval and further processing."
      />
      <div className={grid2}>
        <TextF c={c} k="siteName" label="Proposed Site Location Name" req ph="e.g. Shree Sai Financial Services - Pune" />
        <ComboF
          c={c}
          k="state"
          label="State"
          req
          options={o.states}
          ph="Search or select state"
          onValue={(v) => c.set({ state: v, city: '', circle: '', district: '' })}
        />
        <ComboF
          c={c}
          k="district"
          label="District"
          req
          options={o.districts}
          disabled={!c.form.state}
          ph={c.form.state ? 'Search or select district' : 'Select state first'}
          emptyText="No district for this state"
          onValue={(v) => c.set({ district: v, city: '' })}
        />
        <ComboF
          c={c}
          k="city"
          label="City"
          req
          options={cities}
          allowCustom
          disabled={!c.form.district}
          ph={c.form.district ? 'Search, select or type city' : 'Select district first'}
        />
        <ComboF
          c={c}
          k="circle"
          label="Circle / Zone"
          req
          options={loc?.circles ?? []}
          master="circles"
          masterParent={c.form.state}
          allowCustom
          disabled={!c.form.state}
          ph="Search, select or type circle / zone"
        />
        <TextF c={c} k="pinCode" label="Pin Code" req inputMode="numeric" maxLength={6} ph="e.g. 411001" />
        <TextF c={c} k="landmark" label="Landmark" req ph="e.g. Near City Mall, Opp. Petrol Pump" />
        <SelectF c={c} k="rbiCategory" label="RBI Category" req options={RBI_CATEGORIES} master="rbiCategories" ph="Select RBI category" />
        <TextF
          c={c}
          k="siteAddress"
          label="Site Complete Address"
          req
          className="sm:col-span-2"
          ph="Shop no., building, street, area, city, district, state, pincode"
        />
        <TextF c={c} k="latitude" label="Site Latitude" req inputMode="decimal" ph="e.g. 18.5204" />
        <TextF c={c} k="longitude" label="Site Longitude" req inputMode="decimal" ph="e.g. 73.8567" />
        <SelectF c={c} k="siteType" label="Site Type" req options={SITE_TYPES} master="shopFormats" ph="Select site type" />
        <SelectF c={c} k="tisType" label="TIS Type" req options={TIS_TYPES} master="tisTypes" ph="Select TIS type" />
        <SelectF c={c} k="projectType" label="Project Type" req options={PROJECT_TYPES} master="projectTypes" ph="Select project type" />
        <SelectF
          c={c}
          k="businessType"
          label="Business Type"
          req
          options={BUSINESS_TYPES}
          master="franchiseEntityTypes"
          ph="Select business type"
        />
        <ComboF
          c={c}
          k="plan"
          label="Strategy / Plan / Model Name"
          req
          options={o.plans}
          ph="Search or select plan"
          emptyText="No plan — add it in Master Data › Category masters › Plan Type"
        />
        <TextF c={c} k="existingAtmId" label="Existing ATM ID" ph="Enter existing ATM ID (if applicable)" />
        <FileF
          c={c}
          k="applicantPhoto"
          label="Latest Color Photograph of Applicant"
          req
          large
          accept="image/png,image/jpeg"
          maxMb={5}
          hint="JPG or PNG up to 5 MB"
          className="sm:col-span-2"
        />
      </div>
    </div>
  )
}

// ── Step 2 · Franchise & bank ──
export function FranchiseBank({ c }: { c: Ctx }) {
  const o = useOnboardingOptions(c.form)
  return (
    <div className="space-y-5">
      <StepIntro
        num="02"
        title="Franchise & Bank Details"
        sub="Provide registered franchise credentials and sponsoring bank settlement account details."
        info="Settlement account details will be used for daily automated CBR and commission disbursements."
      />
      <Group title="Applicant identity (for KYC)">
        <div className={grid2}>
          <TextF
            c={c}
            k="applicantAuthorizedPersonName"
            label="Applicant Name (as on PAN)"
            req
            ph="Full name exactly as printed on the PAN card"
          />
          <TextF c={c} k="fatherSpouseName" label="Father's / Spouse Name" ph="As on the PAN card" />
          <TextF c={c} k="pan" label="PAN Number" req upper maxLength={10} ph="e.g. ABCDE1234F" />
          <TextF c={c} k="dob" label="Date of Birth" type="date" />
          <TextF
            c={c}
            k="aadhaarLast4"
            label="Aadhaar (last 4 digits)"
            inputMode="numeric"
            maxLength={4}
            ph="e.g. 1234"
            hint="Only the last 4 digits are kept"
          />
        </div>
      </Group>
      <Group title="Franchise information & address">
        <div className={grid2}>
          <TextF c={c} k="franchiseName" num={14} label="Franchise Name" ph="e.g. Sai Financial Enterprise" />
          <TextF c={c} k="nameOnCheque" num={15} label="Franchise Name on Cheque" ph="e.g. Sai Financial Enterprise" />
          <TextF c={c} k="contactNumber" num={16} label="Contact Number" inputMode="tel" ph="10-digit primary mobile number" />
          <TextF c={c} k="alternateNumber" num={17} label="Alternate Number" inputMode="tel" ph="Alternate phone / mobile" />
          <TextF c={c} k="email" num={18} label="Email ID" type="email" className="sm:col-span-2" ph="official@franchise.in" />
          <TextF c={c} k="corrAddress" num={19} label="Correspondence Address" className="sm:col-span-2" ph="Full correspondence address" />
          <TextF c={c} k="corrLandmark" label="Landmark" ph="Nearby landmark" />
          <ComboF
            c={c}
            k="corrState"
            label="State"
            options={o.states}
            ph="Search or select state"
            onValue={(v) => c.set({ corrState: v, corrDistrict: '' })}
          />
          <ComboF
            c={c}
            k="corrDistrict"
            label="District"
            options={o.corrDistricts}
            disabled={!c.form.corrState}
            ph={c.form.corrState ? 'Search or select district' : 'Select state first'}
          />
          <TextF c={c} k="corrPin" label="Pin" inputMode="numeric" maxLength={6} ph="6-digit postal code" />
        </div>
      </Group>
      <Group title="Franchise bank's details">
        <div className={grid2}>
          <ComboF
            c={c}
            k="bankName"
            num={20}
            label="Bank Name"
            options={o.banks}
            ph="Search or select bank"
            onValue={(v) => c.set({ bankName: v, branchName: '' })}
          />
          <ComboF
            c={c}
            k="branchName"
            num={21}
            label="Branch Name"
            options={o.branchesOf(c.form.bankName)}
            allowCustom
            disabled={!c.form.bankName}
            ph={c.form.bankName ? 'Search, select or type branch' : 'Select bank first'}
          />
          <TextF
            c={c}
            k="accountNumber"
            num={22}
            label="Account Number"
            inputMode="numeric"
            ph="Enter bank account number"
            hint={
              isMasked(c.form.accountNumber)
                ? 'Shown masked by the server; the stored number is kept unless you type a new one.'
                : undefined
            }
          />
          <TextF c={c} k="ifsc" num={23} label="IFSC Code" upper ph="e.g. HDFC0001234" />
        </div>
      </Group>
    </div>
  )
}

/** The server returns the account number masked (XXXXXXXX1234); saving the masked value keeps the stored one. */
export const isMasked = (v: string) => !!v && (/[•*]/.test(v) || /^[Xx]{2,}\d{0,4}$/.test(v.replace(/[\s-]/g, '')))

// ── Step 3 · Shop dimensions ──
export function ShopDimensions({ c }: { c: Ctx }) {
  return (
    <div className="space-y-5">
      <StepIntro
        num="03"
        title="Shop / Site Dimensional Details"
        sub="Specify physical shop dimensions, frontage offering, and power facilities."
        info="Physical area requirements must comply with NPCI and bank security standards."
      />
      <Group title="Shop space dimensions & ownership">
        <div className="space-y-3.5">
          <div className={grid2}>
            <TextF c={c} k="shopOwnerName" label="Shop Owner Name" ph="Full name of shop landlord" />
            <TextF c={c} k="shopOwnerNumber" label="Shop Owner Number" inputMode="tel" ph="10-digit mobile number" />
          </div>
          <div className={grid3}>
            <TextF c={c} k="totalArea" num={24} label="Total Shop Area (Sq.ft.)" inputMode="decimal" ph="e.g. 240" />
            <TextF c={c} k="offeredArea" num={25} label="Shop Area Offered (Sq.ft.)" inputMode="decimal" ph="e.g. 120" />
            <TextF c={c} k="carpetArea" num={26} label="Carpet Area (Sq.ft.)" inputMode="decimal" ph="e.g. 110" />
            <TextF c={c} k="depth" num={27} label="Depth" ph="e.g. 12 ft" />
            <TextF c={c} k="width" num={28} label="Width" ph="e.g. 10 ft" />
            <TextF c={c} k="height" num={29} label="Height" ph="e.g. 10 ft" />
          </div>
          <div className={grid2}>
            <TextF c={c} k="totalFrontage" num={30} label="Total Frontage" ph="e.g. 20 ft" />
            <TextF c={c} k="frontageOffered" num={31} label="Frontage Offered" ph="e.g. 10 ft" />
          </div>
          <div className={grid3}>
            <ChoiceF c={c} k="lSignage" num={32} label="'L' Shape Signage" />
            <ChoiceF c={c} k="vsat" num={33} label="V-SAT Antenna" />
            <ChoiceF c={c} k="acOdu" num={34} label="AC ODU Space" />
          </div>
        </div>
      </Group>
      <Group title="Power infrastructure & site facilities">
        <div className={grid2}>
          <ChoiceF c={c} k="powerAvailable" num={35} label="Power Availability" />
          <ChoiceF c={c} k="meterType" label="Meter Type" options={['Permanent', 'Temporary']} master="meterTypes" />
          <TextF c={c} k="meterDetail" label="Meter Reading" ph="Enter meter number and current reading" />
          <TextF c={c} k="powerHours" num={36} label="Power Available (in Hours)" inputMode="numeric" ph="0–24 hours" />
          <TextF c={c} k="signageWidth" num={37} label="Signage Dimension — Width" ph="e.g. 10 ft" />
          <TextF c={c} k="signageHeight" label="Signage Dimension — Height" ph="e.g. 3 ft" />
          <ChoiceF c={c} k="shopStatus" num={38} label="Shop Status" options={['Rented', 'Owned']} master="premisesOwnership" />
          <ChoiceF c={c} k="shutter" num={39} label="Shutter Available" />
        </div>
      </Group>
    </div>
  )
}

// ── Step 4 · CRA & ATMs ──
export function AtmTable({
  rows,
  onChange,
  readOnly,
  label,
}: {
  rows: AtmRow[]
  onChange: (rows: AtmRow[]) => void
  readOnly: boolean
  label: string
}) {
  const upd = (i: number, k: keyof AtmRow, v: string) => onChange(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))
  // site type = the admin-editable 'atmLocationTypes' master; the rows' stored values stay selectable
  const siteTypes = useMasterOptions('atmLocationTypes', {
    current: rows.map((r) => r.siteType).filter(Boolean),
    fallback: ['Onsite', 'Offsite'],
  }).options
  const cell = (i: number, k: Exclude<keyof AtmRow, 'siteType'>, ph: string, inputMode?: 'decimal' | 'numeric') => (
    <Input
      aria-label={`${label} row ${String.fromCharCode(65 + i)} ${ph}`}
      value={rows[i][k]}
      placeholder={readOnly ? undefined : ph}
      inputMode={inputMode}
      disabled={readOnly}
      onChange={(e: React.ChangeEvent<HTMLInputElement>) => upd(i, k, e.target.value)}
    />
  )
  return (
    <div className="overflow-x-auto rounded-lg border border-line">
      <Table dense minWidth={780}>
        <thead>
          <tr>
            <th className="w-12 text-center">Row</th>
            <th>ATM ID</th>
            <th>Bank Name</th>
            <th className="w-36">Site Type</th>
            <th className="w-28">Distance (KM)</th>
            <th className="w-32">Direction</th>
            <th className="w-32">Avg. Daily TXN</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="text-center font-semibold text-brand-700">{String.fromCharCode(65 + i)}</td>
              <td>{cell(i, 'atmId', 'ATM ID')}</td>
              <td>{cell(i, 'bank', 'Bank name')}</td>
              <td>
                <Select
                  aria-label={`${label} row ${String.fromCharCode(65 + i)} site type`}
                  value={r.siteType}
                  disabled={readOnly}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => upd(i, 'siteType', e.target.value)}
                >
                  <option value="">Select type</option>
                  {siteTypes.map((o) => (
                    <option key={o.value} value={o.value} disabled={o.inactive && o.value !== r.siteType}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </td>
              <td>{cell(i, 'distance', 'km', 'decimal')}</td>
              <td>{cell(i, 'direction', 'Direction')}</td>
              <td>{cell(i, 'avgTxn', 'TXN count', 'numeric')}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

export function CraAtms({ c }: { c: Ctx }) {
  const o = useOnboardingOptions(c.form)
  const f = c.form
  return (
    <div className="space-y-5">
      <StepIntro
        num="04"
        title="CRA & Nearby ATM Details"
        sub="Enter cash replenishment agency details and benchmark competitor / Hitachi ATMs."
        info="Surrounding ATM performance benchmarks are required for projected volume feasibility."
      />
      <Group title="CRA & nearest sponsoring branch details">
        <div className={grid2}>
          <ChoiceF c={c} k="craCoverage" num={40} label="CRA Coverage" />
          <ComboF
            c={c}
            k="craAgency"
            num={41}
            label="CRA Agency Name"
            options={o.craAgencies}
            ph="Search or select CRA agency"
            emptyText="Not in the CRA agency master"
          />
          <div className="sm:col-span-2">
            <p className="mb-1.5 text-label font-medium text-ink">
              <span className="mr-1 text-subtle tabular-nums">42.</span>WLA ATM Settlement Account — Proposed Bank &amp; Branch
            </p>
            <div className="grid grid-cols-2 gap-x-5">
              <ComboF
                c={c}
                k="wlaBankName"
                label="Bank Name"
                options={o.banks}
                ph="Search or select bank"
                onValue={(v) => c.set({ wlaBankName: v, proposedBranch: '' })}
              />
              <ComboF
                c={c}
                k="proposedBranch"
                label="Branch Name"
                options={o.branchesOf(f.wlaBankName)}
                allowCustom
                disabled={!f.wlaBankName}
                ph={f.wlaBankName ? 'Search, select or type branch' : 'Select bank first'}
              />
            </div>
          </div>
          <TextF c={c} k="branchManager" num={43} label="Branch Manager Name" ph="Enter Branch Manager name" />
          <TextF c={c} k="branchManagerNumber" num={44} label="Branch Manager Number" inputMode="tel" ph="10-digit contact number" />
          <TextF c={c} k="solIfsc" num={45} label="Branch SOL ID / IFSC Code" ph="Enter branch SOL ID or IFSC code" />
          <TextF c={c} k="branchDistance" num={46} label="Site Distance from Nearest Branch (KM)" inputMode="decimal" ph="e.g. 1.2" />
        </div>
      </Group>
      <Group title="47 · Nearest competitor ATM details (rows A–E)" aside="Benchmark competitor ATM rows A through E">
        <div className="space-y-3">
          <ChoiceF
            c={c}
            k="nearbyAtmAvailable"
            label="Is there an ATM nearby?"
            onValue={(v) => c.set({ nearbyAtmAvailable: v as 'Yes' | 'No', noNearbyAtmConfirmed: undefined })}
          />
          {f.nearbyAtmAvailable === 'Yes' ? (
            <AtmTable
              label="Competitor ATMs"
              rows={f.nearestAtms}
              onChange={(rows) => c.set({ nearestAtms: rows })}
              readOnly={c.readOnly}
            />
          ) : f.nearbyAtmAvailable === 'No' ? (
            <div
              className={
                'rounded-lg border px-3 py-2.5 ' +
                (c.errors.noNearbyAtmConfirmed ? 'border-danger-600/60 bg-danger-50/40' : 'border-line bg-sunken/30')
              }
            >
              <Pills
                label="Confirm: there is no ATM near this site?"
                options={['Yes', 'No'] as const}
                value={f.noNearbyAtmConfirmed === true ? 'Yes' : f.noNearbyAtmConfirmed === false ? 'No' : ''}
                disabled={c.readOnly}
                error={c.errors.noNearbyAtmConfirmed}
                onChange={(v) => c.set({ noNearbyAtmConfirmed: v === 'Yes' })}
              />
              {f.noNearbyAtmConfirmed === false ? (
                <p className="mt-1 text-caption text-danger-700">
                  Not confirmed — the application cannot be submitted. If there is an ATM nearby, answer "Yes" above and enter it.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-label text-muted">
              Answer Yes to enter the nearby ATMs (at least one row with distance), or No and confirm.
            </p>
          )}
        </div>
      </Group>
      <Group title="48 · Nearby Hitachi ATM details (rows A–B)" aside="Nearby Hitachi network ATM rows A and B">
        <AtmTable label="Hitachi ATMs" rows={c.form.hitachiAtms} onChange={(rows) => c.set({ hitachiAtms: rows })} readOnly={c.readOnly} />
      </Group>
      <Group>
        <FileF
          c={c}
          k="signature"
          label="Franchise Signature Proof"
          accept="image/png,image/jpeg,application/pdf"
          maxMb={5}
          hint="PNG, JPG or PDF · Max 5 MB"
          className="max-w-md"
        />
        <p className="mt-1 text-caption text-muted">Upload authorized signatory signature photocopy or digital sign.</p>
      </Group>
    </div>
  )
}

// ── Step 5 · Documents checklist ──
export function Documents({ c }: { c: Ctx }) {
  const upd = (i: number, patch: Partial<ApplicationForm['documents'][number]>) =>
    c.set((f) => ({ documents: f.documents.map((d, j) => (j === i ? { ...d, ...patch } : d)) }))
  return (
    <div className="space-y-4">
      <StepIntro
        num="05"
        title="Checklist for WLA Site"
        sub="Please review the document checklist and upload self-attested photocopies."
        info="All 8 statutory documents must be verified and marked prior to compliance clearance."
      />
      <Card className="overflow-x-auto">
        <Table dense minWidth={760}>
          <thead>
            <tr>
              <th>Document checklist</th>
              <th className="w-40">Status (Yes / No)</th>
              <th className="w-80">Upload document</th>
            </tr>
          </thead>
          <tbody>
            {DOCUMENTS.map((doc, i) => {
              const d = c.form.documents[i]
              return (
                <tr key={doc} className="align-top">
                  <td>
                    <p className="font-medium text-ink">
                      <span className="mr-1 text-subtle tabular-nums">{i + 1}.</span>
                      {doc}
                    </p>
                    <p className="mt-0.5 text-caption text-muted">
                      {d.file ? `Uploaded: ${d.file.name} (${fmtSize(d.file.size)})` : 'Awaiting upload · Self-attested photocopy required'}
                    </p>
                  </td>
                  <td>
                    <Pills
                      options={['Yes', 'No'] as const}
                      value={(d.status || '') as Exclude<YesNo, ''> | ''}
                      disabled={c.readOnly}
                      onChange={(v) => upd(i, { status: v })}
                    />
                  </td>
                  <td>
                    <FileBox
                      value={d.file as WizFile}
                      onChange={(f) => upd(i, { file: f, status: f ? 'Yes' : d.status })}
                      accept={i === 0 ? '.ppt,.pptx,.pdf' : 'image/*,application/pdf'}
                      maxMb={i === 0 ? 25 : 5}
                      hint={i === 0 ? 'PPT/PDF up to 25 MB' : 'PDF/Image up to 5 MB'}
                      disabled={c.readOnly}
                      appRef={c.appRef}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Card>
      <Group title="GST / MSME information" aside="GST certificate and MSME certificate are stored separately on the application">
        <div className={grid2}>
          <SelectF
            c={c}
            k="gstMsmeType"
            label="Registration available"
            options={['GST', 'MSME', 'Both', 'Not available']}
            master="gstMsmeRegistration"
            ph="Select GST / MSME"
          />
          {c.form.gstMsmeType === 'GST' || c.form.gstMsmeType === 'Both' ? (
            <TextF c={c} k="gstin" label="GSTIN" upper maxLength={15} ph="15-character GSTIN" />
          ) : (
            <div className="hidden sm:block" />
          )}
          {c.form.gstMsmeType === 'GST' || c.form.gstMsmeType === 'Both' ? (
            <div>
              <p className="mb-1.5 text-label font-medium text-ink">GST Certificate</p>
              <FileBox
                value={(c.form.documents[5]?.file ?? null) as WizFile}
                onChange={(f) => upd(5, { file: f, status: f ? 'Yes' : (c.form.documents[5]?.status ?? '') })}
                accept="image/*,application/pdf"
                maxMb={5}
                hint="PDF/Image up to 5 MB"
                disabled={c.readOnly}
                appRef={c.appRef}
              />
              <p className="mt-1 text-caption text-muted">
                Same file as checklist row 6. Not ready? Submit without it — GST can be uploaded later from the application record (status
                stays Pending).
              </p>
            </div>
          ) : null}
          {c.form.gstMsmeType === 'MSME' || c.form.gstMsmeType === 'Both' ? (
            <>
              <TextF c={c} k="msmeNumber" label="MSME / Udyam Registration No." upper maxLength={19} ph="e.g. UDYAM-UP-01-0001234" />
              <FileF
                c={c}
                k="msmeCertificate"
                label="MSME Certificate"
                accept="image/*,application/pdf"
                maxMb={5}
                hint="PDF/Image up to 5 MB"
              />
            </>
          ) : null}
          {c.form.gstMsmeType === 'Not available' ? (
            <p className="text-label text-muted sm:col-span-2">
              GST can be uploaded after registration from the application record; it shows as Pending in Master Data and KYC until then.
            </p>
          ) : null}
        </div>
      </Group>
      <Alert tone="info">
        <strong>Note:</strong> All submitted documents must be self-attested photocopies with signature and date stamp.
      </Alert>
    </div>
  )
}

// ── Step 6 · Images & office use ──
export function ImagesOffice({ c }: { c: Ctx }) {
  const uploaded = c.form.images.filter(Boolean).length
  return (
    <div className="space-y-5">
      <StepIntro
        num="06"
        title="Images for Making the PPT"
        sub={`Upload each view in the sequence below (${uploaded} of ${IMAGE_SLOTS.length} images uploaded).`}
        info="Site photographs must be embedded sequentially in the site approval committee PPT."
      />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {IMAGE_SLOTS.map((slot, i) => {
          const has = !!c.form.images[i]
          return (
            <div key={slot} className="rounded-lg border border-line p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-body font-medium text-ink" title={slot}>
                  <span className="mr-1 text-subtle tabular-nums">{i + 1}.</span>
                  {slot}
                </span>
                <Badge tone={has ? 'success' : 'neutral'}>{has ? 'Uploaded' : 'Pending'}</Badge>
              </div>
              <FileBox
                value={c.form.images[i] as WizFile}
                onChange={(f) => c.set((form) => ({ images: form.images.map((x, j) => (j === i ? f : x)) }))}
                accept="image/png,image/jpeg"
                maxMb={10}
                hint="JPG/PNG up to 10 MB"
                disabled={c.readOnly}
                appRef={c.appRef}
              />
            </div>
          )
        })}
      </div>
      {c.applicant ? null : (
        <Group title="Office use only · Site sourcing SSE / SSM details">
          <div className={grid3}>
            <TextF c={c} k="siteNumber" label="Site Number" req ph="e.g. SIT-JAI-0001" />
            <SourcePicker c={c} label="Site Sourced By" typeKey="sourcedByType" nameKey="sourcedBy" codeKey="sourcedByCode" />
            <TextF c={c} k="sourcingCode" label="Site Sourcing Code" ph="e.g. SRC-PUN-019" />
          </div>
        </Group>
      )}
    </div>
  )
}

// ── Step 7 · Review ──
const c_gst = (f: ApplicationForm) =>
  f.gstMsmeType
    ? [
        f.gstMsmeType,
        f.gstin ? `GSTIN ${f.gstin}` : '',
        f.documents[5]?.file ? 'GST cert. uploaded' : f.gstMsmeType === 'GST' || f.gstMsmeType === 'Both' ? 'GST cert. pending' : '',
        f.msmeCertificate ? 'MSME cert. uploaded' : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
function V({ v, empty = 'Not entered' }: { v: ReactNode; empty?: string }) {
  if (v == null || v === '' || v === false) return <Badge tone="warning">{empty}</Badge>
  return <span className="font-medium text-ink">{v}</span>
}
const join = (...xs: string[]) => (xs.some(Boolean) ? xs.map((x) => x || '—').join(' / ') : '')

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-sunken/30 px-3 py-2">
      <p className="text-caption text-muted">{label}</p>
      <div className="mt-0.5 text-body break-words">{children}</div>
    </div>
  )
}

function Section({
  n,
  title,
  icon,
  f,
  onEdit,
  note,
  children,
}: {
  n: number
  title: string
  icon: string
  f: ApplicationForm
  onEdit?: () => void
  note?: string
  children: ReactNode
}) {
  const st = stepStatus(n, f)
  return (
    <Panel
      icon={icon}
      title={`${String(n).padStart(2, '0')} · ${title}`}
      description={<Badge tone={TONE[st.tone]}>{st.label}</Badge>}
      action={
        onEdit ? (
          <Button size="sm" variant="edit-outline" icon="edit" onClick={onEdit}>
            Edit section
          </Button>
        ) : null
      }
    >
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      {note ? (
        <Alert tone="warning" className="mt-3">
          {note}
        </Alert>
      ) : null}
    </Panel>
  )
}

export function Review({ form: f, status, onEdit }: { form: ApplicationForm; status: AppStatus; onEdit?: (step: number) => void }) {
  const docs = f.documents.filter((d) => d.file).length
  const imgs = f.images.filter(Boolean).length
  const photos = (f.applicantPhoto ? 1 : 0) + (f.signature ? 1 : 0)
  const atmFilled = (rows: AtmRow[]) => rows.filter((r) => r.atmId).length
  const docPair = (a: number, b: number) =>
    `${f.documents?.[a]?.file ? '✓ Uploaded' : 'Not uploaded'} / ${f.documents?.[b]?.file ? '✓ Uploaded' : 'Not uploaded'}`
  const edit = (n: number) => (onEdit ? () => onEdit(n) : undefined)
  const acct = f.accountNumber ? `••••${f.accountNumber.slice(-4)}` : ''
  return (
    <div className="space-y-4">
      <StepIntro
        num="07"
        title="Review & Submit"
        sub="Please review all entered application details before final submission."
        info="Ensure all mandatory details and documents are verified before final submission."
      />
      <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Application status" value={status === 'Draft' ? 'Draft · Ready to submit' : status} />
        <Stat label="Document uploads" value={`${docs} of 8 uploaded`} />
        <Stat label="PPT images" value={`${imgs} of ${IMAGE_SLOTS.length} uploaded`} />
        <Stat label="Photo & signature" value={`${photos} of 2 attached`} />
      </div>

      <Section n={1} title="Site Details" icon="mapPin" f={f} onEdit={edit(1)}>
        <Item label="Proposed Site Location Name">
          <V v={f.siteName} />
        </Item>
        <Item label="Site Complete Address">
          <V v={f.siteAddress} />
        </Item>
        <Item label="State / City / District">
          <V v={join(f.state, f.city, f.district)} />
        </Item>
        <Item label="Circle / Zone · Pin Code">
          <V v={f.circle || f.pinCode ? `${f.circle || '—'} · ${f.pinCode || '—'}` : ''} />
        </Item>
        <Item label="Landmark">
          <V v={f.landmark} />
        </Item>
        <Item label="RBI Category">
          <V v={f.rbiCategory} empty="Not selected" />
        </Item>
        <Item label="Site Latitude / Longitude">
          <V v={join(f.latitude, f.longitude)} />
        </Item>
        <Item label="Site Type / TIS Type">
          <V v={join(f.siteType, f.tisType)} />
        </Item>
        <Item label="Project Type / Business Type">
          <V v={join(f.projectType, f.businessType)} />
        </Item>
        <Item label="Strategy / Plan / Model Name">
          <V v={f.plan} empty="Not selected" />
        </Item>
        <Item label="Existing ATM ID">
          <V v={f.existingAtmId || 'Not applicable'} />
        </Item>
        <Item label="Applicant Photo">
          <V v={f.applicantPhoto?.name} empty="Not uploaded" />
        </Item>
      </Section>

      <Section n={2} title="Franchise & Bank" icon="landmark" f={f} onEdit={edit(2)}>
        <Item label="Franchise Name">
          <V v={f.franchiseName} />
        </Item>
        <Item label="Franchise Name on Cheque">
          <V v={f.nameOnCheque} />
        </Item>
        <Item label="Applicant (as on PAN) / PAN">
          <V v={join(f.applicantAuthorizedPersonName, f.pan)} />
        </Item>
        <Item label="Father's / Spouse Name / DOB">
          <V v={join(f.fatherSpouseName, f.dob)} />
        </Item>
        <Item label="Aadhaar (last 4)">
          <V v={f.aadhaarLast4 ? `•••• •••• ${f.aadhaarLast4}` : ''} />
        </Item>
        <Item label="Contact Number / Alternate">
          <V v={join(f.contactNumber, f.alternateNumber)} />
        </Item>
        <Item label="Email ID">
          <V v={f.email} />
        </Item>
        <Item label="Correspondence Address / Landmark">
          <V v={join(f.corrAddress, f.corrLandmark)} />
        </Item>
        <Item label="District / State / Pin">
          <V v={join(f.corrDistrict, f.corrState, f.corrPin)} />
        </Item>
        <Item label="Bank Name / Branch Name">
          <V v={join(f.bankName, f.branchName)} />
        </Item>
        <Item label="Account Number / IFSC Code">
          <V v={f.accountNumber || f.ifsc ? `${acct || '—'} / ${f.ifsc || '—'}` : ''} />
        </Item>
      </Section>

      <Section n={3} title="Shop Dimensions" icon="store" f={f} onEdit={edit(3)}>
        <Item label="Shop Owner Name / Number">
          <V v={join(f.shopOwnerName, f.shopOwnerNumber)} />
        </Item>
        <Item label="Total / Offered / Carpet Area (Sq.ft.)">
          <V v={join(f.totalArea, f.offeredArea, f.carpetArea)} />
        </Item>
        <Item label="Depth / Width / Height">
          <V v={join(f.depth, f.width, f.height)} />
        </Item>
        <Item label="Total Frontage / Frontage Offered">
          <V v={join(f.totalFrontage, f.frontageOffered)} />
        </Item>
        <Item label="'L' Signage / V-SAT / AC ODU Space">
          <V v={join(f.lSignage, f.vsat, f.acOdu)} />
        </Item>
        <Item label="Power Availability / Meter Type">
          <V v={join(f.powerAvailable, f.meterType)} />
        </Item>
        <Item label="Meter Reading">
          <V v={f.meterDetail} />
        </Item>
        <Item label="Power Available (Hours / Day)">
          <V v={f.powerHours ? `${f.powerHours} hours` : ''} />
        </Item>
        <Item label="Signage Width / Height">
          <V v={join(f.signageWidth, f.signageHeight)} />
        </Item>
        <Item label="Shop Status / Shutter Available">
          <V v={join(f.shopStatus, f.shutter)} />
        </Item>
      </Section>

      <Section n={4} title="CRA & ATMs" icon="shield" f={f} onEdit={edit(4)}>
        <Item label="CRA Coverage / Agency Name">
          <V v={f.craCoverage || f.craAgency ? `${f.craCoverage || '—'} / ${f.craAgency || '—'}` : ''} empty="Not selected / Not entered" />
        </Item>
        <Item label="GST / MSME">
          <V v={c_gst(f)} empty="Not selected" />
        </Item>
        <Item label="WLA Settlement Bank / Branch">
          <V v={join(f.wlaBankName ?? '', f.proposedBranch)} />
        </Item>
        <Item label="ATM Nearby">
          <V
            v={
              f.nearbyAtmAvailable === 'No'
                ? f.noNearbyAtmConfirmed
                  ? 'No ATM nearby (confirmed)'
                  : 'No — not confirmed'
                : f.nearbyAtmAvailable
            }
            empty="Not answered"
          />
        </Item>
        <Item label="Branch Manager Name / Number">
          <V v={join(f.branchManager, f.branchManagerNumber)} />
        </Item>
        <Item label="Branch SOL ID / IFSC · Distance (KM)">
          <V v={f.solIfsc || f.branchDistance ? `${f.solIfsc || '—'} · ${f.branchDistance ? f.branchDistance + ' km' : '—'}` : ''} />
        </Item>
        <Item label="Nearest ATM Benchmark Rows">
          <V v={atmFilled(f.nearestAtms) ? `${atmFilled(f.nearestAtms)} of 5 rows entered` : ''} empty="Rows A–E: unentered" />
        </Item>
        <Item label="Nearby Hitachi ATM Rows">
          <V v={atmFilled(f.hitachiAtms) ? `${atmFilled(f.hitachiAtms)} of 2 rows entered` : ''} empty="Rows A–B: unentered" />
        </Item>
        <Item label="Franchise Signature Proof">
          <V v={f.signature?.name} empty="Not uploaded" />
        </Item>
      </Section>

      <Section
        n={5}
        title="Documents"
        icon="fileText"
        f={f}
        onEdit={edit(5)}
        note={
          f.documents.every((d) => !d.status)
            ? 'All eight document Yes / No statuses are unselected. All documents should be a self-attested photocopy.'
            : f.documents.some((d) => !d.status)
              ? 'Some document Yes / No statuses are unselected. All documents should be a self-attested photocopy.'
              : undefined
        }
      >
        <Item label="PPT / PAN Card">
          <V v={docPair(0, 1)} />
        </Item>
        <Item label="Aadhar Card / Pass-book or cancel Cheque">
          <V v={docPair(2, 3)} />
        </Item>
        <Item label="Six months Bank Statement / GST Certificate">
          <V v={docPair(4, 5)} />
        </Item>
        <Item label="Other Business proof / Rent Agreement Copy">
          <V v={docPair(6, 7)} />
        </Item>
      </Section>

      <Section
        n={6}
        title="Images & Office Use"
        icon="image"
        f={f}
        onEdit={edit(6)}
        note={`Please ensure that photographs follow the 1 to ${IMAGE_SLOTS.length} sequence when finalizing PPT site proposal.`}
      >
        <Item label="Site Survey Photographs for PPT">
          <V
            v={imgs ? `${imgs} of ${IMAGE_SLOTS.length} photo slots uploaded` : ''}
            empty={`All ${IMAGE_SLOTS.length} photo slots awaiting upload`}
          />
        </Item>
        <Item label="PPT Sequence Coverage">Shop and road views, inner view, shutter, terrace (V-SAT space) and Google map</Item>
        <Item label="Site Sourcing Verification Details">
          <V v={f.siteNumber || f.sourcedBy || f.sourcingCode ? 'Entered' : ''} empty="Office use only · Not entered" />
        </Item>
        <Item label="Site Number / Sourced By / Sourcing Code">
          <V
            v={join(
              f.siteNumber,
              f.sourcedBy ? `${f.sourcedBy}${f.sourcedByCode ? ` (${f.sourcedByType ?? ''} ${f.sourcedByCode})` : ''}` : '',
              f.sourcingCode,
            )}
            empty="—"
          />
        </Item>
      </Section>
    </div>
  )
}
