import { createContext } from 'react'

/**
 * The v2 sidebar group the current page sits in ({ label: 'Finance & Accounts', to: '/section/finance-and-accounts', links }).
 * Set only by the v2 shell; null in the current app. Page headers show it first, then only those of the page's own crumbs
 * that are pages of the same group: every header reads  Group › [parent page in the group] › Page.
 */
export type PageTrail = { label: string; to: string; links?: { to: string; label: string; also?: string[] }[]; parent?: { label: string; to: string } }
export const PageTrailContext = createContext<PageTrail | null>(null)

/** The crumbs a header shows inside v2 for a page whose own path is `own` (old-app crumbs into other groups are dropped). */
export function trailFor(section: PageTrail, own: { label: string; to?: string }[], title?: unknown, here?: string) {
  const links = section.links ?? []
  // A page that is itself a box of the group reads  Group › Page ; only deeper pages show their parent.
  if (here && links.some((l) => l.to === here)) return [{ label: section.label, to: section.to }]
  const keep = own
    .filter((c) => !!c.to && c.label !== title && c.to !== section.to && c.label !== section.label)
    .map((c) => {
      // A crumb that is one of the group's pages uses the page's menu name, so a page is spelled the same everywhere.
      const exact = links.find((l) => l.to === c.to || (l.also ?? []).includes(c.to!))
      if (exact) return { label: exact.label, to: exact.to }
      return links.some((l) => [l.to, ...(l.also ?? [])].some((to) => c.to!.startsWith(`${to}/`))) ? { label: c.label, to: c.to! } : null
    })
    .filter((c): c is { label: string; to: string } => !!c && c.label !== title)
  // A page opened from another page of the group (a register opened from Reports) shows that page as its parent.
  if (section.parent && section.parent.label !== title) return [{ label: section.label, to: section.to }, section.parent]
  // 18.12.2026: a deeper page in a flow (create / record / detail) that names no parent shows the group page it sits under.
  if (!keep.length && here) {
    let best: { label: string; to: string; len: number } | null = null
    for (const l of links)
      for (const to of [l.to, ...(l.also ?? [])])
        if (to !== '/' && here.startsWith(`${to.split('?')[0]}/`) && (!best || to.length > best.len)) best = { label: l.label, to: l.to, len: to.length }
    if (best && best.label !== title) keep.push({ label: best.label, to: best.to })
  }
  return [{ label: section.label, to: section.to }, ...keep.slice(-1)]
}
