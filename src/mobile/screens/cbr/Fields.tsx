// Inputs of the CBR entry: denomination count cards with live totals, and rupee amount fields.
import type { ReactNode } from 'react'
import { MCard, MField, MInput, cx, inr, type Tone, TONE } from '@/mobile/ui'
import { DENOMS, type Counts, type DenomKey } from './form'

type Ic = React.ComponentType<{ size?: number; className?: string }>

/** Notes count per denomination → amount per row and a total in the footer (v1 denomination tables). */
export function DenomCard({
  title,
  hint,
  icon: I,
  tone = 'teal',
  counts,
  onChange,
  totalLabel,
  total,
}: {
  title: string
  hint?: string
  icon?: Ic
  tone?: Tone
  counts: Counts
  onChange: (d: DenomKey, v: string) => void
  totalLabel: string
  total: number
}) {
  return (
    <MCard className="overflow-hidden">
      <div className="flex items-center gap-2.5 px-3.5 pt-3 pb-2">
        {I ? (
          <span className={cx('grid h-8 w-8 place-items-center rounded-lg', TONE[tone].soft)}>
            <I size={16} />
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-bold text-slate-900">{title}</p>
          {hint ? <p className="text-[12px] text-slate-500">{hint}</p> : null}
        </div>
      </div>
      {/* v1 (Sumit) column heads: Denomination · Count · Amount (₹) */}
      <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-3.5 py-1.5 text-[11px] font-bold text-slate-500">
        <span>Denomination</span>
        <span>Count</span>
        <span>Amount (₹)</span>
      </div>
      <div className="divide-y divide-slate-100 border-t border-slate-100">
        {DENOMS.map((d) => (
          <div key={d} className="flex items-center gap-3 px-3.5 py-2">
            <span className="w-14 text-[15px] font-bold text-slate-800 tabular-nums">₹{d}</span>
            <span className="text-[13px] text-slate-400">×</span>
            <MInput
              aria-label={`${title}: ₹${d} notes`}
              type="number"
              inputMode="numeric"
              min={0}
              placeholder="0"
              value={counts[d] || ''}
              onChange={(e) => onChange(d, e.target.value)}
              className="w-24 text-center font-semibold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <span className="ml-auto text-right text-[14px] font-semibold text-slate-700 tabular-nums">{inr(counts[d] * d)}</span>
          </div>
        ))}
      </div>
      <div className={cx('flex items-center justify-between px-3.5 py-2.5 text-[14px] font-bold', TONE[tone].soft)}>
        <span>{totalLabel}</span>
        <span className="tabular-nums">{inr(total)}</span>
      </div>
    </MCard>
  )
}

/** ₹ amount input (kept as the raw string, as v1 does). */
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
          inputMode="numeric"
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
