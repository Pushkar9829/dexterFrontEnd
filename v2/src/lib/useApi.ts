import { useCallback, useEffect, useRef, useState } from 'react'
import { onLiveChange } from '@/lib/live'

/**
 * Load data with loading / error state and a reload(). Ignores answers from superseded calls.
 * Real time: re-reads quietly (no spinner) whenever any user changes data (live stream) or the tab comes back into
 * view; the data object is only replaced when the answer actually differs, so open forms are not disturbed.
 * A live change never cancels a request already on its way (21.12.2026): that answer is shown first, then the data is
 * re-read once for everything that changed meanwhile. Otherwise steady activity by others keeps a page loading forever.
 * Pass `{ live: false }` for one-shot loads (e.g. a draft being edited).
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = [], opts: { live?: boolean } = {}) {
  const [data, setDataState] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const last = useRef<string | null>(null)
  const busy = useRef(false) // the newest request has not answered yet
  const again = useRef(false) // something changed since it was sent: re-read once it has answered
  const outdated = useRef(false) // the page set newer data itself: do not put this request's answer over it
  const setData: typeof setDataState = useCallback((v) => {
    last.current = null
    if (busy.current) outdated.current = again.current = true
    setDataState(v)
  }, [])
  const run = useCallback((quiet: boolean) => {
    if (quiet && busy.current) {
      again.current = true
      return
    }
    const id = ++seq.current
    busy.current = true
    again.current = outdated.current = false
    if (!quiet) {
      setLoading(true)
      setError(null)
    }
    load()
      .then((d) => {
        if (id !== seq.current) return
        if (quiet) setError(null)
        if (outdated.current) return
        const json = safeJson(d)
        if (quiet && json !== null && json === last.current) return
        last.current = json
        setDataState(d)
      })
      .catch((e: unknown) => id === seq.current && !quiet && setError(e instanceof Error ? e.message : 'Could not load this'))
      .finally(() => {
        if (id !== seq.current) return
        busy.current = false
        setLoading(false)
        if (again.current) run(true)
      })
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => run(false), [run])
  useEffect(() => {
    reload()
    // left the page, or other inputs: drop the answer still on its way
    return () => {
      seq.current++
      busy.current = again.current = false
    }
  }, [reload])
  const live = opts.live !== false
  useEffect(() => (live ? onLiveChange(() => run(true)) : undefined), [run, live])
  return { data, loading, error, reload, setData }
}

function safeJson(v: unknown): string | null {
  try {
    return JSON.stringify(v)
  } catch {
    return null
  }
}

export type Page<T> = { items: T[]; total: number; page: number; limit: number; pages: number }
