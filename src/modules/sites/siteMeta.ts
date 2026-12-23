// Master Data UI state on the server (/site-meta): Admin custom site fields + hidden columns (org-wide), custom field
// values per site, Task-department reminders, the "stuck" threshold and per-user form drafts.
// API mode: every change is awaited; the current app's stores (siteMasterStore / hubStore) are only updated from the
// server's answer, so both apps keep reading the same shape. Without an API (local demo) the old browser-only stores
// are used unchanged.
import { isNetworkLogin } from '@/lib/auth'
import { useEffect, useRef, useState } from 'react'
import { ApiError, apiEnabled, del, get, post, put } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { siteMasterStore, type CustomColumn } from './masterdata/sites/siteData'
import {
  addReminders,
  clearDraft as clearLocalDraft,
  getDraft as getLocalDraft,
  hubStore,
  saveDraft as saveLocalDraft,
  setStuckDays,
  type Reminder,
} from './masterdata/hub/hubStore'
import type { Department } from '@/data/network'
import { errMsg } from '@/lib/helpers'

export type Outcome<T = undefined> = { ok: true; data?: T } | { ok: false; error: string }
const enc = encodeURIComponent
const iso = (v: unknown) => (v ? new Date(String(v)).toISOString() : '')

type ApiColumn = { key: string; label: string; createdOn: string; createdBy: string }
type ApiMeta = { custom: ApiColumn[]; hidden: string[]; stuckDays: number; values: Record<string, Record<string, string>> }
const toColumns = (xs: ApiColumn[]): CustomColumn[] =>
  xs.map((c) => ({ key: c.key, label: c.label, createdOn: iso(c.createdOn), createdBy: c.createdBy }))

// ── Custom fields, column prefs, values, stuck days ───────────────────
let inflight: Promise<void> | null = null
/** GET /site-meta → siteMasterStore (custom, hidden, values) + hubStore.stuckDays. Concurrent calls share one request. */
export function loadSiteMeta(): Promise<void> {
  if (!apiEnabled || isNetworkLogin()) return Promise.resolve() // Dexter's own fields and notes
  inflight ??= get<ApiMeta>('/site-meta')
    .then((m) => {
      siteMasterStore.set((s) => ({ ...s, custom: toColumns(m.custom), hidden: m.hidden, values: m.values ?? {} }))
      hubStore.set((s) => ({ ...s, stuckDays: m.stuckDays }))
    })
    .finally(() => {
      inflight = null
    })
  return inflight
}

/** Load the server copy once per mount (API mode). Returns the load error, if any, so the screen can say so. */
export function useSiteMetaLoad() {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(apiEnabled)
  useEffect(() => {
    if (!apiEnabled) return
    let live = true
    loadSiteMeta()
      .then(() => live && setError(null))
      .catch((e: unknown) => live && setError(errMsg(e, 'Could not load custom fields')))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [])
  return { error, loading }
}

/** Admin column manager: PUT /site-meta/columns (org-wide). Send the full custom list and/or the full hidden list. */
export async function saveColumns(next: { custom?: CustomColumn[]; hidden?: string[] }): Promise<Outcome> {
  if (!apiEnabled) {
    siteMasterStore.set((s) => ({ ...s, ...(next.custom ? { custom: next.custom } : {}), ...(next.hidden ? { hidden: next.hidden } : {}) }))
    return { ok: true }
  }
  try {
    const out = await put<{ custom: ApiColumn[]; hidden: string[] }>('/site-meta/columns', {
      ...(next.custom ? { custom: next.custom.map((c) => ({ key: c.key, label: c.label })) } : {}),
      ...(next.hidden ? { hidden: next.hidden } : {}),
    })
    siteMasterStore.set((s) => ({ ...s, custom: toColumns(out.custom), hidden: out.hidden }))
    return { ok: true }
  } catch (e) {
    return { ok: false, error: errMsg(e) }
  }
}

/** Custom field values of one site: PUT /site-meta/values/:siteId (empty string clears a value). */
export async function saveCustomValues(siteId: string, values: Record<string, string>): Promise<Outcome> {
  if (!apiEnabled) {
    siteMasterStore.set((s) => ({ ...s, values: { ...s.values, [siteId]: values } }))
    return { ok: true }
  }
  try {
    const out = await put<{ siteId: string; values: Record<string, string> }>(`/site-meta/values/${enc(siteId)}`, { values })
    siteMasterStore.set((s) => ({ ...s, values: { ...s.values, [siteId]: out.values } }))
    return { ok: true }
  } catch (e) {
    return { ok: false, error: errMsg(e) }
  }
}

/** Overview "stuck in one stage" threshold: PUT /site-meta/stuck-days (org-wide). */
export async function saveStuckDays(days: number): Promise<Outcome> {
  if (!apiEnabled) {
    setStuckDays(days)
    return { ok: true }
  }
  try {
    const out = await put<{ stuckDays: number }>('/site-meta/stuck-days', { days })
    hubStore.set((s) => ({ ...s, stuckDays: out.stuckDays }))
    return { ok: true }
  } catch (e) {
    return { ok: false, error: errMsg(e) }
  }
}

// ── Reminders ─────────────────────────────────────────────────────────
/** `notified`: API mode only — true when the recipient (picked user, or the one active user named "to") got an in-app notification. */
export type SentReminder = Reminder & { notified?: boolean; toUserId?: string; importKey?: string }
type ApiReminder = Omit<Reminder, 'id' | 'at'> & {
  reminderId: string
  at: string
  notified?: boolean
  toUserId?: string
  importKey?: string
}
const toReminder = (r: ApiReminder): SentReminder => ({
  id: r.reminderId,
  at: iso(r.at),
  from: r.from,
  sentBy: r.sentBy,
  to: r.to,
  siteId: r.siteId,
  dept: r.dept,
  work: r.work,
  pendingDays: r.pendingDays,
  notified: !!r.notified,
  toUserId: r.toUserId,
  importKey: r.importKey,
})

/** GET /site-meta/reminders → hubStore.reminders. */
export async function loadReminders() {
  if (!apiEnabled) return
  const out = await get<{ items: ApiReminder[] }>('/site-meta/reminders')
  hubStore.set((s) => ({ ...s, reminders: out.items.map(toReminder) }))
}

export type ReminderInput = {
  to: string
  siteId: string
  dept: Department
  work: string
  pendingDays: number
  /** The picked recipient (API mode). The server checks the user exists and is Active (400 otherwise) and notifies them. */
  toUserId?: string
  /** One-time import of a browser-only reminder (its local id): recorded only, never notifies; skipped when already stored. */
  importKey?: string
  /** Import only: when it was originally sent. */
  at?: string
}
export type SendResult = { count: number; notified: number; skipped: string[] }
/** POST /site-meta/reminders (≤ 500 per call), then the list is re-read. Resolves how many were recorded, notified in-app and skipped (imports). */
export async function sendReminders(items: ReminderInput[]): Promise<Outcome<SendResult>> {
  if (!apiEnabled)
    return {
      ok: true,
      data: {
        count: addReminders(items.map(({ to, siteId, dept, work, pendingDays }) => ({ to, siteId, dept, work, pendingDays }))),
        notified: 0,
        skipped: [],
      },
    }
  try {
    const total: SendResult = { count: 0, notified: 0, skipped: [] }
    for (let i = 0; i < items.length; i += 500) {
      const r = await post<{ count: number; notified: number; skipped?: string[] }>('/site-meta/reminders', {
        items: items.slice(i, i + 500),
      })
      total.count += r.count
      total.notified += r.notified ?? 0
      total.skipped.push(...(r.skipped ?? []))
    }
    await loadReminders().catch(() => undefined)
    return { ok: true, data: total }
  } catch (e) {
    await loadReminders().catch(() => undefined)
    return { ok: false, error: errMsg(e) }
  }
}

// ── Reminder recipients (GET /users, Users › View) ────────────────────
export type Recipient = { userId: string; name: string; role: string; email?: string; employeeId?: string }
/**
 * Active users a reminder can be sent to. `canList` is false without a backend or when the server refuses the user
 * list for this role (403): the screen then falls back to the typed name, which the server matches exactly.
 */
export function useRecipients() {
  const [state, setState] = useState<{ users: Recipient[]; loading: boolean; canList: boolean; error: string | null }>({
    users: [],
    loading: apiEnabled,
    canList: apiEnabled,
    error: null,
  })
  useEffect(() => {
    if (!apiEnabled) return
    let live = true
    fetchAll<Recipient & { status?: string }>('/users', { status: 'Active', sort: 'name' }, 10)
      // Franchisees can't use the staff portal, so a Master Data reminder to them would reach no one.
      .then(
        (xs) =>
          live &&
          setState({
            users: xs
              .filter((u) => u.role !== 'Franchisee')
              .map((u) => ({ userId: u.userId, name: u.name, role: u.role, email: u.email, employeeId: u.employeeId })),
            loading: false,
            canList: true,
            error: null,
          }),
      )
      .catch(
        (e: unknown) =>
          live &&
          setState({
            users: [],
            loading: false,
            canList: false,
            error: e instanceof ApiError && e.status === 403 ? null : errMsg(e, 'Could not load users'),
          }),
      )
    return () => {
      live = false
    }
  }, [])
  return state
}
/** The one user whose name is exactly `name` (case-insensitive), as the server's fallback does; undefined when none / several. */
export function uniqueByName(users: Recipient[], name: string): Recipient | undefined {
  const n = name.trim().toLowerCase()
  const hits = users.filter((u) => u.name.trim().toLowerCase() === n)
  return hits.length === 1 ? hits[0] : undefined
}

// ── Drafts (per user on the server) ───────────────────────────────────
/** Synchronous first value for a form: the browser draft in local demo mode; API mode restores via useDraftRestore. */
export const getDraft = (key: string): Record<string, string> | undefined => (apiEnabled ? undefined : getLocalDraft(key))

/** Save my draft: PUT /site-meta/drafts/:key (account numbers are never kept — the server strips them too). */
export async function saveDraft(key: string, data: Record<string, string>): Promise<Outcome> {
  if (!apiEnabled) {
    saveLocalDraft(key, data)
    return { ok: true }
  }
  try {
    await put(`/site-meta/drafts/${enc(key)}`, { data })
    return { ok: true }
  } catch (e) {
    return { ok: false, error: errMsg(e, 'Could not save the draft. Try again.') }
  }
}

/** Remove my draft after a successful submit. Never throws (a leftover draft is harmless). */
export async function clearDraft(key: string): Promise<void> {
  if (!apiEnabled) return clearLocalDraft(key)
  await del(`/site-meta/drafts/${enc(key)}`).catch(() => undefined)
}

/** API mode: fetch my saved draft for `key` once and hand it to `apply` (skipped when `enabled` is false). */
export function useDraftRestore(key: string, enabled: boolean, apply: (data: Record<string, string>) => void) {
  const cb = useRef(apply)
  useEffect(() => {
    cb.current = apply
  })
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    if (!apiEnabled || !enabled) return
    let live = true
    get<{ draft: { data: Record<string, string> } | null }>(`/site-meta/drafts/${enc(key)}`)
      .then((r) => {
        if (live && r.draft && Object.keys(r.draft.data).length) {
          cb.current(r.draft.data)
          setRestored(true)
        }
      })
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [key, enabled])
  return restored
}
