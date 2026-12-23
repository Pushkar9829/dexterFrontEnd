// Shared plumbing for all data modules when the backend API is enabled (VITE_API_URL).
// In mock mode (apiEnabled = false) none of this runs: the createStore seeds stay the source of truth.
import { onLiveChange } from '@/lib/live'
import { useEffect, useSyncExternalStore } from 'react'
import { apiEnabled, ApiError, get, isPendingApproval } from '@/lib/api'
import { toast } from '@/lib/toast'
import { ownPapersClosed } from '@/lib/access'

export { apiEnabled }

/** Rupees (frontend) → integer paise (backend). */
export const toPaise = (rupees: number | null | undefined) => Math.round((Number(rupees) || 0) * 100)
/** Integer paise (backend) → rupees (frontend). */
export const fromPaise = (paise: number | null | undefined) => (Number(paise) || 0) / 100

export type Page<T> = { items: T[]; page: number; limit: number; total: number; pages: number }

/** Fetch every page of a paginated list endpoint (backend caps limit at 200). Plain arrays pass through. */
export async function fetchAll<T>(
  path: string,
  query: Record<string, string | number | boolean | undefined | null> = {},
  maxPages = 25,
): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= maxPages; page++) {
    const r = await get<Page<T> | T[] | { items: T[] }>(path, { ...query, page, limit: 200 })
    if (Array.isArray(r)) return r
    out.push(...(r.items ?? []))
    if (!('pages' in r) || page >= (r.pages ?? 1)) break
  }
  return out
}

/** Human message for an API failure. */
export function errMsg(e: unknown): string {
  if (e instanceof ApiError) {
    const d = Array.isArray(e.details)
      ? (e.details as { path?: string; message?: string }[]).map((x) => (x?.path ? `${x.path}: ${x.message}` : x?.message)).filter(Boolean)
      : []
    const issues = (e.details as { issues?: unknown[] } | undefined)?.issues
    const iss = Array.isArray(issues)
      ? issues.map((x) => (typeof x === 'string' ? x : (x as { message?: string })?.message)).filter(Boolean)
      : []
    const extra = [...d, ...iss].slice(0, 3).join('; ')
    return (e.message || e.code) + (extra ? ` — ${extra}` : '')
  }
  if (e instanceof Error) return e.message
  return String(e)
}

/** Toast a backend error (and return the message). */
export function toastError(e: unknown, prefix?: string): string {
  // RBAC phase 6: a 202 "your approval is recorded — waiting for the next approver" is not a failure
  if (isPendingApproval(e)) {
    toast(e.message, 'info')
    return e.message
  }
  const m = errMsg(e)
  // 401 = not signed in / session ended: the sign-in screen handles it, so no error pop-up
  if (!(e instanceof ApiError && e.status === 401)) toast(prefix ? `${prefix}: ${m}` : m, 'error')
  return m
}

/**
 * Run an API mutation: toast on failure and re-throw so the caller can keep its form open.
 * Usage: `await apiCall(() => post(...))`.
 */
export async function apiCall<T>(fn: () => Promise<T>, prefix?: string): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    toastError(e, prefix)
    throw e
  }
}

export type LoadState = { loading: boolean; error: string | null; loaded: boolean }

/**
 * A hydration loader: runs `fn` once (deduped while in flight), tracks loading / error,
 * and is a no-op in mock mode. `fn` is expected to write the result into its store.
 */
export function createLoader(name: string, fn: () => Promise<void>) {
  let state: LoadState = { loading: false, error: null, loaded: !apiEnabled }
  let inflight: Promise<void> | null = null
  const listeners = new Set<() => void>()
  const set = (s: Partial<LoadState>) => {
    state = { ...state, ...s }
    listeners.forEach((l) => l())
  }
  const load = (force = false): Promise<void> => {
    if (!apiEnabled) return Promise.resolve()
    if (inflight) return inflight
    if (state.loaded && !force) return Promise.resolve()
    set({ loading: true, error: null })
    inflight = fn()
      .then(() => set({ loading: false, loaded: true, error: null }))
      .catch(async (e) => {
        // phone app: a box the person's role (or the member picked) does not include is simply empty, not an error
        if (e instanceof ApiError && e.status === 403 && (await ownPapersClosed()))
          return set({ loading: false, loaded: true, error: null })
        set({ loading: false, error: toastError(e, `Could not load ${name}`) })
      })
      .finally(() => {
        inflight = null
      })
    return inflight
  }
  const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l))
  // Real time: while a screen shows this store, re-read it quietly on any change; otherwise mark it stale so the next
  // screen that mounts it loads fresh data.
  if (apiEnabled)
    onLiveChange(() => {
      if (!state.loaded || inflight) return
      if (!listeners.size) {
        state = { ...state, loaded: false }
        return
      }
      inflight = fn()
        .catch(() => undefined)
        .finally(() => {
          inflight = null
        })
    })
  return {
    load,
    reload: () => load(true),
    getState: () => state,
    subscribe,
    /** Trigger the load on mount (API mode) and return the load state. */
    use(): LoadState {
      useEffect(() => {
        void load()
      }, [])
      return useSyncExternalStore(subscribe, () => state)
    },
  }
}

/** Mount-time loader for several loaders at once; returns combined state. */
export function useLoaders(...loaders: { use(): LoadState }[]): LoadState {
  const states = loaders.map((l) => l.use())
  return {
    loading: states.some((s) => s.loading),
    error: states.find((s) => s.error)?.error ?? null,
    loaded: states.every((s) => s.loaded),
  }
}
