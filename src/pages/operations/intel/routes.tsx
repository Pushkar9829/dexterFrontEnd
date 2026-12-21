import { lazy } from 'react'
import { Route } from 'react-router-dom'
const Permissions = lazy(() => import('./Permissions'))
export const opsIntelRoutes = [
  <Route key="ops-permissions" path="/operations/permissions" element={<Permissions />} />,
]

export const opsIntelCrumbs: Record<string, string[]> = {
  '/operations/ai-overview': ['Operations', 'AI Overview'],
  '/operations/mis': ['Operations', 'MIS & Reports'],
  '/operations/permissions': ['Operations', 'Permissions'],
  '/operations/masters': ['Operations', 'Master Data'],
  '/operations/complaint-master': ['Operations', 'Complaint Master'],
}
