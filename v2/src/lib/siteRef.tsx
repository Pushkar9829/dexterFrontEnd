// v2 Site Master reference + ATM ID lookup (replaces the current app's @/lib/siteRef SiteRef and
// pages/masterdata/sites/AtmIdLookup). Every module refers to a site by its Site ID (SITE-MH-0001) and ATM ID (DXMH70007).
// The data helpers are the current app's (same site store, hydrated from GET /sites or /my/sites after sign-in); the
// components are rebuilt with the design-system parts and keep the same props and behaviour.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useFranchises } from '@/data/franchises'
import { completionOf, siteByAtm, useSites, type Site } from '@/data/network'
import { masterAccess, useRole } from '@/lib/rbac'
import { resolveSite } from '@/lib/siteRef'
import { Field, Input } from '~/ds/ui'
import { Icon } from '~/ds/icons'

export { allSites, franchiseNameOf, resolveSite, siteAt, siteFields } from '@/lib/siteRef'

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

/**
 * ATM ID input that auto-fetches the site from Master Data (§9.3): other modules pick an ATM ID and get Site ID,
 * franchise and basic info without re-typing them. `onResolve` fires with the site when the ATM ID matches, and with
 * null when it stops matching.
 */
export function AtmIdLookup({
  onResolve,
  defaultAtmId = '',
  label = 'ATM ID',
  required,
  error,
  className,
  showProfileLink = true,
}: {
  onResolve: (site: Site | null) => void
  defaultAtmId?: string
  label?: string
  required?: boolean
  error?: string
  className?: string
  showProfileLink?: boolean
}) {
  const inputId = useId()
  const [atm, setAtm] = useState(defaultAtmId)
  const { sites } = useSites()
  const franchises = useFranchises()
  const site = useMemo(() => (atm.trim() !== '' && sites.length > 0 ? (siteByAtm(atm) ?? null) : null), [atm, sites])
  const fr = useMemo(() => (site ? franchises.find((f) => f.id === site.frId) : undefined), [site, franchises])

  const cb = useRef(onResolve)
  useEffect(() => {
    cb.current = onResolve
  })
  const lastKey = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const key = site ? `${site.siteId}|${site.updatedAt}` : null
    if (key === lastKey.current) return
    lastKey.current = key
    cb.current(site)
  }, [site])

  const notFound = atm.trim().length >= 4 && !site
  const shownError = error ?? (notFound ? 'No site found in Master Data for this ATM ID.' : undefined)

  return (
    <div className={className}>
      <Field label={label} required={required} htmlFor={inputId} error={shownError}>
        <Input
          id={inputId}
          name="atmIdLookup"
          value={atm}
          invalid={!!shownError}
          onChange={(e: { target: { value: string } }) => setAtm(e.target.value.toUpperCase())}
          placeholder="Enter ATM ID to auto-fetch site details"
          autoComplete="off"
        />
      </Field>
      {site ? (
        <div className="mt-2 rounded-lg border border-success-600/30 bg-success-50 px-3 py-2.5 text-label">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-success-700">
            <Icon name="checkCircle" size={14} /> Site found in Master Data
            {showProfileLink ? (
              <Link to={`/projects/site-master/${encodeURIComponent(site.siteId)}`} className="ml-auto inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
                Profile <Icon name="externalLink" size={11} />
              </Link>
            ) : null}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
            <Item k="Site ID" v={site.siteId} />
            <Item k="Franchise" v={fr ? `${fr.name} (${fr.id})` : site.frId} />
            <Item k="Project ID" v={site.projectId} />
            <Item k="Site Type" v={site.siteType} />
            <Item k="Machine" v={site.machineType} />
            <Item k="Location" v={`${site.district}, ${site.state}`} />
            <Item k="Completion" v={`${completionOf(site).pct}%`} />
          </dl>
        </div>
      ) : null}
      {!site && !notFound && atm.trim() ? (
        <p className="mt-1 flex items-center gap-1 text-caption text-muted">
          <Icon name="info" size={12} /> Keep typing the full ATM ID…
        </p>
      ) : null}
    </div>
  )
}

function Item({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-caption text-muted">{k}</dt>
      <dd className="truncate font-medium text-ink">{v || 'Pending'}</dd>
    </div>
  )
}
