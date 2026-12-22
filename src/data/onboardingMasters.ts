// Onboarding dropdown masters (UAT 06.12.2026): State → District → City, plans, banks → branches, CRA agencies and
// registered vendors. Options come from the Category masters (GET /categories, loaded at sign-in into categoryStore);
// where a master has no entries yet, a built-in default list is used (states / districts, banks, CRA agencies); plans = Plan master + the form's plans.
import { useMemo } from 'react'
import { PLANS } from './applications'
import { INDIA_DISTRICTS } from './indiaDistricts'
import { useCategories, type CategoryItem } from './network'

export const DEFAULT_BANKS = [
  'State Bank of India',
  'Punjab National Bank',
  'Bank of Baroda',
  'Canara Bank',
  'Union Bank of India',
  'Bank of India',
  'Indian Bank',
  'Central Bank of India',
  'Indian Overseas Bank',
  'UCO Bank',
  'Bank of Maharashtra',
  'Punjab & Sind Bank',
  'HDFC Bank',
  'ICICI Bank',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'IndusInd Bank',
  'Yes Bank',
  'IDBI Bank',
  'IDFC FIRST Bank',
  'Federal Bank',
  'South Indian Bank',
  'Karur Vysya Bank',
  'City Union Bank',
  'Tamilnad Mercantile Bank',
  'Karnataka Bank',
  'Bandhan Bank',
  'RBL Bank',
  'DCB Bank',
  'CSB Bank',
  'Dhanlaxmi Bank',
  'Jammu & Kashmir Bank',
  'Nainital Bank',
  'AU Small Finance Bank',
  'Equitas Small Finance Bank',
  'Ujjivan Small Finance Bank',
  'Jana Small Finance Bank',
  'ESAF Small Finance Bank',
  'Suryoday Small Finance Bank',
  'Utkarsh Small Finance Bank',
  'Airtel Payments Bank',
  'India Post Payments Bank',
  'Fino Payments Bank',
  'Paytm Payments Bank',
]
export const DEFAULT_CRA_AGENCIES = [
  'CMS Info Systems',
  'SIS Prosegur Cash Services',
  'Writer Safeguard',
  'Radiant Cash Management Services',
  "Brink's India",
  'Securitrans India',
  'Checkmate Services',
]
export const STATE_LIST = Object.keys(INDIA_DISTRICTS)

const names = (items: CategoryItem[], parent?: string) =>
  items.filter((i) => i.active && (parent === undefined || (i.category ?? '').toLowerCase() === parent.toLowerCase())).map((i) => i.name)
const uniqSorted = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b))

/** Dropdown options for the onboarding form; master entries win, the built-in list fills an empty master. */
export function useOnboardingOptions(f: {
  state?: string
  district?: string
  corrState?: string
  bankName?: string
  wlaBankName?: string
}) {
  const c = useCategories() as unknown as Record<string, CategoryItem[] | undefined>
  return useMemo(() => {
    const list = (k: string) => c[k] ?? []
    const states = names(list('states'))
    const districtsOf = (state?: string) => {
      if (!state) return []
      const m = names(list('districts'), state)
      return uniqSorted(m.length ? m : (INDIA_DISTRICTS[state] ?? []))
    }
    const citiesOf = (state?: string, district?: string) =>
      state && district ? uniqSorted(names(list('cities'), `${state}|${district}`)) : []
    const banks = names(list('banks'))
    const branchesOf = (bank?: string) => (bank ? uniqSorted(names(list('bankBranches'), bank)) : [])
    const plans = names(list('plans'))
    const cra = names(list('craAgencies'))
    return {
      states: uniqSorted(states.length ? states : STATE_LIST),
      districtsOf,
      citiesOf,
      districts: districtsOf(f.state),
      cities: citiesOf(f.state, f.district),
      corrDistricts: districtsOf(f.corrState),
      banks: uniqSorted(banks.length ? banks : DEFAULT_BANKS),
      branchesOf,
      plans: uniqSorted([...plans, ...PLANS]),
      craAgencies: uniqSorted(cra.length ? cra : DEFAULT_CRA_AGENCIES),
      vendors: list('vendors').filter((v) => v.active),
    }
  }, [c, f.state, f.district, f.corrState])
}
