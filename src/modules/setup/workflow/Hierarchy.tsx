// Setup › Hierarchy & escalation (v2): employees (reporting line, email ID change, exit / replacement), module owners,
// escalation matrix and a resolver preview. API mode saves through wfApi (PATCH /employees/:id, POST …/exit,
// PATCH /workflow/config) and only confirms after the server answers; mock mode uses the shared local stores.
import { fmtDay } from '@/lib/format'
import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import {
  WF_MODULES,
  chainFor,
  changeEmployeeEmail,
  exitEmployee,
  hierarchyStore,
  logAudit,
  useHierarchy,
  useWorkflow,
  useWorkflowLoad,
  wfApi,
  wfStore,
  type Employee,
  type EscalationRule,
  type HierarchyState,
  type TaskSummary,
  type WfModule,
} from '@/data/workflow'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Button,
  CRISP_SCOPE,
  Card,
  CardHeader,
  DataTable,
  Field,
  Input,
  Modal,
  PIN_ACTIONS,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { EMAIL_RE, Empty, FilterSelect, ListCard, ListToolbar, empLabel, usePaged, val } from './shared'
import { Table } from '@/ds/Table'

const TABS = ['Employees', 'Module Owners', 'Escalation Matrix', 'Resolver Preview'] as const
type Tab = (typeof TABS)[number]
const isOpen = (s: string) => s !== 'Completed' && s !== 'Cancelled'

export default function Hierarchy() {
  // the open tab is kept in the address (?tab=) so links and Back work
  const [sp] = useSearchParams()
  const tab: Tab = TABS.find((t) => t === sp.get('tab')) ?? TABS[0]
  const h = useHierarchy()
  useWorkflowLoad(['hierarchy']) // API mode: /employees + /workflow/config
  // The Employees tab is a list: it fills the screen and only its rows scroll. The other tabs keep page scrolling.
  const fill = tab === 'Employees'
  return (
    <div
      data-crisp-page
      {...(fill ? { 'data-fill': true } : {})}
      className={`${fill ? 'flex min-h-0 flex-1 flex-col' : ''} ${CRISP_SCOPE}`}
    >
      <PageHeader
        title="Hierarchy & escalation matrix"
        info="Who receives notifications for each module and who is escalated to when an action stays pending. Email recipients always resolve from here, never hard-coded."
      />
      <Tabs chips param="tab" tabs={TABS.map((t) => ({ value: t, label: t.charAt(0) + t.slice(1).toLowerCase() }))} />
      {tab === 'Employees' && <EmployeesTab h={h} />}
      {tab === 'Module Owners' && <OwnersTab h={h} />}
      {tab === 'Escalation Matrix' && <MatrixTab h={h} />}
      {tab === 'Resolver Preview' && <ResolverTab h={h} />}
    </div>
  )
}

// ── Employees ──
type Dialog = { kind: 'line' | 'email' | 'exit'; emp: Employee } | null
const EMP_CSV = ['Emp ID', 'Name', 'Designation', 'Department', 'Reports To', 'Email ID', 'Status', 'Replaced By', 'Open Tasks']

function EmployeesTab({ h }: { h: HierarchyState }) {
  // client 17.12.2026: Setup removed, settings final — view only
  const canEdit = false
  const { tasks } = useWorkflow()
  const counts = useApi(() => (apiEnabled ? get<TaskSummary>('/workflow/tasks/summary') : Promise.resolve(null))) // open tasks per person, over every task
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('all')
  const [st, setSt] = useState('all')
  const [dlg, setDlg] = useState<Dialog>(null)
  const depts = useMemo(() => [...new Set(h.employees.map((e) => e.department))].sort(), [h.employees])
  const openCount = useMemo(() => {
    if (counts.data) return new Map(counts.data.assignees.map((a) => [a.id, a.open]))
    const m = new Map<string, number>()
    for (const t of tasks) if (isOpen(t.status)) m.set(t.assignedTo, (m.get(t.assignedTo) ?? 0) + 1)
    return m
  }, [tasks, counts.data])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return h.employees.filter(
      (e) =>
        (dept === 'all' || e.department === dept) &&
        (st === 'all' || e.status === st) &&
        (!s || [e.id, e.name, e.email, e.designation].some((v) => v.toLowerCase().includes(s))),
    )
  }, [h.employees, q, dept, st])
  const pg = usePaged(rows, `${q}|${dept}|${st}`)
  const name = (id?: string) => h.employees.find((e) => e.id === id)?.name ?? '—'

  const columns = [
    { key: 'id', header: 'Emp ID', cell: (e: Employee) => <span className="font-semibold">{e.id}</span> },
    { key: 'name', header: 'Name', cell: (e: Employee) => e.name },
    { key: 'des', header: 'Designation', cell: (e: Employee) => e.designation },
    { key: 'dept', header: 'Department', cell: (e: Employee) => e.department },
    { key: 'rep', header: 'Reports to', cell: (e: Employee) => name(e.reportsTo) },
    {
      key: 'email',
      header: 'Email ID',
      cell: (e: Employee) => (
        <>
          {e.email}
          {e.emailHistory.length > 1 ? <span className="ml-1 text-subtle">({e.emailHistory.length - 1} old)</span> : null}
        </>
      ),
    },
    { key: 'st', header: 'Status', cell: (e: Employee) => <StatusBadge value={e.status} /> },
    { key: 'repl', header: 'Replaced by', cell: (e: Employee) => name(e.replacedBy) },
    { key: 'open', header: 'Open tasks', cell: (e: Employee) => openCount.get(e.id) ?? 0 },
    {
      key: 'act',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (e: Employee) =>
        e.status === 'Active' && canEdit ? (
          <div className="flex gap-1">
            <Button size="sm" variant="edit-outline" icon="layers" onClick={() => setDlg({ kind: 'line', emp: e })}>
              Reporting line
            </Button>
            <Button size="sm" variant="edit-outline" icon="mail" onClick={() => setDlg({ kind: 'email', emp: e })}>
              Change email ID
            </Button>
            {e.id !== 'EMP-001' ? (
              <Button size="sm" variant="danger-outline" icon="logOut" onClick={() => setDlg({ kind: 'exit', emp: e })}>
                Exit / replace
              </Button>
            ) : null}
          </div>
        ) : (
          <span className="text-subtle">{e.status === 'Exited' ? 'History preserved' : '—'}</span>
        ),
    },
  ]

  return (
    <>
      <ListCard
        total={rows.length}
        pg={pg}
        bar={
          <ListToolbar
            count={rows.length}
            total={h.employees.length}
            noun={['employee', 'employees']}
            filterCount={[dept, st].filter((v) => v !== 'all').length}
            search={q}
            onSearch={setQ}
            placeholder="Search ID, name, email, designation"
            onReset={() => {
              setQ('')
              setDept('all')
              setSt('all')
            }}
            onExport={() =>
              downloadCsv(
                'hierarchy-employees',
                EMP_CSV,
                rows.map((e) => [
                  e.id,
                  e.name,
                  e.designation,
                  e.department,
                  name(e.reportsTo),
                  e.email,
                  e.status,
                  name(e.replacedBy),
                  String(openCount.get(e.id) ?? 0),
                ]),
              )
            }
          >
            <FilterSelect label="Department" value={dept} onChange={setDept} options={depts} all="All departments" />
            <FilterSelect label="Status" value={st} onChange={setSt} options={['Active', 'Exited']} all="All statuses" />
          </ListToolbar>
        }
      >
        <DataTable
          numberFrom={(pg.page - 1) * pg.pageSize}
          columns={columns}
          rows={pg.slice}
          rowKey={(e: Employee) => e.id}
          minWidth={1250}
          empty={<Empty />}
        />
      </ListCard>
      {dlg?.kind === 'line' ? <ReportingLineModal key={`line-${dlg.emp.id}`} emp={dlg.emp} h={h} onClose={() => setDlg(null)} /> : null}
      {dlg?.kind === 'email' ? <EmailModal key={`email-${dlg.emp.id}`} emp={dlg.emp} h={h} onClose={() => setDlg(null)} /> : null}
      {dlg?.kind === 'exit' ? (
        <ExitModal key={`exit-${dlg.emp.id}`} emp={dlg.emp} h={h} openTasks={openCount.get(dlg.emp.id) ?? 0} onClose={() => setDlg(null)} />
      ) : null}
    </>
  )
}

/** ids that report (directly or indirectly) to `id`; they can't become its manager. */
function descendants(id: string, list: Employee[]): Set<string> {
  const out = new Set<string>()
  const walk = (p: string) =>
    list
      .filter((e) => e.reportsTo === p && !out.has(e.id))
      .forEach((e) => {
        out.add(e.id)
        walk(e.id)
      })
  walk(id)
  return out
}

function Footer({
  busy,
  onClose,
  onSave,
  label = 'Save',
  danger = false,
}: {
  busy: boolean
  onClose: () => void
  onSave: () => void
  label?: string
  danger?: boolean
}) {
  return (
    <>
      <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
        Cancel
      </Button>
      <Button variant={danger ? 'danger' : 'primary'} icon={danger ? 'user' : 'check'} loading={busy} onClick={onSave}>
        {label}
      </Button>
    </>
  )
}

function ReportingLineModal({ emp, h, onClose }: { emp: Employee; h: HierarchyState; onClose: () => void }) {
  const toast = useToast()
  const [to, setTo] = useState(emp.reportsTo ?? '')
  const [designation, setDesignation] = useState(emp.designation)
  const [error, setError] = useState<{ to?: string; designation?: string }>({})
  const [busy, setBusy] = useState(false)
  const blocked = descendants(emp.id, h.employees)
  const options = h.employees.filter((e) => e.status === 'Active' && e.id !== emp.id && !blocked.has(e.id))
  const top = emp.id === 'EMP-001'
  const save = async () => {
    const e: typeof error = {}
    if (!designation.trim()) e.designation = 'Designation is required.'
    if (!to && !top) e.to = 'Select the reporting manager.'
    setError(e)
    if (Object.keys(e).length) return
    if (to === (emp.reportsTo ?? '') && designation.trim() === emp.designation) {
      toast.info('No changes to save.')
      return
    }
    if (apiEnabled) {
      setBusy(true)
      const ok = await wfApi.saveEmployee(emp.id, { reportsTo: to || null, designation: designation.trim() })
      setBusy(false)
      if (!ok) return
    } else {
      hierarchyStore.set((s) => ({
        ...s,
        employees: s.employees.map((x) => (x.id === emp.id ? { ...x, reportsTo: to || undefined, designation: designation.trim() } : x)),
      }))
      logAudit('Hierarchy', emp.id, 'Reporting line updated', `${emp.name}: reports to ${empLabel(to)}; designation ${designation.trim()}`)
    }
    toast.success(`Reporting line for ${emp.name} saved.`)
    onClose()
  }
  return (
    <Modal
      open
      title="Edit reporting line"
      description={`${emp.id} · ${emp.name}`}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      footer={<Footer busy={busy} onClose={onClose} onSave={() => void save()} />}
    >
      <div className="space-y-4">
        <Field label="Designation" required error={error.designation} htmlFor="rl-des">
          <Input
            id="rl-des"
            invalid={!!error.designation}
            value={designation}
            onChange={(e: { target: { value: string } }) => setDesignation(val(e))}
          />
        </Field>
        <Field
          label="Reports to"
          required={!top}
          error={error.to}
          hint="Employees below this person are excluded to avoid loops."
          htmlFor="rl-to"
        >
          <Select id="rl-to" invalid={!!error.to} value={to} onChange={(e: { target: { value: string } }) => setTo(val(e))}>
            <option value="">{top ? 'None (top of hierarchy)' : 'Select'}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} — {o.designation}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

function EmailModal({ emp, h, onClose }: { emp: Employee; h: HierarchyState; onClose: () => void }) {
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const v = email.trim().toLowerCase()
    let e = ''
    if (!v) e = 'Enter the new email ID.'
    else if (!EMAIL_RE.test(v)) e = 'Enter a valid email ID.'
    else if (v === emp.email.toLowerCase()) e = 'This is already the current email ID.'
    else if (h.employees.some((x) => x.id !== emp.id && x.status === 'Active' && x.email.toLowerCase() === v))
      e = 'Another active employee already uses this email ID.'
    setError(e)
    if (e) return
    if (apiEnabled) {
      setBusy(true)
      const ok = await wfApi.saveEmployee(emp.id, { email: v })
      setBusy(false)
      if (!ok) return
    } else changeEmployeeEmail(emp.id, v)
    toast.success(`Email ID changed. Future notifications go to ${v}; history kept.`)
    onClose()
  }
  return (
    <Modal
      open
      title="Change email ID"
      description={`${emp.id} · ${emp.name}`}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      footer={<Footer busy={busy} onClose={onClose} onSave={() => void save()} />}
    >
      <div className="space-y-4">
        <Field label="Current email ID" htmlFor="em-cur">
          <Input id="em-cur" value={emp.email} disabled readOnly />
        </Field>
        <Field
          label="New email ID"
          required
          error={error}
          hint="Used automatically for all future notifications. Sent emails keep the old address."
          htmlFor="em-new"
        >
          <Input
            id="em-new"
            type="email"
            invalid={!!error}
            value={email}
            onChange={(e: { target: { value: string } }) => (setEmail(val(e)), setError(''))}
          />
        </Field>
        <div>
          <div className="mb-1 text-xs font-medium text-ink-soft">Email ID history</div>
          <ul className="divide-y divide-line rounded-lg border border-line text-label">
            {[...emp.emailHistory].reverse().map((x) => (
              <li key={`${x.email}-${x.from}`} className="flex justify-between gap-2 px-3 py-1.5">
                <span>{x.email}</span>
                <span className="text-muted">
                  {fmtDay(x.from)} – {x.to ? fmtDay(x.to) : 'current'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  )
}

function ExitModal({ emp, h, openTasks, onClose }: { emp: Employee; h: HierarchyState; openTasks: number; onClose: () => void }) {
  const toast = useToast()
  const [rep, setRep] = useState(emp.reportsTo ?? '')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<{ rep?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const options = h.employees.filter((e) => e.status === 'Active' && e.id !== emp.id)
  const owned = Object.entries(h.moduleOwners)
    .filter(([, o]) => o === emp.id)
    .map(([m]) => m)
  const reports = h.employees.filter((e) => e.reportsTo === emp.id && e.status === 'Active').length
  const save = async () => {
    const e: typeof error = {}
    if (!rep) e.rep = 'Select the authorised replacement / reporting manager.'
    if (reason.trim().length < 5) e.reason = 'Give the exit / replacement reason (min 5 characters).'
    setError(e)
    if (Object.keys(e).length) return
    const before = wfStore.get().tasks.filter((t) => t.assignedTo === emp.id && t.status !== 'Completed').length
    if (apiEnabled) {
      setBusy(true)
      const ok = await wfApi.exitEmployee(emp.id, rep, reason.trim())
      setBusy(false)
      if (!ok) return
    } else exitEmployee(emp.id, rep, reason.trim())
    const after = wfStore.get().tasks.filter((t) => t.assignedTo === emp.id && t.status !== 'Completed').length
    toast.success(
      `${emp.name} exited. ${before - after} open task(s), ${owned.length} module mapping(s) and ${reports} direct report(s) moved to ${empLabel(rep)}.`,
    )
    onClose()
  }
  return (
    <Modal
      open
      title="Employee exit / replacement"
      description={`${emp.id} · ${emp.name} · ${emp.designation}`}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      size="lg"
      footer={<Footer busy={busy} onClose={onClose} onSave={() => void save()} label="Confirm exit" danger />}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 text-center text-label">
          <div className="rounded-lg bg-sunken p-2">
            <div className="text-page font-semibold text-ink">{openTasks}</div>open tasks
          </div>
          <div className="rounded-lg bg-sunken p-2">
            <div className="text-page font-semibold text-ink">{owned.length}</div>module owner mappings
          </div>
          <div className="rounded-lg bg-sunken p-2">
            <div className="text-page font-semibold text-ink">{reports}</div>direct reports
          </div>
        </div>
        <Field label="Replacement / reporting manager" required error={error.rep} htmlFor="ex-rep">
          <Select
            id="ex-rep"
            invalid={!!error.rep}
            value={rep}
            onChange={(e: { target: { value: string } }) => (setRep(val(e)), setError((x) => ({ ...x, rep: undefined })))}
          >
            <option value="">Select</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name} — {o.designation}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason" required error={error.reason} htmlFor="ex-reason">
          <Textarea
            id="ex-reason"
            invalid={!!error.reason}
            value={reason}
            placeholder="Resigned / transferred / role change…"
            onChange={(e: { target: { value: string } }) => (setReason(val(e)), setError((x) => ({ ...x, reason: undefined })))}
          />
        </Field>
        <p className="text-caption text-muted">
          All of the above move to the replacement. Sent emails, actions and audit history stay under {emp.name}'s name; historical records
          are never rewritten.
        </p>
      </div>
    </Modal>
  )
}

/** Small toolbar for the editor tabs: search, one filter, download and extra buttons. */
function MiniToolbar({
  title,
  search,
  onSearch,
  filter,
  onDownload,
  extra,
}: {
  title: string
  search: string
  onSearch: (v: string) => void
  filter: { value: string; onChange: (v: string) => void; options: readonly string[]; all: string }
  onDownload: () => void
  extra?: ReactNode
}) {
  return (
    <CardHeader
      title={title}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={onSearch} placeholder="Search" className="w-60" aria-label="Search" />
          <Select
            value={filter.value}
            onChange={(e: { target: { value: string } }) => filter.onChange(val(e))}
            className="w-40"
            aria-label="Filter"
          >
            <option value="all">{filter.all}</option>
            {filter.options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" icon="download" onClick={onDownload}>
            Export CSV
          </Button>
          {extra}
        </div>
      }
    />
  )
}

// ── Module owners ──
function OwnersTab({ h }: { h: HierarchyState }) {
  const canEdit = false
  const toast = useToast()
  const [draft, setDraft] = useState<HierarchyState['moduleOwners']>(h.moduleOwners)
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('all')
  const [busy, setBusy] = useState(false)
  const options = h.employees.filter((e) => e.status === 'Active')
  const dirty = WF_MODULES.filter((m) => (draft[m] ?? '') !== (h.moduleOwners[m] ?? ''))
  const rows = WF_MODULES.filter(
    (m) =>
      (flt === 'all' || (flt === 'Mapped' ? !!draft[m] : !draft[m])) &&
      (!q.trim() || `${m} ${empLabel(draft[m])}`.toLowerCase().includes(q.trim().toLowerCase())),
  )
  const save = async () => {
    const owners = Object.fromEntries(Object.entries(draft).filter(([, v]) => !!v)) as HierarchyState['moduleOwners']
    if (apiEnabled) {
      setBusy(true)
      const ok = await wfApi.saveConfig({ moduleOwners: owners })
      setBusy(false)
      if (ok) toast.success(`${dirty.length} module owner mapping(s) saved.`)
      return
    }
    hierarchyStore.set((s) => ({ ...s, moduleOwners: owners }))
    dirty.forEach((m) => logAudit('Hierarchy', m, 'Module owner changed', `${empLabel(h.moduleOwners[m])} → ${empLabel(draft[m])}`))
    toast.success(`${dirty.length} module owner mapping(s) saved.`)
  }
  return (
    <Card className="overflow-hidden">
      <MiniToolbar
        title="Module → owner (L1 / assigned executive)"
        search={q}
        onSearch={setQ}
        filter={{ value: flt, onChange: setFlt, options: ['Mapped', 'Not mapped'], all: 'All modules' }}
        onDownload={() =>
          downloadCsv(
            'module-owners',
            ['Module', 'Owner', 'Chain'],
            WF_MODULES.map((m) => [
              m,
              empLabel(draft[m]),
              chainFor(draft[m])
                .map((e) => e.name)
                .join(' > '),
            ]),
          )
        }
        extra={
          canEdit ? (
            <>
              <Button
                size="sm"
                variant="edit-outline"
                icon="refresh"
                disabled={!dirty.length || busy}
                onClick={() => setDraft(h.moduleOwners)}
              >
                Undo
              </Button>
              <Button size="sm" icon="check" loading={busy} disabled={!dirty.length} onClick={() => void save()}>
                Save ({dirty.length})
              </Button>
            </>
          ) : null
        }
      />
      {rows.length === 0 ? (
        <Empty />
      ) : (
        <div className="scrollbar-thin overflow-x-auto">
          <Table minWidth={900}>
            <thead>
              <tr>
                <th>Module</th>
                <th>Owner (assigned executive)</th>
                <th>Resolved chain L1 → L5</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m} className={dirty.includes(m) ? 'bg-warning-50/60' : ''}>
                  <td className="font-semibold">{m}</td>
                  <td>
                    <Select
                      disabled={!canEdit}
                      value={draft[m] ?? ''}
                      onChange={(e: { target: { value: string } }) => {
                        const v = val(e)
                        setDraft((d) => ({ ...d, [m]: v || undefined }))
                      }}
                      className="w-80"
                      aria-label={`Owner for ${m}`}
                    >
                      <option value="">Not mapped (falls back to Admin)</option>
                      {options.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name} — {o.designation}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="text-ink-soft">
                    {chainFor(draft[m])
                      .map((e) => e.name)
                      .join('  →  ') || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}

// ── Escalation matrix ──
type RuleDraft = { level: number; designation: string; afterHours: string }
const RESP = ['First-level action', 'First escalation', 'Second escalation', 'Approval / intervention', 'Higher-level escalation']
function MatrixTab({ h }: { h: HierarchyState }) {
  const canEdit = false
  const toast = useToast()
  const [mod, setMod] = useState<WfModule>('CBR')
  const [q, setQ] = useState('')
  const load = (m: WfModule): RuleDraft[] =>
    h.escalation
      .filter((r) => r.module === m)
      .sort((a, b) => a.level - b.level)
      .map((r) => ({ level: r.level, designation: r.designation, afterHours: String(r.afterHours) }))
  const [draft, setDraft] = useState<RuleDraft[]>(() => load('CBR'))
  const [errs, setErrs] = useState<Record<number, string>>({})
  const [applyAll, setApplyAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const pickModule = (v: string) => {
    if (v === 'all') return
    setMod(v as WfModule)
    setDraft(load(v as WfModule))
    setErrs({})
  }
  const upd = (i: number, patch: Partial<RuleDraft>) => {
    setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...patch } : r)))
    setErrs((e) => ({ ...e, [i]: '' }))
  }
  const save = async () => {
    const e: Record<number, string> = {}
    draft.forEach((r, i) => {
      const n = Number(r.afterHours)
      if (!r.designation.trim()) e[i] = 'Designation is required.'
      else if (r.afterHours.trim() === '' || !Number.isInteger(n) || n < 0 || n > 720) e[i] = 'Hours must be a whole number 0–720.'
      else if (i > 0 && n < Number(draft[i - 1].afterHours)) e[i] = `Must be ≥ L${draft[i - 1].level} (${draft[i - 1].afterHours} h).`
    })
    setErrs(e)
    if (Object.values(e).some(Boolean)) return
    const targets: readonly WfModule[] = applyAll ? WF_MODULES : [mod]
    const next: EscalationRule[] = targets.flatMap((m) =>
      draft.map((r) => ({
        module: m,
        level: r.level as EscalationRule['level'],
        designation: r.designation.trim(),
        afterHours: Number(r.afterHours),
      })),
    )
    if (apiEnabled) {
      const all = [...hierarchyStore.get().escalation.filter((r) => !targets.includes(r.module)), ...next].filter((r) => r.level >= 1)
      setBusy(true)
      const ok = await wfApi.saveConfig({ escalation: all })
      setBusy(false)
      if (ok) toast.success(`Escalation matrix saved for ${applyAll ? 'all modules' : mod}.`)
      return
    }
    hierarchyStore.set((s) => ({ ...s, escalation: [...s.escalation.filter((r) => !targets.includes(r.module)), ...next] }))
    logAudit(
      'Escalation Matrix',
      applyAll ? 'All modules' : mod,
      'Escalation matrix updated',
      draft.map((r) => `L${r.level} ${r.designation} @${r.afterHours}h`).join('; '),
    )
    toast.success(`Escalation matrix saved for ${applyAll ? 'all modules' : mod}.`)
  }
  const shown = draft.map((r, i) => ({ r, i })).filter(({ r }) => !q.trim() || r.designation.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Card className="overflow-hidden">
      <MiniToolbar
        title={`Escalation levels — ${mod}`}
        search={q}
        onSearch={setQ}
        filter={{ value: mod, onChange: pickModule, options: WF_MODULES, all: 'Select module' }}
        onDownload={() =>
          downloadCsv(
            'escalation-matrix',
            ['Module', 'Level', 'Designation', 'Escalate after (h)'],
            h.escalation.map((r) => [r.module, `L${r.level}`, r.designation, String(r.afterHours)]),
          )
        }
      />
      {shown.length === 0 ? (
        <Empty />
      ) : (
        <div className="scrollbar-thin overflow-x-auto">
          <Table minWidth={760}>
            <thead>
              <tr>
                <th>Level</th>
                <th>Designation / reporting level</th>
                <th>Escalate after (hours overdue)</th>
                <th>Responsibility</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ r, i }) => (
                <tr key={r.level}>
                  <td className="font-semibold">L{r.level}</td>
                  <td>
                    <Input
                      disabled={!canEdit}
                      invalid={!!errs[i]}
                      value={r.designation}
                      onChange={(e: { target: { value: string } }) => upd(i, { designation: val(e) })}
                      className="w-64!"
                      aria-label={`L${r.level} designation`}
                    />
                    {errs[i] ? <div className="mt-1 text-caption text-danger-700">{errs[i]}</div> : null}
                  </td>
                  <td>
                    <Input
                      disabled={!canEdit}
                      type="number"
                      min={0}
                      max={720}
                      value={r.afterHours}
                      onChange={(e: { target: { value: string } }) => upd(i, { afterHours: val(e) })}
                      className="w-28!"
                      aria-label={`L${r.level} hours`}
                    />
                  </td>
                  <td className="text-muted">{RESP[r.level - 1] ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-4 py-3">
          <label className="mr-auto flex items-center gap-2 text-label text-ink-soft">
            <input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} /> Apply the same levels to all{' '}
            {WF_MODULES.length} modules
          </label>
          <Button variant="edit-outline" icon="refresh" disabled={busy} onClick={() => (setDraft(load(mod)), setErrs({}))}>
            Undo
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save matrix
          </Button>
        </div>
      ) : null}
    </Card>
  )
}

// ── Resolver preview ──
function ResolverTab({ h }: { h: HierarchyState }) {
  const [mod, setMod] = useState<WfModule>('CBR')
  const owner = h.moduleOwners[mod]
  const chain = chainFor(owner ?? 'EMP-002')
  const rules = h.escalation.filter((r) => r.module === mod).sort((a, b) => a.level - b.level)
  return (
    <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Resolve recipients" icon="users" />
        <div className="space-y-3 p-4">
          <Field label="Module" htmlFor="rs-mod">
            <Select id="rs-mod" value={mod} onChange={(e: { target: { value: string } }) => val(e) && setMod(val(e) as WfModule)}>
              {WF_MODULES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </Select>
          </Field>
          <p className="text-label text-muted">
            Owner: <b className="text-ink">{owner ? empLabel(owner) : 'Not mapped — falls back to Admin'}</b>
          </p>
          <p className="text-caption text-muted">
            Live: uses the current hierarchy, follows replacements of exited employees, and the escalation hours of this module.
          </p>
        </div>
      </Card>
      <Card className="p-4">
        <ol className="space-y-1">
          {rules.map((r, i) => {
            const e = chain[r.level - 1]
            const fallback = !e && chain.length ? chain[chain.length - 1] : undefined
            return (
              <li key={r.level}>
                {i > 0 ? (
                  <div className="flex items-center gap-2 py-1 pl-5 text-caption text-subtle">
                    <Icon name="chevronDown" size={13} /> if still pending {r.afterHours} h after due
                  </div>
                ) : null}
                <div
                  className={`flex items-center gap-4 rounded-lg border px-4 py-3 ${e ? 'border-line' : 'border-dashed border-warning-600/40 bg-warning-50/50'}`}
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-label font-semibold text-white">
                    L{r.level}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-caption text-muted">{r.designation}</div>
                    <div className="text-body font-semibold text-ink">
                      {e ? `${e.name} · ${e.designation}` : fallback ? `No higher level — stays with ${fallback.name}` : 'Not resolved'}
                    </div>
                  </div>
                  <span className="hidden text-label text-ink-soft sm:block">{(e ?? fallback)?.email ?? '—'}</span>
                </div>
              </li>
            )
          })}
        </ol>
      </Card>
    </div>
  )
}
