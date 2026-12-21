// GENERATED from ../frontend/src/App.tsx: every current-app screen, mounted inside the v2 shell
// at the same path. Modules rebuilt in v2 replace their entries here one by one.
import { Navigate, Route } from 'react-router-dom'
import { lazy } from 'react'
const Notices = lazy(() => import('@/pages/Notices'))
const Placeholder = lazy(() => import('@/pages/Placeholder'))
const KycUpload = lazy(() => import('@/pages/onboarding/KycUpload'))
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
export const classicRoutes = (
  <>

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
          <Route path="/governance/sessions" element={<Navigate to="/identity-and-access/sessions" replace />} />
          <Route path="/governance/security" element={<Navigate to="/system-configuration/security-policy" replace />} />
          {governanceRoutes}
          {workManagementRoutes}
          {userRoutes}
          
    <Route path="/home" element={<Navigate to="/" replace />} />
    <Route path="/notices" element={<Navigate to="/notifications" replace />} />
  </>
)

const MobileAppV2 = lazy(() => import('~/mobile/MobileApp'))
// Sumit's franchise mobile app (frontend-main 8d8afe2, UI unchanged) with the site / franchise API wired in.
const FranchiseApp = lazy(() => import('~/modules/franchiseApp/MobileAppShell').then((m) => ({ default: m.MobileAppShell })))

// /mobile is the v2 franchise app; the v1 app stays reachable at /mobile-v1 for comparison.
export const mobileRoutes = (
  <>
    <Route path="/mobile" element={<MobileAppV2 />} />
    <Route path="/mobile/*" element={<MobileAppV2 />} />
    <Route path="/mobile-v1" element={<MobileAppShell />} />
    <Route path="/franchise-app" element={<FranchiseApp />} />
    <Route path="/franchise-app/*" element={<FranchiseApp />} />
  </>
)

export { Placeholder }
