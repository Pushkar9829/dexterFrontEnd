import { useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Card, CardHeader, DataTable, ErrorState, Loading, StatCard } from '@/ds/ui'
import { BarChart, BarList, DateRange } from '@/ds/kit'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate } from '@/lib/dates'
import { useUrlFilters } from '@/lib/listState'
import { BASE, H, PRIORITY_TONE, daysAgo, dur, fetchPages, istDay, percentile, plural, slaOf, type ApiComplaint } from '../lib'
import { DatePresets, MultiPick, joinList, splitList, useSiteLookup } from './list-tools'

// Management dashboard of the current app, on live data: the same KPIs, charts and priority list for a date
// range and state. Every figure opens the matching list.

// state and project are comma lists (multi-select), the same params the list uses.
const FILTERS = ['view', 'from', 'to', 'state', 'project'] as const
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)
const tat = (c: ApiComplaint) => (c.closedAt ? (new Date(c.closedAt).getTime() - new Date(c.receivedAt).getTime()) / H : 0)
const hours = (h: number) => `${h.toFixed(1)}h`
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—')

function daysBetween(from: string, to: string) {
  const out: string[] = []
  let t = Date.parse(`${from}T12:00:00+05:30`)
  const end = Date.parse(`${to}T12:00:00+05:30`)
  while (t <= end && out.length < 92) {
    out.push(istDay(t))
    t += 86_400_000
  }
  return out
}

export default function Overview() {
  const navigate = useNavigate()
  const { values, params, update } = useUrlFilters(FILTERS)
  const sites = useSiteLookup()
  const from = isDay(values.from) ? values.from : daysAgo(29)
  const to = isDay(values.to) ? values.to : daysAgo(0)
  // Put the default 30-day range in the URL so the date pickers show it (and shared links keep it).
  // "?from=reports" is a report-mode marker: keep report mode (as source=report) when the date replaces it.
  useEffect(() => {
    if (isDay(values.from) || isDay(values.to)) return
    const next: Record<string, string> = { from, to }
    if (values.from === 'reports') next.source = 'report'
    update(next, { replace: true })
  }, [values.from, values.to]) // eslint-disable-line react-hooks/exhaustive-deps
  const states = splitList(values.state)
  const projects = splitList(values.project)
  // The list API takes one state and no project: more than one state, or a project, is applied here.
  const stateParam = states.length === 1 ? states[0] : undefined
  const keep = (c: ApiComplaint) =>
    (states.length < 2 || states.includes(c.state)) && (!projects.length || projects.includes(sites.site(c.atmId)?.projectId ?? ''))
  const len = daysBetween(from, to).length
  const priorFrom = istDay(Date.parse(`${from}T12:00:00+05:30`) - len * 86_400_000)
  const priorTo = istDay(Date.parse(`${from}T12:00:00+05:30`) - 86_400_000)

  const data = useApi(
    () =>
      Promise.all([
        fetchPages<ApiComplaint>('/complaints', { from, to, state: stateParam }).then((r) => ({ ...r, items: r.items.filter(keep) })),
        fetchPages<ApiComplaint>('/complaints', { from: priorFrom, to: priorTo, state: stateParam, status: 'Closed' }, 600).then((r) => ({
          ...r,
          items: r.items.filter(keep),
        })),
        openTotal(),
      ]),
    [from, to, values.state, values.project, sites.projects.length],
  )
  // All open complaints (any date): a count only, so limit 1 per state; a project filter needs the rows.
  async function openTotal() {
    if (projects.length)
      return (await fetchPages<ApiComplaint>('/complaints', { state: stateParam, status: 'Open' }, 5000)).items.filter(keep).length
    const counts = await Promise.all(
      (states.length > 1 ? states : [stateParam]).map((st) =>
        get<Page<ApiComplaint>>('/complaints', { state: st, status: 'Open', limit: 1 }).then((r) => r.total),
      ),
    )
    return counts.reduce((a, b) => a + b, 0)
  }

  const d = useMemo(() => {
    if (!data.data) return null
    const [period, prior, openAll] = data.data
    const all = period.items
    const now = Date.now()
    const open = all.filter((c) => c.status === 'Open')
    const closed = all.filter((c) => c.status === 'Closed')
    const sla = new Map(all.map((c) => [c.complaintId, slaOf(c, now)]))
    const breached = open.filter((c) => sla.get(c.complaintId)!.state === 'Breached')
    const atRisk = open.filter((c) => sla.get(c.complaintId)!.state === 'At risk')
    const pending = open.filter((c) => /pending|awaiting/i.test(c.subStatus))
    const esc = open.filter((c) => c.escalationLevel >= 2)
    const tats = closed.map(tat)
    const avgTat = tats.length ? tats.reduce((a, b) => a + b, 0) / tats.length : null
    const priorTats = prior.items.map(tat)
    const priorAvg = priorTats.length ? priorTats.reduce((a, b) => a + b, 0) / priorTats.length : null
    const within = closed.filter((c) => slaOf(c).state === 'Met').length
    const days = daysBetween(from, to)
    const received = days.map((day) => ({
      label: fmtDate(`${day}T12:00:00+05:30`),
      value: all.filter((c) => istDay(c.receivedAt) === day).length,
    }))
    const closedDaily = days.map((day) => ({
      label: fmtDate(`${day}T12:00:00+05:30`),
      value: closed.filter((c) => c.closedAt && istDay(c.closedAt) === day).length,
    }))
    const byState = Object.entries(
      open.reduce<Record<string, number>>((a, c) => ({ ...a, [c.state || 'Not mapped']: (a[c.state || 'Not mapped'] ?? 0) + 1 }), {}),
    ).sort((a, b) => b[1] - a[1])
    // Repeat: same ATM + category within the 30 days before.
    const repeats = all.filter((c) =>
      all.some(
        (o) =>
          o.complaintId !== c.complaintId &&
          o.atmId === c.atmId &&
          o.category === c.category &&
          new Date(o.receivedAt) < new Date(c.receivedAt) &&
          new Date(c.receivedAt).getTime() - new Date(o.receivedAt).getTime() <= 30 * 24 * H,
      ),
    )
    const byRepeat = Object.entries(
      repeats.reduce<Record<string, number>>((a, c) => ({ ...a, [c.category]: (a[c.category] ?? 0) + 1 }), {}),
    ).sort((a, b) => b[1] - a[1])
    const priority = open
      .filter((c) => c.priority === 'Critical' || ['Breached', 'At risk'].includes(sla.get(c.complaintId)!.state))
      .sort((a, b) => sla.get(a.complaintId)!.left - sla.get(b.complaintId)!.left)
    const escAt = (c: ApiComplaint) =>
      new Date(c.escalations.filter((e) => e.level === c.escalationLevel).at(-1)?.at ?? c.receivedAt).getTime()
    const escLoad = [2, 3].map((lvl) => {
      const list = esc.filter((c) => c.escalationLevel === lvl).sort((a, b) => escAt(a) - escAt(b))
      return { lvl, n: list.length, oldest: list[0], age: list[0] ? now - escAt(list[0]) : 0 }
    })
    return {
      period,
      openAll,
      all,
      open,
      closed,
      breached,
      atRisk,
      pending,
      esc,
      avgTat,
      priorAvg,
      tats,
      within,
      received,
      closedDaily,
      byState,
      repeats,
      byRepeat,
      priority,
      escLoad,
      now,
    }
  }, [data.data, from, to])

  const listLink = (extra: Record<string, string>) => {
    const source = params.get('source')
    const q = new URLSearchParams({
      from,
      to,
      ...(values.state ? { state: values.state } : {}),
      ...(values.project ? { project: values.project } : {}),
      ...(source ? { source } : {}),
      ...extra,
    })
    return `${BASE}?${q.toString()}`
  }
  const openAllQ = new URLSearchParams({
    ...(values.state ? { state: values.state } : {}),
    ...(values.project ? { project: values.project } : {}),
    ...(params.get('source') ? { source: params.get('source')! } : {}),
  }).toString()
  const openAllLink = `${BASE}${openAllQ ? `?${openAllQ}` : ''}`
  // Record links keep report mode (?source=report).
  const recLink = (id: string) => `${BASE}/${encodeURIComponent(id)}${params.get('source') === 'report' ? '?source=report' : ''}`
  const stateOptions = useMemo(
    () => [...new Set([...(d?.all.map((c) => c.state) ?? []), ...sites.allStates])].filter(Boolean).sort(),
    [d, sites.allStates.length],
  ) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="scrollbar-thin -mr-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto pr-1 pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <DatePresets from={from} to={to} allowAny={false} onPick={(r) => update(r)} />
        <DateRange />
        {sites.projects.length || projects.length ? (
          <MultiPick
            allLabel="All projects"
            noun="projects"
            width={260}
            options={sites.projects.map((p) => ({ value: p }))}
            value={projects}
            onChange={(next) => update({ project: joinList(next) })}
          />
        ) : null}
        <MultiPick
          allLabel="All states"
          noun="states"
          options={stateOptions.map((s) => ({ value: s }))}
          value={states}
          onChange={(next) => update({ state: joinList(next) })}
        />
        {d ? (
          <span className="text-xs text-muted">
            {plural(d.all.length, 'complaint')} received {fmtDate(`${from}T12:00:00+05:30`)} – {fmtDate(`${to}T12:00:00+05:30`)} ·{' '}
            {d.open.length} still open
          </span>
        ) : null}
        <Button className="ml-auto" size="sm" variant="secondary" icon="refresh" onClick={data.reload}>
          Refresh
        </Button>
      </div>

      {data.error && !data.data ? (
        <Card>
          <ErrorState message={data.error} onRetry={data.reload} />
        </Card>
      ) : !d ? (
        <Loading />
      ) : (
        <>
          {d.period.truncated ? (
            <Alert tone="info">
              Figures use the latest 1,000 of {d.period.total.toLocaleString('en-IN')} complaints in this range. Narrow the dates for exact
              figures.
            </Alert>
          ) : null}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="Complaints received"
              value={d.all.length}
              hint={`${d.closed.length} closed (${pct(d.closed.length, d.all.length)})`}
              icon="message"
              to={listLink({ tab: 'all' })}
            />
            <StatCard
              label="Open"
              value={d.open.length}
              hint={`${d.open.length - d.pending.length} active · ${d.pending.length} waiting on others`}
              icon="inbox"
              to={listLink({})}
            />
            <StatCard
              label="Critical open"
              value={d.open.filter((c) => c.priority === 'Critical').length}
              hint={`Of ${d.open.length} open`}
              icon="alertTriangle"
              to={listLink({ priority: 'Critical' })}
            />
            <StatCard
              label="SLA at risk / breached"
              value={`${d.atRisk.length} / ${d.breached.length}`}
              hint="Opens the at-risk and breached list"
              icon="clock"
              to={listLink({ quick: 'exposed' })}
            />
            <StatCard
              label="Active escalations"
              value={d.esc.length}
              hint={`${d.escLoad[0].n} at L2 · ${d.escLoad[1].n} at L3`}
              icon="trendingUp"
              to={listLink({ quick: 'escalated' })}
            />
            <StatCard
              label="Average turnaround"
              value={d.avgTat == null ? '—' : hours(d.avgTat)}
              hint={`${plural(d.closed.length, 'closure')}${d.avgTat != null && d.priorAvg != null ? ` · ${d.avgTat <= d.priorAvg ? '↓' : '↑'} ${Math.abs(d.avgTat - d.priorAvg).toFixed(1)}h vs previous period` : ''}`}
              icon="history"
              to={listLink({ tab: 'closed' })}
            />
          </div>

          {d.breached.length ? (
            <Alert
              tone="error"
              title={`${plural(d.breached.length, 'SLA breach', 'SLA breaches')}`}
              action={
                <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => navigate(listLink({ sla: 'breached' }))}>
                  Review breaches
                </Button>
              }
            >
              {d.breached.filter((c) => c.escalationLevel >= 3).length} reached L3. Confirm an accountable owner and a restoration time for
              each.
            </Alert>
          ) : (
            <Alert tone="success">All open complaints in this range are within their resolution SLA.</Alert>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Received per day" description={`${d.all.length} in range`} />
              <div className="p-4">
                <BarChart series={d.received} />
              </div>
            </Card>
            <Card>
              <CardHeader title="Closed per day" description={`${d.closed.length} closed`} />
              <div className="p-4">
                <BarChart series={d.closedDaily} tone="success" />
              </div>
            </Card>
            <Card>
              <CardHeader title="Open by state" description={`${d.open.length} open`} />
              <div className="p-4">
                {d.byState.length ? (
                  <BarList items={d.byState.slice(0, 6).map(([label, value]) => ({ label, value }))} />
                ) : (
                  <p className="text-body text-muted">No open complaints in this range.</p>
                )}
              </div>
            </Card>
          </div>

          <Card className="flex flex-col overflow-hidden">
            <CardHeader
              title="Needs attention"
              description="Critical, at-risk and breached open complaints, most urgent first"
              action={
                <Link className="text-xs font-medium text-brand-700 hover:underline" to={listLink({ quick: 'attention' })}>
                  Open list
                </Link>
              }
            />
            <DataTable
              rows={d.priority.slice(0, 10)}
              rowKey={(c: ApiComplaint) => c.complaintId}
              onRowClick={(c: ApiComplaint) => navigate(recLink(c.complaintId))}
              minWidth={820}
              empty={<p className="px-4 py-6 text-center text-body text-muted">Nothing critical or at risk.</p>}
              columns={[
                {
                  key: 'id',
                  header: 'Complaint ID',
                  cell: (c: ApiComplaint) => (
                    <span className="block">
                      <span className="block font-medium whitespace-nowrap text-ink tabular-nums">{c.complaintId}</span>
                      <span className="block max-w-[22rem] truncate text-caption text-muted" title={c.title}>
                        {c.title}
                      </span>
                    </span>
                  ),
                },
                {
                  key: 'issue',
                  header: 'Issue / ATM',
                  cell: (c: ApiComplaint) => (
                    <span className="block max-w-[18rem] truncate text-ink-soft">{`${c.subcategory || c.category} · ${c.atmId}`}</span>
                  ),
                },
                { key: 'pri', header: 'Priority', cell: (c: ApiComplaint) => <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge> },
                {
                  key: 'owner',
                  header: 'Owner',
                  cell: (c: ApiComplaint) => c.ownerName ?? <span className="text-warning-700">Unassigned</span>,
                },
                {
                  key: 'sla',
                  header: 'SLA',
                  cell: (c: ApiComplaint) => {
                    const s = slaOf(c, d.now)
                    return (
                      <span className="whitespace-nowrap">
                        <StatusBadge value={s.state} /> <span className="text-caption text-muted">{s.text}</span>
                      </span>
                    )
                  },
                },
                { key: 'esc', header: 'Level', cell: (c: ApiComplaint) => `L${c.escalationLevel}` },
              ]}
            />
            {d.priority.length > 10 ? (
              <p className="border-t border-line px-4 py-2 text-xs text-muted">Showing 10 of {d.priority.length}.</p>
            ) : null}
          </Card>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Recurring issues" description="Same ATM and category within 30 days" />
              <div className="p-4">
                {d.byRepeat.length ? (
                  <BarList items={d.byRepeat.slice(0, 6).map(([label, value]) => ({ label, value }))} />
                ) : (
                  <p className="text-body text-muted">No repeat complaints in this range.</p>
                )}
              </div>
            </Card>
            <Card>
              <CardHeader title="Escalation load" />
              <ul className="divide-y divide-line">
                {d.escLoad.map((e) => (
                  <li key={e.lvl} className="flex items-center justify-between gap-3 px-4 py-2.5 text-body">
                    <span>
                      <span className="font-medium text-ink">L{e.lvl}</span>{' '}
                      <span className="text-muted">{e.lvl === 2 ? 'Regional managers / leads' : 'Operations head'}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-medium text-ink tabular-nums">{e.n} active</span>
                      {e.oldest ? (
                        <Link to={recLink(e.oldest.complaintId)} className="block text-caption text-brand-700 hover:underline">
                          Oldest {e.oldest.complaintId} · {dur(e.age)}
                        </Link>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Turnaround" description="Closed complaints in range" />
              <ul className="divide-y divide-line text-body">
                <li className="flex justify-between px-4 py-2.5">
                  <span className="text-muted">Median / 90th percentile</span>
                  <span className="font-medium text-ink tabular-nums">
                    {d.tats.length ? `${hours(percentile(d.tats, 0.5))} / ${hours(percentile(d.tats, 0.9))}` : '—'}
                  </span>
                </li>
                <li className="flex justify-between px-4 py-2.5">
                  <span className="text-muted">Resolved within SLA</span>
                  <span className="font-medium text-ink tabular-nums">
                    {d.within} of {d.closed.length} · {pct(d.within, d.closed.length)}
                  </span>
                </li>
                <li className="flex justify-between px-4 py-2.5">
                  <span className="text-muted">All open complaints (any date)</span>
                  <Link to={openAllLink} className="font-medium text-brand-700 tabular-nums hover:underline">
                    {d.openAll}
                  </Link>
                </li>
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
