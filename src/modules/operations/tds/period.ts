import type { TdsPeriod } from '@/data/tdsLetters'

export { fyOfMonth as fyOf } from '@/lib/helpers'

/** Quarter of a `YYYY-MM` month. */
export const quarterOf = (m: string): TdsPeriod => {
  const mo = Number(m.split('-')[1])
  return mo >= 4 && mo <= 6 ? 'Q1 (Apr–Jun)' : mo >= 7 && mo <= 9 ? 'Q2 (Jul–Sep)' : mo >= 10 ? 'Q3 (Oct–Dec)' : 'Q4 (Jan–Mar)'
}
