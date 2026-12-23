// Small dependency-free charts for the v2 payout analytics page (the v2 app has no chart library): grouped / stacked
// vertical bars, horizontal grouped bars, line chart and donut, each with a legend and value tooltips (title).
import type { ReactNode } from 'react'

export const C = {
  green: '#009b73',
  red: '#d71a1d',
  amber: '#f5a524',
  gray: '#94a3b8',
  blue: '#1675f8',
  navy: '#243d8f',
  purple: '#7439ed',
  teal: '#0ea5a4',
  light: '#7fb2ff',
  yellow: '#fcd34d',
}
export type Series = { key: string; name: string; color: string }
type Row = Record<string, string | number>
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function Legend({ items }: { items: { name: string; color: string; value?: ReactNode }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-soft">
      {items.map((s) => (
        <li key={s.name} className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
          {s.name}
          {s.value !== undefined ? <span className="font-medium text-ink">{s.value}</span> : null}
        </li>
      ))}
    </ul>
  )
}

/** Vertical bars per category; grouped side by side, or stacked. Negative values hang below the zero line. */
export function Bars({
  data,
  x,
  series,
  format = String,
  stacked = false,
  height = 200,
}: {
  data: Row[]
  x: string
  series: Series[]
  format?: (v: number) => string
  stacked?: boolean
  height?: number
}) {
  const totals = data.map((d) =>
    stacked
      ? [series.reduce((a, s) => a + Math.max(0, num(d[s.key])), 0), series.reduce((a, s) => a + Math.min(0, num(d[s.key])), 0)]
      : [Math.max(0, ...series.map((s) => num(d[s.key]))), Math.min(0, ...series.map((s) => num(d[s.key])))],
  )
  const max = Math.max(1, ...totals.map((t) => t[0]))
  const min = Math.min(0, ...totals.map((t) => t[1]))
  const span = max - min || 1
  const zero = (max / span) * 100
  return (
    <div>
      <div className="relative flex gap-2" style={{ height }}>
        <div className="pointer-events-none absolute inset-x-0 border-t border-line" style={{ top: `${zero}%` }} />
        {data.map((d) => (
          <div key={String(d[x])} className="flex min-w-0 flex-1 flex-col items-center">
            <div className={`relative flex w-full flex-1 justify-center ${stacked ? '' : 'gap-[2px]'}`}>
              {stacked ? (
                <div className="relative h-full w-3/5 max-w-10">
                  {(() => {
                    let up = 0
                    return series.map((s) => {
                      const v = Math.max(0, num(d[s.key]))
                      const h = (v / span) * 100
                      const bottom = 100 - zero + (up / span) * 100
                      up += v
                      return v ? (
                        <div
                          key={s.key}
                          title={`${d[x]} · ${s.name}: ${format(v)}`}
                          className="absolute inset-x-0"
                          style={{ bottom: `${bottom}%`, height: `${h}%`, background: s.color }}
                        />
                      ) : null
                    })
                  })()}
                </div>
              ) : (
                series.map((s) => {
                  const v = num(d[s.key])
                  const h = (Math.abs(v) / span) * 100
                  return (
                    <div key={s.key} className="relative h-full max-w-6 flex-1">
                      {v ? (
                        <div
                          title={`${d[x]} · ${s.name}: ${format(v)}`}
                          className="absolute inset-x-0 rounded-[2px]"
                          style={
                            v > 0
                              ? { bottom: `${100 - zero}%`, height: `${h}%`, background: s.color }
                              : { top: `${zero}%`, height: `${h}%`, background: s.color }
                          }
                        />
                      ) : null}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2">
        {data.map((d) => (
          <span key={String(d[x])} className="min-w-0 flex-1 truncate text-center text-caption text-muted" title={String(d[x])}>
            {d[x]}
          </span>
        ))}
      </div>
      {series.length > 1 ? <Legend items={series} /> : null}
    </div>
  )
}

/** Horizontal bars, one row per category, one bar per series. */
export function HBars({ data, y, series, format = String }: { data: Row[]; y: string; series: Series[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Math.abs(num(d[s.key])))))
  return (
    <div>
      <ul className="space-y-2">
        {data.map((d) => (
          <li key={String(d[y])} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-2">
            <span className="truncate text-caption text-ink-soft" title={String(d[y])}>
              {d[y]}
            </span>
            <span className="space-y-0.5">
              {series.map((s) => {
                const v = num(d[s.key])
                return (
                  <span key={s.key} className="flex items-center gap-1.5" title={`${d[y]} · ${s.name}: ${format(v)}`}>
                    <span
                      className="h-2.5 rounded-sm"
                      style={{ width: `${(Math.abs(v) / max) * 85}%`, minWidth: v ? 2 : 0, background: s.color }}
                    />
                    <span className="text-caption whitespace-nowrap text-muted tabular-nums">{format(v)}</span>
                  </span>
                )
              })}
            </span>
          </li>
        ))}
      </ul>
      {series.length > 1 ? <Legend items={series} /> : null}
    </div>
  )
}

/** Line chart over categories. */
export function Lines({
  data,
  x,
  series,
  format = String,
  height = 200,
}: {
  data: Row[]
  x: string
  series: Series[]
  format?: (v: number) => string
  height?: number
}) {
  const vals = data.flatMap((d) => series.map((s) => num(d[s.key])))
  const max = Math.max(1, ...vals)
  const min = Math.min(0, ...vals)
  const W = 100
  const px = (i: number) => (data.length === 1 ? W / 2 : (i / (data.length - 1)) * W)
  const py = (v: number) => 100 - ((v - min) / (max - min || 1)) * 100
  return (
    <div>
      <div className="relative" style={{ height }}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible">
          {min < 0 ? (
            <line
              x1={0}
              x2={W}
              y1={py(0)}
              y2={py(0)}
              stroke="currentColor"
              className="text-line"
              strokeWidth={0.5}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {series.map((s) => (
            <polyline
              key={s.key}
              fill="none"
              stroke={s.color}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              points={data.map((d, i) => `${px(i)},${py(num(d[s.key]))}`).join(' ')}
            />
          ))}
        </svg>
        {series.map((s) =>
          data.map((d, i) => (
            <span
              key={`${s.key}-${i}`}
              title={`${d[x]} · ${s.name}: ${format(num(d[s.key]))}`}
              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-paper"
              style={{ left: `${px(i)}%`, top: `${py(num(d[s.key]))}%`, background: s.color }}
            />
          )),
        )}
      </div>
      <div className="mt-1 flex justify-between text-caption text-muted">
        {data.map((d) => (
          <span key={String(d[x])}>{d[x]}</span>
        ))}
      </div>
      <Legend items={series} />
    </div>
  )
}

/** Donut with a legend (count / share). `center` is shown in the hole. */
export function Donut({
  data,
  center,
  format = String,
  hole = true,
}: {
  data: { name: string; value: number; color: string }[]
  center?: ReactNode
  format?: (v: number) => string
  hole?: boolean
}) {
  const shown = data.filter((d) => d.value > 0)
  const total = shown.reduce((a, d) => a + d.value, 0)
  const R = 15.915
  let acc = 0
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="relative h-40 w-40 shrink-0">
        <svg
          viewBox="0 0 42 42"
          className="h-full w-full -rotate-90"
          role="img"
          aria-label={shown.map((d) => `${d.name} ${format(d.value)}`).join(', ')}
        >
          <circle cx="21" cy="21" r={R} fill="none" stroke="currentColor" className="text-sunken" strokeWidth={hole ? 6 : 21} />
          {shown.map((d) => {
            const pct = (d.value / (total || 1)) * 100
            const el = (
              <circle
                key={d.name}
                cx="21"
                cy="21"
                r={R}
                fill="none"
                stroke={d.color}
                strokeWidth={hole ? 6 : 21}
                strokeDasharray={`${pct} ${100 - pct}`}
                strokeDashoffset={-acc}
              >
                <title>{`${d.name}: ${format(d.value)}`}</title>
              </circle>
            )
            acc += pct
            return el
          })}
        </svg>
        {center ? <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">{center}</div> : null}
      </div>
      <ul className="w-full space-y-1.5 text-label">
        {data.map((d) => (
          <li key={d.name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="flex-1 text-ink-soft">{d.name}</span>
            <span className="font-medium text-ink tabular-nums">{format(d.value)}</span>
            <span className="w-12 text-right text-muted tabular-nums">{total ? `${((d.value / total) * 100).toFixed(1)}%` : '—'}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
