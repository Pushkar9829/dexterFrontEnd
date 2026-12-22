// Shared building blocks for the Projects module (Site Master + Site Installation).
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

// ── badges ───────────────────────────────────────────────────────────────

// ── stage stepper (6 stages, shared CRM) ─────────────────────────────────

// ── chart wrappers (every chart drills down — §9) ─────────────────────────

export function Donut({ data, onPick }: { data: { name: string; value: number; color: string }[]; onPick?: (name: string) => void }) {
  const total = data.reduce((a, d) => a + d.value, 0)
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius="52%"
          outerRadius="80%"
          paddingAngle={1}
          onClick={(d) => onPick?.(String((d as { name?: string }).name ?? ''))}
          cursor={onPick ? 'pointer' : undefined}
        >
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Pie>
        <Tooltip formatter={(v) => [`${v} (${total ? Math.round((Number(v) / total) * 100) : 0}%)`, '']} />
        <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} layout="vertical" align="right" verticalAlign="middle" />
      </PieChart>
    </ResponsiveContainer>
  )
}

type Series = { key: string; label: string; color: string; stack?: string }
export function Bars({
  data,
  series,
  xKey = 'name',
  horizontal,
  onPick,
}: {
  data: Record<string, string | number>[]
  series: Series[]
  xKey?: string
  horizontal?: boolean
  onPick?: (name: string, series: string) => void
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout={horizontal ? 'vertical' : 'horizontal'}
        margin={{ left: horizontal ? 8 : -18, right: 8, top: 4, bottom: 0 }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e8edf5" />
        {horizontal ? (
          <>
            <XAxis type="number" tick={{ fontSize: 10 }} allowDecimals={false} />
            <YAxis type="category" dataKey={xKey} tick={{ fontSize: 10 }} width={110} />
          </>
        ) : (
          <>
            <XAxis
              dataKey={xKey}
              tick={{ fontSize: 10 }}
              interval={0}
              angle={data.length > 6 ? -25 : 0}
              textAnchor={data.length > 6 ? 'end' : 'middle'}
              height={data.length > 6 ? 50 : 24}
            />
            <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
          </>
        )}
        <Tooltip />
        {series.length > 1 && <Legend iconSize={8} wrapperStyle={{ fontSize: 11 }} />}
        {series.map((s) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.label}
            fill={s.color}
            stackId={s.stack}
            radius={s.stack ? 0 : 3}
            cursor={onPick ? 'pointer' : undefined}
            onClick={(d) => onPick?.(String((d as unknown as { payload?: Record<string, unknown> }).payload?.[xKey] ?? ''), s.key)}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  )
}

export function Trend({ data, onPick }: { data: { name: string; value: number; key: string }[]; onPick?: (key: string) => void }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart
        data={data}
        margin={{ left: -18, right: 8, top: 4 }}
        onClick={(e) => {
          const idx = (e as unknown as { activeTooltipIndex?: number | string } | null)?.activeTooltipIndex
          const i = typeof idx === 'string' ? Number(idx) : idx
          if (i !== undefined && i !== null && data[i]) onPick?.(data[i].key)
        }}
      >
        <CartesianGrid strokeDasharray="3 3" stroke="#e8edf5" />
        <XAxis dataKey="name" tick={{ fontSize: 10 }} />
        <YAxis tick={{ fontSize: 10 }} allowDecimals={false} />
        <Tooltip />
        <Line
          type="monotone"
          dataKey="value"
          name="Completed sites"
          stroke="#10b981"
          strokeWidth={2}
          dot={{ r: 3 }}
          activeDot={{ r: 5, cursor: 'pointer' }}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}

// ── filters ──────────────────────────────────────────────────────────────
