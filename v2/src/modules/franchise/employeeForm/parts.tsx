// Pieces of the v2 employee onboarding form (EmployeeForm.tsx): the backend mapping (copied from the current store,
// data/employeeStore.ts, where it is file-local), the education / experience / training dialogs and small controls.
import { useState, type ReactNode } from 'react'
import { createEmptyEmployee, type EducationRecord, type Employee, type EmployeeStatus, type ExperienceRecord, type JobType, type TrainingRecord } from '@/data/employees'
import { PIN_ACTIONS, Button, DataTable, Field, Input, Modal, Select, Textarea } from '~/ds/ui'
import { useMasterOptions } from '~/lib/masters'

// ══════════════════════════════ Backend mapping (same as data/employeeStore.ts) ══════════════════════════════
export type ApiEmployee = {
  onboardingId: string
  employeeCode: string
  tpCode: string
  onboardAs?: JobType
  fullName: string
  mobile?: string
  email?: string
  dateOfJoining?: string
  status: EmployeeStatus
  department?: string
  designation?: string
  reportingManager?: string
  project?: string
  profile?: Partial<Employee>
  createdAt?: string
  updatedAt?: string
}

/** Top-level backend fields; every other Employee field travels in `profile`. */
const TOP = ['id', 'onboardAs', 'employeeCode', 'tpCode', 'fullName', 'mobile', 'email', 'dateOfJoining', 'status', 'department', 'designation', 'reportingManager', 'project', 'createdAt', 'updatedAt'] as const

export function fromApi(x: ApiEmployee): Employee {
  return {
    ...createEmptyEmployee(),
    ...(x.profile ?? {}),
    id: x.onboardingId,
    onboardAs: x.onboardAs ?? 'Permanent',
    employeeCode: x.employeeCode,
    tpCode: x.tpCode,
    fullName: x.fullName,
    mobile: x.mobile ?? '',
    email: x.email ?? '',
    dateOfJoining: String(x.dateOfJoining ?? '').slice(0, 10),
    status: x.status,
    department: x.department ?? '',
    designation: x.designation ?? '',
    reportingManager: x.reportingManager ?? '',
    project: x.project ?? '',
    createdAt: String(x.createdAt ?? ''),
    updatedAt: String(x.updatedAt ?? ''),
  }
}

/** Request body for POST / PATCH /onboarding/employees. The photo never goes to the server; a masked account number is never echoed back. */
export function toApi(e: Employee) {
  const profile: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(e)) if (!(TOP as readonly string[]).includes(k) && v !== '' && v !== undefined) profile[k] = v
  delete profile.photoUrl
  if (typeof profile.accountNumber === 'string' && isMasked(profile.accountNumber)) delete profile.accountNumber
  const opt = (v: string) => (v?.trim() ? v.trim() : undefined)
  return {
    onboardAs: e.onboardAs,
    fullName: e.fullName.trim(),
    mobile: /^[6-9]\d{9}$/.test(e.mobile) ? e.mobile : undefined,
    email: opt(e.email),
    dateOfJoining: opt(e.dateOfJoining),
    department: opt(e.department),
    designation: opt(e.designation),
    reportingManager: opt(e.reportingManager),
    project: opt(e.project),
    profile,
  }
}

/** The server shows stored account numbers masked (XXXXXXXX1234); such a value is never a new number. */
export const isMasked = (v?: string) => !!v && /[X•*]/i.test(v)

// ══════════════════════════════ Small controls ══════════════════════════════
/** Options list that always contains the current value (records saved with a value no longer in the list keep it). */
export const withCurrent = (list: readonly string[], current?: string) => (current && !list.includes(current) ? [current, ...list] : [...list])

/**
 * `master`: the options come from that admin-editable master (System Configuration › Masters) and `list` is only the
 * fallback (mock mode / before it loads); the current value stays listed, marked "(inactive)" when it was deactivated.
 */
export function Options({ list, current, placeholder, master }: { list: readonly string[]; current?: string; placeholder?: string; master?: string }) {
  if (master) return <MasterOptionList master={master} list={list} current={current} placeholder={placeholder} />
  return (
    <>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {withCurrent(list, current).map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </>
  )
}

function MasterOptionList({ master, list, current, placeholder }: { master: string; list: readonly string[]; current?: string; placeholder?: string }) {
  const { options } = useMasterOptions(master, { current: current || undefined, fallback: list })
  return (
    <>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.inactive && o.value !== current}>
          {o.label}
        </option>
      ))}
    </>
  )
}

export function Radios<T extends string>({ name, value, options, onChange, disabled }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean }) {
  return (
    <div role="radiogroup" className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
      {options.map((o) => (
        <label key={o.value} className="flex cursor-pointer items-center gap-2 text-body text-ink">
          <input type="radio" name={name} checked={value === o.value} disabled={disabled} onChange={() => onChange(o.value)} className="h-4 w-4 accent-brand-600" />
          {o.label}
        </label>
      ))}
    </div>
  )
}

/** Editable child table (education / experience / training): rows with edit and delete. */
export function RowsTable<T extends { id: string }>({ rows, cols, empty, onEdit, onDelete, minWidth = 720 }: { rows: T[]; cols: [string, (r: T, i: number) => ReactNode][]; empty: string; onEdit: (r: T) => void; onDelete: (r: T) => void; minWidth?: number }) {
  if (!rows.length) return <p className="px-4 py-6 text-center text-body text-subtle">{empty}</p>
  return (
    <DataTable
      rows={rows}
      rowKey={(r: T) => r.id}
      minWidth={minWidth}
      columns={[
        ...cols.map(([header, cell], i) => ({ key: String(i), header, cell: (r: T) => cell(r, rows.indexOf(r)) || <span className="text-subtle">—</span> })),
        {
          key: 'actions',
          // 19.12.2026 (design system): pinned Actions with labelled buttons, as on every list
          header: 'Actions',
          ...PIN_ACTIONS,
          cell: (r: T) => (
            <span className="flex gap-1 whitespace-nowrap">
              <Button size="sm" icon="edit" onClick={() => onEdit(r)} variant="edit-outline">
                Edit
              </Button>
              <Button size="sm" icon="trash" onClick={() => onDelete(r)} variant="danger-outline">
                Delete
              </Button>
            </span>
          ),
        },
      ]}
    />
  )
}

// ══════════════════════════════ Dialogs ══════════════════════════════
// The current dialogs opened pre-filled with sample values (B.Tech · AKTU · 78.50 · Degree.pdf, Exp_Certificate.pdf,
// "Dexter India Training Center" …) that were saved as real data when left unchanged. v2 shows them as placeholders;
// the choice lists keep their first option as the default.
function DialogFooter({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  return (
    <>
      <Button variant="danger-outline" icon="x" onClick={onClose}>
        Cancel
      </Button>
      <Button icon="check" onClick={onSave}>Save record</Button>
    </>
  )
}

const COURSE_TYPES = ['Full Time', 'Part Time', 'Distance', 'Diploma']
const ATTACH_HINT = 'File name only, for reference: no file is uploaded.'

export function EducationDialog({ initial, onClose, onSave }: { initial: EducationRecord | null; onClose: () => void; onSave: (r: EducationRecord) => void }) {
  const [r, setR] = useState<EducationRecord>(() => ({
    id: initial?.id || '',
    course: initial?.course || '',
    specialization: initial?.specialization || '',
    state: initial?.state || '',
    university: initial?.university || '',
    courseType: initial?.courseType || 'Full Time',
    passingYear: initial?.passingYear || '',
    percentage: initial?.percentage || '',
    attachment: initial?.attachment || '',
  }))
  const set = (k: keyof EducationRecord) => (e: { target: { value: string } }) => setR((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Modal title={initial ? 'Edit education record' : 'Add education record'} onClose={onClose} footer={<DialogFooter onClose={onClose} onSave={() => onSave(r)} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Course">
          <Input value={r.course} onChange={set('course')} placeholder="e.g. B.Tech" />
        </Field>
        <Field label="Specialization">
          <Input value={r.specialization} onChange={set('specialization')} placeholder="e.g. Computer Science" />
        </Field>
        <Field label="State">
          <Input value={r.state} onChange={set('state')} placeholder="e.g. Uttar Pradesh" />
        </Field>
        <Field label="University / college">
          <Input value={r.university} onChange={set('university')} placeholder="e.g. AKTU" />
        </Field>
        <Field label="Course type">
          <Select value={r.courseType} onChange={set('courseType')}>
            <Options master="courseTypes" list={COURSE_TYPES} current={r.courseType} />
          </Select>
        </Field>
        <Field label="Passing year">
          <Input value={r.passingYear} onChange={set('passingYear')} placeholder="e.g. 2022" inputMode="numeric" />
        </Field>
        <Field label="Percentage / CGPA">
          <Input value={r.percentage} onChange={set('percentage')} placeholder="e.g. 78.50" />
        </Field>
        <Field label="Attachment name" hint={ATTACH_HINT}>
          <Input value={r.attachment} onChange={set('attachment')} placeholder="e.g. Degree.pdf" />
        </Field>
      </div>
    </Modal>
  )
}

export function ExperienceDialog({ initial, onClose, onSave }: { initial: ExperienceRecord | null; onClose: () => void; onSave: (r: ExperienceRecord) => void }) {
  const [r, setR] = useState<ExperienceRecord>(() => ({
    id: initial?.id || '',
    companyName: initial?.companyName || '',
    jobTitle: initial?.jobTitle || '',
    fromDate: initial?.fromDate || '',
    toDate: initial?.toDate || '',
    jobDescription: initial?.jobDescription || '',
    attachment: initial?.attachment || '',
    skills: initial?.skills || '',
    totalExperience: initial?.totalExperience || '',
    lastTakeHome: initial?.lastTakeHome || '',
    leavingReason: initial?.leavingReason || '',
  }))
  const set = (k: keyof ExperienceRecord) => (e: { target: { value: string } }) => setR((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Modal title={initial ? 'Edit work experience' : 'Add work experience'} onClose={onClose} footer={<DialogFooter onClose={onClose} onSave={() => onSave(r)} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name">
          <Input value={r.companyName} onChange={set('companyName')} />
        </Field>
        <Field label="Job title">
          <Input value={r.jobTitle} onChange={set('jobTitle')} />
        </Field>
        <Field label="From date">
          <Input type="date" value={r.fromDate} onChange={set('fromDate')} />
        </Field>
        <Field label="To date">
          <Input type="date" value={r.toDate} onChange={set('toDate')} />
        </Field>
        <Field label="Job description" className="sm:col-span-2">
          <Textarea rows={2} value={r.jobDescription} onChange={set('jobDescription')} />
        </Field>
        <Field label="Skills used">
          <Input value={r.skills} onChange={set('skills')} />
        </Field>
        <Field label="Total experience">
          <Input value={r.totalExperience} onChange={set('totalExperience')} placeholder="e.g. 2 Years 4 Months" />
        </Field>
        <Field label="Last take-home">
          <Input value={r.lastTakeHome} onChange={set('lastTakeHome')} placeholder="₹ 28,000" />
        </Field>
        <Field label="Leaving reason">
          <Input value={r.leavingReason} onChange={set('leavingReason')} placeholder="Better Opportunity" />
        </Field>
        <Field label="Attachment name" hint={ATTACH_HINT} className="sm:col-span-2">
          <Input value={r.attachment} onChange={set('attachment')} placeholder="e.g. Exp_Certificate.pdf" />
        </Field>
      </div>
    </Modal>
  )
}

export function TrainingDialog({ initial, onClose, onSave }: { initial: TrainingRecord | null; onClose: () => void; onSave: (r: TrainingRecord) => void }) {
  const [r, setR] = useState<TrainingRecord>(() => ({
    id: initial?.id || '',
    training: initial?.training || '',
    dateOfCompletion: initial?.dateOfCompletion || '',
    certification: initial?.certification || 'Completed',
    institute: initial?.institute || '',
    grade: initial?.grade || '',
    attachment: initial?.attachment || '',
  }))
  const set = (k: keyof TrainingRecord) => (e: { target: { value: string } }) => setR((x) => ({ ...x, [k]: e.target.value }))
  return (
    <Modal title={initial ? 'Edit training details' : 'Add training details'} onClose={onClose} footer={<DialogFooter onClose={onClose} onSave={() => onSave(r)} />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Training name" className="sm:col-span-2">
          <Input value={r.training} onChange={set('training')} />
        </Field>
        <Field label="Date of completion">
          <Input type="date" value={r.dateOfCompletion} onChange={set('dateOfCompletion')} />
        </Field>
        <Field label="Certification status">
          <Input value={r.certification} onChange={set('certification')} />
        </Field>
        <Field label="Institute / center">
          <Input value={r.institute} onChange={set('institute')} placeholder="e.g. Dexter India Training Center" />
        </Field>
        <Field label="Grade / marks">
          <Input value={r.grade} onChange={set('grade')} placeholder="e.g. A" />
        </Field>
        <Field label="Attachment name" hint={ATTACH_HINT} className="sm:col-span-2">
          <Input value={r.attachment} onChange={set('attachment')} placeholder="e.g. Training_Certificate.pdf" />
        </Field>
      </div>
    </Modal>
  )
}
