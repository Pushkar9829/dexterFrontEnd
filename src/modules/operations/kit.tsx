// Small display helpers for the statements / letters / transaction-data screens (check list).
import { Icon } from '@/ds/icons'

/** Pass / fail list for upload validations and review checks. */
export function CheckList({ items }: { items: { key?: string; label: string; ok: boolean; note?: string }[] }) {
  return (
    <ul className="space-y-2 text-body">
      {items.map((c) => (
        <li key={c.key ?? c.label} className="flex items-start gap-2">
          <Icon
            name={c.ok ? 'checkCircle' : 'alertCircle'}
            size={15}
            className={`mt-0.5 shrink-0 ${c.ok ? 'text-success-600' : 'text-danger-600'}`}
          />
          <span>
            {c.label}
            {c.note ? <span className="block text-caption text-muted">{c.note}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  )
}
