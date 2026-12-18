// Copied from MealJi Admin src/components/Shell.jsx (DeskFrame + UserMenu). Only the brand, account source and an
// extra "My account" and "Import browser-only data" menu items differ.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { Icon } from "../ds/icons";
import { cx } from "../ds/cx";
import { Avatar } from "../ds/ui";
import { PageTrailContext } from "../ds/pageTrail";
import { useAccount } from "./account";
import { hubPath, matchLink } from "./nav";
import { boxAt, boxesFor } from "./boxes";

function UserMenu({ compact = false }) {
  const { user, logout } = useAccount();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    function onClick(event) {
      if (!ref.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function signOut() {
    setLeaving(true);
    await logout();
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded-md p-1 text-left transition hover:bg-sunken"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={compact ? `${user.name}, account menu` : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <Avatar name={user.name} size={26} />
        <span className={cx("min-w-0 flex-1 transition-opacity", compact && "opacity-0")}>
          <span className="block truncate text-xs leading-4 font-medium text-ink">{user.name}</span>
          <span className="block truncate text-[11px] leading-4 text-muted">{user.role}</span>
        </span>
        <Icon name="chevronsUpDown" size={13} className={cx("shrink-0 text-subtle", compact && "hidden")} />
      </button>
      {open ? (
        <div role="menu" className="absolute bottom-full left-0 z-40 mb-1.5 w-56 animate-pop-in overflow-hidden rounded-lg border border-line bg-paper shadow-pop">
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Avatar name={user.name} size={30} />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-ink">{user.name}</p>
              <p className="truncate text-[11px] text-muted">{user.email || user.mobile}</p>
            </div>
          </div>
          <div className="p-1">
            <div className="px-2 py-1.5 text-[11px] text-muted">
              Signed in as <span className="font-medium text-ink-soft">{user.role}</span>
            </div>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-ink-soft hover:bg-sunken"
              onClick={() => { setOpen(false); navigate("/account"); }}
            >
              <Icon name="user" size={14} />
              My account
            </button>
            {/* UAT 05.12.2026 (web §8): Help & Support lives in the account (admin) menu, not in a sidebar module. */}
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-ink-soft hover:bg-sunken"
              onClick={() => { setOpen(false); navigate("/user/help-support"); }}
            >
              <Icon name="message" size={14} />
              Help &amp; Support
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-ink-soft hover:bg-sunken"
              onClick={() => { setOpen(false); navigate("/user/import-local"); }}
            >
              <Icon name="database" size={14} />
              Import browser-only data
            </button>
            <button
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-danger-700 hover:bg-danger-50 disabled:opacity-60"
              onClick={signOut}
              disabled={leaving}
            >
              <Icon name="logOut" size={14} />
              {leaving ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const SIDEBAR_KEY = "dexter.v2.sidebar.pinned";

const desktopQuery = typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)") : null;

function useIsDesktop() {
  return useSyncExternalStore(
    (notify) => {
      desktopQuery?.addEventListener("change", notify);
      return () => desktopQuery?.removeEventListener("change", notify);
    },
    () => Boolean(desktopQuery?.matches),
    () => true,
  );
}

/** Menu items whose label, section or keywords contain every word typed (case-insensitive). */
function filterGroups(groups, query) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return groups;
  return groups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        const haystack = `${link.label} ${group.title} ${link.keywords || ""}`.toLowerCase();
        return words.every((word) => haystack.includes(word));
      }),
    }))
    .filter((group) => group.links.length);
}

/** Same report-view markers as useReportMode (the Reports list opens registers with ?source=report). */
function isReportView(search) {
  const q = new URLSearchParams(search);
  return q.get("source") === "report" || q.get("from") === "reports" || q.get("mode") === "report" || q.get("view") === "report";
}

/** The sidebar group the current page belongs to: its own box page, or the group of the page's link. */
function groupForPath(groups, pathname, previous) {
  // A page listed in two groups (TDS) stays in the group it was opened from.
  if (previous && groups.includes(previous) && matchLink([previous], pathname)) return previous;
  // A screen no menu entry owns (a deeper page opened from inside a group) stays in the group it was opened from.
  const inHome = (group) => (group.homes ?? []).some((home) => pathname === home || pathname.startsWith(`${home}/`));
  return groups.find((group) => pathname === hubPath(group) || (hubPath(group) !== "/" && pathname.startsWith(`${hubPath(group)}/`))) || matchLink(groups, pathname)?.group || groups.find(inHome) || (previous && groups.includes(previous) ? previous : null);
}

export function DeskFrame({ label, groups: sections, children }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef(null);
  const [focusSearch, setFocusSearch] = useState(0);
  const navigate = useNavigate();
  const shown = filterGroups(sections, query);
  const firstMatch = query.trim() ? shown[0]?.links[0] : null;

  // "/" or Ctrl/Cmd+K jumps to the menu search from anywhere (not while typing in a field).
  useEffect(() => {
    function onKey(event) {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
      const slash = event.key === "/" && !typing;
      const ctrlK = event.key.toLowerCase() === "k" && (event.ctrlKey || event.metaKey);
      if (!slash && !ctrlK) return;
      event.preventDefault();
      setOpen(true);
      setFocusSearch((n) => n + 1);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // On phones the drawer is inert until it has opened, so focus once that render is on screen.
  useEffect(() => {
    if (!focusSearch) return;
    searchRef.current?.focus();
    searchRef.current?.select();
  }, [focusSearch]);
  const isDesktop = useIsDesktop();

  // Desktop: the sidebar starts collapsed to icons and opens while hovered or focused, pushing the
  // page over rather than covering it. The arrow pins it open.
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) !== "pinned";
    } catch {
      return true;
    }
  });
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const hoverTimer = useRef(null);
  const compact = isDesktop && collapsed && !hovered && !focused;

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    setHovered(false);
    setFocused(false);
    try {
      localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "pinned");
    } catch {
      // Private windows may refuse storage; the choice then lasts for this visit.
    }
  }

  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  const location = useLocation();
  const navType = useNavigationType();
  const mainRef = useRef(null);
  // A new page starts at the top (clicking a box, a crumb or a menu item); Back/Forward keep the browser's position.
  useEffect(() => {
    if (navType !== "POP") mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname, navType]);
  const [lastPath, setLastPath] = useState(location.pathname);

  // The sidebar lists only the groups; a group opens its page of boxes. Menu search still lists the matching pages.
  const lastGroup = useRef(null);
  // A register opened from MIS & Reports (?source=report …) stays in MIS & Reports: sidebar, header path and the way back.
  const fromReports = isReportView(location.search);
  const reportsGroup = fromReports ? sections.find((group) => group.key === "Reports") : null;
  // 18.12.2026: a box opened from a group's own page (Finance landing, MIS & Reports catalogue) stays in that group —
  // sidebar and header path — even when the page itself belongs to another group; deeper pages and redirects keep it.
  const hubOrigin = useRef(null);
  const prevPath = useRef(location.pathname);
  if (prevPath.current !== location.pathname) {
    const from = prevPath.current;
    const fromHub = sections.find((group) => hubPath(group) !== "/" && from === hubPath(group));
    const inside = (o) => o && (location.pathname === o.path || location.pathname.startsWith(`${o.path}/`));
    // Only a box of that section page counts (a sidebar click to another section's page does not).
    if (fromHub && !matchLink([fromHub], location.pathname) && boxAt(boxesFor(fromHub), location.pathname, location.search)) hubOrigin.current = { group: fromHub, path: location.pathname };
    else if (hubOrigin.current && navType === "REPLACE" && from === hubOrigin.current.path) hubOrigin.current = { ...hubOrigin.current, path: location.pathname };
    else if (!inside(hubOrigin.current)) hubOrigin.current = null;
    prevPath.current = location.pathname;
  }
  const originGroup = hubOrigin.current && (location.pathname === hubOrigin.current.path || location.pathname.startsWith(`${hubOrigin.current.path}/`)) ? hubOrigin.current.group : null;
  const activeGroup = reportsGroup || originGroup || groupForPath(sections, location.pathname, lastGroup.current);
  lastGroup.current = activeGroup;
  const searching = Boolean(query.trim());
  // Pages inside a group show the group first in their header path ("Money › GST"); the group's own page and the Dashboard don't.
  // Breadcrumbs and the page title use the names the section page's boxes show (see shell/boxes).
  const hubBoxes = activeGroup ? boxesFor(activeGroup) : [];
  const boxName = (to) => hubBoxes.find((box) => box.to === to)?.label;
  const trailLinks = activeGroup
    ? [
        ...activeGroup.links.map((link) => ({ to: link.to, label: boxName(link.to) ?? link.label, also: link.also })),
        // Finance & Accounts boxes that are not sidebar links still name the pages under them.
        ...(activeGroup.key === "Money" ? hubBoxes.filter((box) => !activeGroup.links.some((link) => link.to === box.to)).map((box) => ({ to: box.to, label: box.label })) : []),
      ]
    : [];
  const trail = activeGroup && location.pathname !== hubPath(activeGroup) ? { label: activeGroup.title, to: hubPath(activeGroup), links: trailLinks, parent: reportsGroup && location.pathname !== "/reports" ? { label: "Reports", to: "/reports" } : undefined, box: boxAt(hubBoxes, location.pathname, location.search) } : null;

  // On navigation: close the mobile drawer and clear the menu search.
  if (lastPath !== location.pathname) {
    setLastPath(location.pathname);
    if (open) setOpen(false);
    if (query) setQuery("");
  }

  return (
    <div className="flex h-screen overflow-hidden bg-canvas">
      {open ? (
        <button type="button" className="fixed inset-0 z-30 animate-fade-in bg-ink/40 lg:hidden" aria-label="Close navigation" onClick={() => setOpen(false)} />
      ) : null}
      {/* Holds the sidebar's width in the page layout, so the page shrinks as the sidebar opens instead of being covered. */}
      <div aria-hidden="true" className={cx("hidden shrink-0 transition-[width] duration-200 lg:block", compact ? "w-[72px]" : "w-60")} />
      <aside
        className={cx(
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-line bg-paper transition-[transform,width] duration-200 lg:translate-x-0",
          open ? "translate-x-0 shadow-pop" : "-translate-x-full",
          compact && "lg:w-[72px]",
        )}
        aria-label="Primary"
        inert={!isDesktop && !open}
        onMouseEnter={() => {
          if (!collapsed) return;
          clearTimeout(hoverTimer.current);
          // A short delay so passing the mouse across the sidebar does not fling it open.
          hoverTimer.current = setTimeout(() => setHovered(true), 120);
        }}
        onMouseLeave={() => {
          clearTimeout(hoverTimer.current);
          setHovered(false);
        }}
        // Keyboard focus opens it (Tab, "/" or Ctrl+K); a mouse click inside does not hold it open.
        onFocus={(event) => {
          if (event.target.matches(":focus-visible")) setFocused(true);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
        }}
      >
        <div className={cx("flex shrink-0 items-center gap-2 overflow-hidden border-b border-line transition-[height]", compact ? "h-12 justify-center px-1.5" : "h-16 px-4")}>
          {compact ? (
            // The same Dexter India badge as the open sidebar, sized to the narrow rail.
            <img src="/dexter-logo.png" alt="Dexter India" className="h-auto w-14 shrink-0 object-contain" title={label} />
          ) : (
            <>
              <img src="/dexter-logo.png" alt="Dexter India" className="h-11 w-auto shrink-0 object-contain" title={label} />
            </>
          )}
          <button type="button" className="ml-auto rounded-md p-1 text-muted hover:bg-sunken lg:hidden" onClick={() => setOpen(false)} aria-label="Close navigation">
            <Icon name="x" size={16} />
          </button>
          <button
            type="button"
            className={cx("ml-auto hidden shrink-0 rounded-md p-1 text-muted hover:bg-sunken hover:text-ink lg:block", compact && "lg:hidden")}
            onClick={toggleCollapsed}
            aria-label={collapsed ? "Keep the sidebar open" : "Collapse the sidebar"}
            title={collapsed ? "Keep open" : "Collapse"}
          >
            <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={15} />
          </button>
        </div>
        <div className="shrink-0 px-2 pt-2.5">
          <label className="relative block">
            <span className="sr-only">Search the menu</span>
            <Icon name="search" size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-subtle" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && firstMatch) {
                  event.preventDefault();
                  navigate(firstMatch.to);
                } else if (event.key === "Escape") {
                  setQuery("");
                  event.currentTarget.blur();
                }
              }}
              placeholder={compact ? "" : "Search menu"}
              aria-describedby="menu-search-hint"
              // Collapsed, the box disappears and only the search icon shows.
              className={cx(
                "h-8 w-full rounded-md border pr-8 pl-8 text-[13px] text-ink placeholder:text-subtle focus:border-brand-500 focus:bg-paper focus:outline-none focus:ring-2 focus:ring-brand-100 [&::-webkit-search-cancel-button]:hidden",
                compact ? "cursor-pointer border-transparent bg-transparent hover:bg-sunken" : "border-line bg-canvas",
              )}
            />
            {query ? (
              <button type="button" className="absolute top-1/2 right-1 -translate-y-1/2 rounded p-1 text-subtle hover:bg-sunken hover:text-ink" onClick={() => { setQuery(""); searchRef.current?.focus(); }} aria-label="Clear menu search">
                <Icon name="x" size={12} />
              </button>
            ) : compact ? null : (
              <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded border border-line px-1 text-[10px] leading-4 text-subtle">/</kbd>
            )}
          </label>
          <p id="menu-search-hint" className="sr-only">Type to filter the menu. Enter opens the first match, Escape clears.</p>
        </div>
        {/* No scrollbar while collapsed: it would crowd the icon strip, and hovering opens the full menu. */}
        <nav className={cx("min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 py-3", compact ? "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "scrollbar-thin")}>
          {query.trim() && !shown.length ? (
            <p className="px-2 py-2 text-[13px] text-muted">Nothing in the menu matches “{query.trim()}”.</p>
          ) : null}
          {/* Not searching: one link per group, which opens the group's page of boxes (Overview opens the Dashboard). */}
          {!searching ? (
            <ul className="space-y-0.5">
              {shown.map((section) => {
                const active = activeGroup?.title === section.title;
                const badge = section.links.reduce((sum, link) => sum + (link.badge || 0), 0);
                return (
                  <li key={section.title}>
                    <Link
                      to={hubPath(section)}
                      aria-label={compact ? section.title : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "group relative flex items-center gap-2.5 rounded-md px-2 py-[7px] text-[13.5px] whitespace-nowrap transition",
                        active ? "bg-brand-50 font-medium text-brand-700" : "text-ink-soft hover:bg-sunken hover:text-ink",
                      )}
                    >
                      {/* The group's coloured icon stays visible in the collapsed sidebar; its name fades out. */}
                      <span className={cx("grid h-6 w-6 shrink-0 place-items-center rounded-md text-white shadow-sm", section.tile || "bg-slate-500")}>
                        <Icon name={section.icon || "layers"} size={14} />
                      </span>
                      <span className={cx("flex-1 transition-opacity", compact && "opacity-0")}>{section.title}</span>
                      {badge ? (
                        <span className={cx("ml-auto min-w-4 rounded-full bg-brand-red px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums", compact && "absolute left-6 -mt-4 ml-0")}>
                          {badge > 99 ? "99+" : badge}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
          {/* Searching: the matching pages, under their group names. */}
          {searching ? shown.map((section) => {
            return (
            <div key={section.title} className="mt-2 border-t border-line pt-2 first:mt-0 first:border-t-0 first:pt-0">
              <p className="flex w-full items-center gap-2 px-2.5 py-1 text-[12px] leading-4 font-semibold whitespace-nowrap text-ink">
                <span className={cx("grid h-5 w-5 shrink-0 place-items-center rounded-md text-white shadow-sm", section.tile || "bg-slate-500")}>
                  <Icon name={section.icon || "layers"} size={12} />
                </span>
                <span className={cx("flex-1 transition-opacity", compact && "opacity-0")}>{section.title}</span>
              </p>
              <ul className="mt-1 space-y-0.5">
                {section.links.map((link) => (
                  <li key={link.to}>
                    <NavLink
                      to={link.to}
                      end={link.end}
                      aria-label={compact ? link.label : undefined}
                      className={({ isActive }) => cx(
                        "group relative flex items-center gap-2 rounded-md px-3 py-1.5 text-[13px] whitespace-nowrap transition",
                        isActive ? "bg-brand-50 font-medium text-brand-700" : "font-normal text-muted hover:bg-sunken hover:text-ink",
                        link === firstMatch && !isActive && "bg-sunken text-ink",
                      )}
                    >
                      {({ isActive }) => (
                        <>
                          <Icon name={link.icon} size={15} className={cx("shrink-0", isActive ? "text-brand-600" : "text-subtle group-hover:text-ink-soft")} />
                          <span className={cx("transition-opacity", compact && "opacity-0")}>{link.label}</span>
                          {link.badge ? (
                            <span className={cx("ml-auto min-w-4 rounded-full bg-brand-red px-1 text-center text-[10px] leading-4 font-semibold text-white tabular-nums", compact && "absolute left-7 -mt-4 ml-0")}>
                              {link.badge > 99 ? "99+" : link.badge}
                            </span>
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
            );
          }) : null}
        </nav>
        <div className="shrink-0 border-t border-line p-2">
          <UserMenu compact={compact} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line bg-paper/90 px-3 backdrop-blur sm:px-5 lg:hidden">
          <button type="button" className="-ml-1 rounded-md p-1.5 text-ink-soft hover:bg-sunken" onClick={() => setOpen(true)} aria-label="Open navigation">
            <Icon name="menu" size={18} />
          </button>
          <div className="flex items-center gap-2">
            <img src="/dexter-logo.png" alt="Dexter India" className="h-8 w-auto object-contain" />
          </div>
        </header>
        <main ref={mainRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-7xl min-w-0 flex-col px-4 py-4 sm:px-5 lg:px-6 lg:py-5 has-[[data-fill]]:h-full">
            {/* Pages marked data-fill size to the viewport so only their table scrolls. */}
            <PageTrailContext.Provider value={trail}>{children}</PageTrailContext.Provider>
          </div>
        </main>
      </div>
    </div>
  );
}

