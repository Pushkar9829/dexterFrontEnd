// CRM pages an SMF / MF / franchise can be given (steps 3-4), under their old addresses like every access rule.
// Same list as OPEN_ROUTES in the backend (modules/orgs/net.ts): a page that is not here stays closed to the network.
import { allows, type AccessMeData } from '@/lib/access'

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
]
/** Pages inside an open box that read Dexter's own data. */
const CLOSED = ['/operations/complaints/operations', '/operations/tds/upload', '/franchise/master-data/hierarchy']
const ALWAYS = ['/account', '/user', '/dashboard']
const under = (p: string, prefix: string) => p === prefix || p.startsWith(`${prefix}/`)

/** null = open, a string = why the page is closed. */
export function networkBlock(at: string, me: Pick<AccessMeData, 'superAdmin' | 'keys' | 'organisation'>): string | null {
  const path = at === '/franchise' ? '/franchise/master-data' : at // the list and its records under one address
  if (path === '/' || ALWAYS.some((x) => under(path, x))) return null
  if (path === '/governance/users-access')
    return me.organisation?.superAdmin ? null : 'Only the super admin of your organisation can manage its team.'
  const page = CLOSED.some((x) => under(path, x)) ? undefined : PAGES.find(([p]) => under(path, p))
  if (!page) return 'This part of the CRM is not open to your organisation.'
  return ['View', 'View Own'].some((a) => allows(me, page[1], a))
    ? null
    : 'Your role does not include this. Ask the super admin of your organisation.'
}
