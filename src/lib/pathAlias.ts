// 21.12.2026 (client): pages moved to addresses that match their breadcrumbs (Projects, Operations). Access rules
// (routeBlock, and the access catalogue served by the backend) still name the old paths, so every access check reads a
// new address as its old one — each role keeps exactly the access it had. Old addresses redirect to the new ones.

/**
 * Old → new address, checked in order (first match wins). `exact` moves only that exact address (its sub-pages are
 * covered by other rows). Unexact rows move the address and everything under it, e.g. /operations/tds/report.
 */
export const MOVES: { from: string; to: string; exact?: boolean }[] = [
  // Communication Hub (22.12.2026)
  { from: '/my-work', to: '/communication-hub/my-work' },
  { from: '/notifications', to: '/communication-hub/notifications' },
  { from: '/email', to: '/communication-hub/email/inbox', exact: true },
  { from: '/email', to: '/communication-hub/email' },
  { from: '/work-management/broadcast/overview', to: '/communication-hub/announcements', exact: true },
  { from: '/work-management/broadcast/all', to: '/communication-hub/announcements', exact: true },
  { from: '/work-management/broadcast/assistant', to: '/communication-hub/announcements/create', exact: true },
  { from: '/work-management/broadcast', to: '/communication-hub/announcements' },
  { from: '/broadcast/overview', to: '/communication-hub/announcements', exact: true },
  { from: '/broadcast/all', to: '/communication-hub/announcements', exact: true },
  { from: '/broadcast/assistant', to: '/communication-hub/announcements/create', exact: true },
  { from: '/broadcast', to: '/communication-hub/announcements' },
  { from: '/governance/push-notifications', to: '/communication-hub/push-notifications' },
  { from: '/push-notifications', to: '/communication-hub/push-notifications' },
  { from: '/setup/email-templates', to: '/communication-hub/email-templates' },
  { from: '/setup/email-log', to: '/communication-hub/email-log' },
  { from: '/work-management/workflow-tasks', to: '/communication-hub/workflow-tasks' },
  { from: '/work-management', to: '/communication-hub/team-tasks', exact: true },
  { from: '/tasks/new', to: '/communication-hub/team-tasks/create', exact: true },
  { from: '/tasks', to: '/communication-hub/team-tasks' },
  // Projects
  { from: '/master-data/sites', to: '/projects/site-master' },
  { from: '/master-data/engineers', to: '/projects/engineer-mapping' },
  { from: '/master-data/managers', to: '/projects/manager-mapping' },
  { from: '/master-data/tis', to: '/projects/tis-register' },
  { from: '/franchise/apna-app', to: '/projects/apna-app' },
  // Franchise Network
  { from: '/franchise', to: '/franchise/master-data', exact: true },
  { from: '/franchise/hierarchy', to: '/franchise/master-data/hierarchy' },
  { from: '/franchise/transfers', to: '/franchise/mapping' },
  { from: '/franchise/onboarding', to: '/franchise/network-registrations' },
  { from: '/operations/franchise-uploads', to: '/franchise/uploads' },
  { from: '/master-data/staff', to: '/franchise/staff-mapping' },
  { from: '/onboarding/applications', to: '/franchise/registrations' },
  { from: '/kyc/verification', to: '/franchise/kyc' },
  { from: '/kyc', to: '/franchise/kyc' },
  // HR Management
  { from: '/onboarding/users', to: '/hrms/employees' },
  // Legal & Compliance (a site's own old address, /legal/<site>, redirects in modules/legal/routes)
  { from: '/legal', to: '/legal/documents', exact: true },
  { from: '/legal/data', to: '/legal/sites' },
  { from: '/legal/fm-checks', to: '/legal/cheques' },
  // Finance & Accounts: each box opens at an address that reads like its name (GST records: finance/routes.tsx)
  { from: '/finance/settlement-bank/account-opening', to: '/finance/account-opening' },
  { from: '/finance/settlement-bank/account-mapping', to: '/finance/account-mapping' },
  { from: '/finance/settlement-bank/ac-change-request', to: '/finance/change-request' },
  { from: '/finance/payouts/franchise', to: '/finance/franchise' },
  { from: '/finance/payouts/smf', to: '/finance/smf' },
  { from: '/finance/payouts/mf', to: '/finance/mf' },
  { from: '/finance/payouts/business', to: '/finance/business-model' },
  { from: '/finance/payouts/team-leader', to: '/finance/team-leaders' },
  { from: '/finance/payouts/plans/mapping', to: '/finance/plan-mapping' },
  { from: '/finance/gst/mapping', to: '/finance/gst-mapping' },
  { from: '/finance/gst/invoices', to: '/finance/gst-invoices' },
  { from: '/finance/gst/monthly-run', to: '/finance/gst-invoices/monthly-run' },
  { from: '/finance/gst/exceptions', to: '/finance/gst-invoices/exceptions' },
  { from: '/finance/gst/payments', to: '/finance/gst-invoices/payments' },
  { from: '/finance/gst/dispatch-log', to: '/finance/gst-invoices/dispatch-log' },
  { from: '/finance/hr-payments/salary', to: '/finance/staff-salary' },
  { from: '/finance/hr-payments/expenses', to: '/finance/expenses' },
  { from: '/operations/site-expenses', to: '/finance/site-expenses' },
  // Operations
  { from: '/cbr/eod-summary', to: '/operations/cbr-register/eod-summary' },
  { from: '/cbr/mobile', to: '/operations/cbr-overview/mobile' },
  { from: '/operations/alf/new', to: '/operations/alf-forecast/new' },
  { from: '/cbr', to: '/operations/cbr-overview', exact: true },
  { from: '/cbr/consolidated', to: '/operations/cbr-overview' },
  { from: '/cbr/replenishment', to: '/operations/cbr-register' },
  { from: '/operations/cbr/replenishment', to: '/operations/cbr-register' },
  { from: '/operations/cbr', to: '/operations/cbr-overview', exact: true },
  { from: '/operations/wla-indent', to: '/operations/axis-indent' },
  // EOD (consolidated report / overview) now opens at /operations/eod itself; the other EOD pages keep their sub-paths
  { from: '/operations/eod/overview', to: '/operations/eod', exact: true },
  { from: '/operations/eod/monthly', to: '/operations/monthly-eod' },
  { from: '/operations/eod/crm', to: '/operations/crm-eod-request' },
  { from: '/operations/crm-eod', to: '/operations/crm-eod-request' },
  { from: '/operations/eod/history', to: '/operations/crm-eod-request/history' },
  { from: '/operations/eod/record', to: '/operations/crm-eod-request/record' },
  { from: '/operations/eod/exceptions', to: '/operations/crm-eod-request/exceptions' },
  { from: '/operations/cash-loading', to: '/operations/cash-loading-overview', exact: true },
  { from: '/operations/cash-loading/overview', to: '/operations/cash-loading-overview' },
  { from: '/operations/cash-loading/register', to: '/operations/cash-loading-register' },
  { from: '/operations/cash-loading', to: '/operations/cash-loading-register' },
  { from: '/operations/txn-data', to: '/operations/transaction-data' },
  { from: '/operations/wla-statement', to: '/operations/wla-statements' },
  { from: '/operations/bank-statement', to: '/operations/wla-statements' },
  { from: '/operations/tds', to: '/operations/tds-letters' },
  { from: '/operations/calling', to: '/operations/calling-module' },
  { from: '/operations/non-txn', to: '/operations/non-txn-sites-penalty' },
  { from: '/operations/dms', to: '/operations/dms-database' },
  { from: '/operations/hamp', to: '/operations/hamp-report', exact: true },
  { from: '/operations/reconciliation/failed-txns', to: '/operations/failed-txns-dispute' },
  { from: '/operations/reconciliation/charge-back', to: '/operations/charge-back-dispute' },
  { from: '/operations/daak', to: '/operations/postal-courier' },
]

const matches = (path: string, base: string, exact?: boolean) => (exact ? path === base : path === base || path.startsWith(`${base}/`))

/** For links and redirects: /master-data/sites/SIT-1 → /projects/site-master/SIT-1 (other paths unchanged). */
export function toNewPath(path: string): string {
  const [p, rest = ''] = splitQuery(path)
  for (const m of MOVES) if (matches(p, m.from, m.exact)) return m.to + p.slice(m.from.length) + rest
  return path
}

// New → old for access checks: one old address per new one (a move of a whole tree first), longest new address
// first. A new address reached only by exact moves maps back only exactly (/operations/eod, not /operations/eod/otc/x).
const BACK = (() => {
  const seen = new Map<string, { from: string; exact: boolean }>()
  for (const m of MOVES) if (!m.exact && !seen.has(m.to)) seen.set(m.to, { from: m.from, exact: false })
  for (const m of MOVES) if (m.exact && !seen.has(m.to)) seen.set(m.to, { from: m.from, exact: true })
  return [...seen.entries()].sort((a, b) => b[0].length - a[0].length)
})()

/** For access checks: /projects/site-master/SIT-1 → /master-data/sites/SIT-1 (other paths unchanged). */
export function toAccessPath(path: string): string {
  const [p, rest = ''] = splitQuery(path)
  for (const [to, b] of BACK) if (matches(p, to, b.exact)) return b.from + p.slice(to.length) + rest
  return path
}

function splitQuery(path: string): [string, string] {
  const i = path.search(/[?#]/)
  return i < 0 ? [path, ''] : [path.slice(0, i), path.slice(i)]
}
