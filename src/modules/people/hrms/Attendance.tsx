import { useEffect, useMemo, useState } from 'react'
import { get, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { fetchAll } from '@/data/bizApi'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  PersonCell,
  Select,
} from '@/ds/ui'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { errMsg, fmtDay, fmtTime, istIso, istToday, type InputEv, type SelectEv } from '../lib'

// Same data and actions as the current HRMS › Attendance screen: GET /hrms/attendance?date= (server limits roles
// without HRMS Edit to their own rows), stats, punch in / out, HR "mark attendance", shift / status filters, CSV export.

type Status = 'Present' | 'Late' | 'On Leave' | 'Half Day'
type ApiRow = {
  attId: string
  employeeId: string
  empName: string
  department: string
  designation?: string
  shift?: string
  date: string
  punchIn?: string
  punchOut?: string
  workMinutes?: number
  status: Status
  source?: string
}
type Stats = { total: number; present: number; late: number; onLeave: number; halfDay: number; avgWorkMinutes: number }

const STATUSES: Status[] = ['Present', 'Late', 'On Leave', 'Half Day']
const SHIFTS = [
  { value: 'General', label: 'General (09:30–18:30)' },
  { value: 'Morning', label: 'Morning (07:00–15:30)' },
  { value: 'Night', label: 'Night (22:00–06:30)' },
]
const FILTERS = ['date', 'q', 'shift', 'status'] as const

const workText = (r: ApiRow) => {
  if (r.status === 'On Leave') return '0h'
  if (r.punchIn && !r.punchOut) return 'In progress'
  const m = r.workMinutes ?? 0
  return `${Math.floor(m / 60)}h ${m % 60}m`
}

export default function Attendance() {
  const pick = useColumnPick('hr-attendance')
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const date = values.date || istToday()
  const [punching, setPunching] = useState<'in' | 'out' | null>(null)
  const [marking, setMarking] = useState(false)

  // The whole day is loaded (as in the current screen) so shift and status filter the full list.
  const list = useApi(
    () =>
      Promise.all([
        fetchAll<ApiRow>('/hrms/attendance', { date, q: values.q || undefined }),
        get<{ stats: Stats }>('/hrms/attendance', { date, limit: 1 }),
      ]).then(([rows, r]) => ({
        rows,
        stats: r.stats,
      })),
    [date, values.q],
  )
  const rows = useMemo(
    () =>
      (list.data?.rows ?? []).filter(
        (r) =>
          (!values.shift || (r.shift ?? 'General').toLowerCase().includes(values.shift.toLowerCase())) &&
          (!values.status || r.status === values.status),
      ),
    [list.data, values.shift, values.status],
  )
  const stats = list.data?.stats
  // counts for the status dropdown: the loaded day (search applied server-side), within the chosen shift
  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {}
    ;(list.data?.rows ?? []).forEach((r) => {
      if (!values.shift || (r.shift ?? 'General').toLowerCase().includes(values.shift.toLowerCase())) c[r.status] = (c[r.status] ?? 0) + 1
    })
    return c
  }, [list.data, values.shift])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  // the day and the status tab are the view: Clear resets search and shift only, in one URL update
  const filtered = Boolean(values.q || values.shift)
  const clearAll = () => {
    search.reset()
    update({ q: '', shift: '' })
  }

  const punch = async (kind: 'in' | 'out') => {
    setPunching(kind)
    try {
      const r = await post<ApiRow>(
        kind === 'in' ? '/hrms/attendance/punch-in' : '/hrms/attendance/punch-out',
        kind === 'in' ? { source: 'Web' } : undefined,
      )
      toast.success(kind === 'in' ? `Punched in (${r.status})` : 'Punched out')
      list.reload()
    } catch (e) {
      toast.error(kind === 'in' ? 'Punch in failed' : 'Punch out failed', errMsg(e))
    } finally {
      setPunching(null)
    }
  }

  const exportCsv = () => {
    downloadCsv(
      `HRMS_Attendance_${date}`,
      ['Employee ID', 'Employee name', 'Department', 'Designation', 'Shift', 'Date', 'Punch in', 'Punch out', 'Work hours', 'Status'],
      rows.map((r) => [
        r.employeeId,
        r.empName,
        r.department,
        r.designation ?? '',
        r.shift ?? '',
        r.date,
        fmtTime(r.punchIn),
        fmtTime(r.punchOut),
        workText(r),
        r.status,
      ]),
    )
    toast.success(`Exported ${rows.length} attendance records`)
  }

  return (
    // 19.12.2026 (design system): crisp page; the day, search, Filters and Export sit in the card's toolbar
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Attendance"
        meta={
          list.data ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {stats ? (
                <>
                  <Badge tone="success">
                    {stats.present} present{stats.total ? ` · ${Math.round((stats.present / stats.total) * 100)}%` : ''}
                  </Badge>
                  {stats.late ? <Badge tone="warning">{stats.late} late</Badge> : null}
                  {stats.onLeave ? <Badge tone="violet">{stats.onLeave} on leave</Badge> : null}
                  {stats.halfDay ? <Badge tone="info">{stats.halfDay} half day</Badge> : null}
                </>
              ) : null}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
              Refresh
            </Button>
            {allow('Create') ? (
              <>
                <Button
                  variant="success-outline"
                  size="sm"
                  icon="clock"
                  loading={punching === 'in'}
                  disabled={!!punching}
                  onClick={() => punch('in')}
                >
                  Punch in
                </Button>
                <Button
                  variant="danger-outline"
                  size="sm"
                  icon="logOut"
                  loading={punching === 'out'}
                  disabled={!!punching}
                  onClick={() => punch('out')}
                >
                  Punch out
                </Button>
              </>
            ) : null}
            {allow('Edit') ? (
              <Button size="sm" icon="plus" onClick={() => setMarking(true)}>
                Mark attendance
              </Button>
            ) : null}
          </>
        }
      />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
        <ListBar
          count={rows.length}
          noun={['record', 'records']}
          view={
            <Input
              type="date"
              className="w-36! shrink-0"
              value={date}
              onChange={(e: InputEv) => update({ date: e.target.value === istToday() ? '' : e.target.value })}
              aria-label="Date"
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search name, employee ID or department',
            label: 'Search Employee',
          }}
        >
          <FiltersButton count={(values.status ? 1 : 0) + (values.shift ? 1 : 0)} onReset={() => update({ status: '', shift: '' })}>
            <FilterField label="Status">
              <Select
                value={values.status || 'all'}
                onChange={(e: SelectEv) => update({ status: e.target.value === 'all' ? '' : e.target.value })}
                aria-label="Status"
              >
                <option value="all">All{list.data ? ` (${Object.values(statusCounts).reduce((a, b) => a + b, 0)})` : ''}</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                    {list.data ? ` (${statusCounts[s] ?? 0})` : ''}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Shift">
              <Select value={values.shift} onChange={(e: SelectEv) => update({ shift: e.target.value })} aria-label="Shift">
                <option value="">Any shift</option>
                {SHIFTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <ColumnsPick pick={pick} />
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>

        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={list.loading && !list.data}
            rows={pageRows}
            rowKey={(r: ApiRow) => r.attId}
            minWidth={960}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'calendar'}
                title={filtered ? 'No matching attendance' : `No attendance for ${fmtDay(date)}`}
                description={
                  filtered ? 'Try another search, shift or status, or pick another date.' : 'Punches recorded for this day show up here.'
                }
                action={
                  filtered ? (
                    <Button variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={pickColumns(pick, [
              { key: 'emp', header: 'Employee', cell: (r: ApiRow) => <PersonCell name={r.empName} secondary={r.employeeId} /> },
              {
                key: 'dept',
                header: 'Department & Role',
                cell: (r: ApiRow) => (
                  <span className="block max-w-[14rem]">
                    <span className="block truncate text-ink-soft" title={r.department}>
                      {r.department}
                    </span>
                    <span className="block truncate text-caption text-muted" title={r.designation}>
                      {r.designation ?? '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'shift',
                header: 'Shift',
                cell: (r: ApiRow) => <span className="whitespace-nowrap text-ink-soft">{r.shift ?? 'General (09:30–18:30)'}</span>,
              },
              {
                key: 'in',
                header: 'Punch in',
                cell: (r: ApiRow) => <span className="whitespace-nowrap tabular-nums">{fmtTime(r.punchIn)}</span>,
              },
              {
                key: 'out',
                header: 'Punch out',
                cell: (r: ApiRow) => <span className="whitespace-nowrap tabular-nums">{fmtTime(r.punchOut)}</span>,
              },
              {
                key: 'work',
                header: 'Work hours',
                cell: (r: ApiRow) => <span className="whitespace-nowrap text-ink-soft tabular-nums">{workText(r)}</span>,
              },
              {
                key: 'status',
                header: 'Status',
                cell: (r: ApiRow) => (
                  <span className="whitespace-nowrap">
                    <StatusBadge value={r.status} />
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

      <MarkDialog open={marking} date={date} onClose={() => setMarking(false)} onDone={list.reload} />
    </div>
  )
}

/** HR marks / corrects a day: POST /hrms/attendance/mark (HRMS Edit). Employee ID and a remark are required. */
function MarkDialog({ open, date, onClose, onDone }: { open: boolean; date: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ employeeId: '', status: 'Present' as Status, punchIn: '', punchOut: '', remark: '' })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  // every opening starts blank: no half-typed entry or error left from a cancelled one
  useEffect(() => {
    if (!open) return
    setF({ employeeId: '', status: 'Present', punchIn: '', punchOut: '', remark: '' })
    setErrors({})
  }, [open])
  const set = (k: keyof typeof f, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors((e) => ({ ...e, [k]: '' }))
  }
  const submit = async () => {
    const e: Record<string, string> = {}
    if (f.employeeId.trim().length < 3) e.employeeId = 'Enter the employee ID, for example EMP-014.'
    if (f.remark.trim().length < 3) e.remark = 'Enter a remark of at least 3 characters.'
    if (f.punchIn && f.punchOut && f.punchOut <= f.punchIn) e.punchOut = 'Punch out must be after punch in.'
    setErrors(e)
    if (Object.values(e).some(Boolean)) return
    setBusy(true)
    try {
      await post('/hrms/attendance/mark', {
        employeeId: f.employeeId.trim(),
        date,
        status: f.status,
        ...(f.punchIn && f.status !== 'On Leave' ? { punchIn: new Date(istIso(date, f.punchIn)).toISOString() } : {}),
        ...(f.punchOut && f.status !== 'On Leave' ? { punchOut: new Date(istIso(date, f.punchOut)).toISOString() } : {}),
        remark: f.remark.trim(),
      })
      toast.success(`Attendance marked for ${f.employeeId.trim()}`)
      setF({ employeeId: '', status: 'Present', punchIn: '', punchOut: '', remark: '' })
      onClose()
      onDone()
    } catch (err) {
      setErrors({ form: errMsg(err, 'Could not mark attendance') })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      size="lg"
      open={open}
      onClose={() => !busy && onClose()}
      dismissible={!busy}
      title="Mark attendance"
      description={`For ${fmtDay(date)}. The remark is kept in the attendance history.`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={submit}>
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Employee ID" required error={errors.employeeId} htmlFor="mk-emp">
          <Input
            id="mk-emp"
            placeholder="EMP-0108"
            value={f.employeeId}
            invalid={!!errors.employeeId}
            onChange={(e: InputEv) => set('employeeId', e.target.value)}
          />
        </Field>
        <Field label="Status" required htmlFor="mk-status">
          <Select id="mk-status" value={f.status} onChange={(e: SelectEv) => set('status', e.target.value)}>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
        </Field>
        <Field label="Punch in (IST)" hint="Optional" htmlFor="mk-in">
          <Input
            id="mk-in"
            type="time"
            disabled={f.status === 'On Leave'}
            value={f.punchIn}
            onChange={(e: InputEv) => set('punchIn', e.target.value)}
          />
        </Field>
        <Field label="Punch out (IST)" hint="Optional" error={errors.punchOut} htmlFor="mk-out">
          <Input
            id="mk-out"
            type="time"
            disabled={f.status === 'On Leave'}
            value={f.punchOut}
            invalid={!!errors.punchOut}
            onChange={(e: InputEv) => set('punchOut', e.target.value)}
          />
        </Field>
        <Field label="Remark" required error={errors.remark || errors.form} htmlFor="mk-remark" className="sm:col-span-2">
          <Input
            id="mk-remark"
            placeholder="Regularised: biometric failure"
            value={f.remark}
            invalid={!!errors.remark}
            onChange={(e: InputEv) => set('remark', e.target.value)}
          />
        </Field>
      </div>
    </Modal>
  )
}
