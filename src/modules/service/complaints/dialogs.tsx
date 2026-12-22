import { useEffect, useState } from 'react'
import { patch, post, uploadFile } from '@/lib/api'
import { CURRENT_USER, ist, istDay, nextTaskId, nowMs, updateComplaint } from '@/data/complaints'
import { recStore } from '@/data/complaintsAi'
import { ownerOptions } from '@/data/complaintsApi'
import { loadHierarchy, useHierarchy } from '@/data/workflow'
import { employeeCan, saveLink, usePermState } from '@/modules/operations/intel/opsData'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { Alert, Button, Field, Input, Modal, Select, Textarea } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { errMsg, plural, useComplaintMeta, useEmployees, type ApiComplaint, type Priority } from '../lib'
import { closeBlock, me, resolveBlock, syncLocal, timeOk, useLocalComplaint } from './record-local'
import { saveAssignLink } from './record-panels'
import { useRecordOps } from './dash-data'
import { useRecordStateCtx } from './record-state'

type Change = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
const enc = encodeURIComponent

function Foot({
  onClose,
  onSave,
  label,
  busy,
  tone,
}: {
  onClose: () => void
  onSave: () => void
  label: string
  busy: boolean
  tone?: 'danger'
}) {
  return (
    <>
      <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button icon={tone === 'danger' ? 'x' : 'check'} variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={onSave}>
        {label}
      </Button>
    </>
  )
}

/** Runs a server call with busy / error state; closes and reports on success. */
function useRun(onDone: (c: ApiComplaint) => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (fn: () => Promise<ApiComplaint>, after?: (c: ApiComplaint) => void | Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      const next = await fn()
      syncLocal(next) // same shared store the current app reads (keeps its local enrichments)
      await after?.(next)
      onDone(next)
    } catch (e) {
      setError(errMsg(e, 'Could not save'))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

type Props = { c: ApiComplaint; onClose: () => void; onDone: (c: ApiComplaint) => void }

/* ------------------------------------------------------------------------------------ assign */

export function AssignDialog({ c, onClose, onDone }: Props) {
  const h = useHierarchy()
  const perms = usePermState()
  useEffect(() => {
    loadHierarchy().catch(() => undefined)
  }, [])
  // Same list as the current app's workflow panel: active Operations / Administration / Management staff.
  const staff = h.employees.filter(
    (e) => e.status === 'Active' && ['Operations', 'Administration', 'Management'].includes(e.department) && e.id !== c.owner,
  )
  const [employeeId, setEmployeeId] = useState('')
  const [note, setNote] = useState('')
  const [tried, setTried] = useState(false)
  const { busy, error, run } = useRun(onDone)
  const save = () => {
    setTried(true)
    if (!employeeId) return
    if (employeeId === c.owner) return onClose()
    const why = c.owner ? 'Reassigned' : 'Assigned via workflow'
    run(
      () => post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/assign`, { employeeId, note: note.trim() || undefined }),
      (n) => saveAssignLink(n, employeeId, n.ownerName ?? staff.find((e) => e.id === employeeId)?.name ?? employeeId, why),
    )
  }
  return (
    <Modal
      open
      size="lg"
      title={c.owner ? 'Reassign complaint' : 'Assign complaint'}
      description={`${c.complaintId} · the owner gets a task due at the SLA deadline and an email.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label={c.owner ? 'Reassign' : 'Assign'} busy={busy} />}
    >
      <div className="grid gap-3">
        {error ? <Alert>{error}</Alert> : null}
        {h.employees.length && !staff.length ? (
          <Alert tone="warning">No other active Operations, Administration or Management employee is available.</Alert>
        ) : null}
        <Field
          label="Owner"
          required
          htmlFor="cmp-owner"
          hint={`${c.ownerName ? `Current owner: ${c.ownerName}. ` : 'Not assigned yet. '}Operations, Administration and Management staff only.`}
          error={tried && !employeeId ? 'Choose an employee' : undefined}
        >
          <Select id="cmp-owner" value={employeeId} onChange={(e: Change) => setEmployeeId(e.target.value)} invalid={tried && !employeeId}>
            <option value="">{h.employees.length ? 'Choose an employee' : 'Loading employees…'}</option>
            {staff.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.designation ? ` · ${p.designation}` : ''}
                {employeeCan(p.id, 'Complaint', 'Process', perms) ? '' : ' (no Complaint permission)'}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Handover note" hint="Optional. Saved in the complaint history." htmlFor="cmp-note">
          <Textarea id="cmp-note" rows={2} maxLength={300} value={note} onChange={(e: Change) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/** Bulk assignment from the list: one POST /assign per complaint (as the current screen does). */
export function BulkAssignDialog({
  ids,
  onClose,
  onDone,
}: {
  ids: string[]
  onClose: () => void
  onDone: (done: number, failed: number, failedIds: string[]) => void
}) {
  const people = useEmployees()
  const [employeeId, setEmployeeId] = useState('')
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<string[]>([])
  const save = async () => {
    if (!employeeId) return
    setBusy(true)
    const failed: string[] = []
    const failedIds: string[] = []
    let done = 0
    for (const id of ids) {
      try {
        await post(`/complaints/${enc(id)}/assign`, { employeeId, note: 'Bulk assignment' })
        done++
      } catch (e) {
        failed.push(`${id}: ${errMsg(e)}`)
        failedIds.push(id)
      }
    }
    setBusy(false)
    setErrors(failed)
    onDone(done, failed.length, failedIds)
  }
  return (
    <Modal
      open
      size="lg"
      title="Assign selected complaints"
      description={`${plural(ids.length, 'complaint')} · each owner gets a task and an email.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Assign" busy={busy} />}
    >
      <div className="grid gap-3">
        {errors.length ? (
          <Alert title="Some complaints were not assigned">
            <ul className="list-disc pl-4">
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </Alert>
        ) : null}
        <Field label="Owner" required htmlFor="bulk-owner">
          <Select id="bulk-owner" value={employeeId} onChange={(e: Change) => setEmployeeId(e.target.value)}>
            <option value="">{people ? 'Choose an employee' : 'Loading employees…'}</option>
            {(people ?? []).map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.name}
                {p.designation ? ` · ${p.designation}` : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}

/* -------------------------------------------------------------------------------- add action */

// Action types of the current screen, plus visit / spare / field (the update kinds the server knows).
const ACTIONS: { label: string; kind: string }[] = [
  { label: 'Note', kind: 'Note' },
  { label: 'Call with FR', kind: 'Note' },
  { label: 'Reminder sent', kind: 'Note' },
  { label: 'Engineer update', kind: 'Engineer' },
  { label: 'Field update', kind: 'Field' },
  { label: 'Field visit', kind: 'Visit' },
  { label: 'Spare part', kind: 'Spare' },
  { label: 'Vendor follow-up', kind: 'Vendor' },
]

export function AddActionDialog({ c, onClose, onDone, prefill = '' }: Props & { prefill?: string }) {
  const meta = useComplaintMeta()
  const [type, setType] = useState(ACTIONS[0].label)
  const [text, setText] = useState(prefill)
  const [subStatus, setSubStatus] = useState('')
  const [impact, setImpact] = useState('')
  const [fix, setFix] = useState(c.proposedFix ?? '')
  const [files, setFiles] = useState<File[]>([])
  const [tried, setTried] = useState(false)
  // Optional linked follow-up task (kept in the shared complaint store, as the current app does).
  const people = useEmployees()
  useHierarchy()
  const owners = [...new Set([c.ownerName ?? '', ...ownerOptions(), ...(people ?? []).map((p) => p.name)])].filter(Boolean)
  const [withTask, setWithTask] = useState(false)
  const [taskTitle, setTaskTitle] = useState('')
  const [taskOwner, setTaskOwner] = useState(c.ownerName ?? '')
  const [date, setDate] = useState(istDay(nowMs()))
  const [time, setTime] = useState('17:00')
  const badTask = {
    title: withTask && !taskTitle.trim(),
    owner: withTask && !taskOwner,
    date: withTask && !date,
    time: withTask && !timeOk(time),
  }
  const { busy, error, run } = useRun(onDone)
  const ops = useRecordOps()
  const state = useRecordStateCtx()
  const toast = useToast()
  const save = () => {
    setTried(true)
    if (text.trim().length < 2 || badTask.title || badTask.owner || badTask.date || badTask.time) return
    const kind = ACTIONS.find((a) => a.label === type)?.kind ?? 'Note'
    const afterSave = () => {
      if (ops) {
        // API mode: the linked follow-up task is saved on the server (/ops-dash/items) once the action is saved.
        // the saved update is already the last action on the server; the remark / reminder go to the record notes
        state
          ?.notes({ remark: text.trim().slice(0, 2000), ...(type === 'Reminder sent' ? { reminder: {} } : {}) })
          .catch((e: unknown) => toast.error('Action saved, but the remark / reminder was not', errMsg(e, 'Could not save the notes')))
        if (withTask)
          ops
            .create({
              kind: 'task',
              complaintId: c.complaintId,
              title: taskTitle.trim(),
              owner: taskOwner,
              due: ist(date, time),
              dependency: type === 'Vendor follow-up' ? 'Vendor' : c.department,
            })
            .then((t) => toast.success(`Follow-up ${t.itemId} created`, taskTitle.trim()))
            .catch((e: unknown) => toast.error('Action saved, but the follow-up task was not', errMsg(e, 'Could not save the task')))
        return
      }
      const taskId = withTask ? nextTaskId(recStore.get().flatMap((r) => (r.taskId ? [r.taskId] : []))) : null
      const at = new Date(nowMs()).toISOString()
      updateComplaint(
        c.complaintId,
        (x) => ({
          lastAction: text.trim(),
          remark: text.trim(),
          tasks: taskId
            ? [
                ...x.tasks,
                {
                  id: taskId,
                  title: taskTitle.trim(),
                  owner: taskOwner,
                  due: ist(date, time),
                  dependency: type === 'Vendor follow-up' ? 'Vendor' : x.department,
                },
              ]
            : x.tasks,
          lastReminder: type === 'Reminder sent' ? { at, task: taskId ?? x.lastReminder?.task ?? '' } : x.lastReminder,
          reminderDate: type === 'Reminder sent' ? istDay(at) : x.reminderDate,
        }),
        { title: type, meta: `${CURRENT_USER} · ${text.trim()}${taskId ? ` · ${taskId} linked` : ''}` },
      )
    }
    run(async () => {
      const fileIds: string[] = []
      for (const f of files)
        fileIds.push((await uploadFile(f, { purpose: 'complaint-evidence', entity: 'Complaint', ref: c.complaintId })).fileId)
      return post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/updates`, {
        kind,
        text: `${type === 'Note' ? '' : `${type}: `}${text.trim()}`.slice(0, 2000),
        subStatus: subStatus || undefined,
        impact: impact || undefined,
        proposedFix: fix.trim() !== (c.proposedFix ?? '') ? fix.trim() : undefined,
        fileIds: fileIds.length ? fileIds : undefined,
      })
    }, afterSave)
  }
  const subs = (meta?.subStatuses ?? []).filter((s) => s !== 'New' && s !== 'Resolved')
  return (
    <Modal
      open
      size="lg"
      title="Add action"
      description={`${c.complaintId} · saved on the timeline and as the last action.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Add action" busy={busy} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field label="Action type" required htmlFor="act-type">
          <Select id="act-type" value={type} onChange={(e: Change) => setType(e.target.value)}>
            {ACTIONS.map((a) => (
              <option key={a.label}>{a.label}</option>
            ))}
          </Select>
        </Field>
        <Field label="Sub-status" hint={`Now: ${c.subStatus}`} htmlFor="act-sub">
          <Select id="act-sub" value={subStatus} onChange={(e: Change) => setSubStatus(e.target.value)}>
            <option value="">No change</option>
            {subs.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field
          className="sm:col-span-2"
          label="Remark"
          required
          htmlFor="act-text"
          error={tried && text.trim().length < 2 ? 'Write the action' : undefined}
        >
          <Textarea
            id="act-text"
            rows={3}
            maxLength={1900}
            placeholder="What was done or agreed"
            value={text}
            invalid={tried && text.trim().length < 2}
            onChange={(e: Change) => setText(e.target.value)}
          />
        </Field>
        <Field label="ATM impact" hint={`Now: ${c.impact}`} htmlFor="act-impact">
          <Select id="act-impact" value={impact} onChange={(e: Change) => setImpact(e.target.value)}>
            <option value="">No change</option>
            {(meta?.impacts ?? ['Down', 'Degraded', 'None']).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Evidence files" hint="Optional. Photos or documents, up to 10." htmlFor="act-files">
          <div className="flex flex-col gap-1.5">
            {files.map((f, i) => (
              <FileRow key={`${f.name}-${i}`} name={f.name} size={f.size} onRemove={() => setFiles((x) => x.filter((_, j) => j !== i))} />
            ))}
            <FileDrop
              id="act-files"
              multiple
              accept="image/*,.pdf"
              disabled={files.length >= 10}
              onFiles={(list) => setFiles((x) => [...x, ...list].slice(0, 10))}
            />
          </div>
        </Field>
        <Field className="sm:col-span-2" label="Proposed fix" hint="Optional." htmlFor="act-fix">
          <Input id="act-fix" maxLength={1000} value={fix} onChange={(e: Change) => setFix(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-body text-ink sm:col-span-2">
          <input type="checkbox" checked={withTask} onChange={(e) => setWithTask(e.target.checked)} /> Create linked follow-up task
        </label>
        {withTask ? (
          <div className="grid gap-3 rounded-lg bg-sunken p-3 sm:col-span-2 sm:grid-cols-2">
            <Field
              className="sm:col-span-2"
              label="Task"
              required
              htmlFor="act-task"
              error={tried && badTask.title ? 'Enter the task' : undefined}
            >
              <Input
                id="act-task"
                maxLength={200}
                value={taskTitle}
                invalid={tried && badTask.title}
                onChange={(e: Change) => setTaskTitle(e.target.value)}
              />
            </Field>
            <Field label="Owner" required htmlFor="act-task-owner" error={tried && badTask.owner ? 'Choose an owner' : undefined}>
              <Select
                id="act-task-owner"
                value={taskOwner}
                invalid={tried && badTask.owner}
                onChange={(e: Change) => setTaskOwner(e.target.value)}
              >
                <option value="">Choose an owner</option>
                {owners.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Due date" required htmlFor="act-task-date" error={tried && badTask.date ? 'Required' : undefined}>
                <Input
                  id="act-task-date"
                  type="date"
                  value={date}
                  invalid={tried && badTask.date}
                  onChange={(e: Change) => setDate(e.target.value)}
                />
              </Field>
              <Field label="Time" required htmlFor="act-task-time" error={tried && badTask.time ? 'Required' : undefined}>
                <Input
                  id="act-task-time"
                  type="time"
                  value={time}
                  invalid={tried && badTask.time}
                  onChange={(e: Change) => setTime(e.target.value)}
                />
              </Field>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------------------------- edit details */

export function EditDetailsDialog({ c, onClose, onDone }: Props) {
  const meta = useComplaintMeta()
  const [category, setCategory] = useState(c.category)
  const [subcategory, setSubcategory] = useState(c.subcategory)
  const [component, setComponent] = useState(c.component)
  const [priority, setPriority] = useState<Priority>(c.priority)
  const [department, setDepartment] = useState(c.department)
  const [title, setTitle] = useState(c.title)
  const [details, setDetails] = useState(c.details)
  const local = useLocalComplaint(c.complaintId)
  const state = useRecordStateCtx()
  const lastNow = (state ? state.data?.lastAction?.text : local?.lastAction) ?? c.updates.at(-1)?.text ?? 'Complaint logged'
  const [lastAction, setLastAction] = useState(lastNow)
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const { busy, error, run } = useRun(onDone)
  // Complaint Type Master: active types; the complaint's own (possibly legacy / deactivated) value stays selectable.
  const activeSubs = meta?.categories[category] ?? []
  const subs =
    category === c.category && !activeSubs.includes(c.subcategory) ? [c.subcategory, ...activeSubs] : meta ? activeSubs : [subcategory]
  const catOptions = meta ? [...(meta.categories[c.category] ? [] : [c.category]), ...Object.keys(meta.categories)] : [c.category]
  const bad = { title: title.trim().length < 4, reason: reason.trim().length < 3, sub: !subs.includes(subcategory) }
  const save = () => {
    setTried(true)
    if (bad.title || bad.reason || bad.sub) return
    const body: Record<string, unknown> = { reason: reason.trim() }
    if (priority !== c.priority) body.priority = priority
    if (department !== c.department) body.department = department
    if (component !== c.component) body.component = component
    if (category !== c.category || subcategory !== c.subcategory) Object.assign(body, { category, subcategory })
    if (title.trim() !== c.title) body.title = title.trim()
    if (details.trim() !== c.details) body.details = details.trim()
    const lastChanged = lastAction.trim() !== lastNow
    // "Last action status" is a screen-level note in the shared complaint store (as in the current app).
    const saveLast = () => {
      if (lastChanged)
        updateComplaint(c.complaintId, () => ({ lastAction: lastAction.trim() }), {
          title: 'Issue details edited',
          meta: `${me().name} · Last action → ${lastAction.trim()} — ${reason.trim()}`,
        })
    }
    if (state) {
      // API mode: the last action note is saved on the server (PATCH /complaints/:id/notes) before the details.
      if (Object.keys(body).length === 1 && !lastChanged) return onClose()
      return run(async () => {
        if (lastChanged) await state.notes({ lastAction: lastAction.trim() })
        return Object.keys(body).length === 1 ? c : patch<ApiComplaint>(`/complaints/${enc(c.complaintId)}`, body)
      })
    }
    if (Object.keys(body).length === 1) {
      if (!lastChanged) return onClose()
      syncLocal(c)
      saveLast()
      return onDone(c)
    }
    run(() => patch<ApiComplaint>(`/complaints/${enc(c.complaintId)}`, body), saveLast)
  }
  return (
    <Modal
      open
      size="lg"
      title="Edit issue details"
      description={`${c.complaintId} · the change and its reason are kept in the history. A new priority recalculates the SLA.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Save changes" busy={busy} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field label="Issue category" required htmlFor="ed-cat">
          <Select
            id="ed-cat"
            value={category}
            onChange={(e: Change) => {
              setCategory(e.target.value)
              setSubcategory(e.target.value === c.category ? c.subcategory : (meta?.categories[e.target.value]?.[0] ?? ''))
            }}
          >
            {catOptions.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </Field>
        <Field label="Sub-category" required htmlFor="ed-sub" error={tried && bad.sub ? 'Choose a sub-category' : undefined}>
          <Select id="ed-sub" value={subcategory} onChange={(e: Change) => setSubcategory(e.target.value)}>
            {subs.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Priority" required htmlFor="ed-pri" hint={meta ? `Resolution SLA ${meta.slaHours[priority]} hours` : undefined}>
          <Select id="ed-pri" value={priority} onChange={(e: Change) => setPriority(e.target.value as Priority)}>
            {(meta?.priorities ?? ['Critical', 'High', 'Medium', 'Low']).map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        <Field label="Department" required htmlFor="ed-dept" hint="A new category routes to its department unless you choose one.">
          <Select id="ed-dept" value={department} onChange={(e: Change) => setDepartment(e.target.value)}>
            {(meta?.departments ?? [c.department]).map((d) => (
              <option key={d}>{d}</option>
            ))}
          </Select>
        </Field>
        <Field className="sm:col-span-2" label="Component" htmlFor="ed-comp">
          <Select id="ed-comp" value={component} onChange={(e: Change) => setComponent(e.target.value)}>
            {[...new Set([c.component, ...(meta?.components ?? [])])].filter(Boolean).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </Field>
        <Field
          className="sm:col-span-2"
          label="Issue title"
          required
          htmlFor="ed-title"
          error={tried && bad.title ? 'At least 4 characters' : undefined}
        >
          <Input
            id="ed-title"
            maxLength={200}
            value={title}
            invalid={tried && bad.title}
            onChange={(e: Change) => setTitle(e.target.value)}
          />
        </Field>
        <Field className="sm:col-span-2" label="Issue details" htmlFor="ed-details">
          <Textarea id="ed-details" rows={4} maxLength={4000} value={details} onChange={(e: Change) => setDetails(e.target.value)} />
        </Field>
        <Field
          className="sm:col-span-2"
          label="Last action status"
          hint="Shown as the last action on the record. The next update replaces it."
          htmlFor="ed-last"
        >
          <Input id="ed-last" maxLength={300} value={lastAction} onChange={(e: Change) => setLastAction(e.target.value)} />
        </Field>
        <Field
          className="sm:col-span-2"
          label="Reason for the change"
          required
          htmlFor="ed-reason"
          error={tried && bad.reason ? 'Give the reason (at least 3 characters)' : undefined}
        >
          <Input id="ed-reason" value={reason} invalid={tried && bad.reason} onChange={(e: Change) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/* ------------------------------------------------------------------------------ resolve / close */

const SUB_OK = ['Assigned', 'In progress', 'Pending', 'Awaiting spare', 'Awaiting vendor', 'Awaiting repair']

/**
 * Update resolution (current app: ResolutionModal + workflow panel). "Save progress" posts an update without resolving;
 * "Record resolution" resolves and is for the assigned employee only (maker-checker). Redressal / outcome dates and the
 * evidence tick go to PATCH /complaints/:id/notes (audited) in API mode; without the API they stay in the shared
 * complaint store, as in the current app.
 */
export function ResolveDialog({ c, onClose, onDone }: Props) {
  const meta = useComplaintMeta()
  const local = useLocalComplaint(c.complaintId)
  const block = resolveBlock(c)
  const today = istDay(nowMs())
  const [outcome, setOutcome] = useState('Resolved')
  const [note, setNote] = useState('')
  const [fix, setFix] = useState(c.proposedFix ?? '')
  const [replacement, setReplacement] = useState('')
  const [downtime, setDowntime] = useState('')
  const stateCtx = useRecordStateCtx()
  const held = stateCtx ? stateCtx.data : local // API mode: the audited record state; else the shared store
  const [redressal, setRedressal] = useState(held?.redressalDate ?? '')
  // UAT 15.12.2026: no separate "Outcome date" on screen any more — it follows the resolution day (kept for old reports)
  const [outcomeDate] = useState(held?.outcomeDate ?? '')
  const [subStatus, setSubStatus] = useState(SUB_OK.includes(c.subStatus) ? c.subStatus : 'In progress')
  const [evidence, setEvidence] = useState(held?.evidence ?? false)
  const [tried, setTried] = useState<'resolve' | 'progress' | null>(null)
  const { busy, error, run } = useRun(onDone)
  const dt = downtime.trim() === '' ? undefined : Number(downtime)
  const bad = {
    note: note.trim().length < 3,
    dt: dt !== undefined && (Number.isNaN(dt) || dt < 0),
    redressal: !!redressal && redressal > today,
    outcomeDate: !!outcomeDate && outcomeDate > today,
  }
  const toast = useToast()
  const saveLocal = async (resolved: boolean) => {
    const redressalDate = redressal || (resolved ? today : undefined)
    const outDate = outcomeDate || (resolved ? today : undefined)
    if (stateCtx) {
      // API mode: the resolution / update itself is already saved; the dates, evidence tick and remark go to the audited record state
      try {
        await stateCtx.notes({
          ...(note.trim() ? { remark: note.trim().slice(0, 2000) } : {}),
          ...(redressalDate ? { redressalDate } : {}),
          ...(outDate ? { outcomeDate: outDate } : {}),
          evidence,
        })
      } catch (e) {
        toast.error('Saved, but the redressal / outcome dates and evidence were not', errMsg(e, 'Could not save the resolution details'))
      }
      return
    }
    updateComplaint(c.complaintId, () => ({ redressalDate, outcomeDate: outDate, evidence, remark: note.trim() || local?.remark || '' }), {
      title: 'Resolution updated',
      meta: `${me().name} · Outcome ${resolved ? outcome : 'Pending'}${evidence ? ' · evidence recorded' : ''}`,
    })
  }
  const resolve = () => {
    setTried('resolve')
    if (block || bad.note || bad.dt || bad.redressal || bad.outcomeDate) return
    run(
      () =>
        post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/resolve`, {
          outcome,
          note: note.trim(),
          replacement: replacement || undefined,
          downtimeH: dt,
        }),
      async (n) => {
        await saveLocal(true)
        saveLink(
          n.complaintId,
          { resolvedBy: me().name, resolvedAt: n.resolution?.at ?? new Date().toISOString(), resolutionNote: note.trim() },
          `Resolved by assigned employee: ${note.trim()}`,
        )
      },
    )
  }
  const progress = () => {
    setTried('progress')
    if (bad.dt || bad.redressal || bad.outcomeDate) return
    run(
      () =>
        post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/updates`, {
          kind: 'Note',
          text: (note.trim() || fix.trim() || 'Resolution details updated').slice(0, 2000),
          subStatus: subStatus !== c.subStatus ? subStatus : undefined,
          proposedFix: fix.trim() !== (c.proposedFix ?? '') ? fix.trim() : undefined,
        }),
      async () => {
        await saveLocal(false)
      },
    )
  }
  const subs = (meta?.subStatuses ?? SUB_OK).filter((s) => s !== 'New' && s !== 'Resolved')
  return (
    <Modal
      open
      size="lg"
      title="Update resolution"
      description={`${c.complaintId} · save progress at any time; recording the resolution moves it to Resolved and sends a closure check to an authorised user.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" variant="secondary" loading={busy && tried === 'progress'} disabled={busy} onClick={progress}>
            Save progress
          </Button>
          <Button
            icon="check"
            loading={busy && tried === 'resolve'}
            disabled={busy || !!block}
            title={block ?? undefined}
            onClick={resolve}
          >
            Record resolution
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        {block ? (
          <Alert tone="warning" className="sm:col-span-2">
            {block} You can still save progress.
          </Alert>
        ) : null}
        <Field className="sm:col-span-2" label="Proposed fix" hint="Optional. Saved with the progress update." htmlFor="res-fix">
          <Input id="res-fix" maxLength={1000} value={fix} onChange={(e: Change) => setFix(e.target.value)} />
        </Field>
        <Field
          label="Complaint closure date"
          htmlFor="res-redressal"
          error={tried && bad.redressal ? 'Cannot be in the future' : undefined}
        >
          <Input
            id="res-redressal"
            type="date"
            max={today}
            value={redressal}
            invalid={!!tried && bad.redressal}
            onChange={(e: Change) => setRedressal(e.target.value)}
          />
        </Field>
        <Field label="Outcome" required htmlFor="res-out">
          <Select id="res-out" value={outcome} onChange={(e: Change) => setOutcome(e.target.value)}>
            {(meta?.outcomes ?? ['Resolved', 'Partially resolved', 'Not resolved']).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Sub-status (save progress)" hint={`Now: ${c.subStatus}`} htmlFor="res-sub">
          <Select id="res-sub" value={subStatus} onChange={(e: Change) => setSubStatus(e.target.value)}>
            {subs.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field
          label="ATM downtime (hours)"
          hint="Optional."
          htmlFor="res-dt"
          error={tried && bad.dt ? 'Enter hours, 0 or more' : undefined}
        >
          <Input
            id="res-dt"
            inputMode="decimal"
            value={downtime}
            invalid={!!tried && bad.dt}
            onChange={(e: Change) => setDowntime(e.target.value.replace(/[^\d.]/g, ''))}
          />
        </Field>
        <Field label="Component replaced" hint="Optional." htmlFor="res-rep">
          <Select id="res-rep" value={replacement} onChange={(e: Change) => setReplacement(e.target.value)}>
            <option value="">None</option>
            {(meta?.components ?? []).map((k) => (
              <option key={k}>{k}</option>
            ))}
          </Select>
        </Field>
        <Field
          className="sm:col-span-2"
          label="What was done"
          required
          htmlFor="res-note"
          error={tried === 'resolve' && bad.note ? 'Describe the resolution (at least 3 characters)' : undefined}
        >
          <Textarea
            id="res-note"
            rows={3}
            maxLength={2000}
            value={note}
            invalid={tried === 'resolve' && bad.note}
            onChange={(e: Change) => setNote(e.target.value)}
            placeholder="Resolution, tests completed and complainant confirmation"
          />
        </Field>
        <label className="flex items-center gap-2 text-body text-ink sm:col-span-2">
          <input type="checkbox" checked={evidence} onChange={(e) => setEvidence(e.target.checked)} /> Restoration evidence recorded
        </label>
      </div>
    </Modal>
  )
}

/** CRM verify: close the resolved complaint (same closure rules) or return it to the owner (POST /verify). */
export function CloseDialog({ c, onClose, onDone }: Props) {
  const local = useLocalComplaint(c.complaintId)
  const [hd, setHd] = useState(false)
  const [fr, setFr] = useState(false)
  const [note, setNote] = useState('')
  const stateCtx = useRecordStateCtx()
  const held = stateCtx ? stateCtx.data : local
  const [redressal, setRedressal] = useState(held?.redressalDate ?? (c.resolution ? istDay(c.resolution.at) : ''))
  const { busy, error, run } = useRun(onDone)
  const toast = useToast()
  const maker = closeBlock(c)
  const needNote = c.resolution?.outcome === 'Not resolved'
  const blockers = [
    maker,
    c.resolution?.outcome !== 'Resolved' && `Outcome must be Resolved (now ${c.resolution?.outcome ?? 'not recorded'})`,
    !redressal && 'Complaint closure date not recorded',
    !fr && 'FR sign-off not ticked',
    !hd && 'HD Team validation not ticked',
    needNote && !note.trim() && 'Closing an unresolved complaint needs a note',
  ].filter(Boolean) as string[]
  const save = () => {
    if (blockers.length) return
    run(
      () =>
        post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/verify`, {
          decision: 'Verified',
          hdValidation: hd,
          frSignOff: fr,
          note: note.trim() || undefined,
        }),
      async (n) => {
        const outcomeDate = held?.outcomeDate || istDay(n.closedAt ?? new Date().toISOString())
        if (stateCtx) {
          // API mode: the closure is saved; the dates go to the audited record state
          await stateCtx
            .notes({ redressalDate: redressal, outcomeDate })
            .catch((e: unknown) =>
              toast.error('Closed, but the redressal / outcome dates were not saved', errMsg(e, 'Could not save the dates')),
            )
        } else updateComplaint(c.complaintId, (x) => ({ redressalDate: redressal, outcomeDate: x.outcomeDate || outcomeDate }))
        saveLink(
          n.complaintId,
          { closedBy: me().name, closedAt: n.closedAt ?? new Date().toISOString(), closureNote: note.trim() || 'Verified and closed' },
          `Closed by authorized user${note.trim() ? `: ${note.trim()}` : ''}`,
        )
      },
    )
  }
  // CRM verify step (Resolved → CRM verify → Closed, or returned to the owner as Open)
  const sendBack = () =>
    run(() => post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/verify`, { decision: 'Returned', note: note.trim() }))
  return (
    <Modal
      open
      size="lg"
      title="CRM verify"
      description={`${c.complaintId} · resolved by ${c.resolution?.by ?? '—'} (${c.resolution?.outcome ?? '—'}). The SLA is judged on the resolution time.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            icon="arrowLeft"
            variant="edit-outline"
            disabled={busy || !!maker || !note.trim()}
            title={maker ?? (!note.trim() ? 'Write why the resolution is returned' : 'Send back to the owner as Open')}
            onClick={sendBack}
          >
            Return to owner
          </Button>
          <Button icon="check" loading={busy} disabled={blockers.length > 0} title={blockers.join(' · ') || undefined} onClick={save}>
            Verify and close
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        {error ? <Alert>{error}</Alert> : null}
        {c.resolution?.note ? <p className="rounded-lg bg-sunken px-3 py-2 text-body text-ink-soft">{c.resolution.note}</p> : null}
        <Field
          label="Complaint closure date"
          required
          htmlFor="cl-redressal"
          error={!redressal ? 'Record the complaint closure date' : undefined}
        >
          <Input
            id="cl-redressal"
            type="date"
            max={istDay(nowMs())}
            value={redressal}
            invalid={!redressal}
            onChange={(e: Change) => setRedressal(e.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 text-body text-ink">
          <input type="checkbox" checked={hd} onChange={(e) => setHd(e.target.checked)} /> HD Team validation complete
        </label>
        <label className="flex items-center gap-2 text-body text-ink">
          <input type="checkbox" checked={fr} onChange={(e) => setFr(e.target.checked)} /> FR sign-off received
        </label>
        <Field label="Closure remark" required={needNote} htmlFor="cl-note">
          <Textarea id="cl-note" rows={2} maxLength={1000} value={note} onChange={(e: Change) => setNote(e.target.value)} />
        </Field>
        {blockers.length ? (
          <Alert tone="warning" title="Closure blocked">
            <ul className="list-disc pl-4">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          </Alert>
        ) : (
          <Alert tone="success">All closure checks passed. The complaint can be closed.</Alert>
        )}
      </div>
    </Modal>
  )
}

/**
 * CRM check of an app-raised complaint (UAT 15.12.2026): the CRM Executive checks it, modifies it if required and
 * submits it — POST /complaints/:id/submit; the server then sends the level-1 e-mail (no Admin approval). A changed issue
 * category re-derives the priority and the auto e-mail subject.
 */
export function SubmitDialog({ c, onClose, onDone }: Props) {
  const meta = useComplaintMeta()
  const types =
    meta?.types ?? (meta ? Object.entries(meta.categories).flatMap(([category, list]) => list.map((type) => ({ category, type }))) : [])
  const cur = `${c.category} / ${c.subcategory}`
  const options = types.map((t) => `${t.category} / ${t.type}`)
  const [issue, setIssue] = useState(cur)
  const [flm, setFlm] = useState<'Done' | 'Not Done' | ''>(c.flm ?? '')
  const [details, setDetails] = useState(c.details ?? '')
  const [authority, setAuthority] = useState(c.reportingAuthority)
  const [note, setNote] = useState('')
  const { busy, error, run } = useRun(onDone)
  const authorities = meta?.reportingAuthorities ?? ['Franchise (by App)', 'CRM Executive (by CRM)', 'Field Officer (by App)']
  const save = () => {
    const [category, subcategory] = issue.split(' / ')
    run(() =>
      post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/submit`, {
        ...(issue !== cur ? { category, subcategory } : {}),
        ...(flm && flm !== c.flm ? { flm } : {}),
        ...(details.trim() !== (c.details ?? '').trim() ? { details: details.trim() } : {}),
        ...(authority !== c.reportingAuthority && authorities.includes(authority) ? { reportingAuthority: authority } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    )
  }
  return (
    <Modal
      open
      size="lg"
      title="Check and submit complaint"
      description={`${c.complaintId} · raised in the app. Check it, modify it if required and submit: the level-1 e-mail goes out automatically.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Submit" busy={busy} />}
    >
      {error ? <Alert className="mb-3">{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Reporting authority" htmlFor="sb-auth">
          <Select id="sb-auth" value={authority} onChange={(e: Change) => setAuthority(e.target.value)}>
            {[...new Set([c.reportingAuthority, ...authorities])].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Issue category" hint="Priority and e-mail subject follow the issue category" htmlFor="sb-issue">
          <Select id="sb-issue" value={issue} onChange={(e: Change) => setIssue(e.target.value)}>
            {[...new Set([cur, ...options])].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="FLM status">
          <div role="radiogroup" aria-label="FLM status" className="flex h-8 flex-wrap items-center gap-4">
            {(['Done', 'Not Done'] as const).map((o) => (
              <label key={o} className="flex cursor-pointer items-center gap-2 text-body text-ink">
                <input type="radio" name="sb-flm" checked={flm === o} onChange={() => setFlm(o)} className="h-4 w-4 accent-brand-600" />
                {o}
              </label>
            ))}
          </div>
        </Field>
        <Field label="Email subject" hint="Generated">
          <p className="flex min-h-8 items-center text-body text-ink-soft tabular-nums">{c.title}</p>
        </Field>
        <Field className="sm:col-span-2" label="Issue remark" htmlFor="sb-details">
          <Textarea id="sb-details" rows={3} maxLength={4000} value={details} onChange={(e: Change) => setDetails(e.target.value)} />
        </Field>
        <Field className="sm:col-span-2" label="Check note" hint="Optional · kept in the history" htmlFor="sb-note">
          <Input
            id="sb-note"
            maxLength={500}
            value={note}
            onChange={(e: Change) => setNote(e.target.value)}
            placeholder="e.g. Confirmed with the FR on call"
          />
        </Field>
      </div>
    </Modal>
  )
}

export function ReopenDialog({ c, onClose, onDone }: Props) {
  return (
    <ReasonDialog
      title="Re-Open complaint"
      description={`${c.complaintId} · status goes back to Open (Reopened), the SLA restarts and the escalation level goes back to L1.`}
      confirmLabel="Re-Open"
      tone="danger"
      minLength={3}
      maxLength={1000}
      placeholder="e.g. Resolution not holding"
      onClose={onClose}
      onConfirm={async (reason) => {
        const next = await post<ApiComplaint>(`/complaints/${enc(c.complaintId)}/reopen`, { reason })
        syncLocal(next) // same shared store the current app reads (keeps its local enrichments)
        onDone(next)
      }}
    />
  )
}

/* ------------------------------------------------------------------------ preventive maintenance */

export function MaintenanceDialog({
  atmId,
  complaintId,
  defaultTitle = '',
  onClose,
  onDone,
}: {
  atmId: string
  complaintId?: string
  defaultTitle?: string
  onClose: () => void
  onDone: () => void
}) {
  const people = useEmployees()
  const toast = useToast()
  const [title, setTitle] = useState(defaultTitle)
  const [ownerId, setOwnerId] = useState('')
  const [due, setDue] = useState(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10))
  const [tried, setTried] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bad = { title: title.trim().length < 3, owner: !ownerId, due: !due }
  const save = async () => {
    setTried(true)
    if (bad.title || bad.owner || bad.due) return
    setBusy(true)
    setError(null)
    try {
      const m = await post<{ maintenanceId: string }>('/complaints/maintenance', {
        atmOrSite: atmId,
        title: title.trim(),
        ownerId,
        due,
        source: complaintId ? `Complaint ${complaintId}` : 'Asset review',
        complaintId,
      })
      toast.success(`${m.maintenanceId} created`, `${title.trim()} · ${atmId}`)
      onDone()
    } catch (e) {
      setError(errMsg(e, 'Could not create the task'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title="Create maintenance task"
      description={`Preventive work on ATM ${atmId}.`}
      onClose={onClose}
      footer={<Foot onClose={onClose} onSave={save} label="Create task" busy={busy} />}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field
          className="sm:col-span-2"
          label="Task"
          required
          htmlFor="mt-title"
          error={tried && bad.title ? 'Describe the task' : undefined}
        >
          <Input
            id="mt-title"
            value={title}
            invalid={tried && bad.title}
            onChange={(e: Change) => setTitle(e.target.value)}
            placeholder="e.g. Replace UPS battery bank"
          />
        </Field>
        <Field label="Owner" required htmlFor="mt-owner" error={tried && bad.owner ? 'Choose an owner' : undefined}>
          <Select id="mt-owner" value={ownerId} invalid={tried && bad.owner} onChange={(e: Change) => setOwnerId(e.target.value)}>
            <option value="">{people ? 'Choose an employee' : 'Loading…'}</option>
            {(people ?? []).map((p) => (
              <option key={p.employeeId} value={p.employeeId}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Due date" required htmlFor="mt-due">
          <Input id="mt-due" type="date" value={due} onChange={(e: Change) => setDue(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
