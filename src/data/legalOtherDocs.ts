import { createStore } from '@/lib/store'
import { apiEnabled, del, patch, post } from '@/lib/api'
import { apiCall, createLoader, fetchAll, toastError } from '@/data/bizApi'
import { isoToSlash, legalIsFranchisee, slashToIso, snOf } from '@/data/legalApi'
import { franchiseNameOf, siteAt } from '@/lib/siteRef'

export type OtherDocCategory =
  | 'Bank Mandate'
  | 'Power of Attorney'
  | 'NOC Clearance'
  | 'Indemnity Bond'
  | 'Rent Agreement'
  | 'Board Resolution'
  | 'Legal Notice'
  | 'Property Deed'
  | 'Other'

export type OtherDocStatus = 'Verified' | 'Pending Review' | 'Action Required' | 'Expired'

export interface OtherDocFile {
  /** API mode: stored file id (POST /files) */
  fileId?: string
  name: string
  sizeKb: number
  type: string
}

export interface OtherDocRecord {
  id: string
  sn: number
  siteId: string
  atmId: string
  franchiseeName: string
  mobileNumber: string
  model: string
  category: OtherDocCategory
  docTitle: string
  docRefNumber: string
  issuingAuthority: string
  issueDate: string
  /** Notice only (client 14.12.2026). */
  noticeType?: string
  receivedDate?: string
  replyDueDate?: string
  expiryDate: string
  status: OtherDocStatus
  verifiedBy: string
  verificationDate: string
  documents: OtherDocFile[]
  remark: string
  createdAt: string
  updatedAt: string
}

export interface OtherDocsState {
  records: OtherDocRecord[]
}

const SEED_OTHER_DOCS_RAW: OtherDocRecord[] = [
  {
    id: 'DOC-2025-001',
    sn: 1,
    siteId: 'S-1001',
    atmId: 'ATM001',
    franchiseeName: 'Shree Sai Financial Services',
    mobileNumber: '+91 98765 43210',
    model: 'Hitachi ATM Model XYZ',
    category: 'Bank Mandate',
    docTitle: 'HDFC Corporate Settlement Mandate',
    docRefNumber: 'BNK-MND-HDFC-0921',
    issuingAuthority: 'HDFC Bank Ltd., Kothrud Branch',
    issueDate: '10/08/2025',
    expiryDate: '09/08/2028',
    status: 'Verified',
    verifiedBy: 'Paras Dubey',
    verificationDate: '12/08/2025',
    documents: [
      { name: 'HDFC_Bank_Mandate_Signed.pdf', sizeKb: 1450, type: 'application/pdf' },
      { name: 'Cancelled_Cheque_HDFC.jpg', sizeKb: 420, type: 'image/jpeg' },
    ],
    remark: 'Verified with bank signatory card and IFSC confirmation',
    createdAt: '2025-08-10T11:00:00.000Z',
    updatedAt: '2025-08-12T14:30:00.000Z',
  },
  {
    id: 'DOC-2025-002',
    sn: 2,
    siteId: 'S-1005',
    atmId: 'ATM003',
    franchiseeName: 'Om Finserve',
    mobileNumber: '+91 98123 45678',
    model: 'GRG ATM Model ABC',
    category: 'Rent Agreement',
    docTitle: 'Commercial Shop Lease Deed (5 Years)',
    docRefNumber: 'LEASE-AHM-2025-4829',
    issuingAuthority: 'Sub-Registrar Office, Ahmedabad',
    issueDate: '01/08/2025',
    expiryDate: '31/07/2030',
    status: 'Verified',
    verifiedBy: 'Meera Iyer',
    verificationDate: '05/08/2025',
    documents: [
      { name: 'Registered_Rent_Agreement_5Y.pdf', sizeKb: 3820, type: 'application/pdf' },
      { name: 'Electricity_Bill_Premises.pdf', sizeKb: 510, type: 'application/pdf' },
    ],
    remark: 'Registered lease deed with municipal tax receipts attached',
    createdAt: '2025-08-01T09:30:00.000Z',
    updatedAt: '2025-08-05T16:20:00.000Z',
  },
  {
    id: 'DOC-2025-003',
    sn: 3,
    siteId: 'S-1012',
    atmId: 'ATM007',
    franchiseeName: 'Kuber ATM Solutions',
    mobileNumber: '+91 97654 32109',
    model: 'NCR ATM Model 5886',
    category: 'Power of Attorney',
    docTitle: 'Special Power of Attorney (Site Operations)',
    docRefNumber: 'POA-BLR-004921',
    issuingAuthority: 'Notary Public, Bengaluru',
    issueDate: '15/08/2025',
    expiryDate: '14/08/2028',
    status: 'Pending Review',
    verifiedBy: 'Paras Dubey',
    verificationDate: '18/08/2025',
    documents: [
      { name: 'Special_POA_Kuber_ATM.pdf', sizeKb: 2120, type: 'application/pdf' },
    ],
    remark: 'Awaiting notary seal legibility re-check',
    createdAt: '2025-08-15T10:15:00.000Z',
    updatedAt: '2025-08-18T11:00:00.000Z',
  },
  {
    id: 'DOC-2025-004',
    sn: 4,
    siteId: 'S-1018',
    atmId: 'ATM011',
    franchiseeName: 'Madhav Enterprises',
    mobileNumber: '+91 98987 65432',
    model: 'Diebold ATM Model 5500',
    category: 'NOC Clearance',
    docTitle: 'Society & Landlord No-Objection Certificate',
    docRefNumber: 'NOC-LKO-2025-0918',
    issuingAuthority: 'Mayur Commercial Society, Lucknow',
    issueDate: '18/08/2025',
    expiryDate: '17/08/2027',
    status: 'Verified',
    verifiedBy: 'Paras Dubey',
    verificationDate: '20/08/2025',
    documents: [
      { name: 'Society_NOC_Letter.pdf', sizeKb: 1140, type: 'application/pdf' },
    ],
    remark: 'Full society committee resolution attached with clearance seal',
    createdAt: '2025-08-18T13:45:00.000Z',
    updatedAt: '2025-08-20T10:30:00.000Z',
  },
  {
    id: 'DOC-2025-005',
    sn: 5,
    siteId: 'S-1024',
    atmId: 'ATM015',
    franchiseeName: 'Shakti Associates',
    mobileNumber: '+91 90012 34567',
    model: 'Hitachi ATM Model ABC',
    category: 'Indemnity Bond',
    docTitle: 'Operator Cash Handling Indemnity Bond',
    docRefNumber: 'IND-CHN-2025-8841',
    issuingAuthority: 'Judicial Magistrate, Chennai',
    issueDate: '22/08/2025',
    expiryDate: '21/08/2028',
    status: 'Verified',
    verifiedBy: 'Rahul Patil',
    verificationDate: '25/08/2025',
    documents: [
      { name: 'Indemnity_Bond_Stamp_500.pdf', sizeKb: 1980, type: 'application/pdf' },
    ],
    remark: 'Executed on Rs. 500 stamp paper with two witness signatures',
    createdAt: '2025-08-22T14:20:00.000Z',
    updatedAt: '2025-08-25T15:10:00.000Z',
  },
  {
    id: 'DOC-2025-006',
    sn: 6,
    siteId: 'S-1030',
    atmId: 'ATM018',
    franchiseeName: 'Balaji FinTech',
    mobileNumber: '+91 94250 87654',
    model: 'GRG ATM Model H22N',
    category: 'Board Resolution',
    docTitle: 'Certified Board Resolution for Bank Account Linking',
    docRefNumber: 'BR-2025-08-019',
    issuingAuthority: 'Balaji FinTech Private Limited Board',
    issueDate: '24/08/2025',
    expiryDate: '23/08/2029',
    status: 'Action Required',
    verifiedBy: 'Meera Iyer',
    verificationDate: '26/08/2025',
    documents: [
      { name: 'Board_Resolution_Extract.pdf', sizeKb: 980, type: 'application/pdf' },
    ],
    remark: 'Director DIN numbers missing in resolution extract; resubmission requested',
    createdAt: '2025-08-24T16:00:00.000Z',
    updatedAt: '2025-08-26T17:40:00.000Z',
  },
]

/** Seed records re-pointed at real Site Master sites (deterministic via siteAt). */
function seedOtherDocs(): OtherDocRecord[] {
  return SEED_OTHER_DOCS_RAW.map((r, i) => {
    const site = siteAt(i * 5 + 2)
    return { ...r, siteId: site.siteId, atmId: site.atmId, franchiseeName: franchiseNameOf(site) || r.franchiseeName }
  })
}

// API mode keeps its own cache key and starts empty (never shows the mock seed); hydrated by otherDocsLoader.
export const otherDocsStore = apiEnabled
  ? createStore<OtherDocsState>('dexter_other_docs_store_api_v1', () => ({ records: [] }))
  : createStore<OtherDocsState>('dexter_other_docs_store_v2', () => ({ records: seedOtherDocs() }))

// ───────────── Backend (API mode): /legal/other-docs ─────────────

type ApiOtherDoc = Omit<OtherDocRecord, 'id' | 'sn' | 'verifiedBy' | 'verificationDate'> & { otherId: string; frId?: string; verifiedBy?: string; verificationDate?: string }

const otherFromApi = (d: ApiOtherDoc): OtherDocRecord => ({
  id: d.otherId,
  sn: snOf(d.otherId),
  siteId: d.siteId,
  atmId: d.atmId ?? '',
  franchiseeName: d.franchiseeName ?? '',
  mobileNumber: d.mobileNumber ?? '',
  model: d.model ?? '',
  category: d.category,
  docTitle: d.docTitle ?? '',
  docRefNumber: d.docRefNumber ?? '',
  issuingAuthority: d.issuingAuthority ?? '',
  issueDate: isoToSlash(d.issueDate),
  noticeType: d.noticeType,
  receivedDate: d.receivedDate ? isoToSlash(d.receivedDate) : undefined,
  replyDueDate: d.replyDueDate ? isoToSlash(d.replyDueDate) : undefined,
  expiryDate: isoToSlash(d.expiryDate),
  status: d.status ?? 'Pending Review',
  verifiedBy: d.verifiedBy ?? '',
  verificationDate: isoToSlash(d.verificationDate),
  documents: (d.documents ?? []).map((f) => ({ name: f.name, sizeKb: f.sizeKb ?? 0, type: f.type ?? 'application/pdf', fileId: f.fileId })),
  remark: d.remark ?? '',
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
})

/** Editable fields only — status / verifiedBy / verificationDate are set by POST /legal/other-docs/:id/verify. */
function otherToApi(p: Partial<OtherDocRecord>) {
  const b: Record<string, unknown> = {}
  const copy = ['franchiseeName', 'model', 'category', 'docTitle', 'docRefNumber', 'issuingAuthority', 'remark'] as const
  copy.forEach((k) => {
    if (p[k] !== undefined) b[k] = p[k]
  })
  if (p.mobileNumber !== undefined) b.mobileNumber = (p.mobileNumber ?? '').replace(/[^\d+]/g, '').slice(-15)
  if (p.issueDate !== undefined) b.issueDate = slashToIso(p.issueDate)
  if (p.expiryDate !== undefined) b.expiryDate = slashToIso(p.expiryDate)
  if (p.documents !== undefined) b.documents = p.documents.map((d) => ({ name: d.name, sizeKb: Math.max(0, Math.round(d.sizeKb || 0)), type: d.type || 'application/pdf', fileId: d.fileId }))
  return b
}

/** Hydration: staff GET /legal/other-docs; Franchisee GET /my/legal/other-docs (own franchise, read-only, deleted hidden). */
export const otherDocsLoader = createLoader('legal documents', async () => {
  const items = await fetchAll<ApiOtherDoc>(legalIsFranchisee() ? '/my/legal/other-docs' : '/legal/other-docs')
  otherDocsStore.set({ records: items.map(otherFromApi) })
})

const upsert = (r: OtherDocRecord) => otherDocsStore.set((s) => ({ records: s.records.some((x) => x.id === r.id) ? s.records.map((x) => (x.id === r.id ? r : x)) : [r, ...s.records] }))

export function useOtherDocRecords() {
  const load = otherDocsLoader.use()
  const state = otherDocsStore.use()
  return {
    records: state.records,
    load,
  }
}

export function getOtherDocRecord(id: string): OtherDocRecord | undefined {
  return otherDocsStore.get().records.find((r) => r.id === id)
}

/**
 * Create / update + decision. API mode: POST or PATCH /legal/other-docs, then — when the chosen status is
 * Verified / Action Required and differs from the server's — POST /legal/other-docs/:id/verify (maker-checker:
 * the creator cannot verify; the save itself is kept and the refusal is toasted). Resolves the saved record.
 */
export async function saveOtherDoc(id: string | undefined, payload: Omit<OtherDocRecord, 'id' | 'sn' | 'createdAt' | 'updatedAt'>): Promise<OtherDocRecord> {
  if (!apiEnabled || legalIsFranchisee()) {
    if (id) {
      updateOtherDocRecord(id, payload)
      return getOtherDocRecord(id)!
    }
    return addOtherDocRecord(payload)
  }
  const saved = id
    ? await apiCall(() => patch<ApiOtherDoc>(`/legal/other-docs/${encodeURIComponent(id)}`, otherToApi(payload)), 'Update failed')
    : await apiCall(() => post<ApiOtherDoc>('/legal/other-docs', { siteId: payload.siteId, ...otherToApi(payload) }), 'Save failed')
  let rec = otherFromApi(saved)
  upsert(rec)
  if ((payload.status === 'Verified' || payload.status === 'Action Required') && payload.status !== rec.status) {
    try {
      const v = await post<ApiOtherDoc>(`/legal/other-docs/${encodeURIComponent(rec.id)}/verify`, { decision: payload.status, remark: payload.remark || undefined })
      rec = otherFromApi(v)
      upsert(rec)
    } catch (e) {
      toastError(e, `Saved, but not marked ${payload.status}`)
    }
  }
  return rec
}

/** Verify / return (API: POST /legal/other-docs/:id/verify). */
export async function verifyOtherDoc(id: string, decision: 'Verified' | 'Action Required', remark?: string): Promise<boolean> {
  if (!apiEnabled || legalIsFranchisee()) return updateOtherDocRecord(id, { status: decision, remark: remark ?? '' })
  const v = await apiCall(() => post<ApiOtherDoc>(`/legal/other-docs/${encodeURIComponent(id)}/verify`, { decision, remark }), 'Verification failed')
  upsert(otherFromApi(v))
  return true
}

// ───────────── Local (mock mode / franchise app) ─────────────

export function addOtherDocRecord(
  payload: Omit<OtherDocRecord, 'id' | 'sn' | 'createdAt' | 'updatedAt'>
): OtherDocRecord {
  const state = otherDocsStore.get()
  const nextSn = state.records.length > 0 ? Math.max(...state.records.map((r) => r.sn)) + 1 : 1
  const numId = String(nextSn).padStart(3, '0')
  const id = `DOC-2025-${numId}`
  const now = new Date().toISOString()

  const newRecord: OtherDocRecord = {
    ...payload,
    id,
    sn: nextSn,
    createdAt: now,
    updatedAt: now,
  }

  otherDocsStore.set((s) => ({
    ...s,
    records: [newRecord, ...s.records],
  }))

  return newRecord
}

export function updateOtherDocRecord(
  id: string,
  payload: Partial<Omit<OtherDocRecord, 'id' | 'sn' | 'createdAt'>>
): boolean {
  const state = otherDocsStore.get()
  const exists = state.records.some((r) => r.id === id)
  if (!exists) return false

  const now = new Date().toISOString()
  otherDocsStore.set((s) => ({
    ...s,
    records: s.records.map((r) =>
      r.id === id ? { ...r, ...payload, updatedAt: now } : r
    ),
  }))

  return true
}

/** Soft delete. API mode: DELETE /legal/other-docs/:id {reason} (verified documents are locked → refused). */
export async function removeOtherDocRecord(id: string, reason: string): Promise<boolean> {
  if (!apiEnabled || legalIsFranchisee()) return deleteOtherDocRecord(id)
  await apiCall(() => del(`/legal/other-docs/${encodeURIComponent(id)}`, { reason }), 'Delete failed')
  otherDocsStore.set((s) => ({ ...s, records: s.records.filter((r) => r.id !== id) }))
  return true
}

/** Local delete (mock mode). */
export function deleteOtherDocRecord(id: string): boolean {
  const state = otherDocsStore.get()
  const exists = state.records.some((r) => r.id === id)
  if (!exists) return false

  otherDocsStore.set((s) => ({
    ...s,
    records: s.records.filter((r) => r.id !== id),
  }))

  return true
}
