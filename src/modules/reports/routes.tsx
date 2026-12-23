// Reports & MIS report screens that the catalogue (/reports, module admin) opens: Monthly TXNs, Monthly CBR MIS,
// charge-back disputes and the Financial Report sheets (BS, Axis & ICD, CLF, SD records, FFM EOD, Overage deposit,
// DLR2, DLR3). Same paths as the current app (pages/reports/routes.tsx). The SD and CLF *lists* under
// /reports/financial/sd and /clf belong to the finance module (static paths outrank /reports/financial/:report).
import { lazy } from 'react'
import { Navigate, Route, useLocation } from 'react-router-dom'

const KpiKra = lazy(() => import('@/modules/organisation/KpiKra'))
const MonthlyTxns = lazy(() => import('./MonthlyTxns'))
const MonthlyCbrMis = lazy(() => import('./MonthlyCbrMis'))
// client UAT 15.12.2026: the stored CBR entries, denomination-wise, view + download only
const CbrDatabase = lazy(() => import('./CbrDatabase'))
// Same list the current app mounts here (ChargeBackDisputeList) — v2 version owned by the service module.
const DisputesPage = lazy(() => import('@/modules/service/disputes/DisputesPage'))
const SheetList = lazy(() => import('./financial/SheetPages').then((m) => ({ default: m.SheetListPage })))
const SheetRecord = lazy(() => import('./financial/SheetPages').then((m) => ({ default: m.SheetRecordPage })))
const DlrSummary = lazy(() => import('./financial/Dlr').then((m) => ({ default: m.DlrSummaryPage })))
const DlrDetail = lazy(() => import('./financial/Dlr').then((m) => ({ default: m.DlrDetailPage })))

/** /reports/financial → the first sheet, keeping the query string (e.g. ?source=report). */
function FinancialIndex() {
  const { search } = useLocation()
  return <Navigate to={`/reports/financial/bs${search}`} replace />
}

export const routes = (
  <>
    <Route path="/mis-and-reports/kpi-kra" element={<KpiKra />} />
    <Route path="/reports/monthly-txns" element={<MonthlyTxns key="monthly-txns" />} />
    <Route path="/reports/txn-data-report" element={<MonthlyTxns key="txn-data-report" />} />
    <Route path="/reports/monthly-cbr" element={<MonthlyCbrMis key="monthly-cbr" />} />
    <Route path="/reports/monthly-cbr-mis" element={<MonthlyCbrMis key="monthly-cbr-mis" />} />
    <Route path="/reports/cbr-database" element={<CbrDatabase />} />
    <Route path="/reports/charge-back" element={<DisputesPage key="charge-back" kind="chargeback" />} />
    <Route path="/reports/chargeback-disputes" element={<DisputesPage key="chargeback-disputes" kind="chargeback" />} />

    <Route path="/reports/financial" element={<FinancialIndex />} />
    <Route path="/reports/financial/dlr2" element={<DlrSummary key="dlr2" kind="dlr2" />} />
    <Route path="/reports/financial/dlr3" element={<DlrSummary key="dlr3" kind="dlr3" />} />
    <Route path="/reports/financial/dlr2/:atmId" element={<DlrDetail key="dlr2" kind="dlr2" />} />
    <Route path="/reports/financial/dlr3/:atmId" element={<DlrDetail key="dlr3" kind="dlr3" />} />
    <Route path="/reports/financial/:report" element={<SheetList />} />
    <Route path="/reports/financial/:report/:recordId" element={<SheetRecord />} />
  </>
)

export const nav = []
