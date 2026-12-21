import { lazy } from 'react'
import { Route } from 'react-router-dom'
const TxnDataDaily = lazy(() => import('../operations/TxnDataDaily'))
const Placeholder = lazy(() => import('../Placeholder'))
export const complaintRoutes = [
  <Route key="ops-txn-new" path="/operations/txn-data/new" element={<TxnDataDaily />} />,
  <Route key="ops-txn-daily" path="/operations/txn-data/daily" element={<TxnDataDaily />} />,
  <Route key="ops-txn-edit" path="/operations/txn-data/:atmId" element={<TxnDataDaily />} />,
  <Route key="ops-daak" path="/operations/daak" element={<Placeholder />} />,
]
