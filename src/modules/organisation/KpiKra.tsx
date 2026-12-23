// MIS & Reports › KPI and KRA: how well the work is done, counted from tasks and approvals, against the target of the role.
// Dexter sets targets for its staff, each organisation for its own team. Tabs: My results, Team results, Targets.
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { del, get, post, put } from '@/lib/api'
import { errMsg } from '@/lib/helpers'
import { todayIso } from '@/lib/format'
import { toast } from '@/lib/toast'
import { useApi } from '@/lib/useApi'
import { useAccess } from '@/lib/access'
import { isNetworkCrm } from '@/lib/auth'
import { Tabs } from '@/ds/kit'
import { Alert, Badge, Button, ConfirmDialog, Field, FormGrid, Input, Modal, Select } from '@/ds/ui'
import { ClientList, type Col } from '@/modules/admin/shared'

type Measure = { key: string; label: string; unit: string; less?: boolean }
type Result = {
  id: string
  person: string
  orgId: string
  role: string
  module: string
  measure: string
  unit: string
  target: number | null
  actual: number | null
  result: 'Met' | 'Below' | 'Month running' | null
  returned: number
}
type Results = { month: string; items: Result[]; orgs: { id: string; name: string }[] }
type Target = { id: string; role: string; roleName: string; module: string; measure: string; target: number; since: string; by: string }
type Targets = { items: Target[]; roles: { key: string; name: string }[]; modules: string[]; measures: Measure[]; canEdit: boolean }
type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>

const VIEWS = [
  { value: 'me', label: 'My results' },
  { value: 'team', label: 'Team results' },
  { value: 'targets', label: 'Targets' },
]
const LABEL: Record<string, string> = {
  onTime: 'finished on time',
  volume: 'finished in the month',
  taskTime: 'average time to finish',
  approvalTime: 'average time to approve or return',
}
const activity = (r: { module: string; measure: string }) => `${r.module}: ${LABEL[r.measure] ?? r.measure}`
const value = (n: number | null, unit: string) => (n === null ? '—' : unit === '%' ? `${n}%` : unit ? `${n} ${unit}` : String(n))
const goal = (r: { target: number | null; measure: string; unit: string }) =>
  r.target === null ? '—' : `${r.measure.endsWith('Time') && r.measure !== 'onTime' ? 'up to ' : ''}${value(r.target, r.unit)}`
const TONE = { Met: 'success', Below: 'danger', 'Month running': 'info' } as const

export default function KpiKra() {
  const [params] = useSearchParams()
  const view = params.get('view') ?? 'me'
  const tabs = <Tabs chips className="!mb-0" param="view" tabs={VIEWS} />
  return view === 'targets' ? <TargetList tabs={tabs} /> : <ResultList key={view} scope={view === 'team' ? 'team' : 'me'} tabs={tabs} />
}

function ResultList({ scope, tabs }: { scope: 'me' | 'team'; tabs: React.ReactNode }) {
  const now = todayIso().slice(0, 7)
  const [params, setParams] = useSearchParams()
  const month = params.get('month') || now
  const org = scope === 'team' ? (params.get('org') ?? '') : ''
  const net = isNetworkCrm()
  const q = useApi(() => get<Results>('/kpi/results', { month, scope, org: org || undefined }), [month, scope, org])
  const set = (k: string, v: string) =>
    setParams((p) => {
      const n = new URLSearchParams(p)
      if (v) n.set(k, v)
      else n.delete(k)
      n.delete('page')
      return n
    })
  const orgs = q.data?.orgs ?? []
  const orgName = (id: string) => orgs.find((o) => o.id === id)?.name ?? (id === 'DEXTER' ? 'Dexter' : id)
  const columns: Col<Result>[] = [
    {
      key: 'person',
      header: 'Person',
      cell: (r) => <span className="font-medium whitespace-nowrap text-ink">{r.person}</span>,
      csv: (r) => r.person,
    },
    ...(scope === 'team' && net && orgs.length > 1
      ? [{ key: 'org', header: 'Organisation', cell: (r: Result) => orgName(r.orgId), csv: (r: Result) => orgName(r.orgId) }]
      : []),
    { key: 'role', header: 'Role', cell: (r) => r.role, csv: (r) => r.role },
    { key: 'activity', header: 'Activity', cell: (r) => <span className="whitespace-nowrap">{activity(r)}</span>, csv: activity },
    { key: 'target', header: 'Target', align: 'right', cell: goal, csv: goal },
    { key: 'actual', header: 'Actual', align: 'right', cell: (r) => value(r.actual, r.unit), csv: (r) => value(r.actual, r.unit) },
    {
      key: 'result',
      header: 'Result',
      cell: (r) =>
        r.result ? (
          <Badge tone={TONE[r.result]}>{r.result}</Badge>
        ) : (
          <span className="whitespace-nowrap text-muted">{r.target === null ? 'No target' : 'No work yet'}</span>
        ),
      csv: (r) => r.result ?? (r.target === null ? 'No target' : 'No work yet'),
    },
    { key: 'returned', header: 'Returned', align: 'right', cell: (r) => r.returned, csv: (r) => String(r.returned) },
  ]
  return (
    <ClientList
      title="KPI and KRA"
      noun={['result', 'results']}
      actions={
        <>
          {tabs}
          {/* an SMF or MF picks a member with "Showing" */}
          {scope === 'team' && !net && orgs.length ? (
            <Select className="w-52" value={org} onChange={(e: SelectEv) => set('org', e.target.value)} aria-label="Organisation">
              <option value="">Dexter staff</option>
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          ) : null}
          <Input
            type="month"
            className="w-40!"
            max={now}
            value={month}
            onChange={(e: InputEv) => set('month', e.target.value)}
            aria-label="Month"
          />
        </>
      }
      info="Counted from tasks and approvals. A late task keeps counting for the person who had it first. Returned = records sent back to this person in the month."
      rows={q.data?.items ?? null}
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      rowKey={(r) => r.id}
      columns={columns}
      search={(r) => `${r.person} ${r.role} ${activity(r)}`}
      searchPlaceholder="Search person, role or activity"
      filters={
        scope === 'team'
          ? [
              { key: 'result', label: 'Result', options: ['Met', 'Below', 'Month running'], get: (r) => r.result ?? '' },
              {
                key: 'role',
                label: 'Role',
                options: [...new Set((q.data?.items ?? []).map((r) => r.role))].sort(),
                get: (r) => r.role,
                width: 'w-48',
              },
            ]
          : []
      }
      exportName={`kpi-kra-${month}`}
      emptyTitle={scope === 'team' && !net ? 'No one in your team' : 'No results'}
      emptyText={
        net
          ? 'People with a login of their own are listed here.'
          : scope === 'team'
            ? 'People who report to you are listed here.'
            : 'Your results are listed here once you have tasks.'
      }
      minWidth={900}
      crisp={{ columnsKey: 'kpi-results' }}
    />
  )
}

function TargetList({ tabs }: { tabs: React.ReactNode }) {
  const q = useApi(() => get<Targets>('/kpi/targets'))
  const canEdit = useAccess().can('mis.kpi-kra', 'Edit', !!q.data?.canEdit) && !!q.data?.canEdit
  const [edit, setEdit] = useState<Target | 'new' | null>(null)
  const [ending, setEnding] = useState<Target | null>(null)
  const [busy, setBusy] = useState(false)
  const unit = (m: string) => q.data?.measures.find((x) => x.key === m)?.unit ?? ''
  const shown = (t: Target) => goal({ ...t, unit: unit(t.measure) })
  const end = async () => {
    if (!ending) return
    setBusy(true)
    try {
      await del(`/kpi/targets/${encodeURIComponent(ending.id)}`)
      toast('Target removed.')
      setEnding(null)
      q.reload()
    } catch (e) {
      toast(errMsg(e, 'The target was not removed.'), 'error')
    } finally {
      setBusy(false)
    }
  }
  const columns: Col<Target>[] = [
    {
      key: 'role',
      header: 'Role',
      cell: (t) => <span className="font-medium whitespace-nowrap text-ink">{t.roleName}</span>,
      csv: (t) => t.roleName,
    },
    { key: 'activity', header: 'Activity', cell: activity, csv: activity },
    { key: 'target', header: 'Target', align: 'right', cell: shown, csv: shown },
    { key: 'since', header: 'From month', cell: (t) => t.since, csv: (t) => t.since },
    { key: 'by', header: 'Set by', cell: (t) => t.by, csv: (t) => t.by },
    ...(canEdit
      ? [
          {
            key: 'act',
            header: '',
            align: 'right' as const,
            cell: (t: Target) => (
              <span className="flex justify-end gap-1 whitespace-nowrap">
                <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEdit(t)}>
                  Edit
                </Button>
                <Button size="sm" variant="danger-outline" icon="trash" onClick={() => setEnding(t)}>
                  Remove
                </Button>
              </span>
            ),
          },
        ]
      : []),
  ]
  return (
    <>
      <ClientList
        title="KPI and KRA"
        noun={['target', 'targets']}
        actions={
          <>
            {tabs}
            {canEdit ? (
              <Button size="sm" icon="plus" onClick={() => setEdit('new')}>
                Add target
              </Button>
            ) : null}
          </>
        }
        info="A change counts from this month. Earlier months keep the target they had."
        rows={q.data?.items ?? null}
        loading={q.loading}
        error={q.error}
        onRetry={q.reload}
        rowKey={(t) => t.id}
        columns={columns}
        search={(t) => `${t.roleName} ${activity(t)}`}
        searchPlaceholder="Search role or activity"
        exportName="kpi-kra-targets"
        emptyTitle="No targets yet"
        emptyText="Results are counted without a target until one is set for the role."
        minWidth={760}
        crisp={{ columnsKey: 'kpi-targets' }}
      />
      {edit && q.data ? (
        <TargetDialog
          target={edit === 'new' ? null : edit}
          options={q.data}
          onClose={() => setEdit(null)}
          onSaved={() => (setEdit(null), q.reload())}
        />
      ) : null}
      <ConfirmDialog
        open={!!ending}
        title="Remove this target?"
        description={ending ? `${ending.roleName}, ${activity(ending)}. Earlier months keep it.` : ''}
        confirmLabel="Remove"
        busy={busy}
        onConfirm={end}
        onClose={() => setEnding(null)}
      />
    </>
  )
}

function TargetDialog({
  target: t,
  options,
  onClose,
  onSaved,
}: {
  target: Target | null
  options: Targets
  onClose: () => void
  onSaved: () => void
}) {
  const [v, setV] = useState({
    ...{ role: t?.role ?? '', module: t?.module ?? options.modules[0]!, measure: t?.measure ?? 'onTime' },
    target: t ? String(t.target) : '',
  })
  const [err, setErr] = useState<{ role?: string; target?: string }>({})
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const m = options.measures.find((x) => x.key === v.measure)
  const change = (k: keyof typeof v) => (e: InputEv | SelectEv) => {
    setV((x) => ({ ...x, [k]: e.target.value }))
    setErr((x) => ({ ...x, [k]: undefined }))
  }
  const save = async () => {
    const n = Number(v.target)
    const e: typeof err = {}
    if (!v.role) e.role = 'Choose a role.'
    if (!v.target.trim() || !Number.isFinite(n) || n < 0 || (m?.unit === '%' && n > 100))
      e.target = m?.unit === '%' ? 'Enter a percentage from 0 to 100.' : 'Enter a number, 0 or more.'
    setErr(e)
    if (e.role || e.target) return
    setBusy(true)
    setProblem('')
    try {
      if (t) await put(`/kpi/targets/${encodeURIComponent(t.id)}`, { target: n })
      else await post('/kpi/targets', { ...v, target: n })
      toast('Target saved.')
      onSaved()
    } catch (x) {
      setProblem(errMsg(x, 'The target was not saved.'))
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="xl"
      title={t ? 'Edit target' : 'Add target'}
      description={t ? `${t.roleName}, ${activity(t)}` : 'The target counts for everyone with this role, from this month on.'}
      onClose={onClose}
      dismissible={!busy}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={save}>
            Save target
          </Button>
        </>
      }
    >
      {problem ? (
        <Alert tone="error" className="mb-3">
          {problem}
        </Alert>
      ) : null}
      <FormGrid>
        {t ? null : (
          <>
            <Field label="Role" required error={err.role} htmlFor="kpi-role">
              <Select id="kpi-role" value={v.role} invalid={!!err.role} onChange={change('role')}>
                <option value="">Select role</option>
                {options.roles.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Module" required htmlFor="kpi-module">
              <Select id="kpi-module" value={v.module} onChange={change('module')}>
                {options.modules.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Activity" required htmlFor="kpi-measure">
              <Select id="kpi-measure" value={v.measure} onChange={change('measure')}>
                {options.measures.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.label.charAt(0).toUpperCase() + x.label.slice(1)}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <Field
          label={`Target${m?.unit === '%' ? ' (%)' : m?.unit ? ' (hours)' : ' (number)'}`}
          required
          error={err.target}
          hint={m?.less ? 'A smaller result is better.' : 'A larger result is better.'}
          htmlFor="kpi-target"
        >
          <Input id="kpi-target" inputMode="decimal" value={v.target} invalid={!!err.target} onChange={change('target')} />
        </Field>
      </FormGrid>
    </Modal>
  )
}
