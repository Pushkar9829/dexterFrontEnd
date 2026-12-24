import { useState } from 'react'
import { X, CheckCircle, Calculator } from 'lucide-react'

export type CashCounts = Record<100 | 200 | 500, number | null>
export interface CvrDetails {
  physicalTotal: number
  /** null = the system cash of the day is not known */
  difference: number | null
  counts: CashCounts
}

interface CbrPopupModalProps {
  isOpen: boolean
  onClose: () => void
  atmId: string
  franchise: string
  /** System cash balance of the day; null = not known */
  expectedCash: number | null
  initialCounts?: CashCounts
  onConfirm: (data: CvrDetails) => void
}

export function CbrPopupModal({ isOpen, onClose, atmId, franchise, expectedCash, initialCounts, onConfirm }: CbrPopupModalProps) {
  // Denominations state in popup
  const [counts, setCounts] = useState<CashCounts>(initialCounts ?? { 100: null, 200: null, 500: null })
  if (!isOpen) return null

  const physicalCashTotal = (counts[100] ?? 0) * 100 + (counts[200] ?? 0) * 200 + (counts[500] ?? 0) * 500
  const difference = expectedCash == null ? null : physicalCashTotal - expectedCash

  const handleApply = () => {
    if (Object.values(counts).every((n) => n == null)) return alert('Enter the physical count of the notes.')
    onConfirm({ physicalTotal: physicalCashTotal, difference, counts })
    onClose()
  }

  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <Calculator size={18} />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-[#0B2A6B]">CVR Cash Verification</h3>
              <p className="text-[10px] text-slate-500">
                ATM: {atmId} • {franchise}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="py-3 space-y-3 text-xs">
          {/* Denomination Table */}
          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50 text-slate-600 text-[10.5px]">
              <tr>
                <th className="py-1">Note (₹)</th>
                <th className="py-1">Physical Count</th>
                <th className="py-1">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-[11px]">
              {([100, 200, 500] as const).map((denom) => (
                <tr key={denom}>
                  <td className="py-1.5 font-bold text-black">₹{denom}</td>
                  <td className="py-1.5">
                    <input
                      type="number"
                      value={counts[denom] ?? ''}
                      onChange={(e) =>
                        setCounts({
                          ...counts,
                          [denom]: e.target.value === '' ? null : Math.max(0, Math.trunc(Number(e.target.value)) || 0),
                        })
                      }
                      className="w-16 text-center rounded-lg border border-slate-300 p-1 font-bold text-slate-800"
                    />
                  </td>
                  <td className="py-1.5 font-bold text-slate-900">₹{((counts[denom] ?? 0) * denom).toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Comparison Cards */}
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-2.5 border border-slate-200 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Physical Cash Total:</span>
              <span className="font-black text-[#0B2A6B]">₹{physicalCashTotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Expected System Cash:</span>
              <span className="font-bold text-slate-700">{expectedCash == null ? '—' : `₹${expectedCash.toLocaleString()}`}</span>
            </div>
            <div className="flex justify-between pt-1 border-t border-slate-200">
              <span className="font-bold text-slate-700">Reconciliation Difference:</span>
              <span
                className={`font-black ${difference == null ? 'text-slate-700' : difference === 0 ? 'text-emerald-600' : 'text-rose-600'}`}
              >
                {difference == null ? '—' : difference === 0 ? '₹0 (Exact Match)' : `₹${difference.toLocaleString()}`}
              </span>
            </div>
          </div>
        </div>

        {/* Action Button */}
        <button
          onClick={handleApply}
          className="w-full h-10 rounded-xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-white font-bold text-xs shadow-md hover:bg-blue-700 flex items-center justify-center gap-1.5"
        >
          <CheckCircle size={15} /> Confirm & Apply to EOD
        </button>
      </div>
    </div>
  )
}
