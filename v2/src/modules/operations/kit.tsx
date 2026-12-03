// Small display helpers for the statements / letters / transaction-data screens (timeline, check list).
import { Icon } from '~/ds/icons'
import { when } from './shared'

/** Newest first, like the current app's Timeline (items are stored oldest first). */
export function Timeline({ items, empty = 'Nothing yet.' }: { items: { at: string; by: string; text: string }[]; empty?: string }) {
  if (!items.length) return <p className="text-[13px] text-muted">{empty}</p>
  return (
    <ol className="space-y-3">
      {[...items].reverse().map((l, i) => (
        <li key={`${l.at}-${i}`} className="flex gap-3">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-500" />
          <div className="min-w-0">
            <div className="text-[13px] text-ink">{l.text}</div>
            <div className="text-[11px] text-muted">
              {when(l.at)} · {l.by}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Pass / fail list for upload validations and review checks. */
export function CheckList({ items }: { items: { key?: string; label: string; ok: boolean; note?: string }[] }) {
  return (
    <ul className="space-y-2 text-[13px]">
      {items.map((c) => (
        <li key={c.key ?? c.label} className="flex items-start gap-2">
          <Icon name={c.ok ? 'checkCircle' : 'alertCircle'} size={15} className={`mt-0.5 shrink-0 ${c.ok ? 'text-success-600' : 'text-danger-600'}`} />
          <span>
            {c.label}
            {c.note ? <span className="block text-[11px] text-muted">{c.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}
