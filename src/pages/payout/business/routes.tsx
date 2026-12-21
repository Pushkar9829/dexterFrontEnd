const BM = ['Workspace', 'Finance', 'Payouts', 'Business Model']
export const businessCrumbs: Record<string, string[]> = {
  '/finance/payouts/business': BM,
  '/finance/payouts/business/sites': [...BM, 'BM Site Master'],
  '/finance/payouts/business/sites/new': [...BM, 'BM Site Master', 'New'],
  '/finance/payouts/business/categories': [...BM, 'Category Master'],
  '/finance/payouts/business/payouts': [...BM, 'Site Wise Payout'],
  '/finance/payouts/business/payouts/new': [...BM, 'Site Wise Payout', 'New'],
  '/finance/payouts/business/pnl': [...BM, 'P&L Overview'],
  '/operations/site-expenses': ['Workspace', 'Operations', 'Site Expenses (BM)'],
  '/operations/bm-cash-forecast': ['Workspace', 'Operations', 'BM Site Cash Forecast'],
  '/operations/alf-forecast': ['Workspace', 'Operations', 'ALF Forecast'],
}
