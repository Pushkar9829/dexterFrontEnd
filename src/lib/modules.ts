// Where a workflow task / notification of each module is worked on.
// Screen to open for a workflow module (the current app's screen at its own path, or its v2 rebuild at the same path).
export const MODULE_SCREEN: Record<string, string> = {
  Operations: '/operations',
  CBR: '/operations/cbr-register',
  'Cash Loading': '/operations/cash-loading-overview',
  ALF: '/operations/alf',
  EOD: '/operations/eod',
  'WLA Statement': '/operations/wla-statements',
  'TDS Letter': '/operations/tds-letters',
  'Transaction Data': '/operations/transaction-data',
  'Postal & Courier': '/operations/postal-courier',
  Reconciliation: '/operations/reconciliation',
  Complaint: '/operations/complaints',
  Projects: '/projects/active',
  'Site Installation': '/projects/installation',
  Onboarding: '/franchise/registrations',
  Legal: '/legal/documents',
  Finance: '/finance',
  'Work Management': '/communication-hub/team-tasks/my',
  'Reports & MIS': '/reports',
  HRMS: '/hrms',
  Franchise: '/franchise/master-data',
  'Master Data': '/projects/site-master',
  Uploads: '/franchise/uploads',
}
export const screenFor = (module?: string) => (module && MODULE_SCREEN[module]) || '/dashboard'
