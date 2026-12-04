// Column chooser for DataTable lists: a "Columns" button with a checkbox per column, remembered per list in this
// browser (localStorage). `fixed` columns are always shown; `defaultHidden` ones start hidden.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './icons'

type Col = { key: string; header?: ReactNode }

const read = (id: string): string[] | null => {
  try {
    const v = JSON.parse(localStorage.getItem(`cols:${id}`) ?? 'null')
    return Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

export function useColumns<C extends Col>(id: string, columns: C[], opts: { fixed?: string[]; defaultHidden?: string[] } = {}) {
  const fixed = opts.fixed ?? []
  const [hidden, setHidden] = useState<string[]>(() => read(id) ?? opts.defaultHidden ?? [])
  useEffect(() => {
    localStorage.setItem(`cols:${id}`, JSON.stringify(hidden))
  }, [id, hidden])
  const visible = columns.filter((c) => fixed.includes(c.key) || !hidden.includes(c.key))
  const toggle = (key: string) => setHidden((h) => (h.includes(key) ? h.filter((k) => k !== key) : [...h, key]))
  const reset = () => setHidden(opts.defaultHidden ?? [])
  const picker = <ColumnPicker columns={columns.filter((c) => !fixed.includes(c.key) && c.header)} hidden={hidden} onToggle={toggle} onReset={reset} onShowAll={() => setHidden([])} />
  return { visible, picker }
}

function ColumnPicker({ columns, hidden, onToggle, onReset, onShowAll }: { columns: Col[]; hidden: string[]; onToggle: (k: string) => void; onReset: () => void; onShowAll: () => void }) {
  const [open, setOpen] = useState(false)
  // the menu is position:fixed under the button, so a scrolling filter row cannot clip it
  const [pos, setPos] = useState({ top: 0, right: 0 })
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const shut = () => setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    window.addEventListener('resize', shut)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('resize', shut)
    }
  }, [open])
  const shown = columns.filter((c) => !hidden.includes(c.key)).length
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) })
          setOpen((o) => !o)
        }}
        className="flex h-8 items-center gap-1.5 rounded-md border border-line bg-paper px-2.5 text-[13px] font-medium whitespace-nowrap text-ink-soft transition hover:bg-sunken"
      >
        <Icon name="layers" size={14} />
        Columns
        <span className="rounded-full bg-sunken px-1.5 text-[11px] tabular-nums text-muted">
          {shown}/{columns.length}
        </span>
      </button>
      {open ? (
        <div role="menu" style={{ top: pos.top, right: pos.right }} className="fixed z-50 w-56 rounded-lg border border-line bg-paper py-1 shadow-xl">
          <div className="scrollbar-thin max-h-72 overflow-y-auto">
            {columns.map((c) => (
              <label key={c.key} className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-[13px] text-ink hover:bg-sunken">
                <input type="checkbox" checked={!hidden.includes(c.key)} onChange={() => onToggle(c.key)} />
                {c.header}
              </label>
            ))}
          </div>
          <div className="mt-1 flex justify-between border-t border-line px-3 pt-1.5 pb-1 text-[12px]">
            <button type="button" className="font-medium text-brand-700 hover:underline" onClick={onShowAll}>
              Show all
            </button>
            <button type="button" className="text-muted hover:text-ink" onClick={onReset}>
              Reset
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
