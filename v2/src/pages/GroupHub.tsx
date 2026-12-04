import { Navigate, useParams } from 'react-router-dom'
import { Card, EmptyState, PageHeader } from '~/ds/ui'
import { NAV, hubPath, matchLink, slugOf, type NavLink } from '~/shell/nav'
import { OVERVIEWS } from './overview/config'
import { useNavGroups } from '~/shell/navContext'
import { HubTiles } from '~/shell/HubTiles'

/** A sidebar group's page: one small box per page in the group (only the ones this role can open). */
export default function GroupHub() {
  const { slug = '' } = useParams()
  const group = useNavGroups().find((g) => slugOf(g.title) === slug)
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
  const links = def && useful ? [overview, ...group.links] : group.links
  return (
    <>
      <PageHeader title={group.title} meta={<span className="text-[12px] text-muted">{links.length === 1 ? '1 box' : `${links.length} boxes`}</span>} />
      <HubTiles links={links} tag={group.title} />
    </>
  )
}
