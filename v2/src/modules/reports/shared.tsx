// Small helpers shared by the Reports & MIS screens of this module.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Alert, Button } from '~/ds/ui'
import { Icon } from '~/ds/icons'

export const onSelect = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement>) => fn(e.target.value)

/** Breadcrumb trail used by every report screen (the catalogue is /reports). */
export const REPORTS_CRUMB = { label: 'Reports & MIS', to: '/reports' }

/** Warning shown over figures that have no server source (kept from the current app, never presented as real). */
export function SampleBanner({ children }: { children?: ReactNode }) {
  return (
    <Alert tone="warning" title="Sample data — not saved to the server" className="mb-3 shrink-0">
      {children ?? 'The figures on this screen are generated in the browser. There is no server source for this report yet.'}
    </Alert>
  )
}

/** "Download" button with a small menu (CSV / Excel), as in the current report screens. */
export function DownloadMenu({ items }: { items: { label: string; icon?: string; onClick: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div ref={ref} className="relative">
      <Button variant="secondary" size="sm" icon="download" iconRight="chevronDown" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        Download
      </Button>
      {open ? (
        <div role="menu" className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-line bg-paper py-1 shadow-lg">
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-ink hover:bg-sunken"
              onClick={() => {
                setOpen(false)
                it.onClick()
              }}
            >
              <Icon name={it.icon ?? 'fileText'} size={14} className="text-brand-600" />
              {it.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Filters kept in the URL (so back / refresh keep the applied view). `defaults` are left out of the URL.
 * Returns the applied values and one `apply()` that writes every change at once (and resets the page).
 */
export function useAppliedFilters<K extends string>(defaults: Record<K, string>) {
  const [params, setParams] = useSearchParams()
  const keys = Object.keys(defaults) as K[]
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? defaults[k]])) as Record<K, string>
  const page = Math.max(1, Number(params.get('page') || 1))
  const limitRaw = Number(params.get('limit'))
  function write(next: Partial<Record<K, string>> & { page?: number; limit?: number }, replace = false) {
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        for (const k of keys) {
          if (!(k in next)) continue
          const v = next[k] ?? ''
          if (v === defaults[k] || v === '') q.delete(k)
          else q.set(k, v)
        }
        if ('limit' in next) q.set('limit', String(next.limit))
        const p = next.page ?? 1
        if (p > 1) q.set('page', String(p))
        else q.delete('page')
        return q
      },
      { replace },
    )
  }
  return { values, page, limitRaw, write }
}

/** Rows-per-page from the URL limited to `allowed` (the current report's own choices). */
export const pickLimit = (raw: number, allowed: number[], fallback: number) => (allowed.includes(raw) ? raw : fallback)

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
/** 'YYYY-MM' → 'October 2026'. */
export const monthLabel = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1] ?? ''} ${ym.slice(0, 4)}`
/** Current IST month as YYYY-MM. */
export const thisMonth = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7)
