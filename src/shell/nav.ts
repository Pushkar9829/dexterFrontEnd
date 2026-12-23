// v2 navigation: MealJi-style groups of direct links (no hub pages).
// `to`      the v2 route. Screens not rebuilt yet are the current app's own screens, mounted in v2 at the same path.
// `classic` the matching path in the current app; also used to hide links the role cannot open (same rules: lib/rbac routeBlock).
// `keywords` extra words the menu search matches.

// `also`   other path prefixes whose screens belong to this page (its sub-pages and tabs that live at their own address).
export type NavLink = {
  to: string
  label: string
  icon: string
  classic?: string
  keywords?: string
  end?: boolean
  badge?: number
  also?: string[]
  desc?: string
}
/** homes: address prefixes that belong to this section but have no box of their own (old or hidden pages);
 *  the breadcrumb and sidebar show this section for them. A box link always wins over a home. */
export type NavGroup = { title: string; icon: string; tile: string; links: NavLink[]; key?: string; homes?: string[] }

const c = (classic: string, label: string, icon: string, keywords?: string): NavLink => ({ to: classic, classic, label, icon, keywords })

export const NAV: NavGroup[] = [
  {
    // Its own sidebar item: opens the Dashboard directly (no page of boxes).
    title: 'Dashboard',
    icon: 'dashboard',
    tile: 'bg-brand-600',
    links: [{ to: '/', label: 'Dashboard', icon: 'dashboard', end: true, classic: '/dashboard' }],
  },
  {
    title: 'Overview',
    icon: 'layers',
    tile: 'bg-brand-600',
    links: [
      {
        to: '/communication-hub/my-work',
        label: 'My work',
        icon: 'listChecks',
        classic: '/tasks',
        keywords: 'tasks approvals inbox pending overdue',
      },
      {
        to: '/communication-hub/notifications',
        label: 'Notifications',
        icon: 'bell',
        classic: '/notices',
        keywords: 'alerts notices bell unread',
      },
      // UAT 05.12.2026 (web §6): Workspace, Communications and Tasks & Workflow are one module.
      { ...c('/communication-hub/email/inbox', 'Email', 'mail', 'mailbox inbox sent drafts'), also: ['/communication-hub/email'] },
      c('/communication-hub/announcements', 'Announcements', 'megaphone', 'broadcast notices'),
      c('/communication-hub/push-notifications', 'Push notifications', 'bell', 'push'),
      c('/communication-hub/email-templates', 'Email templates', 'fileText', 'email template mail format'),
      // 17.12.2026: moved here from System Configuration › Setup
      c('/communication-hub/email-log', 'Email log', 'inbox', 'email log sent delivery failed recipient template'),
      c('/communication-hub/workflow-tasks', 'Workflow tasks', 'listChecks', 'workflow tasks escalation reassign module tasks'),
      // 18.12.2026: Mobile app (demo) removed from the menu (browser demo only; the real app is the APK).
    ],
  },
  {
    // Reports and analysis across modules (MIS and the AI overview are two tabs of one page).
    title: 'Reports',
    icon: 'chart',
    tile: 'bg-brand-600',
    links: [
      c('/reports', 'Reports', 'chart', 'mis export'),
      c('/mis-and-reports/kpi-kra', 'KPI and KRA', 'checkCircle', 'kpi kra target result performance role team month'),
      {
        ...c('/operations/mis', 'Operations MIS & AI', 'sparkles', 'mis reports operations ai overview insights rules escalation'),
        also: ['/operations/ai-overview'],
      },
    ],
  },
  {
    title: 'Sites & franchises',
    icon: 'atm',
    tile: 'bg-brand-600',
    // 18.12.2026: pages with no box of their own still show this section in the breadcrumb
    homes: ['/projects', '/master-data'],
    links: [
      c('/projects/site-master', 'Site master', 'atm', 'site master atm id tis engineer mapping'),
      // 17.12.2026: the System Configuration › Master data box is gone; its pages sit next to the data they map
      c('/projects/engineer-mapping', 'Engineer mapping', 'wrench', 'engineer mapping atm id site master data'),
      c('/projects/manager-mapping', 'Manager / RM mapping', 'user', 'manager rm relationship manager mapping site master data'),
      c('/projects/tis-register', 'TIS register', 'fileText', 'tis register photos verification remarks master data'),
      { ...c('/projects/installation', 'Site installation', 'wrench', 'readiness activation'), also: ['/projects/site-readiness'] },
      // client 10.12.2026: Apna App registration moves back to the Project department (out of Franchise Network)
      c('/projects/apna-app', 'Apna App registration', 'smartphone', 'apna app registration user id password field app project'),
    ],
  },
  {
    title: 'Franchise',
    icon: 'building',
    tile: 'bg-brand-600',
    links: [
      { ...c('/franchise/master-data', 'Master data', 'building', 'network tiers hierarchy transfers exits'), also: ['/franchise'] },
      {
        ...c('/franchise/registrations', 'Franchise registrations', 'userPlus', 'onboarding registration'),
        also: ['/franchise/network-registrations'],
      },
      c('/franchise/kyc', 'KYC', 'checkCircle', 'verification documents'),
      c('/franchise/uploads', 'Franchise uploads', 'smartphone', 'app photos kyc verify'),
      c(
        '/franchise/staff-mapping',
        'Staff / team mapping',
        'users',
        'staff team mapping smf mf team leader direct company parent master data',
      ),
    ],
  },
  {
    title: 'Cash & ATM operations',
    icon: 'banknote',
    tile: 'bg-brand-600',
    // 18.12.2026: pages with no box of their own still show this section in the breadcrumb
    homes: ['/operations'],
    links: [
      // client 14.12.2026 (4:34 / 4:43 pm): no box opens more boxes — every sub-box sits on Operations, kept together in sequence.
      { ...c('/operations/cbr-overview', 'CBR overview', 'banknote', 'cbr register consolidated datewise cash balance reports') },
      c('/operations/cbr-register', 'CBR', 'refresh', 'cbr cash replenishment management register indent cash loading schedule'),
      // client spec 14.11.2026: WLA Indent (Operations matrix module WLA Indent, gated in opsGates)
      c(
        '/operations/axis-indent',
        'Axis Indent',
        'send',
        'axis indent wla indent cash request hpy issued withdrawn withdrawal denominations 100 200 500 reference',
      ),
      c('/operations/eod', 'EOD consolidated report / overview', 'clock', 'eod end of day consolidated overview'),
      c('/operations/monthly-eod', 'Monthly EOD', 'calendar', 'eod monthly month end'),
      c('/operations/crm-eod-request', 'CRM EOD request', 'smartphone', 'eod crm cash recycler request'),
      c('/operations/cash-loading-overview', 'Cash loading overview', 'truck', 'cash loading self funding sf overview'),
      c('/operations/cash-loading-register', 'Cash loading register', 'wallet', 'cash loading register cra'),
      // client 14.12.2026 (4:33 pm): BM Cash Forecast + SF Cash Forecast (one page, BM / SF / FFM / ALF tabs)
      c('/operations/bm-cash-forecast', 'BM cash forecast', 'trendingUp', 'indent bm ffm forecast projection'),
      // client UAT 16.12.2026: SF cash forecast renamed ALF Forecast and merged with the ALF register (one module)
      {
        ...c(
          '/operations/alf-forecast',
          'ALF Forecast',
          'trendingUp',
          'alf additional loading fund self funding sf forecast indent register disburse recovery mapping',
        ),
        also: ['/operations/alf', '/operations/sf-cash-forecast'],
      },
      c('/operations/transaction-data', 'Transaction data', 'arrowLeftRight', 'txn data'),
      c('/operations/wla-statements', 'WLA statements', 'fileText', 'statement'),
      // client 14.12.2026: TDS letters box in Operations, as in Sumit's OperationsHub (WLA statement → TDS letters → TXN data)
      c('/operations/tds-letters', 'TDS letters', 'file', 'tds letters certificates 194n form 16a'),
      c('/operations/rp-rolls', 'RP rolls', 'printer', 'receipt paper'),
      // client 14.12.2026: HAMP report as an Operations box (Sumit's OperationsHub); moved from Reports
      c('/operations/hamp-report', 'HAMP report', 'chart', 'hamp'),
      // client UAT 16.12.2026: Calling Module (Operations matrix module Calling, gated in opsGates)
      c(
        '/operations/calling-module',
        'Calling Module',
        'phone',
        'calling calls call status follow up next calling date spoc franchisee site summary',
      ),
      // client spec 14.11.2026: Non-TXN Sites & Penalty (Operations matrix module Penalty, gated in opsGates)
      c(
        '/operations/non-txn-sites-penalty',
        'Non-TXN Sites & Penalty',
        'ban',
        'non txn non transaction zero transaction sites penalty docket complaint ai report final penalty approval',
      ),
      // client UAT 16.12.2026: DMS Database (Operations matrix module DMS, gated in opsGates; edits Super Admin / Admin)
      c(
        '/operations/dms-database',
        'DMS Database',
        'database',
        'dms dispense icd customer deposit recon switch dispute refund indent withdrawn cash balance 11 pm franchisee atm report ffmodel email',
      ),
      // UAT 05.12.2026 (web §4): Service Desk merged into ATM Operations — one place for every ATM operations page.
      c('/operations/complaints', 'Complaints', 'message', 'tickets sla escalation docket'),
      // client 14.12.2026 (4:11 / 4:19 pm): the two Reconciliation boxes sit directly on Operations (no Reconciliation box).
      {
        ...c(
          '/operations/failed-txns-dispute',
          'Failed txns dispute',
          'alertTriangle',
          'failed transactions disputes atm reversals reconciliation',
        ),
        also: ['/operations/reconciliation'],
      },
      c(
        '/operations/charge-back-dispute',
        'Charge back dispute',
        'refresh',
        'chargeback charge-backs disputes issuing bank reconciliation settlement',
      ),
      c('/operations/postal-courier', 'Postal & courier', 'send', 'daak mail dispatch'),
    ],
  },
  {
    title: 'Money',
    icon: 'wallet',
    tile: 'bg-brand-600',
    homes: ['/finance'], // Overview has a box on the section page but no menu link
    // Finance flow boxes as in the current app (frontend-main FinanceHub): five boxes, each opening its own sub-boxes.
    // Settlement account and payout account (client 07.12.2026) sit under Account Management › Settlement Bank / Payout Account.
    links: [
      c('/finance/sd', 'Security Deposit', 'shield', 'sd security deposit refund'),
      c('/finance/clf', 'Cash Loading Funds (CLF)', 'banknote', 'clf cash loading'),
      c('/finance/gst', 'GST', 'percent', 'gst invoice mapping gstin monthly run exceptions payments dispatch'),
      {
        to: '/finance/account-management',
        classic: '/finance/account-management',
        label: 'Account Management',
        icon: 'landmark',
        keywords: 'payout settlement bank account mapping wla axis indent icici sr change request opening tds beneficiary commission plans',
        also: [
          '/finance/settlement-bank',
          '/finance/settlement-account',
          '/finance/payout-account',
          '/finance/payouts',
          '/finance/tds-compliance',
        ],
      },
      c('/finance/hr-payments', 'HR Payments', 'users', 'salary staff expenses payroll'),
      // client spec 14.11.2026: Overage / Shortage payments + ICICI SR (Finance module rights)
      c(
        '/finance/overage-payments',
        'Overage / Shortage Payment',
        'arrowLeftRight',
        'overage shortage alf difference amount cmt payment utr beneficiary sender transaction id bulk upload excel',
      ),
      c('/finance/icici-sr', 'ICICI SR', 'fileText', 'icici sr settlement request fund credit utr sol hpy account mapping'),
      c('/finance/site-expenses', 'Site expenses', 'receipt', 'rent electricity business model payouts'),
    ],
  },
  {
    title: 'Legal',
    icon: 'scale',
    tile: 'bg-brand-600',
    links: [
      { ...c('/legal/documents', 'Legal documents', 'scale', 'loi affidavit agreement pvc cheques'), also: ['/legal'] },
      c('/legal/cheques', 'FM checks', 'checkCircle', 'fm cheques'),
    ],
  },
  {
    title: 'People',
    icon: 'users',
    tile: 'bg-brand-600',
    links: [
      c('/hrms/employees', 'Employees', 'users', 'staff users onboarding'),
      c('/hrms/attendance', 'Attendance', 'clock', 'punch shift'),
      c('/hrms/leave', 'Leave', 'calendar', 'regularisation'),
      c('/hrms/expenses', 'Expenses', 'receipt', 'claims reimbursement'),
    ],
  },
  {
    title: 'Access control',
    icon: 'shield',
    tile: 'bg-brand-600',
    // 18.12.2026: pages with no box of their own still show this section in the breadcrumb
    homes: ['/governance', '/identity-and-access'],
    links: [
      c('/identity-and-access/users-access', 'Users & access', 'userPlus', 'block unlock disable reset mfa force logout'),
      // 17.12.2026: Roles & permissions retired — Access control is the one rights screen (engine 'new').
      c('/identity-and-access/devices', 'Devices', 'monitor', 'device approval'),
      c(
        '/identity-and-access/sessions',
        'Sessions & login history',
        'power',
        'live sessions terminate sign out login history logins failed sign-ins',
      ),
      c('/identity-and-access/alerts', 'Security alerts', 'alertCircle', 'suspicious'),
      // 21.12.2026 (client): Audit log and ATM audit trail have boxes again (off the menu since 17.12). Master data audit and
      // Workflow audit still open by address only.
      c('/identity-and-access/audit-log', 'Audit log', 'history', 'security audit trail who changed what events'),
      c('/identity-and-access/atm-audit-trail', 'ATM audit trail', 'fileText', 'atm audit trail pdf download'),
    ],
  },
  {
    title: 'Privacy',
    icon: 'lock',
    tile: 'bg-brand-600',
    links: [
      {
        to: '/governance/privacy',
        classic: '/governance/compliance',
        label: 'DPDP compliance',
        icon: 'lock',
        keywords: 'dpdp act modules data protection contact legal timelines',
      },
      c('/governance/privacy/consent', 'Consent & notices', 'checkCircle', 'consent records withdrawal history privacy notice version'),
      c('/governance/privacy/retention', 'Data retention & deletion', 'database', 'retention policy deletion queue legal hold'),
      c('/governance/privacy/vendors', 'Vendors & processors', 'building', 'vendor third party processor dpa agreement'),
      c('/governance/privacy/my', 'My privacy', 'user', 'my consents requests'),
    ],
  },
  {
    title: 'Settings',
    icon: 'settings',
    tile: 'bg-brand-600',
    // 18.12.2026: pages with no box of their own still show this section in the breadcrumb
    homes: ['/setup', '/system-configuration'],
    links: [
      // 17.12.2026: Setup removed (client) — its settings are final; pages open read-only at their own address.
      c(
        '/system-configuration/masters-dropdownlist',
        'Masters (dropdown lists)',
        'list',
        'masters dropdown lists options categories values reference data',
      ),
      // 17.12.2026: out of Setup into its own box (view only; Postal & courier edits addresses)
      c('/system-configuration/address-master', 'Address master', 'mapPin', 'address master saved dispatch addresses courier dak'),
      // 17.12.2026: Operations master data (read-only summary of masters kept elsewhere) is off the menu; its page still opens at its own address.
      // 21.12.2026 (client): Backup & recovery (browser-only demo) removed.
      c('/system-configuration/security-policy', 'Security policy', 'shield', 'password otp mfa lockout watermark'),
    ],
  },
]

import { moduleNav } from '@/modules'

// Menu entries a rebuilt module adds or renames (matched by path; new paths join the named group).
for (const m of moduleNav) {
  const existing = NAV.flatMap((g) => g.links).find((l) => l.to === m.path)
  // A page that lives inside another box (listed in that link's `also`, e.g. Payouts / TDS under Account Management) gets no box of its own.
  const nested = NAV.flatMap((g) => g.links).find((l) => l.also?.includes(m.path))
  if (nested) nested.keywords = [nested.keywords, m.keywords].filter(Boolean).join(' ')
  else if (existing) Object.assign(existing, { label: m.label, icon: m.icon, keywords: m.keywords ?? existing.keywords })
  else NAV.find((g) => g.title === m.group)?.links.push({ to: m.path, classic: m.path, label: m.label, icon: m.icon, keywords: m.keywords })
}

// Self-service page last in Privacy (module pages above join at the end).
{
  const g = NAV.find((x) => x.title === 'Privacy')!
  const i = g.links.findIndex((l) => l.to === '/governance/privacy/my')
  if (i >= 0) g.links.push(...g.links.splice(i, 1))
}

// Sidebar names shown to users (modules above still name their group by the short key on the left).
const GROUP_NAMES: Record<string, string> = {
  Overview: 'Communication Hub',
  Reports: 'MIS & Reports',
  'Sites & franchises': 'Projects',
  Franchise: 'Franchise Network',
  'Cash & ATM operations': 'Operations',
  Money: 'Finance & Accounts',
  Legal: 'Legal & Compliance',
  People: 'HR Management',
  'Access control': 'Identity & Access',
  Privacy: 'Data Privacy (DPDP)',
  Settings: 'System Configuration',
}
for (const g of NAV) {
  g.key = g.title
  g.title = GROUP_NAMES[g.title] ?? g.title
}
// Sidebar order (client 07.12.2026): Dashboard, Communication Hub, Franchise Network, Projects, Operations,
// Finance & Accounts, Legal & Compliance, MIS & Reports, HR Management, Identity & Access, System Configuration,
// Data Privacy (DPDP).
const GROUP_ORDER = [
  'Dashboard',
  'Overview',
  'Franchise',
  'Sites & franchises',
  'Cash & ATM operations',
  'Money',
  'Legal',
  'Reports',
  'People',
  'Access control',
  'Settings',
  'Privacy',
]
NAV.sort((a, b) => GROUP_ORDER.indexOf(a.key ?? '') - GROUP_ORDER.indexOf(b.key ?? ''))

/** URL slug of a sidebar group, e.g. 'Cash & ATM operations' -> 'cash-and-atm-operations'. */
export const slugOf = (title: string) =>
  title
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Where a sidebar group opens: Dashboard opens the Dashboard, every other group its page of boxes. */
export const hubPath = (group: { title: string }) => (group.title === 'Dashboard' ? '/' : `/section/${slugOf(group.title)}`)

/** The group and link a path belongs to (the longest matching link wins, so /finance/payouts/plans beats /finance/payouts). */
export function matchLink<G extends NavGroup>(groups: G[], pathname: string): { group: G; link: NavLink } | null {
  let best: { group: G; link: NavLink; len: number } | null = null
  for (const group of groups)
    for (const link of group.links) {
      // The most specific match wins: /projects/site-master (Sites) beats the /master-data prefix of Master data.
      for (const to of link.end ? [link.to] : [link.to, ...(link.also ?? [])]) {
        const hit = link.end ? pathname === to : pathname === to || pathname.startsWith(`${to === '/' ? '' : to}/`)
        if (hit && (!best || to.length > best.len)) best = { group, link, len: to.length }
      }
    }
  return best
}
