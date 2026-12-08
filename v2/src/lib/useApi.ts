import { useCallback, useEffect, useRef, useState } from 'react'
import { onLiveChange } from '@/lib/live'

/**
 * Load data with loading / error state and a reload(). Ignores answers from superseded calls.
 * Real time: re-reads quietly (no spinner) whenever any user changes data (live stream) or the tab comes back into
 * view; the data object is only replaced when the answer actually differs, so open forms are not disturbed.
 * Pass `{ live: false }` for one-shot loads (e.g. a draft being edited).
 */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = [], opts: { live?: boolean } = {}) {
  const [data, setDataState] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const last = useRef<string | null>(null)
  const setData: typeof setDataState = useCallback((v) => {
    last.current = null
    setDataState(v)
  }, [])
  const run = useCallback((quiet: boolean) => {
    const id = ++seq.current
    if (!quiet) {
      setLoading(true)
      setError(null)
    }
    load()
      .then((d) => {
        if (id !== seq.current) return
        const json = safeJson(d)
        if (quiet && json !== null && json === last.current) return
        last.current = json
        setDataState(d)
        if (quiet) setError(null)
      })
      .catch((e: unknown) => id === seq.current && !quiet && setError(e instanceof Error ? e.message : 'Could not load this'))
      .finally(() => id === seq.current && setLoading(false))
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  const reload = useCallback(() => run(false), [run])
  useEffect(reload, [reload])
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
