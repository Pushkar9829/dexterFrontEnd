// The bar at the top of every list card (docs/ui-design-system.md, section 5), and the filter pieces that go in it.
// One order everywhere: count, view (one main dropdown or chips), search, Filters, then the page's own tools.
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'
import { Button, Input, SearchInput, Spinner } from './ui'

export type ListBarProps = {
  /** Rows shown; null while unknown ("…"). Leave out only when the bar has a `title` or `summary`. */
  count?: number | null
  /** All rows before filtering: shows "N of M" when it differs from `count`. */
  of?: number
  /** "sites", or [singular, plural]: ['site', 'sites'] */
  noun?: string | [string, string]
  /** Short text after the count: "8 letters · December 2026" */
  note?: ReactNode
  /** A heading in place of the count */
  title?: ReactNode
  /** Free text in place of the count, for the rare list that needs it */
  summary?: ReactNode
  loading?: boolean
  /** The one main dropdown (status, month) or the view chips; everything else goes in Filters */
  view?: ReactNode
  search?: { value: string; onChange: (text: string) => void; placeholder: string; label?: string; [prop: string]: unknown }
  /** Tooltip on the count */
  hint?: string
  /** Draws the bar as a form: Enter in the search box runs this (lists that search only when asked) */
  onSubmit?: () => void
  className?: string
  /** After the search, in this order: <FiltersButton>, Columns, Export CSV, main action */
  children?: ReactNode
}

export function ListBar({
  count,
  of,
  noun,
  note,
  title,
  summary,
  loading,
  view,
  search,
  hint,
  onSubmit,
  className,
  children,
}: ListBarProps) {
  const n = (v: number) => v.toLocaleString('en-IN')
  const { label, ...box } = search ?? { label: undefined }
  const word = Array.isArray(noun) ? noun[(of ?? count) === 1 ? 0 : 1] : noun
  const cls = cx(
    'flex min-h-[57px] min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4 [&>[role=group]]:min-w-0 [&>[role=group]]:shrink [&>[role=group]]:overflow-x-auto [&>[role=group]]:no-hscrollbar',
    className,
  )
  const body = (
    <>
      {title != null ? <h2 className="shrink-0 text-body font-semibold whitespace-nowrap text-ink">{title}</h2> : null}
      {summary != null ? <p className="min-w-0 truncate text-body whitespace-nowrap text-muted">{summary}</p> : null}
      {count !== undefined ? (
        <p className={cx('text-body whitespace-nowrap text-muted', note != null ? 'min-w-0 truncate' : 'shrink-0')} title={hint}>
          <span className="font-semibold text-ink tabular-nums">
            {count == null ? '…' : of != null && of !== count ? `${n(count)} of ${n(of)}` : n(count)}
          </span>{' '}
          {word}
          {note != null ? <> · {note}</> : null}
        </p>
      ) : null}
      {loading ? <Spinner size={14} /> : null}
      <span className="flex-1" />
      {view}
      {search ? <SearchInput className="w-60 min-w-36 shrink" aria-label={label ?? search.placeholder} {...box} /> : null}
      {children}
    </>
  )
  return onSubmit ? (
    <form
      data-list-bar
      className={cls}
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      {body}
    </form>
  ) : (
    <div data-list-bar className={cls}>
      {body}
    </div>
  )
}

/**
 * 18.12.2026 (Address master, design 5): one "Filters" button showing how many filters are on; the filters open in a
 * small panel under it (click outside or Esc closes it). Children are the filter fields (FilterField).
 */
export function FiltersButton({
  count,
  onReset,
  cols = 1,
  children,
}: {
  count: number
  onReset: () => void
  cols?: 1 | 2 | 3
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return undefined
    const close = () => {
      // leaving a text filter applies it, so nothing typed is lost when the box closes
      const el = document.activeElement
      if (el instanceof HTMLElement && ref.current?.contains(el)) el.blur()
      setOpen(false)
    }
    const away = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <Button
        variant="secondary"
        size="sm"
        icon="filter"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cx(count > 0 && 'border-brand-600 text-brand-700')}
      >
        Filters
        {count > 0 ? (
          <span className="ml-0.5 rounded-full bg-brand-600 px-1.5 text-caption leading-[18px] font-semibold text-white tabular-nums">
            {count}
          </span>
        ) : null}
      </Button>
      {open ? (
        <div
          role="dialog"
          aria-label="Filters"
          className={cx(
            'absolute top-full right-0 z-40 mt-2 max-h-[calc(100vh-12rem)] max-w-[calc(100vw-3rem)] overflow-y-auto rounded-xl border border-line bg-paper p-3.5 shadow-pop',
            cols === 3 ? 'w-[44rem]' : cols === 2 ? 'w-[32rem]' : 'w-80',
          )}
        >
          <div className="mb-3 flex items-center">
            <span className="text-body font-semibold text-ink">Filters</span>
            <Button variant="edit-outline" size="sm" icon="refresh" className="ml-auto" onClick={onReset}>
              Reset
            </Button>
          </div>
          <div className={cx('grid gap-3', cols === 3 ? 'sm:grid-cols-3' : cols === 2 ? 'sm:grid-cols-2' : '')}>{children}</div>
        </div>
      ) : null}
    </div>
  )
}

export function FilterField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-label font-semibold text-muted">{label}</div>
      {children}
    </div>
  )
}

/** Text or number filter inside a FiltersButton: applies after a short pause, on Enter, or when the field is left. */
export function FilterText({ value, onCommit, ...rest }: { value: string; onCommit: (text: string) => void; [prop: string]: unknown }) {
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  const [sent, setSent] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  if (value !== seen) {
    // the applied value changed: keep what is being typed when it is our own change, else show the new value
    setSeen(value)
    setSent(null)
    if (value !== sent) setDraft(value)
  }
  const commit = (text: string) => {
    clearTimeout(timer.current)
    const next = text.trim()
    if (next === value) return
    setSent(next)
    onCommit(next)
  }
  return (
    <Input
      {...rest}
      value={draft}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        const text = e.target.value
        setDraft(text)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => commit(text), 350)
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e: ReactKeyboardEvent<HTMLInputElement>) => {
        if (e.key !== 'Enter') return
        e.preventDefault()
        commit(draft)
      }}
    />
  )
}
