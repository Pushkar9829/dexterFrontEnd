// Small formatting + franchise-context helpers shared by the EOD / WLA / TDS / Transaction Data screens.
import { createStore } from '@/lib/store'
import { siteStore, type Site } from '@/data/network'
import { eodFundingOf, eodStore } from '@/data/eodStore'

export const inr = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)

/** Franchises that own at least one CBR / Cash Loading site (demo picker on the mobile screens). */
export function franchiseIdsWithSites(sites: Site[]) {
  return [...new Set(sites.filter((s) => eodFundingOf(s)).map((s) => s.frId))]
}
function defaultFranchise() {
  const sites = siteStore.get().sites
  const byFr = new Map<string, Site[]>()
  sites.forEach((s) => byFr.set(s.frId, [...(byFr.get(s.frId) ?? []), s]))
  const withEod = eodStore.get().records.map((r) => r.frId)
  const pick = withEod.find((id) => (byFr.get(id) ?? []).some((s) => s.machineType !== 'CRM' && eodFundingOf(s))) ?? withEod[0]
  if (pick) return pick
  const best = [...byFr.entries()].find(
    ([, ss]) => ss.some((s) => s.machineType === 'CRM' && eodFundingOf(s)) && ss.some((s) => s.machineType !== 'CRM' && eodFundingOf(s)),
  )
  return best?.[0] ?? sites[0]?.frId ?? ''
}
/**
 * The franchise the mobile app is signed in as. The mobile shell's demo user has no Franchise-Master ID, so the
 * franchise-side screens keep their own demo selection (also lets testers prove "only the mapped franchise sees it").
 */
export const mobileFrStore = createStore<string>('dexter.ops.mobileFr.v1', defaultFranchise)
export const useMobileFr = () => mobileFrStore.use()
