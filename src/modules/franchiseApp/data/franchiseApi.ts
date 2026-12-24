// Site / franchise API for Sumit's franchise mobile app (frontend-main 8d8afe2). The screens keep Sumit's UI and his
// data shapes (MobileUser, SiteProjectItem); this file fills those shapes from the backend:
//   sign-in  → /auth/* (shared helpers in @/mobile/data/mobileSession: password → MFA / device OTP → tokens)
//   user     → /auth result + GET /my/franchise
//   sites    → GET /my/sites (every site of the franchise) + GET /my/installations (6-stage installation record)
//   journey  → GET /my/lifecycle (registration → KYC → LOI / legal → accounts → SD / CLF → installation → Apna App → handover)
//   Legal (LOI / Agreement / Affidavit / PVC / KYC) and Accounts (settlement, payout, SD, GST, CLF) → /my/legal, /my/accounts, /my/finance
// The operational modules (complaints, CBR, EOD, payout, …) still run on Sumit's mock data.
import { useSyncExternalStore } from 'react'
import { ApiError, api, hasTokens, uploadFile } from '@/lib/api'
import {
  mobileApiLogin,
  mobileApiResend,
  mobileApiVerify,
  mobileAuthStore,
  mobileSignOut,
  type ApiLoginResult,
  type OtpPurpose,
} from '@/mobile/data/mobileSession'
import { DEMO_MOBILE_USERS, type MobileUser, type SiteProjectItem } from './mobileMockData'

// ── API shapes (only the fields used here) ──
type ApiFranchise = {
  frId: string
  name: string
  code?: string
  state?: string
  city?: string
  atms?: number
  kyc?: string
  status?: string
}
type ApiSite = {
  siteId: string
  atmId?: string
  frId: string
  siteType?: string
  machineType?: string
  location?: string
  address?: string
  state?: string
  district?: string
  installation?: string
  operational?: boolean
  steps?: { sdMapping?: { status?: string } }
}
type Entry = { status: string; value?: string; crmReview?: string; crmRemark?: string; linked?: string }
type CheckItem = { key: string; label: string; active?: boolean; statuses?: string[] }
type Stage = { key: string; state: string }
type HistoryRow = { at?: string; by?: string; action?: string; detail?: string }
type ApiInstall = {
  installId: string
  siteId: string
  atmId?: string
  status: string
  approval?: string
  locked?: boolean
  targetDate?: string
  approvedAt?: string
  readiness?: Record<string, Entry>
  equipment?: Record<string, Entry>
  documentation?: Record<string, Entry>
  activation?: {
    techLive?: string
    techLiveDate?: string
    cashLive?: string
    cashLiveDate?: string
    projectionDate?: string
    remarks?: string
  }
  checklists?: { readiness?: CheckItem[]; equipment?: CheckItem[] }
  stages?: Stage[]
  completion?: { pct: number }
  history?: HistoryRow[]
  photos?: { stage: string; deleted?: boolean; replacedById?: string }[]
  franchiseContact?: { name?: string; contactMobile?: string; contactEmail?: string }
}

export type SiteUpdate = { title: string; sub: string; at: string }
type State = { user: MobileUser | null; sites: LiveSiteItem[]; updates: SiteUpdate[]; loading: boolean; error: string }

// ── tiny store ──
let state: State = { user: null, sites: [], updates: [], loading: false, error: '' }
const listeners = new Set<() => void>()
const set = (next: Partial<State>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}
export const useFranchiseApp = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  )

// ── formatting ──
const fmtDate = (iso?: string) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : ''
const fmtDateTime = (iso?: string) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : ''
const live = (v?: string) => (v === 'Live' ? 'Done' : 'Pending') // Sumit's Tech / Cash Live options are Done / Pending

function checklist(items: CheckItem[] | undefined, entries: Record<string, Entry> | undefined) {
  const details: Record<string, string> = {}
  const labels: Record<string, string> = {}
  const options: Record<string, string[]> = {}
  const reviews: Record<string, { review?: string; remark?: string; linked?: string }> = {}
  for (const it of items ?? []) {
    if (it.active === false) continue
    const e = entries?.[it.key]
    details[it.key] = e?.status || 'Pending'
    labels[it.key] = it.label
    options[it.key] = it.statuses ?? []
    reviews[it.key] = { review: e?.crmReview, remark: e?.crmRemark, linked: e?.linked }
  }
  return { details, labels, options, reviews }
}

const STEP_KEYS: Record<string, keyof SiteProjectItem['steps']> = {
  info: 'siteInfo',
  readiness: 'readiness',
  equipment: 'installation',
  activation: 'activation',
  documentation: 'documents',
  final: 'final',
}

/** A site card plus the raw installation values the franchise edits (ISO dates, lock / approval state). */
type ItemMeta = { options: Record<string, string[]>; reviews: Record<string, { review?: string; remark?: string; linked?: string }> }
export type LiveSiteItem = SiteProjectItem & {
  raw?: {
    status: string
    approval?: string
    locked: boolean
    activation: NonNullable<ApiInstall['activation']>
    atmId: string
    /** The first-transaction slip (activation photo) is on the record. */
    hasSlip: boolean
    readiness: ItemMeta
    equipment: ItemMeta
  }
}

function toSiteItem(s: ApiSite, r: ApiInstall | undefined, fr: ApiFranchise | null): LiveSiteItem {
  const done = !!r && (r.locked || r.approval === 'Approved')
  const steps = { siteInfo: false, readiness: false, installation: false, activation: false, documents: false, final: false }
  for (const st of r?.stages ?? []) if (STEP_KEYS[st.key]) steps[STEP_KEYS[st.key]] = st.state === 'Complete'
  const rd = checklist(r?.checklists?.readiness, r?.readiness)
  const eq = checklist(r?.checklists?.equipment, r?.equipment)
  const doc = (k: string) => r?.documentation?.[k]?.status ?? 'Pending'
  return {
    id: r?.installId ?? s.siteId,
    siteId: s.siteId,
    loiNo: s.siteId,
    name: s.location || s.siteId,
    location: [s.district, s.state].filter(Boolean).join(', ') || s.address || '—',
    model: s.siteType || s.machineType || '—',
    overallStatus: done ? 'Completed' : r ? 'In Progress' : 'Pending',
    completedDate: done ? fmtDate(r?.approvedAt) || undefined : undefined,
    expectedDate: r?.targetDate ? fmtDate(r.targetDate) : undefined,
    progress: r?.completion?.pct ?? 0,
    steps,
    readinessDetails: rd.details as SiteProjectItem['readinessDetails'],
    readinessLabels: rd.labels,
    equipmentDetails: eq.details as SiteProjectItem['equipmentDetails'],
    equipmentLabels: eq.labels,
    activationDetails: {
      techLive: live(r?.activation?.techLive),
      techLiveDate: fmtDate(r?.activation?.techLiveDate) || undefined,
      cashLive: live(r?.activation?.cashLive),
      cashLiveDate: fmtDate(r?.activation?.cashLiveDate) || undefined,
      projectionCompletionDate: fmtDate(r?.activation?.projectionDate),
    },
    docsStatus: {
      agreement: doc('agreement'),
      loiStatus: doc('loi'),
      affidavitStatus: doc('affidavit'),
      apnaApp: doc('apnaApp'),
      wlaAccount: doc('wla'),
      payoutAccount: doc('payout'),
      gst: doc('gst'),
    },
    atmId: s.atmId || r?.atmId || '',
    sdStatus: s.steps?.sdMapping?.status === 'Completed' ? 'Verified & Approved' : s.steps?.sdMapping?.status || 'Not Started',
    installId: r?.installId,
    raw: r
      ? {
          status: r.status,
          approval: r.approval,
          locked: !!r.locked,
          activation: r.activation ?? {},
          atmId: r.atmId || s.atmId || '',
          hasSlip: (r.photos ?? []).some((p) => p.stage === 'activation' && !p.deleted && !p.replacedById),
          readiness: { options: rd.options, reviews: rd.reviews },
          equipment: { options: eq.options, reviews: eq.reviews },
        }
      : undefined,
    franchisee: {
      name: r?.franchiseContact?.name || fr?.name || '—',
      phone: r?.franchiseContact?.contactMobile || '',
      email: r?.franchiseContact?.contactEmail || '',
    },
  }
}

function toUser(fr: ApiFranchise | null, sites: ApiSite[]): MobileUser {
  const a = mobileAuthStore.get()?.api
  const first = sites[0]
  return {
    ...DEMO_MOBILE_USERS.franchise, // avatar and role title come from Sumit's demo persona
    id: a?.userId ?? '',
    name: a?.name ?? fr?.name ?? '',
    franchiseId: fr?.frId ?? a?.frId ?? '',
    phone: a?.mobile ? `+91 ${a.mobile}` : '',
    email: a?.email ?? '',
    lastLogin: fmtDateTime(mobileAuthStore.get()?.prevLoginAt ?? mobileAuthStore.get()?.loginAt),
    primarySiteId: first?.siteId ?? '—',
    primaryAtmId: first?.atmId || 'Pending (Tech live)',
  }
}

/** Loads the signed-in franchise, its sites and their installation records. */
export async function loadFranchiseData(): Promise<MobileUser | null> {
  set({ loading: true, error: '' })
  try {
    const [fr, siteList, inst] = await Promise.all([
      api<ApiFranchise>('/my/franchise').catch(() => null),
      // a team member whose role has no Site Master still gets in, without the site list
      api<{ items: ApiSite[] }>('/my/sites', { query: { limit: 200 } }).catch((e) => {
        if (e instanceof ApiError && e.status === 403 && e.code === 'ROLE_NOT_ALLOWED') return { items: [] as ApiSite[] }
        throw e
      }),
      api<{ items: ApiInstall[] }>('/my/installations').catch(() => ({ items: [] as ApiInstall[] })),
    ])
    const byInstallSite = new Map<string, ApiInstall>()
    for (const r of inst.items) if (!byInstallSite.has(r.siteId)) byInstallSite.set(r.siteId, r) // newest first
    const sites = siteList.items.map((s) => toSiteItem(s, byInstallSite.get(s.siteId), fr))
    const updates: SiteUpdate[] = inst.items
      .flatMap((r) =>
        (r.history ?? []).map((h) => ({
          title: h.action || 'Installation updated',
          sub: `${r.atmId || r.siteId}${h.detail ? ` – ${h.detail}` : ''}`,
          at: h.at ?? '',
        })),
      )
      .sort((x, y) => (y.at > x.at ? 1 : -1))
      .slice(0, 2)
      .map((u) => ({ ...u, at: fmtDateTime(u.at) }))
    const user = toUser(fr, siteList.items)
    set({ user, sites, updates, loading: false })
    return user
  } catch (e) {
    set({ loading: false, error: e instanceof Error ? e.message : 'Could not load your sites.' })
    return null
  }
}

/** A saved session (tokens + franchise login) → reload the data; otherwise the login screen shows. */
export async function resumeSession(): Promise<MobileUser | null> {
  const a = mobileAuthStore.get()?.api
  if (!hasTokens() || !a || a.role !== 'Franchisee') return null
  return loadFranchiseData()
}

/** Franchise submits the installation to the CRM (POST /my/installations/:id/submit). */
export async function submitInstallation(installId: string, remark?: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await api(`/my/installations/${encodeURIComponent(installId)}/submit`, {
      method: 'POST',
      body: remark?.trim() ? { remark: remark.trim() } : {},
    })
    await loadFranchiseData()
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Submit failed.' }
  }
}

export function signOutFranchise() {
  mobileSignOut()
  set({ user: null, sites: [], updates: [] })
}

export { mobileApiLogin as apiLogin, mobileApiVerify as apiVerify, mobileApiResend as apiResend }
export type { ApiLoginResult, OtpPurpose }

// ══════════════ Site journey up to the operations handover (GET /my/lifecycle) + live Legal / Accounts data ══════════════

export type Cell = 'Done' | 'In Progress' | 'Pending' | 'Locked'
export type JourneySite = {
  siteId: string
  atmId: string
  location: string
  status: string
  cells: Record<'loi' | 'legal' | 'settlement' | 'payout' | 'clf' | 'project' | 'firstTxn' | 'handover', Cell> | null
  loiStage: string
  loiStages: string[]
  clfStage: string
  clfStages: string[]
  legal: Record<'LOI' | 'Agreement' | 'Affidavit' | 'KYC' | 'PVC', { upload: string; verification: string; final: string }>
  accounts: {
    settlement: { bank?: string; type?: string; approval: string; mappedOn?: string } | null
    payout: { bank?: string; status?: string } | null
    payoutChangePending: boolean
  }
  sd: string
  installation: { installId: string; status: string; approval?: string; locked: boolean; approvedAt?: string; pct: number } | null
  apnaApp: { registered: boolean; userId?: string; sharedStatus?: string; at?: string }
  clf: { recordId: string; status: string; amount?: number; utr?: string; paymentDate?: string; at?: string }[]
  cashRegister: { mappedAt?: string } | null
  handover: {
    status: string
    operationsExecutive?: string
    assignedAt?: string
    takenOverAt?: string
    checklist: Record<string, boolean>
  } | null
  openTasks: number
}
export type Journey = {
  frId: string
  application: {
    appId: string
    status: string
    submittedAt?: string
    adminApprovedAt?: string
    approvedAt?: string
    franchiseCreatedAt?: string
    gst: string
  } | null
  kyc: {
    caseId: string
    status: string
    submittedAt?: string
    decidedAt?: string
    docs: { type: string; review: string; reason?: string }[]
  } | null
  items: JourneySite[]
}
export const getJourney = () => api<Journey>('/my/lifecycle')

export type LegalDoc = {
  docId: string
  siteId: string
  atmId?: string
  kind: 'LOI' | 'AFF' | 'AGR' | 'KYC' | 'PVC' | 'BNK'
  status: string
  version?: number
  dueDate?: string
  instructions?: string
  feedback?: string
  versions?: { v?: number; version?: number; file?: string; fileName?: string; at?: string }[]
  uploads?: {
    uploadId: string
    version?: number
    file?: string
    fileId?: string
    uploadedAt?: string
    decision?: string
    reason?: string
  }[]
  couriers?: { direction: string; courier: string; awb: string; dispatchedAt?: string; status: string; deliveredAt?: string }[]
  meta?: { title: string; short: string }
}
export const getLegalDocs = () => api<{ items: LegalDoc[] }>('/my/legal/docs').then((r) => r.items)
/** Franchise uploads the signed copy of a legal document (file → /files, then the Legal module records it for review). */
export async function uploadSignedCopy(docId: string, file: File) {
  const f = await uploadFile(file, { purpose: 'legal', entity: 'LegalDocument', ref: docId })
  return api(`/my/legal/docs/${encodeURIComponent(docId)}/upload`, {
    method: 'POST',
    body: { fileId: f.fileId, name: f.name, sizeKb: Math.max(1, Math.round((f.size || file.size) / 1024)) },
  })
}

export type MyAccount = {
  siteId: string
  atmId?: string
  account: {
    type?: string
    bank?: string
    holder?: string
    accountNo?: string
    ifsc?: string
    branch?: string
    mappedOn?: string
    approval?: string
    settlement?: string
  } | null
  payout: { bank?: string; accountNo?: string; ifsc?: string; status?: string } | null
  payoutChangePending: boolean
}
export const getMyAccounts = () => api<{ items: MyAccount[] }>('/my/accounts').then((r) => r.items)

export type FinRecord = {
  recordId: string
  atmId?: string
  siteId?: string
  status: string
  data: Record<string, any>
  createdAt?: string
  updatedAt?: string
}
export const getMyFinance = (kind: 'security-deposits' | 'gst-invoices' | 'ac-change-requests') =>
  api<{ items: FinRecord[] }>(`/my/finance/${kind}`, { query: { limit: 100 } }).then((r) => r.items)

// ── installation edits by the franchise (the CRM verifies them); the screen reloads once its last save is done ──
const recordFor = (installId: string) => encodeURIComponent(installId)
export async function saveEntry(installId: string, stage: 'readiness' | 'equipment' | 'documentation', key: string, status: string) {
  await api(`/my/installations/${recordFor(installId)}/entries/${stage}/${encodeURIComponent(key)}`, { method: 'PATCH', body: { status } })
}
export async function saveActivation(
  installId: string,
  body: {
    techLive?: 'Pending' | 'Live'
    techLiveDate?: string
    cashLive?: 'Pending' | 'Live'
    cashLiveDate?: string
    projectionDate?: string
    atmId?: string
  },
) {
  await api(`/my/installations/${recordFor(installId)}/activation`, { method: 'PATCH', body })
}
/** Photo from the phone: GPS position when the browser gives one (source "GPS Camera"), otherwise "Gallery". */
export async function uploadInstallPhoto(
  installId: string,
  stage: 'readiness' | 'equipment' | 'activation' | 'documentation',
  itemKey: string,
  file: File,
) {
  const gps = await new Promise<string | undefined>((res) => {
    if (!navigator.geolocation) return res(undefined)
    navigator.geolocation.getCurrentPosition(
      (p) => res(`${p.coords.latitude.toFixed(4)},${p.coords.longitude.toFixed(4)}`),
      () => res(undefined),
      { timeout: 4000 },
    )
  })
  const f = await uploadFile(file, { purpose: 'installation-photo', entity: 'SiteInstallation', ref: installId })
  await api(`/my/installations/${recordFor(installId)}/photos`, {
    method: 'POST',
    body: { stage, itemKey, name: f.name, fileId: f.fileId, source: gps ? 'GPS Camera' : 'Gallery', ...(gps ? { gps } : {}) },
  })
}
