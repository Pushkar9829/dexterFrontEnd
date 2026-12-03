// Master-data lookups for the finance forms (auto-fill when an ATM, site, HPY code or franchise is entered).
// Everything comes from the API (Site Master, franchise record, approved GST mapping, earlier finance records):
// no seeded or sample values.
import { ApiError, get } from '@/lib/api'
import { CLF_SETTLEMENT_BANKS } from '@/data/financeClf'
import { INDIAN_STATES } from '@/data/financeGst'
import { SD_BANKS } from '@/data/financeSd'
import { useApi } from '~/lib/useApi'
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
export async function findSite(ref: string): Promise<SiteInfo | null> {
  const id = ref.trim()
  if (id.length < 3) return null
  try {
    return await get<SiteInfo>(`/sites/by-atm/${encodeURIComponent(id.toUpperCase())}`)
  } catch (e) {
    if (status(e) !== 404 && status(e) !== 403) throw e
    if (status(e) === 404) {
      try {
        return (await get<{ site: SiteInfo }>(`/sites/${encodeURIComponent(id)}`)).site
      } catch (e2) {
        if (status(e2) !== 404 && status(e2) !== 403) throw e2
        if (status(e2) === 404) return null
      }
    }
  }
  // no Master Data access: identity fields from the site directory
  const r = await get<{ items: SiteInfo[] }>('/sites/directory', { q: id })
  const k = id.toLowerCase()
  return r.items.find((s) => s.atmId?.toLowerCase() === k || s.siteId?.toLowerCase() === k) ?? null
}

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
