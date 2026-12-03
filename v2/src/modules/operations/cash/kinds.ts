// The two funding-model cash registers share one set of screens; each reads ONLY its own master (§3.2 / §19.1).
import { cbrMaster, type CashKind, type CashMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'

export type RegisterKey = 'cbr' | 'cl'

export type Register = {
  key: RegisterKey
  kind: CashKind
  master: CashMaster
  title: string
  noun: string
  newLabel: string
  listPath: string
  formPath: string
  crumbs: { label: string; to: string }[]
}

/** `base` keeps the /operations/cbr alias working for CBR. */
export function registerOf(key: RegisterKey, base = '/cbr'): Register {
  if (key === 'cbr')
    return {
      key, kind: 'CBR', master: cbrMaster,
      title: 'CBR register', noun: 'CBR', newLabel: 'New CBR',
      listPath: `${base}/replenishment`, formPath: `${base}/replenishment/new`,
      crumbs: [{ label: 'CBR register', to: `${base}/replenishment` }],
    }
  return {
    key, kind: 'Cash Loading', master: clMaster,
    title: 'Cash loading register', noun: 'cash loading entry', newLabel: 'New cash loading',
    listPath: '/operations/cash-loading', formPath: '/operations/cash-loading/new',
    crumbs: [{ label: 'Cash loading register', to: '/operations/cash-loading' }],
  }
}

export const cbrBaseOf = (pathname: string) => (pathname.startsWith('/operations/cbr') ? '/operations/cbr' : '/cbr')
