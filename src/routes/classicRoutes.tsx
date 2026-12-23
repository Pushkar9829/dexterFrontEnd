// Addresses of the earlier app that still open something: the Data Privacy pages, the daily transaction page and
// redirects from old bookmarks. Everything else has its own page in src/modules, which is mounted first.
import { lazy, type ReactElement } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { TOP_REDIRECTS } from './redirects'

const TxnDataDaily = lazy(() => import('@/modules/operations/txn/TxnDataDaily'))
const PrivacyDashboard = lazy(() => import('@/modules/admin/privacy/PrivacyDashboard'))
const Consent = lazy(() => import('@/modules/admin/privacy/Consent'))
const GrievanceNew = lazy(() => import('@/modules/admin/privacy/Grievances').then((m) => ({ default: m.GrievanceNew })))
const GrievanceDetail = lazy(() => import('@/modules/admin/privacy/Grievances').then((m) => ({ default: m.GrievanceDetail })))
const BreachNew = lazy(() => import('@/modules/admin/privacy/Breaches').then((m) => ({ default: m.BreachNew })))
const BreachDetail = lazy(() => import('@/modules/admin/privacy/Breaches').then((m) => ({ default: m.BreachDetail })))
const Retention = lazy(() => import('@/modules/admin/privacy/Retention'))
const Vendors = lazy(() => import('@/modules/admin/privacy/Vendors'))
const MyPrivacy = lazy(() => import('@/modules/admin/privacy/MyPrivacy'))

export const classicRoutes = (
  <>
    <Route path="/operations/txn-data/:atmId" element={<TxnDataDaily />} />
    <Route path="/governance/privacy" element={<PrivacyDashboard />} />
    <Route path="/governance/privacy/consent" element={<Consent />} />
    <Route path="/governance/privacy/grievances/new" element={<GrievanceNew />} />
    <Route path="/governance/privacy/grievances/:id" element={<GrievanceDetail />} />
    <Route path="/governance/privacy/breaches/new" element={<BreachNew />} />
    <Route path="/governance/privacy/breaches/:id" element={<BreachDetail />} />
    <Route path="/governance/privacy/retention" element={<Retention />} />
    <Route path="/governance/privacy/vendors" element={<Vendors />} />
    <Route path="/governance/privacy/my" element={<MyPrivacy />} />
    {Object.entries(TOP_REDIRECTS).map(([from, to]) => (
      <Route key={from} path={from} element={<Navigate to={to} replace />} />
    ))}
  </>
)

const MobileAppV2 = lazy(() => import('@/mobile/MobileApp'))
// Sumit's franchise mobile app (frontend-main 8d8afe2, UI unchanged) with the site / franchise API wired in.
const FranchiseApp = lazy(() => import('@/modules/franchiseApp/MobileAppShell').then((m) => ({ default: m.MobileAppShell })))

// Marks the phone apps so they keep their own sizes and colours (src/index.css).
const phone = (app: ReactElement) => (
  <div data-phone-app className="contents">
    {app}
  </div>
)

// /mobile is the franchise app; the first version (/mobile-v1) was removed on 22.12.2026.
export const mobileRoutes = (
  <>
    <Route path="/mobile" element={phone(<MobileAppV2 />)} />
    <Route path="/mobile/*" element={phone(<MobileAppV2 />)} />
    <Route path="/mobile-v1" element={<Navigate to="/mobile" replace />} />
    <Route path="/franchise-app" element={phone(<FranchiseApp />)} />
    <Route path="/franchise-app/*" element={phone(<FranchiseApp />)} />
  </>
)
