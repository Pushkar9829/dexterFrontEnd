// Legal (v2). Same paths as the current app (src/pages/legal/routes.tsx); every current Legal path is rebuilt here.
// Not rebuilt (current screen, unchanged): the franchisee mobile-app preview at /franchisee-app, mounted behind a
// gate that waits for the legal records (the current screen crashes when opened before they load).
import { lazy } from 'react'
import { Navigate, Route, useSearchParams } from 'react-router-dom'

const LegalDocuments = lazy(() => import('./LegalDocuments'))
const SiteRegister = lazy(() => import('./SiteRegister'))
const SiteRecord = lazy(() => import('./SiteRecord'))
const DocumentRecord = lazy(() => import('./DocumentRecord'))
const DocumentAuditRedirect = lazy(() => import('./DocumentRecord').then((m) => ({ default: m.DocumentAuditRedirect })))
const PvcList = lazy(() => import('./PvcList'))
const PvcRecord = lazy(() => import('./PvcRecord'))
const PvcForm = lazy(() => import('./PvcForm'))
const PvcCompliance = lazy(() => import('./PvcCompliance'))
const PvcPersons = lazy(() => import('./PvcPersons'))
const PvcPersonRecord = lazy(() => import('./PvcPersonRecord'))
const PvcReminders = lazy(() => import('./PvcReminders'))
const PvcOverrides = lazy(() => import('./PvcOverrides'))
const PvcPolicy = lazy(() => import('./PvcPolicy'))
const ChequeList = lazy(() => import('./ChequeList'))
const ChequeRecord = lazy(() => import('./ChequeRecord'))
const ChequeForm = lazy(() => import('./ChequeForm'))
const OtherList = lazy(() => import('./OtherList'))
const OtherRecord = lazy(() => import('./OtherRecord'))
const OtherForm = lazy(() => import('./OtherForm'))
const FranchiseeAppGate = lazy(() => import('./FranchiseeAppGate'))

/** The separate LOI / Affidavit / Agreement lists and their "Add" forms open the one documents list (keeps ?source=report). */
function KindRedirect({ kind, upload = false }: { kind: string; upload?: boolean }) {
  const [params] = useSearchParams()
  const q = new URLSearchParams(params)
  q.set('kind', kind)
  if (upload) q.set('upload', kind)
  return <Navigate to={`/legal?${q}`} replace />
}

const kinds: [string, string][] = [
  ['loi', 'LOI'],
  ['affidavit', 'AFF'],
  ['agreement', 'AGR'],
]

export const routes = (
  <>
    <Route path="/legal" element={<LegalDocuments />} />
    <Route path="/franchisee-app" element={<FranchiseeAppGate />} />
    <Route path="/franchisee-app/:docId" element={<FranchiseeAppGate />} />
    <Route path="/legal/data" element={<SiteRegister />} />
    {kinds.map(([path, kind]) => (
      <Route key={path} path={`/legal/${path}`} element={<KindRedirect kind={kind} />} />
    ))}
    {kinds.flatMap(([path, kind]) => [
      <Route key={`${path}-new`} path={`/legal/${path}/new`} element={<KindRedirect kind={kind} upload />} />,
      <Route key={`${path}-add`} path={`/legal/${path}/add`} element={<KindRedirect kind={kind} upload />} />,
    ])}

    {['fm-checks', 'cheques'].flatMap((base) => [
      <Route key={`${base}`} path={`/legal/${base}`} element={<ChequeList />} />,
      <Route key={`${base}-new`} path={`/legal/${base}/new`} element={<ChequeForm />} />,
      <Route key={`${base}-add`} path={`/legal/${base}/add`} element={<ChequeForm />} />,
      <Route key={`${base}-rec`} path={`/legal/${base}/:id`} element={<ChequeRecord />} />,
      <Route key={`${base}-edit`} path={`/legal/${base}/:id/edit`} element={<ChequeForm />} />,
    ])}

    <Route path="/legal/pvc" element={<PvcList />} />
    <Route path="/legal/pvc/compliance" element={<PvcCompliance />} />
    <Route path="/legal/pvc/persons" element={<PvcPersons />} />
    <Route path="/legal/pvc/persons/:personId" element={<PvcPersonRecord />} />
    <Route path="/legal/pvc/reminders" element={<PvcReminders />} />
    <Route path="/legal/pvc/overrides" element={<PvcOverrides />} />
    <Route path="/legal/pvc/policy" element={<PvcPolicy />} />
    {/* "My Police Verification Report" page removed (client, 09.12.2026): PVC is kept in the Legal PVC register. */}
    <Route path="/my-pvc" element={<Navigate to="/legal/pvc" replace />} />
    <Route path="/legal/pvc/new" element={<PvcForm />} />
    <Route path="/legal/pvc/add" element={<PvcForm />} />
    <Route path="/legal/pvc/:id" element={<PvcRecord />} />
    <Route path="/legal/pvc/:id/edit" element={<PvcForm />} />

    <Route path="/legal/other-documents" element={<OtherList />} />
    <Route path="/legal/other-documents/new" element={<OtherForm />} />
    <Route path="/legal/other-documents/add" element={<OtherForm />} />
    <Route path="/legal/other-documents/:id" element={<OtherRecord />} />
    <Route path="/legal/other-documents/:id/edit" element={<OtherForm />} />

    <Route path="/legal/:siteId" element={<SiteRecord />} />
    <Route path="/legal/:siteId/documents/:docId" element={<DocumentRecord />} />
    <Route path="/legal/:siteId/documents/:docId/audit" element={<DocumentAuditRedirect />} />
  </>
)

// client 13.12.2026: boxes Overview, Legal documents, Cheques, Other legal documents. Legal sites is reached from a
// site record. client 14.12.2026: PVC has its own box again (before Other legal documents), not a Legal documents tab.
export const nav = [
  { path: '/legal', label: 'Legal documents', icon: 'scale', group: 'Legal', keywords: 'loi affidavit agreement kyc pvc police verification bank mandate signed upload review approve reject courier revision' },
  { path: '/legal/fm-checks', label: 'Cheques (FM checks)', icon: 'banknote', group: 'Legal', keywords: 'fm cheques pod hitachi dexter acknowledgement' },
  { path: '/legal/pvc', label: 'Police Verification Report (PVC)', icon: 'shield', group: 'Legal', keywords: 'pvc police verification certificate persons compliance reminders expiry' },
  { path: '/legal/other-documents', label: 'Other legal documents', icon: 'folder', group: 'Legal', keywords: 'bank mandate power of attorney noc indemnity rent deed board resolution' },
]
