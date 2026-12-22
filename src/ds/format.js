// The console serves India only for now; one constant instead of "+91" literals.
export const COUNTRY_CODE = '+91'

/** "249.50" → 24950 paise; returns null for blank and NaN for invalid input. */
export function toPaise(text) {
  if (text === '' || text == null) return null
  const value = Number(String(text).replace(/[,₹\s]/g, ''))
  return Number.isFinite(value) && value >= 0 ? Math.round(value * 100) : Number.NaN
}

export function fromPaise(paise) {
  return paise == null ? '' : String(Number(paise) / 100)
}
