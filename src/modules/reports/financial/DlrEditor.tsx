// Row editor for one ATM's DLR2 / DLR3 sheet (add, edit, remove rows → Save). API mode: PUT /reports/dlr/:kind/:atmId
// replaces the sheet on the server (Reports Create or Finance Edit; the server checks again). Without a backend the
// current app's browser store is written (saveDlr), as the current app's editor does.
// DLR3 rows are checked here too: a date and a denomination of 100 / 200 / 500, one row per date × denomination.
import { useState } from 'react'
import { apiEnabled, put } from '@/lib/api'
import { saveDlr, type DlrKind } from '@/data/reportsDlr'
import type { Row } from '@/data/reportsFinancial'
import { Alert, Button, Card, Input, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'

export type EditCol = { key: string; label: string; kind?: string }
type Draft = Record<string, string> & { _k: string }

const DATE_RX = /^\d{4}-\d{2}-\d{2}$/
const DENOS = ['100', '200', '500']
let seq = 0
const key = () => `n${++seq}`

/** Client checks (the server repeats them). Returns one message per bad row. */
export function checkDlrRows(kind: DlrKind, rows: Record<string, string>[], cols: EditCol[]): string[] {
  const errs: string[] = []
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const n = `Row ${i + 1}`
    for (const c of cols) if (c.kind === 'date' && r[c.key] && !DATE_RX.test(r[c.key]!)) errs.push(`${n}: ${c.label} must be a full date`)
    if (kind === 'dlr3') {
      if (!r.date) errs.push(`${n}: Date is required`)
      if (!DENOS.includes(r.deno ?? '')) errs.push(`${n}: Deno must be 100, 200 or 500`)
      const k = `${r.date}|${r.deno}`
      if (r.date && seen.has(k)) errs.push(`${n}: another row already has ${r.date} / ${r.deno}`)
      seen.add(k)
    }
  })
  return errs
}

export function DlrEditor({
  kind,
  atmId,
  rows,
  cols,
  onCancel,
  onSaved,
}: {
  kind: DlrKind
  atmId: string
  rows: Row[]
  cols: EditCol[]
  onCancel: () => void
  onSaved: () => void
}) {
  const toast = useToast()
  const [draft, setDraft] = useState<Draft[]>(() =>
    rows.map((r) => ({ ...Object.fromEntries(cols.map((c) => [c.key, r[c.key] ?? ''])), _k: key() }) as Draft),
  )
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const set = (k: string, col: string, v: string) => setDraft((d) => d.map((r) => (r._k === k ? ({ ...r, [col]: v } as Draft) : r)))
  const add = () =>
    setDraft((d) => [
      ...d,
      { ...Object.fromEntries(cols.map((c) => [c.key, ''])), ...(kind === 'dlr3' ? { deno: '100' } : {}), _k: key() } as Draft,
    ])
  const remove = (k: string) => setDraft((d) => d.filter((r) => r._k !== k))
  const plain = () => draft.map(({ _k, ...r }) => (void _k, Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.trim()]))))

  const save = async () => {
    const out = plain()
    const errs = checkDlrRows(kind, out, cols)
    setErrors(errs)
    if (errs.length) return
    setBusy(true)
    try {
      if (apiEnabled) {
        const r = await put<{ saved: number; replaced: number }>(`/reports/dlr/${kind}/${encodeURIComponent(atmId)}`, { rows: out })
        toast.success(`${kind.toUpperCase()} sheet saved`, `${r.saved} row${r.saved === 1 ? '' : 's'} for ${atmId}`)
      } else {
        saveDlr(
          kind,
          atmId,
          out.map(
            (r, i) => ({ ...r, id: `${atmId}-${kind}-${i + 1}`, ...(kind === 'dlr3' ? { group: `${atmId}-${r.date}` } : {}) }) as Row,
          ),
        )
        toast.success(`${kind.toUpperCase()} sheet saved in this browser`, `${out.length} rows for ${atmId}`)
      }
      onSaved()
    } catch (e) {
      const details = (e as { details?: { errors?: { row: number; message: string }[] } }).details?.errors
      setErrors([e instanceof Error ? e.message : 'Could not save the sheet', ...(details ?? []).map((x) => `Row ${x.row}: ${x.message}`)])
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-3.5 py-2">
        <span className="text-body font-semibold text-ink">
          Edit {kind.toUpperCase()} · {atmId}
        </span>
        <span className="text-label text-muted">{draft.length} rows · Saving replaces this ATM's sheet</span>
        <span className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="secondary" size="sm" icon="plus" onClick={add}>
            Add row
          </Button>
          <Button variant="danger-outline" icon="x" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button size="sm" icon="check" onClick={save} loading={busy}>
            Save
          </Button>
        </span>
      </div>
      {errors.length ? (
        <Alert tone="danger" title="Not saved" className="m-3">
          <ul className="list-disc pl-4">
            {errors.slice(0, 12).map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </Alert>
      ) : null}
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-label" style={{ minWidth: 120 + cols.length * 150 }}>
          <thead>
            <tr>
              <th className="border-b border-line bg-sunken px-2 py-2 text-left font-semibold">#</th>
              {cols.map((c) => (
                <th
                  key={c.key}
                  className="border-b border-line bg-sunken px-2 py-2 text-left font-semibold whitespace-nowrap"
                  title={c.label}
                >
                  <span className="block max-w-[10rem] truncate">{c.label}</span>
                </th>
              ))}
              <th className="border-b border-line bg-sunken px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {draft.length === 0 ? (
              <tr>
                <td colSpan={cols.length + 2} className="px-4 py-6 text-center text-muted">
                  No rows. Use Add row; saving an empty sheet clears it.
                </td>
              </tr>
            ) : null}
            {draft.map((r, i) => (
              <tr key={r._k}>
                <td className="border-b border-line px-2 py-1 text-muted tabular-nums">{i + 1}</td>
                {cols.map((c) => (
                  <td key={c.key} className="border-b border-line px-1 py-1">
                    {kind === 'dlr3' && c.key === 'deno' ? (
                      <Select
                        value={r.deno}
                        aria-label={`Row ${i + 1} ${c.label}`}
                        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => set(r._k, 'deno', e.target.value)}
                      >
                        {DENOS.map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        type={c.kind === 'date' ? 'date' : 'text'}
                        inputMode={c.kind === 'money' || c.kind === 'signed' ? 'decimal' : undefined}
                        value={r[c.key] ?? ''}
                        aria-label={`Row ${i + 1} ${c.label}`}
                        onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(r._k, c.key, e.target.value)}
                      />
                    )}
                  </td>
                ))}
                <td className="border-b border-line px-1 py-1 text-right">
                  <Button variant="ghost" size="sm" icon="trash" aria-label={`Remove row ${i + 1}`} onClick={() => remove(r._k)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
