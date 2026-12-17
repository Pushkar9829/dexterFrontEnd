// Dynamic masters (admin-editable dropdown lists) — client side. Server: GET /masters (dd-be src/modules/masters).
//
//   const { options, loading } = useMasterOptions('closureReasons', { current: record.reason, fallback: CLOSURE_REASONS })
//   useMasterOptions('financeDocTypes', { filter: { field: 'lists', value: 'vendorKyc' } })   // one list of a shared master
//
// Values flagged meta.hideOnForm (admin: Masters › "Hide on forms") are not offered for new entries; pass
// includeHidden for list filters. A value filtered out or hidden but stored on the record (`current`) stays selectable.
//
// options = the ACTIVE values in the admin's order, plus `current` (the record's stored value) when it is no longer
// active — marked inactive and labelled "(inactive)" so an old record still shows and saves its value.
// One app-wide cache: keys requested in the same tick are fetched in ONE call (GET /masters?keys=a,b,c); a write through
// the Masters screen (or refreshMasters) reloads the key everywhere. Mock mode (no API): the fallback list.
// Works for the web panel and the mobile app (v2/src/mobile) alike. Wiring guide: dd-be docs/masters-design.md.
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { apiEnabled, get, patch, post } from '@/lib/api'
import { accessCan } from '@/lib/access'
import { masterAccess } from '@/lib/rbac'

export type MasterOption = { value: string; label: string; code: string; active: boolean; locked: boolean; sort?: number; parent?: string; description?: string; meta?: Record<string, unknown> }
export type MasterInfo = {
  key: string; title: string; section: string; module: string; description: string; codesLocked: boolean; lockedCodes: string[]
  allowInlineAdd: boolean; parentKey?: string; hasUsage: boolean; usage: { collection: string; field: string; label?: string }[]; fields: string[]
  counts?: { active: number; total: number }; options?: MasterOption[]
  /** shared master: meta[field] = the form lists a value is offered on (admin edits them on the Masters screen) */
  tags?: { field: string; title: string; options: { value: string; label: string }[] }
}
/** Per-list filter of a shared master: keeps values whose meta[field] is / contains `value`; untagged values apply to every list. */
export type MasterFilter = { field: string; value: string }
export function matchesMasterFilter(o: { meta?: Record<string, unknown> }, f?: MasterFilter): boolean {
  if (!f) return true
  const t = o.meta?.[f.field]
  if (t === undefined || t === null) return true
  return Array.isArray(t) ? t.includes(f.value) : t === f.value
}
/** meta.hideOnForm: not offered for new entries (a record that stores the value still shows it). */
export const hiddenOnForm = (o: { meta?: Record<string, unknown> }) => o.meta?.hideOnForm === true
/** What a dropdown renders. */
export type SelectOption = { value: string; label: string; inactive?: boolean; meta?: Record<string, unknown> }

const TTL = 5 * 60_000
type Entry = { info: MasterInfo; options: MasterOption[]; at: number }
const cache = new Map<string, Entry>()
const failed = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
const emit = () => {
  version++
  listeners.forEach((l) => l())
}

let queue = new Set<string>()
let timer: ReturnType<typeof setTimeout> | null = null
const inflight = new Set<string>()

function flush() {
  timer = null
  const keys = [...queue].filter((k) => !inflight.has(k))
  queue = new Set()
  if (!keys.length) return
  keys.forEach((k) => inflight.add(k))
  get<{ masters: MasterInfo[] }>('/masters', { keys: keys.join(',') })
    .then((r) => {
      const at = Date.now()
      for (const m of r.masters) cache.set(m.key, { info: m, options: m.options ?? [], at })
      for (const k of keys) if (!r.masters.some((m) => m.key === k)) failed.add(k)
    })
    .catch(() => keys.forEach((k) => failed.add(k)))
    .finally(() => {
      keys.forEach((k) => inflight.delete(k))
      emit()
    })
}

/** Ask for keys (batched per tick). Cached keys younger than the TTL are not fetched again. */
export function requestMasters(keys: string[], force = false) {
  if (!apiEnabled) return
  for (const k of keys) {
    const e = cache.get(k)
    if (!force && (e ? Date.now() - e.at < TTL : failed.has(k))) continue
    queue.add(k)
  }
  if (queue.size && !timer) timer = setTimeout(flush, 0)
}

/** Reload keys (all loaded keys when none given) — call after a write. */
export function refreshMasters(...keys: string[]) {
  const ks = keys.length ? keys : [...cache.keys()]
  ks.forEach((k) => failed.delete(k))
  requestMasters(ks, true)
}

function useVersion() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
  )
}

/** Cached master (info + all active options) or undefined while loading / in mock mode. */
export function useMaster(key: string): { info?: MasterInfo; options: MasterOption[]; loading: boolean } {
  useVersion()
  useEffect(() => requestMasters([key]), [key])
  const e = cache.get(key)
  return { info: e?.info, options: e?.options ?? [], loading: apiEnabled && !e && !failed.has(key) }
}

export type UseMasterOptions = {
  /** the record's stored value(s): kept in the list (marked inactive) when no longer active */
  current?: string | readonly string[] | null
  /** used until the master loads / when the API is off / when the key is unknown to the server (objects may carry meta: hideOnForm / tags) */
  fallback?: readonly (string | { value: string; label: string; meta?: Record<string, unknown> })[]
  /** dependent list: only options whose parent equals this (e.g. districts of a state) */
  parent?: string
  /** shared master: only the values offered on this list (meta tag, e.g. { field: 'lists', value: 'vendorKyc' }) */
  filter?: MasterFilter
  /**
   * Values flagged meta.hideOnForm are left out by default (forms: new entries). List filters and read-only views pass
   * true to see every active value. The record's stored value (`current`) is always kept.
   */
  includeHidden?: boolean
}

/** Options for a dropdown bound to a master key. */
export function useMasterOptions(key: string, opts: UseMasterOptions = {}): { options: SelectOption[]; loading: boolean; info?: MasterInfo } {
  const { info, options, loading } = useMaster(key)
  const cur = opts.current == null ? [] : typeof opts.current === 'string' ? [opts.current] : [...opts.current]
  const fbKey = opts.fallback ? JSON.stringify(opts.fallback) : ''
  const curKey = cur.join('\u0001')
  const fKey = opts.filter ? `${opts.filter.field}=${opts.filter.value}` : ''
  const out = useMemo(() => {
    const fromServer = !!info
    const keep = (o: { meta?: Record<string, unknown> }) => matchesMasterFilter(o, opts.filter) && (!!opts.includeHidden || !hiddenOnForm(o))
    let list: SelectOption[] = fromServer
      ? options.filter((o) => o.active && (opts.parent === undefined || (o.parent ?? '') === opts.parent) && keep(o)).map((o) => ({ value: o.value, label: o.label, meta: o.meta }))
      : (opts.fallback ?? []).map((f) => (typeof f === 'string' ? { value: f, label: f } : f)).filter(keep)
    for (const v of cur) {
      if (!v || list.some((o) => o.value === v)) continue
      // the record's value: still active but hidden / filtered out → shown with its label; deactivated → "(inactive)"
      const live = fromServer ? options.find((o) => o.value === v && o.active) : (opts.fallback ?? []).map((f) => (typeof f === 'string' ? { value: f, label: f } : f)).find((o) => o.value === v)
      list = [...list, live ? { value: v, label: live.label, meta: live.meta } : { value: v, label: `${v} (inactive)`, inactive: true }]
    }
    return list
  }, [info, options, opts.parent, fbKey, curKey, fKey, opts.includeHidden]) // eslint-disable-line react-hooks/exhaustive-deps
  return { options: out, loading: loading && !opts.fallback, info }
}

/** Label of a stored value (falls back to the value itself) — for read-only views and tables. */
export function useMasterLabel(key: string) {
  const { options } = useMaster(key)
  return useMemo(() => {
    const m = new Map(options.map((o) => [o.value, o.label]))
    return (v: string | undefined | null) => (v ? (m.get(v) ?? v) : '')
  }, [options])
}

// ── Rights (Super Admin decides: catalogue key system.categories; legacy = full Master Data access) ──
export const MASTERS_KEY = 'system.categories'
export const canViewMasters = () => accessCan(MASTERS_KEY, 'View', () => masterAccess() === 'full')
export const canAddMasterValue = () => accessCan(MASTERS_KEY, 'Create', () => masterAccess() === 'full')
export const canEditMasters = () => accessCan(MASTERS_KEY, 'Edit', () => masterAccess() === 'full')

// ── Writes (admin screen + inline add). Each write reloads the key everywhere. ──
export async function addMasterValue(key: string, body: { label: string; value?: string; parent?: string; description?: string; meta?: Record<string, unknown> }) {
  const r = await post<MasterOption>(`/masters/${key}`, body)
  refreshMasters(key)
  return r
}
export async function editMasterValue(key: string, code: string, body: Partial<{ label: string; description: string; parent: string; sort: number; active: boolean; meta: Record<string, unknown> }>) {
  const r = await patch<MasterOption>(`/masters/${key}/${encodeURIComponent(code)}`, body)
  refreshMasters(key)
  return r
}
export async function reorderMaster(key: string, codes: string[]) {
  const r = await post<{ options: MasterOption[] }>(`/masters/${key}/reorder`, { codes })
  refreshMasters(key)
  return r
}
export async function importMaster(key: string, rows: { label: string; value?: string; parent?: string; description?: string }[]) {
  const r = await post<{ added: number; skipped: number }>(`/masters/${key}/import`, { rows })
  refreshMasters(key)
  return r
}
export const masterUsage = (key: string, code: string) =>
  get<{ value: string; total: number; sources: { collection: string; field: string; label?: string; count: number }[] }>(`/masters/${key}/${encodeURIComponent(code)}/usage`)
/** Admin screen: registry + counts (no options). */
export const loadMasterSummary = () => get<{ sections: Record<string, string>; canEdit: boolean; masters: MasterInfo[] }>('/masters', { summary: 1 })
/** Admin screen: one key with inactive values. */
export const loadMasterAll = (key: string) => get<MasterInfo & { canEdit: boolean; options: MasterOption[] }>(`/masters/${key}`, { all: 1 })
