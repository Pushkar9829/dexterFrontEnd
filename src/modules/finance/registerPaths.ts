// Address of each finance register (list, `/new`, `/:id`). Apart from ./registers so the route list stays small at start-up.
export const REGISTER_PATH = {
  'security-deposits': '/finance/sd',
  clf: '/finance/clf',
  'gst-invoices': '/finance/gst-invoices',
  'gst-mappings': '/finance/gst-mapping',
  'settlement-mappings': '/finance/account-mapping',
  'ac-change-requests': '/finance/change-request',
  'account-openings': '/finance/account-opening',
  'settlement-banks': '/finance/settlement-bank/banks',
  'payout-accounts': '/finance/payout-account',
  'tds-compliance': '/finance/tds-compliance',
  salaries: '/finance/staff-salary',
  'staff-expenses': '/finance/expenses',
  'overage-payments': '/finance/overage-payments',
  'icici-sr': '/finance/icici-sr',
} as const

export type RegisterKey = keyof typeof REGISTER_PATH
