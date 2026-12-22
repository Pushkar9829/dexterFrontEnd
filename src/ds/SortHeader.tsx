// A column heading that sorts (docs/ui-design-system.md, section 4). The page keeps the sort order; this shows it.
import type { ReactNode } from 'react'
import { cx } from './cx'
import { Icon } from './icons'

export function SortHeader({
  label,
  dir,
  onSort,
  align,
}: {
  label: ReactNode
  dir: 'asc' | 'desc' | null | undefined
  onSort: () => void
  align?: 'right'
}) {
  const name = typeof label === 'string' ? `Sort by ${label.toLowerCase()}` : 'Sort'
  return (
    <button
      type="button"
      onClick={onSort}
      aria-label={dir ? `${name}, now ${dir === 'asc' ? 'ascending' : 'descending'}` : name}
      className={cx(
        'inline-flex items-center gap-1 tracking-[inherit] whitespace-nowrap uppercase hover:text-brand-700',
        align === 'right' && 'flex-row-reverse',
      )}
    >
      {label}
      <Icon name={dir ? 'chevronDown' : 'chevronsUpDown'} size={12} className={dir === 'asc' ? 'rotate-180' : dir ? '' : 'opacity-50'} />
    </button>
  )
}

/** Lists that keep the order as text ("name" = ascending, "-name" = descending): the direction shown, and the order after a click. */
export const sortDir = (sort: string, field: string) => (sort === field ? 'asc' : sort === `-${field}` ? 'desc' : null)
export const nextSort = (sort: string, field: string) => (sort === field ? `-${field}` : field)
