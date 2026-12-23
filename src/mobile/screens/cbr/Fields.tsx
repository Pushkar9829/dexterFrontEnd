// Inputs of the CBR entry: note-count cards per particular (the CRM form's grid, one card per row) and rupee amounts.
import { useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { MCard, MField, MInput, cx, inr } from '@/mobile/ui'
import { CASH_TYPES, CASH_TYPE_DISPLAY, rowTotal, type CashDetails } from '@/modules/operations/cash/extras'

const NO_SPIN = '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none'

/** One particular of "Cash & Transaction Details": count per denomination, Total = count × denomination. */
export function DenomCard({
  k,
  title,
  hint,
  required,
  details,
  onChange,
}: {
  k: string
  title: string
  hint?: string
  required?: boolean
  details: CashDetails
  onChange: (key: string, index: number, v: string) => void
}) {
  const row = details[k] ?? []
  const [open, setOpen] = useState(!!required || row.some((n) => n != null))
  return (
    <MCard className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-14 w-full items-center gap-2.5 px-3.5 py-2.5 text-left active:bg-slate-50"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-bold text-slate-900">
            {title} {required ? <span className="text-rose-600">*</span> : null}
          </span>
          {open && hint ? <span className="block text-[12px] text-slate-500">{hint}</span> : null}
        </span>
        <span className="text-[14px] font-bold text-slate-900 tabular-nums">{inr(rowTotal(details, k))}</span>
        <ChevronDown size={18} className={cx('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {CASH_TYPE_DISPLAY.map((d) => (
            <div key={d.index} className="flex items-center gap-3 px-3.5 py-2">
              <span className="w-14 text-[15px] font-bold text-slate-800 tabular-nums">₹{d.value.toLocaleString('en-IN')}</span>
              <span className="text-[13px] text-slate-400">×</span>
              <MInput
                aria-label={`${title}: ₹${d.value} notes`}
                type="number"
                inputMode="numeric"
                min={0}
                placeholder="0"
                value={row[d.index] ?? ''}
                onChange={(e) => onChange(k, d.index, e.target.value)}
                className={cx('w-24 text-center font-semibold', NO_SPIN)}
              />
              <span className="ml-auto text-right text-[14px] font-semibold text-slate-700 tabular-nums">
                {inr((row[d.index] ?? 0) * CASH_TYPES[d.index]!.value)}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </MCard>
  )
}

/** ₹ amount input (kept as the raw string). */
export function MoneyField({
  label,
  value,
  onChange,
  hint,
  required,
  readOnlyValue,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  hint?: ReactNode
  required?: boolean
  readOnlyValue?: boolean
}) {
  return (
    <MField label={label} required={required} hint={typeof hint === 'string' ? hint : undefined}>
      <div className="relative">
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] font-semibold text-slate-400">₹</span>
        <MInput
          type="number"
          inputMode="decimal"
          min={0}
          placeholder="0"
          value={value}
          readOnly={readOnlyValue}
          onChange={(e) => onChange(e.target.value)}
          className="pl-8 font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      </div>
    </MField>
  )
}
