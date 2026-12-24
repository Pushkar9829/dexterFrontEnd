import { Fragment, Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { authRoutes } from '@/pages/auth/routes'
import { useToast } from '@/ds/useToast'
import { bindToast } from '@/lib/toast'
import { ReportAddress } from '@/lib/reportAddress'
import { MovedRedirect } from '@/lib/MovedRedirect'
import { AppShell } from '@/shell/AppShell'
import { Loading } from '@/ds/ui'
import Classic from '@/pages/Classic'
import { classicRoutes, mobileRoutes } from '@/routes/classicRoutes'
import { moduleRoutes } from '@/modules'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const MyWork = lazy(() => import('@/pages/MyWork'))
const Notifications = lazy(() => import('@/pages/Notifications'))
const Account = lazy(() => import('@/pages/Account'))
const GroupHub = lazy(() => import('@/pages/GroupHub'))
const GroupOverview = lazy(() => import('@/pages/overview/GroupOverview'))

// Sign-in, sign-up and password screens are the current app's own (same look, logo and steps).
const Login = lazy(() => import('@/pages/auth/Login'))
const VerifyOtp = lazy(() => import('@/pages/auth/VerifyOtp'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const CreatePassword = lazy(() => import('@/pages/auth/CreatePassword'))
const AuthSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.AuthSuccess })))
const ResetSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.ResetSuccess })))
const Activate = lazy(() => import('@/pages/Activate'))
const Apply = lazy(() => import('@/pages/Apply'))

/** Routes toasts raised by the shared data layer into the toast stack. */
function ToastBridge() {
  const t = useToast()
  useEffect(() => {
    bindToast((tone, text) => t[tone](text))
    return () => bindToast(null)
  }, [t])
  return null
}

export default function App() {
  return (
    <>
      <ToastBridge />
      <Suspense fallback={<Loading />}>
        <ReportAddress>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/verify-otp" element={<VerifyOtp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/forgot-password/reset" element={<CreatePassword />} />
            <Route path="/forgot-password/done" element={<ResetSuccess />} />
            <Route path="/auth-success" element={<AuthSuccess />} />
            {/* public: franchise network-registration activation link (PORTAL_URL/activate/<token>), no session */}
            <Route path="/activate/:token" element={<Activate />} />
            {/* public: registration form filled in by the applicant (PORTAL_URL/apply/<token>), no session */}
            <Route path="/apply/:token" element={<Apply />} />
            {authRoutes}
            {mobileRoutes}
            <Route element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="dashboard" element={<Navigate to="/" replace />} />
              <Route path="/communication-hub/my-work" element={<MyWork />} />
              <Route path="my-work" element={<MovedRedirect />} />
              <Route path="/communication-hub/notifications" element={<Notifications />} />
              <Route path="notifications" element={<MovedRedirect />} />
              <Route path="account" element={<Account />} />
              <Route path="section/:slug" element={<GroupHub />} />
              <Route path="section/:slug/overview" element={<GroupOverview />} />
              <Route path="classic/*" element={<Classic />} />
              {moduleRoutes.map((r, i) => (
                <Fragment key={i}>{r}</Fragment>
              ))}
              {classicRoutes}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </ReportAddress>
      </Suspense>
    </>
  )
}
