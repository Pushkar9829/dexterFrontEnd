// The one history list (docs/ui-design-system.md, section 5): what happened, when, and who did it.
import type { ReactNode } from 'react'
import { fmtDayTime } from '@/lib/format'

export type TimelineItem = {
  at?: string | null
  by?: ReactNode
  /** What happened */
  text: ReactNode
  /** A note or the old → new values, under the text */
  detail?: ReactNode
  /** A badge beside the text */
  badge?: ReactNode
}

export function Timeline({
  items,
  oldestFirst = false,
  empty = 'No history yet.',
  className = '',
}: {
  items: readonly TimelineItem[]
  /** The list is stored oldest first: turn it round so the newest is on top */ oldestFirst?: boolean
  empty?: string
  className?: string
}) {
  if (!items.length) return <p className={`text-body text-muted ${className}`}>{empty}</p>
  const rows = oldestFirst ? [...items].reverse() : items
  return (
    <ol data-timeline className={className}>
      {rows.map((item, i) => (
        <li key={i} className="relative flex gap-3 pb-3 text-body last:pb-0">
          {i < rows.length - 1 ? <span aria-hidden="true" className="absolute top-3 bottom-[-6px] left-[3.5px] w-px bg-line" /> : null}
          <span aria-hidden="true" className="relative mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-600" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium break-words text-ink">
              {item.text}
              {item.badge}
            </div>
            {item.detail ? <div className="mt-0.5 break-words whitespace-pre-wrap text-ink-soft">{item.detail}</div> : null}
            <div className="mt-0.5 text-caption text-muted">
              {fmtDayTime(item.at)}
              {item.by ? <> · {item.by}</> : null}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
