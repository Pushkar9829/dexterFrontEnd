const BASE = ['Finance', 'Payouts', 'Plan Mapping']
export const planCrumbs: Record<string, string[]> = {
  '/finance/payouts/plans': BASE,
  '/finance/payouts/plans/new': [...BASE, 'Create Plan'],
  '/finance/payouts/plans/mapping': [...BASE, 'Site-wise Mapping'],
  '/finance/payouts/plans/:code/edit': [...BASE, 'Edit Plan'],
  '/finance/payouts/plans/:code': [...BASE, 'Plan'],
}
