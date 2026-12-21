// Legal (v2) data helpers: franchisee self-service (/my/*) loaders, the franchise hierarchy index (tier, ATMs, MF),
// a per-session cache of GET /legal/sites/:ref, sortable table headers and report-mode links.
import { onLiveChange } from '@/lib/live'
import { useEffect, useMemo, useState } from 'react'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { fetchAll } from '@/data/bizApi'
import { franchiseStore } from '@/data/franchises'
import { loadNetwork, networkStore } from '@/data/network'
import { Icon } from '~/ds/icons'
import { DOC_SEQUENCE, enc, legalDocDone, type SiteLegal, useIsFranchisee, type ChequeRec, type LegalDoc, type OtherRec, type PvcRec, type SiteInfo, type SiteRecordResp } from './shared'

// ───────────────────────── Franchisee (same endpoints as the current app's data layer) ─────────────────────────
// legal.ts hydrateLegal: GET /my/legal/docs + GET /my/sites; legalCheques / legalPvc / legalOtherDocs loaders:
// GET /my/legal/cheques | pvc | other-docs. The staff /legal/* routes refuse franchise users.

export type MySite = { siteId: string; atmId: string; frId: string; siteType?: string; machineType?: string; location?: string; address?: string; state?: string; district?: string; pin?: string; createdAt?: string }
export type MyFranchise = { frId: string; name: string; tier?: string; atms?: number; city?: string; state?: string; parent?: { kind: string; id: string; name: string } }

/** GET /my/legal/docs (own franchise, all documents, no audit trail). */
export async function myDocs(): Promise<LegalDoc[]> {
  const r = await get<{ items: (Partial<LegalDoc> & Pick<LegalDoc, 'docId' | 'siteId' | 'kind' | 'status' | 'version'>)[] }>('/my/legal/docs')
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
  return { siteId: s.siteId, atmId: s.atmId, frId: s.frId, franchiseName: fr?.name, signatory: getSession()?.name, location: s.location, address: s.address, state: s.state, district: s.district, pin: s.pin, model: s.siteType }
}

/** Same readiness rule as the backend (LOI → AFF → AGR → KYC → PVC). */
export function readinessOf(docs: Pick<LegalDoc, 'kind' | 'status'>[], legal?: SiteLegal | null): SiteRecordResp['readiness'] {
  const approved = DOC_SEQUENCE.filter((k) => legalDocDone(k, docs, legal)).length
  const next = DOC_SEQUENCE.find((k) => !legalDocDone(k, docs, legal))
  return { approved, total: DOC_SEQUENCE.length, needAction: DOC_SEQUENCE.length - approved, cleared: approved === DOC_SEQUENCE.length, nextInSequence: next ?? null, compliance: approved === DOC_SEQUENCE.length ? 'Legally cleared' : 'Compliance pending' }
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
export const registerPath = (franchisee: boolean, kind: 'cheques' | 'pvc' | 'other-docs') => (franchisee ? `/my/legal/${kind}` : `/legal/${kind}`)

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
      return new Map([[mine.frId, { frId: mine.frId, name: mine.name, tier: mine.tier ?? '', atms: mine.atms ?? null, city: mine.city, state: mine.state, mf }]])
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
export async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++
        out[k] = await fn(items[k])
      }
    }),
  )
  return out
}
/** Site info for many sites (6 at a time, cached for the session). */
export async function siteInfos(ids: string[]) {
  const uniq = [...new Set(ids)]
  const got = await pool(uniq, 6, siteInfo)
  return new Map(uniq.map((id, i) => [id, got[i]]).filter((x): x is [string, SiteInfo] => !!x[1]))
}
/** Site info for the given sites (staff only); grows as new ids appear. */
export function useSiteInfos(ids: string[], enabled = true) {
  const [map, setMap] = useState<Map<string, SiteInfo>>(new Map())
  const key = [...new Set(ids)].sort().join('|')
  useEffect(() => {
    if (!enabled || !key) return
    let live = true
    void siteInfos(key.split('|')).then((m) => live && setMap((prev) => new Map([...prev, ...m])))
    return () => {
      live = false
    }
  }, [key, enabled])
  return map
}

// ───────────────────────── Search, sorting, report links ─────────────────────────

/** Text that looks like a Site / ATM / franchise / LOI / document ID (contains a digit). Anything else is a name or place. */
export const looksLikeId = (q: string) => /\d/.test(q)

export type SortDir = 'asc' | 'desc'
export type Sort = { key: string; dir: SortDir }
/** Clickable column header: first click sorts ascending, the next descending. */
export function SortHeader({ label, k, sort, onSort, align }: { label: React.ReactNode; k: string; sort: Sort | null; onSort: (s: Sort) => void; align?: 'right' }) {
  const on = sort?.key === k
  return (
    <button
      type="button"
      onClick={() => onSort({ key: k, dir: on && sort!.dir === 'asc' ? 'desc' : 'asc' })}
      className={`inline-flex items-center gap-1 tracking-[inherit] whitespace-nowrap uppercase hover:text-brand-900 ${align === 'right' ? 'flex-row-reverse' : ''}`}
      aria-label={`Sort by ${typeof label === 'string' ? label.toLowerCase() : k}`}
      aria-sort={on ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : undefined}
    >
      {label}
      <Icon name={on ? 'chevronDown' : 'chevronsUpDown'} size={12} className={on && sort!.dir === 'asc' ? 'rotate-180' : on ? '' : 'opacity-50'} />
    </button>
  )
}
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
