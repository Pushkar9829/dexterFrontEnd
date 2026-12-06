// KYC through the current app's data layer (@/data/kyc) for mock mode only (no backend): cases live in the browser
// store, exactly as the current KYC screens use them. With a backend everything, including case-detail edits
// (PATCH /onboarding/kyc/:id { fields }), goes to the server.
import { apiEnabled } from '@/lib/api'
import { decide as decideLocal, getKycCase, updateCase, type KycCase as V1Case } from '@/data/kyc'
import { getSession } from '@/lib/auth'
import { KYC_DOCS, type KycCase } from './shared'

export const mockMode = !apiEnabled

/** Browser-store case → the v2 (API) shape. */
export const fromLocal = (c: V1Case): KycCase => ({
  caseId: c.id,
  franchiseId: c.franchiseId,
  applicant: c.applicant,
  loi: c.loi,
  region: c.region,
  status: c.status,
  docs: c.docs.map((d) => ({ type: d.type, checked: d.checked, versions: d.versions.map((v) => ({ ...v })) })),
  fields: { ...c.fields },
  note: c.note,
  checklist: { ...c.checklist },
  api: c.api ? { at: c.api.at, nameMatch: c.api.nameMatch } : null,
  decision: c.decision ?? null,
  submittedAt: c.submittedAt,
})

/** v2 case → browser-store shape (mock-mode updates). */
const toLocal = (k: KycCase): V1Case => ({
  id: k.caseId,
  franchiseId: k.franchiseId ?? '',
  applicant: k.applicant,
  loi: k.loi,
  region: k.region,
  status: k.status === 'Awaiting admin approval' ? 'Under Verification' : k.status,
  docs: KYC_DOCS.map((type) => {
    const d = k.docs.find((x) => x.type === type)
    return { type, checked: !!d?.checked, versions: [...(d?.versions ?? [])].sort((a, b) => b.v - a.v).map((v) => ({ v: v.v, file: v.file, at: v.at, by: v.by })) }
  }),
  fields: { ...k.fields },
  note: k.note ?? '',
  checklist: { ...k.checklist },
  api: k.api ? { at: k.api.at, nameMatch: k.api.nameMatch } : null,
  decision: k.decision ?? undefined,
  submittedAt: k.submittedAt,
})

export const localCase = (id: string) => {
  const c = getKycCase(id)
  return c ? fromLocal(c) : null
}

// Mock-mode review actions (same effects as the current KYC workspace without a backend).
export function mockUpdate(id: string, patch: Partial<V1Case>) {
  updateCase(id, patch)
  return localCase(id)!
}
export function mockVerify(k: KycCase) {
  return mockUpdate(k.caseId, {
    api: { at: new Date().toISOString(), nameMatch: 98 },
    checklist: { ...k.checklist, panActive: true, aadhaarConsent: true },
    docs: toLocal(k).docs.map((d) => (d.type === 'Rent Agreement' ? d : { ...d, checked: true })),
  })
}
export function mockDocsChecked(k: KycCase, checked: string[]) {
  return mockUpdate(k.caseId, { docs: toLocal(k).docs.map((d) => ({ ...d, checked: checked.includes(d.type) })) })
}
export function mockAddVersion(k: KycCase, type: (typeof KYC_DOCS)[number], file: string) {
  const by = getSession()?.name ?? 'You'
  return mockUpdate(k.caseId, {
    docs: toLocal(k).docs.map((d) => (d.type === type ? { ...d, checked: false, versions: [{ v: (d.versions[0]?.v ?? 0) + 1, file, at: new Date().toISOString(), by }, ...d.versions] } : d)),
  })
}
export function mockDecide(id: string, approve: boolean, reason?: string) {
  decideLocal(id, approve, reason)
  return localCase(id)!
}
