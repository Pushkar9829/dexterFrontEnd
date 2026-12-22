// Reminder recipient picker (Master Data › Overview › Pending alerts): a searchable list of active users from GET /users.
// The picked user's id goes to the server as `toUserId`, so the reminder no longer depends on an exact name match.
import { useMemo, useState } from 'react'
import { SearchInput } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import type { Recipient } from '../siteMeta'

const MAX_SHOWN = 50

export function RecipientPicker({
  users,
  value,
  onChange,
  label = 'Send to',
}: {
  users: Recipient[]
  value: Recipient | null
  onChange: (u: Recipient) => void
  label?: string
}) {
  const [q, setQ] = useState('')
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    const all = words.length
      ? users.filter((u) =>
          words.every((w) => `${u.name} ${u.role} ${u.email ?? ''} ${u.employeeId ?? ''} ${u.userId}`.toLowerCase().includes(w)),
        )
      : users
    return { shown: all.slice(0, MAX_SHOWN), total: all.length }
  }, [users, q])

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-label font-medium text-ink-soft">{label}</span>
        <span className="truncate text-label text-muted">{value ? `${value.name} · ${value.role}` : 'No one picked yet'}</span>
      </div>
      <SearchInput value={q} onChange={setQ} placeholder="Search name, role, email, employee ID" aria-label="Search users" />
      <div role="listbox" aria-label="Users" className="max-h-56 overflow-y-auto rounded-lg border border-line">
        {hits.shown.length ? (
          hits.shown.map((u) => {
            const on = value?.userId === u.userId
            return (
              <button
                key={u.userId}
                type="button"
                role="option"
                aria-selected={on}
                onClick={() => onChange(u)}
                className={`flex w-full items-center gap-2 border-b border-line px-3 py-2 text-left last:border-b-0 hover:bg-sunken ${on ? 'bg-sunken' : ''}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body font-medium text-ink">{u.name}</span>
                  <span className="block truncate text-caption text-muted">
                    {u.role}
                    {u.email ? ` · ${u.email}` : ''}
                  </span>
                </span>
                {on ? <Icon name="check" size={14} className="shrink-0 text-brand-700" /> : null}
              </button>
            )
          })
        ) : (
          <p className="px-3 py-3 text-label text-muted">No active user matches “{q}”.</p>
        )}
      </div>
      {hits.total > hits.shown.length ? (
        <p className="text-caption text-muted">
          Showing {hits.shown.length} of {hits.total}. Type to narrow the list.
        </p>
      ) : null}
    </div>
  )
}
