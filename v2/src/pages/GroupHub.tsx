import { useState } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import { Card, EmptyState, PageHeader, SearchInput } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { NAV, hubPath, matchLink, slugOf, type NavLink } from '~/shell/nav'
import { OVERVIEWS } from './overview/config'
import { useNavGroups } from '~/shell/navContext'
import { HubTiles } from '~/shell/HubTiles'
import { routeBlock, useRole } from '@/lib/rbac'
import { REPORT_HUB } from '~/modules/admin/reportHub'

const REPORT_ICON: Record<string, string> = { Operations: 'settings', Accounts: 'wallet', 'Daily reports': 'file', 'Compliance & legal': 'scale', Projects: 'folder' }

/** A sidebar group's page: one small box per page in the group (only the ones this role can open). */
export default function GroupHub() {
  const { slug = '' } = useParams()
  const role = useRole()
  const groups = useNavGroups()
  const [params] = useSearchParams()
  const [q, setQ] = useState('')
  const group = groups.find((g) => slugOf(g.title) === slug)
  if (!group) {
    // A real group with nothing this role may open, or an unknown address.
    if (!NAV.some((g) => slugOf(g.title) === slug)) return <Navigate to="/" replace />
    return (
      <Card>
        <EmptyState icon="lock" title="Nothing here for your role" description="None of the pages in this group are available to your role." />
      </Card>
    )
  }
  // First box: the group's own overview (key numbers across all its pages).
  const overview: NavLink = { to: `${hubPath(group)}/overview`, label: 'Overview', icon: 'chart', keywords: 'analytics key numbers' }
  // Shown only when some of its figures belong to a page this role can open (else the role cannot read them either).
  const def = group.key ? OVERVIEWS[group.key] : undefined
  const targets = def ? [...def.stats, ...def.bars, ...(def.lists ?? [])].map((x) => x.to).filter((t): t is string => !!t) : []
  const useful = targets.some((t) => matchLink([group], t.split('?')[0]))
  // Franchise Network opens with its Master data box; every other group with its Overview.
  const first = group.key === 'Franchise' ? group.links.filter((l) => l.to === '/franchise') : []
  const rest = group.links.filter((l) => !first.includes(l))
  const links = def && useful ? [...first, overview, ...rest] : group.links
  // MIS & Reports: after its own boxes, one small box per report of the current Reports hub, under its five headings.
  // A report shows only when this role may open its page (route gate, and its sidebar page when it has one).
  const reports =
    group.key === 'Reports'
      ? REPORT_HUB.map((sec) => ({
          title: sec.group,
          links: sec.items
            .map(([label, to, desc]): NavLink => ({ to, label, desc, icon: REPORT_ICON[sec.group] ?? 'chart' }))
            .filter((l) => {
              const path = l.to.split('?')[0]
              return !routeBlock(path, role) && (!!matchLink(groups, path) || !matchLink(NAV, path))
            }),
        })).filter((sec) => sec.links.length)
      : []
  if (!reports.length) {
    return (
      <>
        <PageHeader title={group.title} meta={<span className="text-[12px] text-muted">{links.length === 1 ? '1 box' : `${links.length} boxes`}</span>} />
        <HubTiles links={links} tag={group.title} />
      </>
    )
  }
  // Tabs above for the parent categories (All, then the five report headings) and a search across every box.
  // The Overview box stays first in every view.
  const tab = params.get('tab') ?? 'all'
  const term = q.trim().toLowerCase()
  const hit = (l: NavLink) => !term || `${l.label} ${l.desc ?? ''} ${l.keywords ?? ''}`.toLowerCase().includes(term)
  const own = links.filter((l) => l !== overview)
  const ownShown = tab === 'all' ? own.filter(hit) : []
  const secs = reports.filter((sec) => tab === 'all' || sec.title === tab).map((sec) => ({ ...sec, links: sec.links.filter(hit) })).filter((sec) => sec.links.length)
  const hasOverview = links.includes(overview)
  const shown = ownShown.length + secs.reduce((n, sec) => n + sec.links.length, 0)
  const total = own.length + reports.reduce((n, sec) => n + sec.links.length, 0)
  const tabs = [{ value: 'all', label: 'All', count: total + (hasOverview ? 1 : 0) }, ...reports.map((sec) => ({ value: sec.title, label: sec.title, icon: REPORT_ICON[sec.title], count: sec.links.length }))]
  return (
    <>
      <PageHeader
        title={group.title}
        meta={<span className="text-[12px] text-muted">{shown + (hasOverview ? 1 : 0)} boxes</span>}
        actions={<SearchInput className="w-full sm:w-72" value={q} onChange={(v: string) => setQ(v)} placeholder="Search reports" aria-label="Search reports" />}
      />
      <Tabs tabs={tabs} param="tab" className="mb-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" />
      {hasOverview || ownShown.length ? <HubTiles links={[...(hasOverview ? [overview] : []), ...ownShown]} tag={group.title} /> : null}
      {secs.map((sec) => (
        <section key={sec.title} className="mt-6">
          {tab === 'all' ? <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">{sec.title}</h2> : null}
          <HubTiles links={sec.links} tag={sec.title} />
        </section>
      ))}
      {!shown ? (
        <Card className="mt-6">
          <EmptyState icon="search" title="No report matches" description={`Nothing matches "${q.trim()}"${tab === 'all' ? '' : ` in ${tab}`}.`} />
        </Card>
      ) : null}
    </>
  )
}
