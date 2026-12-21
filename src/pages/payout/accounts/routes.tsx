const BASE = ['Finance', 'Payouts']
export const accountCrumbs: Record<string, string[]> = {
  '/finance/payouts/accounts': [...BASE, 'Account Mapping', 'Payout Data'],
  '/finance/payouts/accounts/beneficiaries': [...BASE, 'Account Mapping', 'Beneficiary Accounts'],
  '/finance/payouts/accounts/approvals': [...BASE, 'Account Mapping', 'Approvals'],
  '/finance/payouts/accounts/new': [...BASE, 'Account Mapping', 'New Beneficiary Account'],
  '/finance/payouts/accounts/:id': [...BASE, 'Account Mapping', 'Beneficiary Account'],
  '/finance/payouts/team-leader': [...BASE, 'Team Leader', 'Sharing Rules'],
  '/finance/payouts/team-leader/calculation': [...BASE, 'Team Leader', 'Monthly Calculation'],
  '/finance/payouts/team-leader/new': [...BASE, 'Team Leader', 'New Sharing Rule'],
  '/finance/payouts/team-leader/:id': [...BASE, 'Team Leader', 'Sharing Rule'],
}
