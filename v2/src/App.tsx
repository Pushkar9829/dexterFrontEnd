import { Fragment, Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { authRoutes } from '@/pages/auth/routes'
import { useToast } from '~/ds/useToast'
import { bindToast } from '~/legacy/toast'
import { AppShell } from '~/shell/AppShell'
import { Loading } from '~/ds/ui'
import Dashboard from '~/pages/Dashboard'
import MyWork from '~/pages/MyWork'
import Notifications from '~/pages/Notifications'
import Account from '~/pages/Account'
import Classic from '~/pages/Classic'
import GroupHub from '~/pages/GroupHub'
import GroupOverview from '~/pages/overview/GroupOverview'
import { classicRoutes, mobileRoutes } from '~/legacy/classicRoutes'
import { moduleRoutes } from '~/modules'

// Sign-in, sign-up and password screens are the current app's own (same look, logo and steps).
const Login = lazy(() => import('@/pages/auth/Login'))
const VerifyOtp = lazy(() => import('@/pages/auth/VerifyOtp'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const CreatePassword = lazy(() => import('@/pages/auth/CreatePassword'))
const AuthSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.AuthSuccess })))
const ResetSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.ResetSuccess })))
const Activate = lazy(() => import('~/pages/Activate'))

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
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/verify-otp" element={<VerifyOtp />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/forgot-password/reset" element={<CreatePassword />} />
          <Route path="/forgot-password/done" element={<ResetSuccess />} />
          <Route path="/auth-success" element={<AuthSuccess />} />
          {/* public: franchise network-registration activation link (PORTAL_URL/activate/<token>), no session */}
          <Route path="/activate/:token" element={<Activate />} />
          {authRoutes}
          {mobileRoutes}
          <Route element={<AppShell />}>
            <Route index element={<Dashboard />} />
            <Route path="dashboard" element={<Navigate to="/" replace />} />
            <Route path="my-work" element={<MyWork />} />
            <Route path="notifications" element={<Notifications />} />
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
      </Suspense>
    </>
  )
}
