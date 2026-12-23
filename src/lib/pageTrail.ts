import { createContext } from 'react'

/**
 * The v2 sidebar group the current page sits in ({ label: 'Finance & Accounts', to: '/section/finance-and-accounts', links }).
 * Set only by the v2 shell; null in the current app. Page headers show it first, then only those of the page's own crumbs
 * that are pages of the same group: every header reads  Group › [parent page in the group] › Page.
 */
/** box: when this page is what a section box opens, that box's name and what it does (shown as the page's title and line). */
export type PageTrail = {
  label: string
  to: string
  links?: { to: string; label: string; also?: string[] }[]
  /** a page of MIS & Reports, wherever its register lives */
  inReports?: boolean
  /** the report a record was opened from (MIS & Reports) */
  report?: { label: string; to: string }
  box?: { label: string; desc?: string } | null
}
export const PageTrailContext = createContext<PageTrail | null>(null)

/** The crumbs a header shows inside v2 for a page whose own path is `own` (old-app crumbs into other groups are dropped). */
export function trailFor(section: PageTrail, own: { label: string; to?: string }[], title?: unknown, here?: string) {
  const links = section.links ?? []
  // A page that is itself a box of the group reads  Group › Page ; only deeper pages show their parent.
  if (here && links.some((l) => l.to === here)) return [{ label: section.label, to: section.to }]
  // 21.12.2026: the Finance Overview box sits at /finance, the start of every finance address; it is never a page's parent.
  const parents = links.filter((l) => l.to !== '/finance')
  const keep = own
    .filter((c) => !!c.to && c.to !== '/finance' && c.label !== title && c.to !== section.to && c.label !== section.label)
    .map((c) => {
      // A crumb that is one of the group's pages uses the page's menu name, so a page is spelled the same everywhere.
      // 19.12.2026: a page's own box wins over another box that merely lists it under `also` (New payout account said
      // 'Account Management' instead of 'Payout Account').
      const exact = parents.find((l) => l.to === c.to) ?? parents.find((l) => (l.also ?? []).includes(c.to!))
      if (exact) return { label: exact.label, to: exact.to }
      return parents.some((l) => [l.to, ...(l.also ?? [])].some((to) => c.to!.startsWith(`${to}/`))) ? { label: c.label, to: c.to! } : null
    })
    .filter((c): c is { label: string; to: string } => !!c && c.label !== title)
  // 23.12.2026 (client): a report reads  MIS & Reports › Report  and its record  MIS & Reports › Report › Record.
  if (section.inReports) {
    const report = section.report && section.report.label !== title ? [section.report] : []
    return [{ label: section.label, to: section.to }, ...report]
  }
  // 18.12.2026: a deeper page in a flow (create / record / detail) that names no parent shows the group page it sits under.
  if (!keep.length && here) {
    let best: { label: string; to: string; len: number } | null = null
    for (const l of parents)
      for (const to of [l.to, ...(l.also ?? [])])
        if (to !== '/' && here.startsWith(`${to.split('?')[0]}/`) && (!best || to.length > best.len))
          best = { label: l.label, to: l.to, len: to.length }
    if (best && best.label !== title) keep.push({ label: best.label, to: best.to })
  }
  const last = keep.slice(-1)
  // 18.12.2026: a parent that is a sub-page of a box (BM sites under Business Model) shows the box first.
  if (last.length && !parents.some((l) => l.to === last[0].to)) {
    let box: { label: string; to: string; len: number } | null = null
    for (const l of parents)
      for (const to of [l.to, ...(l.also ?? [])])
        if (to !== '/' && last[0].to.startsWith(`${to.split('?')[0]}/`) && (!box || to.length > box.len))
          box = { label: l.label, to: l.to, len: to.length }
    if (box && box.label !== last[0].label && box.label !== title)
      return [{ label: section.label, to: section.to }, { label: box.label, to: box.to }, last[0]]
  }
  return [{ label: section.label, to: section.to }, ...last]
}
