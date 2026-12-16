import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { Card, EmptyState, Skeleton } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { cx } from '~/ds/cx'
import { NAV, hubPath, slugOf } from '~/shell/nav'
import { useNavGroups } from '~/shell/navContext'
import { useRole } from '@/lib/rbac'
import { routeGate } from '~/shell/access'
import { OVERVIEWS, inr, type Bar, type BarDef, type Row, type StatDef } from './config'

// Sites & Projects: the Site setup tracker (department / AI pending tasks / insights) is part of this Overview.
const SetupTrackerPanel = lazy(() => import('~/modules/sites/hub/MasterOverview').then((m) => ({ default: m.SetupTrackerPanel })))

/* eslint-disable @typescript-eslint/no-explicit-any */
type Loaded = Record<string, any> // source key -> data, or null when the role may not read it

// Categorical slots in fixed order (validated palette: blue, orange, aqua, yellow, magenta, green). Never cycled past six.
const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17']
const METER = '#257de0'

const TONE: Record<string, { chip: string; rail: string }> = {
  neutral: { chip: 'bg-sunken text-ink-soft', rail: 'bg-slate-300' },
  violet: { chip: 'bg-violet-50 text-violet-700', rail: 'bg-violet-500' },
  sky: { chip: 'bg-sky-50 text-sky-700', rail: 'bg-sky-500' },
  teal: { chip: 'bg-teal-50 text-teal-700', rail: 'bg-teal-500' },
  indigo: { chip: 'bg-indigo-50 text-indigo-700', rail: 'bg-indigo-500' },
  brand: { chip: 'bg-brand-50 text-brand-700', rail: 'bg-brand-500' },
  success: { chip: 'bg-success-50 text-success-700', rail: 'bg-emerald-500' },
  info: { chip: 'bg-info-50 text-info-700', rail: 'bg-sky-500' },
  warning: { chip: 'bg-warning-50 text-warning-700', rail: 'bg-amber-500' },
}

const SEVERITY: Record<NonNullable<Row['tone']>, { label: string; icon: string; cls: string }> = {
  danger: { label: 'High', icon: 'alertTriangle', cls: 'bg-rose-50 text-rose-700 ring-rose-200' },
  warning: { label: 'Medium', icon: 'alertCircle', cls: 'bg-amber-50 text-amber-800 ring-amber-200' },
  info: { label: 'Low', icon: 'bell', cls: 'bg-sky-50 text-sky-700 ring-sky-200' },
  neutral: { label: 'Note', icon: 'fileText', cls: 'bg-slate-50 text-slate-600 ring-slate-200' },
}

/** Breakdowns of one whole into a few parts (statuses, stages, tiers) draw as one segmented bar; the rest as a ranked meter list. */
const PART_OF_WHOLE = /by (status|stage|priority|tier|severity|result)|^attendance$|^consents$/i

const nf = (n: number) => n.toLocaleString('en-IN')
const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn()
  } catch {
    return fallback
  }
}

/** A sidebar group's dashboard: the key numbers from every page in the group, on one page. */
export default function GroupOverview() {
  const { slug = '' } = useParams()
  const group = useNavGroups().find((g) => slugOf(g.title) === slug)
  const def = group?.key ? OVERVIEWS[group.key] : undefined
  const role = useRole()
  const [data, setData] = useState<Loaded | null>(null)
  const [stamp, setStamp] = useState(0)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)

  useEffect(() => {
    if (!def) return
    let live = true
    setData(null)
    const keys = Object.keys(def.sources)
    Promise.all(keys.map((k) => def.sources[k]().catch(() => null))).then((values) => {
      if (!live) return
      setData(Object.fromEntries(keys.map((k, i) => [k, values[i]])))
      setUpdatedAt(new Date())
    })
    return () => {
      live = false
    }
  }, [def, stamp])

  if (!group) {
    if (!NAV.some((g) => slugOf(g.title) === slug)) return <Navigate to="/" replace />
    return (
      <Card>
        <EmptyState icon="lock" title="Nothing here for your role" description="None of the pages in this group are available to your role." />
      </Card>
    )
  }
  if (!def) return <Navigate to={hubPath(group)} replace />

  // Figures link only to pages of this group; numbers from other areas stay as plain figures (no jump to another group).
  const own = (to?: string) => {
    const path = to?.split('?')[0]
    return path && group.links.some((l) => [l.to, ...(l.also ?? [])].some((p) => path === p || path.startsWith(`${p}/`))) ? to : undefined
  }
  const loading = data === null
  // Same access rule the tracker page had (Master Data overview: Admin / Project Head).
  const tracker = group.key === 'Sites & franchises' && !routeGate('/master-data/setup-tracker', role)
  const has = (from: string) => loading || data?.[from] != null
  const stats = def.stats.filter((s) => has(s.from)).map((s) => ({ ...s, to: own(s.to) }))
  const barCards = def.bars
    .filter((b) => has(b.from))
    .map((b) => ({ def: { ...b, to: own(b.to) }, rows: loading ? [] : safe(() => b.items(data![b.from]), [] as Bar[]) }))
    .filter((b) => loading || b.rows.length > 0)
  const lists = (def.lists ?? []).filter((l) => has(l.from)).map((l) => ({ ...l, to: own(l.to) }))
  const nothing = !loading && stats.length === 0 && barCards.length === 0 && lists.length === 0

  return (
    <div className="space-y-6">
      <Hero
        title={group.title}
        icon={group.icon}
        tile={group.tile}
        back={hubPath(group)}
        pages={group.links.length}
        updatedAt={updatedAt}
        loading={loading}
        onRefresh={() => setStamp((n) => n + 1)}
      />

      {nothing ? (
        <Card>
          <EmptyState icon="lock" title="No numbers for your role" description="Your role cannot read the summaries for this area. Open a page from the area instead." />
        </Card>
      ) : (
        <>
          {stats.length > 0 && (
            <Section title="Key metrics" note={stats.some((s) => s.to) ? 'Click a figure to open its page' : undefined}>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                {stats.map((s) => (
                  <Kpi key={s.label} def={s} d={data?.[s.from]} loading={loading} />
                ))}
              </div>
            </Section>
          )}

          {lists.length > 0 && (
            <Section title="Needs attention">
              <div className="grid gap-4">
                {lists.map((l) => {
                  const rows = loading ? [] : safe(() => l.rows(data![l.from]), [] as Row[])
                  return (
                    <Panel key={l.title} title={l.title} icon={l.icon} to={l.to} count={loading ? undefined : rows.length}>
                      {loading ? (
                        <Lines />
                      ) : rows.length === 0 ? (
                        <p className="flex items-center gap-2 py-2 text-[13px] text-muted">
                          <Icon name="checkCircle" size={15} /> {l.empty}
                        </p>
                      ) : (
                        <ul className="-mx-1 divide-y divide-line">
                          {rows.map((r, i) => {
                            const sev = SEVERITY[r.tone ?? 'neutral']
                            return (
                              <li key={i} className="flex items-start gap-3 rounded-md px-1 py-2.5 transition hover:bg-sunken/60">
                                <span className={cx('inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset', sev.cls)}>
                                  <Icon name={sev.icon} size={11} /> {sev.label}
                                </span>
                                <span className="min-w-0 flex-1 text-[13px] leading-5 text-ink">{r.label}</span>
                                {r.meta && <span className="max-w-[40%] shrink-0 text-right text-[12px] leading-5 text-muted">{r.meta}</span>}
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </Panel>
                  )
                })}
              </div>
            </Section>
          )}

          {tracker && (
            <div id="setup-tracker" className="scroll-mt-4">
              <Section title="Site setup tracker">
                <Suspense fallback={<Lines />}>
                  <SetupTrackerPanel />
                </Suspense>
              </Section>
            </div>
          )}

          {barCards.length > 0 && (
            <Section title="Breakdowns">
              <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
                {barCards.map(({ def: b, rows }) => (
                  <Breakdown key={b.title} def={b} rows={rows} loading={loading} />
                ))}
              </div>
            </Section>
          )}
        </>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- pieces */

function Hero(props: { title: string; icon: string; tile: string; back: string; pages: number; updatedAt: Date | null; loading: boolean; onRefresh: () => void }) {
  const { title, icon, tile, back, pages, updatedAt, loading, onRefresh } = props
  return (
    <section className="relative overflow-hidden rounded-xl border border-line bg-paper shadow-card">
      {/* soft wash in the group's colour */}
      <div aria-hidden className={cx('pointer-events-none absolute -top-24 -right-16 h-64 w-64 rounded-full opacity-[0.12] blur-3xl', tile)} />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(15,23,42,0.06)_1px,transparent_0)] [background-size:18px_18px] [mask-image:linear-gradient(to_left,black,transparent_60%)]" />
      <div className="relative flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex min-w-0 items-center gap-4">
          <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-xl text-white shadow-sm ring-4 ring-white', tile)}>
            <Icon name={icon} size={22} />
          </span>
          <div className="min-w-0">
            {/* Same path format as every page header: Group › Overview */}
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-muted">
                <Link to={back} className="hover:text-brand-700">
                  {title}
                </Link>
                <Icon name="chevronRight" size={12} className="text-subtle" />
              </span>
              <h1 className="min-w-0 truncate text-[20px] leading-7 font-semibold tracking-tight text-ink">Overview</h1>
            </div>
            <p className="mt-0.5 text-[13px] text-muted">Live figures from all {pages} pages in this area, in one place.</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-[11.5px] text-ink-soft">
            <span className={cx('h-1.5 w-1.5 rounded-full', loading ? 'animate-pulse bg-amber-500' : 'bg-emerald-500')} />
            {loading ? 'Updating…' : updatedAt ? `Updated ${updatedAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Live'}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-paper px-3 py-1.5 text-[12.5px] font-medium text-ink-soft shadow-sm transition hover:bg-sunken disabled:opacity-60"
          >
            <Icon name="history" size={14} /> Refresh
          </button>
          <Link
            to={back}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[12.5px] font-medium shadow-sm transition hover:bg-slate-800"
            style={{ color: '#fff' }}
          >
            <Icon name="layers" size={14} /> All pages
          </Link>
        </div>
      </div>
    </section>
  )
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="text-[11.5px] font-semibold tracking-[0.08em] text-muted uppercase">{title}</h2>
        {note && <span className="hidden text-[11.5px] text-muted sm:inline">{note}</span>}
      </div>
      {children}
    </section>
  )
}

function Kpi({ def, d, loading }: { def: StatDef; d: any; loading: boolean }) {
  const tone = TONE[def.tone ?? 'brand'] ?? TONE.brand
  const value = loading ? null : safe(() => def.value(d), '—')
  const hint = loading || !def.hint ? undefined : safe(() => def.hint!(d), undefined)
  const body = (
    <>
      <span aria-hidden className={cx('absolute inset-x-0 top-0 h-[3px] opacity-80', tone.rail)} />
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 text-[12px] leading-4 font-medium text-ink-soft">{def.label}</p>
        <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-lg', tone.chip)}>
          <Icon name={def.icon} size={15} />
        </span>
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-20" />
      ) : (
        <p className="mt-1.5 text-[26px] leading-8 font-semibold tracking-tight text-ink tabular-nums [overflow-wrap:anywhere]">{value ?? '—'}</p>
      )}
      <div className="mt-1 min-h-[16px] text-[11.5px] leading-4 text-muted">{loading ? <Skeleton className="h-3 w-24" /> : hint}</div>
      {def.to && (
        <span className="mt-2 inline-flex items-center gap-1 text-[11.5px] font-medium text-brand-700 opacity-0 transition group-hover:opacity-100">
          Open <span aria-hidden>→</span>
        </span>
      )}
    </>
  )
  const cls = 'group relative block min-w-0 overflow-hidden rounded-xl border border-line bg-paper p-4 pt-[18px] shadow-card transition'
  return def.to ? (
    <Link to={def.to} className={cx(cls, 'hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

function Panel({ title, icon, to, count, children }: { title: string; icon: string; to?: string; count?: number; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-paper shadow-card">
      <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sunken text-ink-soft">
          <Icon name={icon} size={14} />
        </span>
        <h3 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-ink">{title}</h3>
        {count != null && <span className="rounded-full bg-sunken px-2 py-0.5 text-[11px] font-medium text-ink-soft tabular-nums">{nf(count)}</span>}
        {to && (
          <Link to={to} className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[12px] font-medium text-brand-700 hover:bg-brand-50">
            Open <span aria-hidden>→</span>
          </Link>
        )}
      </header>
      <div className="px-4 py-3.5">{children}</div>
    </section>
  )
}

function Breakdown({ def, rows, loading }: { def: BarDef; rows: Bar[]; loading: boolean }) {
  const fmt = def.money ? inr : nf
  const total = rows.reduce((s, r) => s + (r.value || 0), 0)
  const segmented = !def.money && rows.length >= 2 && rows.length <= SERIES.length && PART_OF_WHOLE.test(def.title)
  return (
    <Panel title={def.title} icon={def.icon} to={def.to}>
      {loading ? (
        <Lines />
      ) : segmented ? (
        <Segmented rows={rows} total={total} fmt={fmt} />
      ) : (
        <Meters rows={rows} total={total} fmt={fmt} money={def.money} />
      )}
    </Panel>
  )
}

/** One whole split into parts: a single bar with 2px gaps, then a legend that names every part with its count and share. */
function Segmented({ rows, total, fmt }: { rows: Bar[]; total: number; fmt: (n: number) => string }) {
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-1.5">
        <span className="text-[22px] leading-7 font-semibold tracking-tight text-ink tabular-nums">{fmt(total)}</span>
        <span className="text-[12px] text-muted">in total</span>
      </div>
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={rows.map((r) => `${r.label} ${r.value}`).join(', ')}>
        {rows.map((r, i) => (
          <div
            key={r.label}
            title={`${r.label}: ${fmt(r.value)} (${share(r.value, total)})`}
            className="h-full transition-opacity first:rounded-l-full last:rounded-r-full hover:opacity-80"
            style={{ width: `${(r.value / (total || 1)) * 100}%`, background: SERIES[i], minWidth: 4 }}
          />
        ))}
      </div>
      <ul className="mt-3.5 grid gap-x-5 gap-y-1.5 sm:grid-cols-2">
        {rows.map((r, i) => (
          <li key={r.label} className="flex items-center gap-2 text-[12.5px]" title={`${r.label}: ${fmt(r.value)}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: SERIES[i] }} />
            <span className="min-w-0 flex-1 truncate text-ink-soft">{r.label}</span>
            <span className="font-medium text-ink tabular-nums">{fmt(r.value)}</span>
            <span className="w-9 text-right text-[11.5px] text-muted tabular-nums">{share(r.value, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Ranked list: name, value and share on one line, a thin single-hue bar under it scaled to the largest row. */
function Meters({ rows, total, fmt, money }: { rows: Bar[]; total: number; fmt: (n: number) => string; money?: boolean }) {
  const max = Math.max(1, ...rows.map((r) => r.value || 0))
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label} className="group" title={`${r.label}: ${fmt(r.value)}${r.hint ? ` ${r.hint}` : ''}`}>
          <div className="mb-1 flex items-baseline gap-3 text-[12.5px]">
            <span className="min-w-0 flex-1 truncate text-ink-soft group-hover:text-ink">{r.label}</span>
            <span className="shrink-0 font-medium text-ink tabular-nums">
              {fmt(r.value)}
              {r.hint ? <span className="ml-1 font-normal text-muted">{r.hint}</span> : null}
            </span>
            {!money && rows.length > 1 && <span className="w-9 shrink-0 text-right text-[11.5px] text-muted tabular-nums">{share(r.value, total)}</span>}
          </div>
          <div className="h-1.5 rounded-full bg-sunken">
            <div className="h-1.5 rounded-full transition-[width] duration-500" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: METER }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

const share = (v: number, total: number) => (total ? `${Math.round((v / total) * 100)}%` : '—')

function Lines() {
  return (
    <div className="space-y-3 py-1">
      {[0, 1, 2, 3].map((i) => (
        <div key={i}>
          <Skeleton className="mb-1.5 h-3 w-2/3" />
          <Skeleton className="h-1.5 w-full" />
        </div>
      ))}
    </div>
  )
}
