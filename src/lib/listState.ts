// List-page helpers copied from MealJi Admin (OrdersLib.useUrlFilters, hooks/useDebouncedSearch, hooks/usePageSize):
// filters, page and rows-per-page live in the URL so back/forward and shared links keep the view.
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

export const PAGE_SIZES = [10, 25, 50, 100]

const setOrDelete = (q: URLSearchParams, key: string, value: string | undefined) => (value ? q.set(key, value) : q.delete(key))

export function useUrlFilters<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams()
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) || ''])) as Record<K, string>
  const page = Math.max(1, Number(params.get('page') || 1))

  function update(next: Partial<Record<K | 'page', string | number>>, { replace = false } = {}) {
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) if (k !== 'page') setOrDelete(q, k, v == null ? '' : String(v))
        const p = Number(next.page ?? 1)
        setOrDelete(q, 'page', p > 1 ? String(p) : '')
        return q
      },
      { replace },
    )
  }
  function clear() {
    setParams((prev) => {
      const q = new URLSearchParams(prev)
      for (const k of [...keys, 'page']) q.delete(k)
      return q
    })
  }
  return { values, page, params, update, clear }
}

/** Search box whose committed value lives in the URL; commits after a short pause. */
export function useDebouncedSearch(urlValue: string, commit: (text: string) => void, delay = 350) {
  const [draft, setDraft] = useState(urlValue)
  const [seen, setSeen] = useState(urlValue)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  if (urlValue !== seen) {
    setSeen(urlValue)
    setDraft(urlValue)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  function onChange(value: string) {
    setDraft(value)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const text = value.trim()
      setSeen(text)
      commit(text)
    }, delay)
  }
  function reset() {
    clearTimeout(timer.current)
    setDraft('')
    setSeen('')
  }
  return { draft, onChange, reset }
}

/** Rows per page kept in the URL as `limit` (left out when it is the default). */
export function usePageSize(fallback: number): [number, (n: number) => void] {
  const [params, setParams] = useSearchParams()
  const asked = Number(params.get('limit'))
  const limit = PAGE_SIZES.includes(asked) ? asked : fallback
  function setLimit(next: number) {
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (next === fallback) q.delete('limit')
        else q.set('limit', String(next))
        q.delete('page')
        return q
      },
      { replace: true },
    )
  }
  return [limit, setLimit]
}
