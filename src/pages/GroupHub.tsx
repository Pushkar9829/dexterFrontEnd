import { useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { Badge, Card, EmptyState, PageHeader, SearchInput } from '@/ds/ui'
import { NAV, hubPath, matchLink, slugOf, type NavLink } from '@/shell/nav'
import { OVERVIEWS } from './overview/config'
import { useNavGroups } from '@/shell/navContext'
import { HubTiles } from '@/shell/HubTiles'
import { useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { REPORT_HUB } from '@/modules/admin/reportHub'
import { financeSections } from '@/modules/finance/FinanceLanding'
import { descFor } from '@/shell/navDesc'
import { toneOf } from '@/shell/sectionTone'

type Part = { title?: string; links: NavLink[] }

const REPORT_ICON: Record<string, string> = {
  Operations: 'settings',
  Accounts: 'wallet',
  'Daily reports': 'file',
  'Compliance & legal': 'scale',
  Projects: 'folder',
}

/** A sidebar group's page: one box per page in the group (only the ones this role can open), with a search box. */
export default function GroupHub() {
  const { slug = '' } = useParams()
  const role = useRole()
  const groups = useNavGroups()
  const [q, setQ] = useState('')
  // Another section starts with an empty search.
  const [qSlug, setQSlug] = useState(slug)
  if (qSlug !== slug) {
    setQSlug(slug)
    setQ('')
  }
  const group = groups.find((g) => slugOf(g.title) === slug)
  if (!group) {
    // A real group with nothing this role may open, or an unknown address.
    if (!NAV.some((g) => slugOf(g.title) === slug)) return <Navigate to="/" replace />
    return (
      <Card>
        <EmptyState
          icon="lock"
          title="Nothing here for your role"
          description="None of the pages in this group are available to your role."
        />
      </Card>
    )
  }
  // First box: the group's own overview (key numbers across all its pages).
  const overview: NavLink = { to: `${hubPath(group)}/overview`, label: 'Overview', icon: 'chart', keywords: 'analytics key numbers' }
  // Shown only when some of its figures belong to a page this role can open (else the role cannot read them either).
  const def = group.key ? OVERVIEWS[group.key] : undefined
  const targets = def ? [...def.stats, ...def.bars, ...(def.lists ?? [])].map((x) => x.to).filter((t): t is string => !!t) : []
  const useful = targets.some((t) => matchLink([group], t.split('?')[0]))
  const links = def && useful ? [overview, ...group.links] : group.links
  // 18.12.2026 (UI cleanup): every section page has the same layout — title, box count, one search box, then the boxes
  // (under headings where the section has them). Boxes, names, order and role rules are unchanged.
  const parts: Part[] =
    group.key === 'Money'
      ? // Finance & Accounts: the client's boxes in the client's order (mockup 12.12.2026), as one set like every other
        // section (18.12.2026: no headings).
        [
          {
            links: financeSections(role).flatMap((sec) =>
              sec.boxes.map(({ to, label, desc, icon }): NavLink => ({ to, label, desc, icon })),
            ),
          },
        ]
      : [
          { links },
          // MIS & Reports: after its own boxes, one box per report of the Reports hub, under its five headings.
          // A report shows only when this role may open its page (route gate, and its sidebar page when it has one).
          ...(group.key === 'Reports'
            ? REPORT_HUB.map((sec) => ({
                title: sec.group,
                links: sec.items
                  .map(([label, to, desc]): NavLink => ({ to, label, desc, icon: REPORT_ICON[sec.group] ?? 'chart' }))
                  .filter((l) => {
                    const path = l.to.split('?')[0]
                    return !routeGate(path, role) && (!!matchLink(groups, path) || !matchLink(NAV, path))
                  }),
              }))
            : []),
        ].filter((part) => part.links.length)
  const term = q.trim().toLowerCase()
  const hit = (l: NavLink) => !term || `${l.label} ${descFor(l)} ${l.keywords ?? ''} ${l.to}`.toLowerCase().includes(term)
  const shownParts = parts.map((part) => ({ ...part, links: part.links.filter(hit) })).filter((part) => part.links.length)
  const total = parts.reduce((n, part) => n + part.links.length, 0)
  const shown = shownParts.reduce((n, part) => n + part.links.length, 0)
  const title = group.title
  return (
    <>
      <PageHeader
        title={title}
        solid
        // 18.12.2026: "i" right after the section (what is in it: every box and its line), then the box count as a pill.
        info={
          <>
            <p className="font-medium text-ink">
              {total} {total === 1 ? 'box' : 'boxes'} in {title}:
            </p>
            <ul className="mt-1.5 max-h-72 space-y-1 overflow-y-auto pr-1">
              {parts
                .flatMap((part) => part.links)
                .map((l) => (
                  <li key={`${l.to}|${l.label}`}>
                    <span className="font-semibold text-ink">{l.label}</span>
                    <span className="text-ink-soft"> · {descFor(l)}</span>
                  </li>
                ))}
            </ul>
          </>
        }
        meta={
          <Badge>
            {term ? `${shown} of ${total}` : total} {total === 1 ? 'box' : 'boxes'}
          </Badge>
        }
        actions={
          <SearchInput
            className="w-full sm:w-72"
            value={q}
            onChange={(v: string) => setQ(v)}
            placeholder={`Search ${title}`}
            aria-label={`Search ${title}`}
          />
        }
      />
      <div className="space-y-7">
        {shownParts.map((part, i) => (
          <section key={part.title ?? `part-${i}`}>
            {part.title ? (
              <h2 className="mb-3 flex items-center gap-2 text-label font-semibold tracking-wider text-muted uppercase">
                {part.title}
                <span className="rounded-full bg-sunken px-1.5 text-caption leading-[18px] font-medium tracking-normal text-subtle tabular-nums">
                  {part.links.length}
                </span>
              </h2>
            ) : null}
            <HubTiles links={part.links} tone={toneOf(group)} />
          </section>
        ))}
      </div>
      {!shown ? (
        <Card>
          <EmptyState icon="search" title="No box matches" description={`Nothing on this page matches "${q.trim()}".`} />
        </Card>
      ) : null}
    </>
  )
}
