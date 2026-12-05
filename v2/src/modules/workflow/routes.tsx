// Workflow (v2): the central workflow task list of the Work management area. Same path as the current app, so links
// from notifications, bookmarks and lib/rbac routeBlock still apply. The workflow engine's setup screens (email
// templates, hierarchy, email log, notifications…) live in the Setup module.
import { lazy } from 'react'
import { Route } from 'react-router-dom'
import type { ModuleNav } from '~/modules'

const WorkflowTasks = lazy(() => import('./WorkflowTasks'))

export const routes = (
  <>
    {/* layout + index form, so this screen outranks any current-app layout route at the same path */}
    <Route path="/work-management/workflow-tasks">
      <Route index element={<WorkflowTasks />} />
    </Route>
  </>
)

export const nav: ModuleNav[] = [
  { path: '/work-management/workflow-tasks', label: 'Workflow tasks', icon: 'listChecks', group: 'Overview', keywords: 'workflow task escalation reassign complete overdue sla module event engine' },
]
