import { lazy } from 'react'
import { Route } from 'react-router-dom'
const FranchiseeApp = lazy(() => import('./FranchiseeApp'))
const AddLoi = lazy(() => import('./AddLoi'))
const LoiList = lazy(() => import('./LoiList'))
const AffidavitList = lazy(() => import('./AffidavitList'))
const AddAffidavit = lazy(() => import('./AddAffidavit'))
const AgreementList = lazy(() => import('./AgreementList'))
const AddAgreement = lazy(() => import('./AddAgreement'))
const FmChecksList = lazy(() => import('./FmChecksList'))
const FmChecksForm = lazy(() => import('./FmChecksForm'))
const FmChecksRecord = lazy(() => import('./FmChecksRecord'))
export const legalRoutes = [
  <Route key="legal-loi-new" path="/legal/loi/new" element={<AddLoi />} />,
  <Route key="legal-loi-add" path="/legal/loi/add" element={<AddLoi />} />,
  <Route key="legal-loi" path="/legal/loi" element={<LoiList />} />,
  <Route key="legal-affidavit-new" path="/legal/affidavit/new" element={<AddAffidavit />} />,
  <Route key="legal-affidavit-add" path="/legal/affidavit/add" element={<AddAffidavit />} />,
  <Route key="legal-affidavit" path="/legal/affidavit" element={<AffidavitList />} />,
  <Route key="legal-agreement-new" path="/legal/agreement/new" element={<AddAgreement />} />,
  <Route key="legal-agreement-add" path="/legal/agreement/add" element={<AddAgreement />} />,
  <Route key="legal-agreement" path="/legal/agreement" element={<AgreementList />} />,
  <Route key="legal-fm-checks-new" path="/legal/fm-checks/new" element={<FmChecksForm />} />,
  <Route key="legal-fm-checks-add" path="/legal/fm-checks/add" element={<FmChecksForm />} />,
  <Route key="legal-fm-checks-edit" path="/legal/fm-checks/:id/edit" element={<FmChecksForm />} />,
  <Route key="legal-fm-checks-detail" path="/legal/fm-checks/:id" element={<FmChecksRecord />} />,
  <Route key="legal-fm-checks" path="/legal/fm-checks" element={<FmChecksList />} />,
  <Route key="legal-cheques-new" path="/legal/cheques/new" element={<FmChecksForm />} />,
  <Route key="legal-cheques-add" path="/legal/cheques/add" element={<FmChecksForm />} />,
  <Route key="legal-cheques-edit" path="/legal/cheques/:id/edit" element={<FmChecksForm />} />,
  <Route key="legal-cheques-detail" path="/legal/cheques/:id" element={<FmChecksRecord />} />,
  <Route key="legal-cheques" path="/legal/cheques" element={<FmChecksList />} />,
  <Route key="franchisee-app" path="/franchisee-app" element={<FranchiseeApp />} />,
  <Route key="franchisee-app-doc" path="/franchisee-app/:docId" element={<FranchiseeApp />} />,
]

