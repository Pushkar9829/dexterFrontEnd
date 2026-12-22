import { useEffect, useState } from 'react'
import { post } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { FormGrid, Alert, Badge, Button, Field, Input, Modal, Select } from '@/ds/ui'
import { fmtDateTime } from '@/lib/dates'
import { errMsg, toggleIn, type InputEv, type SelectEv } from '../lib'
import { PRIORITY_TONE, STATUS_LABEL, loadPeople, slaLine, type Employee, type Task } from './taskTypes'

// Command centre "Reassign tasks" (current CommandCenter rebalance): pick the person to take work from, pick one or
// more people to give it to, tick the open tasks, and each is moved with POST /tasks/:id/reassign (Tasks › Assign).
// With several receivers the ticked tasks are shared out in turn. The original SLA is kept.

export function RebalanceDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (n: number) => void }) {
  const [people, setPeople] = useState<Employee[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState<string[]>([])
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [picked, setPicked] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    void loadPeople().then(setPeople)
    setFrom('')
    setTo([])
    setTasks(null)
    setPicked([])
    setReason('Workload rebalance')
    setError(null)
  }, [open])

  useEffect(() => {
    if (!from) return setTasks(null)
    let live = true
    setLoading(true)
    // that person's open tasks, filtered by the server (assignee = employee id)
    fetchAll<Task>('/tasks', { view: 'all', open: 'true', assignee: from, sort: 'dueAt' })
      .then((mine) => {
        if (!live) return
        setTasks(mine)
        setPicked(mine.map((t) => t.taskId))
      })
      .catch((e) => live && setError(errMsg(e)))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [from])

  const name = (id: string) => people.find((p) => p.employeeId === id)?.name ?? id
  const submit = async () => {
    if (!from) return setError('Choose whose tasks to move.')
    if (!to.length) return setError('Choose at least one person to receive them.')
    if (!picked.length) return setError('Tick at least one task.')
    if (reason.trim().length < 3) return setError('Give a reason of at least 3 characters.')
    setBusy(true)
    setError(null)
    const failed: string[] = []
    const ok: string[] = []
    let i = 0
    for (const id of picked) {
      const target = to[i++ % to.length]!
      try {
        await post(`/tasks/${encodeURIComponent(id)}/reassign`, { assigneeId: target, reason: reason.trim() })
        ok.push(id)
      } catch (e) {
        failed.push(`${id}: ${errMsg(e)}`)
      }
    }
    setBusy(false)
    const done = ok.length
    if (done) onDone(done)
    if (failed.length) {
      // moved tasks leave the list; only the failed ones stay ticked, so a retry re-posts just those
      setTasks((ts) => (ts ? ts.filter((t) => !ok.includes(t.taskId)) : ts))
      setPicked((p) => p.filter((id) => !ok.includes(id)))
      setError(failed.join(' · '))
    } else onClose()
  }

  return (
    <Modal
      open={open}
      size="lg"
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      title="Reassign tasks"
      description="Move open tasks from one person to others. Each new assignee is notified; the SLA is not reset."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="users" loading={busy} disabled={!picked.length || !to.length} onClick={submit}>
            Reassign {picked.length || ''} task{picked.length === 1 ? '' : 's'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <FormGrid>
          <Field label="From" htmlFor="rb-from">
            <Select
              id="rb-from"
              value={from}
              onChange={(e: SelectEv) => (setFrom(e.target.value), setTo((x) => x.filter((v) => v !== e.target.value)), setError(null))}
            >
              <option value="">Choose a person…</option>
              {people.map((p) => (
                <option key={p.employeeId} value={p.employeeId}>
                  {p.name}
                  {p.department ? ` · ${p.department}` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To" htmlFor="rb-to" hint="Add one or more people; tasks are shared out in turn.">
            <Select
              id="rb-to"
              value=""
              onChange={(e: SelectEv) => e.target.value && (setTo((x) => toggleIn(x, e.target.value)), setError(null))}
            >
              <option value="">Add a person…</option>
              {people
                .filter((p) => p.employeeId !== from)
                .map((p) => (
                  <option key={p.employeeId} value={p.employeeId}>
                    {to.includes(p.employeeId) ? `✓ ${p.name}` : p.name}
                    {p.department ? ` · ${p.department}` : ''}
                  </option>
                ))}
            </Select>
          </Field>
        </FormGrid>
        {to.length ? (
          <div className="flex flex-wrap gap-1.5">
            {to.map((id) => (
              <button key={id} type="button" onClick={() => setTo((x) => x.filter((v) => v !== id))} title="Remove" className="inline-flex">
                <Badge tone="brand">{name(id)} ×</Badge>
              </button>
            ))}
          </div>
        ) : null}

        {from ? (
          <div className="rounded-lg border border-line">
            <div className="flex items-center gap-2 border-b border-line px-3 py-2 text-label">
              <input
                type="checkbox"
                aria-label="Select all tasks"
                checked={!!tasks?.length && picked.length === tasks.length}
                onChange={() => setPicked(tasks && picked.length !== tasks.length ? tasks.map((t) => t.taskId) : [])}
              />
              <span className="font-medium text-ink">
                {loading ? 'Loading open tasks…' : `${tasks?.length ?? 0} open task${tasks?.length === 1 ? '' : 's'} of ${name(from)}`}
              </span>
              <span className="ml-auto text-muted">{picked.length} selected</span>
            </div>
            <ul className="max-h-64 divide-y divide-line overflow-auto">
              {(tasks ?? []).map((t) => (
                <li key={t.taskId}>
                  <label className="flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-sunken">
                    <input type="checkbox" checked={picked.includes(t.taskId)} onChange={() => setPicked((x) => toggleIn(x, t.taskId))} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body text-ink">
                        <span className="tabular-nums">{t.taskId}</span> · {t.title}
                      </span>
                      <span className="block text-caption text-muted">
                        {STATUS_LABEL[t.status]} · due {fmtDateTime(t.dueAt)} · {slaLine(t.sla)}
                      </span>
                    </span>
                    <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
                  </label>
                </li>
              ))}
              {!loading && tasks && !tasks.length ? (
                <li className="px-3 py-4 text-center text-body text-muted">{name(from)} has no open tasks.</li>
              ) : null}
            </ul>
          </div>
        ) : null}

        <Field label="Reason" required htmlFor="rb-reason">
          <Input id="rb-reason" value={reason} onChange={(e: InputEv) => (setReason(e.target.value), setError(null))} />
        </Field>
        {error ? <Alert tone="error">{error}</Alert> : null}
      </div>
    </Modal>
  )
}
