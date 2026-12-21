import { lazy } from 'react'
import { Route, useParams } from 'react-router-dom'
const DailyCbrPage = lazy(() => import('./DailyCbr'))
// keyed by record id so prev / next day navigation starts with a clean (non-editing) state
function DailyRoute() {
  const { recordId = '' } = useParams()
  return <DailyCbrPage key={recordId} />
}

export const cbrRoutes = [
  <Route key="cbr-daily" path="/cbr/consolidated/daily/:recordId" element={<DailyRoute />} />,
]
