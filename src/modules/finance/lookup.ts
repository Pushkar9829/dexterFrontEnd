// Master-data lookups for the finance forms (auto-fill when an ATM, site, HPY code or franchise is entered).
// Everything comes from the API (Site Master, franchise record, approved GST mapping, earlier finance records):
// no seeded or sample values.
import { ApiError, get } from '@/lib/api'
import { CLF_SETTLEMENT_BANKS } from '@/data/financeClf'
import { INDIAN_STATES } from '@/data/financeGst'
import { SD_BANKS } from '@/data/financeSd'
import { useApi } from '@/lib/useApi'
import type { FinPage, FinRec } from './lib'

export type SiteInfo = {
  siteId: string
  atmId: string
  frId?: string
  location?: string
  address?: string
  state?: string
  district?: string
  pin?: string
  account?: { bank?: string; holder?: string; accountNo?: string; ifsc?: string; branch?: string }
  payout?: { bank?: string; accountNo?: string; ifsc?: string }
}

const status = (e: unknown) => (e instanceof ApiError ? e.status : 0)

/** Site Master record for an ATM ID or Site ID (full record for Master Data roles, else the site directory). */
export async function findSite(ref: string, by: 'atm' | 'site' = 'atm'): Promise<SiteInfo | null> {
  // UAT 07.12.2026 §5: an ATM ID is looked up among ATM IDs only, a Site ID among Site IDs only (no cross-matching)
  const id = ref.trim()
  if (id.length < 3) return null
  try {
    if (by === 'atm') return await get<SiteInfo>(`/sites/by-atm/${encodeURIComponent(id.toUpperCase())}`)
    return (await get<{ site: SiteInfo }>(`/sites/${encodeURIComponent(id)}`)).site
  } catch (e) {
    if (status(e) === 404) return null
    if (status(e) !== 403) throw e
  }
  // no Master Data access: identity fields from the site directory
  const r = await get<{ items: SiteInfo[] }>('/sites/directory', { q: id, by })
  const k = id.toLowerCase()
  return r.items.find((s) => (by === 'atm' ? s.atmId : s.siteId)?.toLowerCase() === k) ?? null
}

/** Core account mapping of a site (UAT 07.12.2026 §9–§10): saving, settlement, WLA and payout accounts. */
export type MappedAcc = {
  bank?: string
  holder?: string
  accountNo?: string
  ifsc?: string
  branch?: string
  status?: string
  recordId?: string
  source: string
}
export type SiteAccounts = {
  siteId: string
  atmId: string
  frId: string
  frName?: string
  frMobile?: string
  frEmail?: string
  plan?: string
  saving?: MappedAcc
  settlement?: MappedAcc
  wla?: MappedAcc
  payout?: MappedAcc
  missing: string[]
}
export async function siteAccounts(ref: { atmId?: string; siteId?: string }): Promise<SiteAccounts | null> {
  try {
    return await get<SiteAccounts>('/finance/accounts/site-accounts', ref.atmId ? { atmId: ref.atmId } : { siteId: ref.siteId! })
  } catch {
    return null
  }
}

/** IFSC → bank and branch (free IFSC directory through the API); null when unknown or the service is down. */
export type IfscInfo = {
  found: boolean
  ifsc: string
  bank?: string
  branch?: string
  address?: string
  city?: string
  district?: string
  state?: string
}
const ifscSeen = new Map<string, Promise<IfscInfo | null>>()
export function lookupIfsc(code: string): Promise<IfscInfo | null> {
  const c = code.trim().toUpperCase()
  if (!/^[A-Z]{4}[A-Z0-9]{7}$/.test(c)) return Promise.resolve(null)
  if (!ifscSeen.has(c))
    ifscSeen.set(
      c,
      get<IfscInfo>(`/ifsc/${c}`)
        .then((r) => (r.found ? r : null))
        .catch(() => null),
    )
  return ifscSeen.get(c)!
}

/** Category master items (plans with their SD amount, HPY / vendor accounts …). */
export type CategoryItem = { code: string; name: string; description?: string; category?: string; active: boolean; amount?: number }
const catCache = new Map<string, Promise<CategoryItem[]>>()
export function loadCategory(key: string) {
  if (!catCache.has(key))
    catCache.set(
      key,
      get<{ items: CategoryItem[] }>(`/categories/${key}`)
        .then((r) => r.items.filter((x) => x.active))
        .catch(() => (catCache.delete(key), [] as CategoryItem[])),
    )
  return catCache.get(key)!
}
export const useCategory = (key: string) => useApi(() => loadCategory(key), [key]).data ?? []

/** Franchise name / state / city from the franchise record (needs Franchise view; otherwise nothing). */
export async function findFranchise(frId: string): Promise<{ name?: string; state?: string; city?: string } | null> {
  if (!frId?.trim()) return null
  try {
    const f = await get<{ name?: string; state?: string; city?: string }>(`/franchises/${encodeURIComponent(frId.trim())}`)
    return { name: f.name, state: f.state, city: f.city }
  } catch {
    return null
  }
}

/** The franchise's latest approved GST mapping (GSTIN, PAN, state, address, contact). */
export async function approvedGstMapping(frId: string): Promise<Record<string, any> | null> {
  if (!frId) return null
  try {
    const r = await get<FinPage>('/finance/gst-mappings', { frId, status: 'Approved', sort: '-data.effectiveDate', limit: 1 })
    return r.items[0]?.data ?? null
  } catch {
    return null
  }
}

/** Latest earlier record of a register for the same ATM (e.g. its HPY code). */
export async function lastRecordFor(key: string, atmId: string): Promise<FinRec | null> {
  if (!atmId) return null
  try {
    const r = await get<FinPage>(`/finance/${key}`, { atmId, limit: 1 })
    return r.items[0] ?? null
  } catch {
    return null
  }
}

/** ATM ID for an HPY code, from earlier CLF payments and settlement account mappings. */
export async function atmForHpy(hpy: string): Promise<string | null> {
  const code = hpy.trim().toLowerCase()
  if (!code) return null
  for (const key of ['clf', 'settlement-mappings']) {
    try {
      const r = await get<FinPage>(`/finance/${key}`, { q: hpy.trim(), limit: 50 })
      const hit = r.items.find((x) => String(x.data.hpyCode ?? '').toLowerCase() === code && x.atmId)
      if (hit) return hit.atmId!
    } catch {
      /* no access to that register */
    }
  }
  return null
}

// ── option lists ─────────────────────────────────────────────────────────
/** Same option sources as the current app (bank / state lists), not sample records. */
export const BANK_NAMES: readonly string[] = [...new Set([...SD_BANKS, 'IndusInd Bank'])]
export const STATES: readonly string[] = INDIAN_STATES
export const CLF_BANKS: readonly string[] = CLF_SETTLEMENT_BANKS

type EmployeeOpt = { employeeId: string; name: string; designation?: string; department?: string }
let employeesCache: Promise<EmployeeOpt[]> | null = null
export const loadEmployees = () =>
  (employeesCache ??= get<{ items: EmployeeOpt[] }>('/employees/picker', { limit: 500 })
    .then((r) => r.items)
    .catch((e) => {
      employeesCache = null
      throw e
    }))
export const useEmployees = () => useApi(loadEmployees)
/** Departments of the real employee list. */
export function useDepartments() {
  const e = useApi(loadEmployees)
  return [...new Set((e.data ?? []).map((x) => x.department).filter(Boolean) as string[])].sort()
}

/** HPY codes already used on CLF payments and settlement account mappings. */
let hpyCache: Promise<string[]> | null = null
export function useHpyCodes() {
  const r = useApi(
    () =>
      (hpyCache ??= Promise.all(
        ['clf', 'settlement-mappings'].map((k) =>
          get<FinPage>(`/finance/${k}`, { limit: 200 })
            .then((p) => p.items.map((x) => String(x.data.hpyCode ?? '')).filter(Boolean))
            .catch(() => [] as string[]),
        ),
      ).then((xs) => [...new Set(xs.flat())].sort())),
  )
  return r.data ?? []
}
