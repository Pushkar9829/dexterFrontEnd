// Where a workflow task / notification of each module is worked on.
// Screen to open for a workflow module (the current app's screen at its own path, or its v2 rebuild at the same path).
export const MODULE_SCREEN: Record<string, string> = {
  Operations: '/operations',
  CBR: '/operations/cbr',
  'Cash Loading': '/operations/cash-loading',
  ALF: '/operations/alf',
  EOD: '/operations/eod',
  'WLA Statement': '/operations/wla-statement',
  'TDS Letter': '/operations/tds',
  'Transaction Data': '/operations/txn-data',
  'Postal & Courier': '/operations/daak',
  Reconciliation: '/operations/reconciliation',
  Complaint: '/operations/complaints',
  Projects: '/projects/active',
  'Site Installation': '/projects/installation',
  Onboarding: '/onboarding/applications',
  Legal: '/legal',
  Finance: '/finance',
  'Work Management': '/tasks/my',
  'Reports & MIS': '/reports',
  HRMS: '/hrms',
  Franchise: '/franchise',
  'Master Data': '/master-data/sites',
  Uploads: '/operations/franchise-uploads',
}
export const screenFor = (module?: string) => (module && MODULE_SCREEN[module]) || '/dashboard'
