// Shared bits for the Setup config screens (v2).
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useApi } from '@/lib/useApi'
import { Alert, Button } from '@/ds/ui'
import { apiEnabled } from './api'
import { todayIso } from '@/lib/format'

export { onSelect as ev } from '@/lib/helpers'

/** Without a backend (local demo) these screens keep the current app's sample records in the page only. */
export function SampleDataNote({ what }: { what: string }) {
  return (
    <Alert tone="warning" title="Sample data: not saved">
      {what} has no server yet. The records below are the current app&apos;s demo values; adding, editing or deleting only changes this page
      and everything resets when the page is reloaded.
    </Alert>
  )
}

/**
 * API mode: rows loaded from the server (loading / error / reload). Without a backend nothing is fetched and
 * `rows` stays null, so the screen keeps its local sample state.
 */
export function useServerRows<A, R>(load: () => Promise<A[]>, map: (a: A) => R) {
  const q = useApi<A[] | null>(() => (apiEnabled ? load() : Promise.resolve(null)), [])
  return { rows: q.data ? q.data.map(map) : null, loading: apiEnabled && q.loading, error: apiEnabled ? q.error : null, reload: q.reload }
}

/** Server refusal shown inside a dialog (validation, duplicate code, rights). */
export function FormError({ message }: { message: string | null }) {
  return message ? (
    <Alert tone="error" className="sm:col-span-2">
      {message}
    </Alert>
  ) : null
}

/** "4 h", "1.5 h", "90 min" for a number of hours. */
export const fmtHours = (h?: number) =>
  h === undefined || h === null ? '—' : h < 1 ? `${Math.round(h * 60)} min` : `${Number.isInteger(h) ? h : h.toFixed(1)} h`

/** Filters kept in the URL (back / forward and shared links keep the view). One update per change. */
export function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [sp, setSp] = useSearchParams()
  const get = (k: K) => sp.get(k) ?? ''
  // Each change builds on the live URL (not this render's copy), so a quick change right after "Clear" (or two
  // changes in one tick) never brings back a filter from an older render.
  const set = (k: K, v: string) =>
    setSp(
      () => {
        const n = new URLSearchParams(window.location.search)
        if (v && v !== 'All') n.set(k, v)
        else n.delete(k)
        return n
      },
      { replace: true },
    )
  const clear = () =>
    setSp(
      () => {
        const n = new URLSearchParams(window.location.search)
        keys.forEach((k) => n.delete(k))
        return n
      },
      { replace: true },
    )
  const active = keys.some((k) => sp.get(k))
  return { get, set, clear, active }
}

export function IconAction({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: string
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <Button
      size="icon-sm"
      variant={danger ? 'danger-outline' : icon === 'edit' ? 'edit-outline' : 'brand-outline'}
      icon={icon}
      onClick={onClick}
      aria-label={label}
      title={label}
    />
  )
}

/** Label / value pair for the View dialogs. */
export function Fact({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <dt className="text-caption text-muted">{label}</dt>
      <dd className="mt-0.5 text-body break-words text-ink">{children || <span className="text-subtle">—</span>}</dd>
    </div>
  )
}

export const today = todayIso
