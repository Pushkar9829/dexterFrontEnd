const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** A date typed as 04 Oct 2026, 04/10/2026 or 2026-10-04 → 2026-10-04; '' when it is not a date. */
export const toIsoDate = (v: string) => {
  const t = v.trim().toLowerCase()
  const named = t.match(/^(\d{1,2})[\s/-]+([a-z]{3})[a-z]*[\s/,-]+(\d{4})$/)
  const num = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const [y, m, d] = named
    ? [+named[3], MONTHS.indexOf(named[2]) + 1, +named[1]]
    : num
      ? [+num[3], +num[2], +num[1]]
      : iso
        ? [+iso[1], +iso[2], +iso[3]]
        : [0, 0, 0]
  const x = new Date(Date.UTC(y, m - 1, d))
  return y && m && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : ''
}
