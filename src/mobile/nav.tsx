// Screens of the v2 franchise app and how to move between them.
// Every screen has its own URL (/mobile/<id>), so the phone's Back button and links work, and a screen's inner
// views (a record, a form step) live in the query string (?view=…&id=…) for the same reason.
import { createContext, lazy, useCallback, useContext, useMemo, type ComponentType, type LazyExoticComponent } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Home,
  MapPin,
  Layers,
  IndianRupee,
  LayoutGrid,
  Landmark,
  Scale,
  AlertTriangle,
  Calculator,
  CalendarDays,
  CreditCard,
  RotateCcw,
  ArrowLeftRight,
  Headphones,
  Megaphone,
  Bell,
  UploadCloud,
  Download,
  UserRound,
  ClipboardCheck,
  Wallet,
  FileText,
  ShieldCheck,
  HandCoins,
  TrendingUp,
  ScrollText,
  Database,
  Route,
  Network,
  Users,
} from 'lucide-react'
import type { Tone } from './ui'
import { useAccess, type Legacy } from '@/lib/access'
import { getShowing } from '@/lib/panel'

export type ScreenId =
  | 'home'
  | 'sites'
  | 'journey'
  | 'operations'
  | 'payout'
  | 'more'
  | 'accounts'
  | 'legal'
  | 'complaints'
  | 'cbr'
  | 'eod'
  | 'chargeback'
  | 'failed-txns'
  | 'transactions'
  | 'contact'
  | 'broadcasts'
  | 'alerts'
  | 'uploads'
  | 'downloads'
  | 'profile'
  | 'indent-confirmation'
  | 'cash-balance'
  | 'terms'
  | 'privacy'
  | 'alf'
  | 'sf-forecast'
  | 'rp-rolls'
  | 'dms'
  | 'network'
  | 'team'

export type TabId = 'home' | 'sites' | 'operations' | 'payout' | 'more'
type Ic = ComponentType<{ size?: number; className?: string; strokeWidth?: number }>
export type ScreenMeta = {
  title: string
  short?: string
  icon: Ic
  tone: Tone
  tab: TabId
  keywords?: string
  load: LazyExoticComponent<ComponentType>
}

const L = (f: () => Promise<{ default: ComponentType }>) => lazy(f)

/** `tab` = which bottom tab is lit while the screen is open. Screens that are tabs themselves have tab === id. */
export const SCREENS: Record<ScreenId, ScreenMeta> = {
  network: {
    title: 'My network',
    icon: Network,
    tone: 'violet',
    tab: 'more',
    keywords: 'members master franchise franchises showing',
    load: L(() => import('./screens/Network')),
  },
  team: {
    title: 'My team',
    icon: Users,
    tone: 'indigo',
    tab: 'more',
    keywords: 'person login role staff password',
    load: L(() => import('./screens/Team')),
  },
  home: { title: 'Home', icon: Home, tone: 'brand', tab: 'home', load: L(() => import('./screens/Home')) },
  sites: {
    title: 'My sites',
    icon: MapPin,
    tone: 'violet',
    tab: 'sites',
    keywords: 'project site status installation',
    load: L(() => import('./screens/Sites')),
  },
  journey: {
    title: 'Site journey',
    icon: Route,
    tone: 'brand',
    tab: 'sites',
    keywords: 'progress steps timeline registration kyc loi installation apna app handover',
    load: L(() => import('./screens/Journey')),
  },
  operations: {
    title: 'ATM operations',
    short: 'Operations',
    icon: Layers,
    tone: 'teal',
    tab: 'more',
    keywords: 'cash cbr eod indent balance',
    load: L(() => import('./screens/Operations')),
  },
  payout: {
    title: 'Payout & earnings',
    short: 'Payout',
    icon: IndianRupee,
    tone: 'emerald',
    tab: 'payout',
    keywords: 'commission earnings tds statement',
    load: L(() => import('./screens/Payout')),
  },
  more: { title: 'All services', short: 'More', icon: LayoutGrid, tone: 'slate', tab: 'more', load: L(() => import('./screens/More')) },

  accounts: {
    title: 'Accounts',
    icon: Landmark,
    tone: 'brand',
    tab: 'more',
    keywords:
      'bank gst sd security deposit clf cash loading fund ledger invoice settlement payout account wla statement tds letters dynamic limit refund',
    load: L(() => import('./screens/Accounts')),
  },
  legal: {
    title: 'Legal documents',
    short: 'Legal',
    icon: Scale,
    tone: 'rose',
    tab: 'more',
    keywords: 'agreement loi affidavit kyc pvc police verification cheque security notice courier docket',
    load: L(() => import('./screens/Legal')),
  },
  complaints: {
    title: 'Complaints',
    icon: AlertTriangle,
    tone: 'rose',
    tab: 'more',
    keywords: 'raise ticket issue docket problem flm engineer',
    load: L(() => import('./screens/Complaints')),
  },
  cbr: {
    title: 'CBR cash loading',
    short: 'CBR',
    icon: Calculator,
    tone: 'teal',
    tab: 'more',
    keywords: 'cash balancing report loading',
    load: L(() => import('./screens/Cbr')),
  },
  eod: {
    title: 'EOD closing',
    short: 'EOD',
    icon: CalendarDays,
    tone: 'sky',
    tab: 'more',
    keywords: 'end of day closing',
    load: L(() => import('./screens/Eod')),
  },
  chargeback: {
    title: 'Charge-back disputes',
    short: 'Charge-back',
    icon: CreditCard,
    tone: 'amber',
    tab: 'more',
    keywords: 'dispute chargeback',
    load: L(() => import('./screens/Chargeback')),
  },
  'failed-txns': {
    title: 'Failed transactions',
    short: 'Failed txns',
    icon: RotateCcw,
    tone: 'orange',
    tab: 'more',
    keywords: 'reversal failed',
    load: L(() => import('./screens/FailedTxns')),
  },
  transactions: {
    title: 'Transactions',
    icon: ArrowLeftRight,
    tone: 'indigo',
    tab: 'more',
    keywords: 'txn withdrawals',
    load: L(() => import('./screens/Transactions')),
  },
  contact: {
    title: 'Help desk',
    icon: Headphones,
    tone: 'sky',
    tab: 'more',
    keywords: 'contact support call',
    load: L(() => import('./screens/Contact')),
  },
  broadcasts: {
    title: 'Circulars',
    icon: Megaphone,
    tone: 'violet',
    tab: 'more',
    keywords: 'broadcast circular policy holiday',
    load: L(() => import('./screens/Broadcasts')),
  },
  alerts: { title: 'Notifications', icon: Bell, tone: 'amber', tab: 'home', keywords: 'alerts', load: L(() => import('./screens/Alerts')) },
  uploads: {
    title: 'Upload documents',
    short: 'Uploads',
    icon: UploadCloud,
    tone: 'sky',
    tab: 'more',
    keywords: 'photo kyc upload',
    load: L(() => import('./screens/Uploads')),
  },
  downloads: {
    title: 'Downloads',
    icon: Download,
    tone: 'indigo',
    tab: 'more',
    keywords: 'download documents bank mandate site',
    load: L(() => import('./screens/Downloads')),
  },
  profile: {
    title: 'My profile',
    short: 'Profile',
    icon: UserRound,
    tone: 'brand',
    tab: 'home',
    keywords: 'account sign out logout',
    load: L(() => import('./screens/Profile')),
  },
  // client UAT process sheet 14.12.2026: SF cash forecast and RP rolls are done by "Mobile App + CRM Executive"
  // client UAT 16.12.2026: "SF Forecast" renamed "ALF Forecast" (same screen and records)
  'sf-forecast': {
    title: 'ALF Forecast',
    short: 'ALF forecast',
    icon: TrendingUp,
    tone: 'emerald',
    tab: 'more',
    keywords: 'alf self funding sf cash forecast indent required revised morning balance',
    load: L(() => import('./screens/SfForecast')),
  },
  'rp-rolls': {
    title: 'RP rolls',
    icon: ScrollText,
    tone: 'sky',
    tab: 'more',
    keywords: 'receipt paper roll rp request courier dispatch',
    load: L(() => import('./screens/RpRolls')),
  },
  // client UAT 16.12.2026: read-only DMS report of the franchise's own ATMs (same rows as the Franchisee ATM Report e-mail)
  dms: {
    title: 'DMS report',
    icon: Database,
    tone: 'indigo',
    tab: 'more',
    keywords: 'dms dispense icd deposit dispute refund indent withdrawn cash balance 11 pm monthly report',
    load: L(() => import('./screens/DmsReport')),
  },
  'indent-confirmation': {
    title: 'Indent confirmation',
    short: 'Indent',
    icon: ClipboardCheck,
    tone: 'teal',
    tab: 'more',
    keywords: 'cash indent',
    load: L(() => import('./screens/IndentConfirmation')),
  },
  alf: {
    title: 'ALF & indent requests',
    short: 'ALF',
    icon: HandCoins,
    tone: 'emerald',
    tab: 'more',
    keywords: 'alf additional loading funds request indent withdrawal',
    load: L(() => import('./screens/Alf')),
  },
  'cash-balance': {
    title: 'Cash balance',
    icon: Wallet,
    tone: 'emerald',
    tab: 'more',
    keywords: 'cash balance atm',
    load: L(() => import('./screens/CashBalance')),
  },
  terms: { title: 'Terms of use', icon: FileText, tone: 'slate', tab: 'more', load: L(() => import('./screens/Terms')) },
  privacy: { title: 'Privacy policy', icon: ShieldCheck, tone: 'slate', tab: 'more', load: L(() => import('./screens/Privacy')) },
}

/**
 * RBAC phase 4: screens governed by catalogue key(s) on the franchise-app panel. Shown when the user has View or
 * View Own on one of the keys — only when the Super Admin's permissions decide (engine 'new'); in legacy mode every
 * screen stays open as before (the server still checks each call). A list = any of them: the CBR screen routes a
 * Full-Funding ATM to CBR and a Self-Funding ATM to Cash Loading, the EOD screen holds Routine and Cash Audit EODs.
 * Screens not listed (home, sites, payout, accounts hub, legal, uploads, profile, help, documents, …) are the
 * franchise's own records on self-service endpoints that no catalogue key governs (/my/finance, /my/legal,
 * /my/installations, /payout/self, …); they stay open. Inside Accounts the WLA statements and TDS letters views are
 * gated with ACCOUNTS_ACCESS.
 */
export const SCREEN_ACCESS: Partial<Record<ScreenId, string | string[]>> = {
  cbr: ['ops.cbr', 'ops.cash-loading'],
  eod: ['ops.routine-eod', 'ops.cash-audit-eod'],
  alf: 'ops.alf',
  'indent-confirmation': ['ops.cbr', 'ops.cash-loading'],
  'cash-balance': ['ops.cbr', 'ops.cash-loading'],
  'sf-forecast': 'ops.forecasting',
  'rp-rolls': 'ops.rp-rolls',
  dms: 'ops.dms',
  complaints: 'ops.complaints',
  chargeback: 'ops.chargeback',
  'failed-txns': 'ops.field-dispute',
  transactions: 'ops.txn-data',
}
/** Money and legal papers of a franchise: only its own super admin opens them on the phone. */
const OWN_ONLY: ScreenId[] = ['payout', 'accounts', 'legal', 'uploads', 'downloads']
/** Screens without a key above that a team member, or the SMF / MF of a member, opens only with this right. */
const LIMITED_ACCESS: Partial<Record<ScreenId, string>> = { sites: 'projects.site-master', journey: 'franchise.master' }
/** Accounts inner views governed by an Operations key (the rest of Accounts is /my/finance, always open). */
export const ACCOUNTS_ACCESS: Record<string, string> = { wla: 'ops.wla-statement', tds: 'ops.tds-letter' }
const keysOf = (k: string | string[]) => (Array.isArray(k) ? k : [k])

/** `const allowed = useScreenAccess(); allowed('cbr')` — same useAccess() check as the web menu. */
export function useScreenAccess() {
  const access = useAccess()
  const org = access.perms?.organisation
  // a team member, or an SMF / MF looking at a member: only what the network permissions cover
  const limited = !!getShowing() || (!!org && !org.superAdmin)
  return (id: ScreenId) => {
    if (id === 'network') return !!org?.members
    if (id === 'team') return !!org?.superAdmin
    if (limited && OWN_ONLY.includes(id)) return false
    if (limited && LIMITED_ACCESS[id] && !access.canAny(LIMITED_ACCESS[id], ['View', 'View Own'], false)) return false
    const key = SCREEN_ACCESS[id]
    return !key || keysOf(key).some((k) => access.canAny(k, ['View', 'View Own'], true))
  }
}

/**
 * Action buttons: `const can = useActionAccess(); can('ops.alf', 'Request', true)`. Any of the keys × any of the
 * actions. `legacy` = today's rule, verbatim (the franchise app shows its buttons to every franchise user: `true`);
 * it answers in engine 'legacy' / 'shadow', the Super Admin's grants answer in 'new'.
 */
export function useActionAccess() {
  const access = useAccess()
  return (key: string | string[], actions: string | string[], legacy: Legacy) => {
    const acts = keysOf(actions)
    return keysOf(key).some((k) => access.canAny(k, acts, legacy))
  }
}

// UAT 04.12.2026: bottom bar is Home, My Site, Payout, More; ATM operations moved under More.
export const TABS: TabId[] = ['home', 'sites', 'payout', 'more']
export const isScreen = (x: string): x is ScreenId => x in SCREENS

/** Path of a screen, with optional query params. */
export function screenPath(id: ScreenId, params?: Record<string, string | number | undefined | null>) {
  const base = id === 'home' ? '/mobile' : `/mobile/${id}`
  const q = new URLSearchParams()
  Object.entries(params ?? {}).forEach(([k, v]) => v != null && v !== '' && q.set(k, String(v)))
  const s = q.toString()
  return s ? `${base}?${s}` : base
}

/** Screen id from the current path (unknown paths show Home). */
export function screenOf(pathname: string): ScreenId {
  const seg = pathname.replace(/^\/mobile\/?/, '').split('/')[0]
  return seg && isScreen(seg) ? seg : 'home'
}

type NavApi = {
  screen: ScreenId
  /** Open a screen (pushes history, so Back returns here). */
  go: (id: ScreenId, params?: Record<string, string | number | undefined | null>) => void
  /** Back one step; leaves to Home when there is nothing to go back to inside the app. */
  back: () => void
  /** Read / write this screen's own query params (inner views, filters). `push` adds a history step (for inner views). */
  params: URLSearchParams
  setParams: (next: Record<string, string | number | undefined | null>, opts?: { push?: boolean }) => void
}
const Ctx = createContext<NavApi | null>(null)

export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const { pathname, state } = useLocation()
  const [params, setSp] = useSearchParams()
  const screen = screenOf(pathname)
  const go = useCallback<NavApi['go']>((id, p) => navigate(screenPath(id, p), { state: { inApp: true } }), [navigate])
  const back = useCallback(() => {
    if ((state as { inApp?: boolean } | null)?.inApp) navigate(-1)
    else navigate(screenPath(screen === 'home' ? 'home' : SCREENS[screen].tab), { replace: true })
  }, [navigate, state, screen])
  const setParams = useCallback<NavApi['setParams']>(
    (next, opts) =>
      setSp(
        (prev) => {
          const n = new URLSearchParams(prev)
          Object.entries(next).forEach(([k, v]) => (v == null || v === '' ? n.delete(k) : n.set(k, String(v))))
          return n
        },
        { replace: !opts?.push, state: { inApp: true } },
      ),
    [setSp],
  )
  const api = useMemo(() => ({ screen, go, back, params, setParams }), [screen, go, back, params, setParams])
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>
}

export function useMobileNav(): NavApi {
  const v = useContext(Ctx)
  if (!v) throw new Error('useMobileNav must be used inside the mobile app')
  return v
}

/**
 * Inner view of a screen kept in the URL (?view=…), e.g. a list → record → form. Opening a view pushes a history
 * step, so the phone's Back closes it. `close()` goes back one step.
 */
export function useView<V extends string>(fallback: V) {
  const { params, setParams } = useMobileNav()
  const navigate = useNavigate()
  const { state } = useLocation()
  const view = (params.get('view') as V | null) ?? fallback
  return {
    view,
    id: params.get('id'),
    open: (v: V, id?: string | number) => setParams({ view: v, id: id ?? null }, { push: true }),
    // Opened from inside the app: step back. Opened from a link: just drop the view.
    close: () => ((state as { inApp?: boolean } | null)?.inApp ? navigate(-1) : setParams({ view: null, id: null })),
  }
}
