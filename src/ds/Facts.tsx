// Read-only label + value boxes (docs/ui-design-system.md, section 5a).
//   Fact    one label with its value under it
//   Facts   a grid of them, for a record summary
// For a two-column "label … value" list use DetailList.
import type { ReactNode } from 'react'
import { cx } from './cx'

const blank = (v: ReactNode) => v == null || v === '' || v === false

export function Fact({
  label,
  value,
  children,
  className = '',
}: {
  label: ReactNode
  value?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const v = children ?? value
  return (
    <div className={cx('min-w-0', className)}>
      <div className="text-caption text-muted">{label}</div>
      <div className="mt-0.5 text-body break-words text-ink">{blank(v) ? <span className="text-subtle">—</span> : v}</div>
    </div>
  )
}

export type FactItem = { label: string; value: ReactNode; wide?: boolean }
const GRID = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  6: 'sm:grid-cols-3 lg:grid-cols-6',
}
export function Facts({ items, cols = 4 }: { items: (FactItem | null | false)[]; cols?: keyof typeof GRID }) {
  return (
    <div className={cx('grid grid-cols-1 gap-x-6 gap-y-3 px-4 py-3', GRID[cols])}>
      {items.map((x) => (x ? <Fact key={x.label} label={x.label} value={x.value} className={x.wide ? 'sm:col-span-full' : ''} /> : null))}
    </div>
  )
}
