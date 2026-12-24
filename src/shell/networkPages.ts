// CRM pages an SMF / MF / franchise can be given (steps 3-4), under their old addresses like every access rule.
// Same list as OPEN_ROUTES in the backend (modules/orgs/net.ts): a page that is not here stays closed to the network.
import { allows, type AccessMeData } from '@/lib/access'
import { getSession, isNetworkCrm } from '@/lib/auth'
import { toAccessPath } from '@/lib/pathAlias'

const PAGES: [string, string][] = [
  ['/notifications', 'comm.notifications'],
  ['/work-management/workflow-tasks', 'comm.tasks'],
  ['/my-work', 'comm.tasks'],
  ['/mis-and-reports/kpi-kra', 'mis.kpi-kra'],
  ['/onboarding/applications', 'franchise.registrations'],
  ['/franchise/registrations', 'franchise.registrations'],
  ['/franchise/master-data', 'franchise.master'],
  ['/master-data/sites', 'projects.site-master'],
  ['/cbr', 'ops.cbr'],
  ['/operations/cbr', 'ops.cbr'],
  ['/operations/cash-loading', 'ops.cash-loading'],
  ['/operations/alf', 'ops.alf'],
  ['/operations/alf-forecast', 'ops.forecasting'],
  ['/operations/bm-cash-forecast', 'ops.forecasting'],
  ['/operations/eod/monthly', 'ops.monthly-eod'],
  ['/operations/eod', 'ops.routine-eod'],
  ['/operations/txn-data', 'ops.txn-data'],
  ['/operations/wla-statement', 'ops.wla-statement'],
  ['/operations/tds', 'ops.tds-letter'],
  ['/operations/complaints', 'ops.complaints'],
  ['/operations/reconciliation/charge-back', 'ops.chargeback'],
  ['/operations/reconciliation', 'ops.field-dispute'],
  ['/operations/rp-rolls', 'ops.rp-rolls'],
  ['/work-management/broadcast', 'comm.announcements'],
  ['/kyc', 'franchise.kyc'],
  ['/operations/franchise-uploads', 'franchise.uploads'],
  ['/projects/installation', 'projects.installation'],
  ['/franchise/apna-app', 'projects.apna-app'],
  ['/finance/sd', 'finance.sd'],
  ['/finance/clf', 'finance.clf'],
  ['/finance/gst', 'finance.gst'],
  ['/finance/account-management', 'finance.account-management'],
  ['/finance/settlement-bank', 'finance.account-management'],
  ['/finance/payout-account', 'finance.account-management'],
  ['/finance/payouts/franchise', 'finance.payouts'],
  ['/legal/fm-checks', 'legal.fm-checks'],
  ['/legal', 'legal.documents'],
  ['/reports', 'mis.reports'],
]
/** Pages inside an open box that read Dexter's own data. */
const CLOSED = [
  ...['/operations/complaints/operations', '/operations/tds/upload', '/franchise/master-data/hierarchy'],
  ...['/work-management/broadcast/create', '/work-management/broadcast/reports'],
  ...['/finance/gst/monthly-run', '/finance/gst/exceptions', '/finance/gst/payments', '/finance/gst/dispatch-log'],
  ...['/finance/settlement-account', '/finance/settlement-bank/account-mapping/new', '/finance/settlement-bank/account-opening/new'],
  ...['/finance/payout-account/new', '/operations/rp-rolls/entry', '/operations/rp-rolls/request', '/operations/rp-rolls/new'],
  ...['/finance/settlement-bank/banks', '/legal/pvc', '/legal/other-documents'],
  ...['/reports/financial', '/reports/charge-back', '/reports/chargeback-disputes'],
]
/**
 * Boxes whose screens ask a right of the whole module ("may create in Finance"). For the network every box has its own
 * right, so the box of the page on screen answers (same rule as the backend, access/engine.ts decideNetwork).
 */
const OWN_RIGHT =
  /^(finance|legal)\.|^(comm\.announcements|franchise\.(kyc|uploads)|projects\.(installation|apna-app)|ops\.rp-rolls|mis\.reports)$/
const CHANGES = ['Create', 'Edit', 'Delete', 'Import']
export function boxRight(action: string): string | undefined {
  if (!isNetworkCrm(getSession())) return undefined
  const path = toAccessPath(window.location.pathname)
  const key = PAGES.find(([p]) => under(path, p))?.[1]
  // of the account pages only a change request is written by the network; the others are Dexter's registers
  if (key === 'finance.account-management' && CHANGES.includes(action) && !under(path, '/finance/settlement-bank/ac-change-request'))
    return 'closed'
  return key && OWN_RIGHT.test(key) ? key : undefined
}
const ALWAYS = ['/account', '/user', '/dashboard']
const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`)

/** null = open, a string = why the page is closed. */
export function networkBlock(at: string, me: Pick<AccessMeData, 'superAdmin' | 'keys' | 'organisation'>): string | null {
  const path = at === '/franchise' ? '/franchise/master-data' : at // the list and its records under one address
  if (path === '/' || ALWAYS.some((x) => under(path, x))) return null
  if (path === '/governance/users-access' || path === '/governance/security-audit')
    return me.organisation?.superAdmin ? null : 'Only the super admin of your organisation can open this.'
  const page = CLOSED.some((x) => under(path, x)) ? undefined : PAGES.find(([p]) => under(path, p))
  if (!page) return 'This part of the CRM is not open to your organisation.'
  return ['View', 'View Own'].some((a) => allows(me, page[1], a))
    ? null
    : 'Your role does not include this. Ask the super admin of your organisation.'
}
