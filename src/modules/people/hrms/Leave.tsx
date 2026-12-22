import { useEffect, useState } from 'react'
import { get, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  PersonCell,
  Segmented,
  Select,
  Switch,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { ColumnsPick, pickColumns, useColumnPick, FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { errMsg, fmtDay, fmtTime, istIso, istToday, me, type InputEv, type SelectEv, type TextEv } from '../lib'

// Same data and rules as the current HRMS › Leave & regularisation screen: /hrms/leaves (+ balance, decision, cancel)
// and /hrms/attendance/regularisations. Approvers (HRMS Approve) see everyone's requests; nobody decides their own.

const LEAVE_TYPES = ['Casual Leave', 'Sick Leave', 'Earned Leave', 'Leave Without Pay'] as const
type ReqStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled'
type Hist = { at: string; by: string; action: string; detail?: string }
type Base = {
  employeeId: string
  empName: string
  department: string
  userId?: string
  reason: string
  status: ReqStatus
  decidedByName?: string
  decidedAt?: string
  remark?: string
  history?: Hist[]
  createdAt: string
}
type LeaveReq = Base & { leaveId: string; type: string; from: string; to: string; halfDay: boolean; days: number; fy: string }
type RegReq = Base & { regId: string; date: string; punchIn: string; punchOut: string; requestedStatus: string }
type Balance = {
  employeeId: string
  fy: string
  types: { type: string; entitled: number | null; used: number; pending: number; available: number | null }[]
}

const STATUS_TABS = [
  { value: 'Pending', label: 'Pending' },
  { value: 'Approved', label: 'Approved' },
  { value: 'Rejected', label: 'Rejected' },
  { value: 'Cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
]
const FILTERS = ['view', 'status', 'q', 'type', 'mine'] as const

const isOwn = (r: Base) => (r.userId ? r.userId === (me()?.userId ?? me()?.name) : r.empName === me()?.name)
/** Days between two dates, Sundays excluded; a half day counts 0.5 (same as the backend). */
function leaveDays(from: string, to: string, halfDay: boolean) {
  if (halfDay) return 0.5
  let n = 0
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) if (new Date(t).getUTCDay() !== 0) n++
  return n
}

type Decide = { kind: 'leave' | 'reg'; id: string; decision: 'Approved' | 'Rejected' }

export default function Leave() {
  const pick = useColumnPick('hr-leave')
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const approver = allow('Approve')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const view: 'leave' | 'reg' = values.view === 'reg' ? 'reg' : 'leave'
  const status = values.status || 'Pending'
  const mine = values.mine === '1'
  const [applying, setApplying] = useState(false)
  const [regularising, setRegularising] = useState(false)
  const [decide, setDecide] = useState<Decide | null>(null)
  const [cancelling, setCancelling] = useState<{ kind: 'leave' | 'reg'; id: string } | null>(null)
  const [open, setOpen] = useState<LeaveReq | RegReq | null>(null)

  const balance = useApi(() => get<Balance>('/hrms/leaves/balance').catch(() => null), [])
  const query = { status: status === 'all' ? undefined : status, q: values.q || undefined, mine: mine ? 'true' : undefined, page, limit }
  const list = useApi(
    () =>
      view === 'leave'
        ? get<Page<LeaveReq | RegReq>>('/hrms/leaves', { ...query, type: values.type || undefined })
        : get<Page<LeaveReq | RegReq>>('/hrms/attendance/regularisations', query),
    [view, status, values.q, values.type, mine, page, limit],
  )
  // counts on the Leave requests / Regularisations tabs (same status, search and "only mine" as the list)
  const counts = useApi(async () => {
    const q = { status: status === 'all' ? undefined : status, q: values.q || undefined, mine: mine ? 'true' : undefined, limit: 1 }
    const [leave, reg] = await Promise.all([
      get<Page<LeaveReq>>('/hrms/leaves', { ...q, type: values.type || undefined }).then((p) => p.total),
      get<Page<RegReq>>('/hrms/attendance/regularisations', q).then((p) => p.total),
    ])
    return { leave, reg }
  }, [status, values.q, values.type, mine, list.data])
  const reload = () => {
    list.reload()
    balance.reload()
  }
  const filtered = Boolean(values.q || values.type)
  // Clear resets search and leave type only; the view (leave / regularisation), status tab and "only mine" stay
  const clearAll = () => {
    search.reset()
    update({ q: '', type: '' })
  }

  const idOf = (r: LeaveReq | RegReq) => ('leaveId' in r ? r.leaveId : r.regId)
  const decisionCell = (r: LeaveReq | RegReq) => {
    if (r.status !== 'Pending')
      return r.decidedByName ? (
        <span className="block max-w-[6rem]" title={[r.decidedByName, fmtDay(r.decidedAt), r.remark].filter(Boolean).join(' · ')}>
          <span className="block truncate text-label text-ink-soft">{r.decidedByName}</span>
          <span className="block truncate text-caption text-muted">
            {fmtDay(r.decidedAt)}
            {r.remark ? ` · ${r.remark}` : ''}
          </span>
        </span>
      ) : (
        <span className="text-subtle">—</span>
      )
    if (isOwn(r)) return <span className="text-label text-muted">Your request: another approver decides</span>
    if (!approver) return <span className="text-label text-muted">Awaiting approver</span>
    return <span className="text-label text-muted">Awaiting your decision</span>
  }
  // 19.12.2026 (design system): Approve / Reject / Cancel sit together in the pinned Actions column
  const canDecide = (r: LeaveReq | RegReq) => r.status === 'Pending' && !isOwn(r) && !!approver
  const canCancel = (r: LeaveReq | RegReq) =>
    isOwn(r) && ('leaveId' in r ? r.status === 'Pending' || (r.status === 'Approved' && r.from > istToday()) : r.status === 'Pending')

  const empCol = {
    key: 'emp',
    header: 'Employee',
    cell: (r: Base) => <PersonCell name={r.empName} secondary={`${r.employeeId} · ${r.department}`} />,
  }
  // no empty Actions column: shown only when a request on screen can be cancelled
  const anyCancel = ((list.data?.items ?? []) as (LeaveReq | RegReq)[]).some((r) => canCancel(r) || canDecide(r))
  const tail = [
    {
      key: 'reason',
      header: 'Reason',
      cell: (r: Base) => (
        <span className="block max-w-[6rem] truncate text-ink-soft" title={r.reason}>
          {r.reason}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r: Base) => (
        <span className="whitespace-nowrap">
          <StatusBadge value={r.status} />
        </span>
      ),
    },
    { key: 'decision', header: 'Decision', cell: decisionCell },
    ...(anyCancel
      ? [
          {
            key: 'act',
            header: 'Actions',
            ...PIN_ACTIONS,
            cell: (r: LeaveReq | RegReq) => {
              const kind = 'leaveId' in r ? 'leave' : 'reg'
              return (
                <span className="flex gap-1 whitespace-nowrap">
                  {canDecide(r) ? (
                    <>
                      <Button
                        size="sm"
                        icon="check"
                        onClick={() => setDecide({ kind, id: idOf(r), decision: 'Approved' })}
                        variant="success-outline"
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        icon="x"
                        onClick={() => setDecide({ kind, id: idOf(r), decision: 'Rejected' })}
                        variant="danger-outline"
                      >
                        Reject
                      </Button>
                    </>
                  ) : null}
                  {canCancel(r) ? (
                    <Button size="sm" variant="danger-outline" icon="x" onClick={() => setCancelling({ kind, id: idOf(r) })}>
                      Cancel
                    </Button>
                  ) : null}
                </span>
              )
            },
          },
        ]
      : []),
  ]
  const leaveCols = [
    {
      key: 'id',
      header: 'Request',
      cell: (r: LeaveReq) => <span className="font-medium whitespace-nowrap text-ink tabular-nums">{r.leaveId}</span>,
    },
    empCol,
    { key: 'type', header: 'Type', cell: (r: LeaveReq) => <span className="whitespace-nowrap">{r.type}</span> },
    {
      key: 'dates',
      header: 'Dates',
      cell: (r: LeaveReq) => (
        <span className="whitespace-nowrap tabular-nums">
          {fmtDay(r.from)}
          {r.to !== r.from ? <span className="block text-caption text-muted">to {fmtDay(r.to)}</span> : null}
          {r.halfDay ? <span className="block text-caption text-muted">Half day</span> : null}
        </span>
      ),
    },
    { key: 'days', header: 'Days', align: 'right', cell: (r: LeaveReq) => <span className="tabular-nums">{r.days}</span> },
    ...tail,
  ]
  const regCols = [
    {
      key: 'id',
      header: 'Request',
      cell: (r: RegReq) => <span className="font-medium whitespace-nowrap text-ink tabular-nums">{r.regId}</span>,
    },
    empCol,
    { key: 'date', header: 'Date', cell: (r: RegReq) => <span className="whitespace-nowrap tabular-nums">{fmtDay(r.date)}</span> },
    {
      key: 'punch',
      header: 'Punch in – out',
      cell: (r: RegReq) => (
        <span className="whitespace-nowrap tabular-nums">
          {fmtTime(r.punchIn)}–{fmtTime(r.punchOut)}
        </span>
      ),
    },
    { key: 'req', header: 'Requested', cell: (r: RegReq) => <span className="whitespace-nowrap">{r.requestedStatus}</span> },
    ...tail,
  ]

  const submitDecision = async (remark: string) => {
    if (!decide) return
    const path =
      decide.kind === 'leave'
        ? `/hrms/leaves/${encodeURIComponent(decide.id)}/decision`
        : `/hrms/attendance/regularisations/${encodeURIComponent(decide.id)}/decision`
    await post(path, { decision: decide.decision, ...(remark ? { remark } : {}) })
    toast.success(`${decide.id} ${decide.decision.toLowerCase()}`)
    reload()
  }
  const submitCancel = async (reason: string) => {
    if (!cancelling) return
    await post(`/hrms/leaves/${encodeURIComponent(cancelling.id)}/cancel`, { reason })
    toast.success(`${cancelling.id} cancelled`)
    reload()
  }
  // POST /hrms/attendance/regularisations/:regId/cancel takes no body (no reason), so its dialog has no reason box
  const [cancelBusy, setCancelBusy] = useState(false)
  const cancelRegularisation = async () => {
    if (!cancelling) return
    setCancelBusy(true)
    try {
      await post(`/hrms/attendance/regularisations/${encodeURIComponent(cancelling.id)}/cancel`)
      toast.success(`${cancelling.id} cancelled`)
      setCancelling(null)
      reload()
    } catch (e) {
      toast.error('Could not cancel', errMsg(e))
    } finally {
      setCancelBusy(false)
    }
  }

  return (
    // 19.12.2026 (design system): crisp page; view chips above, status chips + search + Filters in the card toolbar
    <div data-fill data-crisp-page className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Leave"
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
              Refresh
            </Button>
            {approver ? (
              <label className="flex shrink-0 items-center gap-2 text-body whitespace-nowrap text-ink-soft">
                <Switch checked={mine} onChange={(v: boolean) => update({ mine: v ? '1' : '' })} label="Only my requests" />
                Only mine
              </label>
            ) : null}
            {allow('Create') ? (
              <>
                <Button variant="secondary" size="sm" icon="clock" onClick={() => setRegularising(true)}>
                  Regularise attendance
                </Button>
                <Button size="sm" icon="plus" onClick={() => setApplying(true)}>
                  Apply leave
                </Button>
              </>
            ) : null}
          </>
        }
      />

      <div className="mb-3 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2">
        <Tabs
          chips
          className="!mb-0"
          value={view}
          onChange={(v: string) => update({ view: v === 'leave' ? '' : v, type: '' })}
          tabs={[
            { value: 'leave', label: 'Leave requests', count: counts.data?.leave },
            { value: 'reg', label: 'Regularisations', count: counts.data?.reg },
          ]}
        />
        {balance.data ? (
          <div className="flex flex-wrap items-center gap-1.5 text-label">
            <span className="text-muted">My balance · FY {balance.data.fy}</span>
            {balance.data.types.map((t) => (
              <span
                key={t.type}
                title={`Entitled ${t.entitled ?? 'unlimited'} · used ${t.used} · pending ${t.pending}`}
                className="flex h-6 items-center gap-1.5 rounded-md border border-line bg-paper px-2 text-ink-soft"
              >
                {t.type}
                <b className="text-ink tabular-nums">{t.available == null ? '∞' : t.available}</b>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
        <ListBar
          count={list.data?.total ?? 0}
          noun={
            view === 'leave'
              ? list.data?.total === 1
                ? 'leave request'
                : 'leave requests'
              : list.data?.total === 1
                ? 'regularisation'
                : 'regularisations'
          }
          view={
            <Segmented
              neutral
              label="Status"
              value={status}
              onChange={(v: string) => update({ status: v === 'Pending' ? '' : v })}
              options={STATUS_TABS}
            />
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search name, employee ID or department',
            label: 'Search requests',
          }}
        >
          {view === 'leave' ? (
            <FiltersButton count={values.type ? 1 : 0} onReset={() => update({ type: '' })}>
              <FilterField label="Leave type">
                <Select value={values.type} onChange={(e: SelectEv) => update({ type: e.target.value })} aria-label="Leave type">
                  <option value="">Any leave type</option>
                  {LEAVE_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              </FilterField>
            </FiltersButton>
          ) : null}
          <ColumnsPick pick={pick} />
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * (list.data?.limit || limit)}
            loading={list.loading}
            rows={list.data?.items ?? []}
            rowKey={idOf}
            onRowClick={(r: LeaveReq | RegReq) => setOpen(r)}
            minWidth={1080}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'calendar'}
                title={filtered ? 'No matching requests' : status === 'Pending' ? 'Nothing waiting for a decision' : 'No requests here'}
                description={
                  filtered
                    ? 'Try another search or leave type.'
                    : view === 'leave'
                      ? 'Leave requests show up here once someone applies.'
                      : 'Requests to fix a missed punch show up here.'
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
            columns={pickColumns(pick, (view === 'leave' ? leaveCols : regCols) as never)}
          />
        )}
        {list.data && list.data.total > 0 ? (
          <Pagination
            page={page}
            limit={list.data.limit || limit}
            total={list.data.total}
            onPage={(p: number) => update({ page: p })}
            onLimit={setLimit}
          />
        ) : null}
      </Card>

      <ApplyLeaveDialog open={applying} onClose={() => setApplying(false)} onDone={reload} />
      <RegulariseDialog open={regularising} onClose={() => setRegularising(false)} onDone={reload} />
      <ReasonDialog
        open={!!decide}
        title={decide ? `${decide.decision === 'Approved' ? 'Approve' : 'Reject'} ${decide.id}` : ''}
        description={
          decide?.kind === 'leave'
            ? 'Approval marks the dates On Leave or Half Day in attendance.'
            : 'Approval writes the punches and status into the attendance row.'
        }
        confirmLabel={decide?.decision === 'Approved' ? 'Approve' : 'Reject'}
        tone={decide?.decision === 'Approved' ? 'success' : 'danger'}
        required={decide?.decision === 'Rejected'}
        onClose={() => setDecide(null)}
        onConfirm={submitDecision}
        label="Remark"
        closeOnSuccess
      />
      <ReasonDialog
        open={cancelling?.kind === 'leave'}
        title={cancelling ? `Cancel ${cancelling.id}?` : ''}
        description="The days go back to your balance."
        confirmLabel="Cancel request"
        tone="danger"
        label="Reason"
        minLength={3}
        onClose={() => setCancelling(null)}
        onConfirm={submitCancel}
        closeOnSuccess
      />
      <ConfirmDialog
        open={cancelling?.kind === 'reg'}
        title={cancelling ? `Cancel ${cancelling.id}?` : ''}
        description="The regularisation request is withdrawn."
        confirmLabel="Cancel request"
        busy={cancelBusy}
        onClose={() => setCancelling(null)}
        onConfirm={cancelRegularisation}
      />
      <RequestDetails r={open} onClose={() => setOpen(null)} />
    </div>
  )
}

function RequestDetails({ r, onClose }: { r: LeaveReq | RegReq | null; onClose: () => void }) {
  if (!r) return null
  const leave = 'leaveId' in r
  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={leave ? r.leaveId : r.regId}
      description={leave ? `${r.type} · ${r.empName}` : `Regularisation · ${r.empName}`}
    >
      <DetailList
        items={[
          { label: 'Employee', value: `${r.empName} (${r.employeeId}) · ${r.department}` },
          leave
            ? {
                label: 'Dates',
                value: `${fmtDay(r.from)}${r.to !== r.from ? ` – ${fmtDay(r.to)}` : ''}${r.halfDay ? ' (half day)' : ''} · ${r.days} day(s) · FY ${r.fy}`,
              }
            : { label: 'Date', value: `${fmtDay(r.date)} · ${fmtTime(r.punchIn)}–${fmtTime(r.punchOut)} · requested ${r.requestedStatus}` },
          { label: 'Reason', value: r.reason },
          { label: 'Status', value: <StatusBadge value={r.status} /> },
          r.decidedByName ? { label: 'Decided by', value: `${r.decidedByName} · ${r.decidedAt ? fmtDateTime(r.decidedAt) : ''}` } : null,
          r.remark ? { label: 'Remark', value: r.remark } : null,
          { label: 'Raised', value: fmtDateTime(r.createdAt) },
        ]}
      />
      {r.history?.length ? (
        <Timeline
          className="mt-3 border-t border-line px-4 pt-3"
          oldestFirst
          items={r.history.map((h) => ({ at: h.at, by: h.by, text: h.action, detail: h.detail }))}
        />
      ) : null}
    </Modal>
  )
}

function ApplyLeaveDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const blank = () => ({ type: '', from: istToday(), to: istToday(), halfDay: false, reason: '' })
  const [f, setF] = useState(blank)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // every opening starts blank (today's dates), with no error left from a cancelled attempt
  useEffect(() => {
    if (!open) return
    setF(blank())
    setError('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const to = f.halfDay ? f.from : f.to
  const set = (patch: Partial<ReturnType<typeof blank>>) => {
    setF((x) => ({ ...x, ...patch }))
    setError('')
  }
  const submit = async () => {
    if (!f.type || !f.from || !to) return setError('Choose the leave type and dates.')
    if (to < f.from) return setError('“To” must be on or after “From”.')
    if (f.reason.trim().length < 3) return setError('Give a reason of at least 3 characters.')
    setBusy(true)
    try {
      await post('/hrms/leaves', { type: f.type, from: f.from, to, halfDay: f.halfDay, reason: f.reason.trim() })
      toast.success('Leave request sent for approval')
      setF(blank())
      onClose()
      onDone()
    } catch (e) {
      setError(errMsg(e, 'Leave not submitted'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      size="lg"
      open={open}
      onClose={() => !busy && onClose()}
      title="Apply for leave"
      description="Days exclude Sundays; a half day is 0.5 day on a single date. Your approver is notified."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Submit
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Leave type" required htmlFor="lv-type" className="sm:col-span-2">
          <Select id="lv-type" value={f.type} onChange={(e: SelectEv) => set({ type: e.target.value })}>
            <option value="">Choose…</option>
            {LEAVE_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="From" required htmlFor="lv-from">
          <Input id="lv-from" type="date" value={f.from} onChange={(e: InputEv) => set({ from: e.target.value })} />
        </Field>
        <Field label="To" required htmlFor="lv-to">
          <Input
            id="lv-to"
            type="date"
            disabled={f.halfDay}
            min={f.from}
            value={to}
            onChange={(e: InputEv) => set({ to: e.target.value })}
          />
        </Field>
        <label className="flex items-center gap-2 text-body text-ink-soft sm:col-span-2">
          <Switch checked={f.halfDay} onChange={(v: boolean) => set({ halfDay: v })} label="Half day" />
          Half day
          <span className="ml-auto text-muted tabular-nums">
            {f.from && to >= f.from ? `${leaveDays(f.from, to, f.halfDay)} day(s)` : ''}
          </span>
        </label>
        <Field label="Reason" required error={error || undefined} htmlFor="lv-reason" className="sm:col-span-2">
          <Textarea id="lv-reason" rows={3} value={f.reason} onChange={(e: TextEv) => set({ reason: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}

function RegulariseDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const blank = () => ({ date: '', punchIn: '09:30', punchOut: '18:30', requestedStatus: '', reason: '' })
  const [f, setF] = useState(blank)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    setF(blank())
    setError('')
  }, [open]) // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<ReturnType<typeof blank>>) => {
    setF((x) => ({ ...x, ...patch }))
    setError('')
  }
  const submit = async () => {
    if (!f.date || f.date >= istToday()) return setError('Pick a past date.')
    if (!f.punchIn || !f.punchOut || f.punchOut <= f.punchIn) return setError('Punch out must be after punch in.')
    if (f.reason.trim().length < 3) return setError('Give a reason of at least 3 characters.')
    setBusy(true)
    try {
      await post('/hrms/attendance/regularisations', {
        date: f.date,
        punchIn: istIso(f.date, f.punchIn),
        punchOut: istIso(f.date, f.punchOut),
        requestedStatus: f.requestedStatus || undefined,
        reason: f.reason.trim(),
      })
      toast.success('Regularisation request sent')
      setF(blank())
      onClose()
      onDone()
    } catch (e) {
      setError(errMsg(e, 'Regularisation not submitted'))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      size="lg"
      open={open}
      onClose={() => !busy && onClose()}
      title="Regularise attendance"
      description="For a past day you missed a punch on (not a leave day). One pending request per day."
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button icon="send" loading={busy} onClick={submit}>
            Submit
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date" required htmlFor="rg-date">
          <Input id="rg-date" type="date" max={istToday()} value={f.date} onChange={(e: InputEv) => set({ date: e.target.value })} />
        </Field>
        <Field label="Requested status" htmlFor="rg-status">
          <Select id="rg-status" value={f.requestedStatus} onChange={(e: SelectEv) => set({ requestedStatus: e.target.value })}>
            <option value="">Automatic (by hours worked)</option>
            <option>Present</option>
            <option>Half Day</option>
          </Select>
        </Field>
        <Field label="Punch in (IST)" required htmlFor="rg-in">
          <Input id="rg-in" type="time" value={f.punchIn} onChange={(e: InputEv) => set({ punchIn: e.target.value })} />
        </Field>
        <Field label="Punch out (IST)" required htmlFor="rg-out">
          <Input id="rg-out" type="time" value={f.punchOut} onChange={(e: InputEv) => set({ punchOut: e.target.value })} />
        </Field>
        <Field label="Reason" required error={error || undefined} htmlFor="rg-reason" className="sm:col-span-2">
          <Textarea id="rg-reason" rows={3} value={f.reason} onChange={(e: TextEv) => set({ reason: e.target.value })} />
        </Field>
      </div>
    </Modal>
  )
}
