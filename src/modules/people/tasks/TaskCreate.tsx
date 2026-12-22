import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { FileRow, PickFile } from '@/ds/FileDrop'
import { Alert, Badge, Button, Card, CardHeader, CRISP_SCOPE, Field, FORM_BAR, Input, PageHeader, Select, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { errMsg, localInputToIso, toLocalInput, type InputEv, type SelectEv, type TextEv } from '../lib'
import { DEPTS, KINDS, PRIORITIES, loadPeople, type Employee, type Kind, type Priority, type Task } from './taskTypes'
import { ParentTaskPicker } from './ParentTaskPicker'
import { useMasterOptions } from '@/lib/masters'

// Add task (/communication-hub/team-tasks/create): POST /tasks, then each attachment is uploaded
// (POST /files, entity WorkTask) and attached as evidence. Templates, TAT presets and "save and create another" kept.

const TEMPLATES = [
  {
    label: 'KYC verification',
    title: 'Verify KYC dossier and release recommendation',
    outcome: 'Approved KYC pack uploaded, verified by the team lead and cleared for Finance handoff.',
    desc: 'Maker-checker verification of the franchisee Aadhaar, PAN, bank statement and municipal trade certificate.',
    dept: 'Verification',
    priority: 'High' as Priority,
    hours: 12,
  },
  {
    label: 'Cash audit',
    title: 'Franchise cash loading discrepancy audit',
    outcome: 'Cash register reconciled against CBR and physical vault slips with supervisor sign-off.',
    desc: 'Audit CBR entries against cash loading slips for the past 7 days to close the discrepancy docket.',
    dept: 'Operations',
    priority: 'Critical' as Priority,
    hours: 4,
  },
  {
    label: 'Site maintenance',
    title: 'ATM site equipment check and transformer inspection',
    outcome: 'Physical inspection completed with photos uploaded and the maintenance checklist signed.',
    desc: 'Verify UPS backup, battery cages, router signal strength and camera recording uptime on site.',
    dept: 'Projects',
    priority: 'Medium' as Priority,
    hours: 24,
  },
  {
    label: 'RP roll dispatch',
    title: 'Dispatch thermal RP rolls to site',
    outcome: 'Waybill generated and RP rolls dispatched to the franchisee with delivery confirmation.',
    desc: 'Send 20 thermal receipt paper rolls to the franchise site as per the monthly replenishment request.',
    dept: 'Operations',
    priority: 'Medium' as Priority,
    hours: 48,
  },
]
const PRESETS = [4, 12, 24, 48, 72, 168]
const presetLabel = (h: number) => (h < 24 ? `${h}h` : h === 168 ? '7 days' : `${h / 24} day${h === 24 ? '' : 's'}`)

const blank = () => ({
  title: '',
  expectedOutcome: '',
  description: '',
  priority: 'Medium' as Priority,
  department: 'Verification',
  kind: 'Ad-hoc' as Kind,
  assigneeId: '',
  reviewerId: '',
  approverId: '',
  due: toLocalInput(Date.now() + 24 * 3600_000),
  parentId: '',
  entityId: '',
  entityLabel: '',
  depLabel: '',
})

export default function TaskCreate() {
  // Masters: departments are the admin-editable 'departments' list (DEPTS = fallback)
  const deptOpts = useMasterOptions('departments', { fallback: DEPTS }).options
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Tasks')
  const [f, setF] = useState(blank)
  const [files, setFiles] = useState<File[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'open' | 'another' | null>(null)
  const [people, setPeople] = useState<Employee[]>([])
  useEffect(() => {
    void loadPeople().then(setPeople)
  }, [])

  const set = <K extends keyof ReturnType<typeof blank>>(k: K, v: ReturnType<typeof blank>[K]) => {
    setF((x) => ({ ...x, [k]: v }))
    if (errors[k]) setErrors(({ [k]: _drop, ...rest }) => rest)
  }
  const dueMs = useMemo(() => Date.parse(localInputToIso(f.due)), [f.due])
  const tatHours = Number.isNaN(dueMs) ? 0 : Math.max(1, Math.ceil((dueMs - Date.now()) / 3600_000))

  const validate = () => {
    const e: Record<string, string> = {}
    if (f.title.trim().length < 4) e.title = 'Enter at least 4 characters.'
    if (!f.expectedOutcome.trim()) e.expectedOutcome = 'Expected outcome is required: it defines "done" for verification.'
    if (!f.due || Number.isNaN(dueMs)) e.due = 'Enter a valid due date and time.'
    else if (dueMs <= Date.now()) e.due = 'The due date must be in the future.'
    if (f.approverId && f.approverId === f.assigneeId) e.approverId = 'The approver cannot be the assignee.'
    setErrors(e)
    return !Object.keys(e).length
  }

  const create = async (another: boolean) => {
    if (!validate()) return toast.error('Check the highlighted fields')
    setBusy(another ? 'another' : 'open')
    try {
      const entityId = f.entityId.trim().toUpperCase()
      const t = await post<Task>('/tasks', {
        title: f.title.trim(),
        description: f.description.trim() || f.title.trim(),
        expectedOutcome: f.expectedOutcome.trim(),
        priority: f.priority,
        department: f.department,
        kind: f.kind,
        dueAt: localInputToIso(f.due),
        assigneeId: f.assigneeId || undefined,
        reviewerId: f.reviewerId || undefined,
        approverId: f.approverId || undefined,
        parentId: f.parentId || undefined,
        entityId: entityId || undefined,
        entityLabel: f.entityLabel.trim() || entityId || undefined,
        depLabel: f.depLabel.trim() || undefined,
        source: 'Manual / Web Form',
      })
      let failed = 0
      for (const file of files) {
        try {
          const up = await uploadFile(file, { purpose: 'task-evidence', entity: 'WorkTask', ref: t.taskId })
          await post(`/tasks/${encodeURIComponent(t.taskId)}/evidence`, { name: file.name, size: file.size, fileId: up.fileId })
        } catch {
          failed++
        }
      }
      toast.success(
        `${t.taskId} created`,
        `SLA ${t.tatHours}h${failed ? ` · ${failed} attachment${failed === 1 ? '' : 's'} could not be uploaded` : ''}`,
      )
      if (another) {
        setF(blank())
        setFiles([])
        setErrors({})
      } else navigate(`/communication-hub/team-tasks/my/${encodeURIComponent(t.taskId)}`)
    } catch (e) {
      toast.error('Could not create the task', errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  const person = (k: 'assigneeId' | 'reviewerId' | 'approverId', label: string, none: string, hint?: string) => (
    <Field label={label} htmlFor={`tc-${k}`} error={errors[k]} hint={hint}>
      <Select id={`tc-${k}`} value={f[k]} onChange={(e: SelectEv) => set(k, e.target.value)}>
        <option value="">{none}</option>
        {people.map((p) => (
          <option key={p.employeeId} value={p.employeeId}>
            {p.name}
            {p.designation ? ` · ${p.designation}` : ''}
          </option>
        ))}
      </Select>
    </Field>
  )

  if (!allow('Create'))
    return (
      <div>
        <PageHeader title="Add task" breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]} />
        <Alert tone="warning">Your role cannot create tasks.</Alert>
      </div>
    )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader title="Add task" breadcrumbs={[{ label: 'Team tasks', to: '/communication-hub/team-tasks' }]} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="1. What needs doing" icon="fileText" />
            <div className="grid gap-3 p-4">
              <Field label="Task Title" required htmlFor="tc-title" error={errors.title}>
                <Input
                  id="tc-title"
                  value={f.title}
                  maxLength={160}
                  onChange={(e: InputEv) => set('title', e.target.value)}
                  placeholder="Verify KYC dossier for FR-MH-00124"
                />
              </Field>
              <Field
                label='Expected Outcome / Definition of "Done"'
                required
                htmlFor="tc-outcome"
                error={errors.expectedOutcome}
                hint="What does done look like? The reviewer checks against this."
              >
                <Textarea
                  id="tc-outcome"
                  rows={2}
                  value={f.expectedOutcome}
                  onChange={(e: TextEv) => set('expectedOutcome', e.target.value)}
                />
              </Field>
              <Field label="Description" htmlFor="tc-desc">
                <Textarea id="tc-desc" rows={4} value={f.description} onChange={(e: TextEv) => set('description', e.target.value)} />
              </Field>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Priority Level" htmlFor="tc-pri">
                  <Select id="tc-pri" value={f.priority} onChange={(e: SelectEv) => set('priority', e.target.value as Priority)}>
                    {PRIORITIES.map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </Select>
                </Field>
                <Field label="Department" htmlFor="tc-dept">
                  <Select id="tc-dept" value={f.department} onChange={(e: SelectEv) => set('department', e.target.value)}>
                    {deptOpts.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Kind" htmlFor="tc-kind">
                  <Select id="tc-kind" value={f.kind} onChange={(e: SelectEv) => set('kind', e.target.value as Kind)}>
                    {KINDS.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="2. People" description="Ad-hoc tasks with an approver need approval before they can close" icon="users" />
            <div className="grid gap-3 p-4 sm:grid-cols-3">
              {person('assigneeId', 'Assignee', 'Unassigned', 'Leave unassigned to triage later')}
              {person('reviewerId', 'Reviewer', 'No reviewer')}
              {person('approverId', 'Approver', 'No approval needed')}
            </div>
          </Card>

          <Card>
            <CardHeader title="3. Due date and SLA" icon="clock" />
            <div className="grid gap-3 p-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-label text-muted">Due in</span>
                {PRESETS.map((h) => (
                  <Button key={h} size="sm" variant="secondary" onClick={() => set('due', toLocalInput(Date.now() + h * 3600_000))}>
                    {presetLabel(h)}
                  </Button>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Due (IST)" required htmlFor="tc-due" error={errors.due}>
                  <Input id="tc-due" type="datetime-local" value={f.due} onChange={(e: InputEv) => set('due', e.target.value)} />
                </Field>
                <div className="self-end pb-2 text-body text-ink-soft">
                  {tatHours ? (
                    <>
                      Target TAT <span className="font-semibold text-ink tabular-nums">{tatHours}h</span> ·{' '}
                      {fmtDateTime(new Date(dueMs).toISOString())}
                    </>
                  ) : (
                    '—'
                  )}
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="4. Links and dependencies" icon="layers" />
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="Parent Task (if creating a subtask)" htmlFor="tc-parent" hint="Makes this a sub-task. Search any open task.">
                <ParentTaskPicker id="tc-parent" value={f.parentId} onChange={(v) => set('parentId', v)} />
              </Field>
              <Field label="Dependency note" htmlFor="tc-dep" hint="For example: waits for site survey">
                <Input id="tc-dep" value={f.depLabel} onChange={(e: InputEv) => set('depLabel', e.target.value)} />
              </Field>
              <Field label="Linked record ID" htmlFor="tc-ent" hint="Franchise, site, ATM, tracker or docket ID">
                <Input
                  id="tc-ent"
                  value={f.entityId}
                  onChange={(e: InputEv) => set('entityId', e.target.value)}
                  placeholder="FR-MH-00124"
                />
              </Field>
              <Field label="Linked record name" htmlFor="tc-entl">
                <Input
                  id="tc-entl"
                  value={f.entityLabel}
                  onChange={(e: InputEv) => set('entityLabel', e.target.value)}
                  placeholder="ABC Franchise · Pune"
                />
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="5. Attachments"
              description="Added as evidence once the task is created"
              icon="file"
              action={<PickFile multiple label="Add files" icon="plus" onFiles={(list) => setFiles((x) => [...x, ...list])} />}
            />
            {files.length ? (
              <div className="flex flex-col gap-1.5 px-4 py-3">
                {files.map((file, i) => (
                  <FileRow
                    key={`${file.name}-${i}`}
                    name={file.name}
                    size={file.size}
                    onRemove={() => setFiles((x) => x.filter((_, j) => j !== i))}
                  />
                ))}
              </div>
            ) : (
              <p className="px-4 py-4 text-body text-muted">No files added.</p>
            )}
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title="Templates" description="Fills the form; you can still edit" icon="sparkles" />
          <ul className="divide-y divide-line">
            {TEMPLATES.map((t) => (
              <li key={t.label}>
                <button
                  type="button"
                  className="block w-full px-4 py-2.5 text-left hover:bg-sunken"
                  onClick={() => {
                    setF((x) => ({
                      ...x,
                      title: t.title,
                      expectedOutcome: t.outcome,
                      description: t.desc,
                      department: t.dept,
                      priority: t.priority,
                      due: toLocalInput(Date.now() + t.hours * 3600_000),
                    }))
                    setErrors({})
                    toast.info(`Template applied: ${t.label}`)
                  }}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-body font-medium text-ink">{t.label}</span>
                    <Badge tone="neutral">{t.hours}h</Badge>
                  </span>
                  <span className="mt-0.5 block text-label text-muted">
                    {t.dept} · {t.priority}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      <div className={FORM_BAR}>
        <Button icon="x" variant="danger-outline" disabled={!!busy} onClick={() => navigate(-1)}>
          Cancel
        </Button>
        <Button variant="brand-outline" icon="plus" loading={busy === 'another'} disabled={!!busy} onClick={() => create(true)}>
          Save and add another
        </Button>
        <Button icon="check" loading={busy === 'open'} disabled={!!busy} onClick={() => create(false)}>
          Add task
        </Button>
      </div>
    </div>
  )
}
