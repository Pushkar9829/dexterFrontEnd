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

/** 21.12.2026: CBR register lives at /operations/cbr (old /cbr/replenishment redirects). `base` kept for callers. */
export function registerOf(key: RegisterKey, base = '/operations/cbr-register'): Register {
  if (key === 'cbr')
    return {
      key,
      kind: 'CBR',
      master: cbrMaster,
      title: 'CBR register',
      noun: 'CBR',
      newLabel: 'New CBR',
      listPath: base,
      formPath: `${base}/new`,
      crumbs: [{ label: 'CBR register', to: base }],
    }
  return {
    key,
    kind: 'Cash Loading',
    master: clMaster,
    title: 'Cash loading register',
    noun: 'cash loading entry',
    newLabel: 'New cash loading',
    listPath: '/operations/cash-loading-register',
    formPath: '/operations/cash-loading-register/new',
    // client 14.12.2026: /operations/cash-loading is Sumit's two-box page (Overview, Cash loading register)
    crumbs: [
      { label: 'Cash loading', to: '/operations/cash-loading-overview' },
      { label: 'Cash loading register', to: '/operations/cash-loading-register' },
    ],
  }
}

export const cbrBaseOf = (_pathname: string) => '/operations/cbr-register'
