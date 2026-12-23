// Workflow tasks: the central task list of every module.
import { lazy } from 'react'
import { Route } from 'react-router-dom'
import { MovedRedirect } from '@/lib/MovedRedirect'
import type { ModuleNav } from '@/modules'

const WorkflowTasks = lazy(() => import('./WorkflowTasks'))
const TaskHistory = lazy(() => import('./TaskHistory'))

export const routes = (
  <>
    <Route path="/communication-hub/workflow-tasks" element={<WorkflowTasks />} />
    <Route path="/communication-hub/workflow-tasks/:taskId" element={<TaskHistory />} />
    <Route path="/work-management/workflow-tasks" element={<MovedRedirect />} />
  </>
)

export const nav: ModuleNav[] = [
  {
    path: '/communication-hub/workflow-tasks',
    label: 'Workflow tasks',
    icon: 'listChecks',
    group: 'Overview',
    keywords: 'workflow task escalation reassign complete overdue sla module event engine',
  },
]
