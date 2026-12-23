// v2 franchise app shell: top bar, screen, bottom tabs. Same session, data and API as the v1 app
// (./data/*); only the screens and the way you move around are new.
// In the browser it is drawn inside a phone frame on wide screens; in the Android build (VITE_APP_SHELL=mobile)
// and on real phones it is full screen.
import { Suspense, lazy, useEffect, useState } from 'react'
import { ArrowLeft, Bell, Megaphone, Search } from 'lucide-react'
import { syncFranchiseContext, useMobileUser } from './data/mobileSession'
import { useFranchiseBroadcasts, useMobileAlerts } from './data/mobileFeeds'
import { nativeApp } from './data/nativeApp'
import { syncMySites } from './syncSites'
import { MobileNavProvider, SCREENS, TABS, useMobileNav, useScreenAccess, type TabId } from './nav'
import { clearAccessMe, loadAccessMe } from '@/lib/access'
import { FRAME_ID, MButton, MSkeleton, cx } from './ui'
import { ScreenBoundary } from './ScreenBoundary'
import { Splash } from './Splash'
import { ShowingBar } from './Showing'
import { ChargebackAlert } from './ChargebackAlert'

const Login = lazy(() => import('./screens/Login'))

/** Phone-sized frame on desktop browsers; full screen on phones and in the Android app. */
function Frame({ children }: { children: React.ReactNode }) {
  if (nativeApp)
    return (
      <div
        id={FRAME_ID}
        className="relative flex h-[100dvh] flex-col bg-[#f2f7fe] pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        {children}
      </div>
    )
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-gradient-to-br from-[#061d52] via-[#0c3e98] to-[#1453ca] sm:p-6">
      <div
        id={FRAME_ID}
        className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#f2f7fe] sm:h-[860px] sm:max-h-[calc(100dvh-48px)] sm:w-[400px] sm:rounded-[44px] sm:border-[10px] sm:border-[#0b1020] sm:shadow-[0_30px_80px_rgba(0,0,0,0.55)]"
      >
        {children}
      </div>
    </div>
  )
}

function Avatar({ name }: { name: string }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  return (
    <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-[#1453ca] to-[#0066ff] text-[13px] font-bold text-white shadow-sm">
      {initials}
    </span>
  )
}

function TopBar({ name }: { name: string }) {
  // Alerts load the CBR / cash / complaint feeds, so this hook only runs once someone is signed in.
  const { unread } = useMobileAlerts()
  const { screen, go, back } = useMobileNav()
  const meta = SCREENS[screen]
  const isTab = TABS.includes(screen as TabId)
  return (
    <header className="relative z-20 flex h-14 shrink-0 items-center gap-1 border-b border-slate-200/70 bg-white/95 px-2 backdrop-blur">
      {isTab ? (
        <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-2">
          <img src="/dexter-logo.png" alt="Dexter India" className="h-8 w-auto object-contain" />
          {screen !== 'home' ? <span className="truncate text-[16px] font-bold text-slate-900">{meta.title}</span> : null}
        </div>
      ) : (
        <>
          <button
            type="button"
            onClick={back}
            aria-label="Back"
            className="grid h-11 w-11 place-items-center rounded-full text-slate-700 active:bg-slate-100"
          >
            <ArrowLeft size={22} />
          </button>
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold text-slate-900">{meta.title}</h1>
        </>
      )}
      {/* Global search (UAT 04.12.2026): any module, page or feature by name -> the searchable services list. */}
      <button
        type="button"
        onClick={() => go('more', { search: 1 })}
        aria-label="Search modules and features"
        className="grid h-11 w-11 place-items-center rounded-full text-slate-600 active:bg-slate-100"
      >
        <Search size={21} />
      </button>
      <button
        type="button"
        onClick={() => go('alerts')}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        className="relative grid h-11 w-11 place-items-center rounded-full text-slate-600 active:bg-slate-100"
      >
        <Bell size={21} />
        {unread ? (
          <span className="absolute top-1.5 right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      <button
        type="button"
        onClick={() => go('profile')}
        aria-label="My profile"
        className="grid h-11 w-11 place-items-center rounded-full active:bg-slate-100"
      >
        <Avatar name={name} />
      </button>
    </header>
  )
}

function BottomTabs() {
  const { screen, go } = useMobileNav()
  const allowed = useScreenAccess()
  const tabs = TABS.filter(allowed)
  const lit = SCREENS[screen].tab
  return (
    <nav
      aria-label="Main"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      className="relative z-20 grid shrink-0 border-t border-slate-200/70 bg-white/95 px-1 pt-1 pb-[max(4px,env(safe-area-inset-bottom))] backdrop-blur"
    >
      {tabs.map((t) => {
        const m = SCREENS[t]
        const on = lit === t
        return (
          <button
            key={t}
            type="button"
            onClick={() => go(t)}
            aria-current={on ? 'page' : undefined}
            className="flex h-14 flex-col items-center justify-center gap-0.5"
          >
            <span
              className={cx(
                'grid h-8 w-14 place-items-center rounded-full transition',
                on ? 'bg-[#e8f2fc] text-[#1453ca]' : 'text-slate-500',
              )}
            >
              <m.icon size={21} strokeWidth={on ? 2.4 : 1.9} />
            </span>
            <span className={cx('text-[11px]', on ? 'font-bold text-[#1453ca]' : 'font-medium text-slate-500')}>{m.short ?? m.title}</span>
          </button>
        )
      })}
    </nav>
  )
}

/** Latest unacknowledged Critical / Urgent circular: must be read and acknowledged once after sign-in. */
function UrgentCircular() {
  const { list, acks, acknowledge } = useFranchiseBroadcasts()
  const urgent = list.find((b) => b.ackRequired && (b.priority === 'Critical' || b.priority === 'Urgent') && !acks[b.id])
  const [ok, setOk] = useState(false)
  const [hidden, setHidden] = useState<string | null>(null)
  if (!urgent || hidden === urgent.id) return null
  return (
    <div
      className="absolute inset-0 z-50 flex items-end bg-slate-900/60 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="urgent-title"
    >
      <div className="w-full animate-sheet-up rounded-3xl bg-white p-5 shadow-2xl">
        <span
          className={cx(
            'grid h-12 w-12 place-items-center rounded-2xl',
            urgent.priority === 'Critical' ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600',
          )}
        >
          <Megaphone size={24} />
        </span>
        <p className="mt-3 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
          {urgent.priority} · {urgent.type} · {urgent.date}
        </p>
        <h2 id="urgent-title" className="mt-1 text-[18px] leading-snug font-bold text-slate-900">
          {urgent.title}
        </h2>
        <p className="mt-2 max-h-48 overflow-y-auto text-[14px] leading-relaxed whitespace-pre-line text-slate-600">{urgent.message}</p>
        <label className="mt-4 flex min-h-11 items-center gap-3 rounded-xl bg-slate-50 px-3 text-[14px] font-semibold text-slate-800">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="h-5 w-5 rounded accent-[#1453ca]" />I
          have read and understood this
        </label>
        <MButton
          block
          className="mt-3"
          disabled={!ok}
          onClick={() => {
            acknowledge(urgent.id)
            setHidden(urgent.id)
            setOk(false)
          }}
        >
          Acknowledge and continue
        </MButton>
      </div>
    </div>
  )
}

function Body() {
  const { screen, go } = useMobileNav()
  const allowed = useScreenAccess()
  const Screen = SCREENS[screen].load
  // Each screen starts at the top.
  useEffect(() => {
    document.getElementById('m-scroll')?.scrollTo({ top: 0 })
  }, [screen])
  return (
    <div id="m-scroll" className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-width:none]">
      <Suspense
        fallback={
          <div className="p-4">
            <MSkeleton rows={4} />
          </div>
        }
      >
        <ScreenBoundary key={screen} onHome={() => go('home')}>
          {allowed(screen) ? (
            <Screen />
          ) : (
            <div className="p-6 text-center text-[14px] text-slate-600">
              <p className="font-semibold text-slate-900">Not available for your account</p>
              <p className="mt-1">This service is not in your permissions. Please contact Dexter if you need it.</p>
              <MButton variant="ghost" size="md" onClick={() => go('home')}>
                Go to Home
              </MButton>
            </div>
          )}
        </ScreenBoundary>
      </Suspense>
    </div>
  )
}

/**
 * Sign-in screen: when the phone keyboard opens (the window shrinks, AndroidManifest adjustResize), scroll so the
 * focused field and the form's main button sit just above the keyboard instead of behind it.
 */
function revealFocused() {
  const el = document.activeElement as HTMLElement | null
  if (!el || !/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return
  const main = el.closest('form')?.querySelector<HTMLElement>('button[type=submit]')
  ;(main ?? el).scrollIntoView({ block: main ? 'end' : 'center', behavior: 'smooth' })
}
function useKeyboardReveal(active: boolean) {
  useEffect(() => {
    if (!active) return
    const onResize = () => window.setTimeout(revealFocused, 50)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
    }
  }, [active])
}

export default function MobileApp() {
  const user = useMobileUser()
  useEffect(() => {
    syncFranchiseContext(user)
  }, [user])
  // Bring this franchise's site facts in from the API (GET /my/sites, see syncSites.ts). Without it the site list
  // stays on the built-in demo data, so machine types (CRM / NCR / Perto) and ATMs can differ from the backend.
  const signedIn = !!user && !user.isPreview
  useEffect(() => {
    if (signedIn) syncMySites().catch(() => undefined)
  }, [signedIn])
  // RBAC phase 4: the franchise app follows the same effective permissions (GET /access/me) as the web menu.
  useEffect(() => {
    if (signedIn) loadAccessMe(true)
    else clearAccessMe()
  }, [signedIn, user?.name])
  useKeyboardReveal(!user)
  const allowed = useScreenAccess()
  // TODO(push): register the FCM token after sign-in — POST /my/devices/push-token (same as the v1 app).
  return (
    <Frame>
      <MobileNavProvider>
        {user ? (
          <>
            <TopBar name={user.name} />
            <ShowingBar />
            <Body />
            <BottomTabs />
            {/* charge-back evidence pop-up + vibration: on app open and every 3 h while a case awaits the franchise */}
            {allowed('chargeback') ? <ChargebackAlert /> : null}
            <UrgentCircular />
          </>
        ) : (
          <div className="relative min-h-0 flex-1 overflow-y-auto" onFocus={() => window.setTimeout(revealFocused, 400)}>
            <Suspense fallback={nativeApp ? <Splash /> : null}>
              <Login />
            </Suspense>
          </div>
        )}
      </MobileNavProvider>
    </Frame>
  )
}
