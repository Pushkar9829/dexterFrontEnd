// Small shared pieces: the "Go to" link strip that replaces the current app's hub tiles, and the view-only note.
import { useContext } from 'react'
import { Link } from 'react-router-dom'
import { PageTrailContext } from '~/ds/pageTrail'
import { routeBlock, useRole } from '@/lib/rbac'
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
  const shown = links.filter((l) => !routeBlock(l.to, role) && inGroup(l.to))
  if (!shown.length) return null
  return (
    <nav aria-label="Related pages" className={`-mt-2 mb-3 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs ${className}`}>
      <span className="text-muted">Go to</span>
      {shown.map((l) => (
        <Link key={l.to} to={l.to} className="text-brand-700 hover:underline">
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
  { to: '/franchise/hierarchy', label: 'Hierarchy' },
  { to: '/franchise/dashboard/super-master', label: 'Network dashboards' },
  { to: '/franchise/onboarding', label: 'Network registrations' },
  { to: '/franchise/onboarding/approvals', label: 'Admin approvals' },
  { to: '/franchise/transfers', label: 'Transfers' },
  { to: '/franchise/transfers/history', label: 'Transfer history' },
  { to: '/franchise/exits', label: 'Exits' },
  { to: '/franchise/apna-app', label: 'Apna app registrations' },
  { to: '/master-data', label: 'Site master' },
]
export const ONBOARDING_LINKS: QuickLink[] = [
  { to: '/onboarding/users', label: 'Employees' },
  { to: '/franchise', label: 'Franchises' },
  { to: '/kyc', label: 'KYC queue' },
  { to: '/kyc/upload', label: 'KYC upload' },
  { to: '/onboarding/applications?tab=Under%20review', label: 'Approvals' },
  { to: '/setup', label: 'Setup' },
]
