// The table look, for tables that cannot be a DataTable (docs/ui-design-system.md, section 4): entry grids, tables in
// popups, merged cells. It sets the header, padding, text size and lines, so the page writes plain <tr>, <th> and <td>
// and adds only alignment, width or colour. Cells with a colSpan ("No records") keep their own padding.
//   normal   the same spacing as DataTable
//   dense    popups and grids with boxes to type in
import type { CSSProperties, ReactNode } from 'react'
import { cx } from './cx'

const BASE =
  'w-full border-separate border-spacing-0 text-left [&>thead>tr>th]:border-b [&>thead>tr>th]:border-[#dfe5ee] [&>thead>tr>th]:bg-[#f4f6fa] [&>thead>tr>th]:text-caption [&>thead>tr>th]:font-bold [&>thead>tr>th]:tracking-wider [&>thead>tr>th]:whitespace-nowrap [&>thead>tr>th]:text-ink-soft [&>thead>tr>th]:uppercase [&>tbody>tr>td]:border-line [&>tbody>tr:not(:last-child)>td]:border-b [&>tfoot>tr>td]:border-t [&>tfoot>tr>td]:border-line [&>tfoot>tr>td]:bg-sunken [&>tfoot>tr>td]:font-semibold'
const NORMAL = 'text-body [&>thead>tr>th]:px-4 [&>thead>tr>th]:py-2 [&_td:not([colspan])]:px-4 [&_td:not([colspan])]:py-2'
const DENSE = 'text-label [&>thead>tr>th]:px-3 [&>thead>tr>th]:py-1.5 [&_td:not([colspan])]:px-3 [&_td:not([colspan])]:py-1.5'

export function Table({
  dense = false,
  minWidth,
  className = '',
  style,
  children,
  ...rest
}: {
  dense?: boolean
  minWidth?: number
  className?: string
  style?: CSSProperties
  children: ReactNode
  'aria-label'?: string
}) {
  return (
    <table className={cx(BASE, dense ? DENSE : NORMAL, className)} style={minWidth ? { minWidth, ...style } : style} {...rest}>
      {children}
    </table>
  )
}
