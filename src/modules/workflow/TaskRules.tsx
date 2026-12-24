// Workflow tasks › Rules: when work is due, when reminders go out and when late work moves up. Dexter sets it per module
// for its own staff and once for the network; an SMF / MF / franchise sets its own inside what Dexter allows.
import { useState } from 'react'
import { get, put } from '@/lib/api'
import { errMsg } from '@/lib/helpers'
import { toast } from '@/lib/toast'
import { useApi } from '@/lib/useApi'
import {
  Alert,
  Button,
  Card,
  CardHeader,
  Choice,
  DataTable,
  DetailList,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PIN_ACTIONS,
} from '@/ds/ui'

type ModuleRule = {
  module: string
  dueHours: number | null
  standardDue: number | null
  remindBefore: number
  remindEvery: number
  levels: { level: number; designation: string; hours: number }[]
}
type NetworkRule = { dueHours: number; remindBefore: number; remindEvery: number; owner: number; master: number; dexter: number }
type Check = { modules: string[]; people: string[] }
type Rules = {
  modules: ModuleRule[]
  network: { rule: NetworkRule; limit: NetworkRule }
  canEdit: boolean
  /** Only for an SMF, MF or franchise: its own check before Dexter. */
  check?: Check
  checkModules?: { module: string; label: string }[]
  people?: { id: string; name: string; designation: string }[]
}

const h = (n: number) => `${n} h`
const late = (n: number) => (n ? `${n} h late` : 'At the due time')
const dueText = (r: ModuleRule) => (r.dueHours ? h(r.dueHours) : r.standardDue ? `Standard (${r.standardDue} h)` : 'Standard of the step')

const namesOf = <T extends Record<string, string>>(ids: string[], rows: T[] | undefined, id: keyof T, name: keyof T) =>
  ids.map((x) => rows?.find((r) => r[id] === x)?.[name] ?? x).join(', ')

export function TaskRules({ network }: { network: boolean }) {
  const q = useApi(() => get<Rules>('/workflow/rules'))
  const [edit, setEdit] = useState<ModuleRule | null>(null)
  const [net, setNet] = useState(false)
  const [own, setOwn] = useState(false)
  if (q.error) return <ErrorState message={q.error} onRetry={q.reload} />
  if (!q.data) return <Loading />
  const { rule, limit } = q.data.network
  const columns = [
    { key: 'm', header: 'Module', cell: (r: ModuleRule) => <span className="font-semibold whitespace-nowrap text-ink">{r.module}</span> },
    { key: 'd', header: 'Due after', cell: (r: ModuleRule) => <span className="whitespace-nowrap">{dueText(r)}</span> },
    { key: 'b', header: 'Reminder before', cell: (r: ModuleRule) => (r.remindBefore ? h(r.remindBefore) : 'No') },
    {
      key: 'e',
      header: 'Reminder when late',
      cell: (r: ModuleRule) => <span className="whitespace-nowrap">every {h(r.remindEvery)}</span>,
    },
    ...[0, 1, 2, 3].map((i) => ({
      key: `l${i}`,
      header: `L${i + 2}`,
      cell: (r: ModuleRule) => {
        const l = r.levels[i]
        return l ? (
          <span className="block max-w-44 truncate" title={l.designation}>
            {late(l.hours)}
          </span>
        ) : (
          '—'
        )
      },
    })),
    {
      key: 'x',
      header: 'Actions',
      align: 'right',
      ...PIN_ACTIONS,
      cell: (r: ModuleRule) =>
        q.data!.canEdit ? (
          <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEdit(r)}>
            Edit
          </Button>
        ) : null,
    },
  ]
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
      <Card>
        <CardHeader
          title={network ? 'Tasks of your team' : 'SMF, MF and franchise teams'}
          action={
            q.data.canEdit ? (
              <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setNet(true)}>
                Edit
              </Button>
            ) : null
          }
        />
        <div className="p-4">
          <DetailList
            items={[
              { label: 'Due after', value: h(rule.dueHours) },
              { label: 'Reminder before', value: rule.remindBefore ? h(rule.remindBefore) : 'No' },
              { label: 'Reminder when late', value: `every ${h(rule.remindEvery)}` },
              { label: 'Super admin is told', value: late(rule.owner) },
              { label: 'Master above is told', value: late(rule.master) },
              { label: 'Dexter is told', value: late(rule.dexter) },
            ]}
          />
        </div>
      </Card>
      {q.data.check ? (
        <Card>
          <CardHeader
            title="Own check before Dexter"
            description="What your team submits waits for your own check first."
            action={
              q.data.canEdit ? (
                <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setOwn(true)}>
                  Edit
                </Button>
              ) : null
            }
          />
          <div className="p-4">
            <DetailList
              items={[
                { label: 'Checked', value: namesOf(q.data.check.modules, q.data.checkModules, 'module', 'label') || 'Nothing (off)' },
                { label: 'Checked by', value: namesOf(q.data.check.people, q.data.people, 'id', 'name') || 'Super admin' },
              ]}
            />
          </div>
        </Card>
      ) : null}
      {own ? <CheckDialog rules={q.data} onClose={() => setOwn(false)} onSaved={() => (setOwn(false), q.reload())} /> : null}
      {network ? null : (
        <Card className="shrink-0 overflow-hidden">
          <CardHeader title="Dexter staff, per module" />
          <DataTable columns={columns} rows={q.data.modules} rowKey={(r: ModuleRule) => r.module} minWidth={1050} />
        </Card>
      )}
      {edit ? <ModuleDialog rule={edit} onClose={() => setEdit(null)} onSaved={() => (setEdit(null), q.reload())} /> : null}
      {net ? (
        <NetworkDialog
          rule={rule}
          limit={network ? limit : null}
          onClose={() => setNet(false)}
          onSaved={() => (setNet(false), q.reload())}
        />
      ) : null}
    </div>
  )
}

type Row = { key: string; label: string; hint?: string; min: number; max: number; optional?: boolean }
/** One form for both kinds: hours in whole numbers, checked here and again by the server. */
function HoursDialog(p: {
  title: string
  rows: Row[]
  start: Record<string, string>
  order: string[]
  save: (v: Record<string, number | null>) => Promise<unknown>
  onClose: () => void
  onSaved: () => void
}) {
  const [v, setV] = useState(p.start)
  const [err, setErr] = useState<Record<string, string>>({})
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    const e: Record<string, string> = {}
    const out: Record<string, number | null> = {}
    for (const r of p.rows) {
      const s = (v[r.key] ?? '').trim()
      if (!s && r.optional) {
        out[r.key] = null
        continue
      }
      const n = Number(s)
      if (!/^\d+$/.test(s) || n < r.min || n > r.max) e[r.key] = `Enter whole hours from ${r.min} to ${r.max}.`
      else out[r.key] = n
    }
    p.order.forEach((k, i) => {
      const below = p.order[i - 1]
      if (below && !e[k] && !e[below] && out[k]! < out[below]!) e[k] = 'Cannot be earlier than the level below.'
    })
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    setProblem('')
    try {
      await p.save(out)
      toast('Task rules saved.')
      p.onSaved()
    } catch (x) {
      setProblem(errMsg(x, 'The rules were not saved.'))
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="xl"
      title={p.title}
      description="All values are in hours."
      onClose={p.onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={p.onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={submit}>
            Save rules
          </Button>
        </>
      }
    >
      {problem ? (
        <Alert tone="error" className="mb-3">
          {problem}
        </Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {p.rows.map((r) => (
          <Field key={r.key} label={r.label} required={!r.optional} error={err[r.key]} hint={r.hint} htmlFor={`rule-${r.key}`}>
            <Input
              id={`rule-${r.key}`}
              inputMode="numeric"
              value={v[r.key] ?? ''}
              invalid={!!err[r.key]}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                setV((x) => ({ ...x, [r.key]: e.target.value }))
                setErr((x) => ({ ...x, [r.key]: '' }))
              }}
            />
          </Field>
        ))}
      </div>
    </Modal>
  )
}

function ModuleDialog({ rule, onClose, onSaved }: { rule: ModuleRule; onClose: () => void; onSaved: () => void }) {
  const level = (i: number) => `l${i}`
  return (
    <HoursDialog
      title={`Task rules · ${rule.module}`}
      onClose={onClose}
      onSaved={onSaved}
      order={rule.levels.map((_, i) => level(i))}
      start={{
        dueHours: rule.dueHours ? String(rule.dueHours) : '',
        remindBefore: String(rule.remindBefore),
        remindEvery: String(rule.remindEvery),
        ...Object.fromEntries(rule.levels.map((l, i) => [level(i), String(l.hours)])),
      }}
      rows={[
        { key: 'dueHours', label: 'Due after', optional: true, min: 1, max: 2160, hint: 'Empty = the standard time of each step.' },
        { key: 'remindBefore', label: 'Reminder before the due time', min: 0, max: 720, hint: '0 = no reminder.' },
        { key: 'remindEvery', label: 'Repeat the reminder when late', min: 1, max: 720 },
        ...rule.levels.map((l, i) => ({
          ...{ key: level(i), label: `L${l.level} ${l.designation}`, min: 0, max: 2160, hint: 'Hours after the due time.' },
        })),
      ]}
      save={(v) =>
        put(`/workflow/rules/${encodeURIComponent(rule.module)}`, {
          ...{ dueHours: v.dueHours, remindBefore: v.remindBefore, remindEvery: v.remindEvery },
          hours: rule.levels.map((_, i) => v[level(i)]),
        })
      }
    />
  )
}

function NetworkDialog(p: { rule: NetworkRule; limit: NetworkRule | null; onClose: () => void; onSaved: () => void }) {
  const max = (k: 'owner' | 'master' | 'dexter') => p.limit?.[k] ?? 720
  const hint = (k: 'owner' | 'master' | 'dexter') => `Hours after the due time.${p.limit ? ` Dexter allows up to ${max(k)}.` : ''}`
  return (
    <HoursDialog
      title={p.limit ? 'Task rules of your team' : 'Task rules · SMF, MF and franchise teams'}
      onClose={p.onClose}
      onSaved={p.onSaved}
      order={['owner', 'master', 'dexter']}
      start={Object.fromEntries(Object.entries(p.rule).map(([k, n]) => [k, String(n)]))}
      rows={[
        { key: 'dueHours', label: 'Due after', min: 1, max: 720 },
        { key: 'remindBefore', label: 'Reminder before the due time', min: 0, max: 720, hint: '0 = no reminder.' },
        { key: 'remindEvery', label: 'Repeat the reminder when late', min: 1, max: 720 },
        { key: 'owner', label: 'Super admin of the organisation', min: 0, max: max('owner'), hint: hint('owner') },
        { key: 'master', label: 'Master above', min: 0, max: max('master'), hint: hint('master') },
        { key: 'dexter', label: 'Dexter', min: 0, max: max('dexter'), hint: hint('dexter') },
      ]}
      save={(v) => put('/workflow/rules', v)}
    />
  )
}

function CheckDialog({ rules, onClose, onSaved }: { rules: Rules; onClose: () => void; onSaved: () => void }) {
  const [v, setV] = useState<Check>(rules.check!)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const flip = (k: keyof Check, id: string) => (on: boolean) =>
    setV((c) => ({ ...c, [k]: on ? [...c[k], id] : c[k].filter((x) => x !== id) }))
  // someone who has left, or whose role no longer opens the tasks, is dropped on the next save
  const team = rules.people ?? []
  const save = async () => {
    setBusy(true)
    setProblem('')
    try {
      await put('/workflow/rules/check', { modules: v.modules, people: v.people.filter((id) => team.some((p) => p.id === id)) })
      toast('Own check saved.')
      onSaved()
    } catch (x) {
      setProblem(errMsg(x, 'The check was not saved.'))
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="xl"
      title="Own check before Dexter"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {problem ? <Alert tone="error">{problem}</Alert> : null}
        <Field label="Entries to check" hint="Nothing chosen = the check is off. Entries of the super admin go to Dexter at once.">
          <div className="flex flex-wrap gap-1.5">
            {(rules.checkModules ?? []).map((m) => (
              <Choice key={m.module} checked={v.modules.includes(m.module)} onChange={flip('modules', m.module)}>
                {m.label}
              </Choice>
            ))}
          </div>
        </Field>
        <Field label="Who checks" hint="Nobody chosen = the super admin. The super admin can always check.">
          <div className="flex flex-wrap gap-1.5">
            {team.map((p) => (
              <Choice key={p.id} checked={v.people.includes(p.id)} onChange={flip('people', p.id)}>
                {`${p.name} · ${p.designation}`}
              </Choice>
            ))}
          </div>
        </Field>
      </div>
    </Modal>
  )
}
