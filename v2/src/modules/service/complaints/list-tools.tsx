// Small list controls for the complaints list and overview: dropdown multi-pick, column chooser, sortable
// header, date presets and the site link. Built from ~/ds pieces only (no new icons, tokens only).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useSites } from '@/data/network'
import { masterAccess, useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { daysAgo } from '../lib'

/* ----------------------------------------------------------------------------- popover */

export function Popover({ label, icon, active = false, width = 240, align = 'left', children }: { label: ReactNode; icon?: string; active?: boolean; width?: number; align?: 'left' | 'right'; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <Button variant={active ? 'secondary' : 'ghost'} size="sm" icon={icon} iconRight="chevronDown" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={active ? 'text-brand-700' : ''}>
        {label}
      </Button>
      {open ? (
        <div className={`absolute top-full z-30 mt-1 rounded-lg border border-line bg-paper p-2 shadow-lg ${align === 'right' ? 'right-0' : 'left-0'}`} style={{ width }}>
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------- multi-pick */

/** Comma list kept in one URL param. */
export const splitList = (v: string) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : [])
export const joinList = (xs: string[]) => [...new Set(xs)].join(',')

export function MultiPick({ allLabel, noun, options, value, onChange, width = 240 }: { allLabel: string; noun: string; options: { value: string; label?: string }[]; value: string[]; onChange: (next: string[]) => void; width?: number }) {
  const label = value.length === 0 ? allLabel : value.length === 1 ? (options.find((o) => o.value === value[0])?.label ?? value[0]) : `${value.length} ${noun}`
  const list: { value: string; label?: string }[] = [...options, ...value.filter((v) => !options.some((o) => o.value === v)).map((v) => ({ value: v }))]
  return (
    <Popover label={label} active={value.length > 0} width={width}>
      {() => (
        <div className="flex max-h-72 flex-col">
          <label className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px] hover:bg-sunken">
            <input type="checkbox" checked={value.length === 0} onChange={() => onChange([])} />
            {allLabel}
          </label>
          <div className="scrollbar-thin min-h-0 overflow-y-auto border-t border-line pt-1">
            {list.length ? (
              list.map((o) => (
                <label key={o.value} className="flex items-center gap-2 rounded px-2 py-1.5 text-[13px] hover:bg-sunken">
                  <input type="checkbox" checked={value.includes(o.value)} onChange={() => onChange(value.includes(o.value) ? value.filter((x) => x !== o.value) : [...value, o.value])} />
                  <span className="truncate">{o.label ?? o.value}</span>
                </label>
              ))
            ) : (
              <p className="px-2 py-1.5 text-xs text-muted">Nothing to choose yet.</p>
            )}
          </div>
        </div>
      )}
    </Popover>
  )
}

/* ---------------------------------------------------------------------- column chooser */

export type ColumnOption = { key: string; label: string; locked?: boolean }

const COLS_KEY = 'dexter.v2.complaints.columns'

/** Hidden column keys, remembered per browser (a viewer convenience; falls back to the defaults). */
export function useHiddenColumns(defaults: string[]): [string[], (next: string[]) => void] {
  const [hidden, setHidden] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(COLS_KEY)
      const parsed = raw ? JSON.parse(raw) : null
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : defaults
    } catch {
      return defaults
    }
  })
  const set = (next: string[]) => {
    setHidden(next)
    try {
      localStorage.setItem(COLS_KEY, JSON.stringify(next))
    } catch {
      /* storage blocked: keep for this visit only */
    }
  }
  return [hidden, set]
}

export function ColumnChooser({ columns, hidden, onChange, defaults }: { columns: ColumnOption[]; hidden: string[]; onChange: (next: string[]) => void; defaults: string[] }) {
  const shown = columns.filter((c) => !hidden.includes(c.key)).length
  return (
    <Popover label="Columns" icon="list" width={220} align="right">
      {() => (
        <div className="flex flex-col">
          {columns.map((c) => (
            <label key={c.key} className={`flex items-center gap-2 rounded px-2 py-1.5 text-[13px] ${c.locked ? 'text-muted' : 'hover:bg-sunken'}`}>
              <input
                type="checkbox"
                disabled={c.locked || (!hidden.includes(c.key) && shown <= 1)}
                checked={!hidden.includes(c.key)}
                onChange={() => onChange(hidden.includes(c.key) ? hidden.filter((k) => k !== c.key) : [...hidden, c.key])}
              />
              {c.label}
            </label>
          ))}
          <button type="button" className="mt-1 rounded border-t border-line px-2 pt-2 text-left text-xs font-medium text-brand-700 hover:underline" onClick={() => onChange(defaults)}>
            Reset columns
          </button>
        </div>
      )}
    </Popover>
  )
}

/* ---------------------------------------------------------------------- sortable header */

/** `sort` is the URL value: "field" ascending, "-field" descending. Clicking cycles ascending → descending. */
export function SortHeader({ label, field, sort, onSort }: { label: string; field: string; sort: string; onSort: (next: string) => void }) {
  const active = sort === field || sort === `-${field}`
  const desc = sort === `-${field}`
  return (
    <button
      type="button"
      className="-mx-1 inline-flex items-center gap-1 rounded px-1 font-semibold hover:bg-brand-100"
      aria-label={`Sort by ${label.toLowerCase()}`}
      aria-sort={active ? (desc ? 'descending' : 'ascending') : undefined}
      onClick={() => onSort(active && !desc ? `-${field}` : field)}
    >
      {label}
      <Icon name={active ? 'chevronDown' : 'chevronsUpDown'} size={12} className={active ? (desc ? '' : 'rotate-180') : 'opacity-50'} />
    </button>
  )
}

/* ------------------------------------------------------------------------- date presets */

/** Same presets as the current app (filters.ts RANGE_PRESETS, live mode). */
export function rangePresets() {
  return [
    { key: 'today', label: 'Today', from: daysAgo(0), to: daysAgo(0) },
    { key: '3d', label: 'Last 3 days', from: daysAgo(2), to: daysAgo(0) },
    { key: '7d', label: 'Last 7 days', from: daysAgo(6), to: daysAgo(0) },
    { key: 'prior7', label: 'Prior 7 days', from: daysAgo(13), to: daysAgo(7) },
    { key: '30d', label: 'Last 30 days', from: daysAgo(29), to: daysAgo(0) },
  ]
}

export function DatePresets({ from, to, onPick, allowAny = true }: { from: string; to: string; onPick: (r: { from: string; to: string }) => void; allowAny?: boolean }) {
  const presets = rangePresets()
  const current = !from && !to ? 'any' : (presets.find((p) => p.from === from && p.to === to)?.key ?? 'custom')
  return (
    <Select
      className="w-36"
      value={current}
      aria-label="Date range"
      onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
        const v = e.target.value
        if (v === 'any') onPick({ from: '', to: '' })
        const p = presets.find((x) => x.key === v)
        if (p) onPick({ from: p.from, to: p.to })
      }}
    >
      {allowAny ? <option value="any">Any date</option> : null}
      {presets.map((p) => (
        <option key={p.key} value={p.key}>
          {p.label}
        </option>
      ))}
      {current === 'custom' ? <option value="custom">Custom range</option> : null}
    </Select>
  )
}

/* ---------------------------------------------------------------------------- sites */

/** Site Master lookup by ATM ID (the shell loads the site list after sign-in). */
export function useSiteLookup() {
  const { sites } = useSites()
  const role = useRole()
  const byAtm = new Map(sites.map((s) => [s.atmId.toLowerCase(), s]))
  const projects = [...new Set(sites.map((s) => s.projectId).filter(Boolean))].sort()
  return {
    site: (atmId?: string) => (atmId ? byAtm.get(atmId.toLowerCase()) : undefined),
    canOpen: masterAccess(role) !== 'none',
    projects,
    allStates: [...new Set(sites.map((s) => s.state).filter(Boolean))],
  }
}

/** ATM ID linking to the site record when the role may open Master Data (same rule as the current app's SiteRef). */
export function AtmLink({ atmId, siteId, canOpen }: { atmId: string; siteId?: string; canOpen: boolean }) {
  const { isReport } = useReportMode()
  if (!siteId || !canOpen) return <span className="text-ink tabular-nums">{atmId}</span>
  return (
    <Link to={`/master-data/sites/${encodeURIComponent(siteId)}${isReport ? '?source=report' : ''}`} className="text-brand-700 tabular-nums hover:underline" onClick={(e) => e.stopPropagation()}>
      {atmId}
    </Link>
  )
}
