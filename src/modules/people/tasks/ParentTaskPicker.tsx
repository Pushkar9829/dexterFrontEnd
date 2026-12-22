import { useEffect, useRef, useState } from 'react'
import { get } from '@/lib/api'
import { Button, Input } from '@/ds/ui'
import { STATUS_LABEL, type Task } from './taskTypes'

// Parent task picker with server search (GET /tasks?q=…, open top-level tasks): any open task can be found by
// ID, title, linked record or assignee, not only the newest 100.

export function ParentTaskPicker({ id, value, onChange }: { id?: string; value: string; onChange: (taskId: string) => void }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<Task[]>([])
  const [loading, setLoading] = useState(false)
  const [picked, setPicked] = useState<Task | null>(null)
  const seq = useRef(0)

  useEffect(() => {
    if (!open) return
    const n = ++seq.current
    setLoading(true)
    const timer = setTimeout(() => {
      get<{ items: Task[] }>('/tasks', { view: 'all', open: 'true', q: q.trim() || undefined, limit: 20, sort: '-createdAt' })
        .then((r) => n === seq.current && setItems((r.items ?? []).filter((t) => !t.subtask)))
        .catch(() => n === seq.current && setItems([]))
        .finally(() => n === seq.current && setLoading(false))
    }, 250)
    return () => clearTimeout(timer)
  }, [q, open])

  // keep the label in step when the form is reset
  useEffect(() => {
    if (!value) setPicked(null)
  }, [value])

  if (value)
    return (
      <div className="flex h-8 items-center gap-2 rounded-md border border-line bg-paper px-2 text-body">
        <span className="min-w-0 flex-1 truncate">
          <span className="font-medium tabular-nums">{value}</span>
          {picked ? ` · ${picked.title}` : ''}
        </span>
        <Button size="sm" variant="secondary" icon="x" aria-label="Remove parent task" onClick={() => onChange('')} />
      </div>
    )

  return (
    <div className="relative">
      <Input
        id={id}
        value={q}
        placeholder="Search open tasks by ID, title or assignee"
        autoComplete="off"
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        role="combobox"
        aria-expanded={open}
      />
      {open ? (
        <ul
          role="listbox"
          className="absolute top-full left-0 z-20 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-line bg-paper p-1 shadow-md"
        >
          {loading && !items.length ? <li className="px-2 py-1.5 text-label text-muted">Searching…</li> : null}
          {!loading && !items.length ? <li className="px-2 py-1.5 text-label text-muted">No open tasks match.</li> : null}
          {items.map((t) => (
            <li key={t.taskId}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setPicked(t)
                  setQ('')
                  setOpen(false)
                  onChange(t.taskId)
                }}
                className="block w-full rounded px-2 py-1.5 text-left hover:bg-sunken"
              >
                <span className="block truncate text-body text-ink">
                  <span className="font-medium tabular-nums">{t.taskId}</span> · {t.title}
                </span>
                <span className="block truncate text-caption text-muted">
                  {STATUS_LABEL[t.status]} · {t.assignee?.name ?? 'Unassigned'} · {t.department}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
