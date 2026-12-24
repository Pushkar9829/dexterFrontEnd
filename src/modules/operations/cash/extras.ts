// Fields of Sumit's CBR / cash loading forms (8d8afe2) that the v2 cash masters do not carry in their shared types:
// CBR Time / Loading Time, CRA Name, Last Day TXN Count, Last Day TXN Amount (₹), Withdrawal Indent and the
// "Cash & Transaction Details" Type 1-4 denomination grid. The backend stores them on the same CBR / Cash Loading
// record (optional fields: the franchise app does not send them). This module reads / writes them next to the record:
// API mode → PATCH /records/:id (draft or returned only) and the raw /records list; mock mode → a local store.
import { del, get, patch } from '@/lib/api'
import { createStore } from '@/lib/store'
import { apiEnabled, createLoader, fetchAll, fromPaise, toPaise } from '@/data/opsApi'
import { cashBase } from '@/data/cbrApi'
import type { CashKind } from '@/data/cbr'

/** Sumit's denomination columns, in his order. This is the STORED order of every cashDetails row (backend
 *  CASH_DETAIL_TYPES = [200, 100, 500, 2000]) — never reorder it; use CASH_TYPE_DISPLAY for the on-screen order. */
export const CASH_TYPES = [
  { label: 'Type 1 - 200', sub: '(₹200)', value: 200 },
  { label: 'Type 2 - 100', sub: '(₹100)', value: 100 },
  { label: 'Type 3 - 500', sub: '(₹500)', value: 500 },
  { label: 'Type 4 - 2000', sub: '(₹2,000)', value: 2000 },
] as const

/** UAT 16.12.2026 ("only location interchange"): the grid shows ₹100 before ₹200 — ₹100, ₹200, ₹500, ₹2,000.
 *  Display only: `index` points into CASH_TYPES / the stored array, so saved counts keep their meaning. */
export const CASH_TYPE_DISPLAY = [1, 0, 2, 3].map((index, pos) => ({
  index,
  value: CASH_TYPES[index]!.value,
  sub: CASH_TYPES[index]!.sub,
  label: `Type ${pos + 1} - ${CASH_TYPES[index]!.value}`,
}))

export type Particular = { key: string; label: string; info: string }
/** Sumit's PARTICULARS rows (CashReplenishmentForm / CashLoadingForm). */
export function particularsOf(kind: CashKind): Particular[] {
  const cl = kind === 'Cash Loading'
  return [
    {
      key: 'opening',
      label: 'Opening Balance',
      info: `Cash balance available at the beginning of the ${cl ? 'loading' : 'replenishment'} cycle`,
    },
    { key: 'dispensed', label: 'Cash Dispensed', info: 'Total amount dispensed by the ATM since last reconciliation' },
    { key: 'purge', label: 'Cash in Purge Bin', info: 'Notes diverted to purge/reject bin due to pick/sensor errors' },
    { key: 'cassettes', label: 'Cash in Cassettes', info: 'Current physical currency residing inside currency cassettes' },
    {
      key: 'physical',
      label: cl ? 'Physical Cash Before Loading' : 'Physical Cash Before Replenishment',
      info: 'Actual physical count verified in the ATM before adding fresh notes',
    },
    { key: 'overage', label: 'Overage', info: 'Excess cash detected beyond system switch records' },
    { key: 'shortage', label: 'Shortage', info: 'Deficit cash detected compared to system switch records' },
    cl
      ? { key: 'loading', label: 'Cash Loading', info: 'Fresh currency loaded during the current cycle' }
      : { key: 'replenishment', label: 'Cash Replenishment', info: 'Fresh currency loaded during the current cycle' },
    { key: 'closing', label: 'Closing Balance', info: `Final verified balance following ${cl ? 'cash loading' : 'replenishment'}` },
    { key: 'switch', label: 'Switch Counter', info: 'Terminal electronic balance recorded by the host switch' },
  ]
}

/** Sumit's CRA Name options. */
export const CRA_OPTIONS = ['CMS Info Systems', 'Writer Safeguard', 'SIS Prosegur', 'Brinks India', 'FR']

export const timeLabelOf = (kind: CashKind) => (kind === 'CBR' ? 'CBR Time' : 'Loading Time')

/** particular key → note counts per CASH_TYPES column (null = blank). */
export type CashDetails = Record<string, (number | null)[]>
export type CashExtras = {
  eodTime?: string
  craName?: string
  lastDayTxnCount?: number | null
  lastDayTxnAmount?: number | null // rupees
  withdrawalIndent?: string
  /** Typed on the franchise app's form (rupees; null = blank). undefined = not on this form, the stored value stays. */
  revisedIndent?: number | null
  cashDetails?: CashDetails
  // UAT 15.12.2026 upper box: Axis Indent Based | WLA Account Based (rupees; null = blank)
  boxType?: BoxType
  boxOpeningBalance?: number | null
  givenSettlement?: number | null
  closingBalance?: number | null
}

/** UAT 15.12.2026: the two upper-box types of the daily form (values as stored by the backend). */
export const BOX_TYPES = [
  { value: 'Axis Indent', label: 'Axis Indent Based' },
  { value: 'WLA Account', label: 'WLA Account Based' },
] as const
export type BoxType = (typeof BOX_TYPES)[number]['value']
/** Default box type of a site: a WLA settlement account mapping → WLA Account Based, else Axis Indent Based. */
export const boxTypeOfSite = (site?: { account?: { type?: string } } | null): BoxType =>
  String(site?.account?.type ?? '').toUpperCase() === 'WLA' ? 'WLA Account' : 'Axis Indent'

/** Σ count × denomination of one particular row (₹). */
export const rowTotal = (d: CashDetails | undefined, key: string) =>
  (d?.[key] ?? []).reduce<number>((s, n, i) => s + (n ?? 0) * (CASH_TYPES[i]?.value ?? 0), 0)
/** Row total, or null when the row was never filled. */
export const rowTotalOrNull = (d: CashDetails | undefined, key: string) => (d?.[key]?.some((n) => n != null) ? rowTotal(d, key) : null)

type ApiExtras = {
  recordId: string
  eodTime?: string
  craName?: string
  lastDayTxnCount?: number | null
  lastDayTxnAmountPaise?: number | null
  withdrawalIndent?: string
  revisedIndentPaise?: number | null
  cashDetails?: CashDetails
  boxType?: BoxType
  boxOpeningBalancePaise?: number | null
  givenSettlementPaise?: number | null
  closingBalancePaise?: number | null
}
const fromApi = (a: ApiExtras): CashExtras => ({
  eodTime: a.eodTime ?? '',
  craName: a.craName ?? '',
  lastDayTxnCount: a.lastDayTxnCount ?? null,
  lastDayTxnAmount: a.lastDayTxnAmountPaise == null ? null : fromPaise(a.lastDayTxnAmountPaise),
  withdrawalIndent: a.withdrawalIndent ?? '',
  revisedIndent: a.revisedIndentPaise == null ? null : fromPaise(a.revisedIndentPaise),
  cashDetails: a.cashDetails,
  boxType: a.boxType ?? 'Axis Indent',
  boxOpeningBalance: a.boxOpeningBalancePaise == null ? null : fromPaise(a.boxOpeningBalancePaise),
  givenSettlement: a.givenSettlementPaise == null ? null : fromPaise(a.givenSettlementPaise),
  closingBalance: a.closingBalancePaise == null ? null : fromPaise(a.closingBalancePaise),
})
const paiseOrNull = (v: number | null | undefined) => (v == null ? null : toPaise(v))
const toApi = (x: CashExtras) => ({
  eodTime: x.eodTime ?? '',
  craName: x.craName ?? '',
  lastDayTxnCount: x.lastDayTxnCount ?? null,
  lastDayTxnAmountPaise: x.lastDayTxnAmount == null ? null : toPaise(x.lastDayTxnAmount),
  withdrawalIndent: x.withdrawalIndent ?? '',
  ...(x.revisedIndent !== undefined ? { revisedIndentPaise: paiseOrNull(x.revisedIndent) } : {}),
  ...(x.cashDetails ? { cashDetails: x.cashDetails } : {}),
  ...(x.boxType ? { boxType: x.boxType } : {}),
  ...(x.boxOpeningBalance !== undefined ? { boxOpeningBalancePaise: paiseOrNull(x.boxOpeningBalance) } : {}),
  ...(x.givenSettlement !== undefined ? { givenSettlementPaise: paiseOrNull(x.givenSettlement) } : {}),
  ...(x.closingBalance !== undefined ? { closingBalancePaise: paiseOrNull(x.closingBalance) } : {}),
})

/** API body of the extras, for sending them in the same PATCH / POST as the record (UAT 16.12.2026). */
export const cashExtrasBody = (x: CashExtras) => toApi(x)

const KINDS: CashKind[] = ['CBR', 'Cash Loading']
const stores = Object.fromEntries(
  KINDS.map((k) => [
    k,
    createStore<Record<string, CashExtras>>(apiEnabled ? `dexter.api.cash-extras.${k}` : `dexter.cash-extras.${k}.v1`, () => ({})),
  ]),
) as Record<CashKind, ReturnType<typeof createStore<Record<string, CashExtras>>>>
const loaders = Object.fromEntries(
  KINDS.map((k) => [
    k,
    createLoader(`${k} form details`, async () => {
      const rows = await fetchAll<ApiExtras>(`${cashBase(k)}/records`)
      stores[k].set(Object.fromEntries(rows.map((r) => [r.recordId, fromApi(r)])))
    }),
  ]),
) as Record<CashKind, ReturnType<typeof createLoader>>

/** All extras of a master, by record id (loads them from the backend in API mode). */
export function useCashExtras(kind: CashKind) {
  loaders[kind].use()
  return stores[kind].use()
}
/** Extras plus the load state (forms wait for it before showing saved values). */
export function useCashExtrasState(kind: CashKind) {
  const st = loaders[kind].use()
  return { extras: stores[kind].use(), ...st }
}

/** One record's extras straight from the backend (the list may not be loaded yet). */
export async function fetchCashExtras(kind: CashKind, id: string): Promise<CashExtras | undefined> {
  if (!apiEnabled) return stores[kind].get()[id]
  try {
    const r = await get<ApiExtras>(`${cashBase(kind)}/records/${id}`)
    const x = fromApi(r)
    stores[kind].set((p) => ({ ...p, [id]: x }))
    return x
  } catch {
    return stores[kind].get()[id]
  }
}

/** Save the extras on a Draft / Returned record. Call right after saveDraftAsync and before submit. */
export async function saveCashExtras(kind: CashKind, id: string, x: CashExtras): Promise<{ ok: true } | { ok: false; error: string }> {
  if (apiEnabled) {
    try {
      const r = await patch<ApiExtras>(`${cashBase(kind)}/records/${id}`, toApi(x))
      stores[kind].set((p) => ({ ...p, [id]: fromApi(r) }))
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : 'Could not save the form details.' }
    }
  } else stores[kind].set((p) => ({ ...p, [id]: x }))
  return { ok: true }
}

/** client 15.12.2026 (Sumit's CBR list has Delete): Draft / Returned / Rejected records only; reason required (audited). */
export async function deleteCashRecord(kind: CashKind, id: string, reason: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!apiEnabled) return { ok: false, error: 'Delete needs the live API.' }
  try {
    await del(`${cashBase(kind)}/records/${encodeURIComponent(id)}`, { reason })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Could not delete the record.' }
  }
}

/** UAT 15.12.2026 (WLA Account Based): the ATM's opening balance for a date — the closing balance of its latest earlier
 *  entry, auto-fetched. API mode → GET /opening-balance; mock mode → the local records + extras. */
export async function fetchOpeningBalance(
  kind: CashKind,
  atmId: string,
  date: string,
  local: { id: string; atmId: string; date: string; status: string }[],
): Promise<{ amount: number; fromId: string | null; fromDate: string } | null> {
  if (!atmId || !date) return null
  if (apiEnabled) {
    try {
      const r = await get<{ openingBalancePaise: number | null; fromRecordId: string | null; fromDate: string | null }>(
        `${cashBase(kind)}/opening-balance`,
        { atmId, date },
      )
      return r.openingBalancePaise == null
        ? null
        : { amount: fromPaise(r.openingBalancePaise), fromId: r.fromRecordId, fromDate: r.fromDate ?? '' }
    } catch {
      return null
    }
  }
  const xs = stores[kind].get()
  const prev = local
    .filter((r) => r.atmId === atmId && r.date < date && r.status !== 'Rejected' && xs[r.id]?.closingBalance != null)
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  return prev ? { amount: xs[prev.id]!.closingBalance!, fromId: prev.id, fromDate: prev.date } : null
}
