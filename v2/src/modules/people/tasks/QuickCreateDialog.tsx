import { useEffect, useState } from 'react'
import { post } from '@/lib/api'
import { Button, Field, Input, Modal, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { errMsg, localInputToIso, toLocalInput, type InputEv, type SelectEv } from '../lib'
import { DEPTS, KINDS, PRIORITIES, loadPeople, type Employee, type Kind, type Priority, type Task } from './taskTypes'
import { useMasterOptions } from '~/lib/masters'

// Quick create (current list's top-bar "Create task" → ?create=1): the minimum fields; POST /tasks.
// The full form (outcome, reviewer, approver, parent, attachments, templates) stays at /tasks/create.

const blank = () => ({ title: '', assigneeId: '', due: toLocalInput(Date.now() + 24 * 3600_000), priority: 'Medium' as Priority, kind: 'Ad-hoc' as Kind, department: 'Verification' })

export function QuickCreateDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (t: Task) => void }) {
  // Masters: departments are the admin-editable 'departments' list (DEPTS = fallback)
  const deptOpts = useMasterOptions('departments', { fallback: DEPTS }).options
  const toast = useToast()
  const [f, setF] = useState(blank)
  const [people, setPeople] = useState<Employee[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setF(blank())
    setErrors({})
    void loadPeople().then(setPeople)
  }, [open])
  const set = <K extends keyof ReturnType<typeof blank>>(k: K, v: ReturnType<typeof blank>[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors(({ [k]: _drop, ...rest }) => rest)
  }
  const save = async () => {
    const e: Record<string, string> = {}
    if (f.title.trim().length < 4) e.title = 'Enter at least 4 characters.'
    const due = Date.parse(localInputToIso(f.due))
    if (!f.due || Number.isNaN(due)) e.due = 'Enter a valid due date and time.'
    else if (due <= Date.now()) e.due = 'The due date must be in the future.'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const t = await post<Task>('/tasks', {
        title: f.title.trim(),
        description: f.title.trim(),
        priority: f.priority,
        department: f.department,
        kind: f.kind,
        dueAt: localInputToIso(f.due),
        assigneeId: f.assigneeId || undefined,
        source: 'Manual / Web Form',
      })
      toast.success(`${t.taskId} created`, `SLA ${t.tatHours}h`)
      onCreated(t)
    } catch (er) {
      toast.error('Could not create the task', errMsg(er))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      title="Quick create task"
      description="For outcome, approver, parent task and attachments use the full form."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={save}>
            Create task
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Task title" required htmlFor="qc-title" error={errors.title}>
          <Input id="qc-title" autoFocus maxLength={160} value={f.title} onChange={(e: InputEv) => set('title', e.target.value)} />
        </Field>
        <Field label="Assignee" htmlFor="qc-who" hint="Leave unassigned to triage later">
          <Select id="qc-who" value={f.assigneeId} onChange={(e: SelectEv) => set('assigneeId', e.target.value)}>
            <option value="">Unassigned</option>
            {people.map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.name}
                {p.department ? ` · ${p.department}` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due (IST)" required htmlFor="qc-due" error={errors.due}>
          <Input id="qc-due" type="datetime-local" value={f.due} onChange={(e: InputEv) => set('due', e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Priority" htmlFor="qc-pri">
            <Select id="qc-pri" value={f.priority} onChange={(e: SelectEv) => set('priority', e.target.value as Priority)}>
              {PRIORITIES.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </Select>
          </Field>
          <Field label="Kind" htmlFor="qc-kind">
            <Select id="qc-kind" value={f.kind} onChange={(e: SelectEv) => set('kind', e.target.value as Kind)}>
              {KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </Select>
          </Field>
          <Field label="Department" htmlFor="qc-dept">
            <Select id="qc-dept" value={f.department} onChange={(e: SelectEv) => set('department', e.target.value)}>
              {deptOpts.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </div>
    </Modal>
  )
}
