import { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@/components/layout/AppShell'
const Login = lazy(() => import('@/pages/auth/Login'))
const VerifyOtp = lazy(() => import('@/pages/auth/VerifyOtp'))
const ForgotPassword = lazy(() => import('@/pages/auth/ForgotPassword'))
const CreatePassword = lazy(() => import('@/pages/auth/CreatePassword'))
const AuthSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.AuthSuccess })))
const ResetSuccess = lazy(() => import('@/pages/auth/AuthResult').then((m) => ({ default: m.ResetSuccess })))
const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Notices = lazy(() => import('@/pages/Notices'))
const Placeholder = lazy(() => import('@/pages/Placeholder'))
const KycUpload = lazy(() => import('@/pages/onboarding/KycUpload'))
import { Toaster } from '@/components/ui/Toast'
const Dossier = lazy(() => import('@/pages/franchise/Dossier'))
const SdManagement = lazy(() => import('@/pages/franchise/SdManagement'))
import { legalRoutes } from '@/pages/legal/routes'
import { reportRoutes } from '@/pages/reports/routes'
import { financeRoutes } from '@/pages/finance/routes'
import { cbrRoutes } from '@/pages/cbr/routes'
import { operationsRoutes } from '@/pages/operations/routes'
import { complaintRoutes } from '@/pages/complaints/routes'
import { governanceRoutes } from '@/pages/governance/routes'
import { workManagementRoutes } from '@/pages/work-management/routes'
import { userRoutes } from '@/pages/user/routes'
import { getSession } from '@/lib/auth'
import { authRoutes } from '@/pages/auth/routes'
import { networkRoutes, networkCrumbs } from '@/pages/franchise/network/routes'
import { transferRoutes, transferCrumbs } from '@/pages/franchise/transfer/routes'
import { siteCrumbs } from '@/pages/masterdata/sites/routes'
import { masterHubCrumbs } from '@/pages/masterdata/hub/routes'
import { securityAdminCrumbs } from '@/pages/governance/security/routes'
import { privacyRoutes, privacyCrumbs } from '@/pages/governance/privacy/routes'
import { overviewCrumbs } from '@/pages/payout/overview/routes'
import { accountCrumbs } from '@/pages/payout/accounts/routes'
import { monthlyRoutes, monthlyCrumbs } from '@/pages/payout/monthly/routes'
import { planCrumbs } from '@/pages/payout/plans/routes'
import { businessCrumbs } from '@/pages/payout/business/routes'
import { workflowCrumbs } from '@/pages/setup/workflow/routes'
import { alfCrumbs } from '@/pages/operations/alf/routes'
import { eodCrumbs } from '@/pages/operations/eod2/routes'
import { opsIntelRoutes, opsIntelCrumbs } from '@/pages/operations/intel/routes'
import { reconCrumbs } from '@/pages/operations/recon2/routes'
import { registerCrumbs } from '@/data/nav'

registerCrumbs(
  Object.fromEntries(
    Object.entries({ ...networkCrumbs, ...transferCrumbs, ...siteCrumbs, ...masterHubCrumbs, ...securityAdminCrumbs, ...privacyCrumbs, ...overviewCrumbs, ...accountCrumbs, ...monthlyCrumbs, ...planCrumbs, ...businessCrumbs, ...workflowCrumbs, ...alfCrumbs, ...eodCrumbs, ...opsIntelCrumbs, ...reconCrumbs }).filter(([k]) => !k.includes(':')),
  ),
)
const MobileAppShell = lazy(() => import('@/pages/mobile/MobileAppShell').then((m) => ({ default: m.MobileAppShell })))
export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="grid min-h-screen place-items-center text-[13px] text-slate-500">Loading…</div>}>
      <Routes>
        {/* Dedicated Native Mobile App Simulator Experience */}
        <Route path="/mobile" element={<MobileAppShell />} />
        <Route path="/mobile/*" element={<MobileAppShell />} />

        {/* Auth */}
        <Route path="/login" element={<Login />} />
        <Route path="/verify-otp" element={<VerifyOtp />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/forgot-password/reset" element={<CreatePassword />} />
        <Route path="/forgot-password/done" element={<ResetSuccess />} />
        <Route path="/auth-success" element={<AuthSuccess />} />
        {authRoutes}

        {/* App */}
        <Route element={<AppShell />}>
          <Route path="/home" element={<Navigate to="/dashboard" replace />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/dashboard/operations" element={<Dashboard />} />
          <Route path="/dashboard/view" element={<Dashboard />} />
          <Route path="/notices" element={<Notices />} />
          <Route path="/employees" element={<Navigate to="/onboarding/users" replace />} />
          <Route path="/employee-onboarding" element={<Navigate to="/onboarding/users/new" replace />} />
          {networkRoutes}
          {transferRoutes}
          <Route path="/franchise/master-data/:id" element={<Dossier />} />
          <Route path="/franchise/master-data/:id/sd" element={<SdManagement />} />
          <Route path="/kyc/upload" element={<KycUpload />} />
          {legalRoutes}
          {reportRoutes}
          {financeRoutes}
          {cbrRoutes}
          {operationsRoutes}
          {complaintRoutes}
          {opsIntelRoutes}
          {monthlyRoutes}
          {privacyRoutes}
          {/* The old mock Sessions / Security pages are replaced by the live security administration pages. */}
          <Route path="/governance/sessions" element={<Navigate to="/governance/live-sessions" replace />} />
          <Route path="/governance/security" element={<Navigate to="/governance/security-admin" replace />} />
          {governanceRoutes}
          {workManagementRoutes}
          {userRoutes}
          <Route path="*" element={<Placeholder />} />
        </Route>

        <Route index element={<Navigate to={getSession() ? '/dashboard' : '/login'} replace />} />
      </Routes>
      </Suspense>
      <Toaster />
    </BrowserRouter>
  )
}
