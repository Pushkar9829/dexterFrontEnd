// Franchise network management (spec Part 1 §1–§5 + Part 4 §13–§14).
// Module-local state: onboarding registrations, profile details, document versions,
// mapping / entity change requests and status history. Shared hierarchy lives in @/data/network.
import { createStore } from '@/lib/store'
import type { FileValue } from '@/components/ui/Form'
import {
  COMPANY,
  ENTITY_DOCS,
  TEAM_LEADERS,
  type EntityType,
  type NetworkNode,
  type NetworkState,
  type NetworkStatus,
  type ParentKind,
  type ParentRef,
  type Site,
} from '@/data/network'
import { franchiseStore, type Franchise, type Tier } from '@/data/franchises'
import { LOCATIONS } from '@/data/applications'

// ── tier helpers ─────────────────────────────────────────────────────────
export const TIER_SLUGS: Record<Tier, string> = { 'Super Master': 'super-master', Master: 'master', Franchise: 'franchise' }
export const CHILD_TIER: Record<Tier, Tier | null> = { 'Super Master': 'Master', Master: 'Franchise', Franchise: null }
export const TEAMS = ['CRM North', 'CRM West', 'CRM South', 'CRM East']
export const BANK_NAMES = [
  'HDFC Bank',
  'Axis Bank',
  'ICICI Bank',
  'State Bank of India',
  'Kotak Mahindra Bank',
  'Bank of Baroda',
  'Punjab National Bank',
]
export const districtsOf = (state: string) => LOCATIONS[state]?.cities ?? []

/** Which parent kinds a tier may be mapped to (§1, §3.1). */
export const PARENT_KINDS: Record<Tier, ParentKind[]> = {
  'Super Master': ['Company'],
  Master: ['SMF', 'Company'],
  Franchise: ['MF', 'Company', 'Team Leader'],
}
export const PARENT_KIND_LABEL: Record<ParentKind, string> = {
  SMF: 'Super Master Franchise',
  MF: 'Master Franchise',
  Company: 'Direct Company',
  'Team Leader': 'Team Leader',
}

/** Selectable parents of a kind: [{ value, label }] */
export function parentOptions(
  kind: ParentKind | '',
  nodes: NetworkState['nodes'],
  frs: Franchise[],
  excludeId?: string,
): { value: string; label: string }[] {
  if (!kind || kind === 'Company') return []
  if (kind === 'Team Leader') return TEAM_LEADERS.map((t) => ({ value: t.id, label: `${t.id} · ${t.name}` }))
  const tier: Tier = kind === 'SMF' ? 'Super Master' : 'Master'
  return frs
    .filter((f) => f.tier === tier && f.id !== excludeId && nodes[f.id]?.status !== 'Exited' && nodes[f.id]?.status !== 'Draft')
    .map((f) => ({ value: f.id, label: `${nodes[f.id]?.code ?? f.id} · ${f.name}` }))
}
export function parentRefOf(kind: ParentKind | '', id: string): ParentRef | null {
  if (kind === 'Company') return COMPANY
  if (!kind || !id) return null
  if (kind === 'Team Leader') {
    const t = TEAM_LEADERS.find((x) => x.id === id)
    return t ? { kind, id: t.id, name: t.name } : null
  }
  const f = franchiseStore.get().find((x) => x.id === id)
  return f ? { kind, id: f.id, name: f.name } : null
}

// ── registration form ────────────────────────────────────────────────────
export type RegForm = {
  partnerCode: string
  contactName: string
  mobile: string
  email: string
  entity: EntityType | ''
  companyName: string
  pan: string
  gst: string
  address: string
  state: string
  district: string
  pin: string
  bankName: string
  accountNo: string
  ifsc: string
  agreementNo: string
  agreementDate: string
  agreementValidTill: string
  docs: Record<string, FileValue>
  reportingManager: string
  assignedTeam: string
  parentKind: ParentKind | ''
  parentId: string
}
export const emptyRegForm = (tier?: Tier): RegForm => ({
  partnerCode: '',
  contactName: '',
  mobile: '',
  email: '',
  entity: '',
  companyName: '',
  pan: '',
  gst: '',
  address: '',
  state: '',
  district: '',
  pin: '',
  bankName: '',
  accountNo: '',
  ifsc: '',
  agreementNo: '',
  agreementDate: '',
  agreementValidTill: '',
  docs: {},
  reportingManager: '',
  assignedTeam: '',
  parentKind: tier === 'Super Master' ? 'Company' : '',
  parentId: '',
})
export type RegErrors = Partial<Record<keyof RegForm | `doc:${string}`, string>>

export const needsGst = (e: EntityType | '') => !!e && ENTITY_DOCS[e].includes('GST')
const RX = {
  mobile: /^[6-9]\d{9}$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/,
  pan: /^[A-Z]{5}\d{4}[A-Z]$/,
  gst: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  pin: /^[1-9]\d{5}$/,
  account: /^\d{9,18}$/,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
}

/** Basic info only (Method A — CRM fills basics, franchisee completes KYC in the app). */
export function validateBasic(f: RegForm, tier: Tier): RegErrors {
  const e: RegErrors = {}
  if (!f.contactName.trim()) e.contactName = 'Enter the contact person name'
  if (!RX.mobile.test(f.mobile)) e.mobile = 'Enter a valid 10-digit mobile number'
  if (!RX.email.test(f.email.trim())) e.email = 'Enter a valid email address'
  if (!f.entity) e.entity = 'Select the entity type'
  if (!f.companyName.trim()) e.companyName = 'Enter the company / firm / trade name'
  if (!f.state) e.state = 'Select the state'
  if (!f.district) e.district = 'Select the district'
  if (!f.parentKind) e.parentKind = 'Select the parent mapping'
  else if (f.parentKind !== 'Company' && !f.parentId) e.parentId = `Select the ${PARENT_KIND_LABEL[f.parentKind]}`
  if (tier === 'Super Master' && f.parentKind !== 'Company') e.parentKind = 'An SMF is always mapped to the company'
  return e
}

/** Profile fields (everything except documents). */
export function validateProfile(f: RegForm, tier: Tier): RegErrors {
  const e = validateBasic(f, tier)
  if (!f.partnerCode.trim()) e.partnerCode = 'Enter the partner code'
  if (!RX.pan.test(f.pan)) e.pan = 'PAN must look like ABCDE1234F'
  if (needsGst(f.entity) && !RX.gst.test(f.gst)) e.gst = 'GST is required for this entity (15 characters)'
  else if (f.gst && !RX.gst.test(f.gst)) e.gst = 'GSTIN must be 15 characters (e.g. 27ABCDE1234F1Z5)'
  if (!f.address.trim()) e.address = 'Enter the registered address'
  if (!RX.pin.test(f.pin)) e.pin = 'Enter a valid 6-digit PIN'
  if (!f.bankName) e.bankName = 'Select the bank'
  if (!RX.account.test(f.accountNo)) e.accountNo = 'Account number must be 9–18 digits'
  if (!RX.ifsc.test(f.ifsc)) e.ifsc = 'IFSC must look like HDFC0001234'
  if (!f.agreementNo.trim()) e.agreementNo = 'Enter the agreement number'
  if (!f.agreementDate) e.agreementDate = 'Select the agreement date'
  if (!f.agreementValidTill) e.agreementValidTill = 'Select the validity date'
  else if (f.agreementDate && f.agreementValidTill <= f.agreementDate) e.agreementValidTill = 'Validity must be after the agreement date'
  if (!f.reportingManager) e.reportingManager = 'Select the reporting manager'
  if (!f.assignedTeam) e.assignedTeam = 'Select the assigned team'
  return e
}

export const requiredDocs = (entity: EntityType | '') => (entity ? ENTITY_DOCS[entity] : [])
export function validateDocs(f: RegForm): RegErrors {
  const e: RegErrors = {}
  requiredDocs(f.entity).forEach((d) => {
    if (!f.docs[d]) e[`doc:${d}`] = `${d} is required`
  })
  return e
}
export const validateFull = (f: RegForm, tier: Tier): RegErrors => ({ ...validateProfile(f, tier), ...validateDocs(f) })

// ── module state ─────────────────────────────────────────────────────────
export type OnboardStage =
  | 'Draft'
  | 'Link Generated'
  | 'Link Sent'
  | 'KYC Uploaded'
  | 'Documents Verified'
  | 'Pending Approval'
  | 'Approved'
  | 'Rejected'
  | 'Returned'
export const ONBOARD_STAGES: OnboardStage[] = [
  'Draft',
  'Link Generated',
  'Link Sent',
  'KYC Uploaded',
  'Documents Verified',
  'Pending Approval',
  'Approved',
  'Rejected',
  'Returned',
]
export type LogLine = { at: string; by: string; text: string }
export type Decision = { by: string; at: string; action: 'Approved' | 'Rejected' | 'Returned'; reason: string }
export type Registration = {
  id: string // REG-xxxx
  tier: Tier
  method: 'A' | 'B'
  form: RegForm
  stage: OnboardStage
  frId?: string
  code?: string
  createdAt: string
  updatedAt: string
  createdBy: string
  link?: string
  sentVia: string[]
  kycFromApp: boolean
  docsVerified: boolean
  decision?: Decision
  log: LogLine[]
}
export type DocVersion = { v: number; name: string; size: number; at: string; by: string }
export type ReqStatus = 'Pending' | 'Approved' | 'Rejected'
export type MappingRequest = {
  id: string
  frId: string
  from: ParentRef
  to: ParentRef
  reason: string
  requestedBy: string
  requestedRole: string
  at: string
  status: ReqStatus
  decidedBy?: string
  decidedAt?: string
  remark?: string
}
export type EntityRequest = {
  id: string
  frId: string
  from: EntityType
  to: EntityType
  reason: string
  requestedBy: string
  at: string
  status: ReqStatus
  oldDetails: { companyName: string; pan: string; gst: string; docs: string[] }
  decidedBy?: string
  decidedAt?: string
  remark?: string
}
export type StatusChange = { id: string; frId: string; at: string; by: string; from: NetworkStatus; to: NetworkStatus; reason: string }

type ModState = {
  registrations: Registration[]
  profiles: Record<string, Partial<RegForm>>
  docs: Record<string, Record<string, DocVersion[]>>
  mappingRequests: MappingRequest[]
  entityRequests: EntityRequest[]
  statusLog: StatusChange[]
}

function seedModule(): ModState {
  const at = (d: string) => new Date(d).toISOString()
  const base = (over: Partial<RegForm>): RegForm => ({ ...emptyRegForm(), ...over })
  return {
    registrations: [
      {
        id: 'REG-2611-001',
        tier: 'Franchise',
        method: 'A',
        stage: 'Link Sent',
        createdAt: at('2026-11-18T10:20:00+05:30'),
        updatedAt: at('2026-11-18T10:40:00+05:30'),
        createdBy: 'Priya Nair',
        form: base({
          contactName: 'Harish Kumar',
          mobile: '9826012345',
          email: 'harish.kumar@example.in',
          entity: 'Individual',
          companyName: 'Harish Cash Point',
          state: 'Madhya Pradesh',
          district: districtsOf('Madhya Pradesh')[0] ?? '',
          parentKind: 'Company',
        }),
        link: 'https://app.dexterindia.in/activate/AX7K2Q9M',
        sentVia: ['SMS'],
        kycFromApp: false,
        docsVerified: false,
        log: [
          { at: at('2026-11-18T10:20:00+05:30'), by: 'Priya Nair', text: 'Basic information captured (Method A)' },
          { at: at('2026-11-18T10:40:00+05:30'), by: 'Priya Nair', text: 'Activation link sent via SMS' },
        ],
      },
      {
        id: 'REG-2611-002',
        tier: 'Master',
        method: 'B',
        stage: 'Draft',
        createdAt: at('2026-11-20T15:05:00+05:30'),
        updatedAt: at('2026-11-20T15:05:00+05:30'),
        createdBy: 'Rohit Verma',
        form: base({
          contactName: 'Sneha Kulkarni',
          mobile: '9890011223',
          email: 'sneha@kulkarnifin.example',
          entity: 'Partnership',
          companyName: 'Kulkarni Financial Partners',
          state: 'Maharashtra',
          district: 'Pune',
          parentKind: 'Company',
        }),
        sentVia: [],
        kycFromApp: false,
        docsVerified: false,
        log: [{ at: at('2026-11-20T15:05:00+05:30'), by: 'Rohit Verma', text: 'Draft saved (Method B)' }],
      },
    ],
    profiles: {},
    docs: {},
    mappingRequests: [],
    entityRequests: [],
    statusLog: [],
  }
}
export const modStore = createStore<ModState>('dexter.networkMgmt.v1', seedModule)

// ── registrations ────────────────────────────────────────────────────────

// ── profiles ─────────────────────────────────────────────────────────────

// ── documents (versioned) ────────────────────────────────────────────────

// ── mapping change requests (Admin raises, Super Admin approves — §25) ───

// ── entity type change (approval only, old details preserved — §5) ───────

// ── status management (§4.1 #13) ─────────────────────────────────────────
export const MANAGED_STATUSES: NetworkStatus[] = ['Active', 'Inactive', 'Hold', 'Suspended', 'Exited']

// ── network maths ────────────────────────────────────────────────────────
export type NetIndex = { children: Map<string, NetworkNode[]>; sitesByFr: Map<string, Site[]> }
export function buildIndex(nodes: NetworkState['nodes'], sites: Site[]): NetIndex {
  const children = new Map<string, NetworkNode[]>()
  Object.values(nodes).forEach((n) => {
    const k = n.parent.id
    const arr = children.get(k)
    if (arr) arr.push(n)
    else children.set(k, [n])
  })
  const sitesByFr = new Map<string, Site[]>()
  sites.forEach((s) => {
    const arr = sitesByFr.get(s.frId)
    if (arr) arr.push(s)
    else sitesByFr.set(s.frId, [s])
  })
  return { children, sitesByFr }
}
/** All nodes below an id (depth-first). */
export function descendants(idx: NetIndex, id: string): NetworkNode[] {
  const out: NetworkNode[] = []
  const stack = [...(idx.children.get(id) ?? [])]
  const seen = new Set<string>([id])
  while (stack.length) {
    const n = stack.pop()!
    if (seen.has(n.frId)) continue
    seen.add(n.frId)
    out.push(n)
    stack.push(...(idx.children.get(n.frId) ?? []))
  }
  return out
}
/** Sites of a node's whole network (its own sites + every FR below it). */
export function networkSites(idx: NetIndex, id: string): Site[] {
  const own = idx.sitesByFr.get(id) ?? []
  return [...own, ...descendants(idx, id).flatMap((n) => idx.sitesByFr.get(n.frId) ?? [])]
}

export function inrShort(n: number) {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`
  return `₹${n.toLocaleString('en-IN')}`
}
export const isLocked = (s?: NetworkStatus) => s === 'Draft' || s === 'Pending Approval'

// ── API mode: franchise registry / network writes go to /franchises ──────
