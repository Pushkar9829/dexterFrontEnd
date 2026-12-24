// Master / Super Master franchise application, sections A–L. Same fields, serial numbers, options and order as the
// current form; DS controls only.
import {
  APPLICANT_TYPES_OPTIONS,
  APPLICATION_SOURCES,
  BANK_ACCOUNT_TYPES,
  BUSINESS_NATURES,
  CHEQUE_FACILITY_OPTIONS,
  FRANCHISE_CATEGORIES,
  FRANCHISE_LOGIN_STATUSES,
  GENDER_OPTIONS,
  INCOME_RANGES,
  INTERNAL_DECISION_OPTIONS,
  INVESTMENT_RANGES,
  KYC_VERIFICATION_STATUSES,
  MARITAL_STATUS_OPTIONS,
  OFFICE_OWNERSHIPS,
  PAYMENT_MODES,
  PAYMENT_PURPOSES,
  QUALIFICATIONS,
  SUBMISSION_STATUS_OPTIONS,
  TERRITORY_EXCLUSIVITIES,
  TERRITORY_MAPPING_STATUSES,
  TERRITORY_TYPES,
  type ApplicationForm,
} from '@/data/applications'
import { apiEnabled } from '@/lib/api'
import { Alert, Field, Input } from '@/ds/ui'
import { Stat } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { Pills } from '../portability'
import { useOnboardingOptions } from '@/data/onboardingMasters'
import { ChoiceF, ComboF, FileF, grid2, grid3, Group, lbl, SelectF, StepIntro, TextF, type Ctx } from './fields'
import { SourcePicker } from './SourceBy'

/** DS icon per section (A–L), in the order of the current form's MASTER_SECTIONS. */
export const MASTER_ICON: Record<string, string> = {
  A: 'building',
  B: 'fileText',
  C: 'user',
  D: 'mapPin',
  E: 'briefcase',
  F: 'shield',
  G: 'landmark',
  H: 'users',
  I: 'edit',
  J: 'receipt',
  K: 'settings',
  L: 'listChecks',
}

/** A value the system fills in (not typed by the applicant). The current form showed made-up sample IDs here. */
function SystemValue({ num, label, value, empty }: { num: number; label: string; value: string; empty: string }) {
  return (
    <Field label={lbl(num, label)}>
      <div className="flex min-h-8 items-center gap-2 rounded-lg border border-line bg-sunken/60 px-2.5 py-1 text-body">
        <Icon name="lock" size={13} className="shrink-0 text-subtle" />
        {value ? <span className="font-mono text-ink">{value}</span> : <span className="text-muted">{empty}</span>}
      </div>
    </Field>
  )
}

// ── A · Franchise & Territory ──
export function MasterFranchiseTerritory({ c }: { c: Ctx }) {
  const isSuper = c.form.franchiseCategory === 'Super Master Franchise'
  const o = useOnboardingOptions(c.form)
  const src = c.form.applicationSource
  return (
    <div>
      <StepIntro
        num="01"
        title="Franchise & Territory"
        sub="Master & Super Master franchise classification, assigned operational zone, and sourcing channels."
        info="Ensure accurate territory and category details for smooth territorial mapping."
      />
      <div className={grid2}>
        <SystemValue
          num={9}
          label={isSuper ? 'Super Master Franchise ID' : 'Master Franchise ID'}
          value={c.form.masterFranchiseId}
          empty="Assigned by the system when the application is approved"
        />
        <TextF c={c} k="partnerId" label="Partner ID" ph="e.g. PTN-2026-0891" hint="External legacy or corporate sponsor ID (Optional)" />
        <TextF
          c={c}
          k="franchiseName"
          num={10}
          label="Franchise Name"
          req
          ph="e.g. Shree Sai Financial Services"
          hint="Primary operating business / network display brand"
        />
        <SelectF
          c={c}
          k="franchiseCategory"
          master="applicationCategories"
          masterFilter={{ field: 'forms', value: 'masterForm' }}
          num={11}
          label="Franchise Category"
          req
          options={FRANCHISE_CATEGORIES}
          ph="Select Franchise Tier"
        />
        <SelectF
          c={c}
          k="territoryType"
          master="territoryTypes"
          num={12}
          label="Territory Type"
          req
          options={TERRITORY_TYPES}
          ph="Select territory type"
          hint="Scope of network jurisdiction"
        />
        <ComboF
          c={c}
          k="state"
          num={13}
          label="State"
          req
          options={o.states}
          ph="Search or select state"
          onValue={(v) => c.set({ state: v, district: '' })}
        />
        <TextF c={c} k="regionZone" num={14} label="Region / Zone" ph="e.g. Western Maharashtra / North Zone" />
        <ComboF
          c={c}
          k="district"
          num={15}
          label="District"
          req
          options={o.districts}
          disabled={!c.form.state}
          ph={c.form.state ? 'Search or select district' : 'Select state first'}
        />
        <TextF c={c} k="tehsilBlock" num={16} label="Tehsil / Block" ph="e.g. Haveli / Baramati" />
        <TextF
          c={c}
          k="proposedOperationalTerritory"
          num={17}
          label="Proposed Operational Territory"
          req
          className="sm:col-span-2"
          ph="e.g. Pune District & Pimpri-Chinchwad Metro Area"
          hint="Exact commercial territories covered under this franchise agreement"
        />
        <SelectF
          c={c}
          k="territoryExclusivity"
          master="territoryExclusivity"
          num={18}
          label="Territory Exclusivity"
          req
          options={TERRITORY_EXCLUSIVITIES}
          ph="Select exclusivity model"
        />
        <SelectF
          c={c}
          k="applicationSource"
          master="applicationSources"
          num={19}
          label="Application Source"
          req
          options={APPLICATION_SOURCES}
          ph="Select source channel"
          onValue={(v) => c.set({ applicationSource: v as ApplicationForm['applicationSource'], referredBy: '', referredByCode: '' })}
        />
        {!c.applicant && (src === 'Employee' || src === 'Vendor') ? (
          <SourcePicker
            c={c}
            num={20}
            label="Referred By"
            fixedType={src}
            nameKey="referredBy"
            codeKey="referredByCode"
            req
            hint={src === 'Employee' ? 'Search by employee name or code' : 'Only registered vendors are listed'}
          />
        ) : (
          <TextF
            c={c}
            k="referredBy"
            num={20}
            label="Referred By"
            ph="e.g. Corporate Partner / Rahul Sharma"
            hint="Partner organisation or person (required for Referral)"
          />
        )}
        <TextF
          c={c}
          k="existingDexterFranchiseId"
          num={21}
          label="Existing Dexter Franchise / Partner ID"
          ph="e.g. DXT-MH-0091"
          hint="Provide if previously affiliated with Dexter network"
        />
      </div>
    </div>
  )
}

// ── B · Business & Legal Entity ──
export function MasterBusinessEntity({ c }: { c: Ctx }) {
  return (
    <div>
      <StepIntro
        num="02"
        title="Business & Legal Entity"
        sub="Entity constitution, registration numbers, tax compliance, and corporate credentials."
        info="Provide authentic entity details matching your MCA and GST registration."
      />
      <div className={grid2}>
        <SelectF
          c={c}
          k="applicantType"
          master="applicantTypes"
          num={22}
          label="Applicant Type"
          req
          options={APPLICANT_TYPES_OPTIONS}
          ph="Select Applicant Entity Type"
        />
        <TextF
          c={c}
          k="legalBusinessName"
          num={23}
          label="Legal Business Name"
          req
          ph="e.g. Shree Sai Finserve Pvt. Ltd."
          hint="As appearing in Certificate of Incorporation / Partnership Deed"
        />
        <TextF
          c={c}
          k="tradeNameDba"
          num={24}
          label="Trade Name / DBA"
          ph="e.g. Sai Money Points"
          hint="Trade or commercial brand name if different from legal name"
        />
        <SelectF
          c={c}
          k="businessTypeNature"
          master="businessNatures"
          num={25}
          label="Business Type / Nature of Business"
          req
          options={BUSINESS_NATURES}
          ph="Select Nature of Business"
        />
        <TextF c={c} k="dateOfIncorporation" num={26} label="Date of Incorporation / Commencement" type="date" />
        <TextF
          c={c}
          k="pan"
          num={27}
          label="PAN (Permanent Account Number)"
          req
          upper
          maxLength={10}
          ph="e.g. ABCDE1234F"
          hint="10-digit PAN of entity or applicant"
        />
        <TextF
          c={c}
          k="gstin"
          num={28}
          label="GSTIN"
          upper
          maxLength={15}
          ph="e.g. 27ABCDE1234F1Z5"
          hint="15-character Goods and Services Tax Identification Number"
        />
        <TextF
          c={c}
          k="cinLlpinRegNo"
          num={29}
          label="CIN / LLPIN / Registration Number"
          ph="e.g. U72900MH2021PTC123456"
          hint="Corporate Identity Number or Registrar of Firms No."
        />
        <TextF
          c={c}
          k="registeredOfficeAddress"
          num={30}
          label="Registered Office Address"
          req
          className="sm:col-span-2"
          ph="e.g. 402, Trade Tower, Senapati Bapat Marg, Pune, MH 411016"
          hint="Official statutory address registered with MCA/Registrar"
        />
        <TextF c={c} k="businessWebsite" num={31} label="Business Website" ph="e.g. https://www.shreesaifinserve.com" />
        <TextF c={c} k="businessEmail" num={32} label="Business Email ID" req type="email" ph="e.g. contact@shreesaifinserve.com" />
        <TextF c={c} k="businessMobile" num={33} label="Business Mobile Number" req maxLength={10} inputMode="tel" ph="e.g. 9823012345" />
        <TextF
          c={c}
          k="alternateBusinessContact"
          num={34}
          label="Alternate Business Contact"
          maxLength={10}
          inputMode="tel"
          ph="e.g. 9823098765"
        />
      </div>
    </div>
  )
}

// ── C · Applicant / Authorized Person ──
export function MasterAuthorizedPerson({ c }: { c: Ctx }) {
  return (
    <div>
      <StepIntro
        num="03"
        title="Applicant / Authorized Person"
        sub="Signatory identification, personal background, qualifications, and industry experience."
        info="Authorized person must be a primary signatory or principal director."
      />
      <div className={grid2}>
        <TextF
          c={c}
          k="applicantAuthorizedPersonName"
          num={35}
          label="Applicant / Authorized Person Name"
          req
          ph="e.g. Rajesh Narayan Patil"
        />
        <TextF c={c} k="fatherSpouseName" num={36} label="Father's / Spouse's Name" ph="e.g. Narayan Tukaram Patil" />
        <TextF c={c} k="designation" num={37} label="Designation" req ph="e.g. Managing Director / Partner / Proprietor" />
        <TextF c={c} k="dob" num={38} label="Date of Birth" req type="date" />
        <SelectF c={c} k="gender" master="genders" num={39} label="Gender" options={GENDER_OPTIONS} ph="Select gender" />
        <SelectF
          c={c}
          k="maritalStatus"
          master="maritalStatuses"
          num={40}
          label="Marital Status"
          options={MARITAL_STATUS_OPTIONS}
          ph="Select marital status"
        />
        <TextF c={c} k="personalMobile" num={41} label="Personal Mobile Number" req maxLength={10} inputMode="tel" ph="e.g. 9823012345" />
        <TextF c={c} k="personalEmail" num={42} label="Personal Email ID" type="email" ph="e.g. rajesh.patil@example.com" />
        <SelectF
          c={c}
          k="educationalQualification"
          master="qualifications"
          num={43}
          label="Educational Qualification"
          options={QUALIFICATIONS}
          ph="Select qualification"
        />
        <ChoiceF c={c} k="computerLiteracy" num={44} label="Computer Literacy" />
        <TextF
          c={c}
          k="computerQualificationSkills"
          num={45}
          label="Computer Qualification / Skills"
          ph="e.g. MS Office, Tally Prime, Basic Networking, Banking Software"
        />
        <Field
          label={lbl(46, 'Languages Known')}
          hint="Comma-separated languages known for customer communication"
          htmlFor="wz-languagesKnown"
        >
          <Input
            id="wz-languagesKnown"
            placeholder={c.readOnly ? undefined : 'e.g. English, Hindi, Marathi'}
            value={c.form.languagesKnown?.join(', ') || ''}
            disabled={c.readOnly}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              c.set({
                languagesKnown: e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
        <ChoiceF c={c} k="financialServicesExp" num={47} label="Relevant Financial Services Experience" />
        <TextF c={c} k="yearsOfBusinessExperience" num={48} label="Years of Business Experience" inputMode="numeric" ph="e.g. 8" />
      </div>
    </div>
  )
}

// ── D · Address & Location ──
export function MasterAddressLocation({ c }: { c: Ctx }) {
  const o = useOnboardingOptions(c.form)
  return (
    <div>
      <StepIntro
        num="04"
        title="Address & Location"
        sub="Permanent & communication addresses, local jurisdiction, and residency stability."
        info="Accurate address data is cross-verified during site and police verification."
      />
      <div className={grid2}>
        <TextF
          c={c}
          k="registeredPermanentAddress"
          num={49}
          label="Registered / Permanent Address"
          req
          className="sm:col-span-2"
          ph="e.g. Flat 301, Greenfield Heights, Baner Road, Baner, Pune"
        />
        <ChoiceF
          c={c}
          k="commSameAsPermanent"
          num={50}
          label="Communication Address Same as Permanent?"
          onValue={(v) =>
            c.set({
              commSameAsPermanent: v as ApplicationForm['commSameAsPermanent'],
              communicationAddress: v === 'Yes' ? c.form.registeredPermanentAddress : c.form.communicationAddress,
            })
          }
        />
        <TextF
          c={c}
          k="communicationAddress"
          num={51}
          label="Communication Address"
          disabled={c.form.commSameAsPermanent === 'Yes'}
          ph="e.g. Office Suite 204, Commercial Hub, Pune"
        />
        <TextF c={c} k="villageTownLocality" num={52} label="Village / Town / Locality" ph="e.g. Baner / Shivajinagar" />
        <TextF c={c} k="postOffice" num={53} label="Post Office" ph="e.g. Baner S.O." />
        <TextF c={c} k="tehsil" num={54} label="Tehsil" ph="e.g. Haveli" />
        <TextF c={c} k="policeStation" num={55} label="Police Station Jurisdiction" ph="e.g. Chaturshringi Police Station" />
        <TextF c={c} k="cityDistrict" num={56} label="City / District" req ph="e.g. Pune" />
        <ComboF c={c} k="addressState" num={57} label="State" req options={o.states} ph="Search or select state" />
        <TextF c={c} k="pinCode" num={58} label="PIN Code" req maxLength={6} inputMode="numeric" ph="e.g. 411045" />
        <TextF c={c} k="residenceTelephone" num={59} label="Residence Telephone Number" ph="e.g. 020-25678901" />
        <TextF c={c} k="officeTelephone" num={60} label="Office Telephone Number" ph="e.g. 020-67890123" />
        <TextF c={c} k="yearsOfResidence" num={61} label="Years of Residence in Current Town" inputMode="numeric" ph="e.g. 15" />
      </div>
    </div>
  )
}

// ── E · Office Infrastructure & Investment ──
export function MasterOfficeInfrastructure({ c }: { c: Ctx }) {
  return (
    <div className="space-y-5">
      <StepIntro
        num="05"
        title="Office Infrastructure & Investment"
        sub="Commercial premises, hardware assets, power backups, and capital solvency."
        info="Master franchises must have adequate space and power backup for regional operations."
      />
      <Group>
        <div className={grid2}>
          <SelectF
            c={c}
            k="officeOwnership"
            master="premisesOwnership"
            num={62}
            label="Office Ownership"
            req
            options={OFFICE_OWNERSHIPS}
            ph="Select ownership"
          />
          <TextF c={c} k="officeAddress" num={63} label="Office Address" req ph="e.g. Ground Floor, Commercial Center, FC Road, Pune" />
          <TextF
            c={c}
            k="officeSpaceDetails"
            num={64}
            label="Office Space / Availability Details"
            className="sm:col-span-2"
            ph="e.g. 650 sq.ft commercial showroom with 4 desk cabins & reception"
          />
          <SelectF
            c={c}
            k="investmentCapacity"
            master="investmentRanges"
            num={71}
            label="Investment Capacity"
            req
            options={INVESTMENT_RANGES}
            ph="Select approved range"
          />
          <TextF
            c={c}
            k="existingBusinessOccupation"
            num={72}
            label="Existing Business / Current Occupation"
            req
            ph="e.g. Retail Financial Services & IT Distribution"
          />
          <SelectF
            c={c}
            k="estimatedMonthlyBusinessIncome"
            master="incomeRanges"
            num={73}
            label="Estimated Monthly Business Income"
            className="sm:col-span-2"
            options={INCOME_RANGES}
            ph="Select income bracket"
          />
        </div>
      </Group>
      <Group title="Hardware & office IT readiness" aside="S. No. 65 – 70">
        <div className={grid3}>
          <ChoiceF c={c} k="computerAvailable" num={65} label="Computer / PC Available" />
          <ChoiceF c={c} k="laptopAvailable" num={66} label="Laptop Available" />
          <ChoiceF c={c} k="printerAvailable" num={67} label="Printer Available" />
          <ChoiceF c={c} k="powerBackupAvailable" num={68} label="UPS / Power Backup Available" />
          <ChoiceF c={c} k="internetConnectivityAvailable" num={69} label="Internet Connectivity Available" />
          <TextF c={c} k="otherInfrastructure" num={70} label="Other Infrastructure Details" ph="e.g. CCTV, Inverter, AC, Safe" />
        </div>
      </Group>
    </div>
  )
}

// ── F · KYC & Supporting Documents ──
export function MasterDocumentsKYC({ c }: { c: Ctx }) {
  return (
    <div className="space-y-4">
      <StepIntro
        num="06"
        title="KYC & Supporting Documents"
        sub="Identity verification, address proofs, corporate certificates, and digital sign."
        info="Upload clear scanned copies in PDF, JPG, or PNG format (max 5 MB each)."
      />
      <FileF
        c={c}
        k="applicantPhoto"
        num={74}
        label="Applicant Color Photograph"
        req
        large
        accept="image/png,image/jpeg"
        maxMb={5}
        hint="JPG or PNG up to 5 MB"
      />
      <div className={grid2}>
        <FileF c={c} k="panCardDoc" num={75} label="PAN Card Document" req hint="Max 5 MB · PDF/JPG/PNG" />
        <FileF c={c} k="aadhaarDoc" num={76} label="Aadhaar / Accepted Identity Proof" req hint="Max 5 MB · PDF/JPG/PNG" />
        <FileF
          c={c}
          k="addressProofDoc"
          num={77}
          label="Address Proof (Electricity / Telephone / Tax bill)"
          req
          hint="Max 5 MB · PDF/JPG/PNG"
        />
        <FileF
          c={c}
          k="businessRegProofDoc"
          num={78}
          label="Business Registration / Incorporation Proof"
          hint="COI / Shop Act / Partnership Deed"
        />
        <FileF c={c} k="gstCertificateDoc" num={79} label="GST Registration Certificate (GST REG-06)" hint="Max 5 MB · PDF/JPG/PNG" />
        <FileF
          c={c}
          k="authorizedSignatoryProofDoc"
          num={80}
          label="Authorized Signatory / Board Resolution Proof"
          hint="Max 5 MB · PDF/JPG/PNG"
        />
        <FileF c={c} k="officeAddressProofDoc" num={81} label="Office Address Proof / Lease Agreement" hint="Max 5 MB · PDF/JPG/PNG" />
        <FileF c={c} k="applicantSignatureDoc" num={82} label="Specimen Signature of Applicant / Signatory" hint="Max 5 MB · PDF/JPG/PNG" />
        <SelectF
          c={c}
          k="kycVerificationStatus"
          master="verificationStatuses"
          num={85}
          label="KYC Verification Status (Internal Assessment)"
          options={KYC_VERIFICATION_STATUSES}
          ph="Select verification status"
        />
        <TextF
          c={c}
          k="kycVerificationRemarks"
          label="KYC Verification Remarks"
          ph="e.g. Scanned PAN & Aadhaar verified against NSDL/UIDAI"
        />
      </div>
    </div>
  )
}

// ── G · Bank & Payment Account ──
export function MasterBankPayment({ c }: { c: Ctx }) {
  const o = useOnboardingOptions(c.form)
  return (
    <div>
      <StepIntro
        num="07"
        title="Bank & Payment Account"
        sub="Designated settlement account, IFSC validation, and financial statement proofs."
        info="All network commissions, ATM interchange payouts, and settlements route to this account."
      />
      <div className={grid2}>
        <ComboF
          c={c}
          k="bankName"
          num={86}
          label="Bank Name"
          req
          options={o.banks}
          ph="Search or select bank"
          onValue={(v) => c.set({ bankName: v, branchName: '' })}
        />
        <ComboF
          c={c}
          k="branchName"
          num={87}
          label="Branch Name"
          req
          options={o.branchesOf(c.form.bankName)}
          allowCustom
          disabled={!c.form.bankName}
          ph={c.form.bankName ? 'Search, select or type branch' : 'Select bank first'}
        />
        <TextF
          c={c}
          k="beneficiaryName"
          num={88}
          label="Account Holder / Beneficiary Name"
          req
          ph="e.g. Shree Sai Finserve Pvt. Ltd."
          hint="Must match legal entity or authorized person name"
        />
        <SelectF
          c={c}
          k="accountType"
          master="bankAccountTypes"
          num={92}
          label="Account Type"
          req
          options={BANK_ACCOUNT_TYPES}
          ph="Select Account Type"
        />
        <TextF c={c} k="bankAccountNumber" num={89} label="Account Number" req inputMode="numeric" ph="e.g. 50200012345678" />
        <TextF
          c={c}
          k="confirmBankAccountNumber"
          num={90}
          label="Confirm Account Number"
          req
          inputMode="numeric"
          ph="Re-enter bank account number"
        />
        <TextF c={c} k="ifscCode" num={91} label="IFSC Code" req upper maxLength={11} ph="e.g. HDFC0001234" />
        <SelectF
          c={c}
          k="chequeFacility"
          master="chequeFacility"
          num={93}
          label="Cheque Facility Available"
          options={CHEQUE_FACILITY_OPTIONS}
          ph="Select"
        />
        <FileF c={c} k="bankStatementDoc" num={94} label="Bank Statement Proof (Last 3 - 6 Months)" req hint="Max 5 MB · PDF/JPG/PNG" />
        <FileF c={c} k="cancelledChequeDoc" num={95} label="Cancelled Cheque Leaf" req hint="Max 5 MB · PDF/JPG/PNG" />
        <SelectF
          c={c}
          k="bankAccountVerificationStatus"
          master="verificationStatuses"
          num={96}
          label="Bank Account Verification Status"
          className="sm:col-span-2"
          options={['Pending Verification', 'Verified via Penny Drop', 'Document Verified', 'Rejected']}
          ph="Select verification status"
        />
      </div>
    </div>
  )
}

// ── H · References & Background Verification ──
function Referee({ c, n }: { c: Ctx; n: 1 | 2 }) {
  const base = n === 1 ? 97 : 104
  const k = (s: string) => `ref${n}${s}` as keyof ApplicationForm
  const eg =
    n === 1
      ? {
          name: 'Arvind Mehta',
          des: 'Branch Manager, Bank of Baroda',
          org: 'Bank of Baroda / Tech Solutions',
          mob: '9822011223',
          mail: 'arvind.mehta@example.com',
          addr: 'Shivajinagar, Pune',
        }
      : {
          name: 'Vijay Deshmukh',
          des: 'Chartered Accountant / Partner',
          org: 'Deshmukh & Associates CA',
          mob: '9822044556',
          mail: 'vijay.ca@example.com',
          addr: 'Kothrud, Pune',
        }
  return (
    <Group
      title={n === 1 ? 'Reference 1 · Professional / Business Referee' : 'Reference 2 · Second Independent Referee'}
      aside={n === 1 ? 'S. No. 97 – 103' : 'S. No. 104 – 110'}
    >
      <div className={grid2}>
        <TextF c={c} k={k('Name')} num={base} label="Referee Full Name" req ph={`e.g. ${eg.name}`} />
        <TextF c={c} k={k('Designation')} num={base + 1} label="Designation / Relationship" req ph={`e.g. ${eg.des}`} />
        <TextF c={c} k={k('Relationship')} num={base + 2} label="Organization / Business Name" ph={`e.g. ${eg.org}`} />
        <TextF
          c={c}
          k={k('Mobile')}
          num={base + 3}
          label="Contact Mobile Number"
          req
          maxLength={10}
          inputMode="tel"
          ph={`e.g. ${eg.mob}`}
        />
        <TextF c={c} k={k('Email')} num={base + 4} label="Email ID" type="email" ph={`e.g. ${eg.mail}`} />
        <TextF c={c} k={k('Address')} num={base + 5} label="Address / City" ph={`e.g. ${eg.addr}`} />
      </div>
    </Group>
  )
}

export function MasterReferencesPolice({ c }: { c: Ctx }) {
  return (
    <div className="space-y-5">
      <StepIntro
        num="08"
        title="References & Background Verification"
        sub="Professional and financial referee attestations and police verification record."
        info="Provide two independent professional or business references who can vouch for your credentials."
      />
      <Referee c={c} n={1} />
      <Referee c={c} n={2} />
      {c.applicant ? null : (
        <Group title="Police & background verification" aside="S. No. 111 – 116">
          <div className={grid2}>
            <ChoiceF c={c} k="policeVerificationRequired" num={111} label="Police Verification Required" />
            <SelectF
              c={c}
              k="backgroundVerificationStatus"
              master="verificationStatuses"
              num={113}
              label="Police / Background Verification Status"
              options={['Pending Verification', 'Clear / No Adverse Record', 'Under Process', 'Adverse Finding', 'Not Required']}
              ph="Select status"
            />
          </div>
        </Group>
      )}
    </div>
  )
}

// ── I · Agreement, Declaration & Consent ──
const DECLARATIONS = [
  {
    key: 'declarationInfoAccuracy',
    num: 115,
    title: 'Information Accuracy & Authenticity',
    desc: 'I hereby confirm and declare that all the information and documents furnished in this application are true, accurate, complete, and authentic to the best of my knowledge.',
  },
  {
    key: 'declarationKycConsent',
    num: 116,
    title: 'KYC & Background Verification Consent',
    desc: 'I hereby authorize Dexter Capital / Dexter White Label ATM Network and its designated verification agencies to verify my identity, credit report, address, and credentials through third-party databases.',
  },
  {
    key: 'declarationDataProcessingConsent',
    num: 117,
    title: 'Data Processing & Regulatory Compliance',
    desc: 'I consent to the collection, storage, and processing of my personal and business data in compliance with Reserve Bank of India (RBI) White Label ATM guidelines and applicable data protection laws.',
  },
  {
    key: 'agreementTermsAccepted',
    num: 118,
    title: 'Master Franchise Agreement Terms Acceptance',
    desc: 'I undertake to abide by the Master Franchise operational guidelines, territory boundary covenants, uptime SLAs, cash management protocols, and Dexter franchise policies.',
  },
] as const

export function MasterAgreementConsent({ c }: { c: Ctx }) {
  return (
    <div className="space-y-5">
      <StepIntro
        num="09"
        title="Agreement, Declaration & Consent"
        sub="Information veracity attestations, statutory consents, and legal agreement execution."
        info="Review all statutory declarations and upload the executed master franchise agreement."
      />
      <Group title="Statutory undertakings & declarations" aside="S. No. 115 – 118">
        <div className="space-y-2">
          {DECLARATIONS.map((d) => {
            const err = c.errors[d.key]
            return (
              <div key={d.key}>
                <label
                  className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${c.form[d.key] ? 'border-brand-500/40 bg-brand-50/50' : err ? 'border-danger-600/60' : 'border-line'} ${c.readOnly ? '' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-brand-600"
                    checked={!!c.form[d.key]}
                    disabled={c.readOnly}
                    onChange={(e) => c.set({ [d.key]: e.target.checked } as Partial<ApplicationForm>)}
                  />
                  <span className="text-body">
                    <span className="font-medium text-ink">
                      {lbl(d.num, d.title)}
                      <span className="ml-0.5 text-danger-600">*</span>
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-muted">{d.desc}</span>
                  </span>
                </label>
                {err ? (
                  <p className="mt-1 text-caption text-danger-700" role="alert">
                    {err}
                  </p>
                ) : null}
              </div>
            )
          })}
        </div>
      </Group>
      <Group>
        <div className={grid2}>
          <TextF c={c} k="declarationPlace" num={120} label="Declaration Place" req ph="e.g. Pune" />
          <TextF c={c} k="declarationDate" num={121} label="Declaration Date" req type="date" />
          <TextF c={c} k="signatoryName" num={122} label="Authorized Signatory Full Name" req ph="e.g. Rajesh Narayan Patil" />
          <FileF
            c={c}
            k="masterFranchiseAgreementDoc"
            num={119}
            label="Master Franchise Agreement Document"
            req
            hint="Max 5 MB · PDF/JPG/PNG"
          />
          <FileF c={c} k="signatorySignatureDoc" num={123} label="Applicant Signature Copy" req hint="Max 5 MB · PDF/JPG/PNG" />
          <FileF c={c} k="companySealDoc" num={124} label="Company Seal / Stamp Impression" hint="Max 5 MB · PDF/JPG/PNG" />
        </div>
      </Group>
    </div>
  )
}

// ── J · Application Fee / Payment ──
export function MasterFeePayment({ c }: { c: Ctx }) {
  return (
    <div>
      <StepIntro
        num="10"
        title="Application Fee / Payment"
        sub="Territory fee payment record, UTR references, and accounts reconciliation."
        info="Record the payment details for territory allocation fee or security deposit."
      />
      <div className={grid2}>
        <ChoiceF c={c} k="paymentRequired" num={126} label="Application Fee / Territory Security Deposit Applicable?" />
        <SelectF
          c={c}
          k="paymentPurpose"
          master="feePaymentPurposes"
          num={128}
          label="Payment Purpose"
          options={PAYMENT_PURPOSES}
          ph="Select Purpose"
        />
        <SelectF c={c} k="paymentMode" master="paymentModes" num={129} label="Payment Mode" options={PAYMENT_MODES} ph="Select Mode" />
        <TextF c={c} k="paymentAmount" num={127} label="Payment Amount (in INR)" ph="e.g. 5,00,000" />
        <TextF c={c} k="paymentRefNumber" num={131} label="Transaction / UTR / Reference Number" ph="e.g. UTR202611039821" />
        <TextF c={c} k="paymentBankName" num={130} label="Remitting Bank Name" ph="e.g. HDFC Bank" />
        <TextF c={c} k="paymentDate" num={132} label="Payment Date" type="date" />
        <FileF c={c} k="paymentProofDoc" num={133} label="Payment Proof Receipt / Bank Counterfoil" hint="Max 5 MB · PDF/JPG/PNG" />
        <SelectF
          c={c}
          k="paymentVerificationStatus"
          master="applicationReconciliationStatuses"
          num={135}
          label="Dexter Accounts Reconciliation Status"
          className="sm:col-span-2"
          options={['Pending Reconciliation', 'Reconciled & Credited', 'Payment Failed', 'Waived by Management']}
          ph="Select status"
        />
      </div>
    </div>
  )
}

// ── K · Internal Approval & ERP Account ──
export function MasterInternalApproval({ c }: { c: Ctx }) {
  return (
    <div className="space-y-5">
      <StepIntro
        num="11"
        title="Internal Approval & ERP Account"
        sub="Cross-functional approvals, ERP identity generation, and territory provisioning."
        info="Internal Dexter workflow section for regional head approvals and ERP provisioning."
      />
      <Group title="Internal approvals & recommendations" aside="S. No. 136 – 145">
        <div className={grid2}>
          <TextF c={c} k="recommendedBy" num={136} label="Recommended By (Dexter Executive)" ph="e.g. Amit Kumar Deshmukh" />
          <TextF c={c} k="recommenderEmployeeId" num={137} label="Recommender Employee ID" ph="e.g. DXT-EMP-4019" />
          <TextF c={c} k="recommenderContact" num={138} label="Recommender Contact Number" inputMode="tel" ph="e.g. 9811122233" />
          <TextF c={c} k="kycCheckedBy" num={139} label="KYC & Compliance Verification Desk" ph="e.g. Priya Nair (Compliance Specialist)" />
          <TextF
            c={c}
            k="businessApprovalBy"
            num={140}
            label="Business Development Approval"
            ph="e.g. Cleared by Head - Franchise Network"
          />
          <TextF c={c} k="financeApprovalBy" num={141} label="Finance & Accounts Approval" ph="e.g. Cleared by Treasury Desk" />
          <SelectF
            c={c}
            k="finalDecision"
            master="applicationFinalDecisions"
            num={143}
            label="Final Committee Decision"
            options={INTERNAL_DECISION_OPTIONS}
            ph="Select Final Decision"
            hint="Form record only — the application's real decision is taken on the application record (Approve / Reject)."
          />
          <TextF
            c={c}
            k="salesRemarks"
            num={145}
            label="Internal Remarks / Approval Conditions"
            ph="e.g. Subject to quarterly review of network expansion"
          />
        </div>
      </Group>
      <Group title="Dexter ERP identity & territory mapping" aside="S. No. 146 – 154">
        <div className={grid2}>
          <SystemValue num={146} label="Dexter ERP User ID" value={c.form.dexterErpUserId} empty="Not provisioned yet" />
          <SelectF
            c={c}
            k="franchiseLoginStatus"
            master="portalLoginStatuses"
            num={148}
            label="Franchise Portal Login Status"
            options={FRANCHISE_LOGIN_STATUSES}
            ph="Select Status"
          />
          <TextF c={c} k="franchiseActivationDate" num={150} label="Account Activation Date" type="date" />
          <SelectF
            c={c}
            k="territoryMappingStatus"
            master="territoryMappingStatuses"
            num={152}
            label="Territory Mapping Status"
            options={TERRITORY_MAPPING_STATUSES}
            ph="Select mapping status"
          />
        </div>
      </Group>
    </div>
  )
}

// ── L · Final Submission Checklist ──
const CHECKLIST = [
  { num: 155, key: 'chkApplicationComplete', label: 'Section A: Franchise & Territory Details Complete & Validated' },
  { num: 156, key: 'chkBusinessLegalVerified', label: 'Section B: Legal Entity & Registration Numbers Verified (PAN, GSTIN, MCA)' },
  { num: 157, key: 'chkIdentityAddressVerified', label: 'Section C & D: Authorized Person Identity & Registered Addresses Confirmed' },
  { num: 158, key: 'chkSupportingDocsUploaded', label: 'Section E & F: Office Infrastructure Solvency & KYC Documents Uploaded' },
  { num: 159, key: 'chkBankDetailsVerified', label: 'Section G: Settlement Bank Account & Cancelled Cheque Verified' },
  { num: 160, key: 'chkReferenceBgVerified', label: 'Section H: Professional References Contacted & Background Check Initiated' },
  { num: 161, key: 'chkAgreementExecuted', label: 'Section I: Master Franchise Agreement Signed with Undertakings' },
  { num: 162, key: 'chkPaymentVerified', label: 'Section J: Application Fee / Security Deposit Reconciled' },
  { num: 163, key: 'chkTerritoryApproved', label: 'Section K: Cross-Functional Departmental Approvals Logged' },
  { num: 164, key: 'chkFinalApprovalCompleted', label: 'Section K: Dexter ERP User ID & Regional Territory Configured' },
] as const

export function MasterReviewChecklist({ c }: { c: Ctx }) {
  const f = c.form
  return (
    <div className="space-y-5">
      <StepIntro
        num="12"
        title="Final Submission Checklist"
        sub="Multi-stage readiness checks and final application dispatch status."
        info="Review summary of key application parameters and verify all checklist items before submitting."
      />
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <Stat label="Franchise tier" value={<span className="text-body">{f.franchiseCategory || '—'}</span>} />
        <Stat label="Territory" value={<span className="text-body">{[f.state, f.district].filter(Boolean).join(' · ') || '—'}</span>} />
        <Stat
          label="Legal entity"
          value={<span className="block truncate text-body">{f.legalBusinessName || f.franchiseName || 'Not specified'}</span>}
        />
        <Stat
          label="Authorized signatory"
          value={<span className="block truncate text-body">{f.applicantAuthorizedPersonName || 'Not specified'}</span>}
        />
      </div>
      <Group title="10-point pre-submission readiness checklist" aside="S. No. 155 – 164 · verify each prerequisite before submission">
        <div className="divide-y divide-line rounded-lg border border-line">
          {CHECKLIST.map((item) => (
            <div key={item.key} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="text-body text-ink">{lbl(item.num, item.label)}</span>
              <Pills
                options={['Yes', 'No', 'N/A'] as const}
                value={(f[item.key] || '') as 'Yes' | 'No' | 'N/A' | ''}
                disabled={c.readOnly}
                onChange={(v) => c.set({ [item.key]: v } as Partial<ApplicationForm>)}
              />
            </div>
          ))}
        </div>
      </Group>
      <div className={grid2}>
        <SelectF
          c={c}
          k="submissionStatus"
          master="applicationSubmissionStatuses"
          num={165}
          label="Application Submission Status"
          options={SUBMISSION_STATUS_OPTIONS}
          ph="Select Status"
        />
        <Alert tone="info">
          {apiEnabled
            ? 'Submitting sends this application for review. The franchise is added to the Dexter network when the application is approved and its network records are created.'
            : "Submitting this application registers the franchise under Dexter's White Label ATM Network registry (demo: this browser only)."}
        </Alert>
      </div>
    </div>
  )
}

export const MASTER_VIEWS: Record<string, (p: { c: Ctx }) => React.JSX.Element> = {
  A: MasterFranchiseTerritory,
  B: MasterBusinessEntity,
  C: MasterAuthorizedPerson,
  D: MasterAddressLocation,
  E: MasterOfficeInfrastructure,
  F: MasterDocumentsKYC,
  G: MasterBankPayment,
  H: MasterReferencesPolice,
  I: MasterAgreementConsent,
  J: MasterFeePayment,
  K: MasterInternalApproval,
  L: MasterReviewChecklist,
}
