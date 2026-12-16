// Sumit's "Cash & Transaction Details" grid: one row per particular, note counts per denomination and the row Total
// (Σ count × denomination). Editable on the form, read-only on the record and the review page.
// UAT 16.12.2026: columns show ₹100, ₹200, ₹500, ₹2,000 (CASH_TYPE_DISPLAY; the stored array keeps the CASH_TYPES
// order), and the grid uses the full width — fixed column widths, inputs fill their cells, Total aligned right.
import type { CashKind } from '@/data/cbr'
import { Icon } from '~/ds/icons'
import { Input } from '~/ds/ui'
import { inr, onSelect } from '../shared'
import { CASH_TYPES, CASH_TYPE_DISPLAY, particularsOf, rowTotal, type CashDetails } from './extras'

const TH = 'border-b border-brand-100 bg-brand-50 py-2 text-[11px] font-semibold text-brand-800'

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
      <table className="w-full min-w-[760px] table-fixed text-left text-[13px]">
        <colgroup>
          <col className="w-[26%]" />
          {CASH_TYPE_DISPLAY.map((t) => (
            <col key={t.index} />
          ))}
          <col className="w-[16%]" />
        </colgroup>
        <thead>
          <tr>
            <th className={`${TH} px-4`}>Particular</th>
            {CASH_TYPE_DISPLAY.map((t) => (
              <th key={t.index} className={`${TH} px-2 text-center`}>
                <div>{t.label}</div>
                <div className="font-normal text-muted">{t.sub}</div>
              </th>
            ))}
            <th className={`${TH} px-4 text-right`}>Total</th>
          </tr>
        </thead>
        <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
          {rows.map((p) => (
            <tr key={p.key}>
              <td className="px-4 py-1.5 text-ink">
                <span className="inline-flex items-center gap-1.5">
                  {p.label}
                  <span title={p.info} className="cursor-help text-brand-600">
                    <Icon name="info" size={13} />
                  </span>
                </span>
              </td>
              {CASH_TYPE_DISPLAY.map((t) => (
                <td key={t.index} className="px-2 py-1.5 text-center">
                  {onChange ? (
                    <Input
                      inputMode="numeric"
                      aria-label={`${p.label} · ${t.label} ${t.sub}`}
                      placeholder={p.key === 'opening' ? '--' : ''}
                      value={cell(p.key, t.index) == null ? '' : String(cell(p.key, t.index))}
                      onChange={onSelect((v) => setCell(p.key, t.index, v))}
                      className="h-7! w-full text-center tabular-nums"
                    />
                  ) : (
                    <span className="tabular-nums">{cell(p.key, t.index) ?? <span className="text-muted">—</span>}</span>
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
