import { Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { getSession, isNetworkLogin, patchSession, sessionSnapshot, signOut, subscribeSession } from '@/lib/auth'
import { ApiError, apiEnabled, get, onSessionEnded, post } from '@/lib/api'
import { applyServerRights, can, rbacChanged, usePerms, useRole, type ServerRights } from '@/lib/rbac'
import { Card, EmptyState, ErrorState, Loading } from '@/ds/ui'
import { policyStore, usePolicy } from '@/data/security'
import { sessionFromUser, type ApiUser } from '@/pages/auth/apiFlow'
import { toast } from '@/lib/toast'
import { DeskFrame } from './DeskFrame'
import { PageBoundary } from './PageBoundary'
import { filterNav, pageGate } from './access'
import { ReportLinks } from '@/lib/reportAddress'
import { isFormPath, isReportView } from '@/lib/reportView'
import { accessFailed, engineActive } from '@/lib/access'
import { opsMeLoader } from '@/modules/operations/eod/access'
import { opsMeStore, usePermState } from '@/modules/operations/intel/opsPerms'
import { NAV } from './nav'
import { ShowingSwitch, TIER_SHORT, WorkingFor } from './ShowingSwitch'
import { HeaderExtraContext } from '@/lib/headerExtra'
import { NavGroupsContext } from './navContext'
import { refreshUnread, useUnread } from '@/lib/unread'
import { clearAccessMe, loadAccessMe, useAccessMe } from '@/modules/admin/access/api'

/** Security policy watermark (user + time). Kept from the current app, drawn much lighter so it doesn't fight the content. */
function Watermark({ text }: { text: string }) {
  const svg = encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='380' height='220'><text x='0' y='130' transform='rotate(-24 0 130)' fill='rgba(15,23,42,0.035)' font-family='Inter,Arial' font-size='12' font-weight='500'>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`,
  )
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[60]" style={{ backgroundImage: `url("data:image/svg+xml,${svg}")` }} />
  )
}

const stamp = () =>
  new Date().toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

export function AppShell() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const role = useRole()
  const policy = usePolicy()
  useSyncExternalStore(subscribeSession, sessionSnapshot) // re-render on sign-in / user switch
  const session = getSession()
  const who = session?.userId ?? session?.email ?? session?.name ?? ''
  const [, bump] = useState(0)
  const [now, setNow] = useState(stamp)
  const unread = useUnread()

  // Unread count for the Notifications badge, refreshed every minute.
  useEffect(() => {
    if (!session) return
    refreshUnread()
    const t = setInterval(refreshUnread, 60_000)
    return () => clearInterval(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh profile + effective rights from the server; leave when the server ends the session.
  useEffect(() => {
    if (!apiEnabled || !session) return
    const off = onSessionEnded((code) => {
      signOut()
      navigate('/login', { replace: true, state: { reason: code } })
    })
    get<{
      user: ApiUser
      rights: ServerRights
      session?: { sessionId: string; idleTimeoutMinutes?: number } | null
      watermark?: string | null
    }>('/auth/me')
      .then((me) => {
        patchSession({
          ...sessionFromUser(me.user),
          sessionId: me.session?.sessionId,
          idleTimeoutMinutes: me.session?.idleTimeoutMinutes,
          watermark: me.watermark ?? null,
        })
        applyServerRights(me.rights)
        if (me.session?.idleTimeoutMinutes) policyStore.set((p) => ({ ...p, sessionIdleMinutes: me.session!.idleTimeoutMinutes! }))
        rbacChanged()
        bump((n) => n + 1)
        void import('@/data/network').then((m) => m.startMasterData(who, me.user.role))
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status !== 401) toast(e.message || 'Could not load your profile.', 'error')
      })
    return () => {
      off()
    }
  }, [who]) // eslint-disable-line react-hooks/exhaustive-deps — re-load profile + rights when a different user signs in

  // Sign out after the policy's idle time; while active, a heartbeat keeps the server idle timer alive.
  useEffect(() => {
    if (!session) return
    let last = Date.now()
    let lastBeat = Date.now()
    const touch = () => (last = Date.now())
    const evs = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    const t = setInterval(() => {
      setNow(stamp())
      if (Date.now() - last > policy.sessionIdleMinutes * 60_000) {
        signOut()
        navigate('/login', { replace: true, state: { reason: 'IDLE_TIMEOUT' } })
        return
      }
      if (apiEnabled && last > lastBeat && Date.now() - lastBeat > 60_000) {
        lastBeat = Date.now()
        post('/auth/heartbeat').catch(() => undefined)
      }
    }, 15_000)
    return () => {
      clearInterval(t)
      evs.forEach((e) => window.removeEventListener(e, touch))
    }
  }, [policy.sessionIdleMinutes]) // eslint-disable-line react-hooks/exhaustive-deps

  // Operations permissions arrive from the server after sign-in; re-filter the menu when they do.
  const opsAccess = opsMeLoader.use()
  const opsMe = opsMeStore.use()
  const perms = usePermState()
  const rolePerms = usePerms() // changes when the server rights (module rights included) arrive
  // Unified access (GET /access/me, RBAC phase 4): menus, tiles, pages and buttons follow the Super Admin's permissions
  // when the server engine is 'new' (lib/access). Reloaded on sign-in, user switch and role change; cleared on sign-out.
  const accessMe = useAccessMe()
  useEffect(() => {
    if (!apiEnabled) return
    if (session) loadAccessMe(true)
    else clearAccessMe()
  }, [session?.userId, role]) // eslint-disable-line react-hooks/exhaustive-deps
  // Only the links this user can open — one filter (shell/access filterNav) shared with Access control › View as.
  const groups = useMemo(
    () =>
      filterNav(NAV, role).map((g) => ({
        ...g,
        links: g.links.map((l) => (l.to === '/communication-hub/notifications' ? { ...l, badge: unread } : l)),
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [role, unread, opsAccess, opsMe, perms, rolePerms, accessMe],
  )

  // Group pages (/section/…) list only the boxes this role can open, so they are never blocked themselves.
  const enforced = !!accessMe && !!engineActive(role)
  const blocked = pathname === '/' || pathname.startsWith('/section/') ? null : pageGate(pathname, role)
  if (!session) return <Navigate to="/login" replace />
  // SMF / MF / franchise: which boxes are open is known only from the server, so the menu waits for it.
  const org = accessMe?.organisation
  if (isNetworkLogin(session) && !org)
    return accessFailed() || accessMe ? (
      <div className="grid min-h-screen place-items-center bg-canvas p-4">
        <Card>
          <ErrorState
            message="Your organisation could not be opened. Check the connection, or ask Dexter."
            onRetry={() => loadAccessMe(true)}
          />
        </Card>
      </div>
    ) : (
      <Loading />
    )
  const label = org ? `${TIER_SHORT[org.tier] ?? 'Franchise'} · ${org.name}` : 'Operations console'
  const mark = session.watermark ?? (policy.watermarkEnabled ? `${session.name} · ${session.email ?? session.userId ?? ''}` : null)
  return (
    <>
      <NavGroupsContext.Provider value={groups}>
        <DeskFrame label={label} groups={groups}>
          {/* Same access rules and copy protection as the current app. */}
          <div className={can('Copy', role) ? 'contents' : 'contents select-none'}>
            {isReportView() && isFormPath(pathname) ? (
              <Card>
                <EmptyState
                  icon="eye"
                  title="Reports are view-only"
                  description="Open this register from its own section to add or edit a record."
                />
              </Card>
            ) : blocked ? (
              <Card>
                <EmptyState icon="lock" title="Not available for your role" description={blocked} />
              </Card>
            ) : (
              // Remounted when the deciding engine changes (legacy ↔ Super Admin permissions), so every button check on
              // the page re-reads the rules; in legacy mode (default) the key never changes.
              // Suspense sits outside the key: the menu shows at once, and the old page stays until the next one is ready.
              <Suspense fallback={<Loading />}>
                <PageBoundary key={`${pathname}|${enforced ? 'new' : 'legacy'}|${isReportView() ? 'report' : ''}`}>
                  <HeaderExtraContext.Provider value={org ? <ShowingSwitch /> : null}>
                    <ReportLinks>
                      <WorkingFor />
                      <Outlet />
                    </ReportLinks>
                  </HeaderExtraContext.Provider>
                </PageBoundary>
              </Suspense>
            )}
          </div>
        </DeskFrame>
      </NavGroupsContext.Provider>
      {mark ? <Watermark text={`${mark} · ${now}`} /> : null}
    </>
  )
}
