import { Fragment, lazy, type ReactNode } from 'react'
import { MovedRedirect } from '~/lib/MovedRedirect'
import { Navigate, Route, useLocation, useParams } from 'react-router-dom'
import { TIER_SLUG } from './shared'

/** An old address that moved: same rest of the path and the same ?query on the new base. */
function Moved({ from, to }: { from: string; to: string }) {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={`${to}${pathname.slice(from.length)}${search}${hash}`} replace />
}

// Franchise & onboarding (v2). Same paths as the current app. v2 screens: franchise list / record / dossier / SD,
// transfers (list, history, record, new), exits (list, record, new), network dashboards, hierarchy, Apna app,
// applications (+ the application wizard, ApplicationWizard.tsx), KYC queue / case / upload, employees (+ the
// onboarding form), network registrations (/franchise/onboarding, /approvals, /register/:tier) and the network
// profile (/franchise/network/:frId). Setup (/setup/*) is outside this module.
const FranchiseList = lazy(() => import('./FranchiseList'))
const FranchiseRecord = lazy(() => import('./FranchiseRecord'))
const FranchiseDossier = lazy(() => import('./FranchiseDossier'))
const TransferNew = lazy(() => import('./TransferNew'))
const ExitNew = lazy(() => import('./ExitNew'))
const TransferList = lazy(() => import('./TransferList'))
const TransferHistory = lazy(() => import('./TransferHistory'))
const TransferRecord = lazy(() => import('./TransferRecord'))
const ExitList = lazy(() => import('./ExitList'))
const ExitRecord = lazy(() => import('./ExitRecord'))
const FranchiseSd = lazy(() => import('./FranchiseSd'))
const KycUpload = lazy(() => import('./KycUpload'))
const NetworkDashboard = lazy(() => import('./NetworkDashboard'))
const Hierarchy = lazy(() => import('./Hierarchy'))
const ApnaAppList = lazy(() => import('./ApnaApp').then((m) => ({ default: m.ApnaAppList })))
const ApnaAppRecord = lazy(() => import('./ApnaApp').then((m) => ({ default: m.ApnaAppRecord })))
const Applications = lazy(() => import('./Applications'))
const ApplicationRoute = lazy(() => import('./Applications').then((m) => ({ default: m.ApplicationRoute })))
const KycQueue = lazy(() => import('./Kyc').then((m) => ({ default: m.KycQueue })))
const KycCasePage = lazy(() => import('./Kyc').then((m) => ({ default: m.KycCasePage })))
const Employees = lazy(() => import('./Employees'))
const EmployeeForm = lazy(() => import('./EmployeeForm'))
const NetworkOnboarding = lazy(() => import('./NetworkOnboarding'))
const NetworkApprovals = lazy(() => import('./NetworkApprovals'))
const NetworkRegister = lazy(() => import('./NetworkRegister'))
const NetworkProfile = lazy(() => import('./NetworkProfile'))
const EmployeeRecord = lazy(() => import('./EmployeeRecord'))

/** Old tier lists (/franchise/super-master, /master, /franchise) → the one list filtered by tier. */
function TierRedirect() {
  const { tier = '' } = useParams()
  const t = TIER_SLUG[tier]
  return <Navigate to={t ? `/franchise?tier=${encodeURIComponent(t)}` : '/franchise'} replace />
}

/** Remounts a record page when its URL id changes, so the previous record (its data, dialogs and local state) is never shown. */
function KeyedBy({ param, children }: { param: string; children: ReactNode }) {
  const p = useParams()
  return <Fragment key={p[param] ?? ''}>{children}</Fragment>
}

export const routes = (
  <>
    <Route path="/franchise" element={<FranchiseList />} />
    <Route path="/franchise/master-data" element={<FranchiseList />} />
    <Route path="/franchise/registration" element={<Navigate to="/franchise" replace />} />
    <Route path="/franchise/:tier" element={<TierRedirect />} />
    <Route path="/franchise/master-data/:id" element={<KeyedBy param="id"><FranchiseRecord /></KeyedBy>} />
    <Route path="/franchise/master-data/:id/dossier" element={<KeyedBy param="id"><FranchiseDossier /></KeyedBy>} />
    <Route path="/franchise/master-data/:id/sd" element={<KeyedBy param="id"><FranchiseSd /></KeyedBy>} />
    <Route path="/franchise/transfers/new" element={<TransferNew />} />
    <Route path="/franchise/exits/new" element={<ExitNew />} />
    <Route path="/franchise/transfers" element={<TransferList />} />
    <Route path="/franchise/transfers/history" element={<TransferHistory />} />
    <Route path="/franchise/transfers/:id" element={<KeyedBy param="id"><TransferRecord /></KeyedBy>} />
    <Route path="/franchise/exits" element={<ExitList />} />
    <Route path="/franchise/exits/:id" element={<KeyedBy param="id"><ExitRecord /></KeyedBy>} />
    <Route path="/franchise/dashboard/:tier" element={<KeyedBy param="tier"><NetworkDashboard /></KeyedBy>} />
    <Route path="/franchise/hierarchy" element={<Hierarchy />} />
    <Route path="/projects/apna-app" element={<ApnaAppList />} />
    <Route path="/projects/apna-app/new" element={<ApnaAppRecord />} />
    <Route path="/projects/apna-app/:id" element={<KeyedBy param="id"><ApnaAppRecord /></KeyedBy>} />
    {/* 21.12.2026: old address redirects to /projects/apna-app (lib/pathAlias). */}
    <Route path="/franchise/apna-app" element={<MovedRedirect />} />
    <Route path="/franchise/apna-app/new" element={<MovedRedirect />} />
    <Route path="/franchise/apna-app/:id" element={<MovedRedirect />} />
    <Route path="/franchise/onboarding">
      <Route index element={<NetworkOnboarding />} />
      <Route path="approvals" element={<NetworkApprovals />} />
    </Route>
    <Route path="/franchise/register/:tier" element={<KeyedBy param="tier"><NetworkRegister /></KeyedBy>} />
    <Route path="/franchise/network/:frId" element={<KeyedBy param="frId"><NetworkProfile /></KeyedBy>} />

    {/* 21.12.2026 (client): registrations and KYC live under /franchise like the breadcrumb (Franchise Network › …).
        The old /onboarding/applications and /kyc addresses (emails, bookmarks, old links) redirect, keeping the record ID and ?query. */}
    <Route path="/franchise/registrations" element={<Applications />} />
    <Route path="/franchise/registrations/:appId" element={<ApplicationRoute />} />
    <Route path="/franchise/kyc" element={<KycQueue />} />
    <Route path="/franchise/kyc/upload" element={<KycUpload />} />
    <Route path="/franchise/kyc/:caseId" element={<KeyedBy param="caseId"><KycCasePage /></KeyedBy>} />

    <Route path="/onboarding" element={<Navigate to="/franchise/registrations" replace />} />
    {/* exact paths, not /* splats: the classic app mounts these same paths and an exact path outranks a splat */}
    <Route path="/onboarding/applications" element={<Moved from="/onboarding/applications" to="/franchise/registrations" />} />
    <Route path="/onboarding/applications/:appId" element={<Moved from="/onboarding/applications" to="/franchise/registrations" />} />
    {/* The current "Approvals" page showed hard-coded sample rows; real approvals are the applications waiting for a decision. */}
    <Route path="/onboarding/approvals" element={<Navigate to="/franchise/registrations?tab=Under%20review" replace />} />
    <Route path="/kyc" element={<Moved from="/kyc" to="/franchise/kyc" />} />
    <Route path="/kyc/upload" element={<Moved from="/kyc" to="/franchise/kyc" />} />
    <Route path="/kyc/verification" element={<Moved from="/kyc/verification" to="/franchise/kyc" />} />
    <Route path="/kyc/verification/:caseId" element={<Moved from="/kyc/verification" to="/franchise/kyc" />} />

    <Route path="/onboarding/users" element={<Employees />} />
    <Route path="/onboarding/users/new">
      <Route index element={<EmployeeForm />} />
    </Route>
    <Route path="/onboarding/users/:id" element={<KeyedBy param="id"><EmployeeRecord /></KeyedBy>} />
    <Route path="/onboarding/users/:id/edit" element={<KeyedBy param="id"><EmployeeForm /></KeyedBy>} />
  </>
)

export const nav = [
  { path: '/franchise', label: 'Master data', icon: 'building', group: 'Franchise', keywords: 'network tiers smf mf fr dossier sd master data database registration' },
  { path: '/franchise/registrations', label: 'Franchise registrations', icon: 'userPlus', group: 'Franchise', keywords: 'applications onboarding registration approvals wizard network smf mf fr method a b apna app field app' },
  { path: '/franchise/kyc', label: 'KYC queue', icon: 'checkCircle', group: 'Franchise', keywords: 'kyc verification documents pan aadhaar upload' },
  { path: '/franchise/transfers', label: 'Franchise mapping', icon: 'arrowLeftRight', group: 'Franchise', keywords: 'franchise transfers portability noc transfer history remap parent mapping' },
  { path: '/franchise/exits', label: 'Franchise exits', icon: 'logOut', group: 'Franchise', keywords: 'exit hand over network close franchise' },
]
