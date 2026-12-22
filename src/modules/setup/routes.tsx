// Setup (v2): the Setup hub and its sub-hubs, SLA rules, escalation hierarchy, organisation units, the complaint type
// master (/setup/complaint-types) and the workflow
// engine screens (email templates, email log, hierarchy & escalation, notifications, address master, installation
// checklists, workflow audit). Same paths as the current app, so links, bookmarks and lib/rbac routeBlock still apply.
// Not here: /work-management/workflow-tasks (Work management area).
import { Moved } from '@/shell/pathMoves'
import { MovedRedirect } from '@/lib/MovedRedirect'
import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'

const BusinessSettingsHub = lazy(() => import('./config/SetupHome').then((m) => ({ default: m.BusinessSettingsHub })))
const SlaRules = lazy(() => import('./config/SlaRules'))
const EscalationHierarchy = lazy(() => import('./config/EscalationHierarchy'))
const OrgUnitList = lazy(() => import('./config/OrgUnitList'))
const ComplaintTypes = lazy(() => import('./config/ComplaintTypes'))
const Masters = lazy(() => import('./config/Masters'))
const DesignSystem = lazy(() => import('./config/DesignSystem'))

const EmailTemplates = lazy(() => import('./workflow/EmailTemplates'))
const EmailTemplateForm = lazy(() => import('./workflow/EmailTemplateForm'))
const Hierarchy = lazy(() => import('./workflow/Hierarchy'))
const EmailLog = lazy(() => import('./workflow/EmailLog'))
const Notifications = lazy(() => import('./workflow/Notifications'))
const AddressMaster = lazy(() => import('./workflow/AddressMaster'))
const WorkflowAudit = lazy(() => import('./workflow/WorkflowAudit'))

export const routes = (
  <>
    {/* Setup removed (client, 17.12.2026): its settings are final; old links land on System Configuration. */}
    <Route path="/setup" element={<Navigate to="/section/system-configuration" replace />} />
    <Route path="/system-configuration/sla-rules" element={<SlaRules />} />
    <Route path="/setup/sla-rules" element={<Moved />} />
    <Route path="/setup/escalation-matrix" element={<Navigate to="/system-configuration/escalation-contacts" replace />} />
    <Route path="/system-configuration/escalation-contacts" element={<EscalationHierarchy />} />
    <Route path="/setup/escalation-matrix/hierarchy" element={<Moved />} />
    <Route path="/system-configuration/business-settings" element={<BusinessSettingsHub />} />
    <Route path="/setup/business-settings" element={<Moved />} />
    <Route path="/system-configuration/organization-units" element={<OrgUnitList />} />
    <Route path="/setup/business-settings/org-unit" element={<Moved />} />
    <Route path="/system-configuration/complaint-types" element={<ComplaintTypes />} />
    <Route path="/setup/complaint-types" element={<Moved />} />
    {/* Masters: every dropdown list (generalises Master Data › Categories, which now redirects here). */}
    <Route path="/system-configuration/masters-dropdownlist" element={<Masters />} />
    <Route path="/setup/masters" element={<Moved />} />
    <Route path="/system-configuration/masters" element={<Moved />} />
    {/* 21.12.2026: living style guide (docs/ui-design-system.md). Opened by address only, not in the menu. */}
    <Route path="/system-configuration/design-system" element={<DesignSystem />} />

    <Route path="/communication-hub/email-templates" element={<EmailTemplates />} />
    <Route path="/communication-hub/email-templates/new" element={<EmailTemplateForm />} />
    <Route path="/communication-hub/email-templates/:code" element={<EmailTemplateForm />} />
    <Route path="/system-configuration/hierarchy" element={<Hierarchy />} />
    <Route path="/setup/hierarchy" element={<Moved />} />
    <Route path="/communication-hub/email-log" element={<EmailLog />} />
    <Route path="/setup/email-templates/*" element={<MovedRedirect />} />
    <Route path="/setup/email-log" element={<MovedRedirect />} />
    <Route path="/system-configuration/notifications" element={<Notifications />} />
    <Route path="/setup/notifications" element={<Moved />} />
    <Route path="/system-configuration/address-master" element={<AddressMaster />} />
    <Route path="/setup/address-master" element={<Moved />} />
    {/* Installation checklists are final (17.12.2026): no edit screen. */}
    <Route path="/setup/checklists" element={<Navigate to="/setup" replace />} />
    <Route path="/system-configuration/workflow-audit" element={<WorkflowAudit />} />
    <Route path="/setup/workflow-audit" element={<Moved />} />
  </>
)

export const nav: { path: string; label: string; icon: string; group: string; keywords?: string }[] = []
