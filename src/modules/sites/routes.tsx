// Sites & projects (v2). Same paths as the current app, so lib/rbac routeBlock (Master Data access for Finance /
// Legal / Project roles) applies unchanged. Includes the Master Data hub pages (hub/*) and Site installation
// (installation/*); v1 mounts them as plain routes, so these plain routes take precedence.
import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'
import { MovedRedirect } from '@/lib/MovedRedirect'

const SitesList = lazy(() => import('./SitesList'))
const SiteRecord = lazy(() => import('./SiteRecord'))
const ProjectAuditRedirect = lazy(() => import('./SiteRecord').then((m) => ({ default: m.ProjectAuditRedirect })))
const ProjectsList = lazy(() => import('./ProjectsList'))
const ProjectsInsights = lazy(() => import('./ProjectsInsights'))
const MasterOverview = lazy(() => import('./hub/MasterOverview'))
const EngineerMapping = lazy(() => import('./hub/EngineerMapping'))
const ManagerMapping = lazy(() => import('./hub/ManagerMapping'))
const StaffMapping = lazy(() => import('./hub/StaffMapping'))
const LegalTracking = lazy(() => import('./hub/LegalTracking'))
const TisRegister = lazy(() => import('./hub/TisRegister'))
const AccountMapping = lazy(() => import('./hub/AccountMapping'))
const AuditLog = lazy(() => import('./hub/AuditLog'))
const InstallationList = lazy(() => import('./installation/InstallationList'))
const InstallationRecord = lazy(() => import('./installation/InstallationRecord'))

export const routes = (
  <>
    <Route path="/master-data" element={<MasterOverview />} />
    <Route path="/master-data/overview" element={<MasterOverview />} />
    {/* Site setup tracker merged into the Sites & Projects Overview. */}
    <Route path="/master-data/setup-tracker" element={<Navigate to="/section/projects/overview#setup-tracker" replace />} />
    {/* 21.12.2026: the Projects pages live under /projects/…; the old addresses redirect (see lib/pathAlias). */}
    <Route path="/projects/engineer-mapping" element={<EngineerMapping />} />
    <Route path="/projects/manager-mapping" element={<ManagerMapping />} />
    <Route path="/projects/tis-register" element={<TisRegister />} />
    <Route path="/projects/site-master" element={<SitesList />} />
    <Route path="/projects/site-master/new" element={<Navigate to="/projects/site-master" replace />} />
    <Route path="/projects/site-master/:siteId" element={<SiteRecord entry="sites" />} />
    <Route path="/master-data/engineers" element={<MovedRedirect />} />
    <Route path="/master-data/managers" element={<MovedRedirect />} />
    <Route path="/franchise/staff-mapping" element={<StaffMapping />} />
    {/* Category masters moved into System Configuration › Masters (all dropdown lists, grouped by section). */}
    <Route path="/master-data/categories" element={<Navigate to="/system-configuration/masters-dropdownlist" replace />} />
    <Route path="/master-data/legal-tracking" element={<LegalTracking />} />
    <Route path="/master-data/tis" element={<MovedRedirect />} />
    <Route path="/master-data/accounts" element={<AccountMapping />} />
    <Route path="/master-data/audit" element={<AuditLog />} />
    <Route path="/master-data/sites" element={<MovedRedirect />} />
    {/* Site lifecycle page removed (client, 09.12.2026) — old links land on Site master. */}
    <Route path="/master-data/lifecycle" element={<Navigate to="/projects/site-master" replace />} />
    {/* Sites are created only by approving a franchise application with its Site Number (no manual "Add site"). */}
    <Route path="/master-data/sites/new" element={<MovedRedirect />} />
    <Route path="/master-data/sites/:siteId" element={<MovedRedirect />} />
    <Route path="/master-data/sites/:siteId/*" element={<MovedRedirect />} />

    {/* The Projects hub of tiles is replaced by the list. */}
    <Route path="/projects" element={<Navigate to="/projects/active" replace />} />
    <Route path="/projects/ai-overview" element={<ProjectsInsights />} />
    <Route path="/projects/active" element={<ProjectsList />} />
    <Route path="/projects/complete" element={<ProjectsList />} />
    <Route path="/projects/incomplete" element={<ProjectsList />} />
    <Route path="/projects/closed" element={<ProjectsList />} />
    <Route path="/projects/archived" element={<ProjectsList />} />
    <Route path="/projects/other" element={<ProjectsList />} />
    <Route path="/projects/other/closed" element={<ProjectsList />} />
    <Route path="/projects/active/:projectId" element={<SiteRecord entry="projects" />} />
    <Route path="/projects/archived/:projectId" element={<SiteRecord entry="projects" />} />
    <Route path="/projects/active/:projectId/audit" element={<ProjectAuditRedirect />} />
    <Route path="/projects/archived/:projectId/audit" element={<ProjectAuditRedirect />} />

    <Route path="/projects/installation" element={<InstallationList />} />
    <Route path="/projects/installation/new" element={<InstallationRecord />} />
    <Route path="/projects/installation/:id" element={<InstallationRecord />} />
    <Route path="/projects/site-readiness/site-number" element={<InstallationRecord />} />
  </>
)

// The menu already lists Sites (/master-data/sites), Projects (/projects/active) and Site installation.
export const nav: { path: string; label: string; icon: string; group: string; keywords?: string }[] = []
