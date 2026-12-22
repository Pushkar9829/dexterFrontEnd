// The "Columns" button for lists: a tick box per column (docs/ui-design-system.md, section 5).
//   ColumnsButton   the button and its panel; the page keeps the list of hidden columns
//   useColumns      the same, with the choice remembered per list in this browser
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from './cx'
import { Button } from './ui'

export type ColumnChoice = { key: string; header: ReactNode; /** Heading the column is listed under (long lists) */ group?: string }

export function ColumnsButton({
  columns,
  hidden,
  onChange,
  fixed = [],
  defaults,
  label = 'Columns',
  note,
}: {
  columns: ColumnChoice[]
  hidden: string[]
  onChange: (hidden: string[]) => void
  /** Always shown: ticked and locked */
  fixed?: string[]
  /** Hidden to begin with; adds a Reset button */
  defaults?: string[]
  label?: string
  note?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  const isOn = (key: string) => fixed.includes(key) || !hidden.includes(key)
  const shown = columns.filter((c) => isOn(c.key)).length
  const groups = [...new Set(columns.map((c) => c.group ?? ''))]
  const grouped = groups.length > 1
  const set = (keys: string[], on: boolean) => onChange(on ? hidden.filter((k) => !keys.includes(k)) : [...new Set([...hidden, ...keys])])
  const row = (c: ColumnChoice) => {
    const locked = fixed.includes(c.key)
    return (
      <label
        key={c.key}
        className={cx(
          'flex items-center gap-2 rounded-md px-1.5 py-1.5 text-body',
          locked ? 'text-muted' : 'cursor-pointer text-ink hover:bg-sunken',
        )}
      >
        <input
          type="checkbox"
          className="h-4 w-4 shrink-0 accent-brand-600"
          checked={isOn(c.key)}
          // the last column that is still shown cannot be switched off
          disabled={locked || (shown <= 1 && isOn(c.key))}
          onChange={(e) => set([c.key], e.target.checked)}
        />
        {c.header}
        {locked ? <span className="ml-auto text-caption">always</span> : null}
      </label>
    )
  }
  return (
    <div ref={ref} className="relative shrink-0">
      <Button
        variant="secondary"
        size="sm"
        icon="listChecks"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cx(hidden.length > 0 && 'border-brand-600 text-brand-700')}
      >
        {label}
        <span className="ml-0.5 text-caption font-semibold tabular-nums opacity-70">
          {shown}/{columns.length}
        </span>
      </Button>
      {open ? (
        <div
          role="dialog"
          aria-label={label}
          className={cx(
            'absolute top-full right-0 z-40 mt-2 max-w-[calc(100vw-3rem)] rounded-xl border border-line bg-paper p-3 shadow-pop',
            grouped ? 'w-[40rem]' : 'w-64',
          )}
        >
          <div className="mb-2 flex items-center gap-1">
            <span className="mr-auto text-body font-semibold text-ink">Show {label.toLowerCase()}</span>
            {defaults ? (
              <Button variant="edit-outline" size="sm" icon="refresh" onClick={() => onChange(defaults)}>
                Reset
              </Button>
            ) : null}
            <Button variant="ghost" size="sm" disabled={!hidden.length} onClick={() => onChange([])}>
              Show all
            </Button>
          </div>
          {note ? <p className="mb-2 text-label text-muted">{note}</p> : null}
          <div className="max-h-[min(24rem,60vh)] overflow-y-auto">
            {groups.map((g) => {
              const list = columns.filter((c) => (c.group ?? '') === g)
              const keys = list.map((c) => c.key).filter((k) => !fixed.includes(k))
              const on = keys.filter(isOn).length
              return (
                <div key={g} className={grouped ? 'mb-3 last:mb-0' : ''}>
                  {grouped ? (
                    <label className="mb-1 flex cursor-pointer items-center gap-2 border-b border-line px-1.5 pb-1 text-caption font-semibold tracking-wide text-muted uppercase">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-brand-600"
                        checked={on === keys.length}
                        disabled={shown - on < 1 && on === keys.length}
                        ref={(el) => {
                          if (el) el.indeterminate = on > 0 && on < keys.length
                        }}
                        onChange={(e) => set(keys, e.target.checked)}
                      />
                      {g || 'Other'}
                      <span className="font-normal normal-case">
                        · {on} of {keys.length}
                      </span>
                    </label>
                  ) : null}
                  <div className={cx('grid gap-0.5', grouped && 'sm:grid-cols-3')}>{list.map(row)}</div>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}

const read = (id: string): string[] | null => {
  try {
    const v = JSON.parse(localStorage.getItem(`cols:${id}`) ?? 'null')
    return Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

export function useColumns<C extends { key: string; header?: ReactNode }>(
  id: string,
  columns: C[],
  opts: { fixed?: string[]; defaultHidden?: string[] } = {},
) {
  const fixed = opts.fixed ?? []
  const [hidden, setHidden] = useState<string[]>(() => read(id) ?? opts.defaultHidden ?? [])
  useEffect(() => {
    try {
      localStorage.setItem(`cols:${id}`, JSON.stringify(hidden))
    } catch {
      /* private mode: keep for this visit only */
    }
  }, [id, hidden])
  const visible = columns.filter((c) => fixed.includes(c.key) || !hidden.includes(c.key))
  const choices = columns.filter((c) => !fixed.includes(c.key) && c.header).map((c) => ({ key: c.key, header: c.header }))
  const picker = <ColumnsButton columns={choices} hidden={hidden} onChange={setHidden} defaults={opts.defaultHidden} />
  return { visible, picker }
}
