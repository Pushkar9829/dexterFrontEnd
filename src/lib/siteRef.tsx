// v2 Site Master reference + ATM ID lookup (replaces the current app's @/lib/siteRef SiteRef and
// pages/masterdata/sites/AtmIdLookup). Every module refers to a site by its Site ID (SITE-MH-0001) and ATM ID (DXMH70007).
// The data helpers are the current app's (same site store, hydrated from GET /sites or /my/sites after sign-in); the
// components are rebuilt with the design-system parts and keep the same props and behaviour.
import { Link } from 'react-router-dom'
import { useSites } from '@/data/network'
import { masterAccess, useRole } from './rbac'
import { resolveSite } from './sites'

export { allSites, franchiseNameOf, resolveSite, siteAt, siteFields } from './sites'

/** Shows "ATM ID · Site ID", linking to the site record for roles that may open Master Data. */
export function SiteRef({ id, className }: { id?: string; className?: string }) {
  const role = useRole()
  useSites() // re-render when the site store loads / changes
  const s = resolveSite(id)
  if (!s)
    return (
      <span className={className} title="Not found in Site Master">
        {id ?? '—'} <span className="text-caption text-danger-700">(not in Site Master)</span>
      </span>
    )
  const text = (
    <>
      <b className="font-semibold text-ink">{s.atmId}</b> <span className="text-muted">· {s.siteId}</span>
    </>
  )
  return masterAccess(role) === 'none' ? (
    <span className={className}>{text}</span>
  ) : (
    <Link to={`/projects/site-master/${encodeURIComponent(s.siteId)}`} className={className ?? 'hover:underline'}>
      {text}
    </Link>
  )
}
