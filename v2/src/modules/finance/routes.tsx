import { lazy } from 'react'
import { Moved } from '~/shell/pathMoves'
import { MovedRedirect } from '~/lib/MovedRedirect'
import { Navigate, Route, useLocation, useParams } from 'react-router-dom'
import { reg, type Register } from './registers'

const Overview = lazy(() => import('./FinanceOverview'))
const List = lazy(() => import('./RegisterList'))
const Record = lazy(() => import('./RegisterRecord'))
const CompanySettings = lazy(() => import('./CompanySettings'))
const SettlementAccountHub = lazy(() => import('./AccountHub').then((m) => ({ default: m.SettlementAccountHub })))
const GstMonthlyRun = lazy(() => import('./GstEngine').then((m) => ({ default: m.GstMonthlyRun })))
const GstExceptions = lazy(() => import('./GstEngine').then((m) => ({ default: m.GstExceptions })))
const GstPayments = lazy(() => import('./GstEngine').then((m) => ({ default: m.GstPayments })))
const GstDispatchLog = lazy(() => import('./GstEngine').then((m) => ({ default: m.GstDispatchLog })))
const GstInvoiceReport = lazy(() => import('./GstInvoiceReport'))
const AccountManagementHub = lazy(() => import('./FinanceHubs').then((m) => ({ default: m.AccountManagementHub })))
const SettlementBankHub = lazy(() => import('./FinanceHubs').then((m) => ({ default: m.SettlementBankHub })))
const GstHub = lazy(() => import('./FinanceHubs').then((m) => ({ default: m.GstHub })))
const GstInvoiceHub = lazy(() => import('./FinanceHubs').then((m) => ({ default: m.GstInvoiceHub })))
const HrPaymentsHub = lazy(() => import('./FinanceHubs').then((m) => ({ default: m.HrPaymentsHub })))

/** Old URL → new URL, keeping :id and the query string (plus `add`, e.g. mode=edit). */
function Redirect({ to, add }: { to: string; add?: Record<string, string> }) {
  const { id = '' } = useParams()
  const { search } = useLocation()
  const q = new URLSearchParams(search)
  for (const [k, v] of Object.entries(add ?? {})) q.set(k, v)
  const qs = q.toString()
  return <Navigate to={`${to.replace(':id', encodeURIComponent(id))}${qs ? `?${qs}` : ''}`} replace />
}

const register = (cfg: Register) => [
  <Route key={`${cfg.key}-list`} path={cfg.list} element={<List key={cfg.key} cfg={cfg} />} />,
  <Route key={`${cfg.key}-new`} path={`${cfg.recordBase}/new`} element={<Record key={`${cfg.key}-new`} cfg={cfg} />} />,
  <Route key={`${cfg.key}-id`} path={`${cfg.recordBase}/:id`} element={<Record cfg={cfg} />} />,
]
/** Alias list / new / :id paths that now live at the register's own paths. */
const alias = (from: string, cfg: Register) => [
  <Route key={`${from}-l`} path={from} element={<Redirect to={cfg.list} />} />,
  <Route key={`${from}-n`} path={`${from}/new`} element={<Redirect to={`${cfg.recordBase}/new`} />} />,
  <Route key={`${from}-i`} path={`${from}/:id`} element={<Redirect to={`${cfg.recordBase}/:id`} />} />,
]

const sd = reg('security-deposits')
const clf = reg('clf')
const gst = reg('gst-invoices')
const map = reg('settlement-mappings')
const acr = reg('ac-change-requests')
const ao = reg('account-openings')
const tds = reg('tds-compliance')

export const routes = (
  <>
    <Route path="/finance" element={<Overview />} />
    <Route path="/system-configuration/company-settings" element={<CompanySettings />} />
    <Route path="/finance/company-settings" element={<Moved />} />
    {/* Settlement account / Payout account: New account mapping || Change request (client 07.12.2026) */}
    <Route path="/finance/settlement-account" element={<SettlementAccountHub />} />
    {/* GST engine tabs (beside Invoices and GST mapping) */}
    <Route path="/finance/gst-invoices/monthly-run" element={<GstMonthlyRun />} />
    <Route path="/finance/gst-invoices/exceptions" element={<GstExceptions />} />
    <Route path="/finance/gst-invoices/payments" element={<GstPayments />} />
    <Route path="/finance/gst-invoices/dispatch-log" element={<GstDispatchLog />} />
    {['security-deposits', 'clf', 'gst-invoices', 'gst-mappings', 'settlement-mappings', 'ac-change-requests', 'account-openings', 'settlement-banks', 'payout-accounts', 'tds-compliance', 'salaries', 'staff-expenses', 'overage-payments', 'icici-sr'].flatMap((k) => register(reg(k)))}

    {/* hubs of tiles → the first list of the group */}
    <Route path="/finance/account-management" element={<AccountManagementHub />} />
    <Route path="/finance/settlement-bank" element={<SettlementBankHub />} />
    <Route path="/finance/account-management/settlement-bank" element={<Redirect to={map.list} />} />
    <Route path="/finance/hr-payments" element={<HrPaymentsHub />} />
    <Route path="/finance/gst" element={<GstHub />} />
    <Route path="/finance/gst/invoice" element={<GstInvoiceHub />} />

    {/* GST: the invoice list / entry / legacy screens were three versions of one register */}
    <Route path="/finance/gst/invoice/data" element={<Redirect to={gst.list} />} />
    <Route path="/finance/gst/invoice/new" element={<Redirect to="/finance/gst-invoices/new" />} />
    <Route path="/finance/gst/invoice/:id/edit" element={<Redirect to="/finance/gst-invoices/:id" add={{ mode: 'edit' }} />} />
    <Route path="/finance/gst/legacy-list" element={<Redirect to={gst.list} />} />
    <Route path="/finance/gst/legacy-record/:id" element={<Redirect to="/finance/gst-invoices/:id" />} />

    {/* 21.12.2026: old addresses → the ones that match the breadcrumbs (lib/pathAlias) */}
    <Route path="/finance/settlement-bank/account-opening" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/account-opening/new" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/account-opening/:id" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/account-mapping" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/account-mapping/new" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/account-mapping/:id" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/ac-change-request" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/ac-change-request/new" element={<MovedRedirect />} />
    <Route path="/finance/settlement-bank/ac-change-request/:id" element={<MovedRedirect />} />
    <Route path="/finance/gst/mapping" element={<MovedRedirect />} />
    <Route path="/finance/gst/mapping/new" element={<MovedRedirect />} />
    <Route path="/finance/gst/mapping/:id" element={<MovedRedirect />} />
    <Route path="/finance/gst/invoices" element={<MovedRedirect />} />
    <Route path="/finance/gst/monthly-run" element={<MovedRedirect />} />
    <Route path="/finance/gst/exceptions" element={<MovedRedirect />} />
    <Route path="/finance/gst/payments" element={<MovedRedirect />} />
    <Route path="/finance/gst/dispatch-log" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/salary" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/salary/new" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/salary/:id" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/expenses" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/expenses/new" element={<MovedRedirect />} />
    <Route path="/finance/hr-payments/expenses/:id" element={<MovedRedirect />} />
    <Route path="/finance/gst/new" element={<Redirect to="/finance/gst-invoices/new" />} />
    <Route path="/finance/gst/:id" element={<Redirect to="/finance/gst-invoices/:id" />} />

    {/* same registers under other menus */}
    {alias('/finance/account-management/settlement-bank/account-mapping', map)}
    {alias('/finance/account-management/settlement-bank/ac-change-request', acr)}
    {alias('/finance/account-management/settlement-bank/account-opening', ao)}
    <Route path="/finance/account-management/tds-compliance" element={<Redirect to={tds.list} />} />
    {alias('/operations/security-deposit', sd)}
    {alias('/operations/daily-operations/clf', clf)}
    {alias('/operations/clf', clf)}

    {/* Reports & MIS: view-only lists (no new / edit / approve) */}
    <Route path="/reports/financial/sd" element={<List key="sd-report" cfg={sd} report />} />
    <Route path="/reports/financial/clf" element={<List key="clf-report" cfg={clf} report />} />
    {/* client 14.12.2026: GST invoice database (Sumit's GST Invoice Data), view + download only */}
    <Route path="/finance/gst/invoice-report" element={<GstInvoiceReport />} />
  </>
)

export const nav = [
  { path: '/finance/tds-compliance', label: 'TDS', icon: 'fileText', group: 'Money', keywords: 'tds letters certificate form 16a upload compliance 194n 194c form 15g challan bsr' },
  { path: '/system-configuration/company-settings', label: 'Company settings', icon: 'settings', group: 'Settings', keywords: 'company gstin pan bill to invoice sac hsn bank accounts debit payout source financial year banks' },
]
