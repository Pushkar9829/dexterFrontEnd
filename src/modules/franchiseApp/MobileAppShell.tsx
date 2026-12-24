import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Sparkles } from 'lucide-react'

import { DEMO_MOBILE_USERS, type MobileUser } from './data/mobileMockData'
import { resumeSession, signOutFranchise } from './data/franchiseApi'
import { MobileHeader } from './components/MobileHeader'
import { MobileBottomNav, type MobileTab } from './components/MobileBottomNav'
import { MobileDrawer } from './components/MobileDrawer'

// Screens
import { MobileLoginScreen } from './screens/MobileLoginScreen'
import { MobileHomeScreen } from './screens/MobileHomeScreen'
import { MobileMoreScreen } from './screens/MobileMoreScreen'
import { MobileAccountsScreen } from './screens/MobileAccountsScreen'
import { MobileLegalScreen } from './screens/MobileLegalScreen'
import { MobileComplaintsScreen } from './screens/MobileComplaintsScreen'
import { MobileSitesScreen } from './screens/MobileSitesScreen'
import { MobileCbrScreen } from './screens/MobileCbrScreen'
import { MobileEodScreen } from './screens/MobileEodScreen'
import { MobileChargebackScreen } from './screens/MobileChargebackScreen'
import { MobileFailedTxnScreen } from './screens/MobileFailedTxnScreen'
import { MobileTransactionsScreen } from './screens/MobileTransactionsScreen'
import { MobileContactScreen } from './screens/MobileContactScreen'
import { MobileBroadcastsScreen } from './screens/MobileBroadcastsScreen'
import { MobileAlertsScreen } from './screens/MobileAlertsScreen'
import { MobileUploadsScreen } from './screens/MobileUploadsScreen'
import { MobileDownloadsScreen } from './screens/MobileDownloadsScreen'
import { MobilePayoutScreen } from './screens/MobilePayoutScreen'
import { MobileOperationsScreen } from './screens/MobileOperationsScreen'
import { MobileProfileScreen } from './screens/MobileProfileScreen'
import { MobileTermsScreen } from './screens/MobileTermsScreen'
import { MobilePrivacyScreen } from './screens/MobilePrivacyScreen'
import { MobileIndentConfirmationScreen } from './screens/MobileIndentConfirmationScreen'
import { MobileCashBalanceScreen } from './screens/MobileCashBalanceScreen'
import { syncFranchiseContext, useMobileUser } from '@/mobile/data/mobileSession'
import { useFranchiseBroadcasts, useMobileAlerts } from '@/mobile/data/mobileFeeds'
import { nativeApp } from '@/mobile/data/nativeApp'
import { syncMySites } from '@/mobile/syncSites'
import { clearAccessMe, loadAccessMe } from '@/lib/access'

type ScreenId =
  | 'login'
  | 'home'
  | 'sites'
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

export function MobileAppShell() {
  // Session & Persona State
  const [currentUser, setCurrentUser] = useState<MobileUser>(DEMO_MOBILE_USERS.franchise)
  // API: the app opens on Login; a saved franchise session (tokens) goes straight to Home
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false)

  // Navigation State
  const [currentScreen, setCurrentScreen] = useState<ScreenId>('login')
  const [currentTab, setCurrentTab] = useState<MobileTab>('home')
  const [screenHistory, setScreenHistory] = useState<ScreenId[]>(['home'])
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  // Device Frame Mode
  const useDeviceFrame = true

  // Search in header
  const [headerSearch, setHeaderSearch] = useState('')

  // Urgent Popup Notification (Section 15 in PDF)
  const [showPopupNotification, setShowPopupNotification] = useState(false)

  useEffect(() => {
    let live = true
    void resumeSession().then((u) => {
      if (!live || !u) return
      setCurrentUser(u)
      setIsAuthenticated(true)
      setCurrentScreen('home')
      setCurrentTab('home')
    })
    return () => {
      live = false
    }
  }, [])

  // Same start-up as the /mobile app: the shared stores (sites, CBR, EOD, legal, finance) are scoped to this franchise.
  const session = useMobileUser()
  useEffect(() => {
    syncFranchiseContext(session)
  }, [session])
  useEffect(() => {
    if (!isAuthenticated) return clearAccessMe()
    syncMySites().catch(() => undefined)
    loadAccessMe(true)
  }, [isAuthenticated])

  // Signed out elsewhere (session ended, another device): back to the login screen
  useEffect(() => {
    if (session || !isAuthenticated) return
    setIsAuthenticated(false)
    setCurrentScreen('login')
  }, [session, isAuthenticated])

  // The phone's own Back button goes one screen back instead of closing the app
  const pushed = useRef(0)
  const goBack = useRef(() => {})
  useEffect(() => {
    const onPop = () => {
      pushed.current = Math.max(0, pushed.current - 1)
      goBack.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Handle Role Switching: the role comes from the login, so another role needs its own login
  const handleRoleChange = (roleKey: 'franchise' | 'team_leader' | 'admin') => {
    if (roleKey !== currentUser.role)
      alert('You are signed in as a franchise partner. Log out and sign in with that login to change the role.')
  }

  // Navigation handler
  const navigateTo = (screen: ScreenId) => {
    setScreenHistory((prev) => [...prev, currentScreen])
    window.history.pushState(window.history.state, '')
    pushed.current += 1
    setCurrentScreen(screen)

    // Map screen to tab
    if (screen === 'home') setCurrentTab('home')
    else if (screen === 'sites') setCurrentTab('sites')
    else if (screen === 'operations') setCurrentTab('operations')
    else if (screen === 'payout') setCurrentTab('payout')
    else if (screen === 'more') setCurrentTab('more')
  }

  // Back button handler
  const handleBack = () => (pushed.current > 0 ? window.history.back() : showPrevious())
  const showPrevious = () => {
    if (screenHistory.length > 0) {
      const prev = screenHistory[screenHistory.length - 1]
      setScreenHistory((prevHist) => prevHist.slice(0, -1))
      setCurrentScreen(prev)
      if (prev === 'home') setCurrentTab('home')
      else if (prev === 'sites') setCurrentTab('sites')
      else if (prev === 'operations') setCurrentTab('operations')
      else if (prev === 'payout') setCurrentTab('payout')
      else if (prev === 'more') setCurrentTab('more')
    } else {
      setCurrentScreen('home')
      setCurrentTab('home')
    }
  }

  useEffect(() => {
    goBack.current = () => isAuthenticated && showPrevious()
  })

  // Bottom Nav Tab Click
  const handleTabChange = (tab: MobileTab) => {
    setCurrentTab(tab)
    setCurrentScreen(tab as ScreenId)
  }

  // Login handler
  const handleLoginSuccess = (user: MobileUser) => {
    setCurrentUser(user)
    setIsAuthenticated(true)
    setCurrentScreen('home')
    setCurrentTab('home')
    setShowPopupNotification(true)
  }

  // Logout handler
  const handleLogout = () => {
    signOutFranchise() // POST /auth/logout + clears the tokens
    setIsAuthenticated(false)
    setCurrentScreen('login')
  }

  // Determine header properties
  const isTopLevelTab = ['home', 'more', 'operations', 'payout'].includes(currentScreen)
  const showBack = !isTopLevelTab && currentScreen !== 'login'

  const screenTitles: Partial<Record<ScreenId, string>> = {
    home: undefined,
    sites: 'Project / Site Status',
    operations: 'ATM Operations',
    payout: 'Payout & Earnings',
    more: 'All Modules',
    accounts: 'Accounts Hub',
    legal: 'Legal Documents',
    complaints: 'Raise Complaints',
    cbr: 'CBR Cash Loading',
    eod: 'EOD Closing',
    chargeback: 'Charge Back Dispute',
    'failed-txns': 'Failed Transactions',
    transactions: 'Transaction Details',
    contact: 'Helpdesk',
    broadcasts: 'Broadcasts',
    alerts: 'Notifications',
    uploads: 'Upload Center',
    downloads: 'Download Center',
    profile: 'My Profile',
    'indent-confirmation': 'Indent Confirmation',
    'cash-balance': 'Cash Balance',
  }

  // Render current screen component
  const renderScreenContent = () => {
    if (!isAuthenticated || currentScreen === 'login') {
      return <MobileLoginScreen onLoginSuccess={handleLoginSuccess} />
    }

    switch (currentScreen) {
      case 'home':
        return <MobileHomeScreen user={currentUser} onNavigate={(s) => navigateTo(s as ScreenId)} />
      case 'more':
        return <MobileMoreScreen onNavigate={(s) => navigateTo(s as ScreenId)} searchQuery={headerSearch} />
      case 'sites':
        return <MobileSitesScreen />
      case 'accounts':
        return <MobileAccountsScreen onBackToMore={() => navigateTo('more')} />
      case 'legal':
        return <MobileLegalScreen onBackToMore={() => navigateTo('more')} />
      case 'complaints':
        return <MobileComplaintsScreen />
      case 'indent-confirmation':
        return <MobileIndentConfirmationScreen onBackToMore={() => navigateTo('more')} />
      case 'cash-balance':
        return <MobileCashBalanceScreen onBackToMore={() => navigateTo('more')} />
      case 'cbr':
        return <MobileCbrScreen onBackToMore={() => navigateTo('more')} />
      case 'eod':
        return <MobileEodScreen onBackToMore={() => navigateTo('more')} />
      case 'chargeback':
        return <MobileChargebackScreen onBackToMore={() => navigateTo('more')} />
      case 'failed-txns':
        return <MobileFailedTxnScreen onBackToMore={() => navigateTo('more')} />
      case 'transactions':
        return <MobileTransactionsScreen onBackToMore={() => navigateTo('more')} />
      case 'contact':
        return <MobileContactScreen onBackToMore={() => navigateTo('more')} />
      case 'broadcasts':
        return <MobileBroadcastsScreen onBackToMore={() => navigateTo('more')} />
      case 'alerts':
        return <MobileAlertsScreen onBackToHome={() => navigateTo('home')} onNavigateToScreen={(s) => navigateTo(s as ScreenId)} />
      case 'uploads':
        return <MobileUploadsScreen onBackToMore={() => navigateTo('more')} />
      case 'downloads':
        return <MobileDownloadsScreen onBackToMore={() => navigateTo('more')} />
      case 'payout':
        return <MobilePayoutScreen user={currentUser} />
      case 'operations':
        return <MobileOperationsScreen onNavigate={(s) => navigateTo(s as ScreenId)} />
      case 'profile':
        return (
          <MobileProfileScreen
            user={currentUser}
            onBackToHome={() => navigateTo('home')}
            onSelectRole={handleRoleChange}
            onLogout={handleLogout}
          />
        )
      case 'terms':
        return <MobileTermsScreen onBack={handleBack} />
      case 'privacy':
        return <MobilePrivacyScreen onBack={handleBack} />
      default:
        return <MobileHomeScreen user={currentUser} onNavigate={(s) => navigateTo(s as ScreenId)} />
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-0 sm:p-4 md:p-6">
      <main className="w-full flex items-center justify-center">
        {/* If device frame is enabled, wrap in realistic iPhone chassis; otherwise full-width mobile container */}
        <div
          className={`transition-all duration-300 ${
            useDeviceFrame
              ? 'relative w-full h-[100dvh] flex flex-col sm:max-w-[400px] sm:h-[850px] sm:rounded-[52px] sm:p-[10px] sm:bg-[#1a1c22] sm:shadow-[0_25px_80px_rgba(0,0,0,0.6),0_10px_30px_rgba(0,0,0,0.3)] sm:border-4 sm:border-[#2d3139] sm:ring-1 sm:ring-white/10'
              : 'relative w-full max-w-md h-[850px] rounded-2xl bg-white shadow-2xl overflow-hidden flex flex-col'
          }`}
        >
          {/* Side Hardware Buttons (Simulated on frame) */}
          {useDeviceFrame && (
            <div className="hidden sm:block">
              {/* Left: Volume Up / Down */}
              <div className="absolute -left-[14px] top-28 h-10 w-[4px] rounded-l-md bg-slate-600" />
              <div className="absolute -left-[14px] top-42 h-10 w-[4px] rounded-l-md bg-slate-600" />
              {/* Right: Power button */}
              <div className="absolute -right-[14px] top-32 h-14 w-[4px] rounded-r-md bg-slate-600" />
            </div>
          )}

          {/* Screen Display Bezel */}
          <div
            className={`relative flex-1 w-full bg-slate-50 sm:rounded-[42px] overflow-hidden flex flex-col select-none ${nativeApp ? 'pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]' : ''}`}
          >
            {/* Dynamic Island Pill (iPhone style) */}
            {useDeviceFrame && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-50 h-5 w-24 rounded-full bg-black hidden sm:flex items-center justify-between px-2.5 pointer-events-none">
                <span className="h-2 w-2 rounded-full bg-[#111] ring-1 ring-slate-800" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#112] ring-1 ring-blue-900/60" />
              </div>
            )}

            {/* Mobile Header (App Bar) */}
            {isAuthenticated && currentScreen !== 'login' && (
              <LiveHeader
                user={currentUser}
                title={screenTitles[currentScreen]}
                showBack={showBack}
                onBack={handleBack}
                onOpenMenu={() => setIsDrawerOpen(true)}
                onOpenAlerts={() => navigateTo('alerts')}
                onOpenProfile={() => setIsDrawerOpen(true)}
                onNavigate={(s) => navigateTo(s as ScreenId)}
                searchValue={headerSearch}
                onSearchChange={setHeaderSearch}
                showSearch={currentScreen === 'more'}
              />
            )}

            {/* Scrollable Screen Content Body */}
            <div
              className="flex-1 overflow-y-auto overflow-x-hidden no-scrollbar bg-[#EDF3FA] [&::-webkit-scrollbar]:hidden"
              style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
            >
              {renderScreenContent()}
            </div>

            {/* Mobile Bottom Navigation Bar (5 tabs) */}
            {isAuthenticated && currentScreen !== 'login' && <MobileBottomNav currentTab={currentTab} onTabChange={handleTabChange} />}

            {/* Slide-over Profile / Menu Drawer */}
            <MobileDrawer
              isOpen={isDrawerOpen}
              onClose={() => setIsDrawerOpen(false)}
              currentUser={currentUser}
              onSelectRole={handleRoleChange}
              onNavigate={(s) => navigateTo(s as ScreenId)}
              onLogout={handleLogout}
            />

            {/* Popup Notification Dialog (Section 15 of PDF) */}
            {showPopupNotification && isAuthenticated && <CircularPopup onClose={() => setShowPopupNotification(false)} />}
          </div>
        </div>
      </main>
    </div>
  )
}

/** Header with the real number of unread notifications (the feeds only load once someone is signed in). */
function LiveHeader(props: ComponentProps<typeof MobileHeader>) {
  const { unread } = useMobileAlerts()
  return <MobileHeader {...props} unreadAlertsCount={unread} />
}

/** Pop-up after sign-in: the newest urgent circular still to acknowledge, otherwise the daily CBR reminder. */
function CircularPopup({ onClose }: { onClose: () => void }) {
  const { list, acks, acknowledge } = useFranchiseBroadcasts()
  const [popupAcknowledged, setPopupAcknowledged] = useState(false)
  const urgent = list.find((b) => b.ackRequired && (b.priority === 'Critical' || b.priority === 'Urgent') && !acks[b.id])
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-xs rounded-3xl bg-white p-5 shadow-2xl animate-in zoom-in-95">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-blue-100 text-blue-700 mb-3">
          <Sparkles size={20} />
        </div>
        <h3 className="font-extrabold text-sm text-[#0B2A6B]">{urgent?.title ?? 'Important Franchise Circular'}</h3>
        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
          {urgent?.message ??
            'Welcome to Dexter India Mobile ERP. Please note that CBR cash loading must be submitted daily before 8:00 PM for timely next-day fund disbursement.'}
        </p>

        <label className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={popupAcknowledged}
            onChange={(e) => setPopupAcknowledged(e.target.checked)}
            className="rounded text-blue-600"
          />
          <span>I acknowledge and confirm</span>
        </label>

        <button
          disabled={!popupAcknowledged}
          onClick={() => {
            if (urgent) void acknowledge(urgent.id)
            onClose()
          }}
          className="mt-4 w-full h-10 rounded-xl bg-blue-600 text-white font-bold text-xs disabled:opacity-40"
        >
          Proceed to App
        </button>
      </div>
    </div>
  )
}
