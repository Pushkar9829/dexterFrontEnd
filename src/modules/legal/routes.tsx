// Legal (v2). Same paths as the current app (src/pages/legal/routes.tsx); every current Legal path is rebuilt here.
// Not rebuilt (current screen, unchanged): the franchisee mobile-app preview at /franchisee-app, mounted behind a
// gate that waits for the legal records (the current screen crashes when opened before they load).
import { lazy } from 'react'
import { Navigate, Route, useLocation, useSearchParams } from 'react-router-dom'
import { MovedRedirect } from '@/lib/MovedRedirect'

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
  return <Navigate to={`/legal/documents?${q}`} replace />
}

/** 21.12.2026: a site's legal record moved from /legal/<site>… to /legal/sites/<site>… (keeps ?query and #hash). */
function SiteMoved() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={`${pathname.replace(/^\/legal\//, '/legal/sites/')}${search}${hash}`} replace />
}

const kinds: [string, string][] = [
  ['loi', 'LOI'],
  ['affidavit', 'AFF'],
  ['agreement', 'AGR'],
]

export const routes = (
  <>
    {/* 21.12.2026 (client): every page sits at its breadcrumb address; the old ones redirect (lib/pathAlias). */}
    <Route path="/legal/documents" element={<LegalDocuments />} />
    <Route path="/legal" element={<MovedRedirect />} />
    <Route path="/franchisee-app" element={<FranchiseeAppGate />} />
    <Route path="/franchisee-app/:docId" element={<FranchiseeAppGate />} />
    <Route path="/legal/sites" element={<SiteRegister />} />
    <Route path="/legal/data" element={<MovedRedirect />} />
    {kinds.map(([path, kind]) => (
      <Route key={path} path={`/legal/${path}`} element={<KindRedirect kind={kind} />} />
    ))}
    {kinds.flatMap(([path, kind]) => [
      <Route key={`${path}-new`} path={`/legal/${path}/new`} element={<KindRedirect kind={kind} upload />} />,
      <Route key={`${path}-add`} path={`/legal/${path}/add`} element={<KindRedirect kind={kind} upload />} />,
    ])}

    <Route path="/legal/cheques" element={<ChequeList />} />
    <Route path="/legal/cheques/new" element={<ChequeForm />} />
    <Route path="/legal/cheques/add" element={<ChequeForm />} />
    <Route path="/legal/cheques/:id" element={<ChequeRecord />} />
    <Route path="/legal/cheques/:id/edit" element={<ChequeForm />} />
    {['', '/new', '/add', '/:id', '/:id/edit'].map((p) => (
      <Route key={`fm${p}`} path={`/legal/fm-checks${p}`} element={<MovedRedirect />} />
    ))}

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

    <Route path="/legal/sites/:siteId" element={<SiteRecord />} />
    <Route path="/legal/sites/:siteId/documents/:docId" element={<DocumentRecord />} />
    <Route path="/legal/sites/:siteId/documents/:docId/audit" element={<DocumentAuditRedirect />} />
    <Route path="/legal/:siteId" element={<SiteMoved />} />
    <Route path="/legal/:siteId/documents/:docId" element={<SiteMoved />} />
    <Route path="/legal/:siteId/documents/:docId/audit" element={<SiteMoved />} />
  </>
)

// client 13.12.2026: boxes Overview, Legal documents, Cheques, Other legal documents. Legal sites is reached from a
// site record. client 14.12.2026: PVC has its own box again (before Other legal documents), not a Legal documents tab.
export const nav = [
  {
    path: '/legal/documents',
    label: 'Legal documents',
    icon: 'scale',
    group: 'Legal',
    keywords: 'loi affidavit agreement kyc pvc police verification bank mandate signed upload review approve reject courier revision',
  },
  {
    path: '/legal/cheques',
    label: 'Cheques (FM checks)',
    icon: 'banknote',
    group: 'Legal',
    keywords: 'fm cheques pod hitachi dexter acknowledgement',
  },
  {
    path: '/legal/pvc',
    label: 'Police Verification Report (PVC)',
    icon: 'shield',
    group: 'Legal',
    keywords: 'pvc police verification certificate persons compliance reminders expiry',
  },
  {
    path: '/legal/other-documents',
    label: 'Other legal documents',
    icon: 'folder',
    group: 'Legal',
    keywords: 'bank mandate power of attorney noc indemnity rent deed board resolution',
  },
]
