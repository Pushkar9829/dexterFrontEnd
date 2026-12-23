// Copied from MealJi Admin src/components/Shell.jsx (DeskFrame + UserMenu). Only the brand, account source and an
// extra "My account" and "Import browser-only data" menu items differ.
import { reportLink, toReport } from '@/lib/reportView'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, NavLink, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { Icon } from '@/ds/icons'
import { cx } from '@/ds/cx'
import { Avatar } from '@/ds/ui'
import { PageTrailContext } from '@/lib/pageTrail'
import { useAccount } from './account'
import { hubPath, matchLink } from './nav'
import { boxAt, boxesFor, searchBoxesFor } from './boxes'
import { toneOf } from './sectionTone'
import { useRole } from '@/lib/rbac'

function UserMenu({ compact = false }) {
  const { user, logout } = useAccount()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    function onClick(event) {
      if (!ref.current?.contains(event.target)) setOpen(false)
    }
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function signOut() {
    setLeaving(true)
    await logout()
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md p-1 text-left transition hover:bg-white/10"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={compact ? `${user.name}, account menu` : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar name={user.name} size={26} />
        <span
          className={cx(
            'min-w-0 flex-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
            compact ? '-translate-x-2 opacity-0' : 'translate-x-0 opacity-100 delay-75',
          )}
        >
          <span className="block truncate text-xs leading-4 font-semibold text-white">{user.name}</span>
          <span className="block truncate text-caption leading-4 font-medium text-orange-300">{user.role}</span>
        </span>
        <Icon name="chevronsUpDown" size={13} className={cx('shrink-0 text-slate-400', compact && 'hidden')} />
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute bottom-full left-0 z-40 mb-1.5 w-56 animate-pop-in overflow-hidden rounded-lg border border-line bg-paper shadow-pop"
        >
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Avatar name={user.name} size={30} />
            <div className="min-w-0">
              <p className="truncate text-body font-medium text-ink">{user.name}</p>
              <p className="truncate text-caption text-muted">{user.email || user.mobile}</p>
            </div>
          </div>
          <div className="p-1">
            <div className="px-2 py-1.5 text-caption text-muted">
              Signed in as <span className="font-medium text-ink-soft">{user.role}</span>
            </div>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body text-ink-soft hover:bg-sunken"
              onClick={() => {
                setOpen(false)
                navigate('/account')
              }}
            >
              <Icon name="user" size={14} />
              My account
            </button>
            {/* UAT 05.12.2026 (web §8): Help & Support lives in the account (admin) menu, not in a sidebar module. */}
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body text-ink-soft hover:bg-sunken"
              onClick={() => {
                setOpen(false)
                navigate('/user/help-support')
              }}
            >
              <Icon name="message" size={14} />
              Help &amp; Support
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body text-ink-soft hover:bg-sunken"
              onClick={() => {
                setOpen(false)
                navigate('/user/import-local')
              }}
            >
              <Icon name="database" size={14} />
              Import browser-only data
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body text-danger-700 hover:bg-danger-50 disabled:opacity-60"
              onClick={signOut}
              disabled={leaving}
            >
              <Icon name="logOut" size={14} />
              {leaving ? 'Signing out…' : 'Sign out'}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

const SIDEBAR_KEY = 'dexter.v2.sidebar.pinned'

const desktopQuery = typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)') : null

function useIsDesktop() {
  return useSyncExternalStore(
    (notify) => {
      desktopQuery?.addEventListener('change', notify)
      return () => desktopQuery?.removeEventListener('change', notify)
    },
    () => Boolean(desktopQuery?.matches),
    () => true,
  )
}

/** Menu items whose label, section or keywords contain every word typed (case-insensitive). */
function filterGroups(groups, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return groups
  return groups
    .map((group) => ({
      ...group,
      links: group.links
        .filter((link) => {
          const haystack = `${link.label} ${group.title} ${link.keywords || ''}`.toLowerCase()
          return words.every((word) => haystack.includes(word))
        })
        // Boxes whose own name matches come first, then matches on what the box does.
        .sort(
          (a, b) =>
            Number(words.every((w) => b.label.toLowerCase().includes(w))) - Number(words.every((w) => a.label.toLowerCase().includes(w))),
        ),
    }))
    .filter((group) => group.links.length)
}

// 18.12.2026: the sidebar in three blocks — Dashboard on its own, the business sections, then administration.
const SIDEBAR_BLOCKS = [
  { heading: null, keys: ['Dashboard'] },
  { heading: 'Modules', keys: ['Overview', 'Franchise', 'Sites & franchises', 'Cash & ATM operations', 'Money', 'Legal', 'Reports'] },
  { heading: 'Administration', keys: ['People', 'Access control', 'Settings', 'Privacy'] },
]
function sidebarBlocks(sections) {
  const placed = new Set(SIDEBAR_BLOCKS.flatMap((b) => b.keys))
  const blocks = SIDEBAR_BLOCKS.map((b) => ({ heading: b.heading, sections: sections.filter((s) => b.keys.includes(s.key ?? s.title)) }))
  const rest = sections.filter((s) => !placed.has(s.key ?? s.title))
  if (rest.length) blocks[1].sections.push(...rest)
  return blocks.filter((b) => b.sections.length)
}

/** The report whose record or sub-page is on screen (the report address starts with that report's own). */
function reportOver(boxes) {
  const here = (toReport(window.location) ?? window.location).pathname
  let best = null
  for (const box of boxes) {
    const to = reportLink(box.to)
    const path = to.split('?')[0]
    if (path === '/mis-and-reports' || !(here === path || here.startsWith(`${path}/`))) continue
    if (!best || path.length > best.len) best = { label: box.label, to, len: path.length }
  }
  return best ?? undefined
}

/** Same report-view markers as useReportMode (the Reports list opens registers with ?source=report). */
function isReportView(search) {
  const q = new URLSearchParams(search)
  return q.get('source') === 'report' || q.get('from') === 'reports' || q.get('mode') === 'report' || q.get('view') === 'report'
}

/** The sidebar group the current page belongs to: its own box page, or the group of the page's link. */
function groupForPath(groups, pathname, previous) {
  // A page listed in two groups (TDS) stays in the group it was opened from.
  if (previous && groups.includes(previous) && matchLink([previous], pathname)) return previous
  // A screen no menu entry owns (a deeper page opened from inside a group) stays in the group it was opened from.
  const inHome = (group) => (group.homes ?? []).some((home) => pathname === home || pathname.startsWith(`${home}/`))
  return (
    groups.find((group) => pathname === hubPath(group) || (hubPath(group) !== '/' && pathname.startsWith(`${hubPath(group)}/`))) ||
    matchLink(groups, pathname)?.group ||
    groups.find(inHome) ||
    (previous && groups.includes(previous) ? previous : null)
  )
}

export function DeskFrame({ label, groups: sections, children }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchRef = useRef(null)
  const [focusSearch, setFocusSearch] = useState(0)
  const navigate = useNavigate()
  const role = useRole()
  // 18.12.2026: menu search looks through every box each section page shows (Finance and MIS & Reports boxes too),
  // under the box's own name and description, with the same role rules as those pages.
  const searchable = useMemo(
    () =>
      sections.map((group) => {
        const seen = new Set()
        const links = searchBoxesFor(group, sections, role)
          .filter((box) => !seen.has(`${box.to}|${box.label}`) && seen.add(`${box.to}|${box.label}`))
          .map((box) => ({
            to: box.to,
            label: box.label,
            icon: box.icon || 'arrowRight',
            keywords: `${box.desc || ''} ${box.keywords || ''}`,
            badge: group.links.find((link) => link.to === box.to)?.badge,
          }))
        return { ...group, links }
      }),
    [sections, role],
  )
  const shown = query.trim() ? filterGroups(searchable, query) : sections
  const firstMatch = query.trim() ? shown[0]?.links[0] : null

  // "/" or Ctrl/Cmd+K jumps to the menu search from anywhere (not while typing in a field).
  useEffect(() => {
    function onKey(event) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable
      const slash = event.key === '/' && !typing
      const ctrlK = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey)
      if (!slash && !ctrlK) return
      event.preventDefault()
      setOpen(true)
      setFocusSearch((n) => n + 1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  // On phones the drawer is inert until it has opened, so focus once that render is on screen.
  useEffect(() => {
    if (!focusSearch) return
    searchRef.current?.focus()
    searchRef.current?.select()
  }, [focusSearch])
  const isDesktop = useIsDesktop()

  // Desktop: the sidebar starts collapsed to icons and slides open while hovered or focused, pushing the
  // page over with it (same speed and easing). The pin keeps it open.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) !== 'pinned'
    } catch {
      return true
    }
  })
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const hoverTimer = useRef(null)
  const compact = isDesktop && collapsed && !hovered && !focused

  function toggleCollapsed() {
    const next = !collapsed
    setCollapsed(next)
    setHovered(false)
    setFocused(false)
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? 'collapsed' : 'pinned')
    } catch {
      // Private windows may refuse storage; the choice then lasts for this visit.
    }
  }

  useEffect(() => () => clearTimeout(hoverTimer.current), [])

  const location = useLocation()
  const navType = useNavigationType()
  const mainRef = useRef(null)
  // A new page starts at the top (clicking a box, a crumb or a menu item); Back/Forward keep the browser's position.
  useEffect(() => {
    if (navType !== 'POP') mainRef.current?.scrollTo({ top: 0 })
  }, [location.pathname, navType])
  const [lastPath, setLastPath] = useState(location.pathname)

  // The sidebar lists only the groups; a group opens its page of boxes. Menu search still lists the matching pages.
  const lastGroup = useRef(null)
  // A register opened from MIS & Reports (?source=report …) stays in MIS & Reports: sidebar, header path and the way back.
  const fromReports = isReportView(location.search)
  const reportsGroup = fromReports ? sections.find((group) => group.key === 'Reports') : null
  // 18.12.2026: a box opened from a group's own page (Finance landing, MIS & Reports catalogue) stays in that group —
  // sidebar and header path — even when the page itself belongs to another group; deeper pages and redirects keep it.
  const hubOrigin = useRef(null)
  const prevPath = useRef(location.pathname)
  if (prevPath.current !== location.pathname) {
    const from = prevPath.current
    const fromHub = sections.find((group) => hubPath(group) !== '/' && from === hubPath(group))
    const inside = (o) => o && (location.pathname === o.path || location.pathname.startsWith(`${o.path}/`))
    // Only a box of that section page counts (a sidebar click to another section's page does not).
    // A box picked in menu search counts as opened from its section page (it keeps the name the box shows).
    const viaSearch = sections.find((group) => group.title === location.state?.boxOf)
    const origin = viaSearch || fromHub
    if (origin && !matchLink([origin], location.pathname) && boxAt(boxesFor(origin), location.pathname, location.search))
      hubOrigin.current = { group: origin, path: location.pathname }
    else if (hubOrigin.current && navType === 'REPLACE' && from === hubOrigin.current.path)
      hubOrigin.current = { ...hubOrigin.current, path: location.pathname }
    else if (!inside(hubOrigin.current)) hubOrigin.current = null
    prevPath.current = location.pathname
  }
  const originGroup =
    hubOrigin.current && (location.pathname === hubOrigin.current.path || location.pathname.startsWith(`${hubOrigin.current.path}/`))
      ? hubOrigin.current.group
      : null
  const activeGroup = reportsGroup || originGroup || groupForPath(sections, location.pathname, lastGroup.current)
  lastGroup.current = activeGroup
  const searching = Boolean(query.trim())
  // Pages inside a group show the group first in their header path ("Money › GST"); the group's own page and the Dashboard don't.
  // Breadcrumbs and the page title use the names the section page's boxes show (see shell/boxes).
  const hubBoxes = activeGroup ? boxesFor(activeGroup) : []
  const boxName = (to) => hubBoxes.find((box) => box.to === to)?.label
  const trailLinks = activeGroup
    ? [
        ...activeGroup.links.map((link) => ({ to: link.to, label: boxName(link.to) ?? link.label, also: link.also })),
        // Finance & Accounts boxes that are not sidebar links still name the pages under them.
        ...(activeGroup.key === 'Money'
          ? hubBoxes.filter((box) => !activeGroup.links.some((link) => link.to === box.to)).map((box) => ({ to: box.to, label: box.label }))
          : []),
      ]
    : []
  const hereBox = boxAt(hubBoxes, location.pathname, location.search)
  const trail =
    activeGroup && location.pathname !== hubPath(activeGroup)
      ? {
          label: activeGroup.title,
          to: hubPath(activeGroup),
          links: trailLinks,
          inReports: (!!reportsGroup || activeGroup.key === 'Reports') && location.pathname !== '/reports',
          // a record opened from a report names that report:  MIS & Reports › Complaints queue › CMP-1
          report: (reportsGroup || activeGroup.key === 'Reports') && !hereBox ? reportOver(hubBoxes) : undefined,
          box: hereBox,
        }
      : null

  // On navigation: close the mobile drawer and clear the menu search.
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname)
    if (open) setOpen(false)
    if (query) setQuery('')
  }

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-30 animate-fade-in bg-ink/40 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      ) : null}
      {/* Holds the sidebar's width in the page layout, so the page shrinks as the sidebar opens instead of being covered. */}
      {/* 18.12.2026: holds the sidebar's width, so opening it (hover, focus or pin) slides the page over with it. */}
      <div
        aria-hidden="true"
        className={cx(
          'hidden shrink-0 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:block',
          compact ? 'w-[72px]' : 'w-60',
        )}
      />
      <aside
        className={cx(
          'nv-side fixed inset-y-0 left-0 z-40 flex w-60 flex-col overflow-hidden transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none lg:translate-x-0',
          open ? 'translate-x-0 shadow-pop' : '-translate-x-full',
          compact && 'lg:w-[72px]',
        )}
        aria-label="Primary"
        inert={!isDesktop && !open}
        onMouseEnter={() => {
          if (!collapsed) return
          clearTimeout(hoverTimer.current)
          // A short delay so passing the mouse across the sidebar does not fling it open.
          hoverTimer.current = setTimeout(() => setHovered(true), 120)
        }}
        onMouseLeave={() => {
          clearTimeout(hoverTimer.current)
          setHovered(false)
        }}
        // Keyboard focus opens it (Tab, "/" or Ctrl+K); a mouse click inside does not hold it open.
        onFocus={(event) => {
          if (event.target.matches(':focus-visible')) setFocused(true)
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
        }}
      >
        <div
          className={cx(
            'flex shrink-0 items-center gap-2 overflow-hidden border-b border-white/10 transition-[height]',
            compact ? 'h-12 justify-center px-1.5' : 'h-16 px-4',
          )}
        >
          {compact ? (
            // The same Dexter India badge as the open sidebar, sized to the narrow rail.
            <img src="/dexter-logo.png" alt="Dexter India" className="h-auto w-14 shrink-0 object-contain" title={label} />
          ) : (
            <>
              <img src="/dexter-logo.png" alt="Dexter India" className="h-11 w-auto shrink-0 object-contain" title={label} />
            </>
          )}
          <button
            type="button"
            className="ml-auto rounded-md p-1 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setOpen(false)}
            aria-label="Close navigation"
          >
            <Icon name="x" size={16} />
          </button>
          <button
            type="button"
            className={cx(
              'ml-auto hidden shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:block',
              compact && 'lg:hidden',
              !collapsed && 'text-orange-300',
            )}
            onClick={toggleCollapsed}
            aria-label={collapsed ? 'Pin the sidebar open' : 'Unpin: collapse the sidebar to icons'}
            title={collapsed ? 'Pin open' : 'Unpin (collapse to icons)'}
          >
            <Icon name={collapsed ? 'pin' : 'pinOff'} size={15} />
          </button>
        </div>
        <div className="shrink-0 px-2 pt-2.5">
          <label className="relative block">
            <span className="sr-only">Search the menu</span>
            <Icon name="search" size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && firstMatch) {
                  event.preventDefault()
                  navigate(firstMatch.to, { state: { boxOf: shown[0].title } })
                } else if (event.key === 'Escape') {
                  setQuery('')
                  event.currentTarget.blur()
                }
              }}
              placeholder={compact ? '' : 'Search menu'}
              aria-describedby="menu-search-hint"
              // Collapsed, the box disappears and only the search icon shows.
              className={cx(
                'h-8 w-full rounded-md border pr-8 pl-8 text-body text-white placeholder:text-slate-400 focus:border-white/30 focus:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/10 [&::-webkit-search-cancel-button]:hidden',
                compact ? 'cursor-pointer border-transparent bg-transparent hover:bg-white/10' : 'border-white/10 bg-white/[0.07]',
              )}
            />
            {query ? (
              <button
                type="button"
                className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                onClick={() => {
                  setQuery('')
                  searchRef.current?.focus()
                }}
                aria-label="Clear menu search"
              >
                <Icon name="x" size={12} />
              </button>
            ) : compact ? null : (
              <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-white/20 px-1 text-caption leading-4 text-slate-400">
                /
              </kbd>
            )}
          </label>
          <p id="menu-search-hint" className="sr-only">
            Type to filter the menu. Enter opens the first match, Escape clears.
          </p>
        </div>
        {/* No scrollbar while collapsed: it would crowd the icon strip, and hovering opens the full menu. */}
        {/* 18.12.2026: no visible scrollbar, open or closed (the menu still scrolls with the wheel / touch / keys) */}
        <nav className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {query.trim() && !shown.length ? (
            <p className="px-2 py-2 text-body text-slate-400">Nothing in the menu matches “{query.trim()}”.</p>
          ) : null}
          {/* Not searching: one link per group, which opens the group's page of boxes (Overview opens the Dashboard). */}
          {!searching
            ? sidebarBlocks(shown).map((block, bi) => (
                <div key={block.heading || 'top'} className={cx(bi > 0 && 'mt-3')}>
                  {block.heading ? (
                    compact ? (
                      <div className="mx-2 mb-2 border-t border-white/10" aria-hidden="true" />
                    ) : (
                      <p className="mb-1 px-2 text-caption leading-4 font-semibold tracking-wider whitespace-nowrap text-slate-400 uppercase">
                        {block.heading}
                      </p>
                    )
                  ) : null}
                  <ul className="space-y-0.5">
                    {block.sections.map((section) => {
                      const active = activeGroup?.title === section.title
                      const badge = section.links.reduce((sum, link) => sum + (link.badge || 0), 0)
                      return (
                        <li key={section.title}>
                          <Link
                            to={hubPath(section)}
                            aria-label={compact ? section.title : undefined}
                            aria-current={active ? 'page' : undefined}
                            style={{ '--c': toneOf(section) }}
                            className={cx(
                              'nv-item group relative flex items-center gap-2.5 rounded-lg px-2 py-[5px] text-body whitespace-nowrap transition',
                              active && 'nv-on',
                            )}
                          >
                            {/* Navy Pro: each section's own colour tile; the open one is filled in that colour, with a bar. */}
                            <span className="nv-ic grid h-7 w-7 shrink-0 place-items-center rounded-lg transition">
                              <Icon name={section.icon || 'layers'} size={15} />
                            </span>
                            <span
                              className={cx(
                                'flex-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
                                compact ? '-translate-x-2 opacity-0' : 'translate-x-0 opacity-100 delay-75',
                              )}
                            >
                              {section.title}
                            </span>
                            {badge ? (
                              <span
                                className={cx(
                                  'ml-auto min-w-4 rounded-full bg-logo-red px-1 text-center text-caption leading-4 font-semibold text-white tabular-nums',
                                  compact && 'absolute left-6 -mt-4 ml-0',
                                )}
                              >
                                {badge > 99 ? '99+' : badge}
                              </span>
                            ) : null}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              ))
            : null}
          {/* Searching: the matching pages, under their group names. */}
          {searching
            ? shown.map((section) => {
                return (
                  <div key={section.title} className="mt-2 border-t border-white/10 pt-2 first:mt-0 first:border-t-0 first:pt-0">
                    <p className="flex w-full items-center gap-2 px-2.5 py-1 text-label leading-4 font-semibold whitespace-nowrap text-white">
                      <span
                        className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-white"
                        style={{ background: toneOf(section) }}
                      >
                        <Icon name={section.icon || 'layers'} size={13} />
                      </span>
                      <span
                        className={cx(
                          'flex-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
                          compact ? '-translate-x-2 opacity-0' : 'translate-x-0 opacity-100 delay-75',
                        )}
                      >
                        {section.title}
                      </span>
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {section.links.map((link) => (
                        <li key={`${link.to}|${link.label}`}>
                          <NavLink
                            to={link.to}
                            state={{ boxOf: section.title }}
                            end={link.end}
                            aria-label={compact ? link.label : undefined}
                            className={({ isActive }) =>
                              cx(
                                'group relative flex items-start gap-2 rounded-md px-3 py-1.5 text-body leading-snug transition',
                                isActive
                                  ? 'bg-white/10 font-medium text-white'
                                  : 'font-normal text-slate-300 hover:bg-white/[0.06] hover:text-white',
                                link === firstMatch && !isActive && 'bg-white/[0.08] text-white',
                              )
                            }
                          >
                            {({ isActive }) => (
                              <>
                                <Icon
                                  name={link.icon}
                                  size={15}
                                  className={cx('mt-px shrink-0', isActive ? 'text-white' : 'text-slate-400 group-hover:text-slate-300')}
                                />
                                <span
                                  className={cx(
                                    'transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none',
                                    compact ? '-translate-x-2 opacity-0' : 'translate-x-0 opacity-100 delay-75',
                                  )}
                                >
                                  {link.label}
                                </span>
                                {link.badge ? (
                                  <span
                                    className={cx(
                                      'ml-auto min-w-4 rounded-full bg-logo-red px-1 text-center text-caption leading-4 font-semibold text-white tabular-nums',
                                      compact && 'absolute left-7 -mt-4 ml-0',
                                    )}
                                  >
                                    {link.badge > 99 ? '99+' : link.badge}
                                  </span>
                                ) : null}
                              </>
                            )}
                          </NavLink>
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })
            : null}
        </nav>
        <div className="shrink-0 border-t border-white/10 p-2">
          <UserMenu compact={compact} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-paper/90 px-3 backdrop-blur sm:px-5 lg:hidden">
          <button
            type="button"
            className="-ml-1 rounded-md p-1.5 text-ink-soft hover:bg-sunken"
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
          >
            <Icon name="menu" size={18} />
          </button>
          <div className="flex items-center gap-2">
            <img src="/dexter-logo.png" alt="Dexter India" className="h-8 w-auto object-contain" />
          </div>
        </header>
        <main ref={mainRef} className="scrollbar-thin relative min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-7xl min-w-0 flex-col px-4 py-4 sm:px-5 lg:px-6 lg:py-5 has-[[data-fill]]:h-full">
            {/* Pages marked data-fill size to the viewport so only their table scrolls. */}
            <PageTrailContext.Provider value={trail}>{children}</PageTrailContext.Provider>
          </div>
        </main>
      </div>
    </div>
  )
}
