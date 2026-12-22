// 18.12.2026 (client: "make all the link and breadcrumb with the box title and the work it does"):
// the boxes each section page shows, so the page a box opens is headed with that box's name and description,
// and breadcrumbs name the page the way its box does.
import type { Role } from '@/lib/rbac'
import { NAV, matchLink, type NavGroup } from './nav'
import { routeGate } from './access'
import { descFor } from './navDesc'
import { REPORT_HUB } from '@/modules/admin/reportHub'
import { FINANCE_BOXES } from '@/modules/finance/FinanceLanding'

export type Box = { to: string; label: string; desc: string; icon?: string; keywords?: string }

/** The boxes on a section page, in the names and words the section page shows. */
export function boxesFor(group: NavGroup): Box[] {
  if (group.key === 'Money') return FINANCE_BOXES
  const own = group.links.map((l) => ({ to: l.to, label: l.label, desc: descFor(l), icon: l.icon, keywords: l.keywords }))
  if (group.key !== 'Reports') return own
  return [...own, ...REPORT_HUB.flatMap((sec) => sec.items.map(([label, to, desc]) => ({ to, label, desc, icon: 'chart' })))]
}

/**
 * 18.12.2026: what menu search looks through — every box this role can open on each section page, under the name the
 * box shows (Finance & Accounts page boxes and MIS & Reports report boxes included), with the same role rules as those pages.
 */
export function searchBoxesFor(group: NavGroup, groups: NavGroup[], role: Role): Box[] {
  const opens = (b: Box) => !routeGate(b.to.split('?')[0], role)
  const boxes = boxesFor(group)
  if (group.key === 'Money') return boxes.filter(opens)
  if (group.key !== 'Reports') return boxes
  // MIS & Reports: its own links, then each report this role may open (same rule as the MIS & Reports page).
  return boxes.filter((b, i) => {
    if (i < group.links.length) return true
    const path = b.to.split('?')[0]
    return opens(b) && (!!matchLink(groups, path) || !matchLink(NAV, path))
  })
}

/** Query keys that mean "one record / a form" rather than the box's own page. */
const NOT_THE_BOX = ['record', 'id', 'edit', 'new', 'create']

/** The box whose page this address is (same path; every query value the box link carries is present), else null. */
export function boxAt(boxes: Box[], pathname: string, search: string): Box | null {
  const here = new URLSearchParams(search)
  if (NOT_THE_BOX.some((k) => here.has(k))) return null
  let best: { box: Box; score: number } | null = null
  for (const box of boxes) {
    const [path, query] = box.to.split('?')
    if (path !== pathname) continue
    const want = new URLSearchParams(query ?? '')
    let ok = true
    want.forEach((v, k) => {
      if (here.get(k) !== v) ok = false
    })
    const score = [...want.keys()].length
    if (ok && (!best || score > best.score)) best = { box, score }
  }
  return best?.box ?? null
}
