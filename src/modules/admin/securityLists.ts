// Data for the Identity & Access screens (21.12.2026). Each screen reads only its own list, one page at a time: the server
// applies the view, filters, dates and search, so nothing is cut off at the latest 200 rows. Without an API (demo mode) the
// shared store is used and the lists filter in the browser, as before.
import { useEffect } from 'react'
import { apiEnabled, get } from '@/lib/api'
import {
  loadPolicy,
  policyStore,
  toAccount,
  toAlert,
  toAudit,
  toDevice,
  toLogin,
  toSession,
  useSecurity,
  type ActiveSession,
  type Device,
  type LoginEvent,
  type SecurityAccount,
  type SecurityAlert,
  type SecurityAuditEvent,
  type SecurityState,
} from '@/data/security'
import { useApi } from '@/lib/useApi'
import { usePageSize, useUrlFilters } from '@/lib/listState'

type Query = Record<string, string | number | boolean | undefined>
type Answer = {
  items: unknown[]
  total: number
  page: number
  pages: number
  counts?: Record<string, number>
  options?: Record<string, string[]>
}
/** What a list needs to know when the server does the filtering (see ClientList `server`). */
export type ServerList<T> = { total: number; counts?: Record<string, number>; fetchAll: () => Promise<T[]> }

const EXPORT_MAX = 20_000
async function everyPage<T>(path: string, query: Query, map: (x: never, i: number) => T, max = EXPORT_MAX): Promise<T[]> {
  const out: unknown[] = []
  for (let page = 1; ; page++) {
    const r = await get<Answer>(path, { ...query, page, limit: 200 })
    out.push(...r.items)
    if (page >= r.pages || !r.items.length || out.length >= max) break
  }
  return out.map((x, i) => map(x as never, i))
}

type Spec<T> = {
  path: string
  slice: keyof SecurityState
  map: (x: never, i: number) => T
  /** View chips; the first one is the default. */
  views?: string[]
  /** URL filter key → server parameter. */
  filters: Record<string, string>
  query?: Query
  sort?: string
  /** false = a screen of the network, which cannot read Dexter's security policy. */
  policy?: boolean
}

/** Security policy facts shown on these screens (idle time, device rules, alert recipients …). */
export function usePolicyLoad(wanted = true) {
  useEffect(() => {
    if (apiEnabled && wanted) void loadPolicy().catch(() => undefined)
  }, [wanted])
}

export function useList<T>(s: Spec<T>) {
  usePolicyLoad(s.policy)
  const local = useSecurity()[s.slice] as unknown as T[]
  const { values, page, update } = useUrlFilters(['q', 'tab', 'from', 'to', ...Object.keys(s.filters)])
  const [limit] = usePageSize(25)
  const query: Query = {
    ...s.query,
    ...(s.views ? { view: s.views.includes(values.tab!) ? values.tab : s.views[0] } : {}),
    ...Object.fromEntries(Object.entries(s.filters).map(([k, param]) => [param, values[k] || undefined])),
    q: values.q || undefined,
    // the date boxes are IST days
    from: values.from ? new Date(`${values.from}T00:00:00+05:30`).toISOString() : undefined,
    to: values.to ? new Date(`${values.to}T23:59:59.999+05:30`).toISOString() : undefined,
    sort: s.sort,
  }
  const r = useApi(
    () => (apiEnabled ? get<Answer>(s.path, { ...query, page, limit, counts: true }) : Promise.resolve(null)),
    [s.path, JSON.stringify(query), page, limit],
  )
  // the last row of the last page was handled: go back to a page that exists
  // (only on the answer for this page: while it loads, r.data is still the previous list)
  const pages = r.data?.pages ?? 1
  const answered = r.data?.page === page && !r.loading
  useEffect(() => {
    if (answered && page > pages) update({ page: Math.max(1, pages) }, { replace: true })
  }, [answered, page, pages]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!apiEnabled)
    return { rows: local, loading: false, error: null, reload: () => undefined, options: {} as Record<string, string[]>, server: undefined }
  const server: ServerList<T> = { total: r.data?.total ?? 0, counts: r.data?.counts, fetchAll: () => everyPage(s.path, query, s.map) }
  return {
    rows: r.data ? r.data.items.map((x, i) => s.map(x as never, i)) : null,
    loading: r.loading,
    error: r.error,
    reload: r.reload,
    options: r.data?.options ?? {},
    server,
  }
}

const sessionRow = (x: never) => toSession(x, policyStore.get().sessionIdleMinutes)
export const useAccountsList = () =>
  useList<SecurityAccount>({
    path: '/users',
    slice: 'accounts',
    map: toAccount,
    views: ['all', 'locked', 'blocked', 'nomfa', 'mfa'],
    filters: { role: 'role', status: 'status', org: 'org' },
  })
export const useDevicesList = () =>
  useList<Device>({
    path: '/security/devices',
    slice: 'devices',
    map: toDevice,
    views: ['all', 'pending', 'rooted'],
    filters: { platform: 'platform', status: 'status', att: 'attestation' },
  })
export const useSessionsList = () =>
  useList<ActiveSession>({
    path: '/security/sessions',
    slice: 'sessions',
    map: sessionRow,
    views: ['live', 'idle', 'ended', 'all'],
    filters: { role: 'role' },
    sort: '-lastSeenAt',
  })
export const useLoginsList = () =>
  useList<LoginEvent>({
    path: '/security/login-events',
    slice: 'logins',
    map: toLogin,
    views: ['all', 'ok', 'failed', 'blocked'],
    filters: { status: 'status', user: 'name' },
    sort: '-at',
  })
export const useAlertsList = () =>
  useList<SecurityAlert>({
    path: '/security/alerts',
    slice: 'alerts',
    map: toAlert,
    views: ['open', 'ack', 'resolved', 'all'],
    filters: { kind: 'kind', sev: 'severity' },
    sort: '-at',
  })
export function useAuditList() {
  const list = useList<SecurityAuditEvent>({
    path: '/audit',
    slice: 'audit',
    map: toAudit,
    filters: { action: 'action', actor: 'byName', org: 'org' },
    query: { category: 'security' },
    sort: '-at',
  })
  const f = useApi(
    () =>
      apiEnabled
        ? get<{ people: string[]; actions?: string[]; orgs?: string[] }>('/audit/filters', { category: 'security' })
        : Promise.resolve(null),
    [],
    { live: false },
  )
  const uniq = (xs: string[]) => [...new Set(xs)].sort()
  const rows = list.rows ?? []
  return {
    ...list,
    actions: f.data?.actions ?? uniq(rows.map((r) => r.action)),
    people: f.data?.people ?? uniq(rows.map((r) => r.actor)),
    orgs: f.data?.orgs ?? [],
  }
}

type ApiUser = { userId: string; employeeId?: string; franchiseId?: string }
/** One user's record: the account and everything tied to it (all of it, not the latest 200 rows of everybody). */
export function useAccountRecord(id: string) {
  usePolicyLoad()
  const store = useSecurity()
  const own = <T>(path: string, query: Query, map: (x: never, i: number) => T) =>
    apiEnabled ? everyPage(path, query, map) : Promise.resolve([] as T[])
  const user = useApi(() => (apiEnabled ? get<ApiUser>(`/users/${encodeURIComponent(id)}`) : Promise.resolve(null)), [id])
  const devices = useApi(() => own('/security/devices', { userId: id }, toDevice), [id])
  const sessions = useApi(() => own('/security/sessions', { userId: id, sort: '-lastSeenAt' }, sessionRow), [id])
  const logins = useApi(() => own('/security/login-events', { userId: id, sort: '-at' }, toLogin), [id])
  const events = useApi(() => own('/audit', { category: 'security', ref: id, sort: '-at' }, toAudit), [id])
  const parts = [user, devices, sessions, logins, events]
  const reload = () => parts.forEach((p) => p.reload())
  if (!apiEnabled)
    return {
      acc: store.accounts.find((a) => a.id === id),
      extra: null,
      loading: false,
      error: null,
      partError: null,
      reload,
      devices: store.devices.filter((d) => d.accountId === id),
      sessions: store.sessions.filter((s) => s.accountId === id),
      logins: store.logins.filter((l) => l.accountId === id),
      events: store.audit.filter((e) => e.target.split(' ').includes(id)),
    }
  return {
    acc: user.data ? toAccount(user.data as never) : undefined,
    extra: user.data,
    loading: user.loading,
    error: user.error,
    partError: [devices, sessions, logins, events].find((p) => p.error)?.error ?? null,
    reload,
    devices: devices.data ?? [],
    sessions: sessions.data ?? [],
    logins: logins.data ?? [],
    events: events.data ?? [],
  }
}
