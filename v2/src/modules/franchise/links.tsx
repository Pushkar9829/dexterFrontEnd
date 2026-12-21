// Small shared pieces: the "Go to" link strip that replaces the current app's hub tiles, and the view-only note.
import { useContext } from 'react'
import { Link } from 'react-router-dom'
import { PageTrailContext } from '~/ds/pageTrail'
import { useRole } from '@/lib/rbac'
import { routeGate } from '~/shell/access'
import { useCanIn, type AppModule } from '@/lib/guard'
import { Alert } from '~/ds/ui'

export type QuickLink = { to: string; label: string }

/** Destinations the current hub pages offered (tiles), as one line of links under the page header. Links the role cannot open are left out. */
export function QuickLinks({ links, className = '' }: { links: QuickLink[]; className?: string }) {
  const role = useRole()
  const trail = useContext(PageTrailContext)
  // Only pages of the current sidebar group: links into other groups are left to the sidebar.
  const inGroup = (to: string) => {
    const path = to.split('?')[0]
    if (!trail?.links) return true
    return trail.links.some((l) => [l.to, ...(l.also ?? [])].some((p) => path === p || path.startsWith(`${p}/`)))
  }
  const shown = links.filter((l) => !routeGate(l.to, role) && inGroup(l.to))
  if (!shown.length) return null
  return (
    <nav aria-label="Related pages" className={`mb-3 flex shrink-0 flex-wrap items-center gap-1 ${className}`}>
      <span className="mr-1 text-caption font-semibold tracking-wide text-muted uppercase">Go to</span>
      {shown.map((l) => (
        <Link
          key={l.to}
          to={l.to}
          className="inline-flex h-6 items-center rounded-full border border-line bg-white px-2.5 text-xs font-medium whitespace-nowrap text-ink-soft transition-colors hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:outline-none"
        >
          {l.label}
        </Link>
      ))}
    </nav>
  )
}

/** Same rule as the current app's ViewOnlyNote: shown when the role cannot create, edit or approve in the module. */
export function ViewOnlyNote({ module, className = 'mb-3' }: { module: AppModule; className?: string }) {
  const allow = useCanIn(module)
  const role = useRole()
  if (allow('Create') || allow('Edit') || allow('Approve')) return null
  return (
    <Alert tone="warning" className={`shrink-0 ${className}`}>
      View only: your role ({role}) cannot create, edit or approve in {module}.
    </Alert>
  )
}

// Hub destinations (current app: /franchise, /onboarding and /kyc hub tiles).
export const FRANCHISE_LINKS: QuickLink[] = [
  { to: '/franchise/master-data/hierarchy', label: 'Hierarchy' },
  { to: '/franchise/dashboard/super-master', label: 'Network dashboards' },
  { to: '/franchise/network-registrations', label: 'Network registrations' },
  { to: '/franchise/network-registrations/approvals', label: 'Admin approvals' },
  { to: '/franchise/mapping', label: 'Franchise mapping' },
  { to: '/franchise/mapping/history', label: 'Mapping history' },
  { to: '/franchise/exits', label: 'Exits' },
  { to: '/projects/apna-app', label: 'Apna app registrations' },
  { to: '/master-data', label: 'Site master' },
]
export const ONBOARDING_LINKS: QuickLink[] = [
  { to: '/hrms/employees', label: 'Employees' },
  { to: '/franchise/master-data', label: 'Master data' },
  { to: '/franchise/kyc', label: 'KYC queue' },
  { to: '/franchise/kyc/upload', label: 'KYC upload' },
  { to: '/franchise/registrations?tab=Under%20review', label: 'Approvals' },
  { to: '/setup', label: 'Setup' },
]
