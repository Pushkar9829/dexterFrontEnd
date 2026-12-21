// Shared pieces for the Franchise & onboarding module (v2). Same API calls and rights as the current app.
import { api, ApiError } from '@/lib/api'
import { errMsg } from '@/data/bizApi'
import { getSession } from '@/lib/auth'
import { useRole } from '@/lib/rbac'
import { useCanIn, type AppModule } from '@/lib/guard'
import { Badge } from '~/ds/ui'

export type Tier = 'Super Master' | 'Master' | 'Franchise'
export const TIERS: Tier[] = ['Super Master', 'Master', 'Franchise']
export const TIER_SHORT: Record<Tier, string> = { 'Super Master': 'SMF', Master: 'MF', Franchise: 'FR' }
export const TIER_LONG: Record<Tier, string> = { 'Super Master': 'Super master franchise', Master: 'Master franchise', Franchise: 'Franchise' }
/** Old tier URLs (/franchise/super-master …) → tier. */
export const TIER_SLUG: Record<string, Tier> = { 'super-master': 'Super Master', master: 'Master', franchise: 'Franchise' }

export type NetworkStatus = 'Draft' | 'Pending Approval' | 'Active' | 'Inactive' | 'Hold' | 'Suspended' | 'Exited'
export const NETWORK_STATUSES: NetworkStatus[] = ['Draft', 'Pending Approval', 'Active', 'Inactive', 'Hold', 'Suspended', 'Exited']
/** Allowed status changes (same table as the backend, franchises/service.ts STATUS_FLOW). Exited only through the exit workflow. */
export const STATUS_FLOW: Record<NetworkStatus, NetworkStatus[]> = {
  Draft: ['Pending Approval', 'Inactive'],
  'Pending Approval': ['Active', 'Draft', 'Inactive'],
  Active: ['Inactive', 'Hold', 'Suspended'],
  Inactive: ['Active', 'Hold'],
  Hold: ['Active', 'Inactive', 'Suspended'],
  Suspended: ['Active', 'Inactive'],
  Exited: [],
}
export const NETWORK_TONE: Record<string, string> = {
  Draft: 'neutral',
  'Pending Approval': 'warning',
  Active: 'success',
  Inactive: 'neutral',
  Hold: 'warning',
  Suspended: 'danger',
  Exited: 'neutral',
}
export type FrKyc = 'Pending' | 'In review' | 'Verified'
export const FR_KYC_TONE: Record<string, string> = { Pending: 'warning', 'In review': 'info', Verified: 'success', 'Awaiting admin approval': 'neutral' }

export type ParentRef = { kind: 'SMF' | 'MF' | 'Company' | 'Team Leader'; id: string; name?: string }
export const parentText = (p?: ParentRef) => (!p ? '—' : p.kind === 'Company' ? p.name || 'Dexter India (direct company)' : `${p.name || p.id} (${p.kind} · ${p.id})`)

export type AppGstRef = { appId?: string; status: 'Pending' | 'Uploaded' | 'Verified'; gstin?: string; name?: string; fileId?: string; uploadedAt?: string; verifiedAt?: string; verifiedBy?: string }
export type ApiFranchise = {
  frId: string
  /** GST status of the application that created this franchise (UAT 06.12 §20). */
  appGst?: AppGstRef
  /** The franchise's ATMs (GET /franchises list only). */
  sites?: { siteId: string; atmId: string; location?: string; district?: string; state?: string; cashLiveDate?: string }[]
  name: string
  tier: Tier
  code: string
  partnerCode?: string
  state: string
  city: string
  atms: number
  kyc: FrKyc
  status: NetworkStatus
  owner?: string
  entity: string
  parent: ParentRef
  agreementNo?: string
  agreementDate?: string
  agreementValidTill?: string
  nocPending?: boolean
  reportingManager?: string
  assignedTeam?: string
  contactEmail?: string
  contactMobile?: string
  createdBy?: string
  /** name of the user who created it (GET /franchises/:frId) */
  createdByName?: string
  createdAt?: string
  updatedAt?: string
}

// ── Applications ──
export type AppStatus = 'Draft' | 'Under review' | 'KYC pending' | 'Approved' | 'Rejected'
export const APP_STATUSES: AppStatus[] = ['Under review', 'KYC pending', 'Approved', 'Rejected', 'Draft']
export const APP_TONE: Record<AppStatus, string> = { 'Under review': 'info', 'KYC pending': 'warning', Approved: 'success', Rejected: 'danger', Draft: 'neutral' }
export const APPLICANT_TYPES = ['Franchise', 'Master Franchise', 'Super Master Franchise'] as const

// ── KYC ──
/** 'Awaiting admin approval': opened at submit (data visible in KYC at once) but locked until the admin approves the application (UAT 06.12 §17). */
export type KycStatus = 'Awaiting admin approval' | 'Under Verification' | 'Approved' | 'Resubmission requested'
export const KYC_STATUSES: KycStatus[] = ['Awaiting admin approval', 'Under Verification', 'Approved', 'Resubmission requested']
// 20.12.2026 (UI): waiting for the admin is amber (grey read as disabled)
export const KYC_TONE: Record<KycStatus, string> = { 'Awaiting admin approval': 'warning', 'Under Verification': 'info', Approved: 'success', 'Resubmission requested': 'danger' }
export const KYC_LABEL: Record<KycStatus, string> = { 'Awaiting admin approval': 'Awaiting admin approval', 'Under Verification': 'Awaiting check', Approved: 'Approved', 'Resubmission requested': 'Resubmission requested' }
/** Client 08.12.2026: six KYC documents, each verified or rejected (with a reason) on its own. Same list as the server. */
export const KYC_DOCS = ['PAN Card', 'Aadhaar', 'GST', 'MSME', 'Rent Agreement', 'EB Bill'] as const
/** Needed before KYC can be approved; GST and MSME are optional but, once uploaded, must be verified too. */
export const KYC_REQUIRED_DOCS: readonly string[] = ['PAN Card', 'Aadhaar', 'Rent Agreement', 'EB Bill']
export type KycDocReview = { status: 'Pending' | 'Verified' | 'Rejected'; reason?: string; by?: string; at?: string; method?: 'Manual' | 'API' }
export type KycDocType = (typeof KYC_DOCS)[number]
export type KycCase = {
  caseId: string
  /** GST status of the linked application (GET /onboarding/kyc/:id only). */
  appGst?: AppGstRef
  franchiseId?: string
  applicationId?: string
  applicant: string
  loi: string
  region: string
  status: KycStatus
  docs: { type: KycDocType; checked: boolean; versions: { v: number; fileId?: string; file: string; at: string; by: string }[]; review?: KycDocReview }[]
  fields: { pan: string; entityType: string; nameOnPan: string; fatherName?: string; dob: string; aadhaarLast4: string; address: string }
  note: string
  checklist: { panActive: boolean; aadhaarConsent: boolean; addressLegible: boolean; rentValid: boolean }
  api?: { at: string; nameMatch: number; panStatus?: string; providerRef?: string; provider?: string } | null
  decision?: { by: string; at: string; reason?: string } | null
  submittedBy?: string
  submittedAt: string
  history?: { at: string; by: string; action: string; detail?: string }[]
}

export const message = (e: unknown) => errMsg(e)
export const isForbidden = (e: unknown) => e instanceof ApiError && e.status === 403

/** Module rights as the current app checks them (module rule AND global action). */
export function useRights(module: AppModule) {
  const allow = useCanIn(module)
  return allow
}
export const useMyRole = () => useRole()
export const myName = () => getSession()?.name ?? ''

/** Open a stored file (KYC documents etc.) in a new tab through the authenticated download. */
export async function openFile(fileId: string) {
  const win = window.open('', '_blank')
  try {
    const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    if (win) win.location.href = url
    else window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    win?.close()
    throw e
  }
}

export const csvDate = () => new Date().toISOString().slice(0, 10)

export function ToneBadge({ map, value, dot = true, label }: { map: Record<string, string>; value?: string; dot?: boolean; label?: string }) {
  if (!value) return <span className="text-subtle">—</span>
  return (
    <Badge tone={map[value] ?? 'neutral'} dot={dot}>
      {label ?? value}
    </Badge>
  )
}

export const maskTail = (v?: string, keep = 4) => (!v ? '—' : v.length <= keep ? v : `${'•'.repeat(Math.min(8, v.length - keep))}${v.slice(-keep)}`)

/** The franchise's security deposits: the v2 SD register filtered by franchise no. (`/finance/sd/:id` opens a new SD form). */
export const sdListLink = (frId: string) => `/finance/sd?franchiseeNo=${encodeURIComponent(frId)}`

/** 09.12: Franchise › Master data is view-only (status of the franchise and every site step). Changes happen in the
 *  owning modules (Onboarding, Legal, Finance, Projects, Transfers / Exits). Set to false to bring the edit buttons back. */
export const MASTER_VIEW_ONLY = true
