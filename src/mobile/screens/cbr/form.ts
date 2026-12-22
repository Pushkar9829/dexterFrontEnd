// CBR / Cash Loading entry: state, calculations and save / submit. Field for field the same as v1
// (MobileCbrScreen.tsx) — same totals, same master input, same validation messages, same API calls.
import { useMemo, useState } from 'react'
import { siteStore } from '@/data/network'
import { apiEnabled, uploadFile } from '@/lib/api'
import { mobileFrStore } from '@/modules/operations/eod/fmt'
import { KIND_META, cbrMaster, checkSiteFor, newDoc, type CashDoc, type CashKind } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'

export type DenomKey = 100 | 200 | 500
export const DENOMS: DenomKey[] = [100, 200, 500]
export type Counts = Record<DenomKey, number>
export type Mode = 'axis' | 'wla'
export type SlipFile = { name: string; size: string; previewUrl?: string; uploadedAt: string; type?: string; file?: File }

const zero = (): Counts => ({ 100: 0, 200: 0, 500: 0 })
export const calcTotal = (c: Counts) => c[100] * 100 + c[200] * 200 + c[500] * 500
/** v1 handleCountChange: parseInt, blank / negative → 0. */
export const toCount = (v: string) => {
  const n = parseInt(v, 10)
  return isNaN(n) || n < 0 ? 0 : n
}

export function slipFrom(file: File): SlipFile {
  return {
    name: file.name,
    size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
    previewUrl: URL.createObjectURL(file),
    uploadedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    type: file.type,
    file,
  }
}

/**
 * UAT 05.12.2026 (app p2): each site's funding category comes from Site Master (the site's mapped account):
 * Axis Indent (AXIS, also ICICI SR) → the Axis indent form only; WLA Account → the WLA account form only.
 * null = not mapped yet; the franchisee then picks the form and the CRM is asked to map the site.
 */
export function formOfSite(atmId: string): Mode | null {
  const t = siteStore
    .get()
    .sites.find((s) => s.atmId === atmId.trim().toUpperCase())
    ?.account?.type?.toUpperCase()
  return t === 'AXIS' || t === 'ICICI' ? 'axis' : t === 'WLA' ? 'wla' : null
}

export function useCbrForm() {
  const [pickedMode, setMode] = useState<Mode>('axis')
  const [atmId, setAtmId] = useState(
    () => siteStore.get().sites.find((s) => s.frId === mobileFrStore.get() && (s.siteType === 'FFM' || s.siteType === 'SF'))?.atmId ?? '',
  )
  const mappedMode = formOfSite(atmId)
  const mode: Mode = mappedMode ?? pickedMode
  const [txnDate, setTxnDate] = useState(() => new Date().toISOString().slice(0, 10))
  // Axis indent
  const [hpyGivenIndent, setHpyGivenIndent] = useState('')
  const [revisedIndent, setRevisedIndent] = useState('')
  const [withdrawalFund, setWithdrawalFund] = useState('')
  const [axisDenomCounts, setAxisDenomCounts] = useState<Counts>(zero)
  // WLA account
  const [lastDayBalance, setLastDayBalance] = useState('')
  const [hpyGivenFund, setHpyGivenFund] = useState('')
  const [wlaWithdrawalCounts, setWlaWithdrawalCounts] = useState<Counts>(zero)
  // Cash counts
  const [rejectCounts, setRejectCounts] = useState<Counts>(zero)
  const [cassetteCounts, setCassetteCounts] = useState<Counts>(zero)
  const [loadingCounts, setLoadingCounts] = useState<Counts>(zero)
  const [handCounts, setHandCounts] = useState<Counts>(zero)
  // Slips + remark
  const [counter01Slip, setCounter01Slip] = useState<SlipFile | null>(null)
  const [counter02Slip, setCounter02Slip] = useState<SlipFile | null>(null)
  const [remark, setRemark] = useState('')

  const route = useMemo(() => {
    const cbr = checkSiteFor('CBR', atmId)
    if (cbr.ok) return { ok: true as const, kind: 'CBR' as const, snap: cbr.snap }
    const cl = checkSiteFor('Cash Loading', atmId)
    if (cl.ok) return { ok: true as const, kind: 'Cash Loading' as const, snap: cl.snap }
    return {
      ok: false as const,
      error: cl.snap ? `${cl.snap.fundingModel} site (${cl.snap.siteType}) — CBR / Cash Loading entry is not applicable.` : cbr.error,
    }
  }, [atmId])

  const totalReject = calcTotal(rejectCounts)
  const totalCassette = calcTotal(cassetteCounts)
  const totalLoading = calcTotal(loadingCounts)
  const totalHand = calcTotal(handCounts)
  const totalWlaWithdrawal = calcTotal(wlaWithdrawalCounts)
  const todayClosingBalance = Number(lastDayBalance || 0) + Number(hpyGivenFund || 0) - totalWlaWithdrawal
  const axisWithdrawalDenoms = calcTotal(axisDenomCounts)

  /** v1: changing an Axis denomination count rewrites the withdrawal fund with the denomination total. */
  const setAxisCount = (d: DenomKey, v: string) => {
    const next = { ...axisDenomCounts, [d]: toCount(v) }
    setAxisDenomCounts(next)
    setWithdrawalFund(String(calcTotal(next)))
  }
  const setCount = (set: React.Dispatch<React.SetStateAction<Counts>>) => (d: DenomKey, v: string) =>
    set((p) => ({ ...p, [d]: toCount(v) }))

  const dailyIndent = mode === 'axis' ? Number(revisedIndent || hpyGivenIndent || 0) : Number(hpyGivenFund || 0)
  const cashWithdrawal = mode === 'axis' ? Number(withdrawalFund || 0) : totalWlaWithdrawal

  const slipDoc = (s: SlipFile | null, label: string): CashDoc[] =>
    s ? [newDoc(`${label} – ${s.name}`, Math.round((parseFloat(s.size) || 1) * 1024 * 1024))] : []
  const masterInput = (kind: CashKind) => ({
    atmId,
    formName: KIND_META[kind].formNames[0],
    date: txnDate,
    lastDate: '',
    amount: totalLoading,
    dailyIndent,
    cashWithdrawal,
    openingBalance: kind === 'Cash Loading' && mode === 'wla' ? Number(lastDayBalance || 0) : 0,
    remarks: `${mode === 'axis' ? 'Axis Indent' : 'WLA Account'} form (app). ${remark}`.trim(),
    documents: [...slipDoc(counter01Slip, 'Counter 01'), ...slipDoc(counter02Slip, 'Counter 02')],
  })
  const masterFor = (kind: CashKind) => (kind === 'CBR' ? cbrMaster : clMaster)

  /** API mode: upload the picked counter slips → documents carrying the server file ids (v1 uploadSlips). */
  const uploadSlips = async (): Promise<CashDoc[]> => {
    const out: CashDoc[] = []
    for (const [s, label] of [
      [counter01Slip, 'Counter 01'],
      [counter02Slip, 'Counter 02'],
    ] as const) {
      if (!s) continue
      if (!s.file) throw new Error(`${label} slip: pick the photo / PDF again (the file is needed for upload).`)
      const r = await uploadFile(s.file, {
        purpose: 'cbr-slip',
        entity: route.ok && route.kind === 'CBR' ? 'CbrRecord' : 'CashLoadingRecord',
      })
      out.push({ id: r.fileId, name: `${label} – ${s.name}`, size: s.file.size, at: new Date().toISOString(), by: 'Franchise App' })
    }
    return out
  }

  /** v1 handleSubmit checks, in the same order. Returns the first error or null. */
  const submitError = (): string | null => {
    if (!route.ok) return route.error
    if (totalLoading <= 0) return 'Enter the loading denominations before submitting.'
    if (!counter01Slip && !counter02Slip) return 'Attach at least one counter slip.'
    return null
  }

  /** Save as draft then submit with the acknowledgement (v1 confirmAck / confirmAckApi). */
  const submit = async (ackLang: 'Hindi' | 'English'): Promise<{ ok: true; id: string; kind: CashKind } | { ok: false; error: string }> => {
    if (!route.ok) return { ok: false, error: route.error }
    const kind = route.kind
    const master = masterFor(kind)
    try {
      if (apiEnabled) {
        const documents = await uploadSlips()
        const saved = await master.saveDraftAsync({ ...masterInput(kind), documents }, { asFranchise: true, channel: 'Franchise App' })
        if (!saved.ok) return { ok: false, error: saved.error }
        const res = await master.submitAsync(saved.id, { lang: ackLang, asFranchise: true })
        if (!res.ok) return { ok: false, error: `${res.error} (kept as draft ${saved.id})` }
        return { ok: true, id: saved.id, kind }
      }
      const saved = master.saveDraft(masterInput(kind), { asFranchise: true, channel: 'Franchise App' })
      if (!saved.ok) return { ok: false, error: saved.error }
      const res = master.submit(saved.id, { lang: ackLang, asFranchise: true })
      if (!res.ok) return { ok: false, error: `${res.error} (kept as draft ${saved.id})` }
      return { ok: true, id: saved.id, kind }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Upload failed' }
    }
  }

  /** v1 saveDraft. */
  const saveDraft = async (): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
    if (!route.ok) return { ok: false, error: route.error }
    const kind = route.kind
    try {
      if (apiEnabled) {
        const documents = await uploadSlips()
        return await masterFor(kind).saveDraftAsync({ ...masterInput(kind), documents }, { asFranchise: true, channel: 'Franchise App' })
      }
      return masterFor(kind).saveDraft(masterInput(kind), { asFranchise: true, channel: 'Franchise App' })
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Upload failed' }
    }
  }

  return {
    mode,
    setMode,
    mappedMode,
    atmId,
    setAtmId,
    txnDate,
    setTxnDate,
    route,
    hpyGivenIndent,
    setHpyGivenIndent,
    revisedIndent,
    setRevisedIndent,
    withdrawalFund,
    setWithdrawalFund,
    axisDenomCounts,
    setAxisCount,
    axisWithdrawalDenoms,
    lastDayBalance,
    setLastDayBalance,
    hpyGivenFund,
    setHpyGivenFund,
    wlaWithdrawalCounts,
    setWlaCount: setCount(setWlaWithdrawalCounts),
    totalWlaWithdrawal,
    todayClosingBalance,
    rejectCounts,
    setRejectCount: setCount(setRejectCounts),
    totalReject,
    cassetteCounts,
    setCassetteCount: setCount(setCassetteCounts),
    totalCassette,
    loadingCounts,
    setLoadingCount: setCount(setLoadingCounts),
    totalLoading,
    handCounts,
    setHandCount: setCount(setHandCounts),
    totalHand,
    counter01Slip,
    setCounter01Slip,
    counter02Slip,
    setCounter02Slip,
    remark,
    setRemark,
    dailyIndent,
    cashWithdrawal,
    submitError,
    submit,
    saveDraft,
  }
}
export type CbrForm = ReturnType<typeof useCbrForm>
