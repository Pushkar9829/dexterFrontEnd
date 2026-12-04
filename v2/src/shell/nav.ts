// v2 navigation: MealJi-style groups of direct links (no hub pages).
// `to`      the v2 route. Screens not rebuilt yet are the current app's own screens, mounted in v2 at the same path.
// `classic` the matching path in the current app; also used to hide links the role cannot open (same rules: lib/rbac routeBlock).
// `keywords` extra words the menu search matches.

// `also`   other path prefixes whose screens belong to this page (its sub-pages and tabs that live at their own address).
export type NavLink = { to: string; label: string; icon: string; classic?: string; keywords?: string; end?: boolean; badge?: number; also?: string[] }
export type NavGroup = { title: string; icon: string; tile: string; links: NavLink[]; key?: string }

const c = (classic: string, label: string, icon: string, keywords?: string): NavLink => ({ to: classic, classic, label, icon, keywords })

export const NAV: NavGroup[] = [
  {
    // Its own sidebar item: opens the Dashboard directly (no page of boxes).
    title: 'Dashboard',
    icon: 'dashboard',
    tile: 'bg-sky-500',
    links: [{ to: '/', label: 'Dashboard', icon: 'dashboard', end: true, classic: '/dashboard' }],
  },
  {
    title: 'Overview',
    icon: 'layers',
    tile: 'bg-blue-600',
    links: [
      { to: '/my-work', label: 'My work', icon: 'listChecks', classic: '/tasks', keywords: 'tasks approvals inbox pending overdue' },
      { to: '/notifications', label: 'Notifications', icon: 'bell', classic: '/notices', keywords: 'alerts notices bell unread' },
      c('/mobile', 'Mobile app (demo)', 'smartphone', 'franchise app simulator'),
    ],
  },
  {
    // Reports and analysis across modules (MIS and the AI overview are two tabs of one page).
    title: 'Reports',
    icon: 'chart',
    tile: 'bg-fuchsia-500',
    links: [
      c('/reports', 'Reports', 'chart', 'mis export'),
      { ...c('/operations/mis', 'Operations MIS & AI', 'sparkles', 'mis reports operations ai overview insights rules escalation'), also: ['/operations/ai-overview'] },
      c('/operations/hamp-report', 'HAMP report', 'chart', 'hamp'),
    ],
  },
  {
    title: 'Sites & franchises',
    icon: 'atm',
    tile: 'bg-brand-500',
    links: [
      c('/master-data/sites', 'Sites', 'atm', 'site master atm id tis engineer mapping'),
      c('/projects/active', 'Projects', 'folder', 'project site register lifecycle'),
      c('/projects/installation', 'Site installation', 'wrench', 'readiness activation'),
      c('/master-data/setup-tracker', 'Site setup tracker', 'sparkles', 'department wise pending tasks ai insights employee wise completion prediction alerts reminders'),
    ],
  },
  {
    title: 'Franchise',
    icon: 'building',
    tile: 'bg-orange-500',
    links: [
      c('/franchise', 'Franchises', 'building', 'network tiers hierarchy transfers exits'),
      { ...c('/onboarding/applications', 'Franchise registrations', 'userPlus', 'onboarding registration'), also: ['/franchise/onboarding', '/franchise/apna-app'] },
      c('/kyc', 'KYC', 'checkCircle', 'verification documents'),
      c('/operations/franchise-uploads', 'Franchise uploads', 'smartphone', 'app photos kyc verify'),
    ],
  },
  {
    title: 'Service',
    icon: 'message',
    tile: 'bg-rose-500',
    links: [
      c('/operations/complaints', 'Complaints', 'message', 'tickets sla escalation docket'),
      c('/operations/reconciliation', 'Disputes & charge-backs', 'alertTriangle', 'failed transactions chargeback settlement reconciliation'),
      c('/operations/daak', 'Postal & courier', 'send', 'daak mail dispatch'),
    ],
  },
  {
    title: 'Cash & ATM operations',
    icon: 'banknote',
    tile: 'bg-emerald-500',
    links: [
      { ...c('/operations/cbr', 'CBR register', 'banknote', 'cash balancing replenishment'), also: ['/cbr'] },
      c('/operations/eod', 'EOD', 'clock', 'end of day'),
      c('/operations/eod/monthly', 'Monthly EOD', 'clock', 'month end reconcile difference'),
      c('/operations/cash-loading', 'Cash loading', 'truck', 'register cra'),
      { ...c('/operations/bm-cash-forecast', 'Cash forecast', 'trendingUp', 'indent additional loading fund bm ffm alf forecast projection'), also: ['/operations/alf-forecast'] },
      c('/operations/alf', 'ALF register', 'wallet', 'additional loading fund disburse recovery mapping'),
      c('/operations/txn-data', 'Transaction data', 'arrowLeftRight', 'txn data'),
      c('/operations/wla-statement', 'WLA statements', 'fileText', 'statement'),
      c('/operations/rp-rolls', 'RP rolls', 'printer', 'receipt paper'),
    ],
  },
  {
    title: 'Money',
    icon: 'wallet',
    tile: 'bg-amber-500',
    links: [
      c('/finance/payouts', 'Payouts', 'wallet', 'commission franchise mf smf team leader plans monthly'),
      c('/finance/sd', 'Security deposits', 'shield', 'sd security deposit'),
      c('/finance/clf', 'Cash loading funds', 'banknote', 'clf'),
      c('/finance/gst', 'GST', 'percent', 'invoice mapping gstin'),
      { ...c('/finance/tds-compliance', 'TDS', 'fileText', 'tds letters certificate form 16a upload compliance'), also: ['/operations/tds'] },
      c('/finance/settlement-bank', 'Bank & settlement', 'landmark', 'accounts settlement bank mapping'),
      c('/finance/hr-payments', 'HR payments', 'users', 'salary staff expenses'),
      c('/operations/site-expenses', 'Site expenses', 'receipt', 'rent electricity business model payouts'),
    ],
  },
  {
    title: 'Legal',
    icon: 'scale',
    tile: 'bg-indigo-500',
    links: [
      c('/legal', 'Legal documents', 'scale', 'loi affidavit agreement pvc cheques'),
      c('/legal/fm-checks', 'FM checks', 'checkCircle', 'fm cheques'),
    ],
  },
  {
    title: 'People',
    icon: 'users',
    tile: 'bg-teal-500',
    links: [
      c('/onboarding/users', 'Employees', 'users', 'staff users onboarding'),
      c('/hrms/attendance', 'Attendance', 'clock', 'punch shift'),
      c('/hrms/leave', 'Leave', 'calendar', 'regularisation'),
      c('/hrms/expenses', 'Expenses', 'receipt', 'claims reimbursement'),
    ],
  },
  {
    title: 'Communication',
    icon: 'mail',
    tile: 'bg-cyan-500',
    links: [
      c('/email/inbox', 'Email', 'mail', 'mailbox inbox'),
      c('/work-management/broadcast', 'Announcements', 'megaphone', 'broadcast notices'),
      c('/governance/push-notifications', 'Push notifications', 'bell', 'push'),
    ],
  },
  {
    title: 'Work',
    icon: 'listChecks',
    tile: 'bg-lime-600',
    links: [
      c('/tasks/command-center', 'All tasks', 'listChecks', 'task command center team'),
      c('/work-management/workflow-tasks', 'Workflow tasks', 'listChecks', 'workflow tasks escalation reassign module tasks'),
    ],
  },
  {
    title: 'Access control',
    icon: 'shield',
    tile: 'bg-violet-500',
    links: [
      c('/governance/users-access', 'Users & access', 'userPlus', 'block unlock disable reset mfa force logout'),
      c('/governance/roles', 'Roles & permissions', 'key', 'rights matrix'),
      c('/governance/devices', 'Devices', 'monitor', 'device approval'),
      c('/governance/live-sessions', 'Sessions', 'power', 'live sessions terminate'),
      c('/governance/login-history', 'Login history', 'history', 'logins'),
      c('/governance/alerts', 'Security alerts', 'alertCircle', 'suspicious'),
      c('/governance/security-audit', 'Audit log', 'inbox', 'audit trail'),
    ],
  },
  {
    title: 'Privacy',
    icon: 'lock',
    tile: 'bg-pink-500',
    links: [
      { to: '/governance/privacy', classic: '/governance/compliance', label: 'DPDP compliance', icon: 'lock', keywords: 'dpdp act modules data protection contact legal timelines' },
      c('/governance/privacy/consent', 'Consent & notices', 'checkCircle', 'consent records withdrawal history privacy notice version'),
      c('/governance/privacy/retention', 'Data retention & deletion', 'database', 'retention policy deletion queue legal hold'),
      c('/governance/privacy/vendors', 'Vendors & processors', 'building', 'vendor third party processor dpa agreement'),
      c('/governance/privacy/my', 'My privacy', 'user', 'my consents requests'),
    ],
  },
  {
    title: 'Settings',
    icon: 'settings',
    tile: 'bg-slate-500',
    links: [
      { ...c('/master-data/overview', 'Master data', 'database', 'master data hub engineers managers staff mapping tis accounts audit'), also: ['/master-data'] },
      c('/setup', 'Setup', 'settings', 'setup sla rules escalation contacts business settings org unit hierarchy email templates email log notifications address checklists workflow audit categories'),
      { ...c('/operations/masters', 'Operations master data', 'layers', 'operations masters complaint master'), also: ['/operations/complaint-master'] },
      c('/governance/security-admin', 'Security policy', 'shield', 'password otp mfa lockout watermark'),
      c('/governance/backup', 'Backup & recovery', 'database', 'backup restore'),
    ],
  },
]

import { moduleNav } from '~/modules'

// Menu entries a rebuilt module adds or renames (matched by path; new paths join the named group).
for (const m of moduleNav) {
  const existing = NAV.flatMap((g) => g.links).find((l) => l.to === m.path)
  if (existing) Object.assign(existing, { label: m.label, icon: m.icon, keywords: m.keywords ?? existing.keywords })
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
  Overview: 'Workspace',
  Reports: 'Reports & Analytics',
  'Sites & franchises': 'Sites & Projects',
  Franchise: 'Franchise Network',
  Service: 'Service Desk',
  'Cash & ATM operations': 'ATM Operations',
  Money: 'Finance & Accounts',
  Legal: 'Legal & Compliance',
  People: 'HR Management',
  Communication: 'Communications',
  Work: 'Tasks & Workflow',
  'Access control': 'Identity & Access',
  Privacy: 'Data Privacy (DPDP)',
  Settings: 'System Configuration',
}
for (const g of NAV) {
  g.key = g.title
  g.title = GROUP_NAMES[g.title] ?? g.title
}

export const CLASSIC_URL = ((import.meta.env.VITE_CLASSIC_URL as string | undefined) ?? '').replace(/\/$/, '')

/** URL slug of a sidebar group, e.g. 'Cash & ATM operations' -> 'cash-and-atm-operations'. */
export const slugOf = (title: string) => title.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/** Where a sidebar group opens: Dashboard opens the Dashboard, every other group its page of boxes. */
export const hubPath = (group: { title: string }) => (group.title === 'Dashboard' ? '/' : `/section/${slugOf(group.title)}`)

/** The group and link a path belongs to (the longest matching link wins, so /finance/payouts/plans beats /finance/payouts). */
export function matchLink<G extends NavGroup>(groups: G[], pathname: string): { group: G; link: NavLink } | null {
  let best: { group: G; link: NavLink; len: number } | null = null
  for (const group of groups)
    for (const link of group.links) {
      // The most specific match wins: /master-data/sites (Sites) beats the /master-data prefix of Master data.
      for (const to of link.end ? [link.to] : [link.to, ...(link.also ?? [])]) {
        const hit = link.end ? pathname === to : pathname === to || pathname.startsWith(`${to === '/' ? '' : to}/`)
        if (hit && (!best || to.length > best.len)) best = { group, link, len: to.length }
      }
    }
  return best
}

/** Find the nav link for a v2 path (used for page titles on /classic screens). */
export function linkFor(pathname: string): { group: NavGroup; link: NavLink } | null {
  for (const group of NAV) for (const link of group.links) if (link.to === pathname) return { group, link }
  return null
}
