// 21.12.2026: long lists (notifications, email log, workflow audit) are searched, filtered and paged by the server, so
// every record is reachable. Before, only the newest 200 were loaded and searched.
import { useEffect, useState } from 'react'
import { apiEnabled, get } from '@/lib/api'
import { useApi, type Page } from '@/lib/useApi'

export type ListQuery = Record<string, string | number | boolean | undefined>
const clean = (q: ListQuery) => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== '' && v !== 'all'))

/** The value once typing has paused. */
function useSettled(v: string, ms = 300) {
  const [s, set] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => set(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return s
}

/**
 * One page of a server list (API mode; idle without a server). `fixed` always applies (e.g. the audit category);
 * `filters` are the user's own ('all' / empty = off). `total` counts the filtered rows, `all` everything.
 */
export function useServerList<A, T>(
  path: string,
  o: { search: string; filters: ListQuery; fixed?: ListQuery; map: (a: A) => T; initial?: number },
) {
  const q = useSettled(o.search.trim())
  const query = clean({ ...o.fixed, ...o.filters, q })
  const key = JSON.stringify(query)
  const filtered = Object.keys(clean({ ...o.filters, q })).length > 0
  // the page belongs to one set of filters: a new filter starts on page 1
  const [at, setAt] = useState({ key, page: 1 })
  const [pageSize, setPageSize] = useState(o.initial ?? 10)
  const page = at.key === key ? at.page : 1
  useEffect(() => setAt((p) => (p.key === key ? p : { key, page: 1 })), [key])
  const res = useApi<Page<A> | null>(
    () => (apiEnabled ? get<Page<A>>(path, { ...query, page, limit: pageSize }) : Promise.resolve(null)),
    [key, page, pageSize],
  )
  const everything = useApi<number | null>(
    () => (apiEnabled && filtered ? get<Page<A>>(path, { ...clean(o.fixed ?? {}), limit: 1 }).then((r) => r.total) : Promise.resolve(null)),
    [filtered],
  )
  const total = res.data?.total ?? 0
  const pages = Math.max(1, res.data?.pages ?? 1)
  // rows left the view (e.g. marked read under "Unread"): go back to the last page that exists
  useEffect(() => {
    if (!res.loading && page > pages) setAt({ key, page: pages })
  }, [res.loading, page, pages, key])
  return {
    rows: (res.data?.items ?? []).map(o.map),
    total,
    all: filtered ? (everything.data ?? total) : total,
    loading: res.loading,
    error: res.error,
    reload: res.reload,
    query,
    pg: { page, pageSize, setPage: (p: number) => setAt({ key, page: p }), setPageSize },
    /** Every row of the current view, for the CSV export. */
    fetchAll: async () => {
      const first = await get<Page<A>>(path, { ...query, page: 1, limit: 200 })
      const out = [...first.items]
      for (let p = 2; p <= first.pages; p += 3) {
        const group = [p, p + 1, p + 2].filter((n) => n <= first.pages)
        for (const r of await Promise.all(group.map((n) => get<Page<A>>(path, { ...query, page: n, limit: 200 })))) out.push(...r.items)
      }
      return out.map(o.map)
    },
  }
}
