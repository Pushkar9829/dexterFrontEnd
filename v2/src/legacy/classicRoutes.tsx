// GENERATED from ../frontend/src/App.tsx: every current-app screen, mounted inside the v2 shell
// at the same path. Modules rebuilt in v2 replace their entries here one by one.
import { Navigate, Route } from 'react-router-dom'
import { lazy } from 'react'
const Notices = lazy(() => import('@/pages/Notices'))
const Placeholder = lazy(() => import('@/pages/Placeholder'))
const Applications = lazy(() => import('@/pages/onboarding/Applications'))
const OnboardingHub = lazy(() => import('@/pages/onboarding/OnboardingHub'))
const EmployeeList = lazy(() => import('@/pages/onboarding/employee/EmployeeList'))
const EmployeeRecord = lazy(() => import('@/pages/onboarding/employee/EmployeeRecord'))
const EmployeeOnboardingForm = lazy(() => import('@/pages/onboarding/employee/EmployeeOnboardingForm'))
const KycHub = lazy(() => import('@/pages/onboarding/KycHub'))
const KycUpload = lazy(() => import('@/pages/onboarding/KycUpload'))
const SetupHub = lazy(() => import('@/pages/onboarding/SetupHub'))
const BusinessSettingsHub = lazy(() => import('@/pages/onboarding/SetupHub').then((m) => ({ default: m.BusinessSettingsHub })))
const EscalationMatrixHub = lazy(() => import('@/pages/onboarding/SetupHub').then((m) => ({ default: m.EscalationMatrixHub })))
const SlaRules = lazy(() => import('@/pages/setup/SlaRules'))
const EscalationHierarchy = lazy(() => import('@/pages/setup/EscalationHierarchy'))
const OrgUnitList = lazy(() => import('@/pages/setup/OrgUnitList'))
const OnboardingApprovals = lazy(() => import('@/pages/onboarding/OnboardingApprovals'))
const FranchiseHub = lazy(() => import('@/pages/franchise/FranchisePages').then((m) => ({ default: m.FranchiseHub })))
const FranchiseRegistration = lazy(() => import('@/pages/franchise/FranchisePages').then((m) => ({ default: m.FranchiseRegistration })))
const MasterData = lazy(() => import('@/pages/franchise/FranchisePages').then((m) => ({ default: m.MasterData })))
const TierList = lazy(() => import('@/pages/franchise/FranchisePages').then((m) => ({ default: m.TierList })))
const Dossier = lazy(() => import('@/pages/franchise/Dossier'))
const SdManagement = lazy(() => import('@/pages/franchise/SdManagement'))
const ApnaAppList = lazy(() => import('@/pages/franchise/ApnaAppList'))
const ApnaAppRecord = lazy(() => import('@/pages/franchise/ApnaAppRecord'))
const KycQueue = lazy(() => import('@/pages/franchise/Kyc').then((m) => ({ default: m.KycQueue })))
const KycWorkspace = lazy(() => import('@/pages/franchise/Kyc').then((m) => ({ default: m.KycWorkspace })))
import { legalRoutes } from '@/pages/legal/routes'
import { projectRoutes } from '@/pages/projects/routes'
import { reportRoutes } from '@/pages/reports/routes'
import { financeRoutes } from '@/pages/finance/routes'
import { cbrRoutes } from '@/pages/cbr/routes'
import { operationsRoutes } from '@/pages/operations/routes'
import { taskRoutes } from '@/pages/tasks/routes'
import { emailRoutes } from '@/pages/email/routes'
import { complaintRoutes } from '@/pages/complaints/routes'
import { governanceRoutes } from '@/pages/governance/routes'
import { workManagementRoutes } from '@/pages/work-management/routes'
import { hrmsRoutes } from '@/pages/hrms/routes'
import { userRoutes } from '@/pages/user/routes'
import { networkRoutes, networkCrumbs } from '@/pages/franchise/network/routes'
import { transferRoutes, transferCrumbs } from '@/pages/franchise/transfer/routes'
import { siteRoutes, siteCrumbs } from '@/pages/masterdata/sites/routes'
import { masterHubRoutes, masterHubCrumbs } from '@/pages/masterdata/hub/routes'
import { securityAdminRoutes, securityAdminCrumbs } from '@/pages/governance/security/routes'
import { privacyRoutes, privacyCrumbs } from '@/pages/governance/privacy/routes'
import { overviewRoutes, overviewCrumbs } from '@/pages/payout/overview/routes'
import { accountRoutes, accountCrumbs } from '@/pages/payout/accounts/routes'
import { monthlyRoutes, monthlyCrumbs } from '@/pages/payout/monthly/routes'
import { planRoutes, planCrumbs } from '@/pages/payout/plans/routes'
import { businessRoutes, businessCrumbs } from '@/pages/payout/business/routes'
import { workflowRoutes, workflowCrumbs } from '@/pages/setup/workflow/routes'
import { alfRoutes, alfCrumbs } from '@/pages/operations/alf/routes'
import { eodRoutes, eodCrumbs } from '@/pages/operations/eod2/routes'
import { opsIntelRoutes, opsIntelCrumbs } from '@/pages/operations/intel/routes'
import { reconRoutes, reconCrumbs } from '@/pages/operations/recon2/routes'
import { registerCrumbs } from '@/data/nav'

registerCrumbs(
  Object.fromEntries(
    Object.entries({ ...networkCrumbs, ...transferCrumbs, ...siteCrumbs, ...masterHubCrumbs, ...securityAdminCrumbs, ...privacyCrumbs, ...overviewCrumbs, ...accountCrumbs, ...monthlyCrumbs, ...planCrumbs, ...businessCrumbs, ...workflowCrumbs, ...alfCrumbs, ...eodCrumbs, ...opsIntelCrumbs, ...reconCrumbs }).filter(([k]) => !k.includes(':')),
  ),
)
const MobileAppShell = lazy(() => import('@/pages/mobile/MobileAppShell').then((m) => ({ default: m.MobileAppShell })))
export const classicRoutes = (
  <>

          <Route path="/onboarding" element={<OnboardingHub />} />
          <Route path="/onboarding/users" element={<EmployeeList />} />
          <Route path="/onboarding/users/new" element={<EmployeeOnboardingForm />} />
          <Route path="/onboarding/users/:id" element={<EmployeeRecord />} />
          <Route path="/onboarding/users/:id/edit" element={<EmployeeOnboardingForm />} />
          <Route path="/employees" element={<Navigate to="/onboarding/users" replace />} />
          <Route path="/employee-onboarding" element={<Navigate to="/onboarding/users/new" replace />} />
          <Route path="/onboarding/applications" element={<Applications />} />
          <Route path="/onboarding/applications/:appId" element={<Applications />} />
          <Route path="/onboarding/approvals" element={<OnboardingApprovals />} />
          {networkRoutes}
          {transferRoutes}
          {siteRoutes}
          {masterHubRoutes}
          <Route path="/franchise" element={<FranchiseHub />} />
          <Route path="/franchise/registration" element={<FranchiseRegistration />} />
          <Route path="/franchise/master-data" element={<MasterData />} />
          <Route path="/franchise/master-data/:id" element={<Dossier />} />
          <Route path="/franchise/master-data/:id/sd" element={<SdManagement />} />
          <Route path="/franchise/apna-app" element={<ApnaAppList />} />
          <Route path="/franchise/apna-app/new" element={<ApnaAppRecord />} />
          <Route path="/franchise/apna-app/:id" element={<ApnaAppRecord />} />
          <Route path="/franchise/:tier" element={<TierList />} />
          <Route path="/kyc" element={<KycHub />} />
          <Route path="/kyc/upload" element={<KycUpload />} />
          <Route path="/kyc/verification" element={<KycQueue />} />
          <Route path="/kyc/verification/:caseId" element={<KycWorkspace />} />
          <Route path="/setup" element={<SetupHub />} />
          <Route path="/setup/sla-rules" element={<SlaRules />} />
          <Route path="/setup/escalation-matrix" element={<EscalationMatrixHub />} />
          <Route path="/setup/escalation-matrix/hierarchy" element={<EscalationHierarchy />} />
          <Route path="/setup/business-settings" element={<BusinessSettingsHub />} />
          <Route path="/setup/business-settings/org-unit" element={<OrgUnitList />} />
          {legalRoutes}
          {projectRoutes}
          {reportRoutes}
          {financeRoutes}
          {cbrRoutes}
          {operationsRoutes}
          {taskRoutes}
          {emailRoutes}
          {complaintRoutes}
          {workflowRoutes}
          {/* one Address Master (Onboarding › Setup) — the recon module's duplicate route is dropped */}
          {reconRoutes.filter((r) => r.props.path !== '/setup/address-master')}
          {alfRoutes}
          {eodRoutes}
          {opsIntelRoutes}
          {overviewRoutes}
          {accountRoutes}
          {monthlyRoutes}
          {planRoutes}
          {businessRoutes}
          {securityAdminRoutes}
          {privacyRoutes}
          {/* The old mock Sessions / Security pages are replaced by the live security administration pages. */}
          <Route path="/governance/sessions" element={<Navigate to="/identity-and-access/sessions" replace />} />
          <Route path="/governance/security" element={<Navigate to="/system-configuration/security-policy" replace />} />
          {governanceRoutes}
          {workManagementRoutes}
          {hrmsRoutes}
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
