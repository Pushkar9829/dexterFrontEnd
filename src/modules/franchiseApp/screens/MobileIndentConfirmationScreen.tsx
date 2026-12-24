import { useState } from 'react'
import { FileCheck2, ArrowLeft, Check } from 'lucide-react'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { useTxnStore } from '@/data/txnData'
import { fmtDate, fmtDateTime } from '@/mobile/data/mobileSession'
import { useIndentRecords } from '@/mobile/screens/ops/data'
import { useCashExtras } from '@/modules/operations/cash/extras'

interface MobileIndentConfirmationScreenProps {
  onBackToMore?: () => void
}

export function MobileIndentConfirmationScreen({ onBackToMore }: MobileIndentConfirmationScreenProps) {
  const { records, confirms } = useIndentRecords()
  const txns = useTxnStore().records
  const cbrExtras = useCashExtras('CBR')
  const clExtras = useCashExtras('Cash Loading')
  const [picked, setPicked] = useState('')
  const [busy, setBusy] = useState(false)
  // one line per ATM: its oldest indent still to confirm, otherwise its newest one
  const byAtm = new Map<string, (typeof records)[number]>()
  for (const r of records) if (!byAtm.has(r.atmId) || !confirms[r.id]) byAtm.set(r.atmId, r)
  const atms = [...byAtm.values()]
  const rec = byAtm.get(picked) ?? atms.find((r) => !confirms[r.id]) ?? atms[0]
  const confirmed = !!rec && !!confirms[rec.id]
  const change = rec?.trail.modifications.filter((m) => m.field === 'dailyIndent' || m.field === 'Daily Indent').pop()
  // what the franchise entered on the CBR form, else the daily TXN data
  const typed = rec ? (rec.kind === 'CBR' ? cbrExtras : clExtras)[rec.id]?.revisedIndent : undefined
  const revised = rec ? (typed ?? txns.find((t) => t.atmId === rec.atmId && t.txnDate === rec.date)?.revisedIndent ?? undefined) : undefined
  const rs = (v?: number | null) => (v == null ? '—' : `₹ ${v.toLocaleString('en-IN')}`)
  const revisedAmount = revised || (change && rec ? rec.dailyIndent : undefined)
  const confirm = async () => {
    if (!rec || busy || confirmed) return
    setBusy(true)
    const r = await (rec.kind === 'CBR' ? cbrMaster : clMaster).confirmIndentAsync(rec.id)
    setBusy(false)
    alert(r.ok ? 'Final Indent Withdrawal confirmed and synchronized with CRM Backend!' : r.error)
  }

  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      {/* Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBackToMore && (
              <button onClick={onBackToMore} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h1 className="text-base font-black text-white">Indent Withdrawal Confirmation</h1>
              <p className="text-[11px] text-blue-100 mt-0.5">Multi-stage indent tracking linked with CBR & Cash Loading.</p>
            </div>
          </div>
          <FileCheck2 size={26} className="text-amber-300 shrink-0" />
        </div>
      </div>

      {/* ATM Select */}
      <div className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xs space-y-3">
        <label className="text-[11px] font-bold text-slate-700 block">Select ATM Site</label>
        <select
          value={rec?.atmId ?? ''}
          onChange={(e) => setPicked(e.target.value)}
          className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
        >
          {atms.length === 0 && <option value="">No indents yet</option>}
          {atms.map((r) => (
            <option key={r.atmId} value={r.atmId}>
              {r.atmId} ({r.atmLocation})
            </option>
          ))}
        </select>
      </div>

      {/* 3 Indent Stages Card (matching Section 18 in PDF!) */}
      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-2 text-white text-xs font-extrabold">
          Indent Stages & Reconciliation
        </div>

        <div className="p-3.5 space-y-3 text-xs">
          {/* Stage 1: Issued Indent */}
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-[#0B2A6B]">1. Issued Indent (Initial Request)</span>
              <span className="text-[10px] text-slate-400">{rec ? fmtDate(rec.date) : '—'}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-600">Approved Amount:</span>
              <span className="text-sm font-black text-slate-900">{rs(rec?.dailyIndent)}</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Ref: {rec?.id ?? '—'}</span>
          </div>

          {/* Stage 2: Revised Indent */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-amber-900">2. Revised Indent (Cash Ops Adjustment)</span>
              <span className="text-[10px] text-slate-400">{change?.at ? fmtDateTime(change.at) : '—'}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-600">Adjusted Amount:</span>
              <span className="text-sm font-black text-amber-700">{rs(revisedAmount)}</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">Ref: {revisedAmount != null && rec ? rec.id : '—'}</span>
          </div>

          {/* Stage 3: Final Withdrawal Indent */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
            <div className="flex items-center justify-between mb-1">
              <span className="font-bold text-emerald-900">3. Final Withdrawal Indent Fund</span>
              <span className="text-[10px] text-slate-400">{rec?.statusLog[0]?.at ? fmtDateTime(rec.statusLog[0].at) : '—'}</span>
            </div>
            <div className="flex justify-between items-baseline">
              <span className="text-slate-600">Disbursed for ATM:</span>
              <span className="text-sm font-black text-emerald-700">{rs(rec?.cashWithdrawal)}</span>
            </div>
            <div className="mt-1 pt-1 border-t border-emerald-200/60 flex justify-between text-[10px] text-slate-500">
              <span>Related CBR Ref: {rec?.kind === 'CBR' ? rec.id : '—'}</span>
              <span>Cash Loading Ref: {rec && rec.kind !== 'CBR' ? rec.id : '—'}</span>
            </div>
          </div>

          {/* Confirmation Button */}
          <button
            type="button"
            disabled={!rec || busy}
            onClick={() => void confirm()}
            className={`w-full h-11 rounded-xl text-xs font-bold transition-all shadow-md flex items-center justify-center gap-1.5 ${
              confirmed ? 'bg-emerald-600 text-white' : 'bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-white hover:opacity-95'
            }`}
          >
            <Check size={16} />
            <span>{confirmed ? 'Withdrawal Confirmed & Synced' : 'Confirm Withdrawal Indent'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
