// CBR / Cash Loading entry: state, calculations and save / submit. The fields, their options and the stored values are the
// CRM form's own (modules/operations/cash: CashForm + extras), so an entry from the app fills the same register columns.
import { useEffect, useMemo, useState } from 'react'
import { siteStore } from '@/data/network'
import { apiEnabled, uploadFile } from '@/lib/api'
import { todayIso } from '@/lib/format'
import { useTxnStore } from '@/data/txnData'
import { mobileFrStore } from '@/modules/operations/eod/fmt'
import { KIND_META, cbrMaster, checkSiteFor, newDoc, type CashDoc, type CashKind, type CashRecord } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import {
  cashExtrasBody,
  fetchCashExtras,
  fetchOpeningBalance,
  rowTotal,
  rowTotalOrNull,
  saveCashExtras,
  timeLabelOf,
  type CashDetails,
  type CashExtras,
} from '@/modules/operations/cash/extras'
import { useMyCashRecords } from '../ops/data'

export type Mode = 'axis' | 'wla'
export type SlipFile = { name: string; size: string; previewUrl?: string; uploadedAt: string; type?: string; file?: File }
/** Same limit as the CRM form's supporting documents. */
export const MAX_SLIP_BYTES = 5 * 1024 * 1024

/** The grid row the saved amount comes from. */
export const loadKeyOf = (kind: CashKind) => (kind === 'Cash Loading' ? 'loading' : 'replenishment')
const validMoney = (v: string) => v === '' || (!Number.isNaN(Number(v)) && Number(v) >= 0)
const numOrNull = (v: string) => (v === '' ? null : Number(v))
const str = (n?: number | null) => (n == null ? '' : String(n))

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

/** `edit` = a Draft / Returned record of the franchise with its stored form details. */
export function useCbrForm(edit?: { rec: CashRecord; extras?: CashExtras }) {
  const rec = edit?.rec
  const x = edit?.extras
  const [pickedMode, setMode] = useState<Mode>(x?.boxType === 'WLA Account' ? 'wla' : 'axis')
  const [atmId, setAtmId] = useState(
    () =>
      rec?.atmId ??
      siteStore.get().sites.find((s) => s.frId === mobileFrStore.get() && (s.siteType === 'FFM' || s.siteType === 'SF'))?.atmId ??
      '',
  )
  const mappedMode = formOfSite(atmId)
  const mode: Mode = mappedMode ?? pickedMode
  const isWla = mode === 'wla'
  const [f, setF] = useState(() => ({
    date: rec?.date ?? todayIso(),
    time: x?.eodTime ?? '',
    craName: x?.craName ?? '',
    lastDayTxnCount: str(x?.lastDayTxnCount),
    lastDayTxnAmount: str(x?.lastDayTxnAmount),
    issuedIndent: rec ? String(rec.dailyIndent) : '',
    withdrawalIndent: x?.withdrawalIndent ?? '',
    cashWithdrawal: rec ? String(rec.cashWithdrawal) : '',
    openingBalance: str(x?.boxOpeningBalance),
    givenSettlement: str(x?.givenSettlement),
    closingBalance: str(x?.closingBalance),
    amount: rec ? String(rec.amount) : '',
    // entries saved before the form type had its own field carry it as a prefix of the remark
    remark: (rec?.remarks ?? '').replace(/^(Axis Indent|WLA Account) form \(app\)\.\s*/, ''),
  }))
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))
  const [details, setDetails] = useState<CashDetails>(x?.cashDetails ?? {})
  const [counter01Slip, setCounter01Slip] = useState<SlipFile | null>(null)
  const [counter02Slip, setCounter02Slip] = useState<SlipFile | null>(null)
  // The saved record and its documents: a second save updates it instead of creating another draft.
  const [savedId, setSavedId] = useState(rec?.id)
  const [docs, setDocs] = useState<CashDoc[]>(rec?.documents ?? [])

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
  const kind: CashKind = route.ok ? route.kind : 'CBR'

  const records = useMyCashRecords()
  const mine = useMemo(() => records.filter((r) => r.kind === kind && r.id !== savedId), [records, kind, savedId])
  const lastDate =
    rec?.lastDate ||
    mine
      .filter((r) => route.ok && r.atmId === route.snap.atmId && r.locked)
      .map((r) => r.date)
      .sort()
      .pop() ||
    ''
  const siteId = siteStore.get().sites.find((s) => s.atmId === atmId.trim().toUpperCase())?.siteId
  const txnRevisedIndent = useTxnStore().records.find((t) => t.siteId === siteId && t.txnDate === f.date)?.revisedIndent
  // Revised Indent = the entry's own value, else the daily transaction data's, until the user types one.
  const [typedRevised, setRevisedIndent] = useState<string | null>(x?.revisedIndent == null ? null : String(x.revisedIndent))
  const revisedIndentInput = typedRevised ?? str(txnRevisedIndent)

  // Opening Balance = the previous entry's closing balance, until the user types one.
  const [openingTouched, setOpeningTouched] = useState(x?.boxOpeningBalance != null)
  const [openingFrom, setOpeningFrom] = useState('')
  const okAtm = route.ok ? route.snap.atmId : ''
  useEffect(() => {
    if (!isWla || !okAtm || !f.date || openingTouched) return
    let live = true
    void fetchOpeningBalance(kind, okAtm, f.date, mine).then((o) => {
      if (!live) return
      setOpeningFrom(o?.fromDate ?? '')
      setF((p) => ({ ...p, openingBalance: o ? String(o.amount) : '' }))
    })
    return () => {
      live = false
    }
  }, [isWla, okAtm, f.date, openingTouched, kind, mine])
  const setOpeningBalance = (v: string) => (setOpeningTouched(true), set('openingBalance')(v))

  // Closing Balance is worked out (opening + given − withdrawal) until the user types one.
  const [closingTouched, setClosingTouched] = useState(x?.closingBalance != null)
  const worked = String(Number(f.openingBalance || 0) + Number(f.givenSettlement || 0) - Number(f.cashWithdrawal || 0))
  const anyBox = f.openingBalance !== '' || f.givenSettlement !== '' || f.cashWithdrawal !== ''
  const closingBalance = closingTouched ? f.closingBalance : anyBox ? worked : ''
  const setClosingBalance = (v: string) => (setClosingTouched(true), set('closingBalance')(v))

  /** `i` = position in the stored row (extras CASH_TYPES). */
  const setCount = (key: string, i: number, v: string) => {
    const n = v === '' ? null : Math.max(0, Math.trunc(Number(v)) || 0)
    const row = [0, 1, 2, 3].map((j) => (j === i ? n : (details[key]?.[j] ?? null)))
    const next = { ...details, [key]: row }
    setDetails(next)
    if (key === loadKeyOf(kind)) set('amount')(str(rowTotalOrNull(next, key)))
  }
  const totalOf = (key: string) => rowTotal(details, key)

  /** First problem of a step, or null (the CRM form's checks and messages). */
  const problem = (step: number): string | null => {
    if (step === 0) {
      if (!route.ok) return route.error
      if (!f.date) return 'Enter the date.'
      if (f.date > todayIso()) return 'The date cannot be in the future.'
      if (!f.time) return `Enter the ${timeLabelOf(kind)}.`
      if (!validMoney(f.lastDayTxnAmount)) return 'Last Day TXN Amount: enter a valid amount.'
    }
    if (step === 1) {
      const boxes: [string, string][] = isWla
        ? [
            ['Opening Balance', f.openingBalance],
            ['Given Settlement', f.givenSettlement],
            ['Cash withdrawal', f.cashWithdrawal],
            ['Closing Balance', closingBalance],
          ]
        : [
            ['Issued Indent', f.issuedIndent],
            ['Revised Indent', revisedIndentInput],
            ['Cash withdrawal', f.cashWithdrawal],
          ]
      const bad = boxes.find(([, v]) => !validMoney(v))
      if (bad) return `${bad[0]}: enter a valid amount.`
    }
    if (step === 2 && !(Number(f.amount) > 0)) return `${KIND_META[kind].amountLabel} must be more than ₹0.`
    if (step === 3 && !counter01Slip && !counter02Slip && !docs.length) return 'Attach at least one counter slip.'
    return null
  }
  const submitError = () => problem(0) ?? problem(1) ?? problem(2) ?? problem(3)

  const extras = (): CashExtras => ({
    eodTime: f.time,
    craName: f.craName,
    lastDayTxnCount: numOrNull(f.lastDayTxnCount),
    lastDayTxnAmount: numOrNull(f.lastDayTxnAmount),
    withdrawalIndent: f.withdrawalIndent.trim(),
    revisedIndent: isWla ? undefined : numOrNull(revisedIndentInput),
    cashDetails: Object.keys(details).length ? details : undefined,
    boxType: isWla ? 'WLA Account' : 'Axis Indent',
    boxOpeningBalance: isWla ? numOrNull(f.openingBalance) : null,
    givenSettlement: isWla ? numOrNull(f.givenSettlement) : null,
    closingBalance: isWla ? numOrNull(closingBalance) : null,
  })
  const input = (documents: CashDoc[]) => ({
    atmId,
    formName: rec?.formName || KIND_META[kind].formNames[0],
    date: f.date,
    lastDate,
    amount: Number(f.amount || 0),
    dailyIndent: isWla ? 0 : Number(f.issuedIndent || 0),
    cashWithdrawal: Number(f.cashWithdrawal || 0),
    openingBalance:
      kind === 'Cash Loading'
        ? (rowTotalOrNull(details, 'opening') ?? (isWla ? Number(f.openingBalance || 0) : (rec?.openingBalance ?? 0)))
        : 0,
    remarks: f.remark,
    documents,
  })

  /** Already saved documents + the newly picked slips (uploaded first in API mode). */
  const uploadSlips = async (): Promise<CashDoc[]> => {
    const out = [...docs]
    for (const [s, label] of [
      [counter01Slip, 'Counter 01'],
      [counter02Slip, 'Counter 02'],
    ] as const) {
      if (!s?.file) continue
      const name = `${label} – ${s.name}`
      if (!apiEnabled) {
        out.push(newDoc(name, s.file.size))
        continue
      }
      // the server keeps the uploaded file's own name, so the counter goes into it
      const r = await uploadFile(new File([s.file], name, { type: s.file.type }), {
        purpose: 'cbr-slip',
        entity: kind === 'CBR' ? 'CbrRecord' : 'CashLoadingRecord',
      })
      out.push({ id: r.fileId, name, size: s.file.size, at: new Date().toISOString(), by: 'Franchise App' })
    }
    return out
  }

  /** Save the record and its form details together (one request in API mode). */
  const saveDraft = async (): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
    if (!route.ok) return { ok: false, error: route.error }
    const bad = problem(1)
    if (bad) return { ok: false, error: bad }
    try {
      const documents = await uploadSlips()
      // keep what is uploaded, so a retry does not upload it again
      setDocs(documents)
      setCounter01Slip(null)
      setCounter02Slip(null)
      const master = kind === 'CBR' ? cbrMaster : clMaster
      const res = await master.saveDraftAsync(input(documents), {
        id: savedId,
        asFranchise: true,
        channel: 'Franchise App',
        extra: apiEnabled ? cashExtrasBody(extras()) : undefined,
      })
      if (!res.ok) return { ok: false, error: res.error }
      setSavedId(res.id)
      if (apiEnabled) await fetchCashExtras(kind, res.id)
      else await saveCashExtras(kind, res.id, extras())
      return { ok: true, id: res.id }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Upload failed' }
    }
  }

  /** Save, then submit with the acknowledgement. */
  const submit = async (lang: 'Hindi' | 'English'): Promise<{ ok: true; id: string; kind: CashKind } | { ok: false; error: string }> => {
    const saved = await saveDraft()
    if (!saved.ok) return saved
    const res = await (kind === 'CBR' ? cbrMaster : clMaster).submitAsync(saved.id, { lang, asFranchise: true })
    return res.ok ? { ok: true, id: saved.id, kind } : { ok: false, error: `${res.error} (kept as ${saved.id})` }
  }

  return {
    f,
    set,
    editing: !!rec,
    returned: rec?.status === 'Returned for Correction' ? rec.trail.returnReason || 'Correct the entry and submit it again.' : '',
    mode,
    isWla,
    setMode,
    mappedMode,
    atmId,
    setAtmId,
    route,
    kind,
    revisedIndent: numOrNull(revisedIndentInput),
    revisedIndentInput,
    setRevisedIndent,
    openingFrom: openingTouched ? '' : openingFrom,
    setOpeningBalance,
    closingBalance,
    setClosingBalance,
    details,
    setCount,
    totalOf,
    docs,
    removeDoc: (id: string) => setDocs((p) => p.filter((d) => d.id !== id)),
    counter01Slip,
    setCounter01Slip,
    counter02Slip,
    setCounter02Slip,
    problem,
    submitError,
    submit,
    saveDraft,
  }
}
export type CbrForm = ReturnType<typeof useCbrForm>
