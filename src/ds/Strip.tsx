// The slim one-line strip of figures (docs/ui-design-system.md, section 5), for pages where a row of StatCards would take too much room.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'

export function Strip({ children, wrap = false }: { children: ReactNode; wrap?: boolean }) {
  return (
    <div
      className={`flex shrink-0 items-center gap-x-5 gap-y-1 rounded-lg border border-line bg-paper px-3 py-1.5 text-label whitespace-nowrap text-muted ${wrap ? 'flex-wrap' : 'overflow-x-auto'}`}
    >
      {children}
    </div>
  )
}

const VALUE_TONE = { danger: 'text-danger-700', warning: 'text-warning-700', success: 'text-success-700' }
export function StripItem({
  label,
  value,
  to,
  onClick,
  title,
  warn,
  danger,
  tone,
}: {
  label: string
  value: ReactNode
  to?: string
  onClick?: () => void
  title?: string
  warn?: boolean
  danger?: boolean
  tone?: keyof typeof VALUE_TONE
}) {
  const t = tone ?? (danger ? 'danger' : warn ? 'warning' : undefined)
  const body = (
    <>
      {label} <span className={`font-semibold tabular-nums ${t ? VALUE_TONE[t] : 'text-ink'}`}>{value}</span>
    </>
  )
  if (to)
    return (
      <Link to={to} title={title} className="hover:text-brand-700">
        {body}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" title={title} onClick={onClick} className="hover:text-brand-700">
        {body}
      </button>
    )
  return <span title={title}>{body}</span>
}
