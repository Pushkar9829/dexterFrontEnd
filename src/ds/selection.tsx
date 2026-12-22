// Tick boxes on a list (docs/ui-design-system.md, section 5): the tick column and the bar shown while rows are ticked.
import { type ReactNode } from 'react'
import { Button } from './ui'

/** The brand band shown above a table while rows are selected. */
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (!count) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-4 py-1.5 text-body">
      <span className="font-medium text-brand-800">{count} selected</span>
      {children}
      <Button size="sm" variant="secondary" icon="x" onClick={onClear}>
        Clear selection
      </Button>
    </div>
  )
}

/** A checkbox column for DataTable. */
export function selectColumn<T>(
  ids: string[],
  selected: string[],
  setSelected: (f: (s: string[]) => string[]) => void,
  idOf: (r: T) => string,
  disabled?: (r: T) => boolean,
) {
  const all = ids.length > 0 && ids.every((id) => selected.includes(id))
  return {
    key: 'sel',
    header: (
      <input
        type="checkbox"
        aria-label="Select all on this page"
        checked={all}
        onChange={() => setSelected((s) => (all ? s.filter((id) => !ids.includes(id)) : [...new Set([...s, ...ids])]))}
      />
    ),
    className: 'w-8',
    cell: (r: T) => (
      <input
        type="checkbox"
        aria-label="Select"
        disabled={disabled?.(r)}
        checked={selected.includes(idOf(r))}
        onChange={() => setSelected((s) => (s.includes(idOf(r)) ? s.filter((x) => x !== idOf(r)) : [...s, idOf(r)]))}
      />
    ),
  }
}
