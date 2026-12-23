// The franchisee's own sites from the API, merged into the shared site store:
//  - GET /my/sites: site facts (ATM, machine type, location, engineer, manager), no bank data;
//  - GET /my/accounts: settlement / WLA and payout mappings, account numbers masked to the last 4 digits.
// A plain replace (loadMySites) would drop the bank mappings, so we merge both into the site records.
import { apiEnabled, get } from '@/lib/api'
import { siteStore, toSite, type Site } from '@/data/network'
import { ownPapersClosed } from '@/lib/access'

type MyAccount = { siteId: string; account: Site['account'] | null; payout: Site['payout'] | null; hpy?: Site['hpy']; sd?: Site['sd'] }

const FACTS = [
  'atmId',
  'projectId',
  'frId',
  'siteType',
  'machineType',
  'modelNo',
  'location',
  'address',
  'state',
  'district',
  'pin',
  'operational',
  'installation',
  'monthlyTxns',
] as const

export async function syncMySites() {
  if (!apiEnabled) return
  const [r, acc] = await Promise.all([
    get<{ items: Site[] } | Site[]>('/my/sites', { limit: 200 }),
    // older API without the route, or accounts closed to this person: keep what we have
    ownPapersClosed().then((closed) => (closed ? null : get<{ items: MyAccount[] }>('/my/accounts').catch(() => null))),
  ])
  const items = Array.isArray(r) ? r : r.items
  if (!items.length) return
  const accounts = acc ? new Map(acc.items.map((a) => [a.siteId, a])) : null
  const local = new Map(siteStore.get().sites.map((s) => [s.siteId, s]))
  const mine: Site[] = items.map((x) => {
    const old = local.get(x.siteId) ?? toSite(x)
    const next: Record<string, unknown> = { ...old }
    for (const k of FACTS) if (x[k] !== undefined) next[k] = x[k]
    if (x.engineer) next.engineer = { ...old.engineer, ...x.engineer }
    if (x.manager) next.manager = { ...old.manager, ...x.manager }
    if (accounts) {
      const a = accounts.get(x.siteId)
      next.account = a?.account ?? undefined
      next.payout = a?.payout ?? undefined
      next.hpy = a?.hpy
      next.sd = a?.sd
    }
    return next as unknown as Site
  })
  const ids = new Set(mine.map((s) => s.siteId))
  const frIds = new Set(mine.map((s) => s.frId))
  // Drop this franchise's sites the API no longer lists; leave other records untouched.
  siteStore.set((st) => ({ ...st, sites: [...mine, ...st.sites.filter((s) => !ids.has(s.siteId) && !frIds.has(s.frId))] }))
}
