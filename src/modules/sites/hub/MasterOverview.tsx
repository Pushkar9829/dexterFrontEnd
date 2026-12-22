// Master Data › Overview (v2 of pages/masterdata/hub/MasterOverview), at /master-data and /master-data/overview: the
// mapping registers. The monitoring below is its own page, Sites & Projects › Site setup tracker (/master-data/setup-tracker):
// AI-based monitoring of completion and pendency across every FR site (§11): department-wise, AI pending tasks, AI
// insights (§11.2 questions), employee-wise, completion prediction (estimate) and pending alerts with reminders from the
// Task department. Figures are computed from the live Site Master; reminders live in the hub store (as in the current app).
import { siteLink } from '@/lib/helpers'
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import {
  COMPLETION_STEPS,
  LEGAL_SEQUENCE,
  accountStatusOf,
  agreementStatusOf,
  completionOf,
  pendingActivities,
  useSites,
  type Department,
  type Site,
} from '@/data/network'
import { useFrMap } from '../masterdata/hub/hooks'
import { currentStage, predictCompletion, STEP_TARGET_DAYS, useHub } from '../masterdata/hub/hubStore'
import {
  loadReminders,
  saveStuckDays,
  sendReminders,
  uniqueByName,
  useRecipients,
  useSiteMetaLoad,
  type Recipient,
  type ReminderInput,
  type SentReminder,
} from '../siteMeta'
import { RecipientPicker } from './RecipientPicker'
import { apiEnabled } from '@/lib/api'
import { Bars } from '../projects/bands'
import { Badge, Button, Card, CardHeader, Field, Input, Modal } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { Status } from '../lib'
import { Strip, StripItem } from '@/ds/Strip'
import { DataTable, FilterSelect, HubLoad, PageShell, TableBar, Tabs, type Col } from './kit'
import { fmtDayTime, fmtDay } from '@/lib/format'
import { Panel } from '@/ds/Panel'
import { Table } from '@/ds/Table'

const TILES = [
  {
    title: 'Engineer mapping',
    sub: 'Map engineers to sites by ATM ID; previous engineer kept in history.',
    to: '/projects/engineer-mapping',
    icon: 'wrench',
    tag: '§12',
  },
  {
    title: 'Manager / RM mapping',
    sub: 'Manager and Relationship Manager mapped to each site.',
    to: '/projects/manager-mapping',
    icon: 'user',
    tag: '§8.7',
  },
  {
    title: 'Staff / team mapping',
    sub: 'SMF / MF / Team Leader / Direct Company parent mapping with approval.',
    to: '/franchise/staff-mapping',
    icon: 'users',
    tag: '§8.6',
  },
  {
    title: 'Masters (dropdown lists)',
    sub: 'Project type, plan, site type, settlement, machine, engineer, TIS and every other dropdown list.',
    to: '/system-configuration/masters-dropdownlist',
    icon: 'layers',
    tag: '§8',
  },
  {
    title: 'TIS register',
    sub: 'Who created the TIS, photos, verification status and remarks.',
    to: '/projects/tis-register',
    icon: 'fileText',
    tag: '§16',
  },
]

const DEPTS: Department[] = ['Project', 'Legal', 'Finance', 'Operations', 'Technical']
const DEPT_ACTIVITIES: Record<Department, string> = {
  Project: 'Site mapping / TIS / Assets delivery / Installation / Inauguration photos',
  Legal: 'LOI / Affidavit / Agreement / PVC / KYC verification',
  Finance: 'Bank account & payout mapping / SD mapping',
  Operations: '1st transaction starting',
  Technical: 'Engineer mapping',
}
const STEP_BY_WORK = new Map(COMPLETION_STEPS.map((c) => [c.label.split(' (')[0], c.key]))

type Tab = 'dept' | 'pending' | 'insights' | 'employee' | 'predict' | 'alerts'
type Act = ReturnType<typeof pendingActivities>[number]

export default function MasterOverview() {
  const role = useRole()
  const tiles = TILES.filter((t) => !routeGate(t.to, role))
  return (
    <PageShell back={false} title="Master data" sub="Mapping registers, category masters, TIS register and the master-data audit log.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="group flex items-start gap-3 rounded-lg border border-line bg-paper p-3.5 shadow-card transition hover:border-line-strong hover:shadow-md"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
              <Icon name={t.icon} size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="text-body font-semibold text-ink group-hover:text-brand-700">{t.title}</span>
                <span className="text-caption text-subtle">{t.tag}</span>
              </span>
              <span className="mt-0.5 block text-xs text-muted">{t.sub}</span>
            </span>
            <Icon name="chevronRight" size={14} className="mt-1 text-subtle" />
          </Link>
        ))}
      </div>
    </PageShell>
  )
}

/** The tracker without its own page frame: shown as a section of the Sites & Projects Overview (the box was merged there). */
export function SetupTrackerPanel() {
  return (
    <HubLoad which={['sites']}>
      <Monitoring />
    </HubLoad>
  )
}

function Monitoring() {
  const { sites } = useSites()
  const frMap = useFrMap()
  const hub = useHub()
  useSiteMetaLoad() // API mode: stuck-day threshold from /site-meta
  const [tab, setTab] = useState<Tab>('dept')
  const frName = useCallback((id: string) => frMap.get(id)?.name ?? id, [frMap])
  const acts = useMemo(() => pendingActivities({ sites }), [sites])
  const completed = useMemo(() => sites.filter((s) => completionOf(s).complete).length, [sites])

  return (
    <>
      <Strip>
        <span
          className="flex items-center gap-1 font-medium text-ink-soft"
          title="Department-wise and employee-wise pendency, missing documents, delays, completion prediction and automatic pending alerts — re-computed every time the data changes."
        >
          <Icon name="sparkles" size={13} /> Dexter AI
        </span>
        <StripItem label="Total sites" value={sites.length.toLocaleString('en-IN')} />
        <StripItem label="Completed" value={completed.toLocaleString('en-IN')} />
        <StripItem label="Incomplete" value={(sites.length - completed).toLocaleString('en-IN')} warn={sites.length - completed > 0} />
        <StripItem label="Pending activities" value={acts.length.toLocaleString('en-IN')} danger={acts.length > 0} />
        <span
          className="min-w-0 truncate text-warning-700"
          title="AI never marks any work Approved or Completed by itself. It only analyses data, identifies pendency and gives suggestions. The final status is updated only by the action and verification of the authorised user of the concerned department (§11.4)."
        >
          AI never marks work Approved or Completed by itself — final status is set only by the authorised user.
        </span>
      </Strip>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'dept', label: 'Department-wise' },
          { key: 'pending', label: 'AI pending tasks', count: acts.length },
          { key: 'insights', label: 'AI insights' },
          { key: 'employee', label: 'Employee-wise' },
          { key: 'predict', label: 'Completion prediction' },
          { key: 'alerts', label: 'Pending alerts' },
        ]}
      />
      {tab === 'dept' ? <DeptView sites={sites} acts={acts} /> : null}
      {tab === 'pending' ? <PendingTable acts={acts} frName={frName} /> : null}
      {tab === 'insights' ? <Insights sites={sites} acts={acts} frName={frName} stuckDays={hub.stuckDays} /> : null}
      {tab === 'employee' ? <EmployeeView acts={acts} /> : null}
      {tab === 'predict' ? <PredictView sites={sites} frName={frName} /> : null}
      {tab === 'alerts' ? <AlertsView acts={acts} frName={frName} reminders={hub.reminders} /> : null}
    </>
  )
}

// ── Department-wise pending overview (§11.1) ───────────────────────────────
function DeptView({ sites, acts }: { sites: Site[]; acts: Act[] }) {
  const rows = useMemo(
    () =>
      DEPTS.map((d) => {
        const a = acts.filter((x) => x.dept === d)
        const byWork = new Map<string, number>()
        a.forEach((x) => byWork.set(x.work, (byWork.get(x.work) ?? 0) + 1))
        let breakdown = [...byWork].map(([w, n]) => `${w}: ${n}`)
        let pending = a.length
        if (d === 'Legal') {
          const docs = LEGAL_SEQUENCE.map((doc) => [doc, sites.filter((s) => s.legal[doc].final !== 'Complete').length] as const)
          breakdown = docs.map(([doc, n]) => `${doc === 'KYC' ? 'KYC verification' : doc}: ${n}`)
          pending = docs.reduce((t, [, n]) => t + n, 0)
        }
        if (d === 'Finance') breakdown.push(`Payout account not mapped: ${sites.filter((s) => s.payout?.status !== 'Mapped').length}`)
        return {
          dept: d,
          activities: DEPT_ACTIVITIES[d],
          pending,
          sites:
            d === 'Legal'
              ? sites.filter((s) => LEGAL_SEQUENCE.some((doc) => s.legal[doc].final !== 'Complete')).length
              : new Set(a.map((x) => x.siteId)).size,
          oldest: a.reduce((m, x) => Math.max(m, x.days), 0),
          onHold: a.filter((x) => x.status === 'On Hold').length,
          breakdown: breakdown.join(' · ') || '—',
        }
      }),
    [sites, acts],
  )
  const download = () =>
    downloadCsv(
      'master-data-department-pending',
      ['Department', 'Key activities', 'Pending items', 'Sites affected', 'Oldest pending (days)', 'On hold', 'Breakdown'],
      rows.map((r) => [r.dept, r.activities, String(r.pending), String(r.sites), String(r.oldest), String(r.onHold), r.breakdown]),
    )
  return (
    <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
      <Panel title="Pending by department" description="Legal counts pending documents; others count pending workflow steps">
        <div className="h-[260px]">
          <Bars
            data={rows.map((r) => ({ name: r.dept, Pending: r.pending }))}
            series={[{ key: 'Pending', label: 'Pending', color: '#1e3f95' }]}
          />
        </div>
      </Panel>
      <Card>
        <CardHeader
          title="Department-wise pending overview"
          action={
            <Button size="sm" variant="secondary" icon="download" onClick={download}>
              Download
            </Button>
          }
        />
        <div className="overflow-x-auto">
          <Table minWidth={680}>
            <thead>
              <tr>
                <th>Department</th>
                <th>Key activities</th>
                <th className="text-right">Pending</th>
                <th className="text-right">Sites</th>
                <th className="text-right">Oldest</th>
                <th className="text-right">On hold</th>
                <th>Breakdown</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.dept}>
                  <td className="font-medium text-ink">{r.dept}</td>
                  <td className="text-ink-soft">{r.activities}</td>
                  <td className="text-right font-semibold tabular-nums">{r.pending}</td>
                  <td className="text-right tabular-nums">{r.sites}</td>
                  <td className="text-right tabular-nums">{r.oldest}d</td>
                  <td className="text-right tabular-nums">{r.onHold}</td>
                  <td className="text-label text-ink-soft">{r.breakdown}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
    </div>
  )
}

// ── AI pending task identification (§11.3) ─────────────────────────────────
function PendingTable({ acts, frName }: { acts: Act[]; frName: (id: string) => string }) {
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('all')
  const [status, setStatus] = useState('all')
  const [user, setUser] = useState('all')
  const [age, setAge] = useState('all')
  const users = useMemo(() => [...new Set(acts.map((a) => a.assignedTo))].sort(), [acts])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return acts
      .filter(
        (a) =>
          (dept === 'all' || a.dept === dept) &&
          (status === 'all' || a.status === status) &&
          (user === 'all' || a.assignedTo === user) &&
          (age === 'all' || a.days > Number(age)),
      )
      .filter((a) => !s || `${a.siteId} ${a.atmId} ${a.frId} ${frName(a.frId)} ${a.work}`.toLowerCase().includes(s))
      .sort((a, b) => b.days - a.days)
  }, [acts, q, dept, status, user, age, frName])
  const cols: Col<Act>[] = [
    {
      key: 'site',
      header: 'Site ID',
      render: (a) => (
        <Link className="font-medium text-brand-700 hover:underline" to={siteLink(a.siteId)}>
          {a.siteId}
        </Link>
      ),
    },
    { key: 'atm', header: 'ATM ID', render: (a) => a.atmId },
    { key: 'fr', header: 'Franchise', render: (a) => frName(a.frId) },
    { key: 'dept', header: 'Department', render: (a) => a.dept },
    { key: 'work', header: 'Pending work', render: (a) => a.work },
    { key: 'user', header: 'Assigned user', render: (a) => a.assignedTo },
    { key: 'since', header: 'Pending since', render: (a) => `${fmtDay(a.since)} · ${a.days}d` },
    { key: 'status', header: 'Status', render: (a) => <Status s={a.status} /> },
  ]
  return (
    <DataTable
      rows={rows}
      cols={cols}
      rowKey={(a) => `${a.siteId}-${a.work}`}
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder="Site ID, ATM ID, franchise…"
          onDownload={() =>
            downloadCsv(
              'master-data-ai-pending-tasks',
              ['Site ID', 'ATM ID', 'Franchise', 'Department', 'Pending work', 'Assigned user', 'Pending since', 'Days', 'Status'],
              rows.map((a) => [
                a.siteId,
                a.atmId,
                frName(a.frId),
                a.dept,
                a.work,
                a.assignedTo,
                a.since.slice(0, 10),
                String(a.days),
                a.status,
              ]),
            )
          }
        >
          <FilterSelect label="Department" value={dept} onChange={setDept} options={DEPTS} />
          <FilterSelect
            label="Status"
            value={status}
            onChange={setStatus}
            options={['Pending', 'In Progress', 'Email Submitted', 'On Hold']}
          />
          <FilterSelect label="Assigned user" value={user} onChange={setUser} options={users} />
          <FilterSelect
            label="Pending for"
            value={age}
            onChange={setAge}
            all="Any age"
            options={[
              { value: '7', label: 'More than 7 days' },
              { value: '15', label: 'More than 15 days' },
              { value: '30', label: 'More than 30 days' },
            ]}
          />
        </TableBar>
      }
    />
  )
}

// ── AI insights (§11.2 questions) ──────────────────────────────────────────
type Insight = { id: string; q: string; headers: string[]; rows: string[][]; linkFirst?: boolean }

function Insights({ sites, acts, frName, stuckDays }: { sites: Site[]; acts: Act[]; frName: (id: string) => string; stuckDays: number }) {
  const toast = useToast()
  const [daysInput, setDaysInput] = useState(String(stuckDays))
  const [savingDays, setSavingDays] = useState(false)
  useEffect(() => setDaysInput(String(stuckDays)), [stuckDays]) // the server value may arrive after the first render
  const insights = useMemo<Insight[]>(() => {
    const incomplete = sites.filter((s) => !completionOf(s).complete)
    const byFr = new Map<string, Site[]>()
    incomplete.forEach((s) => byFr.set(s.frId, [...(byFr.get(s.frId) ?? []), s]))
    const totalByFr = new Map<string, number>()
    sites.forEach((s) => totalByFr.set(s.frId, (totalByFr.get(s.frId) ?? 0) + 1))
    const stages = incomplete.map((s) => ({ s, c: currentStage(s)! })).filter((x) => x.c)
    const deptMap = new Map<string, Act[]>()
    acts.forEach((a) => deptMap.set(a.dept, [...(deptMap.get(a.dept) ?? []), a]))
    const userMap = new Map<string, Act[]>()
    acts.forEach((a) => userMap.set(a.assignedTo, [...(userMap.get(a.assignedTo) ?? []), a]))
    const docRows: string[][] = []
    sites.forEach((s) =>
      LEGAL_SEQUENCE.forEach((d) => {
        const t = s.legal[d]
        if (t.upload === 'Pending' || t.verification === 'Re-upload Required' || t.verification === 'Rejected')
          docRows.push([s.siteId, frName(s.frId), d === 'PVC' ? 'Police Verification (PVC)' : d, t.upload, t.verification])
      }),
    )
    sites.forEach((s) => {
      if (!s.tis && s.steps.tis?.status !== 'Not Started')
        docRows.push([s.siteId, frName(s.frId), 'TIS photos / reference', 'Pending', '—'])
    })
    const accByFr = new Map<string, Site[]>()
    sites.filter((s) => accountStatusOf(s) !== 'Mapped').forEach((s) => accByFr.set(s.frId, [...(accByFr.get(s.frId) ?? []), s]))
    const list = (ids: string[]) => (ids.length > 4 ? `${ids.slice(0, 4).join(', ')} +${ids.length - 4}` : ids.join(', '))
    const target = (k: string) => STEP_TARGET_DAYS[k] ?? 7
    return [
      {
        id: 'fr',
        q: "Which FR's sites are still incomplete?",
        headers: ['FR ID', 'Franchise', 'Incomplete sites', 'Total sites', 'Site IDs'],
        rows: [...byFr]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([id, ss]) => [id, frName(id), String(ss.length), String(totalByFr.get(id) ?? 0), list(ss.map((s) => s.siteId))]),
      },
      {
        id: 'step',
        q: 'Which project step is pending for each site?',
        linkFirst: true,
        headers: ['Site ID', 'Franchise', 'Pending step', 'Department', 'Status', 'Assigned user', 'Days'],
        rows: stages.map(({ s, c }) => [s.siteId, frName(s.frId), c.label.split(' (')[0], c.dept, c.status, c.assignedTo, String(c.days)]),
      },
      {
        id: 'dept',
        q: 'Which department has not finished its work?',
        headers: ['Department', 'Pending items', 'Sites affected', 'On hold', 'Oldest (days)'],
        rows: [...deptMap]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([d, a]) => [
            d,
            String(a.length),
            String(new Set(a.map((x) => x.siteId)).size),
            String(a.filter((x) => x.status === 'On Hold').length),
            String(Math.max(...a.map((x) => x.days))),
          ]),
      },
      {
        id: 'user',
        q: 'Which employee / user has work pending?',
        headers: ['User', 'Department', 'Pending items', 'Oldest (days)'],
        rows: [...userMap]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([u, a]) => [u, [...new Set(a.map((x) => x.dept))].join(', '), String(a.length), String(Math.max(...a.map((x) => x.days)))]),
      },
      {
        id: 'doc',
        q: 'Which document has not been uploaded (or must be re-uploaded)?',
        linkFirst: true,
        headers: ['Site ID', 'Franchise', 'Document', 'Upload', 'Verification'],
        rows: docRows,
      },
      {
        id: 'agr',
        q: "Which site's Agreement is pending?",
        linkFirst: true,
        headers: ['Site ID', 'Franchise', 'Upload', 'Verification', 'Final'],
        rows: sites
          .filter((s) => agreementStatusOf(s) === 'Pending')
          .map((s) => [s.siteId, frName(s.frId), s.legal.Agreement.upload, s.legal.Agreement.verification, s.legal.Agreement.final]),
      },
      {
        id: 'acc',
        q: "Which franchise's bank account mapping is pending?",
        headers: ['FR ID', 'Franchise', 'Sites pending', 'No account', 'Approval pending', 'Site IDs'],
        rows: [...accByFr]
          .sort((a, b) => b[1].length - a[1].length)
          .map(([id, ss]) => [
            id,
            frName(id),
            String(ss.length),
            String(ss.filter((s) => !s.account).length),
            String(ss.filter((s) => s.account && s.account.approval !== 'Approved').length),
            list(ss.map((s) => s.siteId)),
          ]),
      },
      {
        id: 'eng',
        q: 'Which site has no engineer mapped?',
        linkFirst: true,
        headers: ['Site ID', 'ATM ID', 'Franchise', 'State', 'Engineer mapping step'],
        rows: sites
          .filter((s) => !s.engineer)
          .map((s) => [s.siteId, s.atmId, frName(s.frId), s.state, s.steps.engineerMapping?.status ?? '—']),
      },
      {
        id: 'stuck',
        q: `Which sites are stuck in one stage for more than ${stuckDays} days?`,
        linkFirst: true,
        headers: ['Site ID', 'Franchise', 'Stage', 'Status', 'Since', 'Days'],
        rows: stages
          .filter(({ c }) => c.status !== 'Not Started' && c.days > stuckDays)
          .sort((a, b) => b.c.days - a.c.days)
          .map(({ s, c }) => [s.siteId, frName(s.frId), c.label.split(' (')[0], c.status, c.since.slice(0, 10), String(c.days)]),
      },
      {
        id: 'delay',
        q: 'Which projects are delayed beyond the set time?',
        linkFirst: true,
        headers: ['Site ID', 'Project ID', 'Franchise', 'Stage', 'Target days', 'Actual days', 'Delay (days)'],
        rows: stages
          .filter(({ c }) => c.status !== 'Not Started' && c.days > target(c.key))
          .sort((a, b) => b.c.days - target(b.c.key) - (a.c.days - target(a.c.key)))
          .map(({ s, c }) => [
            s.siteId,
            s.projectId,
            frName(s.frId),
            c.label.split(' (')[0],
            String(target(c.key)),
            String(c.days),
            String(c.days - target(c.key)),
          ]),
      },
    ]
  }, [sites, acts, stuckDays, frName])

  const applyDays = async () => {
    if (savingDays) return
    const n = Number(daysInput)
    if (!Number.isInteger(n) || n < 1 || n > 365) return toast.error('Enter a whole number of days between 1 and 365')
    setSavingDays(true)
    const res = await saveStuckDays(n)
    setSavingDays(false)
    if (!res.ok) return toast.error('Threshold not saved', res.error)
    toast.success(`Stuck-stage threshold set to ${n} days`)
  }

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-end gap-3 px-4 py-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-ink-soft">Stuck-stage threshold (days)</span>
          <Input
            type="number"
            min={1}
            max={365}
            className="w-28!"
            value={daysInput}
            onChange={(e: { target: { value: string } }) => setDaysInput(e.target.value)}
          />
        </label>
        <Button size="md" loading={savingDays} disabled={savingDays} onClick={() => void applyDays()}>
          Apply
        </Button>
        <p className="text-label text-muted">
          Delay uses a target number of days per step (e.g. TIS {STEP_TARGET_DAYS.tis}d, Legal {STEP_TARGET_DAYS.legal}d, Engineer mapping{' '}
          {STEP_TARGET_DAYS.engineerMapping}d).
        </p>
      </Card>
      {insights.map((i, n) => (
        <InsightBlock key={i.id} n={n + 1} insight={i} />
      ))}
    </div>
  )
}

function InsightBlock({ n, insight }: { n: number; insight: Insight }) {
  const [open, setOpen] = useState(n === 1)
  const [q, setQ] = useState('')
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? insight.rows.filter((r) => r.join(' ').toLowerCase().includes(s)) : insight.rows
  }, [insight.rows, q])
  const cols: Col<string[]>[] = insight.headers.map((h, i) => ({
    key: h,
    header: h,
    render: (r) =>
      i === 0 && insight.linkFirst ? (
        <Link to={siteLink(r[0])} className="font-medium text-brand-700 hover:underline">
          {r[0]}
        </Link>
      ) : (
        r[i]
      ),
  }))
  return (
    <Card>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken/60"
      >
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-brand-600 text-caption font-bold text-white">{n}</span>
        <span className="flex-1 text-body font-semibold text-ink">{insight.q}</span>
        <Badge tone={insight.rows.length ? 'warning' : 'success'}>{insight.rows.length ? `${insight.rows.length} found` : 'None'}</Badge>
        <Icon name={open ? 'chevronDown' : 'chevronRight'} size={16} className="text-subtle" />
      </button>
      {open ? (
        <div className="border-t border-line p-3">
          <DataTable
            rows={rows}
            cols={cols}
            rowKey={(r) => r.join('|')}
            pageSize={10}
            toolbar={
              <TableBar search={q} onSearch={setQ} onDownload={() => downloadCsv(`ai-insight-${insight.id}`, insight.headers, rows)} />
            }
          />
        </div>
      ) : null}
    </Card>
  )
}

// ── Employee-wise pending analysis ─────────────────────────────────────────
type EmpRow = {
  user: string
  depts: string
  total: number
  pending: number
  inProgress: number
  onHold: number
  oldest: number
  avg: number
  overTarget: number
}
function EmployeeView({ acts }: { acts: Act[] }) {
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('all')
  const all = useMemo<EmpRow[]>(() => {
    const m = new Map<string, Act[]>()
    acts.forEach((a) => m.set(a.assignedTo, [...(m.get(a.assignedTo) ?? []), a]))
    return [...m]
      .map(([user, a]) => ({
        user,
        depts: [...new Set(a.map((x) => x.dept))].join(', '),
        total: a.length,
        pending: a.filter((x) => x.status === 'Pending').length,
        inProgress: a.filter((x) => x.status === 'In Progress' || x.status === 'Email Submitted').length,
        onHold: a.filter((x) => x.status === 'On Hold').length,
        oldest: Math.max(...a.map((x) => x.days)),
        avg: Math.round(a.reduce((t, x) => t + x.days, 0) / a.length),
        overTarget: a.filter((x) => x.days > (STEP_TARGET_DAYS[STEP_BY_WORK.get(x.work) ?? ''] ?? 7)).length,
      }))
      .sort((a, b) => b.total - a.total)
  }, [acts])
  const rows = useMemo(
    () => all.filter((r) => (dept === 'all' || r.depts.includes(dept)) && r.user.toLowerCase().includes(q.trim().toLowerCase())),
    [all, q, dept],
  )
  const cols: Col<EmpRow>[] = [
    { key: 'u', header: 'Employee / user', render: (r) => <span className="font-medium text-ink">{r.user}</span> },
    { key: 'd', header: 'Department', render: (r) => r.depts },
    { key: 't', header: 'Total pending', render: (r) => <b>{r.total}</b> },
    { key: 'p', header: 'Pending', render: (r) => r.pending },
    { key: 'i', header: 'In progress / submitted', render: (r) => r.inProgress },
    { key: 'h', header: 'On hold', render: (r) => r.onHold },
    { key: 'o', header: 'Beyond target', render: (r) => (r.overTarget ? <Badge tone="danger">{r.overTarget}</Badge> : '0') },
    { key: 'a', header: 'Avg age (days)', render: (r) => r.avg },
    { key: 'x', header: 'Oldest (days)', render: (r) => r.oldest },
  ]
  return (
    <div className="space-y-4">
      <Panel title="Pending work per employee" description="Top 12 by open items">
        <div className="h-[240px]">
          <Bars
            data={all.slice(0, 12).map((r) => ({ name: r.user, 'Pending items': r.total }))}
            series={[{ key: 'Pending items', label: 'Pending items', color: '#1e3f95' }]}
          />
        </div>
      </Panel>
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(r) => r.user}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Employee name…"
            onDownload={() =>
              downloadCsv(
                'master-data-employee-pending',
                ['User', 'Department', 'Total', 'Pending', 'In progress/submitted', 'On hold', 'Beyond target', 'Avg days', 'Oldest days'],
                rows.map((r) => [
                  r.user,
                  r.depts,
                  String(r.total),
                  String(r.pending),
                  String(r.inProgress),
                  String(r.onHold),
                  String(r.overTarget),
                  String(r.avg),
                  String(r.oldest),
                ]),
              )
            }
          >
            <FilterSelect label="Department" value={dept} onChange={setDept} options={DEPTS} />
          </TableBar>
        }
      />
    </div>
  )
}

// ── Completion prediction (heuristic estimate) ─────────────────────────────
type PredRow = { site: Site; stage: string; status: string; stepsLeft: number; days: number; eta: string; confidence: string }
function PredictView({ sites, frName }: { sites: Site[]; frName: (id: string) => string }) {
  const [q, setQ] = useState('')
  const [band, setBand] = useState('all')
  const [conf, setConf] = useState('all')
  const all = useMemo<PredRow[]>(
    () =>
      sites
        .map((s): PredRow | null => {
          const p = predictCompletion(s)
          const c = currentStage(s)
          return p && c
            ? {
                site: s,
                stage: c.label.split(' (')[0],
                status: c.status,
                stepsLeft: p.stepsLeft,
                days: p.days,
                eta: p.eta,
                confidence: p.confidence,
              }
            : null
        })
        .filter((x): x is PredRow => x !== null)
        .sort((a, b) => a.days - b.days),
    [sites],
  )
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        (band === 'all' || (band === '30' ? r.days <= 30 : band === '60' ? r.days > 30 && r.days <= 60 : r.days > 60)) &&
        (conf === 'all' || r.confidence === conf) &&
        (!s || `${r.site.siteId} ${r.site.atmId} ${frName(r.site.frId)}`.toLowerCase().includes(s)),
    )
  }, [all, q, band, conf, frName])
  const cols: Col<PredRow>[] = [
    {
      key: 's',
      header: 'Site ID',
      render: (r) => (
        <Link to={siteLink(r.site.siteId)} className="font-medium text-brand-700 hover:underline">
          {r.site.siteId}
        </Link>
      ),
    },
    { key: 'f', header: 'Franchise', render: (r) => frName(r.site.frId) },
    { key: 'c', header: 'Current stage', render: (r) => r.stage },
    { key: 'st', header: 'Stage status', render: (r) => <Status s={r.status} /> },
    { key: 'l', header: 'Steps left', render: (r) => `${r.stepsLeft} / ${COMPLETION_STEPS.length}` },
    { key: 'd', header: 'Est. days', render: (r) => `~${r.days}` },
    { key: 'e', header: 'Estimated completion', render: (r) => fmtDay(r.eta) },
    {
      key: 'k',
      header: 'Confidence',
      render: (r) => (
        <Badge tone={r.confidence === 'High' ? 'success' : r.confidence === 'Medium' ? 'info' : 'neutral'}>{r.confidence}</Badge>
      ),
    },
  ]
  return (
    <div className="space-y-4">
      <Strip>
        <span
          className="font-medium text-ink-soft"
          title="ETA = remaining target days of the current step + target days of every step still open (+10 days if the current step is On Hold). It is a planning aid — completion is recorded only when the authorised user completes each step."
        >
          Estimate only
        </span>
        <StripItem label="Incomplete sites" value={all.length} />
        <StripItem label="Likely ≤ 30 days" value={all.filter((r) => r.days <= 30).length} />
        <StripItem label="31 – 60 days" value={all.filter((r) => r.days > 30 && r.days <= 60).length} />
        <StripItem label="> 60 days" value={all.filter((r) => r.days > 60).length} warn />
      </Strip>
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(r) => r.site.siteId}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Site ID, ATM ID, franchise…"
            onDownload={() =>
              downloadCsv(
                'master-data-completion-estimate',
                [
                  'Site ID',
                  'Franchise',
                  'Current stage',
                  'Stage status',
                  'Steps left',
                  'Estimated days',
                  'Estimated completion',
                  'Confidence',
                ],
                rows.map((r) => [
                  r.site.siteId,
                  frName(r.site.frId),
                  r.stage,
                  r.status,
                  String(r.stepsLeft),
                  String(r.days),
                  r.eta.slice(0, 10),
                  r.confidence,
                ]),
              )
            }
          >
            <FilterSelect
              label="Expected in"
              value={band}
              onChange={setBand}
              all="Any time"
              options={[
                { value: '30', label: 'Within 30 days' },
                { value: '60', label: '31 – 60 days' },
                { value: '61', label: 'More than 60 days' },
              ]}
            />
            <FilterSelect label="Confidence" value={conf} onChange={setConf} options={['High', 'Medium', 'Low']} />
          </TableBar>
        }
      />
    </div>
  )
}

// ── Automatic pending alerts + reminders from the Task department ──────────
type AlertRow = Act & { priority: 'High' | 'Medium'; target: number; key: string; lastReminder?: string; reminders: number }
type Reminder = SentReminder
function AlertsView({ acts, frName, reminders }: { acts: Act[]; frName: (id: string) => string; reminders: Reminder[] }) {
  const toast = useToast()
  const [q, setQ] = useState('')
  const [prio, setPrio] = useState('all')
  const [dept, setDept] = useState('all')
  const [rq, setRq] = useState('')
  const [sending, setSending] = useState(false)
  const [remError, setRemError] = useState<string | null>(null)
  useEffect(() => {
    // API mode: reminders live on the server (GET /site-meta/reminders)
    loadReminders()
      .then(() => setRemError(null))
      .catch((e: unknown) => setRemError(e instanceof Error ? e.message : 'Could not load reminders'))
  }, [])
  const remIndex = useMemo(() => {
    const m = new Map<string, { last: string; n: number }>()
    reminders.forEach((r) => {
      const k = `${r.siteId}|${r.work}`
      const cur = m.get(k)
      m.set(k, { last: cur && cur.last > r.at ? cur.last : r.at, n: (cur?.n ?? 0) + 1 })
    })
    return m
  }, [reminders])
  const all = useMemo<AlertRow[]>(
    () =>
      acts
        .map((a) => {
          const target = STEP_TARGET_DAYS[STEP_BY_WORK.get(a.work) ?? ''] ?? 7
          if (!(a.days > target) && a.status !== 'On Hold') return null
          const key = `${a.siteId}|${a.work}`
          const r = remIndex.get(key)
          return {
            ...a,
            target,
            key,
            priority: a.status === 'On Hold' || a.days > target * 2 ? 'High' : 'Medium',
            lastReminder: r?.last,
            reminders: r?.n ?? 0,
          } as AlertRow
        })
        .filter((x): x is AlertRow => x !== null)
        .sort((a, b) => (a.priority === b.priority ? b.days - a.days : a.priority === 'High' ? -1 : 1)),
    [acts, remIndex],
  )
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (a) =>
        (prio === 'all' || a.priority === prio) &&
        (dept === 'all' || a.dept === dept) &&
        (!s || `${a.siteId} ${a.atmId} ${frName(a.frId)} ${a.assignedTo} ${a.work}`.toLowerCase().includes(s)),
    )
  }, [all, q, prio, dept, frName])
  const high = rows.filter((a) => a.priority === 'High')

  // Recipients: API mode lists active users (GET /users) so a real person is picked and sent as toUserId. Without a
  // backend, or for a role that cannot list users, the typed name is sent and the server matches it exactly.
  const recipients = useRecipients()
  const [dialog, setDialog] = useState<{ list: AlertRow[]; pick: Recipient | null; name: string } | null>(null)
  const open = (list: AlertRow[]) => {
    if (!list.length) return toast.info('No alerts to remind')
    const one = list.length === 1 ? list[0] : undefined
    setDialog({ list, pick: one ? (uniqueByName(recipients.users, one.assignedTo) ?? null) : null, name: one?.assignedTo ?? '' })
  }
  const base = (a: AlertRow) => ({ siteId: a.siteId, dept: a.dept, work: a.work, pendingDays: a.days })
  /** Bulk: each alert goes to the one user named as its assignee when the list has exactly one; others are name-only. */
  const bulkPlan = useMemo(() => {
    if (!dialog || dialog.list.length < 2) return null
    const items: ReminderInput[] = dialog.list.map((a) => {
      const u = recipients.canList ? uniqueByName(recipients.users, a.assignedTo) : undefined
      return u ? { ...base(a), to: u.name, toUserId: u.userId } : { ...base(a), to: a.assignedTo }
    })
    return { items, matched: items.filter((i) => i.toUserId).length }
  }, [dialog, recipients])

  const send = async () => {
    if (sending || !dialog) return
    const { list } = dialog
    let items: ReminderInput[]
    if (bulkPlan) items = bulkPlan.items
    else if (recipients.canList) {
      if (!dialog.pick) return toast.error('Pick who gets the reminder')
      items = [{ ...base(list[0]), to: dialog.pick.name, toUserId: dialog.pick.userId }]
    } else {
      if (!dialog.name.trim()) return toast.error('Enter who gets the reminder')
      items = [{ ...base(list[0]), to: dialog.name.trim() }]
    }
    setSending(true)
    const res = await sendReminders(items)
    setSending(false)
    if (!res.ok) return toast.error('Reminder not sent', res.error)
    setDialog(null)
    const n = res.data?.count ?? items.length
    const notified = res.data?.notified ?? 0
    if (apiEnabled && notified < n)
      toast.info(
        notified ? `${notified} of ${n} reminders notified in-app` : 'Recorded only — no in-app notification',
        'A reminder notifies the picked user, or — when no one is picked — the one active user whose name matches exactly. The rest are recorded here.',
      )
    toast.success(n === 1 ? `Reminder sent to ${items[0].to} for ${items[0].siteId}` : `${n} reminders sent from the Task department`)
  }

  const cols: Col<AlertRow>[] = [
    { key: 'p', header: 'Priority', render: (a) => <Badge tone={a.priority === 'High' ? 'danger' : 'warning'}>{a.priority}</Badge> },
    {
      key: 's',
      header: 'Site ID',
      render: (a) => (
        <Link to={siteLink(a.siteId)} className="font-medium text-brand-700 hover:underline">
          {a.siteId}
        </Link>
      ),
    },
    { key: 'f', header: 'Franchise', render: (a) => frName(a.frId) },
    { key: 'd', header: 'Department', render: (a) => a.dept },
    { key: 'w', header: 'Pending work', render: (a) => a.work },
    { key: 'u', header: 'Assigned user', render: (a) => a.assignedTo },
    { key: 'a', header: 'Age / target', render: (a) => `${a.days}d / ${a.target}d` },
    { key: 'st', header: 'Status', render: (a) => <Status s={a.status} /> },
    { key: 'r', header: 'Last reminder', render: (a) => (a.lastReminder ? `${fmtDay(a.lastReminder)} (${a.reminders})` : '—') },
    {
      key: 'x',
      header: 'Actions',
      render: (a) => (
        <Button size="sm" variant="secondary" icon="bell" disabled={sending} onClick={() => open([a])}>
          Send reminder
        </Button>
      ),
    },
  ]

  const remRows = useMemo(() => {
    const s = rq.trim().toLowerCase()
    return s ? reminders.filter((r) => `${r.siteId} ${r.to} ${r.work} ${r.dept}`.toLowerCase().includes(s)) : reminders
  }, [reminders, rq])
  const remCols: Col<Reminder>[] = [
    { key: 'at', header: 'Sent on', render: (r) => fmtDayTime(r.at) },
    { key: 'f', header: 'From', render: (r) => r.from },
    { key: 'b', header: 'Sent by', render: (r) => r.sentBy },
    { key: 't', header: 'To', render: (r) => r.to },
    { key: 's', header: 'Site ID', render: (r) => r.siteId },
    { key: 'd', header: 'Department', render: (r) => r.dept },
    { key: 'w', header: 'Pending work', render: (r) => r.work },
    { key: 'p', header: 'Pending (days)', render: (r) => r.pendingDays },
    ...(apiEnabled
      ? [
          {
            key: 'n',
            header: 'Delivery',
            render: (r: Reminder) => (r.notified ? <Badge tone="success">Notified in-app</Badge> : <Badge>Recorded only</Badge>),
          },
        ]
      : []),
  ]

  return (
    <div className="space-y-4">
      <p className="text-label text-muted">
        An alert is raised automatically when a step is On Hold or has been pending longer than its target days. High priority = On Hold or
        more than twice the target. Reminders are sent from the Task department and recorded below.
      </p>
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(a) => a.key}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Site, franchise, user…"
            onDownload={() =>
              downloadCsv(
                'master-data-pending-alerts',
                [
                  'Priority',
                  'Site ID',
                  'Franchise',
                  'Department',
                  'Pending work',
                  'Assigned user',
                  'Days',
                  'Target days',
                  'Status',
                  'Last reminder',
                  'Reminders',
                ],
                rows.map((a) => [
                  a.priority,
                  a.siteId,
                  frName(a.frId),
                  a.dept,
                  a.work,
                  a.assignedTo,
                  String(a.days),
                  String(a.target),
                  a.status,
                  a.lastReminder?.slice(0, 10) ?? '',
                  String(a.reminders),
                ]),
              )
            }
            right={
              <Button icon="bell" loading={sending} disabled={sending} onClick={() => open(high)}>
                Remind all High ({high.length})
              </Button>
            }
          >
            <FilterSelect label="Priority" value={prio} onChange={setPrio} options={['High', 'Medium']} />
            <FilterSelect label="Department" value={dept} onChange={setDept} options={DEPTS} />
          </TableBar>
        }
      />
      <h3 className="pt-2 text-body font-semibold text-ink">Reminders sent ({reminders.length})</h3>
      <p className="text-label text-muted">
        {apiEnabled
          ? 'A reminder also creates an in-app notification for the picked user (or, for older reminders and roles that cannot list users, the one active user whose name matches exactly). Otherwise it is recorded here only (no message is sent).'
          : 'Demo mode: reminders are recorded in this browser only.'}
      </p>
      {remError ? <p className="text-label text-danger-700">Could not load reminders: {remError}</p> : null}
      <DataTable
        rows={remRows}
        cols={remCols}
        rowKey={(r) => r.id}
        empty="No reminders sent yet."
        toolbar={
          <TableBar
            search={rq}
            onSearch={setRq}
            placeholder="Site, user, work…"
            onDownload={() =>
              downloadCsv(
                'master-data-reminders',
                ['Sent on', 'From', 'Sent by', 'To', 'Site ID', 'Department', 'Pending work', 'Pending days'],
                remRows.map((r) => [r.at, r.from, r.sentBy, r.to, r.siteId, r.dept, r.work, String(r.pendingDays)]),
              )
            }
          />
        }
      />
      <Modal
        open={!!dialog}
        title={dialog && dialog.list.length > 1 ? `Remind ${dialog.list.length} High alerts` : 'Send reminder'}
        description={
          dialog && dialog.list.length === 1
            ? `${dialog.list[0].work} · ${dialog.list[0].siteId} · pending ${dialog.list[0].days} day(s) · assigned to ${dialog.list[0].assignedTo}`
            : undefined
        }
        onClose={() => !sending && setDialog(null)}
        dismissible={!sending}
        size="lg"
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={sending} onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              icon="bell"
              loading={sending}
              disabled={!!dialog && !bulkPlan && recipients.canList && !dialog.pick}
              onClick={() => void send()}
            >
              {bulkPlan ? `Send ${bulkPlan.items.length} reminders` : 'Send reminder'}
            </Button>
          </>
        }
      >
        {dialog ? (
          bulkPlan ? (
            <div className="space-y-2 text-body">
              <p>Each reminder goes to the alert's assigned user.</p>
              {recipients.canList ? (
                <p className="text-muted">
                  {bulkPlan.matched} of {bulkPlan.items.length} assignees match exactly one active user and will be notified in-app. The
                  other {bulkPlan.items.length - bulkPlan.matched} are recorded only; use <b>Send reminder</b> on a row to pick the person
                  yourself.
                </p>
              ) : (
                <p className="text-muted">
                  The server notifies an assignee only when the name matches exactly one active user; the rest are recorded only.
                </p>
              )}
            </div>
          ) : recipients.loading ? (
            <p className="text-body text-muted">Loading users…</p>
          ) : recipients.canList ? (
            <RecipientPicker users={recipients.users} value={dialog.pick} onChange={(u) => setDialog((d) => (d ? { ...d, pick: u } : d))} />
          ) : (
            <Field
              label="Send to"
              hint={
                apiEnabled
                  ? recipients.error
                    ? `Could not load users (${recipients.error}). The name is matched exactly on the server.`
                    : 'Your role cannot list users. The reminder notifies only when this name matches exactly one active user.'
                  : 'Demo mode: recorded in this browser only.'
              }
            >
              <Input
                value={dialog.name}
                maxLength={100}
                onChange={(e: ChangeEvent<HTMLInputElement>) => setDialog((d) => (d ? { ...d, name: e.target.value } : d))}
              />
            </Field>
          )
        ) : null}
      </Modal>
    </div>
  )
}
