// MIS & Reports addresses and the view-only rule (client 23.12.2026). Plain functions, no React: the permission helpers
// (lib/access) read them too. The routing part is lib/reportAddress.
/** [report address, register address, `only`: a page that exists only as a report, so it needs no ?source=report] */
const REPORTS: [string, string, ('only' | 'page')?][] = [
  // the reports that live at /reports/… themselves (Monthly TXNs, CBR database, financial sheets, the catalogue)
  ['/mis-and-reports', '/reports', 'page'],
  ['/mis-and-reports/monthly-cbr-report', '/reports/monthly-cbr', 'page'],
  ['/mis-and-reports/site-master-projects/insights', '/projects/ai-overview'],
  ['/mis-and-reports/site-master-projects/closed', '/projects/other'],
  ['/mis-and-reports/cash-loading-register', '/operations/cash-loading-register'],
  ['/mis-and-reports/eod-consolidated-report', '/operations/eod'],
  ['/mis-and-reports/monthly-eod', '/operations/monthly-eod'],
  ['/mis-and-reports/crm-eod-docket-report', '/operations/crm-eod-request'],
  ['/mis-and-reports/charge-back-dispute', '/operations/charge-back-dispute'],
  ['/mis-and-reports/dispute-failed-txns', '/operations/failed-txns-dispute'],
  ['/mis-and-reports/complaints-queue', '/operations/complaints'],
  ['/mis-and-reports/apna-app', '/projects/apna-app'],
  ['/mis-and-reports/security-deposit', '/finance/sd'],
  ['/mis-and-reports/cash-loading-funds', '/finance/clf'],
  ['/mis-and-reports/gst-invoice-data', '/finance/gst/invoice-report', 'only'],
  ['/mis-and-reports/gst-invoice-data/invoice', '/finance/gst-invoices'],
  ['/mis-and-reports/payout-report', '/finance/payouts'],
  ['/mis-and-reports/settlement-account-mapping', '/finance/account-mapping'],
  ['/mis-and-reports/ac-change-request', '/finance/change-request'],
  ['/mis-and-reports/account-opening-pipeline', '/finance/account-opening'],
  ['/mis-and-reports/wla-statement', '/operations/wla-statements/report', 'only'],
  ['/mis-and-reports/tds-letters', '/operations/tds-letters/report', 'only'],
  ['/mis-and-reports/wla-statement/record', '/operations/wla-statements'],
  ['/mis-and-reports/tds-letters/record', '/operations/tds-letters'],
  ['/mis-and-reports/eod-summary', '/operations/cbr-register/eod-summary'],
  ['/mis-and-reports/cash-replenishment-cbr', '/operations/cbr-register'],
  ['/mis-and-reports/cbr-hamp', '/operations/cbr-overview'],
  ['/mis-and-reports/additional-cash-loading-fund', '/operations/alf-forecast?section=register'],
  ['/mis-and-reports/pvc-status-report', '/legal/pvc'],
  ['/mis-and-reports/site-master-projects', '/projects/active'],
  ['/mis-and-reports/task-report', '/communication-hub/team-tasks/my'],
  ['/mis-and-reports/email-tracker', '/communication-hub/email/inbox'],
  ['/mis-and-reports/email-tracker/message', '/communication-hub/email/m'],
  ['/mis-and-reports/notifications-broadcast', '/communication-hub/announcements'],
]

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`)
const longest = <T>(xs: T[], len: (x: T) => number) => xs.reduce<T | undefined>((a, b) => (!a || len(b) > len(a) ? b : a), undefined)

/** A page of its own, not a report of a register: targets are set there. */
const KPI = '/mis-and-reports/kpi-kra'

type Address = { pathname: string; search: string }

/** Report address → the register address the pages know (null: not a report address). */
export function toRegister({ pathname, search }: Address): Address | null {
  if (under(pathname, KPI)) return null
  const hit = longest(
    REPORTS.filter(([report]) => under(pathname, report)),
    (r) => r[0].length,
  )
  if (!hit) return null
  const [base, fixed] = hit[1].split('?')
  const q = new URLSearchParams(search)
  if (pathname === hit[0]) new URLSearchParams(fixed ?? '').forEach((v, k) => q.has(k) || q.set(k, v))
  if (hit[2] !== 'page') q.set('source', 'report')
  return { pathname: base + pathname.slice(hit[0].length), search: `?${q}` }
}

/** Register address opened from MIS & Reports → its report address (null: stays as it is). */
export function toReport({ pathname, search }: Address): Address | null {
  const q = new URLSearchParams(search)
  const hit = longest(
    REPORTS.filter(([, register, only]) => under(pathname, register.split('?')[0]) && (only || q.get('source') === 'report')),
    (r) => r[1].length,
  )
  if (!hit) return null
  const [base, fixed] = hit[1].split('?')
  q.delete('source')
  new URLSearchParams(fixed ?? '').forEach((v, k) => q.get(k) === v && q.delete(k))
  const s = q.toString()
  return { pathname: hit[0] + pathname.slice(base.length), search: s ? `?${s}` : '' }
}

/** For links: "/operations/eod?source=report" → "/mis-and-reports/eod-consolidated-report" (other links unchanged). */
export function reportLink(to: string): string {
  const i = to.indexOf('?')
  const a = toReport({ pathname: i < 0 ? to : to.slice(0, i), search: i < 0 ? '' : to.slice(i) })
  return a ? a.pathname + a.search : to
}

/** True while the page on screen was opened from MIS & Reports: everything is view-only (client 23.12.2026). */
export function isReportView(at: Address = window.location): boolean {
  const { pathname, search } = toRegister(at) ?? at
  if (under(pathname, '/reports')) return pathname !== '/reports' && !OWN_TOOLS.some((p) => pathname.startsWith(p))
  return new URLSearchParams(search).get('source') === 'report' || !!toReport({ pathname, search })
}
/** Kept as they are until the client decides: the DLR sheets are edited only here, and a data report keeps its saved views. */
const OWN_TOOLS = ['/reports/financial/dlr', '/reports/view/']

const READ = ['View', 'View Own', 'Analyze', 'Export', 'Download', 'Print', 'Copy']
/** The rights a report leaves: look, export, download and print. Used by every permission check (lib/access). */
export const reportAllows = (action: string) => READ.includes(action) || !isReportView()
export const reportActions = (actions: string[]) =>
  !isReportView() ? actions : actions.includes('*') ? READ : actions.filter((a) => READ.includes(a))

/** Create / edit pages of a register: a report never opens them. */
export const isFormPath = (pathname: string) => /\/(new|add|edit|create|compose|import)$/.test(pathname)

/** What a link out of MIS & Reports becomes: it is shown as plain text and goes nowhere (client 23.12.2026). */
export const NO_LINK = '#view-only'
/** Where a report may lead: itself, its records, another report, or the MIS & Reports page. Never another module. */
export function reportTarget({ pathname, search }: Address): Address | null {
  if (/^\/section\/mis/.test(pathname)) return { pathname, search }
  if (isFormPath(pathname)) return null
  const q = new URLSearchParams(search)
  q.set('source', 'report')
  return toRegister({ pathname, search }) ? { pathname, search } : toReport({ pathname, search: `?${q}` })
}
