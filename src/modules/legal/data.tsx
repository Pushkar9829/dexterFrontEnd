// Legal (v2) data helpers: franchisee self-service (/my/*) loaders, the franchise hierarchy index (tier, ATMs, MF),
// a per-session cache of GET /legal/sites/:ref, sortable table headers and report-mode links.
import { pool } from '@/lib/helpers'
import { onLiveChange } from '@/lib/live'
import { useEffect, useMemo, useState } from 'react'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { fetchAll } from '@/data/bizApi'
import { franchiseStore } from '@/data/franchises'
import { loadNetwork, networkStore } from '@/data/network'
import {
  DOC_SEQUENCE,
  enc,
  legalDocDone,
  type SiteLegal,
  useIsFranchisee,
  type ChequeRec,
  type LegalDoc,
  type OtherRec,
  type PvcRec,
  type SiteInfo,
  type SiteRecordResp,
} from './shared'

export { pool }

// ───────────────────────── Franchisee (same endpoints as the current app's data layer) ─────────────────────────
// legal.ts hydrateLegal: GET /my/legal/docs + GET /my/sites; legalCheques / legalPvc / legalOtherDocs loaders:
// GET /my/legal/cheques | pvc | other-docs. The staff /legal/* routes refuse franchise users.

export type MySite = {
  siteId: string
  atmId: string
  frId: string
  siteType?: string
  machineType?: string
  location?: string
  address?: string
  state?: string
  district?: string
  pin?: string
  createdAt?: string
}
export type MyFranchise = {
  frId: string
  name: string
  tier?: string
  atms?: number
  city?: string
  state?: string
  parent?: { kind: string; id: string; name: string }
}

/** GET /my/legal/docs (own franchise, all documents, no audit trail). */
export async function myDocs(): Promise<LegalDoc[]> {
  const r = await get<{ items: (Partial<LegalDoc> & Pick<LegalDoc, 'docId' | 'siteId' | 'kind' | 'status' | 'version'>)[] }>(
    '/my/legal/docs',
  )
  return r.items.map((d) => ({ ...d, versions: d.versions ?? [], uploads: d.uploads ?? [] }) as LegalDoc)
}
let mySitesCache: Promise<MySite[]> | null = null
export const mySites = () =>
  (mySitesCache ??= fetchAll<MySite>('/my/sites').catch((e) => {
    mySitesCache = null
    throw e
  }))
let myFranchiseCache: Promise<MyFranchise | null> | null = null
export const myFranchise = () => (myFranchiseCache ??= get<MyFranchise>('/my/franchise').catch(() => null))

/** Franchise-facing SiteInfo from /my/sites (+ /my/franchise). Signatory = the signed-in franchise user (as the current app). */
export function siteFromMine(s: MySite, fr: MyFranchise | null): SiteInfo {
  return {
    siteId: s.siteId,
    atmId: s.atmId,
    frId: s.frId,
    franchiseName: fr?.name,
    signatory: getSession()?.name,
    location: s.location,
    address: s.address,
    state: s.state,
    district: s.district,
    pin: s.pin,
    model: s.siteType,
  }
}

/** Same readiness rule as the backend (LOI → AFF → AGR → KYC → PVC). */
export function readinessOf(docs: Pick<LegalDoc, 'kind' | 'status'>[], legal?: SiteLegal | null): SiteRecordResp['readiness'] {
  const approved = DOC_SEQUENCE.filter((k) => legalDocDone(k, docs, legal)).length
  const next = DOC_SEQUENCE.find((k) => !legalDocDone(k, docs, legal))
  return {
    approved,
    total: DOC_SEQUENCE.length,
    needAction: DOC_SEQUENCE.length - approved,
    cleared: approved === DOC_SEQUENCE.length,
    nextInSequence: next ?? null,
    compliance: approved === DOC_SEQUENCE.length ? 'Legally cleared' : 'Compliance pending',
  }
}

/** Franchisee version of GET /legal/sites/:ref built from the /my/* endpoints. */
export async function mySiteRecord(ref: string): Promise<SiteRecordResp> {
  const [sites, fr, docs] = await Promise.all([mySites(), myFranchise(), myDocs()])
  const s = sites.find((x) => x.siteId === ref || x.atmId.toLowerCase() === ref.toLowerCase())
  if (!s) throw new Error('This site is not one of your franchise sites')
  const own = docs.filter((d) => d.siteId === s.siteId).sort((a, b) => DOC_SEQUENCE.indexOf(a.kind) - DOC_SEQUENCE.indexOf(b.kind))
  const [cheques, pvc, otherDocs] = await Promise.all([
    fetchAll<ChequeRec>('/my/legal/cheques', { siteId: s.siteId }),
    fetchAll<PvcRec>('/my/legal/pvc', { siteId: s.siteId }),
    fetchAll<OtherRec>('/my/legal/other-docs', { siteId: s.siteId }),
  ])
  return { site: siteFromMine(s, fr), docs: own, readiness: readinessOf(own), cheques, pvc, otherDocs }
}

/** Register / record endpoints: staff /legal/…, franchise users /my/legal/… (read-only). */
export const registerPath = (franchisee: boolean, kind: 'cheques' | 'pvc' | 'other-docs') =>
  franchisee ? `/my/legal/${kind}` : `/legal/${kind}`

// ───────────────────────── Franchise hierarchy (GET /franchises via the shared data layer) ─────────────────────────

export type FrInfo = { frId: string; name: string; tier: string; atms: number | null; city?: string; state?: string; mf: string }

/**
 * Franchise index by frId from the shared network stores (`loadNetwork()` = GET /franchises → franchiseStore + networkStore).
 * Only trusted after a successful server load (the stores start from local seed data). Roles without Franchise › View
 * (e.g. Legal Team) get null and fall back to /legal/sites names; franchise users get their own franchise (/my/franchise).
 * MF = the Master Franchise in the hierarchy: the franchise itself for a Master, its MF parent for a franchise, else "".
 */
export function useNetworkIndex(): Map<string, FrInfo> | null {
  const franchisee = useIsFranchisee()
  const [ok, setOk] = useState(false)
  const [mine, setMine] = useState<MyFranchise | null>(null)
  useEffect(() => {
    let live = true
    if (franchisee) void myFranchise().then((f) => live && setMine(f))
    else
      loadNetwork()
        .then((r) => live && setOk(r))
        .catch(() => live && setOk(false))
    return () => {
      live = false
    }
  }, [franchisee])
  const frs = franchiseStore.use()
  const net = networkStore.use()
  return useMemo(() => {
    if (franchisee) {
      if (!mine) return null
      const mf = mine.tier === 'Master' ? mine.name : mine.parent?.kind === 'MF' ? mine.parent.name : ''
      return new Map([
        [
          mine.frId,
          { frId: mine.frId, name: mine.name, tier: mine.tier ?? '', atms: mine.atms ?? null, city: mine.city, state: mine.state, mf },
        ],
      ])
    }
    if (!ok) return null
    const names = new Map(frs.map((f) => [f.id, f.name]))
    return new Map(
      frs.map((f) => {
        const node = net.nodes[f.id]
        const mf = f.tier === 'Master' ? f.name : node?.parent.kind === 'MF' ? (names.get(node.parent.id) ?? node.parent.name) : ''
        return [f.id, { frId: f.id, name: f.name, tier: f.tier, atms: f.atms, city: f.city, state: f.state, mf }]
      }),
    )
  }, [franchisee, mine, ok, frs, net])
}

// ───────────────────────── Site info cache (GET /legal/sites/:ref) ─────────────────────────

const siteCache = new Map<string, Promise<SiteInfo | null>>()
// real time: cached look-ups are re-read after any change
onLiveChange(() => {
  siteCache.clear()
  mySitesCache = null
  myFranchiseCache = null
})
export const siteInfo = (siteId: string) => {
  let p = siteCache.get(siteId)
  if (!p) {
    p = get<SiteRecordResp>(`/legal/sites/${enc(siteId)}`)
      .then((r) => r.site as SiteInfo)
      .catch(() => {
        siteCache.delete(siteId)
        return null
      })
    siteCache.set(siteId, p)
  }
  return p
}
/** Drop a site from the session cache (after its signatory changed). */
export const invalidateSiteInfo = (siteId: string) => void siteCache.delete(siteId)
/** Site info for many sites (6 at a time, cached for the session). */
export async function siteInfos(ids: string[]) {
  const uniq = [...new Set(ids)]
  const got = await pool(uniq, 6, siteInfo)
  return new Map(uniq.map((id, i) => [id, got[i]]).filter((x): x is [string, SiteInfo] => !!x[1]))
}

// ───────────────────────── Site register: legal tracker and franchise contact in bulk ─────────────────────────

/**
 * Every page of a list endpoint. Same query (and key order) as the shared store loaders in data/network.ts, so a read
 * that is already on its way for them is shared instead of sent twice.
 */
async function listAll<T>(path: string): Promise<T[]> {
  type P = { items: T[]; pages?: number }
  const read = (page: number) => get<P>(path, { limit: 200, page })
  const first = await read(1)
  const rest = Array.from({ length: Math.max(0, (first.pages ?? 1) - 1) }, (_, i) => i + 2)
  return [first, ...(await pool(rest, 3, read))].flatMap((r) => r.items)
}

/**
 * Site record + legal tracker by siteId. GET /sites gives all sites in a few requests to roles that see the legal part;
 * a site it does not give (other roles, or not listed there) is read from GET /legal/sites/:ref.
 * Returns plain objects, not Maps: useApi compares answers as JSON.
 */
export async function siteDetails(ids: string[]): Promise<Record<string, SiteInfo>> {
  const listed = await listAll<SiteInfo & { siteType?: string }>('/sites').catch(() => [])
  const out: Record<string, SiteInfo> = {}
  for (const { siteId, atmId, frId, location, state, district, siteType, legal } of listed)
    if (legal) out[siteId] = { siteId, atmId, frId, location, state, district, model: siteType, legal }
  for (const [id, s] of await siteInfos(ids.filter((id) => !out[id]))) out[id] = s
  return out
}

export type FrContact = { name?: string; phone: string }
/**
 * Franchise name and contact number by frId. They belong to the franchise, so GET /franchises answers for all of them;
 * without Franchise › View (e.g. Legal Team) one site per franchise is read instead of every site.
 */
export async function franchiseContacts(sites: { siteId: string; frId: string }[]): Promise<Record<string, FrContact>> {
  const listed = await listAll<{ frId: string; name: string; contactMobile?: string }>('/franchises').catch(() => [])
  const all = new Map(listed.map((f) => [f.frId, { name: f.name, phone: f.contactMobile ?? '' }]))
  const out: Record<string, FrContact> = {}
  const ask = new Map<string, string>()
  for (const { frId, siteId } of sites) {
    const f = all.get(frId)
    if (f) out[frId] = f
    else if (frId && !ask.has(frId)) ask.set(frId, siteId)
  }
  const got = await siteInfos([...ask.values()])
  for (const [frId, siteId] of ask) {
    const s = got.get(siteId)
    if (s) out[frId] = { name: s.franchiseName, phone: s.contact?.phone ?? '' }
  }
  return out
}

// ───────────────────────── Search, sorting, report links ─────────────────────────

export type SortDir = 'asc' | 'desc'
export type Sort = { key: string; dir: SortDir }

/** Sort a copy of `rows` by the value `pick` returns for the sort key (numbers numerically, text A–Z, blanks last). */
export function sortBy<T>(rows: T[], sort: Sort | null, pick: (r: T, key: string) => string | number | null | undefined) {
  if (!sort) return rows
  const m = sort.dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const x = pick(a, sort.key)
    const y = pick(b, sort.key)
    const xe = x == null || x === ''
    const ye = y == null || y === ''
    if (xe || ye) return xe && ye ? 0 : xe ? 1 : -1
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * m
    return String(x).localeCompare(String(y), 'en-IN', { numeric: true, sensitivity: 'base' }) * m
  })
}
/** Sort kept in the URL as `sort=key` / `sort=-key`. */
export const parseSort = (v: string): Sort | null => (v ? { key: v.replace(/^-/, ''), dir: v.startsWith('-') ? 'desc' : 'asc' } : null)
export const sortParam = (s: Sort) => (s.dir === 'desc' ? `-${s.key}` : s.key)

/** Keep `?source=report` on internal links while the page is in report mode. */
export function rq(path: string, report: boolean) {
  if (!report) return path
  const [base, hash = ''] = path.split('#')
  const [p, qs = ''] = base.split('?')
  const q = new URLSearchParams(qs)
  q.set('source', 'report')
  return `${p}?${q}${hash ? `#${hash}` : ''}`
}
