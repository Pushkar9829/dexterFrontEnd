// The one place that turns stored values into the text people read: money, dates, times, file sizes
// (docs/ui-design-system.md, section 5). Pages never format these by hand.
//
// MONEY: check the unit of the stored value first. Finance, payouts, franchise, HR and closure keep PAISE;
// cash, EOD, disputes and dak keep RUPEES. The function's name says which one it takes.
// DATES: always the Indian day and clock, whatever the computer is set to.

const IST_MS = 5.5 * 3600_000
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

// ── Money ──────────────────────────────────────────────────────────────────

/** 'auto' = ₹1,200 or ₹1,200.50 · 'always' = ₹1,200.00 (settlements, penalties) · 'none' = whole rupees */
export type Decimals = 'auto' | 'always' | 'none'

/** Amount kept in RUPEES → "₹1,24,560". Empty → "—". */
export function fromRupees(value: unknown, decimals: Decimals = 'auto'): string {
  if (value === null || value === undefined || value === '' || Number.isNaN(Number(value))) return '—'
  const n = Math.round(Number(value) * (decimals === 'none' ? 1 : 100)) / (decimals === 'none' ? 1 : 100)
  const digits = decimals === 'always' || (decimals === 'auto' && !Number.isInteger(n)) ? 2 : 0
  return `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`
}

/** Amount kept in PAISE → "₹1,24,560". Empty → "—". */
export function fromPaise(value: unknown, decimals: Decimals = 'auto'): string {
  return value === null || value === undefined || value === '' ? '—' : fromRupees(Number(value) / 100, decimals)
}

// ── Dates and times ────────────────────────────────────────────────────────

type When = string | number | Date
const two = (n: number) => String(n).padStart(2, '0')
/** The moment shifted so that its UTC parts read as the Indian day and clock; null when it is not a date. */
function ist(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null
  // Indian sheets write the day first ("02.11.2026"); JavaScript would read that as 11 February.
  const dmy = typeof value === 'string' ? /^(\d{1,2})[-./](\d{1,2})[-./](\d{4})$/.exec(value.trim()) : null
  const v = dmy ? `${dmy[3]}-${two(Number(dmy[2]))}-${two(Number(dmy[1]))}` : value
  const ms = new Date(typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T00:00:00+05:30` : (v as When)).getTime()
  return Number.isNaN(ms) ? null : new Date(ms + IST_MS)
}
/** Not a date: show nothing-yet as `empty`, and any other text as it was typed. */
const asIs = (value: unknown, empty: string) => (typeof value === 'string' && value.trim() ? value : empty)

/** "05 Nov 2026" */
export function fmtDay(value: unknown, empty = '—'): string {
  const d = ist(value)
  return d ? `${two(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : asIs(value, empty)
}
/** "14:20" */
export function fmtTime(value: unknown, empty = '—'): string {
  const d = ist(value)
  return d ? `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}` : asIs(value, empty)
}
/** "05 Nov 2026, 14:20" */
export function fmtDayTime(value: unknown, empty = '—'): string {
  if (typeof value === 'string' && value.length === 10) return fmtDay(value, empty) // a date without a time
  return ist(value) ? `${fmtDay(value)}, ${fmtTime(value)}` : asIs(value, empty)
}
/** "2026-11" → "Nov 2026"; `long` → "November 2026" */
export function fmtMonth(value: unknown, long = false, empty = '—'): string {
  const m = typeof value === 'string' ? /^(\d{4})-(\d{2})/.exec(value) : null
  const name = m ? (long ? MONTHS_LONG : MONTHS)[Number(m[2]) - 1] : undefined
  return m && name ? `${name} ${m[1]}` : asIs(value, empty)
}
/** "2026-11-05" → "05-11-2026", for the sheets that must match a bank or client file */
export function fmtSheetDay(value: string | null | undefined, empty = '—'): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? '')
  return m ? `${m[3]}-${m[2]}-${m[1]}` : value || empty
}

/** The Indian day of a moment as "2026-11-05", for date fields, filters and file names */
export const isoDay = (value: When) => ist(value)?.toISOString().slice(0, 10) ?? ''
/** Today in India as "2026-11-05" */
export const todayIso = () => isoDay(Date.now())
/** This month in India as "2026-11" */
export const thisMonth = () => todayIso().slice(0, 7)

// ── Files ──────────────────────────────────────────────────────────────────

/** "240 KB", "1.4 MB" */
export const fmtSize = (bytes: number | null | undefined, empty = '') =>
  bytes == null ? empty : bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
