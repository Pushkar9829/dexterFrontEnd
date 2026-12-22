// Fields from Sumit's Daak build (8d8afe2, src/pages/operations/daak/DaakHub.tsx) that v2's Postal & courier screens
// add on top of the shared dak store (`@/data/daakData`): receiving / dispatching branch or hub, sender email,
// cheque-included flag, remarks, recipient phone / email, handled-by staff, particulars, and the Cheque Linking
// Studio (cheques in custody, saved on the server at /courier/inward/:dakId/cheques and /courier/cheques).
import { actorName, logAudit, nowIso } from '@/data/workflow'
import { daakLoader, daakStore, type ChequeRecord, type InwardDak, type OutwardDak } from '@/data/daakData'
import { get as httpGet, post as httpPost } from '@/lib/api'
import { createStore } from '@/lib/store'
import { apiEnabled, createLoader, errMsg, fetchAll, fromPaise, toPaise } from '@/data/opsApi'

// ── Masters (Sumit's option lists) ─────────────────────────────────────────
export const DAK_BRANCHES = [
  'Delhi Central Hub',
  'Agra Zonal Office',
  'Jaipur Regional Office',
  'Mumbai Headquarters (BKC)',
  'Lucknow Operations Hub',
  'Patna Regional Office',
]
export const DISPATCH_BRANCHES = DAK_BRANCHES.slice(0, 4)
export const ATTACHMENT_DOCUMENT_TYPES = [
  'Franchise Agreement (Stamp Paper)',
  'WLA Franchise Application Form',
  'Security Cheque Copy',
  'KYC Dossier (PAN, Aadhaar, Bank Details)',
  'NOC & Bank Solvency Certificate',
  'Affidavit & Indemnity Bond',
  'ATM Key Handover Memo',
  'Cash Loading Register physical copy',
  'Courier Booking Slip / Consignment Receipt (POD)',
  'Postal Charges Receipt / Challan',
  'Welcome Kit & ATM Dongle',
  'Termination & Legal Notice',
  'Tax Invoice / Bill of Supply',
  'Board Resolution / Authority Letter',
  'Other Commercial Document',
]
/** Sumit's COURIER_OPTIONS (Courier Service Provider / Courier Provider and the "All Couriers" filter). */
export const COURIER_OPTIONS = ['BlueDart', 'DTDC', 'Speed Post', 'Trackon', 'Professional Couriers', 'Hand Delivery']
/** Courier values that need no docket / AWB (Sumit's "Hand Delivery"; "By Hand" on older records). */
export const BY_HAND = ['Hand Delivery', 'By Hand']
/** Sumit's Internal Recipient Department list (inward); also used for the outward Dispatching Department. */
export const DAK_DEPARTMENTS = [
  'Cheque Clearing Team',
  'Legal & Compliance',
  'ATM Operations & Logistics',
  'Finance & Accounts',
  'Franchise Onboarding Desk',
]
/** Sumit's "Documents in this Dak" categories (inward Document Category). */
export const DOCUMENT_CATEGORIES = [
  'Security Cheque',
  'Franchise Agreement (Stamp Paper)',
  'KYC Dossier (PAN, Aadhaar, Bank Details)',
  'NOC & Bank Solvency Certificate',
  'Affidavit & Indemnity Bond',
  'ATM Key Handover Memo',
  'Cash Loading Register physical copy',
  'Welcome Kit & ATM Dongle',
  'Termination & Legal Notice',
  'Other Commercial Papers',
]
/** A Sumit list plus the record's stored value when it is an older v2 value, so editing an old record still shows it. */
export const withCurrent = (list: string[], current?: string) => (current && !list.includes(current) ? [...list, current] : list)
export const CHEQUE_BANKS = [
  'HDFC Bank',
  'State Bank of India',
  'ICICI Bank',
  'Axis Bank',
  'Bank of Baroda',
  'Punjab National Bank',
  'Kotak Mahindra Bank',
]
export type ChequeLinkType = ChequeRecord['linkType']
export const CHEQUE_LINK_TYPES: { value: ChequeLinkType; label: string }[] = [
  { value: 'CONTAINS', label: 'CONTAINS (Original Instrument Inside Parcel)' },
  { value: 'REPLACEMENT_FOR', label: 'REPLACEMENT_FOR (Replacing Bounced/Old Cheque)' },
  { value: 'SUPPORTING_DOC', label: 'SUPPORTING_DOC (Photocopy / Counterfoil)' },
]
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// ── Extra record fields (optional: older records do not carry them) ───────────
export type InwardExtras = { branch?: string; chequeIncluded?: boolean; remarks?: string; sender: InwardDak['sender'] & { email?: string } }
export type OutwardExtras = {
  branch?: string
  recipientPhone?: string
  recipientEmail?: string
  handledBy?: string
  handledByCode?: string
  remarks?: string
  document: OutwardDak['document'] & { particulars?: string }
}
export type InwardX = InwardDak & InwardExtras
export type OutwardX = OutwardDak & OutwardExtras
export const inX = (r: InwardDak) => r as InwardX
export const outX = (r: OutwardDak) => r as OutwardX

// ── Cheques in custody ───────────────────────────────────────────────────────
type Result = { ok: true; id: string } | { ok: false; error: string }
type ApiCheque = Omit<ChequeRecord, 'amount' | 'accountNumber' | 'ifscCode'> & { amountPaise: number }
const chequeFromApi = (c: ApiCheque): ChequeRecord => ({
  chequeId: c.chequeId,
  chequeNumber: c.chequeNumber,
  bankName: c.bankName,
  branchName: c.branchName ?? '',
  partyName: c.partyName,
  franchiseeId: c.franchiseeId ?? '',
  atmId: c.atmId ?? '',
  amount: fromPaise(c.amountPaise),
  chequeDate: c.chequeDate ?? '',
  accountNumber: '',
  ifscCode: '',
  verificationStatus: c.verificationStatus,
  custodian: c.custodian ?? '',
  vaultLocation: c.vaultLocation ?? '',
  originatingDakId: c.originatingDakId,
  originatingDocket: c.originatingDocket ?? '',
  courier: c.courier ?? '',
  receivedDate: c.receivedDate ?? '',
  linkType: c.linkType,
  notes: c.notes ?? '',
})
/** API mode: the cheque custody register comes from GET /courier/cheques (mock mode keeps the built-in sample list). */
export const chequeLoader = createLoader('cheques in custody', async () => {
  const list = await fetchAll<ApiCheque>('/courier/cheques')
  daakStore.set((p) => ({ ...p, cheques: list.map(chequeFromApi) }))
})

export type ChequeLinkInput = {
  chequeNumber: string
  bankName: string
  branchName: string
  amount: number
  partyName: string
  franchiseeId: string
  atmId: string
  linkType: ChequeLinkType
  custodian: string
  vaultLocation: string
  notes: string
}
function chequeLinkError(i: ChequeLinkInput): string | null {
  if (!/^\d{6}$/.test(i.chequeNumber.trim())) return 'Please enter the 6-digit Cheque Number'
  if (!i.bankName) return 'Drawn On Bank is required'
  if (!(i.amount > 0)) return 'Cheque Amount (₹) must be greater than zero'
  if (i.partyName.trim().length < 2) return 'Party / Account Name is required'
  return null
}

/** Link a physical cheque found in an inward dak (Sumit's linkChequeToDak); the dak is marked Cheque Included. */
export async function linkChequeToDakAsync(dakId: string, input: ChequeLinkInput): Promise<Result> {
  const err = chequeLinkError(input)
  if (err) return { ok: false, error: err }
  const chequeNumber = input.chequeNumber.trim()
  if (apiEnabled) {
    try {
      const { amount, ...rest } = input
      const c = await httpPost<ApiCheque>(`/courier/inward/${encodeURIComponent(dakId)}/cheques`, {
        ...rest,
        chequeNumber,
        amountPaise: toPaise(amount),
      })
      await Promise.all([daakLoader.reload(), chequeLoader.reload()])
      return { ok: true, id: c.chequeId }
    } catch (e) {
      return { ok: false, error: errMsg(e) }
    }
  }
  const s = daakStore.get()
  const dak = s.inward.find((r) => r.id === dakId)
  if (!dak) return { ok: false, error: `Dak with ID ${dakId} not found` }
  const n = s.cheques.map((c) => Number(c.chequeId.match(/(\d+)$/)?.[1] ?? 0)).reduce((a, b) => Math.max(a, b), 0) + 1
  const chequeId = `CHQ-${new Date().getFullYear()}-${String(n).padStart(4, '0')}`
  const by = actorName()
  const cheque: ChequeRecord = {
    ...input,
    chequeNumber,
    chequeId,
    chequeDate: nowIso().slice(0, 10),
    accountNumber: '',
    ifscCode: '',
    verificationStatus: 'Verified',
    originatingDakId: dak.id,
    originatingDocket: dak.docketNo,
    courier: dak.courierCompany || dak.mode,
    receivedDate: dak.receivedAt.slice(0, 10),
    envelopeAttachmentName: dak.scans.find((f) => f.kind === 'Envelope')?.name,
  }
  daakStore.set((p) => ({
    ...p,
    cheques: [cheque, ...p.cheques],
    inward: p.inward.map((r) =>
      r.id === dakId
        ? ({
            ...r,
            chequeIncluded: true,
            history: [
              ...r.history,
              { at: nowIso(), by, action: 'Cheque linked', note: `${chequeId} · #${chequeNumber} ${cheque.bankName} (${cheque.linkType})` },
            ],
          } as InwardDak)
        : r,
    ),
  }))
  logAudit('Postal & Courier', chequeId, 'Cheque linked to inward dak', dakId)
  return { ok: true, id: chequeId }
}

// ── Courier Provider / Document type masters (UAT 16.12 "Search + add + dropdown") ──────────
// Sumit's lists stay built in; values a user adds are kept on the server (POST /courier/masters, also saved
// automatically when an outward dak uses a new value) and here in mock mode, so they show next time.
export type DakMasterKind = 'courier' | 'documentType'
type DakMasters = Record<DakMasterKind, string[]>
const masterStore = createStore<DakMasters>('dexter.daak.masters.v1', () => ({ courier: [], documentType: [] }))
const BUILT_IN: Record<DakMasterKind, string[]> = { courier: COURIER_OPTIONS, documentType: ATTACHMENT_DOCUMENT_TYPES }
/** API mode: values added earlier (GET /courier/masters/:kind → added). */
export const dakMasterLoader = createLoader('courier / document lists', async () => {
  const [courier, documentType] = await Promise.all(
    (['courier', 'documentType'] as const).map((k) => httpGet<{ added?: string[] }>(`/courier/masters/${k}`).then((r) => r.added ?? [])),
  )
  masterStore.set({ courier, documentType })
})
const mergeCi = (base: string[], extra: string[]) => {
  const seen = new Set(base.map((v) => v.toLowerCase()))
  return [...base, ...extra.filter((v) => !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()))]
}
/** Built-in list + values added by users (case-insensitive, no duplicates). */
export function useDakMasterOptions(kind: DakMasterKind): string[] {
  dakMasterLoader.use()
  const m = masterStore.use()
  return mergeCi(BUILT_IN[kind], m[kind])
}
/** Add a value to the Courier Provider / Document type list; returns the stored spelling. */
export async function addDakMasterAsync(
  kind: DakMasterKind,
  raw: string,
): Promise<{ ok: true; value: string } | { ok: false; error: string }> {
  const value = raw.trim().replace(/\s+/g, ' ')
  if (value.length < 2) return { ok: false, error: 'Enter at least 2 characters.' }
  if (value.length > 80) return { ok: false, error: 'Keep it under 80 characters.' }
  const existing = mergeCi(BUILT_IN[kind], masterStore.get()[kind]).find((v) => v.toLowerCase() === value.toLowerCase())
  if (existing) return { ok: true, value: existing }
  if (apiEnabled) {
    try {
      const r = await httpPost<{ value: string }>('/courier/masters', { kind, value })
      masterStore.set((p) => ({ ...p, [kind]: mergeCi(p[kind], [r.value]) }))
      return { ok: true, value: r.value }
    } catch (e) {
      return { ok: false, error: errMsg(e) }
    }
  }
  masterStore.set((p) => ({ ...p, [kind]: [...p[kind], value] }))
  logAudit('Postal & Courier', value, kind === 'courier' ? 'Courier provider added' : 'Document type added', value)
  return { ok: true, value }
}
