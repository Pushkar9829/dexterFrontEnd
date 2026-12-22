import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { deleteEmployee, employeeLoader, useEmployees } from '@/data/employeeStore'
import { DEPARTMENTS, DESIGNATIONS, ORG_UNITS, type Employee } from '@/data/employees'
import { downloadCsv } from '@/lib/export'
import { apiEnabled } from '@/lib/api'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Avatar,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  Pagination,
  Segmented,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { fmtDate } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { csvDate, useRights } from './shared'
import { ViewOnlyNote } from '@/modules/common/ViewOnlyNote'

// Employees (onboarding records): same store and rights as the current list (Users module rights; the API is
// /onboarding/employees). Filters live in the URL; a row opens the employee record.

const TABS = [
  { value: 'all', label: 'All staff' },
  { value: 'Active', label: 'Active' },
  { value: 'Pending', label: 'Pending approval' },
  { value: 'Probation', label: 'Probation' },
  { value: 'Inactive', label: 'Inactive' },
]
const FILTERS = ['tab', 'q', 'dept', 'job', 'unit', 'desig'] as const
const opts = (base: string[], live: string[]) => [...new Set([...base, ...live.filter(Boolean)])].sort((a, b) => a.localeCompare(b))

export default function Employees() {
  const pick = useColumnPick('franchise-employees')
  const navigate = useNavigate()
  const toast = useToast()
  const employees = useEmployees()
  const load = employeeLoader.use()
  const allow = useRights('Users')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [deleting, setDeleting] = useState<Employee | null>(null)
  const tab = TABS.some((t) => t.value === values.tab) ? values.tab : 'all'

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: employees.length }
    employees.forEach((e) => (c[e.status] = (c[e.status] ?? 0) + 1))
    return c
  }, [employees])
  const rows = useMemo(() => {
    const q = values.q.toLowerCase()
    return employees.filter((e) => {
      if (tab !== 'all' && e.status !== tab) return false
      if (values.dept && e.department !== values.dept) return false
      if (values.job && (e.jobType || e.onboardAs) !== values.job) return false
      if (values.unit && e.orgUnitName !== values.unit) return false
      if (values.desig && e.designation !== values.desig) return false
      return (
        !q ||
        [e.fullName, e.employeeCode, e.tpCode, e.email, e.mobile, e.designation, e.district].some((v) =>
          (v ?? '').toLowerCase().includes(q),
        )
      )
    })
  }, [employees, tab, values.dept, values.job, values.unit, values.desig, values.q])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.dept || values.job || values.unit || values.desig)
  // Clears search and dropdowns only; the status tab stays, as the current Reset did. One URL update.
  const clearAll = () => {
    search.reset()
    update({ q: '', dept: '', job: '', unit: '', desig: '' })
  }
  const exportCsv = () => {
    downloadCsv(
      `employee-records-${csvDate()}`,
      [
        'Employee code',
        'TP code',
        'Full name',
        'Mobile',
        'Email',
        'Department',
        'Designation',
        'Job type',
        'Org unit',
        'Status',
        'Joining date',
      ],
      rows.map((e) => [
        e.employeeCode,
        e.tpCode,
        e.fullName,
        e.mobile,
        e.email,
        e.department,
        e.designation,
        e.jobType || e.onboardAs,
        e.orgUnitName,
        e.status,
        e.dateOfJoining,
      ]),
    )
    toast.success(`${rows.length} employee records exported`)
  }

  return (
    // 19.12.2026 (design system): crisp page; one-line toolbar (count, status, search, Filters); pinned Actions
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Employees"
        meta={
          <span className="flex flex-wrap items-center gap-1.5">
            {counts.Active ? <Badge tone="success">{counts.Active.toLocaleString('en-IN')} active</Badge> : null}
            {counts.Pending ? <Badge tone="warning">{counts.Pending.toLocaleString('en-IN')} pending approval</Badge> : null}
            {counts.Probation ? <Badge tone="info">{counts.Probation.toLocaleString('en-IN')} on probation</Badge> : null}
          </span>
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => employeeLoader.reload()}>
              Refresh
            </Button>
            {allow('Create') ? (
              <Button size="sm" icon="userPlus" onClick={() => navigate('/hrms/employees/new')}>
                Onboard employee
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote module="Users" />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['employee', 'employees']}
          view={
            <Segmented
              neutral
              label="Status"
              value={tab}
              onChange={(v: string) => update({ tab: v === 'all' ? '' : v })}
              options={TABS.map((t) => ({ value: t.value, label: t.label, count: (counts[t.value] ?? 0).toLocaleString('en-IN') }))}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search name, code, phone or email',
            label: 'Search employees',
          }}
        >
          <FiltersButton
            count={[values.dept, values.job, values.unit, values.desig].filter(Boolean).length}
            onReset={() => update({ dept: '', job: '', unit: '', desig: '' })}
          >
            <FilterField label="Department">
              <Select
                value={values.dept}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ dept: e.target.value })}
                aria-label="Department"
              >
                <option value="">All departments</option>
                {opts(
                  DEPARTMENTS,
                  employees.map((e) => e.department),
                ).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Job type">
              <Select
                value={values.job}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ job: e.target.value })}
                aria-label="Job type"
              >
                <option value="">All job types</option>
                <option value="Permanent">Permanent</option>
                <option value="Contractual">Contractual</option>
              </Select>
            </FilterField>
            <FilterField label="Org unit">
              <Select
                value={values.unit}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ unit: e.target.value })}
                aria-label="Org unit"
              >
                <option value="">All org units</option>
                {opts(
                  ORG_UNITS,
                  employees.map((e) => e.orgUnitName),
                ).map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Designation">
              <Select
                value={values.desig}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ desig: e.target.value })}
                aria-label="Designation"
              >
                <option value="">All designations</option>
                {opts(
                  DESIGNATIONS,
                  employees.map((e) => e.designation),
                ).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          {allow('Export') ? (
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {load.error && !employees.length ? (
          <ErrorState message={load.error} onRetry={() => employeeLoader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={load.loading && !employees.length}
            rows={pageRows}
            rowKey={(e: Employee) => e.id}
            onRowClick={(e: Employee) => navigate(`/hrms/employees/${encodeURIComponent(e.id)}`)}
            minWidth={1100}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'users'}
                title={filtered || tab !== 'all' ? 'No employees match' : 'No employees yet'}
                description={filtered ? 'Try another search or filter.' : 'Onboard the first employee to see them here.'}
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : allow('Create') && tab === 'all' ? (
                    <Button size="sm" icon="userPlus" onClick={() => navigate('/hrms/employees/new')}>
                      Onboard employee
                    </Button>
                  ) : null
                }
              />
            }
            columns={pickColumns(pick, [
              {
                key: 'code',
                header: 'Employee Code',
                cell: (e: Employee) => (
                  <Link
                    to={`/hrms/employees/${encodeURIComponent(e.id)}`}
                    className="whitespace-nowrap font-medium text-brand-700 tabular-nums hover:underline"
                  >
                    {e.employeeCode || '—'}
                  </Link>
                ),
              },
              {
                key: 'name',
                header: 'Full Name',
                cell: (e: Employee) => (
                  <span className="flex min-w-0 items-center gap-2.5">
                    {e.photoUrl ? (
                      <img src={e.photoUrl} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
                    ) : (
                      <Avatar name={e.fullName} size={28} />
                    )}
                    <span className="min-w-0">
                      <Link
                        to={`/hrms/employees/${encodeURIComponent(e.id)}`}
                        className="block max-w-[16rem] truncate font-medium text-ink hover:text-brand-700"
                      >
                        {e.fullName}
                      </Link>
                      {e.tpCode ? <span className="block text-caption whitespace-nowrap text-muted tabular-nums">{e.tpCode}</span> : null}
                    </span>
                  </span>
                ),
              },
              {
                key: 'role',
                header: 'Department',
                cell: (e: Employee) => (
                  <span className="block max-w-[13rem]">
                    <span className="block truncate text-ink-soft" title={e.department || undefined}>
                      {e.department || '—'}
                    </span>
                    <span className="block truncate text-caption text-muted" title={e.designation || undefined}>
                      {e.designation || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'contact',
                header: 'Contact Number',
                cell: (e: Employee) => (
                  <span className="block">
                    <span className="block whitespace-nowrap tabular-nums">{e.mobile || '—'}</span>
                    <span className="block max-w-[14rem] truncate text-caption text-muted" title={e.email || undefined}>
                      {e.email || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'job',
                header: 'Job type',
                cell: (e: Employee) => <span className="whitespace-nowrap">{e.jobType || e.onboardAs || '—'}</span>,
              },
              {
                key: 'unit',
                header: 'Org unit',
                cell: (e: Employee) => (
                  <span className="block max-w-[12rem] truncate text-ink-soft" title={e.orgUnitName || undefined}>
                    {e.orgUnitName || '—'}
                  </span>
                ),
              },
              {
                key: 'doj',
                header: 'Joined',
                cell: (e: Employee) => <span className="whitespace-nowrap">{e.dateOfJoining ? fmtDate(e.dateOfJoining) : '—'}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                cell: (e: Employee) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={e.status} label={e.status === 'Pending' ? 'Pending approval' : e.status} />
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (e: Employee) => (
                  <span className="flex gap-1 whitespace-nowrap" onClick={(ev: React.MouseEvent) => ev.stopPropagation()}>
                    {allow('Edit') ? (
                      <Button
                        size="sm"
                        icon="edit"
                        aria-label={`Edit ${e.fullName}`}
                        onClick={() => navigate(`/hrms/employees/${encodeURIComponent(e.id)}/edit`)}
                        variant="edit-outline"
                      >
                        Edit
                      </Button>
                    ) : null}
                    {allow('Delete') ? (
                      <Button
                        size="sm"

                        icon="trash"
                        aria-label={`Delete ${e.fullName}`}
                        // Same rule as the record: the server deletes only records still pending approval, so other
                        // statuses are explained up front instead of showing "removed" and then the server's refusal.
                        onClick={() =>
                          apiEnabled && e.status !== 'Pending'
                            ? toast.info(
                                'This record cannot be deleted',
                                `Only records still pending approval and never activated can be deleted (this one is ${e.status}). Deactivate it instead.`,
                              )
                            : setDeleting(e)
                        }
                        variant="danger-outline"
                      >
                        Delete
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ])}
          />
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      {deleting ? (
        <ReasonDialog
          title={`Delete ${deleting.fullName}`}
          description={`${deleting.employeeCode} · only records not yet activated can be deleted`}
          confirmLabel="Delete record"
          onClose={() => setDeleting(null)}
          onConfirm={(r) => {
            if (deleteEmployee(deleting.id, r)) toast.success(`Employee ${deleting.fullName} removed`)
            setDeleting(null)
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
