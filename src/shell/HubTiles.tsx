import { useContext, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '@/ds/icons'
import { PageInfo } from '@/ds/ui'
import { cx } from '@/ds/cx'
import type { NavLink } from './nav'
import { descFor } from './navDesc'
import { PageTrailContext } from '@/lib/pageTrail'
import { toneOf } from './sectionTone'

// 18.12.2026 (UI cleanup): one box for every page of boxes — section pages, Finance & Accounts, MIS & Reports and the
// inner hubs. Same name, description, address and order as before; only the look changed (no tag, watermark or
// "Open module" line). Navy Pro: each box in its section's colour (shell/sectionTone).

// 22.12.2026 (client): same format as the popups — 36px icon tile, 15px bold title, 13px description — and every box the
// same height (`.nv-box` min-height: two title lines + two description lines).
/** One box (Navy Pro, 18.12.2026): colour top edge, gradient icon and glow in its section's colour (`tone`). */
export function HubBox({ link, tone }: { link: NavLink; tone: string }) {
  const badge = link.badge ? (link.badge > 99 ? '99+' : String(link.badge)) : null
  return (
    <div className="relative h-full">
      <Link to={link.to} className="nv-box group" style={{ '--c': tone } as CSSProperties}>
        <span className="flex items-start justify-between gap-2 pr-8">
          <span className="nv-box-ic shrink-0">
            <Icon name={link.icon || 'layers'} size={17} />
          </span>
          {badge ? (
            <span className="rounded-full bg-brand-red px-1.5 text-caption leading-[18px] font-semibold text-white tabular-nums">
              {badge} unread
            </span>
          ) : (
            <Icon
              name="arrowRight"
              size={16}
              className="nv-box-go mt-1 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100"
            />
          )}
        </span>
        <span className="nv-box-title mt-3 line-clamp-2 text-title leading-5 font-bold transition-colors">{link.label}</span>
        <span className="mt-0.5 line-clamp-2 text-body leading-5 text-muted">{descFor(link)}</span>
      </Link>
      {/* 18.12.2026: "i" on every box — the box's full description (the box itself shows two lines). */}
      <PageInfo className="!absolute top-3.5 right-3.5 z-10" title={link.label} heading="About this box" align="right">
        <p className="font-semibold text-ink">{link.label}</p>
        <p className="mt-1 text-ink-soft">{descFor(link)}</p>
      </PageInfo>
    </div>
  )
}

/**
 * A page's boxes in an even grid (as many per row as fit, each at least 210px wide). `tone` is the section colour;
 * without one, the colour of the section the page sits in (its header path) is used.
 */
export function HubTiles({ links, tone, className }: { links: NavLink[]; tag?: string; tone?: string; className?: string }) {
  const trail = useContext(PageTrailContext)
  const c = tone ?? toneOf(trail?.label)
  return (
    <ul className={cx('grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3.5', className)}>
      {links.map((link) => (
        <li key={`${link.to}|${link.label}`}>
          <HubBox link={link} tone={c} />
        </li>
      ))}
    </ul>
  )
}
