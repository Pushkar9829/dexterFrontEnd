// Light payout data for the list screens (Payout runs, Overview).
// The current app's `usePayoutData()` hydrates every payout store, and its monthly loader fetches every run's
// header, then every run's detail, then every run's lines. The list screens only need the run headers, which
// `GET /payout/batches` already returns (totals, approved adjustment total, file, releases). The Overview also
// needs a few line-level facts (pending adjustments, failures awaiting confirmation, UTRs pending); those exist
// only on lines that are past approval, so only those runs' lines are fetched.
// When the full monthly store is already loaded (a run record or the processing screen was opened), or in mock
// mode, the screens read the current app's stores instead, so they stay in step with optimistic updates.
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { apiEnabled } from '@/lib/api'
import { createLoader, fetchAll, type LoadState } from '@/data/opsApi'
import { accountsLoader, businessLoader, monthlyLoader, plansLoader, rulesLoader, tlLoader } from '@/data/payoutApi'
import { usePayout, type PayoutBatch } from '@/data/payout'
import { batchNet, effNet, releaseOf, useExt, type Adjustment } from './monthly/lib'

export type { LoadState }

/** Loaders the Overview needs besides runs (no monthly lines, no forecasts, no audit). */
export const OVERVIEW_LOADERS = [rulesLoader, plansLoader, accountsLoader, tlLoader, businessLoader]

/** Combine several load states into one. */
export const combine = (...s: LoadState[]): LoadState => ({
  loading: s.some((x) => x.loading),
  error: s.find((x) => x.error)?.error ?? null,
  loaded: s.every((x) => x.loaded),
})

/** Full monthly store state (loaded once any screen ran the current app's monthly loader). */
const useMonthlyState = () => useSyncExternalStore(monthlyLoader.subscribe, monthlyLoader.getState)

// ── run headers ─────────────────────────────────────────────────────────────
type BBatch = Omit<PayoutBatch, 'id' | 'maker' | 'checker' | 'gst'> & {
  batchId: string
  maker?: string
  makerName?: string
  checkerName?: string
  rejectReason?: string
  adjustments?: number
  file?: { fileName: string; fileType?: string; sizeBytes?: number }
  releases?: { paymentMode: string; debitAccount: string; valueDate: string }[]
}
// Same mapping as the current app's batchFromApi (not exported there).
const fromApi = (b: BBatch): PayoutBatch => {
  const rel = b.releases?.[b.releases.length - 1]
  return {
    id: b.batchId,
    name: b.name,
    fy: b.fy,
    month: b.month,
    type: b.type,
    vertical: b.vertical,
    fileName: b.file?.fileName,
    fileType: b.file?.fileType,
    fileSizeKb: b.file?.sizeBytes ? Math.round(b.file.sizeBytes / 1024) : undefined,
    records: b.records,
    gross: b.gross,
    gst: 0,
    tds: b.tds,
    net: b.net,
    paymentDate: rel?.valueDate,
    paymentMode: rel?.paymentMode,
    bankAccount: rel?.debitAccount,
    status: b.status,
    maker: b.makerName || b.maker || '—',
    checker: b.checkerName,
    createdAt: String(b.createdAt),
    remarks: b.rejectReason,
  }
}

let headers: PayoutBatch[] = []
let approvedAdj = new Map<string, number>()
const headersLoader = createLoader('payout runs', async () => {
  const list = await fetchAll<BBatch>('/payout/batches')
  headers = list.map(fromApi)
  approvedAdj = new Map(list.map((b) => [b.batchId, b.adjustments ?? 0]))
})

export type RunHeaders = { batches: PayoutBatch[]; netOf: (b: PayoutBatch) => number; state: LoadState; full: boolean }

/** Payout run headers, without lines. `netOf` = net after approved adjustments. */
export function useRunHeaders(): RunHeaders {
  const monthly = useMonthlyState()
  const full = !apiEnabled || monthly.loaded
  const store = usePayout()
  const ext = useExt()
  const head = useSyncExternalStore(headersLoader.subscribe, headersLoader.getState)
  useEffect(() => {
    // fresh headers on every visit (one request); skipped when the full store is already in memory
    if (apiEnabled && !monthlyLoader.getState().loaded) void headersLoader.reload()
  }, [])
  return useMemo<RunHeaders>(
    () =>
      full
        ? { batches: store.batches, netOf: (b) => batchNet(b, ext.adjustments), state: monthly, full }
        : { batches: headers, netOf: (b) => b.net + (approvedAdj.get(b.id) ?? 0), state: head, full },
    [full, store.batches, ext.adjustments, monthly, head],
  )
}

/** Lines are needed (download, open a run): make sure the full monthly store is loaded. */
export const loadRunLines = () => monthlyLoader.load()

// ── line-level facts for the Overview ──────────────────────────────────────
type BLine = {
  lineId: string
  batchId: string
  atmId: string
  net: number
  adjTotal?: number
  pay?: string
  utrStatus?: string
  failReason?: string
  failSource?: string
  failMarkedBy?: string
  adjustments?: {
    adjId: string
    kind: Adjustment['kind']
    before: number
    after: number
    delta: number
    reason: string
    byName?: string
    by: string
    at: string
    status?: Adjustment['status']
  }[]
}
export type PendingAdj = Pick<
  Adjustment,
  'id' | 'batchId' | 'lineId' | 'atmId' | 'kind' | 'before' | 'after' | 'delta' | 'reason' | 'by' | 'byId' | 'at'
>
export type FailureToConfirm = {
  lineId: string
  batchId: string
  atmId: string
  amount: number
  reason?: string
  markedBy?: string
  at?: string
}
export type RunSignals = { adjustments: PendingAdj[]; failures: FailureToConfirm[]; utrPending: number }

const EMPTY: RunSignals = { adjustments: [], failures: [], utrPending: 0 }
/** Runs whose lines can carry adjustments, releases and failures (adjustments are only allowed after approval). */
const PAST_APPROVAL = new Set<PayoutBatch['status']>(['Approved', 'Released', 'Completed', 'On Hold'])
const APPROVED_LIKE = new Set<PayoutBatch['status']>(['Approved', 'Released', 'Completed'])

let lineSignals: RunSignals = EMPTY
const signalsLoader = createLoader('payout run lines', async () => {
  await headersLoader.load()
  const runs = headers.filter((b) => PAST_APPROVAL.has(b.status))
  const status = new Map(runs.map((b) => [b.id, b.status]))
  const per = await Promise.all(runs.map((b) => fetchAll<BLine>(`/payout/batches/${encodeURIComponent(b.id)}/lines`)))
  const out: RunSignals = { adjustments: [], failures: [], utrPending: 0 }
  for (const l of per.flat()) {
    for (const a of l.adjustments ?? [])
      if (a.status === 'Pending')
        out.adjustments.push({
          id: a.adjId,
          batchId: l.batchId,
          lineId: l.lineId,
          atmId: l.atmId,
          kind: a.kind,
          before: a.before,
          after: a.after,
          delta: a.delta,
          reason: a.reason,
          by: a.byName || a.by,
          byId: a.by,
          at: String(a.at),
        })
    if (l.pay === 'Failed' && l.failSource === 'Manual')
      out.failures.push({
        lineId: l.lineId,
        batchId: l.batchId,
        atmId: l.atmId,
        amount: l.net + (l.adjTotal ?? 0),
        reason: l.failReason,
        markedBy: l.failMarkedBy,
      })
    if (APPROVED_LIKE.has(status.get(l.batchId)!) && l.pay === 'Released' && (l.utrStatus ?? 'Pending') === 'Pending') out.utrPending++
  }
  lineSignals = out
})
/** Pending adjustments, manual failures awaiting a second user, and released lines without a UTR. */
export function useRunSignals(batches: PayoutBatch[], full: boolean): { signals: RunSignals; state: LoadState } {
  const store = usePayout()
  const ext = useExt()
  const st = useSyncExternalStore(signalsLoader.subscribe, signalsLoader.getState)
  useEffect(() => {
    if (apiEnabled && !monthlyLoader.getState().loaded) void signalsLoader.reload()
  }, [])
  const fromStore = useMemo<RunSignals>(() => {
    if (!full) return EMPTY
    const byId = new Map(batches.map((b) => [b.id, b]))
    const out: RunSignals = { adjustments: ext.adjustments.filter((a) => a.status === 'Pending'), failures: [], utrPending: 0 }
    for (const l of store.lines) {
      const b = byId.get(l.batchId)
      // releaseOf only for runs past approval; draft / pending / rejected lines have no release state
      if (!b || !PAST_APPROVAL.has(b.status)) continue
      const r = releaseOf(l, b, ext)
      if (r.pay === 'Failed' && r.failSource === 'Manual')
        out.failures.push({
          lineId: l.id,
          batchId: b.id,
          atmId: l.atmId,
          amount: effNet(l, ext.adjustments),
          reason: r.failReason,
          markedBy: r.failMarkedBy,
          at: r.at,
        })
      if (APPROVED_LIKE.has(b.status) && r.pay === 'Released' && r.utrStatus === 'Pending') out.utrPending++
    }
    return out
  }, [full, batches, store.lines, ext])
  return full ? { signals: fromStore, state: { loading: false, error: null, loaded: true } } : { signals: lineSignals, state: st }
}
