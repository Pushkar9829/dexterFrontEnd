// Cash & ATM operations (module group `operations`): CBR and cash loading registers, EOD.
// Each route sits at the current app's path and replaces that screen; everything not listed here keeps
// running as the current screen (see modules/04-operations.md for the parity checklist).
import { lazy } from 'react'
import { MovedRedirect } from '@/lib/MovedRedirect'
import { Navigate, Route, useLocation } from 'react-router-dom'

/** Old EOD verification address: the same list, on its To verify tab (query kept). */
function ToEodVerify() {
  const q = new URLSearchParams(useLocation().search)
  if (!q.get('tab')) q.set('tab', 'verify')
  return <Navigate replace to={`/operations/crm-eod-request?${q}`} />
}

/** UAT 16.12.2026: SF cash forecast + ALF register merged into ALF Forecast — old links open its section (query kept). */
function ToAlfForecast({ section }: { section: string }) {
  const q = new URLSearchParams(useLocation().search)
  q.set('section', section)
  return <Navigate replace to={`/operations/alf-forecast?${q}`} />
}

const CashRegister = lazy(() => import('./cash/CashRegister'))
const CashForm = lazy(() => import('./cash/CashForm'))
const EodList = lazy(() => import('./eod/EodList'))
const EodHistory = lazy(() => import('./eod/EodHistory'))
const EodOverview = lazy(() => import('./eod/EodOverview'))
const EodForm = lazy(() => import('./eod/EodForm'))
const EodRecord = lazy(() => import('./eod/EodRecord'))
const TdsList = lazy(() => import('./tds/TdsList'))
const TdsUpload = lazy(() => import('./tds/TdsUpload'))
const WlaList = lazy(() => import('./wla/WlaList'))
const WlaUpload = lazy(() => import('./wla/WlaUpload'))
const WlaReport = lazy(() => import('./wla/WlaReport'))
const TdsReport = lazy(() => import('./tds/TdsReport'))
const TxnList = lazy(() => import('./txn/TxnList'))
const TxnEntry = lazy(() => import('./txn/TxnEntry'))
const AlfForecastHub = lazy(() => import('./alf/AlfForecastHub'))
const AlfForm = lazy(() => import('./alf/AlfForm'))
const MonthlyEod = lazy(() => import('./eod/MonthlyEod'))
const OtcLink = lazy(() => import('./eod/OtcLink'))
const OperationsHome = lazy(() => import('./OperationsHome'))
const HampReport = lazy(() => import('./hamp/HampReport'))
const CallingModule = lazy(() => import('./calling/CallingModule'))
const WlaIndentPage = lazy(() => import('./wlaindent/WlaIndent'))
const NonTxnPenalty = lazy(() => import('./nontxn/NonTxnPenalty'))
const DmsDatabase = lazy(() => import('./dms/DmsDatabase'))
const CashOverview = lazy(() => import('./cash/CashOverview'))
const CbrConsolidated = lazy(() => import('./cbr/Consolidated'))
const CbrDaily = lazy(() => import('./cbr/DailyCbr'))
const CbrEodSummary = lazy(() => import('./cbr/EodSummary'))
const CbrMobile = lazy(() => import('./cbr/MobileCbr'))
const RpRollsList = lazy(() => import('./rprolls/RpRollsList'))
const RpRollsEntry = lazy(() => import('./rprolls/RpRollsEntry'))
const AiOverview = lazy(() => import('./intel/AiOverview'))
const Mis = lazy(() => import('./intel/Mis'))
const Masters = lazy(() => import('./intel/Masters'))
const ComplaintMaster = lazy(() => import('./intel/ComplaintMaster'))
const BmCashForecast = lazy(() => import('./business/BmCashForecast'))
const SiteExpenses = lazy(() => import('./business/SiteExpenses'))
const DaakHub = lazy(() => import('./daak/DaakHub'))

const cbr = <CashRegister register="cbr" />
const cbrForm = <CashForm register="cbr" />
const cl = <CashRegister register="cl" />
const clForm = <CashForm register="cl" />

export const routes = (
  <>
    {/* Operations hub (18 tiles) → grouped directory with the same links */}
    <Route path="/operations" element={<OperationsHome />} />

    {/* CBR (Full Funding): hub pages are replaced by the register itself */}
    {/* 19.12.2026: the old module hubs (box pages opening more boxes) open their overview box — every box sits on Operations */}
    <Route path="/cbr" element={<MovedRedirect />} />
    <Route path="/operations/cbr-register" element={cbr} />
    <Route path="/operations/cbr" element={<MovedRedirect />} />
    <Route path="/cbr/replenishment" element={<MovedRedirect />} />
    <Route path="/operations/cbr/replenishment" element={<MovedRedirect />} />
    <Route path="/operations/cbr-register/new" element={cbrForm} />
    <Route path="/cbr/replenishment/new" element={<MovedRedirect />} />
    <Route path="/operations/cbr/replenishment/new" element={<MovedRedirect />} />

    {/* CBR reports: datewise register, daily CBR (keyed on :recordId inside), EOD summary, mobile (demo) */}
    <Route path="/operations/cbr-overview" element={<CbrConsolidated />} />
    <Route path="/cbr/consolidated" element={<MovedRedirect />} />
    <Route path="/operations/cbr-overview/daily/:recordId" element={<CbrDaily />} />
    <Route path="/cbr/consolidated/daily/:recordId" element={<MovedRedirect />} />
    <Route path="/operations/cbr-register/eod-summary" element={<CbrEodSummary />} />
    <Route path="/cbr/eod-summary" element={<MovedRedirect />} />
    <Route path="/operations/cbr-overview/mobile" element={<CbrMobile />} />
    <Route path="/cbr/mobile" element={<MovedRedirect />} />

    {/* Cash loading (Self Funding) */}
    <Route path="/operations/cash-loading" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register" element={cl} />
    <Route path="/operations/cash-loading/register" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register/list" element={cl} />
    <Route path="/operations/cash-loading/list" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register/data" element={cl} />
    <Route path="/operations/cash-loading/data" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-overview" element={<CashOverview />} />
    <Route path="/operations/cash-loading/overview" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register/new" element={clForm} />
    <Route path="/operations/cash-loading/new" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading/register/new" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register/edit" element={clForm} />
    <Route path="/operations/cash-loading/edit" element={<MovedRedirect />} />
    <Route path="/operations/cash-loading-register/edit/:id" element={clForm} />
    <Route path="/operations/cash-loading/edit/:id" element={<MovedRedirect />} />
    {/* as in the current app, /operations/cash-loading/:id opens the entry form for that record (edit);
        the record view stays at /operations/cash-loading?record=ID */}
    <Route path="/operations/cash-loading-register/:id" element={clForm} />
    <Route path="/operations/cash-loading/:id" element={<MovedRedirect />} />

    {/* EOD: the hub, the EOD master and the exception queue are one list with tabs */}
    <Route path="/cbr/eod" element={<ToEodVerify />} />
    {/* the EOD master paths open on All (every EOD record), as in the current app */}
    <Route path="/operations/crm-eod-request" element={<EodList defaultTab="all" />} />
    <Route path="/operations/eod/crm" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod-request/exceptions" element={<EodList defaultTab="exceptions" />} />
    <Route path="/operations/eod/exceptions" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod-request/new" element={<EodForm />} />
    <Route path="/operations/eod/crm/new" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod/new" element={<MovedRedirect />} />
    {/* the current app opens the same "raise EOD" form at /crm/:docketId (the id is not used) */}
    <Route path="/operations/crm-eod-request/:id" element={<EodForm />} />
    <Route path="/operations/eod/crm/:id" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod/:id" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod-request/record/:id" element={<EodRecord />} />
    <Route path="/operations/eod/record/:id" element={<MovedRedirect />} />
    {/* client 14.12.2026: Sumit's Consolidated Report / Overview; the v2 ledgers moved to /operations/eod/history */}
    <Route path="/operations/eod" element={<EodOverview />} />
    <Route path="/operations/eod/overview" element={<MovedRedirect />} />
    <Route path="/operations/crm-eod-request/history" element={<EodHistory />} />
    <Route path="/operations/eod/history" element={<MovedRedirect />} />
    <Route path="/operations/monthly-eod" element={<MonthlyEod />} />
    <Route path="/operations/eod/monthly" element={<MovedRedirect />} />
    <Route path="/operations/eod/otc/:token" element={<OtcLink />} />

    {/* TDS letters, WLA / bank statements, transaction data */}
    <Route path="/operations/tds-letters" element={<TdsList />} />
    <Route path="/operations/tds" element={<MovedRedirect />} />
    <Route path="/operations/tds-letters/upload" element={<TdsUpload />} />
    <Route path="/operations/tds/upload" element={<MovedRedirect />} />
    <Route path="/operations/tds-letters/new" element={<TdsUpload />} />
    <Route path="/operations/tds/new" element={<MovedRedirect />} />
    {/* client 14.12.2026: MIS & Reports copies of the WLA / TDS tables, view + download only */}
    <Route path="/operations/tds-letters/report" element={<TdsReport />} />
    <Route path="/operations/tds/report" element={<MovedRedirect />} />
    <Route path="/operations/wla-statements/report" element={<WlaReport />} />
    <Route path="/operations/wla-statement/report" element={<MovedRedirect />} />
    <Route path="/operations/wla-statements" element={<WlaList />} />
    <Route path="/operations/wla-statement" element={<MovedRedirect />} />
    <Route path="/operations/wla-statements/upload" element={<WlaUpload />} />
    <Route path="/operations/wla-statement/upload" element={<MovedRedirect />} />
    <Route path="/operations/wla-statements/new" element={<WlaUpload />} />
    <Route path="/operations/wla-statement/new" element={<MovedRedirect />} />
    <Route path="/operations/bank-statement" element={<MovedRedirect />} />
    <Route path="/operations/bank-statement/upload" element={<MovedRedirect />} />
    <Route path="/operations/transaction-data" element={<TxnList />} />
    <Route path="/operations/txn-data" element={<MovedRedirect />} />
    <Route path="/operations/transaction-data/new" element={<TxnEntry />} />
    <Route path="/operations/txn-data/new" element={<MovedRedirect />} />
    <Route path="/operations/transaction-data/daily" element={<TxnEntry />} />
    <Route path="/operations/txn-data/daily" element={<MovedRedirect />} />

    {/* ALF register (record at ?record=ID, outstanding report at ?view=outstanding) */}
    <Route path="/operations/alf" element={<ToAlfForecast section="register" />} />
    <Route path="/operations/alf-forecast/new" element={<AlfForm />} />
    <Route path="/operations/alf/new" element={<MovedRedirect />} />

    {/* HAMP report (?tab=crm) */}
    <Route path="/operations/hamp-report" element={<HampReport />} />
    <Route path="/operations/hamp" element={<MovedRedirect />} />

    {/* Calling Module (client UAT 16.12.2026): ?date=&view=due&q=&spoc=&status=&purpose=&sort= */}
    <Route path="/operations/calling-module" element={<CallingModule />} />
    <Route path="/operations/calling" element={<MovedRedirect />} />
    {/* client spec 14.11.2026 WLA Indent: ?from=&to=&status=&q=&wla=&sort=&id= */}
    <Route path="/operations/axis-indent" element={<WlaIndentPage />} />
    <Route path="/operations/wla-indent" element={<MovedRedirect />} />

    {/* Non-TXN Sites & Penalty (client spec 14.11.2026): ?tab=sheet|penalty|final|ai&month=&q=… */}
    <Route path="/operations/non-txn-sites-penalty" element={<NonTxnPenalty />} />
    <Route path="/operations/non-txn" element={<MovedRedirect />} />

    {/* DMS Database (client UAT 16.12.2026): ?q=&atm=&month=&from=&to=&funding=&sort=&view=summary|mail */}
    <Route path="/operations/dms-database" element={<DmsDatabase />} />
    <Route path="/operations/dms" element={<MovedRedirect />} />

    {/* RP rolls: the three form paths open the same request form, as in the current app */}
    <Route path="/operations/rp-rolls" element={<RpRollsList />} />
    <Route path="/operations/rp-rolls/entry" element={<RpRollsEntry />} />
    <Route path="/operations/rp-rolls/request" element={<RpRollsEntry />} />
    <Route path="/operations/rp-rolls/new" element={<RpRollsEntry />} />

    {/* Ops intel (/operations/permissions stays with the admin module) */}
    <Route path="/operations/ai-overview" element={<AiOverview />} />
    <Route path="/operations/mis" element={<Mis />} />
    <Route path="/operations/masters" element={<Masters />} />
    <Route path="/operations/complaint-master" element={<ComplaintMaster />} />

    {/* Business Model operations (each page loads the payout data itself, as withPayoutData did) */}
    <Route path="/operations/bm-cash-forecast" element={<BmCashForecast />} />
    <Route path="/operations/sf-cash-forecast" element={<ToAlfForecast section="sf" />} />
    <Route path="/operations/alf-forecast" element={<AlfForecastHub />} />
    <Route path="/finance/site-expenses" element={<SiteExpenses />} />
    <Route path="/finance/site-expenses/new" element={<SiteExpenses mode="new" />} />
    <Route path="/operations/site-expenses" element={<MovedRedirect />} />
    <Route path="/operations/site-expenses/new" element={<MovedRedirect />} />

    {/* Postal & courier: tab from /:sub or ?tab= (old aliases kept) */}
    <Route path="/operations/postal-courier" element={<DaakHub />} />
    <Route path="/operations/daak" element={<MovedRedirect />} />
    <Route path="/operations/postal-courier/:sub" element={<DaakHub />} />
    <Route path="/operations/daak/:sub" element={<MovedRedirect />} />
  </>
)

export const nav = [
  {
    path: '/operations/cbr-register',
    label: 'CBR register',
    icon: 'banknote',
    group: 'Cash & ATM operations',
    keywords: 'cbr cash balance report replenishment replacement full funding',
  },
  {
    path: '/operations/cash-loading-overview',
    label: 'Cash loading overview',
    icon: 'wallet',
    group: 'Cash & ATM operations',
    keywords: 'cash loading self funding sf register',
  },
  {
    path: '/operations/eod',
    label: 'EOD',
    icon: 'listChecks',
    group: 'Cash & ATM operations',
    keywords: 'eod end of day routine cash audit docket otc vault exception history ledger compliance ncr perto',
  },
]
