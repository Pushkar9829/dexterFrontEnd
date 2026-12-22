// Company settings (GET /settings/company, PUT by Super Admin / Admin): the company's own particulars that used to be
// hard-coded — invoice bill-to block and SAC/HSN, payout debit accounts, the payout bank list and financial years.
// One shared load per page view; the old constants are the fallback while it loads (or when it cannot be read).
import { useEffect, useState } from 'react'
import { get, put } from '@/lib/api'
import { BANKS, FY_OPTIONS } from '@/data/payout'
import { COMPANY_ACCOUNTS } from '@/modules/payouts/monthly/lib'

export const ACCOUNT_PURPOSES = ['Payout source', 'Operations', 'Collections', 'Settlement', 'Other'] as const
export type AccountPurpose = (typeof ACCOUNT_PURPOSES)[number]
export type CompanyAccount = {
  bank: string
  accountName: string
  accountNo: string
  ifsc: string
  purpose: AccountPurpose
  maskedAccountNo?: string
  label?: string
}
export type CompanySettings = {
  legalName: string
  address: string
  gstin: string
  pan: string
  state: string
  stateCode: string
  email: string
  phone: string
  sacCode: string
  hsnConfirmed: boolean
  bankAccounts: CompanyAccount[]
  banks: string[]
  fyOptions: string[]
  updatedAt?: string
  updatedByName?: string
}

export const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/
export const IFSC_RE = /^[A-Z]{4}[A-Z0-9]{7}$/

export const maskAccountNo = (n: string) => (n ? `${'X'.repeat(Math.max(0, n.length - 4))}${n.slice(-4)}` : '')
/** Debit-account text a payout release records ("Name - number", the format of the old hard-coded list). */
export const accountLabel = (a: Pick<CompanyAccount, 'accountName' | 'accountNo'>) => `${a.accountName} - ${a.accountNo}`

/** Fallback while loading: the values the screens hard-coded before (v1 COMPANY_ACCOUNTS / BANKS / FY_OPTIONS). */
export const FALLBACK: CompanySettings = {
  legalName: '',
  address: '',
  gstin: '',
  pan: '',
  state: '',
  stateCode: '',
  email: '',
  phone: '',
  sacCode: '99940',
  hsnConfirmed: false,
  bankAccounts: COMPANY_ACCOUNTS.map((s) => {
    const [name, no = ''] = s.split(' - ')
    return {
      bank: '',
      accountName: name,
      accountNo: no,
      ifsc: '',
      purpose: /payout/i.test(name) ? 'Payout source' : 'Operations',
      maskedAccountNo: maskAccountNo(no),
      label: s,
    }
  }),
  banks: [...BANKS],
  fyOptions: [...FY_OPTIONS],
}

let cache: { at: number; p: Promise<CompanySettings> } | null = null
const listeners = new Set<(s: CompanySettings) => void>()

/** Read the settings (shared for 60 s). */
export function loadCompanySettings(force = false): Promise<CompanySettings> {
  if (!cache || force || Date.now() - cache.at > 60_000) {
    const p = get<CompanySettings>('/settings/company')
    cache = { at: Date.now(), p }
    p.catch(() => {
      if (cache?.p === p) cache = null
    })
  }
  return cache.p
}
/** Save (Super Admin / Admin); every mounted reader gets the new values. */
export async function saveCompanySettings(s: CompanySettings): Promise<CompanySettings> {
  const body = { ...s }
  delete body.updatedAt
  delete body.updatedByName
  const out = await put<CompanySettings>('/settings/company', {
    ...body,
    bankAccounts: s.bankAccounts.map(({ bank, accountName, accountNo, ifsc, purpose }) => ({
      bank,
      accountName,
      accountNo,
      ifsc,
      purpose,
    })),
  })
  cache = { at: Date.now(), p: Promise.resolve(out) }
  listeners.forEach((fn) => fn(out))
  return out
}

/** Settings for a screen: `settings` is the fallback until the server answers (`loaded` false). */
export function useCompanySettings() {
  const [state, setState] = useState<{ settings: CompanySettings; loaded: boolean; error: string | null }>({
    settings: FALLBACK,
    loaded: false,
    error: null,
  })
  useEffect(() => {
    let live = true
    const take = (s: CompanySettings) => live && setState({ settings: s, loaded: true, error: null })
    listeners.add(take)
    loadCompanySettings().then(
      take,
      (e: unknown) => live && setState((x) => ({ ...x, error: e instanceof Error ? e.message : 'Could not load the company settings' })),
    )
    return () => {
      live = false
      listeners.delete(take)
    }
  }, [])
  return state
}

/** Debit accounts for a payout release: payout-source accounts first, then the rest (labels as the release records them). */
export const payoutDebitAccounts = (s: CompanySettings) =>
  [...s.bankAccounts.filter((a) => a.purpose === 'Payout source'), ...s.bankAccounts.filter((a) => a.purpose !== 'Payout source')].map(
    (a) => ({
      value: a.label ?? accountLabel(a),
      text: `${a.accountName} · ${a.maskedAccountNo ?? maskAccountNo(a.accountNo)}${a.bank ? ` · ${a.bank}` : ''}`,
    }),
  )
