/** Old address → where it lives now. */
export const TOP_REDIRECTS: Record<string, string> = {
  '/employees': '/onboarding/users',
  '/employee-onboarding': '/onboarding/users/new',
  '/home': '/',
  '/finance/account-management/payout': '/finance/payouts',
  '/finance/account-management/payout/new': '/finance/payouts',
  '/finance/account-management/payout/:id': '/finance/payouts',
  '/finance/payout': '/finance/payouts',
  '/finance/payout/new': '/finance/payouts',
  '/finance/payout/:id': '/finance/payouts',
  '/governance/sessions': '/identity-and-access/sessions',
  '/governance/audit': '/governance/security-audit',
  '/governance/compliance': '/governance/privacy',
}
