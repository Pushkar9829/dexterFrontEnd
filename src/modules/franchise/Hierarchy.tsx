import { cx } from '@/ds/cx'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useFranchises, type Tier } from '@/data/franchises'
import { COMPANY, NETWORK_STATUSES, TEAM_LEADERS, useNetwork, useSites, type NetworkNode, type Site, TIER_CODE } from '@/data/network'
import { buildIndex } from './network/model'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Alert, Badge, Button, Card, ErrorState, Input, Loading, PageHeader, Select } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { csvDate } from './shared'
import { useNetworkData } from './networkData'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Franchise hierarchy (/franchise/hierarchy): Dexter India → SMF → MF → FR → ATM sites, incl. direct-company and Team
// Leader mappings. Same tree, counts, search (code, name, ID, partner code, site ID, ATM ID, Team Leader) with
// "Next match", status filter, expand SMFs / collapse and CSV as the current screen — built from data loaded fresh
// from the server (networkData.ts). Without a backend the current screen is shown.

type Counts = { mf: number; fr: number; sites: number }
const TL_GROUP = 'group:team-leaders'
const ROOT = COMPANY.id
const TIER_ORDER = { 'Super Master': 0, Master: 1, Franchise: 2 } as const
const TIER_TONE: Record<Tier, string> = { 'Super Master': 'violet', Master: 'info', Franchise: 'neutral' }

export default function HierarchyPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <Hierarchy />
}

function Hierarchy() {
  const toast = useToast()
  const load = useNetworkData(false)
  const net = useNetwork()
  const st = useSites()
  const frs = useFranchises()
  const sites = load.sitesOk ? st.sites : []
  const idx = useMemo(() => buildIndex(net.nodes, sites), [net.nodes, sites])
  const frById = useMemo(() => new Map(frs.map((f) => [f.id, f])), [frs])

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set([ROOT]))
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [hits, setHits] = useState<string[]>([])
  const [hitIdx, setHitIdx] = useState(0)
  const focus = hits[hitIdx] ?? null

  const visible = (n: NetworkNode) => !status || n.status === status
  const kidsOf = (id: string) =>
    (idx.children.get(id) ?? [])
      .filter((n) => n.status !== 'Draft' && visible(n))
      .sort((a, b) => TIER_ORDER[a.tier] - TIER_ORDER[b.tier] || a.code.localeCompare(b.code))

  const counts = useMemo(() => {
    const memo = new Map<string, Counts>()
    const walk = (id: string, seen: Set<string>): Counts => {
      const hit = memo.get(id)
      if (hit) return hit
      const c: Counts = { mf: 0, fr: 0, sites: idx.sitesByFr.get(id)?.length ?? 0 }
      for (const k of idx.children.get(id) ?? []) {
        if (seen.has(k.frId)) continue
        seen.add(k.frId)
        const sub = walk(k.frId, seen)
        c.mf += sub.mf + (k.tier === 'Master' ? 1 : 0)
        c.fr += sub.fr + (k.tier === 'Franchise' ? 1 : 0)
        c.sites += sub.sites
      }
      memo.set(id, c)
      return c
    }
    walk(ROOT, new Set([ROOT]))
    const tl: Counts = { mf: 0, fr: 0, sites: 0 }
    TEAM_LEADERS.forEach((t) => {
      const c = walk(t.id, new Set([t.id]))
      tl.mf += c.mf
      tl.fr += c.fr
      tl.sites += c.sites
    })
    memo.set(TL_GROUP, tl)
    return memo
  }, [idx])

  const chainOf = (frId: string): string[] => {
    const out: string[] = []
    let cur = net.nodes[frId]
    const seen = new Set<string>()
    while (cur && !seen.has(cur.frId)) {
      seen.add(cur.frId)
      const p = cur.parent
      if (p.kind === 'Company') {
        out.push(ROOT)
        break
      }
      if (p.kind === 'Team Leader') {
        out.push(p.id, TL_GROUP, ROOT)
        break
      }
      out.push(p.id)
      cur = net.nodes[p.id]
    }
    return out
  }
  const reveal = (id: string) => {
    let chain: string[]
    if (id.startsWith('site:')) {
      const s = sites.find((x) => `site:${x.siteId}` === id)
      chain = s ? [s.frId, ...chainOf(s.frId)] : []
    } else if (TEAM_LEADERS.some((t) => t.id === id)) chain = [TL_GROUP, ROOT]
    else chain = chainOf(id)
    setExpanded((e) => new Set([...e, ...chain]))
  }
  const find = () => {
    const q = query.trim().toLowerCase()
    if (!q) return setHits([])
    const found: string[] = []
    Object.values(net.nodes).forEach((n) => {
      if (n.status === 'Draft' || !visible(n)) return
      const f = frById.get(n.frId)
      if ([n.code, n.frId, n.partnerCode, f?.name ?? ''].some((v) => (v ?? '').toLowerCase().includes(q))) found.push(n.frId)
    })
    sites.forEach((s) => {
      if (s.siteId.toLowerCase().includes(q) || (s.atmId ?? '').toLowerCase().includes(q)) found.push(`site:${s.siteId}`)
    })
    TEAM_LEADERS.forEach((t) => {
      if (t.name.toLowerCase().includes(q) || t.id.toLowerCase().includes(q)) found.push(t.id)
    })
    if (!found.length) {
      setHits([])
      toast.info('No node matches the search')
      return
    }
    setHits(found)
    setHitIdx(0)
    reveal(found[0])
  }
  const next = () => {
    if (!hits.length) return
    const i = (hitIdx + 1) % hits.length
    setHitIdx(i)
    reveal(hits[i])
  }
  useEffect(() => {
    if (!focus) return
    const t = setTimeout(() => document.getElementById(`tree-${focus}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 50)
    return () => clearTimeout(t)
  }, [focus, hits])

  const toggle = (id: string) =>
    setExpanded((e) => {
      const n = new Set(e)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const expandTop = () =>
    setExpanded(
      new Set([
        ROOT,
        TL_GROUP,
        ...kidsOf(ROOT)
          .filter((n) => n.tier === 'Super Master')
          .map((n) => n.frId),
      ]),
    )

  const download = () => {
    const rows: string[][] = Object.values(net.nodes)
      .filter((n) => n.status !== 'Draft' && visible(n))
      .map((n) => {
        const c = counts.get(n.frId) ?? { mf: 0, fr: 0, sites: 0 }
        return [
          n.code,
          n.frId,
          frById.get(n.frId)?.name ?? '',
          TIER_CODE[n.tier],
          n.parent.kind,
          n.parent.name,
          n.status,
          String(c.mf),
          String(c.fr),
          String(c.sites),
        ]
      })
    if (!rows.length) return void toast.info('No nodes to download')
    downloadCsv(
      `franchise-hierarchy-${csvDate()}`,
      ['Code', 'ID', 'Name', 'Tier', 'Parent type', 'Parent', 'Status', 'MFs below', 'FRs below', 'Sites'],
      rows,
    )
    toast.success(`${rows.length} node(s) downloaded`)
  }

  const renderNode = (n: NetworkNode, depth: number): ReactNode => {
    const kids = kidsOf(n.frId)
    const own = n.tier === 'Franchise' ? (idx.sitesByFr.get(n.frId) ?? []) : []
    const open = expanded.has(n.frId)
    return (
      <div key={n.frId}>
        <TreeRow
          id={n.frId}
          depth={depth}
          open={open}
          hasKids={kids.length > 0 || own.length > 0}
          onToggle={() => toggle(n.frId)}
          focused={focus === n.frId}
          counts={counts.get(n.frId)}
          tier={n.tier}
          label={
            <>
              <Badge tone={TIER_TONE[n.tier]}>{TIER_CODE[n.tier]}</Badge>
              <Link
                to={`/franchise/network/${encodeURIComponent(n.frId)}`}
                className="truncate font-medium text-ink hover:text-brand-700 hover:underline"
              >
                {n.code} · {frById.get(n.frId)?.name ?? n.frId}
              </Link>
              <StatusBadge value={n.status} />
            </>
          }
        />
        {open ? kids.map((k) => renderNode(k, depth + 1)) : null}
        {open ? own.map((s) => <SiteRow key={s.siteId} s={s} depth={depth + 1} focused={focus === `site:${s.siteId}`} />) : null}
      </div>
    )
  }
  const rootKids = kidsOf(ROOT)
  const tlOpen = expanded.has(TL_GROUP)

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title="Franchise hierarchy"
        info="Dexter India → Super master franchise → Master franchise → Franchise → ATM sites, including direct-company and Team Leader mappings."
        breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="chevronDown" onClick={expandTop}>
              Expand SMFs
            </Button>
            <Button variant="secondary" size="sm" icon="chevronRight" onClick={() => setExpanded(new Set([ROOT]))}>
              Collapse
            </Button>
            <Button variant="secondary" size="sm" icon="refresh" loading={load.loading} onClick={load.reload}>
              Refresh
            </Button>
          </>
        }
      />

      {load.error ? (
        <ErrorState message={load.error} onRetry={load.reload} />
      ) : load.loading && !Object.keys(net.nodes).length ? (
        <Loading />
      ) : (
        <>
          {!load.sitesOk ? (
            <Alert tone="warning" className="mb-3">
              Sites are not shown: your role cannot read the site master.
            </Alert>
          ) : null}
          <Card className="mb-3 flex flex-wrap items-center gap-2 px-3 py-2">
            <Input
              className="w-full! sm:w-96!"
              value={query}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && find()}
              placeholder="SMF / MF / FR code, name, ID, site ID, ATM ID, Team Leader…"
              aria-label="Search the hierarchy"
            />
            <Select
              className="w-40"
              value={status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (setStatus(e.target.value), setHits([]))}
              aria-label="Status"
            >
              <option value="">All status</option>
              {NETWORK_STATUSES.filter((s) => s !== 'Draft').map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            <Button size="sm" icon="search" onClick={find}>
              Find
            </Button>
            <Button size="sm" variant="secondary" icon="chevronRight" disabled={hits.length < 2} onClick={next}>
              Next match
            </Button>
            <Button size="sm" variant="secondary" icon="download" onClick={download}>
              Download
            </Button>
            {hits.length ? (
              <span className="text-label text-muted">
                Match {hitIdx + 1} of {hits.length}
              </span>
            ) : null}
            {load.loading ? <span className="text-label text-muted">Refreshing…</span> : null}
          </Card>

          <Card className="overflow-x-auto py-2">
            <div className="min-w-[900px]">
              <TreeRow
                id={ROOT}
                depth={0}
                open={expanded.has(ROOT)}
                hasKids
                onToggle={() => toggle(ROOT)}
                focused={false}
                counts={counts.get(ROOT)}
                extra={`${rootKids.filter((n) => n.tier === 'Super Master').length} SMF · ${rootKids.filter((n) => n.tier === 'Master').length} direct MF · ${rootKids.filter((n) => n.tier === 'Franchise').length} direct FR`}
                label={
                  <>
                    <Icon name="building" size={15} className="text-brand-600" />
                    <span className="font-semibold text-ink">Dexter India (Company)</span>
                  </>
                }
              />
              {expanded.has(ROOT) ? (
                <>
                  {rootKids.map((n) => renderNode(n, 1))}
                  <TreeRow
                    id={TL_GROUP}
                    depth={1}
                    open={tlOpen}
                    hasKids
                    onToggle={() => toggle(TL_GROUP)}
                    focused={false}
                    counts={counts.get(TL_GROUP)}
                    label={
                      <>
                        <Icon name="user" size={14} className="text-brand-600" />
                        <span className="font-medium text-ink">Team Leaders</span>
                      </>
                    }
                  />
                  {tlOpen
                    ? TEAM_LEADERS.map((t) => {
                        const kids = kidsOf(t.id)
                        const open = expanded.has(t.id)
                        return (
                          <div key={t.id}>
                            <TreeRow
                              id={t.id}
                              depth={2}
                              open={open}
                              hasKids={kids.length > 0}
                              onToggle={() => toggle(t.id)}
                              focused={focus === t.id}
                              counts={counts.get(t.id)}
                              label={
                                <>
                                  <Badge tone="warning">TL</Badge>
                                  <span className="font-medium text-ink">
                                    {t.id} · {t.name}
                                  </span>
                                </>
                              }
                            />
                            {open ? kids.map((k) => renderNode(k, 3)) : null}
                          </div>
                        )
                      })
                    : null}
                </>
              ) : null}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}

function TreeRow({
  id,
  depth,
  open,
  hasKids,
  onToggle,
  focused,
  label,
  counts,
  extra,
  tier,
}: {
  id: string
  depth: number
  open: boolean
  hasKids: boolean
  onToggle: () => void
  focused: boolean
  label: ReactNode
  counts?: Counts
  extra?: string
  tier?: Tier
}) {
  return (
    <div
      id={`tree-${id}`}
      className={cx(
        'flex items-center gap-2 border-l-2 py-1.5 pr-4 text-body hover:bg-surface',
        focused ? 'border-brand-600 bg-brand-50' : 'border-transparent',
      )}
      style={{ paddingLeft: 12 + depth * 22 }}
    >
      <button
        type="button"
        onClick={onToggle}
        disabled={!hasKids}
        aria-label={open ? 'Collapse' : 'Expand'}
        aria-expanded={hasKids ? open : undefined}
        className="grid h-5 w-5 place-items-center rounded text-muted hover:bg-sunken disabled:opacity-0"
      >
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={14} />
      </button>
      <span className="flex min-w-0 items-center gap-2">{label}</span>
      <span className="ml-auto flex shrink-0 items-center gap-3 text-caption text-muted tabular-nums">
        {extra ? <span>{extra}</span> : null}
        {counts && tier !== 'Franchise' && tier !== 'Master' ? <span>{counts.mf} MF</span> : null}
        {counts && tier !== 'Franchise' ? <span>{counts.fr} FR</span> : null}
        {counts ? <span className="font-semibold text-ink-soft">{counts.sites} sites</span> : null}
      </span>
    </div>
  )
}

function SiteRow({ s, depth, focused }: { s: Site; depth: number; focused: boolean }) {
  return (
    <div
      id={`tree-site:${s.siteId}`}
      className={cx(
        'flex items-center gap-2 border-l-2 py-1 pr-4 text-label text-ink-soft',
        focused ? 'border-brand-600 bg-brand-50' : 'border-transparent',
      )}
      style={{ paddingLeft: 12 + depth * 22 + 28 }}
    >
      <Icon name="mapPin" size={12} className="text-subtle" />
      <Link
        to={`/projects/site-master/${encodeURIComponent(s.siteId)}`}
        className="font-medium text-ink hover:text-brand-700 hover:underline"
      >
        {s.siteId}
      </Link>
      <span className="font-mono text-muted">{s.atmId}</span>
      <span className="truncate">{s.location}</span>
      <span className="ml-auto">{s.operational ? <Badge tone="success">Operational</Badge> : <Badge tone="neutral">Not live</Badge>}</span>
    </div>
  )
}
