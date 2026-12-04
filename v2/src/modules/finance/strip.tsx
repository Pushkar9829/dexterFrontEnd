// Slim one-line figure strip for the finance dashboards (in place of rows of big stat cards).
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Strip({ children, wrap = false }: { children: ReactNode; wrap?: boolean }) {
  return <div className={`flex shrink-0 items-center gap-x-5 gap-y-1 rounded-lg border border-line bg-paper px-3 py-1.5 text-[12px] whitespace-nowrap text-muted ${wrap ? 'flex-wrap' : 'overflow-x-auto'}`}>{children}</div>
}

export function StripItem({ label, value, to, title, warn, danger }: { label: string; value: ReactNode; to?: string; title?: string; warn?: boolean; danger?: boolean }) {
  const v = <span className={`font-semibold tabular-nums ${danger ? 'text-danger-700' : warn ? 'text-warning-700' : 'text-ink'}`}>{value}</span>
  return to ? (
    <Link to={to} title={title} className="hover:text-brand-700">
      {label} {v}
    </Link>
  ) : (
    <span title={title}>
      {label} {v}
    </span>
  )
}
