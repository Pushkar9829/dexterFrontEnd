import { lazy } from 'react'
import { MovedRedirect } from '~/lib/MovedRedirect'
import { Route } from 'react-router-dom'

// Service: complaints, disputes & charge-backs, franchise uploads, postal & courier.
// Every screen at these paths is a v2 screen. Address master (/system-configuration/address-master) is owned by the setup module;
// the Daak register (/operations/daak, incl. its Address Master tab) is a v2 screen owned by the operations module.
const ComplaintsPage = lazy(() => import('./complaints/ComplaintsPage'))
const ComplaintRecord = lazy(() => import('./complaints/ComplaintRecord'))
const CreateComplaint = lazy(() => import('./complaints/CreateComplaint'))
const OperationsDashboard = lazy(() => import('./complaints/OperationsDashboard'))
const AssetsDashboard = lazy(() => import('./complaints/AssetsDashboard'))
const AiDashboard = lazy(() => import('./complaints/AiDashboard'))
const DisputesPage = lazy(() => import('./disputes/DisputesPage'))
const ReconciliationHub = lazy(() => import('./disputes/ReconciliationHub'))
const FtdCreatePage = lazy(() => import('./disputes/FtdForm').then((m) => ({ default: m.FtdCreatePage })))
const FtdEditPage = lazy(() => import('./disputes/FtdForm').then((m) => ({ default: m.FtdEditPage })))
const FtdRecord = lazy(() => import('./disputes/FtdRecord'))
const CbImport = lazy(() => import('./disputes/CbImport'))
const CbForm = lazy(() => import('./disputes/CbForm'))
const CbRecord = lazy(() => import('./disputes/CbRecord'))
const FranchiseUploadsPage = lazy(() => import('./uploads/FranchiseUploadsPage'))

export const routes = (
  <>
    <Route path="/operations/complaints" element={<ComplaintsPage />} />
    <Route path="/operations/complaints/new" element={<CreateComplaint />} />
    <Route path="/operations/complaints/operations" element={<OperationsDashboard />} />
    <Route path="/operations/complaints/assets" element={<AssetsDashboard />} />
    <Route path="/operations/complaints/ai" element={<AiDashboard />} />
    <Route path="/operations/complaints/:complaintId" element={<ComplaintRecord />} />
    <Route path="/operations/reconciliation" element={<ReconciliationHub />} />
    <Route path="/operations/failed-txns-dispute" element={<DisputesPage kind="failed" />} />
    <Route path="/operations/reconciliation/failed-txns" element={<MovedRedirect />} />
    <Route path="/operations/failed-txns-dispute/new" element={<FtdCreatePage />} />
    <Route path="/operations/reconciliation/failed-txns/new" element={<MovedRedirect />} />
    <Route path="/operations/failed-txns-dispute/:id" element={<FtdRecord />} />
    <Route path="/operations/reconciliation/failed-txns/:id" element={<MovedRedirect />} />
    <Route path="/operations/failed-txns-dispute/:id/edit" element={<FtdEditPage />} />
    <Route path="/operations/reconciliation/failed-txns/:id/edit" element={<MovedRedirect />} />
    <Route path="/operations/charge-back-dispute" element={<DisputesPage kind="chargeback" />} />
    <Route path="/operations/reconciliation/charge-back" element={<MovedRedirect />} />
    <Route path="/operations/charge-back-dispute/new" element={<CbForm />} />
    <Route path="/operations/reconciliation/charge-back/new" element={<MovedRedirect />} />
    <Route path="/operations/charge-back-dispute/import" element={<CbImport />} />
    <Route path="/operations/reconciliation/charge-back/import" element={<MovedRedirect />} />
    <Route path="/operations/charge-back-dispute/:id" element={<CbRecord />} />
    <Route path="/operations/reconciliation/charge-back/:id" element={<MovedRedirect />} />
    <Route path="/operations/charge-back-dispute/:id/edit" element={<CbRecord />} />
    <Route path="/operations/reconciliation/charge-back/:id/edit" element={<MovedRedirect />} />
    <Route path="/operations/franchise-uploads" element={<FranchiseUploadsPage />} />
  </>
)

// Menu entries already exist in the shell (Service group); nothing renamed.
export const nav = []
