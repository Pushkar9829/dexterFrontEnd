import { HubTile, type HubTileTheme } from '@/components/ui/HubTile'
import { Icon } from '~/ds/icons'
import { cx } from '~/ds/cx'
import type { NavLink } from './nav'
import { descFor } from './navDesc'

// The current app's hub tile (components/ui/HubTile.tsx), unchanged, drawn at a smaller scale.
const THEMES: HubTileTheme[] = ['blue', 'purple', 'emerald', 'amber', 'rose', 'cyan', 'indigo', 'teal']
// UAT 05.12.2026 (web §7): bigger boxes and text — about 5 per line on a laptop / desktop, fewer on small screens.
const SCALE = 0.9

/** The current app's tile takes an icon component; this one draws the v2 icon (same Lucide shapes) by name. */
const iconFor = (name: string) =>
  function TileIcon({ size, strokeWidth }: { size?: number; strokeWidth?: number }) {
    return <Icon name={name} size={size} strokeWidth={strokeWidth} />
  }

/** A sidebar group's pages as the current app's hub tiles, at about three quarters of their size. */
export function HubTiles({ links, tag, className }: { links: NavLink[]; tag?: string; className?: string }) {
  return (
    <ul className={cx('grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5', className)}>
      {links.map((link, i) => (
        <li key={link.to} className="[&>a]:h-full" style={{ zoom: SCALE }}>
          <HubTile
            title={link.label}
            sub={descFor(link)}
            to={link.to}
            Icon={iconFor(link.icon)}
            theme={THEMES[i % THEMES.length]}
            tag={tag}
            badge={link.badge ? `${link.badge > 99 ? '99+' : link.badge} unread` : undefined}
          />
        </li>
      ))}
    </ul>
  )
}
