/** NEW routes only — existing EOD / WLA / TDS / Transaction Data routes stay in pages/operations/routes.tsx. */

const BASE = ['Operations', 'EOD Management']
export const eodCrumbs: Record<string, string[]> = {
  '/operations/eod/record': [...BASE, 'EOD Master'],
  '/operations/eod/otc': [...BASE, 'OTC Generation'],
  '/operations/eod/record/:id': [...BASE, 'EOD Master', 'EOD Record'],
  '/operations/eod/otc/:token': [...BASE, 'OTC Generation'],
  '/operations/eod/exceptions': [...BASE, 'Exception Review'],
}
