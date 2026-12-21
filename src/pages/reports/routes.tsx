import { Navigate, Route } from 'react-router-dom'
export const reportRoutes = [
  <Route key="reports-financial-index" path="/reports/financial" element={<Navigate to="/reports/financial/bs" replace />} />,
]
