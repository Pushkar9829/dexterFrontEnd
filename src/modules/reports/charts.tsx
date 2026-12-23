// Charts for the MIS reports. One measure per chart, always the logo blue: the title says what is measured, so no
// legend is needed. Hovering a bar shows the exact figure.
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { EmptyState } from '@/ds/ui'

const BLUE = '#243d8f'
const BLUE_SOFT = '#90a2d8'
const INK = '#475467'

/** ₹4,58,60,100 → "₹4.59 Cr"; for tiles and chart labels, where the full figure does not fit. */
export function shortRupees(paise: number) {
  const n = paise / 100
  const cut = (v: number) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 })
  if (Math.abs(n) >= 1e7) return `₹${cut(n / 1e7)} Cr`
  if (Math.abs(n) >= 1e5) return `₹${cut(n / 1e5)} L`
  return `₹${Math.round(n).toLocaleString('en-IN')}`
}

/** `value: null` = nothing was entered, which is not the same as zero. */
export type BarPoint = { label: string; full: string; value: number | null; note?: string }

export function ColumnChart({
  data,
  format,
  height = 240,
  label,
}: {
  data: BarPoint[]
  format: (v: number) => string
  height?: number
  /** What the chart shows, for screen readers */
  label: string
}) {
  return (
    <div role="img" aria-label={label} style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 0, right: 4, top: 8, bottom: 0 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="#e8edf5" />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: INK }} tickLine={false} axisLine={{ stroke: '#d9e0ec' }} minTickGap={6} />
          <YAxis width={64} tick={{ fontSize: 12, fill: INK }} tickLine={false} axisLine={false} tickFormatter={format} tickCount={5} />
          <Tooltip
            cursor={{ fill: 'rgb(36 61 143 / 0.06)' }}
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as BarPoint | undefined) : undefined
              if (!p) return null
              return (
                <div className="rounded-lg border border-line bg-paper px-3 py-2 text-label shadow-pop">
                  <p className="text-muted">{p.full}</p>
                  <p className="font-semibold text-ink">{p.value === null ? 'No data entered' : format(p.value)}</p>
                  {p.note ? <p className="text-caption text-muted">{p.note}</p> : null}
                </div>
              )
            }}
          />
          <Bar
            dataKey="value"
            fill={BLUE}
            activeBar={{ fill: BLUE_SOFT }}
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export type RankRow = { key: string; label: string; sub?: string; value: number }

/** Ranked horizontal bars. `onPick` makes each row open its details. */
export function RankBars({
  rows,
  format,
  onPick,
  pickHint,
  empty = 'Nothing to show',
}: {
  rows: RankRow[]
  format: (v: number) => string
  onPick?: (key: string) => void
  pickHint?: string
  empty?: string
}) {
  if (!rows.length) return <EmptyState icon="chart" title={empty} />
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <ul className="space-y-0.5">
      {rows.map((r) => {
        const body = (
          <>
            <span className="min-w-0">
              <span className="block truncate text-body font-medium text-ink">{r.label}</span>
              {r.sub ? <span className="block truncate text-caption text-muted">{r.sub}</span> : null}
            </span>
            <span className="h-2.5 rounded-r-[4px] bg-sunken" aria-hidden="true">
              <span
                className="block h-full rounded-r-[4px] bg-brand-600"
                style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 3 : 0 }}
              />
            </span>
            <span className="text-right text-body font-medium whitespace-nowrap text-ink tabular-nums">{format(r.value)}</span>
          </>
        )
        const cls = 'grid w-full grid-cols-[minmax(0,11rem)_1fr_5.5rem] items-center gap-3 rounded-md px-2 py-1.5 text-left'
        return (
          <li key={r.key}>
            {onPick ? (
              <button type="button" title={pickHint} onClick={() => onPick(r.key)} className={`${cls} hover:bg-brand-50`}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
