// Sumit's "Cash & Transaction Details" grid: one row per particular, Type 1-4 note counts (₹200 / ₹100 / ₹500 /
// ₹2,000) and the row Total (Σ count × denomination). Editable on the form, read-only on the record.
import type { CashKind } from '@/data/cbr'
import { Icon } from '~/ds/icons'
import { Input } from '~/ds/ui'
import { inr, onSelect } from '../shared'
import { CASH_TYPES, particularsOf, rowTotal, type CashDetails } from './extras'

export function CashDetailsTable({ kind, value, onChange }: { kind: CashKind; value: CashDetails | undefined; onChange?: (next: CashDetails) => void }) {
  const rows = particularsOf(kind)
  const cell = (key: string, i: number) => value?.[key]?.[i] ?? null
  const setCell = (key: string, i: number, raw: string) => {
    if (!onChange) return
    const digits = raw.replace(/[^\d]/g, '')
    const cur = [...(value?.[key] ?? CASH_TYPES.map(() => null))]
    cur[i] = digits === '' ? null : Number(digits)
    onChange({ ...(value ?? {}), [key]: cur })
  }
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr>
            <th className="border-b border-brand-100 bg-brand-50 px-4 py-2 text-[11px] font-semibold whitespace-nowrap text-brand-800">Particular</th>
            {CASH_TYPES.map((t) => (
              <th key={t.label} className="border-b border-brand-100 bg-brand-50 px-3 py-2 text-center text-[11px] font-semibold whitespace-nowrap text-brand-800">
                <div>{t.label}</div>
                <div className="font-normal text-muted">{t.sub}</div>
              </th>
            ))}
            <th className="border-b border-brand-100 bg-brand-50 px-4 py-2 text-right text-[11px] font-semibold whitespace-nowrap text-brand-800">Total</th>
          </tr>
        </thead>
        <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
          {rows.map((p) => (
            <tr key={p.key}>
              <td className="px-4 py-1.5 whitespace-nowrap text-ink">
                <span className="inline-flex items-center gap-1.5">
                  {p.label}
                  <span title={p.info} className="cursor-help text-brand-600">
                    <Icon name="info" size={13} />
                  </span>
                </span>
              </td>
              {CASH_TYPES.map((t, i) => (
                <td key={t.label} className="px-2 py-1.5 text-center">
                  {onChange ? (
                    <Input
                      inputMode="numeric"
                      aria-label={`${p.label} · ${t.label} ${t.sub}`}
                      placeholder={p.key === 'opening' ? '--' : ''}
                      value={cell(p.key, i) == null ? '' : String(cell(p.key, i))}
                      onChange={onSelect((v) => setCell(p.key, i, v))}
                      className="mx-auto h-7! w-24! text-center tabular-nums"
                    />
                  ) : (
                    <span className="tabular-nums">{cell(p.key, i) ?? <span className="text-muted">—</span>}</span>
                  )}
                </td>
              ))}
              <td className="px-4 py-1.5 text-right font-semibold whitespace-nowrap tabular-nums">{inr(rowTotal(value, p.key))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
