import { useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { deleteEmployee, getEmployee, setEmployeeStatus, useEmployees, useEmployeesLoad } from '@/data/employeeStore'
import type { Employee } from '@/data/employees'
import { canIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Loading,
  Modal,
  PageHeader,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { MenuDetailLayout, SectionMenu } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { maskTail, useRights } from './shared'
import { useScrollSpy } from './useScrollSpy'

// Employee record (onboarding): every section of the onboarding form on one page with a side menu,
// plus status, history, print, edit (current onboarding form) and delete.

const SECTIONS = [
  // 19.12.2026 (design system): same section menu as Security policy / Company settings (icon = the card's icon)
  { key: 'basic', label: 'Basic and personal', icon: 'user', tone: '#2563eb' },
  { key: 'address', label: 'Address and contact', icon: 'mapPin', tone: '#0d9488' },
  { key: 'employment', label: 'Employment', icon: 'briefcase', tone: '#7c3aed' },
  { key: 'education', label: 'Education and experience', icon: 'fileText', tone: '#ea580c' },
  { key: 'bank', label: 'Bank and salary', icon: 'landmark', tone: '#4f46e5' },
  { key: 'history', label: 'History', icon: 'history', tone: '#64748b' },
]
const yes = (v?: boolean) => (v ? 'Yes' : 'No')

export default function EmployeeRecord() {
  const { id = '' } = useParams()
  const key = decodeURIComponent(id)
  const navigate = useNavigate()
  const toast = useToast()
  useEmployees()
  const load = useEmployeesLoad()
  const allow = useRights('Users')
  const emp = getEmployee(key)
  const [showAccount, setShowAccount] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [statusTo, setStatusTo] = useState<Employee['status'] | null>(null)
  const [section, setSection] = useState('basic')
  const detailRef = useRef<HTMLDivElement>(null)
  const jump = useScrollSpy(
    detailRef,
    SECTIONS.map((x) => x.key),
    (k) => `emp-${k}`,
    setSection,
  )
  const serverId = emp?.id && !emp.id.startsWith('NEW-') ? emp.id : null
  const history = useApi(
    () =>
      serverId
        ? get<{ history?: { at: string; by: string; action: string; detail?: string }[]; employeeId?: string }>(
            `/onboarding/employees/${encodeURIComponent(serverId)}`,
          )
        : Promise.resolve(null),
    [serverId],
  )

  if (!emp) {
    if (!load.loaded) return load.error ? <ErrorState message={load.error} /> : <Loading label="Loading employee record…" />
    return <Navigate to="/hrms/employees" replace />
  }
  const go = (k: string) => {
    setSection(k)
    jump(k)
    detailRef.current?.querySelector(`#emp-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // Same checks as the current record: Users › Edit to change status, plus Onboarding › Approve to activate / deactivate.
  const changeStatus = (to: Employee['status']) => {
    if (!canIn('Users', 'Edit') || !canIn('Onboarding', 'Approve'))
      return toast.error('Not allowed', 'Activating or deactivating needs Users › Edit and Onboarding › Approve.')
    setEmployeeStatus([emp.id], to)
    toast.success(`Status changed to ${to}`)
    setStatusTo(null)
  }
  const nextStatus: Employee['status'] = emp.status === 'Active' ? 'Inactive' : 'Active'
  // The current record let Users › Delete remove any record. The server only deletes a record that is still Pending and
  // never activated (onboarding service deleteOnbEmployee → NOT_DRAFT), so with a backend other statuses explain why.
  const serverDeletable = emp.status === 'Pending' && !history.data?.employeeId
  const canDelete = allow('Delete')
  const askDelete = () =>
    apiEnabled && !serverDeletable
      ? toast.info(
          'This record cannot be deleted',
          `Only records still pending approval and never activated can be deleted (this one is ${emp.status}). Deactivate it instead.`,
        )
      : setDeleting(true)
  const job = emp.jobType || emp.onboardAs

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={emp.fullName}
        breadcrumbs={[{ label: 'Employees', to: '/hrms/employees' }]}
        meta={<StatusBadge value={emp.status} label={emp.status === 'Pending' ? 'Pending approval' : emp.status} />}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="printer" onClick={() => window.print()}>
              Print
            </Button>
            {canDelete ? (
              <Button variant="danger-outline" size="sm" icon="trash" onClick={askDelete}>
                Delete
              </Button>
            ) : null}
            {allow('Edit') ? (
              <Button
                variant={emp.status === 'Active' ? 'danger-outline' : 'success-outline'}
                size="sm"
                icon={emp.status === 'Active' ? 'pause' : 'play'}
                onClick={() => setStatusTo(nextStatus)}
              >
                {emp.status === 'Active' ? 'Deactivate' : 'Activate'}
              </Button>
            ) : null}
            {allow('Edit') ? (
              <Button
                variant="edit-outline"
                size="sm"
                icon="edit"
                onClick={() => navigate(`/hrms/employees/${encodeURIComponent(emp.id)}/edit`)}
              >
                Edit
              </Button>
            ) : null}
          </>
        }
      />
      <MenuDetailLayout
        detailRef={detailRef}
        menu={
          <div className="flex min-h-0 flex-col gap-3 lg:max-h-full lg:self-start [&>nav]:self-stretch">
            <Card className="flex items-center gap-3 p-3">
              {emp.photoUrl ? (
                <img src={emp.photoUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
              ) : (
                <Avatar name={emp.fullName} size={48} />
              )}
              <div className="min-w-0 text-label">
                <p className="truncate text-body font-semibold text-ink">{emp.fullName}</p>
                <p className="truncate text-muted">{emp.designation || '—'}</p>
                <p className="text-muted tabular-nums">{emp.employeeCode}</p>
              </div>
            </Card>
            <SectionMenu label="Employee record" title="Record" current={section} onSelect={go} items={SECTIONS} />
          </div>
        }
      >
        <Card id="emp-basic">
          <CardHeader title="Basic and personal" icon="user" />
          <DetailList
            items={[
              { label: 'Employee code', value: <span className="tabular-nums">{emp.employeeCode}</span> },
              { label: 'TP code', value: <span className="tabular-nums">{emp.tpCode}</span> },
              { label: 'Onboarded as', value: emp.onboardAs },
              { label: 'Full name', value: emp.fullName },
              { label: 'Date of birth', value: emp.dob ? fmtDate(emp.dob) : undefined },
              { label: 'Gender', value: emp.gender },
              { label: "Father's / husband's name", value: emp.fatherHusbandName },
              { label: "Mother's name", value: emp.motherName },
              { label: 'Spouse name', value: emp.spouseName },
              { label: 'Marital status', value: emp.maritalStatus },
              { label: 'Nationality', value: emp.nationality },
              { label: 'Blood group', value: emp.bloodGroup },
              { label: 'Relation name', value: emp.relationName },
              { label: 'PAN', value: emp.panNo ? <span className="tabular-nums">{emp.panNo}</span> : undefined },
              { label: 'Joining notification', value: yes(emp.sendNotification) },
            ]}
          />
        </Card>
        <Card id="emp-address">
          <CardHeader title="Address and contact" icon="mapPin" />
          <DetailList
            items={[
              { label: 'Mobile', value: emp.mobile ? <span className="tabular-nums">{emp.mobile}</span> : undefined },
              { label: 'Official email', value: emp.officialEmail || emp.email },
              { label: 'Personal mobile', value: emp.personalMobile },
              { label: 'Personal email', value: emp.personalEmail },
              {
                label: 'Emergency contact',
                value: [emp.emergencyContactPerson, emp.emergencyContactNo].filter(Boolean).join(' · ') || undefined,
              },
              { label: 'Residential address', value: emp.residentialAddress },
              { label: 'Permanent address', value: emp.sameAsPermanent ? 'Same as residential' : emp.permanentAddress },
              { label: 'PO / tehsil', value: [emp.po, emp.tehsil].filter(Boolean).join(' / ') || undefined },
              { label: 'Police station', value: emp.policeStation },
              { label: 'District / state', value: [emp.district, emp.state].filter(Boolean).join(', ') || undefined },
              { label: 'PIN code', value: emp.pinCode },
              { label: 'Residence phone', value: emp.residenceContactNo },
            ]}
          />
        </Card>
        <Card id="emp-employment">
          <CardHeader title="Employment" icon="briefcase" />
          <DetailList
            items={[
              { label: 'Department', value: emp.department },
              { label: 'Designation', value: emp.designation },
              { label: 'Functional role', value: emp.functionalRole },
              { label: 'Job type', value: job },
              { label: 'Date of joining', value: emp.dateOfJoining ? fmtDate(emp.dateOfJoining) : undefined },
              { label: 'Org unit', value: emp.orgUnitName },
              { label: 'Project', value: emp.project },
              { label: 'Reporting manager', value: emp.reportingManager },
              job === 'Contractual' ? { label: 'Vendor / agency', value: emp.vendorName } : null,
              job === 'Contractual'
                ? { label: 'Contract ends', value: emp.contractEndDate ? fmtDate(emp.contractEndDate) : undefined }
                : null,
              { label: 'Salary booked under', value: emp.salaryBookedUnderProject },
              { label: 'Experience here', value: emp.currentOrgExperience },
              { label: 'Geo-fencing zone', value: emp.geoFencingName },
              { label: 'Live tracking', value: yes(emp.liveTracking) },
              {
                label: 'Key skills',
                value: emp.skills?.length ? (
                  <span className="flex flex-wrap gap-1">
                    {emp.skills.map((s) => (
                      <Badge key={s}>{s}</Badge>
                    ))}
                  </span>
                ) : undefined,
              },
            ]}
          />
        </Card>
        <Card id="emp-education" className="shrink-0 overflow-hidden">
          <CardHeader title="Education and experience" icon="fileText" />
          <SubTable
            title="Education"
            rows={emp.education ?? []}
            cols={[
              ['Course', (r) => [r.course, r.specialization].filter(Boolean).join(' · ')],
              ['University', (r) => r.university],
              ['Type', (r) => r.courseType],
              ['Year', (r) => r.passingYear],
              ['Score', (r) => (r.percentage ? `${r.percentage}%` : '')],
            ]}
          />
          <SubTable
            title="Work experience"
            rows={emp.workExperience ?? []}
            cols={[
              ['Company', (r) => r.companyName],
              ['Role', (r) => r.jobTitle],
              ['Period', (r) => [r.fromDate && fmtDate(r.fromDate), r.toDate && fmtDate(r.toDate)].filter(Boolean).join(' – ')],
              ['Experience', (r) => r.totalExperience],
              ['Reason for leaving', (r) => r.leavingReason],
            ]}
          />
          <SubTable
            title="Training"
            rows={emp.training ?? []}
            cols={[
              ['Training', (r) => r.training],
              ['Institute', (r) => r.institute],
              ['Certification', (r) => r.certification],
              ['Completed', (r) => (r.dateOfCompletion ? fmtDate(r.dateOfCompletion) : '')],
              ['Grade', (r) => r.grade],
            ]}
          />
        </Card>
        <Card id="emp-bank">
          <CardHeader
            title="Bank and salary"
            icon="landmark"
            action={
              emp.accountNumber ? (
                <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setShowAccount((v) => !v)}>
                  {showAccount ? 'Hide account number' : 'Show account number'}
                </Button>
              ) : null
            }
          />
          <DetailList
            items={[
              { label: 'Name as per bank', value: emp.nameAsPerBank },
              { label: 'Bank', value: emp.bankName },
              { label: 'Branch', value: emp.bankBranch },
              { label: 'IFSC', value: emp.ifscCode ? <span className="tabular-nums">{emp.ifscCode}</span> : undefined },
              {
                label: 'Account number',
                value: emp.accountNumber ? (
                  <span className="tabular-nums">{showAccount ? emp.accountNumber : maskTail(emp.accountNumber)}</span>
                ) : undefined,
              },
              { label: 'Account status', value: emp.accountStatus },
              { label: 'Cheque facility', value: emp.chequeFacility },
              { label: 'Salary payout mode', value: emp.salaryPayoutMode },
            ]}
          />
        </Card>
        <Card id="emp-history">
          <CardHeader title="History" icon="history" description={emp.createdAt ? `Created ${fmtDateTime(emp.createdAt)}` : undefined} />
          {history.error && !history.data ? (
            <ErrorState message={history.error} onRetry={history.reload} />
          ) : history.data?.history?.length ? (
            <ul className="divide-y divide-line">
              {[...history.data.history].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap gap-x-3 px-4 py-2 text-body">
                  <span className="w-32 shrink-0 text-muted">{fmtDateTime(h.at)}</span>
                  <span className="min-w-0 flex-1">
                    {h.action}
                    {h.detail ? <span className="text-muted"> · {h.detail}</span> : null}
                  </span>
                  <span className="text-muted">{h.by}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="history"
              title={serverId ? 'No changes recorded yet' : 'Saving…'}
              description={history.data?.employeeId ? `Employee ID ${history.data.employeeId}` : undefined}
            />
          )}
        </Card>
        {/* room after the last section so every section can reach the top and light up its menu item (as Security policy) */}
        <div aria-hidden className="hidden shrink-0 lg:block" style={{ height: 'max(0px, calc(100vh - 460px))' }} />
      </MenuDetailLayout>

      {statusTo ? (
        <Modal
          title={statusTo === 'Active' ? 'Activate employee' : 'Deactivate employee'}
          description={`${emp.fullName} · ${emp.employeeCode}`}
          onClose={() => setStatusTo(null)}
          size="sm"
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setStatusTo(null)}>
                Cancel
              </Button>
              <Button
                variant={statusTo === 'Active' ? 'success' : 'danger'}
                icon={statusTo === 'Active' ? 'play' : 'pause'}
                onClick={() => changeStatus(statusTo)}
              >
                {statusTo === 'Active' ? 'Activate' : 'Deactivate'}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-soft">
            {statusTo === 'Active'
              ? 'Activating a new record also creates the employee in the hierarchy.'
              : 'The employee is marked inactive.'}
          </p>
        </Modal>
      ) : null}
      {deleting ? (
        <ReasonDialog
          title={`Delete ${emp.fullName}`}
          description={
            apiEnabled
              ? `${emp.employeeCode} · only records not yet activated can be deleted`
              : `${emp.employeeCode} · removed from this browser's demo data`
          }
          confirmLabel="Delete record"
          onClose={() => setDeleting(false)}
          onConfirm={(r) => {
            if (deleteEmployee(emp.id, r)) {
              toast.success(`Employee ${emp.fullName} removed`)
              navigate('/hrms/employees')
            }
            setDeleting(false)
          }}
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
    </div>
  )
}

function SubTable<T extends { id: string }>({
  title,
  rows,
  cols,
}: {
  title: string
  rows: T[]
  cols: [string, (r: T) => React.ReactNode][]
}) {
  return (
    <div className="border-b border-line last:border-b-0">
      <p className="px-4 pt-3 pb-1 text-xs font-medium text-ink-soft">{title}</p>
      {rows.length ? (
        <DataTable
          rows={rows}
          rowKey={(r: T) => r.id}
          minWidth={600}
          columns={cols.map(([header, cell], i) => ({ key: String(i), header, cell: (r: T) => cell(r) || '—' }))}
        />
      ) : (
        <p className="px-4 pb-3 text-body text-subtle">None added</p>
      )}
    </div>
  )
}
