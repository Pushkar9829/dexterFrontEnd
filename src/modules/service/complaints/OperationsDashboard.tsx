// Complaints › Operations (/operations/complaints/operations): one person's work queue for today.
// Current app: pages/complaints/OperationsDashboard.tsx. Same data (complaint store, hydrated from /complaints in API mode)
// and the same actions. Tasks, field visits, vendor and spare dependencies: API mode loads them from /ops-dash/items
// and saves every action there (toast only once the server accepted it); without a backend they stay the current
// app's browser-only enrichments of the complaint store.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { guardAct } from '@/lib/guard'
import { apiEnabled } from '@/lib/api'
import { errMsg } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/lib/useReportMode'
import { actorName } from '@/data/workflow'
import { ownerOptions } from '@/data/complaintsApi'
import {
  CURRENT_USER,
  PRIORITIES,
  atmById,
  complaintStore,
  fmtDT,
  fmtDate,
  fmtDur,
  fmtTime,
  inr,
  isOpen,
  istDay,
  sla,
  statusLabel,
  taskStatus,
  updateComplaint,
  type CSpare,
  type CTask,
  type CVendor,
  type CVisit,
  type Complaint,
  type Priority,
} from '@/data/complaints'
import { statusTone } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, Pagination, Select, StatCard } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { BASE } from '../lib'
import { DashShell, Empty, Entry, TONE, TextBtn, withReport } from './dash-ui'
import { complaintCsv, useNow, useOpsItems, type OpsItemPatch } from './dash-data'
import { Panel } from '@/ds/Panel'
import { SortHeader, nextSort, sortDir } from '@/ds/SortHeader'

type SelectEv = React.ChangeEvent<HTMLSelectElement>
const PRI_RANK: Record<Priority, number> = { Critical: 0, High: 1, Medium: 2, Low: 3 }
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
const words = (n: number) => WORDS[n] ?? String(n)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const short = (iso: string, now: number) => (istDay(iso) === istDay(now) ? `Today, ${fmtTime(iso)}` : fmtDT(iso))
const SPARE_TONE: Record<string, string> = { Approved: 'info' }

export default function OperationsDashboard() {
  const stored = complaintStore.use()
  const srv = useOpsItems(apiEnabled)
  // API mode: the work items come from the server (complaints without any show none); mock mode: the store's own.
  const all = useMemo(
    () =>
      apiEnabled
        ? stored.map((c) => ({ ...c, ...(srv.byComplaint.get(c.id) ?? { tasks: [], visits: [], vendors: [], spares: [] }) }))
        : stored,
    [stored, srv.byComplaint],
  )
  const now = useNow()
  const toast = useToast()
  const { isReport } = useReportMode()
  const rep = (to: string) => withReport(to, isReport)
  // The current app starts on its demo user; with a server it starts on the signed-in user.
  const self = apiEnabled ? actorName() : CURRENT_USER
  const [user, setUser] = useState(self)
  const [pri, setPri] = useState<Priority | ''>('')
  const [showAll, setShowAll] = useState(false)
  const [allVisits, setAllVisits] = useState(false)
  const [sort, setSort] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)

  const d = useMemo(() => {
    const open = all.filter(isOpen).filter((c) => !pri || c.priority === pri)
    const mine = open
      .filter((c) => c.owner === user)
      .sort((a, b) => PRI_RANK[a.priority] - PRI_RANK[b.priority] || sla(a, now).remaining - sla(b, now).remaining)
    const tasks = open
      .flatMap((c) => c.tasks.map((t) => ({ t, c })))
      .filter(({ t }) => t.owner === user && !t.done)
      .sort((a, b) => Date.parse(a.t.due) - Date.parse(b.t.due))
    const overdue = tasks.filter(({ t }) => taskStatus(t, now) === 'Overdue')
    const dueToday = tasks.filter(({ t }) => taskStatus(t, now) === 'Due today')
    const visitsAll = mine
      .flatMap((c) => c.visits.map((v) => ({ v, c })))
      .filter(({ v }) => v.status !== 'Completed')
      .sort((a, b) => Date.parse(a.v.at) - Date.parse(b.v.at))
    const visitsToday = visitsAll.filter(({ v }) => istDay(v.at) === istDay(now))
    const vendors = mine.flatMap((c) => c.vendors.map((v) => ({ v, c }))).filter(({ v }) => v.status === 'Pending')
    const spares = mine.flatMap((c) => c.spares.map((s) => ({ s, c }))).filter(({ s }) => s.status !== 'Delivered')
    const pendingVisits = visitsAll.filter(({ v }) => v.status === 'Awaiting confirmation' || v.status === 'Awaiting spare')
    return { mine, tasks, overdue, dueToday, visitsAll, visitsToday, vendors, spares, pendingVisits }
  }, [all, user, pri, now])

  const owners = useMemo(() => [...new Set([self, ...ownerOptions()])], [self, all]) // eslint-disable-line react-hooks/exhaustive-deps
  const pendingMine = d.mine.filter((c) => statusLabel(c) === 'Pending').length
  const ext = d.vendors.length + d.spares.length + d.pendingVisits.length
  const first = user.split(' ')[0]
  const isMe = user === self

  // Action-required banner: the most exposed complaint of this user.
  const top = d.mine.map((c) => ({ c, s: sla(c, now) })).sort((a, b) => a.s.remaining - b.s.remaining)[0]
  const topVendor = top && top.c.vendors.find((v) => v.status === 'Pending')
  const topVisit = top && top.c.visits.find((v) => v.status !== 'Completed' && istDay(v.at) === istDay(now))

  /** API mode: await the server, then toast; a refusal is shown and nothing changes. */
  const save = async (id: string, body: OpsItemPatch, ok: () => void) => {
    try {
      await srv.update(id, body)
      ok()
    } catch (e) {
      toast.error('Not saved', errMsg(e))
    }
  }
  const taskDone = (c: Complaint, t: CTask) => {
    if (!guardAct('Complaints', 'Edit', 'edit complaints')) return
    if (apiEnabled) return void save(t.id, { done: true }, () => toast.success(`${t.id} marked complete`))
    updateComplaint(
      c.id,
      (x) => ({ tasks: x.tasks.map((y) => (y.id === t.id ? { ...y, done: true } : y)), lastAction: `${t.title} · completed` }),
      { title: 'Task completed', meta: `${actorName()} · ${t.id} · ${t.title}` },
    )
    toast.success(`${t.id} marked complete`)
  }
  const confirmVisit = (c: Complaint, v: CVisit) => {
    if (!guardAct('Complaints', 'Edit', 'edit complaints')) return
    if (apiEnabled)
      return void save(v.id, { status: 'Confirmed', note: `${v.note.split(' · ')[0]} · Confirmed` }, () =>
        toast.success(`${v.id} confirmed with ${v.engineer}`),
      )
    updateComplaint(
      c.id,
      (x) => ({
        visits: x.visits.map((y) => (y.id === v.id ? { ...y, status: 'Confirmed', note: `${y.note.split(' · ')[0]} · Confirmed` } : y)),
      }),
      { title: 'Field visit confirmed', meta: `${actorName()} · ${v.id} · ${fmtDT(v.at)} · ${v.engineer}` },
    )
    toast.success(`${v.id} confirmed with ${v.engineer}`)
  }
  const chase = (c: Complaint, v: CVendor) => {
    if (!guardAct('Complaints', 'Edit', 'edit complaints')) return
    if (apiEnabled) return void save(v.id, { chase: true }, () => toast.success(`${v.vendor} chased`, `Logged on ${c.id}`))
    const at = new Date(now).toISOString()
    updateComplaint(
      c.id,
      (x) => ({
        vendors: x.vendors.map((y) =>
          y.id === v.id ? { ...y, lastChased: at, log: [...y.log, `${fmtDT(at)} · Chased by ${actorName()}`] } : y,
        ),
        lastAction: `${v.vendor} chased for ${v.item.toLowerCase()}`,
      }),
      { title: 'Vendor chased', meta: `${actorName()} · ${v.vendor} · ${v.item}` },
    )
    toast.success(`${v.vendor} chased`, `Logged on ${c.id}`)
  }
  const vendorReceived = (c: Complaint, v: CVendor) => {
    if (!guardAct('Complaints', 'Edit', 'edit complaints')) return
    if (apiEnabled) return void save(v.id, { status: 'Received' }, () => toast.success(`${v.item} received from ${v.vendor}`))
    updateComplaint(
      c.id,
      (x) => ({
        vendors: x.vendors.map((y) => (y.id === v.id ? { ...y, status: 'Received', log: [...y.log, `${fmtDT(now)} · Received`] } : y)),
        lastAction: `${v.vendor} · ${v.item} received`,
      }),
      { title: 'Vendor dependency cleared', meta: `${actorName()} · ${v.vendor} · ${v.item}` },
    )
    toast.success(`${v.item} received from ${v.vendor}`)
  }
  const spareStep = (c: Complaint, s: CSpare) => {
    if (!guardAct('Complaints', 'Edit', 'edit complaints')) return
    const next: CSpare['status'] = s.status === 'Awaiting approval' ? 'Approved' : s.status === 'Approved' ? 'In transit' : 'Delivered'
    if (apiEnabled) return void save(s.id, { status: next }, () => toast.success(`${s.part} · ${next}`))
    updateComplaint(
      c.id,
      (x) => ({
        spares: x.spares.map((y) => (y.id === s.id ? { ...y, status: next } : y)),
        subStatus: next === 'Delivered' ? 'In progress' : x.subStatus,
        lastAction: `${s.part} ${next.toLowerCase()}`,
      }),
      {
        title: next === 'Approved' ? 'Spare approved' : `Spare ${next.toLowerCase()}`,
        meta: `${actorName()} · ${s.part} · ${s.model} · ${s.depot}${s.cost ? ` · ${inr(s.cost)}` : ''}`,
      },
    )
    toast.success(`${s.part} · ${next}`)
  }

  // Next commitments (today, after now)
  const commitments = [
    ...d.vendors
      .filter(({ v }) => v.expectedBy && Date.parse(v.expectedBy) >= now - 3_600_000)
      .map(({ v, c }) => ({
        at: v.expectedBy!,
        title: 'Vendor follow-up',
        meta: `${first} · ${c.id} · Escalate if ${v.item.toLowerCase().includes('dispatch') ? 'dispatch' : v.item.toLowerCase()} is not confirmed`,
      })),
    ...d.tasks
      .filter(({ t }) => Date.parse(t.due) >= now && istDay(t.due) === istDay(now))
      .map(({ t, c }) => ({ at: t.due, title: t.title, meta: `${c.id} · ${t.id}` })),
    ...d.visitsToday
      .filter(({ v }) => Date.parse(v.at) >= now)
      .map(({ v, c }) => ({ at: v.at, title: `Field visit · ${v.purpose}`, meta: `${c.id} · ${v.engineer}` })),
    { at: `${istDay(now)}T17:30:00+05:30`, title: 'Team handover', meta: 'Record ETAs for all unresolved critical complaints' },
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))

  const nextAction = (c: Complaint) =>
    c.tasks.filter((t) => !t.done).sort((a, b) => Date.parse(a.due) - Date.parse(b.due))[0]?.title ?? c.lastAction
  const sorted = useMemo(() => {
    if (!sort) return d.mine
    const desc = sort.startsWith('-')
    const key = sort.replace(/^-/, '')
    const val = (c: Complaint): string | number =>
      key === 'priority' ? PRI_RANK[c.priority] : key === 'due' ? sla(c, now).remaining : key === 'id' ? c.id : statusLabel(c)
    return [...d.mine].sort((a, b) => {
      const x = val(a)
      const y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1)
    })
  }, [d.mine, sort, now])
  const shown = showAll ? sorted.slice((page - 1) * limit, page * limit) : sorted.slice(0, 6)
  const head = (label: string, field: string) => (
    <SortHeader label={label} dir={sortDir(sort, field)} onSort={() => (setSort(nextSort(sort, field)), setPage(1))} />
  )
  const cols = [
    {
      key: 'id',
      header: head('Complaint ID', 'id'),
      cell: (c: Complaint) => (
        <Link to={rep(`${BASE}/${encodeURIComponent(c.id)}`)} className="font-medium text-brand-700 hover:underline">
          {c.id}
        </Link>
      ),
    },
    { key: 'issue', header: 'Issue / ATM', cell: (c: Complaint) => `${c.subcategory} · ${c.atmId}` },
    {
      key: 'priority',
      header: head('Priority', 'priority'),
      cell: (c: Complaint) => (
        <Badge
          tone={c.priority === 'Critical' ? 'danger' : c.priority === 'High' ? 'warning' : c.priority === 'Medium' ? 'info' : 'neutral'}
        >
          {c.priority}
        </Badge>
      ),
    },
    { key: 'next', header: 'Next action', cell: (c: Complaint) => <span className="line-clamp-2">{nextAction(c)}</span> },
    {
      key: 'due',
      header: head('Due / SLA', 'due'),
      cell: (c: Complaint) => {
        const s = sla(c, now)
        return <Badge tone={TONE[s.tone] ?? 'neutral'}>{s.label}</Badge>
      },
    },
    { key: 'status', header: head('Status', 'status'), cell: (c: Complaint) => statusLabel(c) },
  ]

  const exportAll = () =>
    downloadCsv(
      `my-work-${user.replace(' ', '-')}`,
      ['Type', 'Reference', 'Complaint', 'Detail', 'Due / time', 'Status'],
      [
        ...d.mine.map((c) => ['Complaint', c.id, c.id, `${c.subcategory} · ${c.atmId}`, sla(c, now).label, statusLabel(c)]),
        ...d.tasks.map(({ t, c }) => ['Task', t.id, c.id, t.title, fmtDT(t.due), taskStatus(t, now)]),
        ...d.visitsAll.map(({ v, c }) => ['Field visit', v.id, c.id, `${v.purpose} · ${v.engineer}`, fmtDT(v.at), v.status]),
        ...d.vendors.map(({ v, c }) => [
          'Vendor',
          v.id,
          c.id,
          `${v.vendor} · ${v.item}`,
          v.expectedBy ? fmtDT(v.expectedBy) : '',
          v.status,
        ]),
        ...d.spares.map(({ s, c }) => ['Spare', s.id, c.id, `${s.part} · ${s.model} · ${s.depot}`, s.eta ? fmtDT(s.eta) : '', s.status]),
      ],
    )

  const visits = allVisits ? d.visitsAll : d.visitsToday
  return (
    <DashShell
      view="operations"
      title="Operations"
      sub={`${first}'s work queues, commitments and external dependencies for today.`}
      onExport={exportAll}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Select
          className="w-64!"
          aria-label="Work queue of"
          value={user}
          onChange={(e: SelectEv) => {
            setUser(e.target.value)
            setShowAll(false)
            setPage(1)
          }}
        >
          {owners.map((o) => (
            <option key={o} value={o}>
              {o}
              {o === self ? ' · My work' : ''}
            </option>
          ))}
        </Select>
        <Badge tone="info">Today · {fmtDate(now)}</Badge>
        <Select
          className="w-44!"
          aria-label="Priority"
          value={pri}
          onChange={(e: SelectEv) => (setPri(e.target.value as Priority | ''), setPage(1))}
        >
          <option value="">All priorities</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p} priority
            </option>
          ))}
        </Select>
        <span className="text-xs text-muted">{isMe ? 'Your assigned work' : `${user}'s assigned work`} · India operations</span>
      </div>
      {apiEnabled ? (
        srv.error ? (
          <Alert
            tone="danger"
            title="Work items could not be loaded"
            className="mb-3"
            action={
              <TextBtn icon="refresh" variant="secondary" onClick={srv.reload}>
                Retry
              </TextBtn>
            }
          >
            {srv.error}. Tasks, field visits, vendor and spare dependencies below are empty until they load.
          </Alert>
        ) : srv.loading ? (
          <p className="mb-3 text-label text-muted">Loading tasks, field visits, vendor and spare dependencies…</p>
        ) : null
      ) : (
        <Alert tone="warning" title="Demo data — not saved to the server" className="mb-3">
          Without a backend, complaints, tasks, field visits, vendor and spare dependencies are the current app's sample data kept in this
          browser.
        </Alert>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <StatCard
          label={isMe ? 'My complaints' : 'Assigned complaints'}
          value={d.mine.length}
          hint={`${d.mine.length - pendingMine} active · ${pendingMine} pending dependencies`}
          icon="inbox"
        />
        <StatCard
          label="My open tasks"
          value={d.tasks.length}
          hint={`Across ${new Set(d.tasks.map((x) => x.c.id)).size} assigned complaints`}
          icon="listChecks"
        />
        <StatCard label="Due today" value={d.dueToday.length} hint="Tasks not yet overdue" icon="clock" />
        <StatCard
          label="Overdue tasks"
          value={d.overdue.length}
          tone={d.overdue.length ? 'warning' : undefined}
          hint={<span className={d.overdue.length ? 'text-danger-700' : ''}>Escalate or revise commitment</span>}
          icon="alertTriangle"
        />
        <StatCard
          label="External dependencies"
          value={ext}
          hint={`${d.vendors.length} vendor · ${d.spares.length} spares · ${d.pendingVisits.length} visits`}
          icon="truck"
        />
      </div>

      {top && (top.s.breached || top.s.atRisk) ? (
        <Alert
          tone="warning"
          title="Action required"
          className="mb-4"
          action={
            <Link
              to={rep(`${BASE}/${encodeURIComponent(top.c.id)}`)}
              className="shrink-0 text-xs font-semibold text-brand-700 hover:underline"
            >
              Open complaint
            </Link>
          }
        >
          {top.c.id} is {top.s.breached ? 'SLA-breached' : `due in ${fmtDur(top.s.remaining)}`}.{' '}
          {topVendor
            ? `Chase ${topVendor.vendor.replace(' service desk', '')} ${topVendor.item.toLowerCase().includes('dispatch') ? 'dispatch' : topVendor.item.toLowerCase()}${topVendor.expectedBy ? ` by ${fmtTime(topVendor.expectedBy)}` : ''}${topVisit ? ` to protect ${topVisit.engineer.split(' ')[0]}'s ${fmtTime(topVisit.at)} field visit` : ''}.`
            : `Confirm the restoration ETA with ${atmById(top.c.atmId)?.engineer ?? 'the engineer'}.`}
        </Alert>
      ) : (
        <Alert tone="info" title="On track" className="mb-4">
          No breached or at-risk complaints in this queue.
        </Alert>
      )}

      <Card className="mb-4 flex flex-col">
        <CardHeader
          title={isMe ? 'My complaints' : `${first}'s complaints`}
          description={`Showing ${shown.length} of ${d.mine.length} assigned · Priority order`}
          icon="inbox"
          action={
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() =>
                  guardAct('Complaints', 'Export', 'export complaints') && complaintCsv(`complaints-${user.replace(' ', '-')}`, d.mine, now)
                }
              >
                CSV
              </Button>
              {d.mine.length > 6 ? (
                <Button icon="eye" variant="brand-outline" size="sm" onClick={() => (setShowAll((s) => !s), setPage(1))}>
                  {showAll ? 'Show fewer' : 'View all'}
                </Button>
              ) : null}
            </div>
          }
        />
        <DataTable
          numberFrom={(page - 1) * limit}
          columns={cols}
          rows={shown}
          rowKey={(c: Complaint) => c.id}
          minWidth={900}
          empty={<EmptyState icon="inbox" title="No open complaints assigned." />}
        />
        {showAll ? (
          <Pagination page={page} limit={limit} total={d.mine.length} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} />
        ) : null}
      </Card>

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="My tasks · due and overdue" icon="listChecks">
          {d.tasks.length === 0 ? <Empty>No open tasks.</Empty> : null}
          {d.tasks.slice(0, 6).map(({ t, c }) => {
            const st = taskStatus(t, now)
            const late = st === 'Overdue'
            return (
              <Entry
                key={t.id}
                title={
                  <>
                    {apiEnabled ? (
                      t.id
                    ) : (
                      <Link
                        to={`/communication-hub/team-tasks/my/${encodeURIComponent(t.id)}`}
                        className="hover:text-brand-700 hover:underline"
                      >
                        {t.id}
                      </Link>
                    )}{' '}
                    · {t.title}
                  </>
                }
                status={late ? `Overdue ${fmtDur(now - Date.parse(t.due))}` : st}
                tone={late ? 'danger' : st === 'Due today' ? 'warning' : 'info'}
                meta={
                  <>
                    <Link to={rep(`${BASE}/${encodeURIComponent(c.id)}`)} className="hover:text-brand-700">
                      {c.id}
                    </Link>{' '}
                    · {t.dependency} · Due {short(t.due, now).replace(/^Today/, 'today')}
                  </>
                }
                action={
                  <TextBtn icon="check" variant="success-outline" onClick={() => taskDone(c, t)}>
                    Mark done
                  </TextBtn>
                }
              />
            )
          })}
        </Panel>

        <Panel
          title="Today's field coordination"
          icon="truck"
          action={<TextBtn onClick={() => setAllVisits((s) => !s)}>{allVisits ? 'Show today only' : 'Open visit planner'}</TextBtn>}
        >
          {visits.length === 0 ? <Empty>No field visits {allVisits ? 'planned' : 'today'}.</Empty> : null}
          {visits.map(({ v, c }) => {
            const a = atmById(c.atmId)
            return (
              <Entry
                key={v.id}
                title={`${allVisits ? fmtDT(v.at) : fmtTime(v.at)} · ${a?.siteId ?? c.atmId} · ${a?.city ?? ''}`}
                status={v.status === 'Awaiting confirmation' ? 'Confirmation due' : v.status}
                tone={v.status === 'Confirmed' ? 'success' : v.status === 'Scheduled' ? 'info' : 'warning'}
                meta={`${c.id} · ${v.engineer} · ${v.purpose}`}
                action={
                  v.status === 'Awaiting confirmation' || v.status === 'Scheduled' ? (
                    <TextBtn icon="check" variant="success-outline" onClick={() => confirmVisit(c, v)}>
                      Mark confirmed
                    </TextBtn>
                  ) : null
                }
              />
            )
          })}
          <p className="mt-2 text-caption leading-4 text-muted">
            {d.pendingVisits.length
              ? `${cap(words(d.pendingVisits.length))} pending visit${d.pendingVisits.length > 1 ? 's are' : ' is'} included in your ${words(ext)} external dependencies.`
              : 'No visits are waiting on confirmation.'}{' '}
            {d.visitsToday.some(({ v }) => v.status === 'Confirmed') ? 'The confirmed visit is ready to proceed.' : ''}
          </p>
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title={`Vendor dependencies · ${d.vendors.length}`} icon="store">
          {d.vendors.length === 0 ? <Empty>No pending vendor dependencies.</Empty> : null}
          {d.vendors.map(({ v, c }) => (
            <Entry
              key={v.id}
              title={`${v.vendor.replace(/ service desk$/, '')} · ${v.item}`}
              status={v.status}
              tone="warning"
              meta={
                <span title={v.log.length > 0 ? `Log: ${v.log.at(-1)}` : undefined}>
                  {c.id} · {v.lastChased ? `Last chased ${fmtTime(v.lastChased)}` : 'Not chased yet'}
                  {v.expectedBy ? ` · Expected by ${fmtTime(v.expectedBy)}` : ''}
                </span>
              }
              action={
                <span className="flex gap-3">
                  <TextBtn icon="bell" variant="secondary" onClick={() => chase(c, v)}>
                    Chase
                  </TextBtn>
                  <TextBtn icon="check" variant="success-outline" onClick={() => vendorReceived(c, v)}>
                    Received
                  </TextBtn>
                </span>
              }
            />
          ))}
        </Panel>
        <Panel title={`Spare parts · ${d.spares.length}`} icon="wrench">
          {d.spares.length === 0 ? <Empty>No spares outstanding.</Empty> : null}
          {d.spares.map(({ s, c }) => (
            <Entry
              key={s.id}
              title={`${s.part} · ${s.model}`}
              status={s.status === 'Awaiting approval' ? 'Approval' : s.status}
              tone={statusTone(s.status, SPARE_TONE)}
              meta={
                <>
                  {c.id} · {s.depot}
                  {s.eta ? ` · ETA ${short(s.eta, now)}` : ''}
                  {s.cost ? ` · ${inr(s.cost)}` : ''}
                </>
              }
              action={
                <TextBtn
                  icon={s.status === 'Approved' ? 'truck' : 'check'}
                  variant={s.status === 'Awaiting approval' ? 'success-outline' : 'secondary'}
                  onClick={() => spareStep(c, s)}
                >
                  {s.status === 'Awaiting approval' ? 'Approve' : s.status === 'Approved' ? 'Dispatched' : 'Delivered'}
                </TextBtn>
              }
            />
          ))}
        </Panel>
        <Panel title="Next commitments" icon="calendar">
          {commitments.map((x, i) => (
            <Entry
              key={i}
              title={`${fmtTime(x.at)} · ${x.title}`}
              status={istDay(x.at) === istDay(now) ? 'Today' : fmtDT(x.at)}
              tone={Date.parse(x.at) < now ? 'danger' : 'neutral'}
              meta={x.meta}
            />
          ))}
        </Panel>
      </div>
    </DashShell>
  )
}
