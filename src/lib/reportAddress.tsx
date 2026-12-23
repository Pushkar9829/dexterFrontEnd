// 23.12.2026 (client): every report of MIS & Reports has an address that reads like its breadcrumb (/mis-and-reports/…).
// The reports are the registers of other modules opened view-only (?source=report). This layer sits above the routes:
// the browser shows /mis-and-reports/complaints-queue, while the page, its access rules and its links keep reading the
// register's own address with source=report. Records under a register follow it (/mis-and-reports/complaints-queue/CMP-1), and
// an old ?source=report link changes to the new address by itself.
import { useContext, useLayoutEffect, useMemo, type ReactNode } from 'react'
import {
  createPath,
  parsePath,
  UNSAFE_LocationContext as LocationContext,
  UNSAFE_NavigationContext as NavigationContext,
  useNavigate,
  type Location,
  type To,
} from 'react-router-dom'
import { isReportView, NO_LINK, reportTarget, toRegister, toReport } from './reportView'

export { reportLink } from './reportView'

/** Wraps the routes: everything below reads the register's address, the browser shows the report's. */
export function ReportAddress({ children }: { children: ReactNode }) {
  const ctx = useContext(LocationContext)
  const real = ctx.location
  const navigate = useNavigate()
  const wanted = toReport(real)
  const show = wanted ? wanted.pathname + wanted.search : null
  // an old link or a page's own link: same page, only the address in the browser changes
  useLayoutEffect(() => {
    if (show) navigate(show + real.hash, { replace: true, state: real.state })
  }, [show]) // eslint-disable-line react-hooks/exhaustive-deps
  const value = useMemo(() => {
    const as = toRegister(wanted ?? real)
    return as ? { ...ctx, location: { ...real, ...as } as Location } : ctx
  }, [ctx]) // eslint-disable-line react-hooks/exhaustive-deps
  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>
}

/** Inside a report's page: links to a record or another report keep the report address, so they open view-only. A link to
 *  any other module is not followed: it reads as plain text, and a link button for it is left out (ds LinkButton). */
export function ReportLinks({ children }: { children: ReactNode }) {
  const nav = useContext(NavigationContext)
  const value = useMemo(() => {
    // null: the link leaves MIS & Reports, so it is not followed
    const keep = (to: To): To | null => {
      const p = typeof to === 'string' ? parsePath(to) : to
      if (!p.pathname || !isReportView()) return to
      const r = reportTarget({ pathname: p.pathname, search: p.search ?? '' })
      return r ? createPath({ ...p, ...r }) : null
    }
    const n = nav.navigator
    return {
      ...nav,
      navigator: {
        ...n,
        createHref: (to: To) => {
          const t = keep(to)
          return t ? n.createHref(t) : NO_LINK
        },
        go: (d: number) => n.go(d),
        push: (to: To, state?: unknown, o?: object) => {
          const t = keep(to)
          if (t) n.push(t, state, o)
        },
        replace: (to: To, state?: unknown, o?: object) => {
          const t = keep(to)
          if (t) n.replace(t, state, o)
        },
      },
    }
  }, [nav])
  return <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
}
