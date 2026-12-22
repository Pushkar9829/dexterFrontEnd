// Payouts (module 06). v2 screens replace the current ones at the same paths, including the plan wizard
// (/plans/new, /plans/:code/edit) and the analytics page (/finance/payouts/analytics).
import { lazy } from 'react'
import { Route } from 'react-router-dom'
import { MovedRedirect } from '@/lib/MovedRedirect'
import type { ModuleNav } from '@/modules'

const Overview = lazy(() => import('./Overview'))
const Runs = lazy(() => import('./Runs'))
const RunRecord = lazy(() => import('./RunRecord'))
const Plans = lazy(() => import('./Plans'))
const PlanRecord = lazy(() => import('./PlanRecord'))
const Accounts = lazy(() => import('./Accounts'))
const Business = lazy(() => import('./Business'))
const BmCategories = lazy(() => import('./BmCategories'))
const BmPayouts = lazy(() => import('./BmPayouts'))
const BmPayoutForm = lazy(() => import('./BmPayoutForm'))
const BmPnl = lazy(() => import('./BmPnl'))
const BmSiteForm = lazy(() => import('./BmSiteForm'))
const Audit = lazy(() => import('./Audit'))
const Rules = lazy(() => import('./Rules'))
const Reports = lazy(() => import('./Reports'))
const FranchiseRegister = lazy(() => import('./Registers').then((m) => ({ default: m.FranchiseRegister })))
const MfRegister = lazy(() => import('./Registers').then((m) => ({ default: m.MfRegister })))
const SmfRegister = lazy(() => import('./Registers').then((m) => ({ default: m.SmfRegister })))
const PayoutData = lazy(() => import('./PayoutData'))
const AccountRecord = lazy(() => import('./AccountRecord'))
const TlRules = lazy(() => import('./TeamLeader').then((m) => ({ default: m.TlRules })))
const TlRuleRecord = lazy(() => import('./TeamLeader').then((m) => ({ default: m.TlRuleRecord })))
const TlCalculation = lazy(() => import('./TlCalculation'))
const PlanMapping = lazy(() => import('./PlanMapping'))
const PlanWizard = lazy(() => import('./PlanWizard'))
const Analytics = lazy(() => import('./Analytics'))

// The run processing workspace (current app, /finance/payouts/monthly?mode=…) is rendered by Runs itself, at both
// /finance/payouts/monthly?mode=… and /finance/payouts/monthly/new?mode=…: the two routes share one element type so
// switching modes keeps the processing screen mounted with the details already entered.

export const routes = (
  <>
    <Route path="/finance/payouts" element={<Overview />} />
    <Route path="/finance/payouts/monthly" element={<Runs />} />
    <Route path="/finance/payouts/monthly/new" element={<Runs />} />
    {/* analytics (the current app's "Payout Overview (AI)" page, given this address when /finance/payouts became the v2 overview) */}
    <Route path="/finance/payouts/analytics">
      <Route index element={<Analytics />} />
    </Route>
    <Route path="/finance/payouts/monthly/:batchId" element={<RunRecord />} />
    <Route path="/finance/payouts/plans" element={<Plans />} />
    <Route path="/finance/plan-mapping" element={<PlanMapping />} />
    <Route path="/finance/plan-mapping/new" element={<PlanMapping mode="new" />} />
    {/* plan wizard: layout + index form so these outrank the current app's routes at the same paths; "new" is a static
        segment and so outranks ":code" */}
    <Route path="/finance/payouts/plans/new">
      <Route index element={<PlanWizard />} />
    </Route>
    <Route path="/finance/payouts/plans/:code/edit">
      <Route index element={<PlanWizard />} />
    </Route>
    <Route path="/finance/payouts/plans/:code" element={<PlanRecord />} />
    <Route path="/finance/payouts/accounts/beneficiaries" element={<Accounts />} />
    <Route path="/finance/payouts/accounts/approvals" element={<Accounts />} />
    <Route path="/finance/payouts/accounts" element={<PayoutData />} />
    <Route path="/finance/payouts/accounts/new" element={<AccountRecord />} />
    <Route path="/finance/payouts/accounts/:id" element={<AccountRecord />} />
    <Route path="/finance/team-leaders" element={<TlRules />} />
    <Route path="/finance/team-leaders/calculation" element={<TlCalculation />} />
    <Route path="/finance/team-leaders/new" element={<TlRuleRecord />} />
    <Route path="/finance/team-leaders/:id" element={<TlRuleRecord />} />
    <Route path="/finance/business-model" element={<Business />} />
    <Route path="/finance/business-model/sites" element={<Business />} />
    <Route path="/finance/business-model/sites/new" element={<BmSiteForm />} />
    <Route path="/finance/business-model/sites/:code" element={<BmSiteForm />} />
    <Route path="/finance/business-model/categories" element={<BmCategories />} />
    <Route path="/finance/business-model/payouts" element={<BmPayouts />} />
    <Route path="/finance/business-model/payouts/new" element={<BmPayoutForm />} />
    <Route path="/finance/business-model/payouts/:id" element={<BmPayoutForm />} />
    <Route path="/finance/business-model/pnl" element={<BmPnl />} />
    <Route path="/finance/franchise" element={<FranchiseRegister />} />
    <Route path="/finance/mf" element={<MfRegister />} />
    <Route path="/finance/smf" element={<SmfRegister />} />
    <Route path="/finance/payouts/reports" element={<Reports />} />
    <Route path="/finance/payouts/rules" element={<Rules />} />
    <Route path="/finance/payouts/audit" element={<Audit />} />
    {/* 21.12.2026: old addresses → the ones that match the breadcrumbs (lib/pathAlias) */}
    <Route path="/finance/payouts/franchise" element={<MovedRedirect />} />
    <Route path="/finance/payouts/mf" element={<MovedRedirect />} />
    <Route path="/finance/payouts/smf" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/sites" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/sites/new" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/sites/:code" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/categories" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/payouts" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/payouts/new" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/payouts/:id" element={<MovedRedirect />} />
    <Route path="/finance/payouts/business/pnl" element={<MovedRedirect />} />
    <Route path="/finance/payouts/team-leader" element={<MovedRedirect />} />
    <Route path="/finance/payouts/team-leader/calculation" element={<MovedRedirect />} />
    <Route path="/finance/payouts/team-leader/new" element={<MovedRedirect />} />
    <Route path="/finance/payouts/team-leader/:id" element={<MovedRedirect />} />
    <Route path="/finance/payouts/plans/mapping" element={<MovedRedirect />} />
    <Route path="/finance/payouts/plans/mapping/new" element={<MovedRedirect />} />
  </>
)

export const nav: ModuleNav[] = [
  {
    path: '/finance/payouts',
    label: 'Payouts',
    icon: 'wallet',
    group: 'Money',
    keywords:
      'payout runs monthly batch plans mapping slabs bank accounts beneficiary payout overview approvals commission franchise mf smf team leader analytics reconciliation',
  },
]
