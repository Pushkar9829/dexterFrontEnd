import { useEffect, useState } from 'react'
import { Banknote, ArrowLeft, CheckCircle, AlertTriangle, RefreshCw } from 'lucide-react'
import { dailyLoader, dailyStore } from '@/data/cbr'
import { latestBalance, useCashBalanceSites } from '@/mobile/screens/ops/data'

interface MobileCashBalanceScreenProps {
  onBackToMore?: () => void
}

export function MobileCashBalanceScreen({ onBackToMore }: MobileCashBalanceScreenProps) {
  const { cbrSites } = useCashBalanceSites()
  const [selected, setSelected] = useState('')
  const site = cbrSites.find((x) => x.atmId === selected) ?? cbrSites[0]
  const selectedAtm = site?.atmId ?? ''
  const { loading } = dailyLoader.use()
  dailyStore.use() // draws again when the daily CBR figures arrive
  useEffect(() => {
    void dailyLoader.reload()
  }, [])
  const current = site ? latestBalance(site.siteId) : { switchCash: 0, physicalCash: 0, lastChecked: '—' }
  const diff = current.physicalCash - current.switchCash
  const known = current.lastChecked !== '—'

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
              <h1 className="text-base font-black text-white">Cash Balance Confirmation</h1>
              <p className="text-[11px] text-blue-100 mt-0.5">Physical cassette cash vs Switch ledger confirmation.</p>
            </div>
          </div>
          <Banknote size={26} className="text-amber-300 shrink-0" />
        </div>
      </div>

      <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5 text-xs">
        <div>
          <label className="text-[10px] font-bold text-slate-700 block mb-1">Select ATM Machine</label>
          <select
            value={selectedAtm}
            onChange={(e) => setSelected(e.target.value)}
            className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 font-bold text-slate-800"
          >
            {cbrSites.length === 0 && <option value="">No Full Funding ATM</option>}
            {cbrSites.map((x) => (
              <option key={x.siteId} value={x.atmId}>
                {x.atmId} ({x.location})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="p-3 bg-blue-50/80 rounded-xl border border-blue-100">
            <span className="text-[10px] text-slate-500 font-bold block">Switch System Ledger</span>
            <span className="text-base font-black text-[#0B2A6B]">{known ? `₹${current.switchCash.toLocaleString('en-IN')}` : '—'}</span>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span className="text-[10px] text-slate-500 font-bold block">Physical Cassette Total</span>
            <span className="text-base font-black text-slate-900">{known ? `₹${current.physicalCash.toLocaleString('en-IN')}` : '—'}</span>
          </div>
        </div>

        {/* Status result */}
        <div
          className={`p-3 rounded-xl border flex items-center justify-between ${
            diff === 0 ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {diff === 0 ? <CheckCircle size={18} className="text-emerald-600" /> : <AlertTriangle size={18} className="text-rose-600" />}
            <div>
              <span className="font-bold block">
                {!known
                  ? 'No cash figures yet'
                  : diff === 0
                    ? 'Cash Reconciled (100% Match)'
                    : `Discrepancy: ₹${diff.toLocaleString('en-IN')}`}
              </span>
              <span className="text-[10px] opacity-75">Last checked: {current.lastChecked}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          disabled={loading || !site}
          onClick={async () => {
            await dailyLoader.reload()
            alert(`Latest figures loaded for ${selectedAtm}.`)
          }}
          className="w-full h-10 rounded-xl bg-blue-600 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs hover:bg-blue-700"
        >
          <RefreshCw size={14} /> Refresh Switch Ledger
        </button>
      </div>
    </div>
  )
}
