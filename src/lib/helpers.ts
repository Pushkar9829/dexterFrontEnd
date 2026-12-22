/** A page opened from Reports keeps `source=report` on its links, so the next page stays view-only. */
export const withReport = (to: string, isReport: boolean) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)

/** Address of a site in the Site Master. */
export const siteLink = (id: string) => `/projects/site-master/${encodeURIComponent(id)}`

/** Any stored value as text; empty → undefined. */
export const textOrNone = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : String(v))

/** Badge colour of a priority or severity. */
export const PRIORITY_TONE: Record<string, string> = { Critical: 'danger', High: 'warning', Medium: 'info', Low: 'neutral' }

/** This moment as "2026-11-05T14:20", for a date-and-time box. */
export const localNow = () => {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

/** Text to show for a failed call. */
export const errMsg = (e: unknown, fallback = 'Something went wrong') => (e instanceof Error && e.message ? e.message : fallback)

/** onChange for a select or text box that only needs the new value. */
export const onSelect = (fn: (v: string) => void) => (e: { target: { value: string } }) => fn(e.target.value)

/** Repeatable pseudo-random numbers (0–1) for the demo data: the same seed gives the same list. */
export function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 9301 + 49297) % 233280
    return s / 233280
  }
}

/** Run `fn` over all items, at most `n` at a time; results keep the order of the items. */
export async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let i = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++
        out[k] = await fn(items[k])
      }
    }),
  )
  return out
}

/** Percentile of a list of numbers (p = 0–1), interpolated. */
export const percentile = (xs: number[], p: number) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const i = (s.length - 1) * p
  const lo = Math.floor(i)
  const hi = Math.ceil(i)
  return s[lo] + (s[hi] - s[lo]) * (i - lo)
}

/** Financial year of a `YYYY-MM` month: "2026-11" → "2026-27". */
export const fyOfMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  const start = mo >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
