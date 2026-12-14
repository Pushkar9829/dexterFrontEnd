import type { TdsPeriod } from '@/data/tdsLetters'

/** Financial year (Apr–Mar) of a `YYYY-MM` month, e.g. 2026-10 → 2026-27. */
export const fyOf = (m: string) => {
  const [y, mo] = m.split('-').map(Number)
  const start = mo >= 4 ? y : y - 1
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}
/** Quarter of a `YYYY-MM` month. */
export const quarterOf = (m: string): TdsPeriod => {
  const mo = Number(m.split('-')[1])
  return mo >= 4 && mo <= 6 ? 'Q1 (Apr–Jun)' : mo >= 7 && mo <= 9 ? 'Q2 (Jul–Sep)' : mo >= 10 ? 'Q3 (Oct–Dec)' : 'Q4 (Jan–Mar)'
}
