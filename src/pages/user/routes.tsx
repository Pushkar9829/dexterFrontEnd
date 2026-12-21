import { lazy } from 'react'
import { Route } from 'react-router-dom'
const SupportTickets = lazy(() => import('./SupportTickets'))
export const userRoutes = [
  <Route key="user-tickets" path="/user/tickets" element={<SupportTickets />} />,
]
