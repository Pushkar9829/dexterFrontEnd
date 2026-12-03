// v2 navigation: MealJi-style groups of direct links (no hub pages).
// `to`      the v2 route. Screens not rebuilt yet are the current app's own screens, mounted in v2 at the same path.
// `classic` the matching path in the current app; also used to hide links the role cannot open (same rules: lib/rbac routeBlock).
// `keywords` extra words the menu search matches.

export type NavLink = { to: string; label: string; icon: string; classic?: string; keywords?: string; end?: boolean; badge?: number }
export type NavGroup = { title: string; icon: string; tile: string; links: NavLink[] }

const c = (classic: string, label: string, icon: string, keywords?: string): NavLink => ({ to: classic, classic, label, icon, keywords })

export const NAV: NavGroup[] = [
  {
    title: 'Overview',
    icon: 'dashboard',
    tile: 'bg-sky-500',
    links: [
      { to: '/', label: 'Dashboard', icon: 'dashboard', end: true, classic: '/dashboard' },
      { to: '/my-work', label: 'My work', icon: 'listChecks', classic: '/tasks', keywords: 'tasks approvals inbox pending overdue' },
      { to: '/notifications', label: 'Notifications', icon: 'bell', classic: '/notices', keywords: 'alerts notices bell unread' },
      c('/reports', 'Reports', 'chart', 'mis export'),
      c('/operations/mis', 'MIS', 'chart', 'mis reports operations'),
      c('/operations/ai-overview', 'Operations overview', 'trendingUp', 'ai overview insights rules escalation'),
      c('/mobile', 'Mobile app (demo)', 'smartphone', 'franchise app simulator'),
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
      c('/franchise', 'Franchises', 'building', 'network tiers hierarchy transfers exits'),
      c('/onboarding/applications', 'Franchise applications', 'userPlus', 'onboarding registration'),
      c('/kyc', 'KYC', 'checkCircle', 'verification documents'),
    ],
  },
  {
    title: 'Service',
    icon: 'message',
    tile: 'bg-rose-500',
    links: [
      c('/operations/complaints', 'Complaints', 'message', 'tickets sla escalation docket'),
      c('/operations/reconciliation', 'Disputes & charge-backs', 'alertTriangle', 'failed transactions chargeback settlement reconciliation'),
      c('/operations/franchise-uploads', 'Franchise uploads', 'smartphone', 'app photos kyc verify'),
      c('/operations/daak', 'Postal & courier', 'send', 'daak mail dispatch'),
    ],
  },
  {
    title: 'Cash & ATM operations',
    icon: 'banknote',
    tile: 'bg-emerald-500',
    links: [
      c('/operations/cbr', 'CBR', 'banknote', 'cash balancing replenishment'),
      c('/operations/eod', 'EOD', 'clock', 'end of day'),
      c('/operations/eod/monthly', 'Monthly EOD', 'clock', 'month end reconcile difference'),
      c('/operations/cash-loading', 'Cash loading', 'truck', 'register cra'),
      c('/operations/bm-cash-forecast', 'Cash forecast & ALF', 'trendingUp', 'indent additional loading fund bm ffm'),
      c('/operations/alf', 'ALF register', 'wallet', 'additional loading fund disburse recovery mapping'),
      c('/operations/alf-forecast', 'ALF forecast', 'trendingUp', 'alf forecast projection'),
      c('/operations/txn-data', 'Transactions', 'arrowLeftRight', 'txn data'),
      c('/operations/wla-statement', 'WLA statement', 'fileText', 'statement'),
      c('/operations/rp-rolls', 'RP rolls', 'printer', 'receipt paper'),
      c('/operations/hamp-report', 'HAMP report', 'chart', 'hamp'),
      c('/operations/tds', 'TDS letters', 'fileText', 'tds certificate form 16a upload'),
      c('/operations/site-expenses', 'Site expenses', 'receipt', 'rent electricity business model'),
    ],
  },
  {
    title: 'Money',
    icon: 'wallet',
    tile: 'bg-amber-500',
    links: [
      c('/finance/payouts', 'Payouts', 'wallet', 'commission franchise mf smf team leader plans monthly'),
      c('/finance/sd', 'Security deposit', 'shield', 'sd'),
      c('/finance/clf', 'Cash loading funds', 'banknote', 'clf'),
      c('/finance/gst', 'GST', 'percent', 'invoice mapping gstin'),
      c('/operations/tds', 'TDS', 'fileText', 'tds letters compliance'),
      c('/finance/settlement-bank', 'Bank & settlement', 'landmark', 'accounts settlement bank mapping'),
      c('/finance/hr-payments', 'HR payments', 'users', 'salary staff expenses'),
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
      c('/tasks/command-center', 'All tasks', 'listChecks', 'task command center team'),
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
      c('/governance/compliance', 'DPDP compliance', 'lock', 'consent rights grievances breaches retention vendors'),
      c('/governance/privacy/my', 'My privacy', 'user', 'my consents requests'),
    ],
  },
  {
    title: 'Settings',
    icon: 'settings',
    tile: 'bg-slate-500',
    links: [
      c('/master-data/overview', 'Master data', 'database', 'master data hub engineers managers staff mapping tis accounts audit'),
      c('/master-data/categories', 'Masters & categories', 'database', 'masters categories'),
      c('/setup', 'Setup', 'settings', 'setup business settings org unit hierarchy email log notifications address checklists workflow audit'),
      c('/operations/masters', 'Operations masters', 'layers', 'operations masters permissions'),
      c('/setup/sla-rules', 'SLA & escalation', 'clock', 'sla escalation matrix hierarchy'),
      c('/setup/email-templates', 'Email templates', 'mail', 'templates'),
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

export const CLASSIC_URL = ((import.meta.env.VITE_CLASSIC_URL as string | undefined) ?? '').replace(/\/$/, '')

/** Find the nav link for a v2 path (used for page titles on /classic screens). */
export function linkFor(pathname: string): { group: NavGroup; link: NavLink } | null {
  for (const group of NAV) for (const link of group.links) if (link.to === pathname) return { group, link }
  return null
}
