import { lazy } from 'react'
import { Route } from 'react-router-dom'
const TxnDataDaily = lazy(() => import('./TxnDataDaily'))
export const operationsRoutes = [
  // Cash Loading Module: Hub tiles, Overview report (SF), and Register
  <Route key="ops-txn-new" path="/operations/txn-data/new" element={<TxnDataDaily />} />,
  <Route key="ops-txn-daily" path="/operations/txn-data/daily" element={<TxnDataDaily />} />,
]

