// One-line descriptions shown on the small page boxes of each sidebar group (keyed by the link's path).
// A link without one falls back to its search keywords.
export const NAV_DESC: Record<string, string> = {
  // Overview
  '/my-work': 'Tasks and approvals assigned to you',
  '/notifications': 'Alerts and notices for you',
  '/reports': 'Registers, data reports and exports',
  '/governance/atm-audit-trail': 'Every ATM with a downloadable audit-trail PDF',
  '/operations/mis': 'MIS reports, AI insights and escalation rules',
  '/operations/hamp-report': 'HAMP compliance by site and month',
  '/operations/calling': 'Franchisee / site calls, status and follow-ups',
  '/operations/ai-overview': 'Insights, rules and escalations',
  '/mobile': 'Try the franchise app in the browser',
  '/user/help-support': 'Guides, FAQs and support tickets',
  // Sites & franchises
  '/master-data/sites': 'ATM sites, IDs and mappings',
  '/projects/active': 'Every site, its mapping and lifecycle',
  '/projects/installation': 'Readiness and site activation',
  '/franchise': 'Franchise master data: every franchise, tier and ATM',
  '/franchise/apna-app': 'Apna app franchise records',
  '/franchise/onboarding': 'Network registration links',
  '/franchise/transfers': 'Re-map a franchise to a new parent (SMF / MF / Company / Team Leader)',
  '/franchise/exits': 'Franchise exits and settlement',
  '/onboarding/applications': 'New franchise applications',
  '/kyc': 'Verify franchise documents',
  // Service
  '/operations/complaints': 'Tickets, SLAs and escalations',
  '/operations/reconciliation': 'Failed transactions and charge-back disputes',
  '/operations/reconciliation/failed-txns': 'Failed ATM withdrawal disputes and reversals',
  '/operations/reconciliation/charge-back': 'Charge-backs raised by issuing banks',
  '/operations/franchise-uploads': 'Photos and files sent from the app',
  '/operations/daak': 'Postal mail and courier dispatch',
  // Cash & ATM operations
  '/operations/cbr': 'Cash balancing and replenishment',
  '/cbr/replenishment': 'CBR replenishment register',
  '/operations/eod': 'End-of-day cash counters',
  '/operations/eod/overview': 'Consolidated report / overview',
  '/operations/eod/monthly': 'Month-end EOD reconciliation',
  '/operations/cash-loading': 'Cash loading register',
  '/operations/bm-cash-forecast': 'BM site cash indents and loading funds',
  '/operations/sf-cash-forecast': 'ALF Forecast (SF daily forecast)',
  '/cbr/consolidated': 'Datewise consolidated cash balance reports',
  '/operations/eod/crm': 'Cash recycler machine EOD requests',
  '/operations/cash-loading/overview': 'Self funding CBR and counter verification',
  '/operations/cash-loading/register': 'Cash loading register',
  '/operations/alf': 'ALF Forecast register: disbursal and recovery',
  '/operations/alf-forecast': 'ALF form, SF daily forecast, approvals, disbursal and recovery',
  '/operations/txn-data': 'ATM transaction data',
  '/operations/wla-statement': 'White-label ATM statements',
  '/operations/rp-rolls': 'Receipt paper roll stock',
  '/operations/tds': 'TDS letters and certificates',
  '/operations/site-expenses': 'Rent, electricity and site costs',
  // Money
  '/finance/payouts': 'Franchise commission payouts',
  '/finance/payouts/plans': 'Payout plans and rates',
  '/finance/payouts/monthly': 'Monthly payout runs',
  '/finance/payouts/accounts/beneficiaries': 'Franchise payout bank accounts',
  '/finance/sd': 'Track and manage security deposit details and transactions',
  '/finance/account-management': 'Partner payouts, settlement bank accounts and TDS compliance',
  '/finance/clf': 'Cash loading funds, transactions and reconciliation',
  '/finance/gst': 'GST mapping, invoices and returns',
  '/finance/tds-compliance': 'TDS challans and compliance',
  '/finance/settlement-bank': 'Settlement banks and accounts',
  '/finance/settlement-account': 'New account mapping (WLA, Axis indent, ICICI SR) or change request',
  '/finance/payout-account': 'New payout account mapping or change request',
  '/finance/hr-payments': 'Employee payments, allowances and deductions',
  '/finance/company-settings': 'Company, GSTIN and bank details',
  // Legal
  '/legal': 'LOI, affidavits and agreements',
  '/legal/data': 'Legal status by site',
  '/legal/fm-checks': 'FM cheques',
  '/legal/other-documents': 'Other legal paperwork',
  '/legal/pvc': 'PVC compliance, persons, reminders and policy',
  // People
  '/onboarding/users': 'Staff accounts and onboarding',
  '/hrms/attendance': 'Punches and shifts',
  '/hrms/leave': 'Leave and regularisation',
  '/hrms/expenses': 'Expense claims and reimbursement',
  // Communication
  '/email/inbox': 'Company mailbox',
  '/work-management/broadcast': 'Notices to staff and franchises',
  '/governance/push-notifications': 'Push messages to the app',
  '/tasks/command-center': 'All team tasks in one place',
  '/tasks': 'Tasks for your team',
  // Access control
  '/governance/users-access': 'Block, unlock and reset users',
  '/governance/roles': 'Rights for each role',
  '/governance/devices': 'Approve sign-in devices',
  '/governance/live-sessions': 'Live sessions and sign-outs',
  '/governance/login-history': 'Past sign-ins',
  '/governance/alerts': 'Suspicious activity',
  '/governance/security-audit': 'Who changed what, and when',
  // Privacy
  '/governance/compliance': 'Consents, retention and vendors',
  '/governance/privacy': 'DPDP modules, contact and legal timelines',
  '/governance/privacy/consent': 'Consent records and privacy notices',
  '/governance/privacy/retention': 'Retention rules and deletion queue',
  '/governance/privacy/vendors': 'Processors and their DPAs',
  '/governance/privacy/my': 'Your consents and requests',
  '/governance/privacy/grievances': 'Privacy complaints and SLAs',
  '/governance/privacy/breaches': 'Breach incidents and reports',
  '/governance/privacy/rights': 'Access, correction and erasure',
  // Settings
  '/master-data/overview': 'Engineer, manager and staff mapping, category masters, TIS register and audit log',
  '/master-data/categories': 'Master lists and categories',
  '/work-management/workflow-tasks': 'Central task list for all modules with escalation and reassignment',
  '/setup': 'SLA rules, escalation, business settings, email templates, notifications and checklists',
  '/operations/masters': 'The 15 operational masters and the complaint master',
  '/setup/sla-rules': 'SLA and escalation matrix',
  '/setup/complaint-types': 'Complaint categories, types and FLM required',
  '/setup/email-templates': 'Email templates',
  '/governance/security-admin': 'Password, OTP and lockout rules',
  '/governance/backup': 'Backups and restore',
}

/** The box's one-line description: the written one, else the first few search keywords. */
export function descFor(link: { to: string; keywords?: string; desc?: string }): string {
  const d = link.desc ?? NAV_DESC[link.to]
  if (d) return d
  if (link.to.startsWith('/section/') && link.to.endsWith('/overview')) return 'Key numbers, queues and trends across every page in this area'
  const words = (link.keywords ?? '').split(/\s+/).filter(Boolean).slice(0, 5).join(' ')
  return words ? words[0].toUpperCase() + words.slice(1) : ''
}
