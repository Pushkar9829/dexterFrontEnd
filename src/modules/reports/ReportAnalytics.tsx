// The Analytics view shared by the MIS reports (client 23.12.2026: "we only see data and analytics"). Worked out from
// the same filtered rows the report's table lists, so both views always agree.
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Panel } from '@/ds/Panel'
import { Tabs } from '@/ds/kit'
import { EmptyState, Loading, StatCard } from '@/ds/ui'
import { fmtDay, fmtMonth } from '@/lib/format'
import { useReportMode } from '@/lib/useReportMode'
import { ColumnChart, RankBars, shortRupees, type BarPoint } from './charts'

/**
 * Analytics / Records switch of a report. Outside MIS & Reports `on` is false, `tabs` is null and the page is unchanged.
 * The report opens on Analytics; ?show=records is the table.
 */
export function useReportViews() {
  const { isReport } = useReportMode()
  const [params, setParams] = useSearchParams()
  const analytics = isReport && params.get('show') !== 'records'
  const go = (view: string, set: Record<string, string> = {}) => {
    const q = new URLSearchParams(params)
    for (const [k, v] of Object.entries(set)) q.set(k, v)
    if (view === 'records') q.set('show', 'records')
    else q.delete('show')
    q.delete('page')
    setParams(q)
  }
  const tabs: ReactNode = isReport ? (
    <Tabs
      inline
      chips
      value={analytics ? 'analytics' : 'records'}
      onChange={go}
      tabs={[
        { value: 'analytics', label: 'Analytics', icon: 'chart' },
        { value: 'records', label: 'Records', icon: 'list' },
      ]}
    />
  ) : null
  /** Open the records with these filters set. */
  const records = (set: Record<string, string>) => go('records', set)
  return { on: isReport, analytics, tabs, records }
}

export type Fact = { label: string; value: ReactNode; hint?: string; icon?: string; tone?: 'warning' | 'danger' | 'success' }
export type Group<T> = {
  title: string
  icon?: string
  /** the row's group, or groups when it counts in several (channels, departments); empty rows are left out */
  by: (r: T) => string | string[] | null | undefined
  /** adds up this figure (rupees) instead of counting rows */
  sum?: (r: T) => number | null | undefined
  /** clicking a bar opens the records of that group */
  pick?: (key: string) => void
}

const num = (n: number) => n.toLocaleString('en-IN')
export const rupees = (n: number) => shortRupees(n * 100)

/** One column a day (up to 45 days) or a month, first to last, so gaps show as gaps. */
function periods(dates: string[]) {
  const sorted = [...dates].sort()
  const [first, last] = [sorted[0], sorted[sorted.length - 1]]
  if (!first || !last) return { byDay: true, keys: [] as string[] }
  const byDay = (Date.parse(last) - Date.parse(first)) / 86_400_000 <= 45
  const keys: string[] = []
  const d = new Date(`${byDay ? first : `${first.slice(0, 7)}-01`}T00:00:00Z`)
  while (d.toISOString().slice(0, 10) <= last && keys.length < 60) {
    keys.push(d.toISOString().slice(0, byDay ? 10 : 7))
    if (byDay) d.setUTCDate(d.getUTCDate() + 1)
    else d.setUTCMonth(d.getUTCMonth() + 1)
  }
  return { byDay, keys }
}

export function ReportAnalytics<T>({
  rows,
  noun,
  facts,
  groups,
  date,
  sum,
  trend = `${noun[1].charAt(0).toUpperCase()}${noun[1].slice(1)}`,
  loading,
  children,
}: {
  rows: T[]
  noun: [one: string, many: string]
  facts: Fact[]
  groups: Group<T>[]
  /** the date the trend counts by */
  date?: (r: T) => string | null | undefined
  /** the trend adds up this figure (rupees) instead of counting rows */
  sum?: (r: T) => number | null | undefined
  /** what the trend shows, e.g. "Invoice value" */
  trend?: string
  loading?: boolean
  /** more panels, after the groups */
  children?: ReactNode
}) {
  const count = (n: number) => `${num(n)} ${n === 1 ? noun[0] : noun[1]}`
  const area = 'min-h-0 flex-1 space-y-3 overflow-auto bg-canvas p-3'
  if (loading && !rows.length)
    return (
      <div className={area}>
        <Loading />
      </div>
    )
  if (!rows.length)
    return (
      <div className={area}>
        <EmptyState icon="chart" title="Nothing to show" description="No records match these filters." />
      </div>
    )
  const add = (list: T[], f?: (r: T) => number | null | undefined) => (f ? list.reduce((s, r) => s + (f(r) ?? 0), 0) : list.length)

  const dayOf = (r: T) => {
    const d = (date?.(r) ?? '').slice(0, 10)
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : ''
  }
  const dated = date ? rows.filter((r) => dayOf(r)) : []
  const { byDay, keys } = periods(dated.map(dayOf))
  const points: BarPoint[] = keys.map((k) => {
    const same = dated.filter((r) => dayOf(r).startsWith(k))
    return {
      label: byDay ? fmtDay(k).slice(0, 6) : fmtMonth(k),
      full: byDay ? fmtDay(k) : fmtMonth(k, true),
      value: same.length ? add(same, sum) : null,
      note: sum && same.length ? count(same.length) : undefined,
    }
  })

  const panels = groups
    .map((g) => {
      const m = new Map<string, T[]>()
      for (const r of rows) {
        const by = g.by(r)
        for (const k of Array.isArray(by) ? by : [by]) if (k && k !== '—') m.set(k, [...(m.get(k) ?? []), r])
      }
      const all = [...m]
        .map(([key, list]) => ({ key, label: key, sub: g.sum ? count(list.length) : undefined, value: add(list, g.sum) }))
        .filter((x) => x.value > 0)
        .sort((a, b) => b.value - a.value)
      return { g, all }
    })
    .filter((p) => p.all.length)

  return (
    <div className={area}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 2xl:grid-cols-6">
        {facts.map((f) => (
          <StatCard key={f.label} label={f.label} value={f.value} icon={f.icon ?? 'chart'} hint={f.hint} tone={f.tone} />
        ))}
      </div>
      {points.length > 1 ? (
        <Panel title={`${trend} per ${byDay ? 'day' : 'month'}`} icon="chart">
          <ColumnChart data={points} format={sum ? rupees : num} label={`${trend} for each ${byDay ? 'day' : 'month'}`} />
        </Panel>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {panels.map(({ g, all }) => (
          <Panel
            key={g.title}
            title={g.title}
            icon={g.icon ?? 'listChecks'}
            description={all.length > 10 ? `Top 10 of ${num(all.length)}` : undefined}
          >
            <RankBars rows={all.slice(0, 10)} format={g.sum ? rupees : num} onPick={g.pick} pickHint="See its records" />
          </Panel>
        ))}
        {children}
      </div>
    </div>
  )
}

/** Counts helper for the fact cards. */
export const countOf = <T,>(rows: T[], f: (r: T) => unknown) => num(rows.filter(f).length)
export const totalOf = <T,>(rows: T[], f: (r: T) => number | null | undefined) => rupees(rows.reduce((s, r) => s + (f(r) ?? 0), 0))
export const distinct = <T,>(rows: T[], f: (r: T) => string | null | undefined) => num(new Set(rows.map(f).filter(Boolean)).size)
