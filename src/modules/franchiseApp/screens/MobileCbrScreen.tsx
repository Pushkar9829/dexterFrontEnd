import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Trash2,
  Box,
  Layers,
  HandCoins,
  MessageSquare,
  Save,
  Send,
  ArrowLeft,
  Search,
  Receipt,
  Upload,
  Camera,
  FileText,
  Eye,
  X,
  Check,
  Mic,
  MicOff,
} from 'lucide-react'
import { api } from '@/lib/api'
import { todayIso } from '@/lib/format'
import { ackText, cbrMaster, checkSiteFor, type CashDoc, type CashKind, type CashRecord } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import type { Site } from '@/data/network'
import { useLoaders } from '@/data/opsApi'
import { fetchCashExtras, type CashExtras } from '@/modules/operations/cash/extras'
import { fmtDate, fmtDateTime } from '@/mobile/data/mobileSession'
import { formOfSite, loadKeyOf, MAX_SLIP_BYTES, slipFrom, useCbrForm, type Mode } from '@/mobile/screens/cbr/form'
import { useCashSites } from '@/mobile/screens/ops/data'
import { useVoiceTyping } from '@/mobile/voice'

interface MobileCbrScreenProps {
  onBackToMore?: () => void
}

type DenomKey = 100 | 200 | 500
type Counts = Record<DenomKey, number | null>

/** Position of each note in the stored count rows (₹200, ₹100, ₹500, ₹2,000). */
const DENOM_INDEX: Record<DenomKey, number> = { 100: 1, 200: 0, 500: 2 }

const calcTotal = (counts: Counts) => (counts[100] ?? 0) * 100 + (counts[200] ?? 0) * 200 + (counts[500] ?? 0) * 500
const hasCounts = (counts: Counts) => Object.values(counts).some((n) => n != null)

/** An entry being typed: a new one, or a Draft / Returned record of the server with its saved details. */
type StartEntry = { key: number; atmId: string; date: string; edit?: { rec: CashRecord; extras: CashExtras } }

/** The Draft / Returned record of an ATM (of one date when given); a returned one first, then the newest. */
function findEditable(atmIds: string[], date?: string): CashRecord | undefined {
  const rows = [...cbrMaster.store.get(), ...clMaster.store.get()]
    .filter((r) => atmIds.includes(r.atmId) && (!date || r.date === date))
    .sort((a, b) => b.date.localeCompare(a.date))
  return rows.find((r) => r.status === 'Returned for Correction') ?? rows.find((r) => r.status === 'Draft')
}

export function MobileCbrScreen({ onBackToMore }: MobileCbrScreenProps) {
  // Mode: Axis Indent vs WLA Account Form
  const [mode, setMode] = useState<Mode>('axis')
  const sites = useCashSites()
  const { loaded, error } = useLoaders(cbrMaster.loader, clMaster.loader)
  const ready = loaded || !!error

  // Each tab keeps its own entry; it is opened the first time the tab is shown
  const [entries, setEntries] = useState<Partial<Record<Mode, StartEntry>>>({})
  const [failed, setFailed] = useState<Partial<Record<Mode, string>>>({})
  const nextKey = useRef(0)
  const asked = useRef<Partial<Record<Mode, number>>>({})
  const started = useRef<Partial<Record<Mode, boolean>>>({})
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const openEntry = useCallback(async (m: Mode, atmId: string, rec?: CashRecord, date = todayIso()) => {
    const key = ++nextKey.current
    asked.current[m] = key
    if (!rec) return setEntries((p) => ({ ...p, [m]: { key, atmId, date } }))
    setFailed((p) => ({ ...p, [m]: undefined }))
    setEntries((p) => ({ ...p, [m]: undefined }))
    const extras = await fetchCashExtras(rec.kind, rec.id)
    if (!alive.current || asked.current[m] !== key) return
    // never open a saved entry without its details: saving it would clear them
    if (!extras) return setFailed((p) => ({ ...p, [m]: `Could not load ${rec.id}. Open this screen again.` }))
    // an ATM that is not mapped yet: its entry opens on the tab it was saved on
    const tab = formOfSite(rec.atmId) ?? (extras.boxType === 'WLA Account' ? 'wla' : 'axis')
    const entry: StartEntry = { key, atmId: rec.atmId, date: rec.date, edit: { rec, extras } }
    if (tab === m) setEntries((p) => ({ ...p, [m]: entry }))
    else {
      started.current[tab] = true
      asked.current[tab] = key
      setEntries((p) => ({ ...p, [m]: { key, atmId: rec.atmId, date: todayIso() }, [tab]: entry }))
      setMode(tab)
    }
    if (rec.status === 'Returned for Correction')
      alert(`${rec.id} (${rec.atmId}, ${fmtDate(rec.date)}) was returned for correction: ${rec.trail.returnReason || '—'}`)
    else if (rec.date !== todayIso()) alert(`Your saved draft ${rec.id} (${rec.atmId}, ${fmtDate(rec.date)}) is open.`)
  }, [])

  // Site Master decides the tab of an ATM; an ATM that is not mapped yet can be entered on either tab
  const sitesOf = (m: Mode) => sites.filter((s) => (formOfSite(s.atmId) ?? m) === m)
  useEffect(() => {
    if (!ready || !sites.length || started.current[mode]) return
    const mine = sites.filter((s) => (formOfSite(s.atmId) ?? mode) === mode).map((s) => s.atmId)
    if (!mine.length && mode === 'axis' && !started.current.wla) return setMode('wla')
    started.current[mode] = true
    void openEntry(mode, mine[0] ?? '', findEditable(mine))
  }, [ready, sites, mode, openEntry])

  return (
    <div className="space-y-3 pb-8 pt-2 px-3 no-scrollbar select-none text-slate-800">
      {/* =========================================================================
       * 1. TITLE & FORM TYPE SWITCHER
       * ========================================================================= */}
      <div className="flex items-center justify-between bg-white rounded-2xl p-3 border border-blue-100 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#1675F8] border border-blue-200/60 shadow-2xs">
            <Banknote size={20} className="stroke-[2.2]" />
          </div>
          <div>
            <h1 className="text-[13.5px] font-black text-[#0A2665] leading-tight">
              {mode === 'axis' ? 'Cash Loading Details – Axis Indent' : 'Cash Loading Form – WLA Account'}
            </h1>
            <p className="text-[10px] text-slate-500 font-medium">Enter daily loading details & reconciliation.</p>
          </div>
        </div>
      </div>

      {/* Segmented Mode Selector Tabs */}
      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-200/70 border border-slate-300/50">
        <button
          type="button"
          onClick={() => setMode('axis')}
          className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
            mode === 'axis' ? 'bg-[#1258E2] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Axis Indent Form
        </button>
        <button
          type="button"
          onClick={() => setMode('wla')}
          className={`py-1.5 text-center text-xs font-bold rounded-lg transition-all ${
            mode === 'wla' ? 'bg-[#1258E2] text-white shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          WLA Account Form
        </button>
      </div>
      {(['axis', 'wla'] as const).map((m) => {
        const entry = entries[m] ?? (ready && !sites.length ? { key: 0, atmId: '', date: todayIso() } : undefined)
        if (entry)
          return (
            <CbrEntryForm
              key={`${m}-${entry.key}`}
              mode={m}
              active={mode === m}
              sites={sitesOf(m)}
              start={entry}
              onOpen={(atmId, rec, date) => void openEntry(m, atmId, rec, date)}
              onBackToMore={onBackToMore}
            />
          )
        return mode === m ? (
          <p key={m} className="py-4 text-center text-[10px] text-slate-500 font-medium">
            {failed[m] ?? 'Loading...'}
          </p>
        ) : null
      })}
    </div>
  )
}

interface CbrEntryFormProps extends MobileCbrScreenProps {
  mode: Mode
  active: boolean
  sites: Site[]
  start: StartEntry
  onOpen: (atmId: string, rec?: CashRecord, date?: string) => void
}

const kindOfAtm = (atmId: string): CashKind => (checkSiteFor('Cash Loading', atmId).ok ? 'Cash Loading' : 'CBR')

function CbrEntryForm({ mode, active, sites, start, onOpen, onBackToMore }: CbrEntryFormProps) {
  // Values, server record and calculations; the closing balance is always worked out here, so a stored one is not reused
  const [edit] = useState(() => start.edit && { ...start.edit, extras: { ...start.edit.extras, closingBalance: undefined } })
  const f = useCbrForm(edit)
  const { atmId } = f
  const txnDate = f.f.date
  const [savedId, setSavedId] = useState(edit?.rec.id)
  useEffect(() => {
    f.setMode(mode)
    if (edit) return
    f.setAtmId(start.atmId)
    f.set('date')(start.date)
    // only when the entry opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleAtmChange = (next: string) => {
    const rec = findEditable([next])
    if (!savedId && !rec && kindOfAtm(next) === f.kind) f.setAtmId(next)
    else onOpen(next, rec)
  }
  const handleDateChange = (next: string) => {
    const rec = next ? findEditable([atmId], next) : undefined
    if (rec && rec.id !== savedId) onOpen(atmId, rec)
    else if (!savedId || !next || rec) f.set('date')(next)
    else if (next !== txnDate && confirm(`Start a new entry for ${fmtDate(next)}? ${savedId} stays saved.`)) onOpen(atmId, undefined, next)
  }

  const withdrawalFund = f.f.cashWithdrawal

  // Withdrawal by note, Reject Bin, Cassette, Total Loading Cash and Cash In Hand are rows of the entry's cash details
  const loadKey = loadKeyOf(f.kind)
  const countsOf = (key: string): Counts => ({
    100: f.details[key]?.[DENOM_INDEX[100]] ?? null,
    200: f.details[key]?.[DENOM_INDEX[200]] ?? null,
    500: f.details[key]?.[DENOM_INDEX[500]] ?? null,
  })
  const withdrawalCounts = countsOf('withdrawal')
  const rejectCounts = countsOf('purge')
  const cassetteCounts = countsOf('cassettes')
  const loadingCounts = countsOf(loadKey)
  const handCounts = countsOf('physical')

  // Remark
  const remark = f.f.remark
  const setRemark = f.set('remark')
  const { listening: isListening, toggle: toggleVoiceTyping } = useVoiceTyping(
    (text) => setRemark((remark ? `${remark} ${text}` : text).slice(0, 500)),
    (msg) => alert(msg),
  )

  // Submit Feedback State
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [submitted, setSubmitted] = useState<{ id: string; status: string } | null>(null)

  // Counter Slips (Counter 01 & Counter 02) Uploading Facility
  interface SlipView {
    name: string
    size: string
    uploadedAt: string
    previewUrl?: string
    type?: string
    doc?: CashDoc
  }
  const isSlipOf = (n: 1 | 2) => (d: CashDoc) => new RegExp(`^counter[ _-]*0?${n}(?!\\d)`, 'i').test(d.name)
  const unnamedDocs = f.docs.filter((d) => !isSlipOf(1)(d) && !isSlipOf(2)(d))
  const doc01 = f.docs.find(isSlipOf(1)) ?? unnamedDocs.shift()
  const doc02 = f.docs.find(isSlipOf(2)) ?? unnamedDocs.shift()
  const docView = (doc?: CashDoc): SlipView | null =>
    doc ? { name: doc.name, size: `${(doc.size / (1024 * 1024)).toFixed(2)} MB`, uploadedAt: fmtDateTime(doc.at), doc } : null
  const counter01Slip: SlipView | null = f.counter01Slip ?? docView(doc01)
  const counter02Slip: SlipView | null = f.counter02Slip ?? docView(doc02)
  const removeSlip = (slip: SlipView, setSlip: (s: null) => void) => (slip.doc ? f.removeDoc(slip.doc.id) : setSlip(null))
  const [previewingSlip, setPreviewingSlip] = useState<'counter01' | 'counter02' | null>(null)
  const [preview, setPreview] = useState<{ url: string; isImage: boolean } | null>(null)

  const openPreview = async (which: 'counter01' | 'counter02') => {
    const slip = which === 'counter01' ? counter01Slip : counter02Slip
    if (!slip) return
    setPreview(slip.previewUrl ? { url: slip.previewUrl, isImage: !!slip.type?.startsWith('image/') } : null)
    setPreviewingSlip(which)
    if (!slip.doc) return
    try {
      const res = await api<Response>(`/files/${encodeURIComponent(slip.doc.id)}/download`, { raw: true })
      if (!res.ok) throw new Error('The slip could not be opened.')
      const blob = await res.blob()
      setPreview({ url: URL.createObjectURL(blob), isImage: blob.type.startsWith('image/') })
    } catch (err) {
      setPreviewingSlip(null)
      alert(err instanceof Error ? err.message : 'The slip could not be opened.')
    }
  }

  const counter01InputRef = useRef<HTMLInputElement>(null)
  const counter02InputRef = useRef<HTMLInputElement>(null)
  const counter01CameraRef = useRef<HTMLInputElement>(null)
  const counter02CameraRef = useRef<HTMLInputElement>(null)

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, setSlip: typeof f.setCounter01Slip) => {
    const file = e.target.files?.[0]
    if (file && file.size > MAX_SLIP_BYTES) alert(`${file.name} is over the 5 MB limit.`)
    else if (file) setSlip(slipFrom(file))
    e.target.value = ''
  }

  // Calculations
  const totalReject = f.totalOf('purge')
  const totalCassette = f.totalOf('cassettes')
  const totalLoading = Number(f.f.amount || 0)
  const totalHand = f.totalOf('physical')
  const totalWlaWithdrawal = Number(withdrawalFund || 0)
  const todayClosingBalance = Number(f.closingBalance || 0)

  const handleCountChange = (key: string, denom: DenomKey, value: string) => f.setCount(key, DENOM_INDEX[denom], value)

  const handleWithdrawalCountChange = (denom: DenomKey, value: string) => {
    const numericVal = parseInt(value, 10)
    const next = { ...withdrawalCounts, [denom]: isNaN(numericVal) ? null : Math.max(0, numericVal) }
    handleCountChange('withdrawal', denom, value)
    // the notes fill the withdrawal total
    f.set('cashWithdrawal')(hasCounts(next) ? String(calcTotal(next)) : '')
  }

  const entryError = () => {
    if (!f.route.ok) return f.route.error
    if (!txnDate) return 'Enter the date.'
    if (txnDate > todayIso()) return 'The date cannot be in the future.'
    return f.problem(1)
  }

  const handleSaveDraft = async () => {
    const bad = entryError()
    if (bad) return alert(bad)
    setIsSaving(true)
    const r = await f.saveDraft()
    setIsSaving(false)
    if (!r.ok) return alert(r.error)
    setSavedId(r.id)
    alert(`Draft ${r.id} saved successfully!`)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const bad = entryError() ?? f.problem(2)
    if (bad) return alert(bad)
    if (!counter01Slip || !counter02Slip) return alert('Attach the Counter 01 and Counter 02 slips.')
    // the server stores this acknowledgement with the entry
    if (!confirm(ackText())) return
    setIsSubmitting(true)
    const r = await f.submit('English')
    setIsSubmitting(false)
    if (!r.ok) {
      // the entry may be saved already even if it was not submitted
      setSavedId(savedId ?? findEditable([atmId], txnDate)?.id)
      return alert(r.error)
    }
    const rec = (r.kind === 'CBR' ? cbrMaster : clMaster).get(r.id)
    setSubmitted({ id: r.id, status: rec?.status ?? 'Submitted' })
  }

  return (
    <>
      <form onSubmit={(e) => void handleSubmit(e)} hidden={!active} className="space-y-3">
        {/* =========================================================================
         * 2. EDITABLE FORM HEADER (ATM ID & DATE PICKER)
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-100 bg-white p-2.5 shadow-2xs grid grid-cols-2 gap-2 text-xs">
          {/* ATM ID Input */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-600 flex items-center gap-1">
              <span>ATM ID</span>
              <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <select
                value={atmId}
                onChange={(e) => handleAtmChange(e.target.value)}
                className="w-full h-8 pl-6 pr-6 rounded-lg border border-blue-200 bg-blue-50/40 text-[11px] font-black text-[#0A2665] focus:outline-none focus:ring-1 focus:ring-blue-500 appearance-none"
              >
                {!sites.length && <option value="">No ATM mapped</option>}
                {sites.map((s) => (
                  <option key={s.siteId} value={s.atmId}>
                    {s.atmId}
                    {s.district || s.location ? ` (${s.district || s.location})` : ''}
                  </option>
                ))}
              </select>
              <Search size={11} className="absolute left-2 top-2.5 text-slate-400 pointer-events-none" />
              <span className="absolute right-2 top-2 text-slate-400 pointer-events-none text-[10px]">▼</span>
            </div>
          </div>

          {/* Date Picker Input */}
          <div className="space-y-1">
            <label className="text-[10px] font-bold text-slate-600 flex items-center gap-1">
              <span>Date</span>
              <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="date"
                value={txnDate}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full h-8 pl-6 pr-2 rounded-lg border border-blue-200 bg-blue-50/40 text-[11px] font-black text-[#0A2665] focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <Calendar size={11} className="absolute left-2 top-2.5 text-slate-400 pointer-events-none" />
            </div>
          </div>
        </div>

        {/* =========================================================================
         * 3. AXIS INDENT STATUS TABLE (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        {mode === 'axis' && (
          <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
            <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-black text-center">
              ICICI SR / Axis Indent Status
            </div>
            <div className="divide-y divide-blue-50 text-[11px]">
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="font-bold text-slate-700">HPY Given Indent</span>
                <input
                  type="number"
                  value={f.f.issuedIndent}
                  onChange={(e) => f.set('issuedIndent')(e.target.value)}
                  className="w-24 h-6 text-right px-1.5 rounded-md border border-slate-200 bg-slate-50 font-black text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="font-bold text-slate-700">Revised Indent</span>
                <input
                  type="number"
                  value={f.revisedIndentInput}
                  onChange={(e) => f.setRevisedIndent(e.target.value)}
                  className="w-24 h-6 text-right px-1.5 rounded-md border border-slate-200 bg-slate-50 font-black text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500 no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              <div className="flex items-center justify-between px-3 py-1.5 bg-blue-50/30">
                <span className="font-bold text-slate-700">Withdrawal Axis Indent Fund</span>
                <input
                  type="number"
                  value={withdrawalFund}
                  onChange={(e) => f.set('cashWithdrawal')(e.target.value)}
                  className="w-24 h-6 text-right px-1.5 rounded-md border border-blue-300 bg-white font-black text-blue-700 focus:outline-none focus:ring-1 focus:ring-blue-500 no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
              </div>
              {/* Denomination Table (matching Image 2) */}
              <div className="overflow-hidden bg-white">
                <table className="w-full text-center text-xs">
                  <thead className="bg-[#F8FAFC] text-slate-700 text-[11px] font-bold border-t border-b border-slate-100">
                    <tr>
                      <th className="py-2 w-1/3">Denomination</th>
                      <th className="py-2 w-1/3">Count</th>
                      <th className="py-2 w-1/3">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[12px]">
                    {([100, 200, 500] as const).map((denom) => (
                      <tr key={denom} className="hover:bg-blue-50/20">
                        <td className="py-2 font-black text-slate-900">{denom}</td>
                        <td className="py-1.5 flex justify-center">
                          <input
                            type="number"
                            min="0"
                            value={withdrawalCounts[denom] ?? ''}
                            onChange={(e) => handleWithdrawalCountChange(denom, e.target.value)}
                            className="w-16 h-7 text-center rounded-xl border border-blue-300 bg-white text-slate-900 text-xs font-black focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="py-2 font-black text-slate-900">
                          {((withdrawalCounts[denom] ?? 0) * denom).toLocaleString('en-IN')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
         * 3B. WLA ACCOUNT STATUS TABLE (MATCHING 4.56.42 PM.jpeg)
         * ========================================================================= */}
        {mode === 'wla' && (
          <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
            <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-black text-center">
              White Level Account Status
            </div>
            <div className="p-2.5 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <div className="p-1.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[9.5px] text-slate-500 block font-bold">Last Day Account Balance</span>
                  <input
                    type="number"
                    value={f.f.openingBalance}
                    onChange={(e) => f.setOpeningBalance(e.target.value)}
                    className="w-full mt-0.5 h-6 text-left px-1 rounded border border-slate-200 bg-white font-black text-slate-900 text-xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
                <div className="p-1.5 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[9.5px] text-slate-500 block font-bold">HPY Given Fund</span>
                  <input
                    type="number"
                    value={f.f.givenSettlement}
                    onChange={(e) => f.set('givenSettlement')(e.target.value)}
                    className="w-full mt-0.5 h-6 text-left px-1 rounded border border-slate-200 bg-white font-black text-slate-900 text-xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>

              {/* Today Withdrawal Fund Table */}
              <div className="rounded-xl border border-blue-100 overflow-hidden">
                <div className="bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-blue-900">Today Withdrawal Fund – Denomination-wise</div>
                <table className="w-full text-center text-xs">
                  <thead className="bg-slate-50 text-[10px] text-slate-600 border-b border-slate-100">
                    <tr>
                      <th className="py-1">Denomination</th>
                      <th className="py-1">Count</th>
                      <th className="py-1">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-[11px]">
                    {([100, 200, 500] as const).map((denom) => (
                      <tr key={denom} className="hover:bg-blue-50/30">
                        <td className="py-1 font-bold text-slate-800">₹ {denom}</td>
                        <td className="py-1">
                          <input
                            type="number"
                            value={withdrawalCounts[denom] ?? ''}
                            onChange={(e) => handleWithdrawalCountChange(denom, e.target.value)}
                            className="w-14 h-5.5 text-center rounded border border-blue-200 bg-white font-bold text-slate-900 no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          />
                        </td>
                        <td className="py-1 font-black text-slate-900">{((withdrawalCounts[denom] ?? 0) * denom).toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="flex justify-between bg-blue-600 text-white px-3 py-1 text-[11px] font-black">
                  <span>Total Today Withdrawal Fund</span>
                  <span>₹ {totalWlaWithdrawal.toLocaleString()}</span>
                </div>
              </div>

              {/* Today Account Closing Balance */}
              <div className="flex items-center justify-between p-2 rounded-xl bg-emerald-50/80 border border-emerald-200">
                <span className="text-[10px] font-bold text-emerald-900">Today Account Closing Balance</span>
                <span className="font-black text-emerald-700 text-xs">₹ {todayClosingBalance.toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
         * 4. REJECT BIN TABLE (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Trash2 size={13} className="text-white" />
              <span>Reject Bin</span>
            </div>
            <span className="text-[9.5px] text-blue-200 font-medium">Reconciliation</span>
          </div>

          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50 text-slate-600 text-[10px] border-b border-slate-100">
              <tr>
                <th className="py-1.5 w-1/3">Denomination</th>
                <th className="py-1.5 w-1/3">Count</th>
                <th className="py-1.5 w-1/3">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {([100, 200, 500] as const).map((denom) => (
                <tr key={denom} className="hover:bg-blue-50/20">
                  <td className="py-1.5 font-black text-slate-800">{denom}</td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      value={rejectCounts[denom] ?? ''}
                      onChange={(e) => handleCountChange('purge', denom, e.target.value)}
                      className="w-16 h-6 text-center rounded-lg border border-blue-200 bg-white text-slate-900 text-xs font-black focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </td>
                  <td className="py-1.5 font-black text-slate-900">{((rejectCounts[denom] ?? 0) * denom).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-center bg-[#1258E2] text-white px-3 py-1.5 text-xs font-black">
            <span>Total Reject Bin</span>
            <span>₹ {totalReject.toLocaleString()}</span>
          </div>
        </div>

        {/* =========================================================================
         * 5. CASSETTE TABLE (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Box size={13} className="text-white" />
              <span>Cassette</span>
            </div>
            <span className="text-[9.5px] text-blue-200 font-medium">Dispenser Load</span>
          </div>

          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50 text-slate-600 text-[10px] border-b border-slate-100">
              <tr>
                <th className="py-1.5 w-1/3">Denomination</th>
                <th className="py-1.5 w-1/3">Count</th>
                <th className="py-1.5 w-1/3">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {([100, 200, 500] as const).map((denom) => (
                <tr key={denom} className="hover:bg-blue-50/20">
                  <td className="py-1.5 font-black text-slate-800">{denom}</td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      value={cassetteCounts[denom] ?? ''}
                      onChange={(e) => handleCountChange('cassettes', denom, e.target.value)}
                      className="w-16 h-6 text-center rounded-lg border border-blue-200 bg-white text-slate-900 text-xs font-black focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </td>
                  <td className="py-1.5 font-black text-slate-900">{((cassetteCounts[denom] ?? 0) * denom).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-center bg-[#1258E2] text-white px-3 py-1.5 text-xs font-black">
            <span>Total Cassette</span>
            <span>₹ {totalCassette.toLocaleString()}</span>
          </div>
        </div>

        {/* =========================================================================
         * 6. TOTAL LOADING CASH TABLE (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers size={13} className="text-white" />
              <span>Total Loading Cash</span>
            </div>
            <span className="text-[9.5px] text-blue-200 font-medium">Reconciled Cash</span>
          </div>

          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50 text-slate-600 text-[10px] border-b border-slate-100">
              <tr>
                <th className="py-1.5 w-1/3">Denomination</th>
                <th className="py-1.5 w-1/3">Count</th>
                <th className="py-1.5 w-1/3">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {([100, 200, 500] as const).map((denom) => (
                <tr key={denom} className="hover:bg-blue-50/20">
                  <td className="py-1.5 font-black text-slate-800">{denom}</td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      value={loadingCounts[denom] ?? ''}
                      onChange={(e) => handleCountChange(loadKey, denom, e.target.value)}
                      className="w-16 h-6 text-center rounded-lg border border-blue-200 bg-white text-slate-900 text-xs font-black focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </td>
                  <td className="py-1.5 font-black text-slate-900">{((loadingCounts[denom] ?? 0) * denom).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-center bg-[#1258E2] text-white px-3 py-1.5 text-xs font-black">
            <span>Total Loading Cash</span>
            <span>₹ {totalLoading.toLocaleString()}</span>
          </div>
        </div>

        {/* =========================================================================
         * 7. CASH IN HAND TABLE (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <HandCoins size={13} className="text-white" />
              <span>Cash In Hand</span>
            </div>
            <span className="text-[9.5px] text-blue-200 font-medium">Physical Custody</span>
          </div>

          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50 text-slate-600 text-[10px] border-b border-slate-100">
              <tr>
                <th className="py-1.5 w-1/3">Denomination</th>
                <th className="py-1.5 w-1/3">Count</th>
                <th className="py-1.5 w-1/3">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {([100, 200, 500] as const).map((denom) => (
                <tr key={denom} className="hover:bg-blue-50/20">
                  <td className="py-1.5 font-black text-slate-800">{denom}</td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      value={handCounts[denom] ?? ''}
                      onChange={(e) => handleCountChange('physical', denom, e.target.value)}
                      className="w-16 h-6 text-center rounded-lg border border-blue-200 bg-white text-slate-900 text-xs font-black focus:outline-none focus:ring-1 focus:ring-blue-500 shadow-2xs no-spin [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                  </td>
                  <td className="py-1.5 font-black text-slate-900">{((handCounts[denom] ?? 0) * denom).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="flex justify-between items-center bg-[#1258E2] text-white px-3 py-1.5 text-xs font-black">
            <span>Total Cash In Hand</span>
            <span>₹ {totalHand.toLocaleString()}</span>
          </div>
        </div>

        {/* =========================================================================
         * 7B. COUNTER 01 & COUNTER 02 SLIPS UPLOADING FACILITY
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs space-y-0">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Receipt size={13} className="text-white" />
              <span>Counter 01 & Counter 02 Slips</span>
            </div>
            <span className="text-[9.5px] text-blue-200 font-medium">Mandatory Upload</span>
          </div>

          <div className="p-3 space-y-3">
            {/* Hidden native inputs for Gallery/Files and Camera */}
            <input
              type="file"
              ref={counter01InputRef}
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFileUpload(e, f.setCounter01Slip)}
            />
            <input
              type="file"
              ref={counter01CameraRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileUpload(e, f.setCounter01Slip)}
            />
            <input
              type="file"
              ref={counter02InputRef}
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => handleFileUpload(e, f.setCounter02Slip)}
            />
            <input
              type="file"
              ref={counter02CameraRef}
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleFileUpload(e, f.setCounter02Slip)}
            />

            {/* Counter 01 Slip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded-md bg-[#1258E2] text-white text-[10px] font-black flex items-center justify-center">
                      1
                    </span>
                    <span className="font-bold text-slate-800 text-xs">Counter 01 Slip</span>
                    <span className="text-red-500 font-bold">*</span>
                  </div>
                </div>
                {counter01Slip && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold border border-emerald-200">
                    <Check size={10} /> Attached
                  </span>
                )}
              </div>

              {counter01Slip ? (
                <div className="flex items-center justify-between p-2 rounded-xl bg-white border border-emerald-200 shadow-2xs">
                  <div className="flex items-center gap-2 truncate pr-2">
                    <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="truncate">
                      <span className="font-bold text-slate-800 text-xs truncate block">{counter01Slip.name}</span>
                      <span className="text-[10px] text-slate-400">
                        {counter01Slip.size} • Uploaded at {counter01Slip.uploadedAt}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openPreview('counter01')}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200 hover:bg-blue-100 flex items-center gap-1"
                    >
                      <Eye size={12} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlip(counter01Slip, f.setCounter01Slip)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Remove slip"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => counter01CameraRef.current?.click()}
                    className="h-9 px-3 rounded-xl border border-blue-200 bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-all"
                  >
                    <Camera size={14} className="text-blue-600" />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => counter01InputRef.current?.click()}
                    className="h-9 px-3 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center justify-center gap-1.5 shadow-xs active:scale-95 transition-all"
                  >
                    <Upload size={14} />
                    <span>Upload Slip</span>
                  </button>
                </div>
              )}
            </div>

            {/* Counter 02 Slip */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-4 w-4 rounded-md bg-[#1258E2] text-white text-[10px] font-black flex items-center justify-center">
                      2
                    </span>
                    <span className="font-bold text-slate-800 text-xs">Counter 02 Slip</span>
                    <span className="text-red-500 font-bold">*</span>
                  </div>
                </div>
                {counter02Slip && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold border border-emerald-200">
                    <Check size={10} /> Attached
                  </span>
                )}
              </div>

              {counter02Slip ? (
                <div className="flex items-center justify-between p-2 rounded-xl bg-white border border-emerald-200 shadow-2xs">
                  <div className="flex items-center gap-2 truncate pr-2">
                    <div className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <FileText size={16} />
                    </div>
                    <div className="truncate">
                      <span className="font-bold text-slate-800 text-xs truncate block">{counter02Slip.name}</span>
                      <span className="text-[10px] text-slate-400">
                        {counter02Slip.size} • Uploaded at {counter02Slip.uploadedAt}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void openPreview('counter02')}
                      className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200 hover:bg-blue-100 flex items-center gap-1"
                    >
                      <Eye size={12} /> View
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlip(counter02Slip, f.setCounter02Slip)}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Remove slip"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => counter02CameraRef.current?.click()}
                    className="h-9 px-3 rounded-xl border border-blue-200 bg-white text-blue-700 text-xs font-bold hover:bg-blue-50 flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-all"
                  >
                    <Camera size={14} className="text-blue-600" />
                    <span>Take Photo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => counter02InputRef.current?.click()}
                    className="h-9 px-3 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 flex items-center justify-center gap-1.5 shadow-xs active:scale-95 transition-all"
                  >
                    <Upload size={14} />
                    <span>Upload Slip</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* =========================================================================
         * 8. REMARK FIELD WITH GOOGLE VOICE TYPING
         * ========================================================================= */}
        <div className="rounded-2xl border border-blue-200/90 bg-white overflow-hidden shadow-2xs">
          <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3 py-1.5 text-white text-[11.5px] font-bold flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5">
                <MessageSquare size={13} className="text-white" />
                <span>Remark</span>
              </div>
            </div>
            <span className="text-[9.5px] text-blue-200 font-mono">{remark.length} / 500</span>
          </div>
          <div className="p-2.5">
            <div className="relative">
              <input
                type="text"
                value={remark}
                maxLength={500}
                onChange={(e) => setRemark(e.target.value)}
                placeholder={
                  isListening
                    ? '🎙️ Listening... Speak now in Hindi or English...'
                    : 'Enter Remark (e.g. Loading completed without machine jam)...'
                }
                className={`w-full h-9 rounded-xl border pr-9 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 transition-all ${
                  isListening ? 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/20' : 'border-slate-200 bg-slate-50/60 pl-3'
                }`}
              />

              {/* Floating Google Voice Mic Button */}
              <button
                type="button"
                onClick={toggleVoiceTyping}
                className={`absolute right-1.5 top-1 p-1 rounded-full transition-all shadow-2xs ${
                  isListening
                    ? 'bg-rose-600 text-white ring-2 ring-rose-200 animate-pulse'
                    : 'bg-white text-blue-600 hover:bg-blue-50 border border-slate-200 hover:border-blue-300'
                }`}
                title={isListening ? 'Stop voice listening' : 'Start Google voice mic typing'}
              >
                {isListening ? <MicOff size={13} /> : <Mic size={13} />}
              </button>
            </div>

            {isListening && (
              <p className="mt-1.5 text-[9.5px] font-semibold text-rose-600 flex items-center gap-1.5 animate-pulse">
                <span className="h-1.5 w-1.5 rounded-full bg-rose-600"></span>
                Google Voice typing active. Speak clearly into your microphone...
              </p>
            )}
          </div>
        </div>

        {/* =========================================================================
         * 9. BOTTOM ACTION PILL BUTTONS (MATCHING 4.56.41 PM.jpeg)
         * ========================================================================= */}
        <div className="flex items-center gap-2 pt-1">
          {onBackToMore && (
            <button
              type="button"
              onClick={onBackToMore}
              className="h-10 px-3.5 rounded-full border border-blue-300 bg-white text-xs font-bold text-[#1258E2] hover:bg-blue-50 active:scale-95 transition-all shadow-2xs flex items-center gap-1"
            >
              <ArrowLeft size={14} /> Back
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSaveDraft()}
            disabled={isSaving || isSubmitting}
            className="flex-1 h-10 rounded-full border border-blue-300 bg-blue-50/80 text-[#1258E2] text-xs font-bold hover:bg-blue-100 active:scale-95 transition-all shadow-2xs flex items-center justify-center gap-1.5"
          >
            <Save size={14} /> Save Draft
          </button>

          <button
            type="submit"
            disabled={isSubmitting || isSaving}
            className="flex-1 h-10 rounded-full bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] text-white text-xs font-bold shadow-md hover:shadow-lg active:scale-95 transition-all flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            {isSubmitting ? (
              <span className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white border-t-transparent animate-spin" />
            ) : (
              <>
                <Send size={14} /> Submit
              </>
            )}
          </button>
        </div>
      </form>

      {/* =========================================================================
       * SUCCESS MODAL POPUP
       * ========================================================================= */}
      {submitted && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xs rounded-3xl bg-white p-5 shadow-2xl animate-in zoom-in-95 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-3 shadow-inner">
              <CheckCircle2 size={26} strokeWidth={2.5} />
            </div>
            <h3 className="font-black text-base text-[#0A2665]">CBR Form Submitted!</h3>
            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
              Your {mode === 'axis' ? 'Axis Indent' : 'WLA Account'} Cash Loading CBR for{' '}
              <strong className="text-slate-900">{atmId}</strong> has been transmitted to Dexter India operations.
            </p>

            <div className="mt-3 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono space-y-1">
              <div className="flex justify-between text-slate-500">
                <span>Total Loading:</span>
                <strong className="text-slate-900">₹{totalLoading.toLocaleString()}</strong>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Date:</span>
                <strong className="text-slate-900">{txnDate}</strong>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Counter Slips:</span>
                <strong className="text-emerald-600">
                  {counter01Slip && counter02Slip
                    ? 'Both Attached (C01 + C02)'
                    : counter01Slip
                      ? 'Counter 01 Attached'
                      : counter02Slip
                        ? 'Counter 02 Attached'
                        : '—'}
                </strong>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>Status:</span>
                <strong className="text-emerald-600">{submitted.status.toUpperCase()}</strong>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                if (onBackToMore) onBackToMore()
                else onOpen(atmId)
              }}
              className="mt-4 w-full h-10 rounded-xl bg-[#1258E2] text-white font-bold text-xs shadow-md hover:bg-blue-700 active:scale-95 transition-all"
            >
              Done / Return to Modules
            </button>
          </div>
        </div>
      )}

      {/* =========================================================================
       * SLIP PREVIEW MODAL
       * ========================================================================= */}
      {previewingSlip && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-2xs animate-in fade-in">
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="bg-gradient-to-r from-[#0C4AC7] to-[#1258E2] px-3.5 py-2.5 text-white flex items-center justify-between">
              <div>
                <h4 className="text-xs font-black">
                  {previewingSlip === 'counter01' ? 'Counter 01 Slip Preview' : 'Counter 02 Slip Preview'}
                </h4>
                <p className="text-[10px] text-blue-100 truncate max-w-[220px]">
                  {previewingSlip === 'counter01' ? counter01Slip?.name : counter02Slip?.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewingSlip(null)}
                className="h-6 w-6 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white"
              >
                <X size={13} />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {/* The attached slip itself */}
              <div className="rounded-xl border border-slate-300 bg-amber-50/25 p-3.5 font-mono text-[11px] text-slate-800 space-y-1.5 shadow-inner">
                <div className="flex justify-between">
                  <span className="text-slate-500">ATM ID:</span>
                  <span className="font-bold">{atmId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">DATE:</span>
                  <span>{txnDate}</span>
                </div>
                <div className="border-t border-dashed border-slate-400 pt-1.5">
                  {!preview ? (
                    <p className="text-center text-slate-500">Loading...</p>
                  ) : preview.isImage ? (
                    <img src={preview.url} alt="Counter slip" className="w-full max-h-80 object-contain" />
                  ) : (
                    <iframe src={preview.url} title="Counter slip" className="w-full h-80" />
                  )}
                </div>
              </div>
            </div>

            <div className="p-3 bg-slate-50 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewingSlip(null)}
                className="w-full h-8.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
