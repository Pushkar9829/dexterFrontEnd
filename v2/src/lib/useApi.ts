import { useCallback, useEffect, useRef, useState } from 'react'

/** Load data with loading / error state and a reload(). Ignores answers from superseded calls. */
export function useApi<T>(load: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const seq = useRef(0)
  const reload = useCallback(() => {
    const id = ++seq.current
    setLoading(true)
    setError(null)
    load()
      .then((d) => id === seq.current && setData(d))
      .catch((e: unknown) => id === seq.current && setError(e instanceof Error ? e.message : 'Could not load this'))
      .finally(() => id === seq.current && setLoading(false))
  }, deps) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(reload, [reload])
  return { data, loading, error, reload, setData }
}

export type Page<T> = { items: T[]; total: number; page: number; limit: number; pages: number }
