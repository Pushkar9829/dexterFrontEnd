// Dates and times in IST, 24-hour (MealJi writing rules).
import { fmtDay, fmtDayTime, fromPaise } from './format'
export { fmtMonth } from './format'

const IST = 'Asia/Kolkata'

export const fmtDate = (d: string | number | Date) => fmtDay(d)
export const fmtDateTime = (d: string | number | Date) => fmtDayTime(d)

/** "in 3h 20m" / "5h 10m overdue" / "2d overdue". */
export function dueIn(d: string | number | Date, now = Date.now()) {
  const ms = new Date(d).getTime() - now
  const abs = Math.abs(ms)
  const m = Math.round(abs / 60_000)
  const text = m < 60 ? `${m}m` : m < 48 * 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d`
  return { overdue: ms < 0, text: ms < 0 ? `${text} overdue` : `in ${text}` }
}

export function timeAgo(d: string | number | Date, now = Date.now()) {
  const m = Math.round((now - new Date(d).getTime()) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${m}m ago`
  if (m < 24 * 60) return `${Math.floor(m / 60)}h ago`
  if (m < 7 * 24 * 60) return `${Math.floor(m / 1440)}d ago`
  return fmtDate(d)
}

export const greeting = () => {
  const h = Number(new Date().toLocaleString('en-IN', { timeZone: IST, hour: '2-digit', hour12: false }))
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

/** ₹ with Indian grouping, from paise. */
export const rupees = (paise: number | null | undefined) => fromPaise(paise, 'none')
