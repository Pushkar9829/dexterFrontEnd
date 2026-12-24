// Reports & MIS: one catalogue (module registers + data reports) → report view with date range, search and export.
// Scheduled exports and saved views keep the current calls (/reports/schedules, /reports/saved-views).
// The big report screens (monthly CBR MIS, monthly TXNs, financial sheets, DLR) are the current ones, opened from here.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, del } from '@/lib/api'
import { getSession, isNetworkCrm } from '@/lib/auth'
import { downloadCsv } from '@/lib/export'
import { canIn, guardAct, useModuleRights } from '@/lib/guard'
import { useRole, type Role } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { franchiseStore } from '@/data/franchises'
import {
  CATEGORIES,
  REF_DATE,
  REPORTS,
  nextRun,
  addSavedView,
  addSchedule,
  backendReportIds,
  fetchLiveReport,
  getReport,
  removeSavedView,
  removeSchedule,
  savedViewStore,
  savedViewsLoader,
  scheduleStore,
  schedulesLoader,
  toggleSchedule,
  type PCol,
  type PRow,
  type Schedule,
} from '@/data/reportsHub'
import { ListBar } from '@/ds/ListBar'
import {
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  FormGrid,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { usePageSize } from '@/lib/listState'
import { ClientList, fmtD, fmtDT, type Col } from './shared'
import { REPORT_HUB as HUB } from './reportHub'
import { todayIso } from '@/lib/format'

// ── Catalogue ──────────────────────────────────────────────────────────────
type Entry = {
  key: string
  name: string
  desc: string
  group: string
  kind: 'Module register' | 'Data report' | 'Financial sheet'
  to: string
  source?: string
}

const SAMPLE_DAY = fmtD(`${REF_DATE}T12:00:00+05:30`)
const catName = (id: string) => CATEGORIES.find((c) => c.id === id)?.name ?? id
const ENTRIES: Entry[] = [
  ...HUB.flatMap((g) =>
    g.items.map(([name, to, desc]) => ({
      key: `hub-${g.group}-${name}`,
      name,
      desc,
      group: g.group,
      kind: 'Module register' as const,
      to,
    })),
  ),
  ...REPORTS.map((r) => ({
    key: r.id,
    name: r.name,
    desc: r.desc,
    group: catName(r.category),
    kind: r.to ? ('Financial sheet' as const) : ('Data report' as const),
    to: r.to ?? `/reports/view/${r.id}`,
    source: r.source,
  })),
]

/**
 * Data reports the current Reports hub never listed because they expose security or settlement data.
 * Each is gated by the route gate (`routeBlock`) of the current screens holding the same data, so a role sees
 * the report only where it could open those screens. Audit trail and user sessions use the Security
 * administration gate (Super Admin / Admin) as well as their own screens' gate.
 */
const RESTRICTED: Record<string, string[]> = {
  'audit-trail': ['/system-configuration/security-policy', '/identity-and-access/audit-log'],
  // Rows come from the audit log (who exported which report); v1 never exposed it, so same gate as the audit trail.
  'export-activity': ['/system-configuration/security-policy', '/identity-and-access/audit-log'],
  'user-sessions': ['/system-configuration/security-policy', '/identity-and-access/sessions'],
  'settlement-payouts': ['/finance/payouts'],
}
/** Null when the role may open this report, else the reason it is blocked. */
function reportBlock(id: string, role: Role): string | null {
  for (const path of RESTRICTED[id] ?? []) {
    const why = routeGate(path, role)
    if (why) return why
  }
  return null
}

export function ReportsCatalogue() {
  const navigate = useNavigate()
  const role = useRole()
  const [live, setLive] = useState<Set<string> | null>(null)
  const [modal, setModal] = useState<'schedules' | 'saved' | null>(null)
  useEffect(() => {
    if (!apiEnabled) return
    backendReportIds().then(setLive, () => setLive(new Set()))
  }, [])
  // an SMF / MF / franchise has the registers it may open and the data reports the server runs on its own network
  const net = isNetworkCrm()
  const entries = useMemo(
    () =>
      ENTRIES.filter((e) => !reportBlock(e.key, role)).filter(
        (e) => !net || (e.kind === 'Data report' ? !!live?.has(e.key) : !routeGate(e.to.split('?')[0], role)),
      ),
    [role, net, live],
  )
  const groups = useMemo(() => [...new Set(entries.map((e) => e.group))], [entries])
  const columns: Col<Entry>[] = [
    {
      key: 'name',
      header: 'Report',
      cell: (e) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">{e.name}</span>
          <span className="block max-w-[34rem] truncate text-label text-muted" title={e.desc}>
            {e.desc}
          </span>
        </span>
      ),
      csv: (e) => e.name,
    },
    {
      key: 'group',
      header: 'Category',
      cell: (e) => <span className="whitespace-nowrap text-ink-soft">{e.group}</span>,
      csv: (e) => e.group,
    },
    {
      key: 'kind',
      header: 'Type',
      cell: (e) => (
        <Badge tone={e.kind === 'Module register' ? 'neutral' : e.kind === 'Financial sheet' ? 'violet' : 'info'}>{e.kind}</Badge>
      ),
      csv: (e) => e.kind,
    },
    {
      key: 'src',
      header: 'Data',
      cell: (e) =>
        e.kind !== 'Data report' ? (
          <span className="text-label text-muted">Live register</span>
        ) : !apiEnabled || (live && !live.has(e.key)) ? (
          <Badge tone="warning">Sample data · as of {SAMPLE_DAY}</Badge>
        ) : (
          <span className="text-label text-muted">{e.source ?? 'Server'}</span>
        ),
    },
    {
      key: 'open',
      header: '',
      align: 'right',
      cell: (e) => (
        <LinkButton icon="eye" to={e.to} size="sm" variant="brand-outline">
          Open
        </LinkButton>
      ),
    },
  ]
  return (
    <>
      <ClientList
        title="Reports"
        noun={['report', 'reports']}
        rows={entries}
        rowKey={(e) => e.key}
        columns={columns}
        search={(e) => `${e.name} ${e.desc} ${e.group}`}
        searchPlaceholder="Search reports, e.g. CBR, GST, KYC"
        tabs={[
          { value: 'all', label: 'All', match: () => true },
          { value: 'registers', label: 'Module registers', match: (e) => e.kind === 'Module register' },
          { value: 'data', label: 'Data reports', match: (e) => e.kind !== 'Module register' },
        ]}
        filters={[{ key: 'group', label: 'Category', options: groups, get: (e) => e.group, width: 'w-48' }]}
        actions={
          net ? null : (
            <>
              <Button size="sm" variant="secondary" icon="calendar" onClick={() => setModal('schedules')}>
                Scheduled exports
              </Button>
              <Button size="sm" variant="secondary" icon="star" onClick={() => setModal('saved')}>
                Saved views
              </Button>
            </>
          )
        }
        onRowClick={(e) => navigate(e.to)}
        emptyTitle="No reports"
        emptyText="Reports you can open appear here."
        minWidth={860}
      />
      <SchedulesModal open={modal === 'schedules'} onClose={() => setModal(null)} />
      <SavedViewsModal open={modal === 'saved'} onClose={() => setModal(null)} />
    </>
  )
}

// ── Date ranges (relative to today, IST; sample data is relative to its own reference day) ──
const isoDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)
function rangeDates(id: string, anchorDay?: string): { from?: string; to?: string } {
  const now = anchorDay ? new Date(`${anchorDay}T12:00:00+05:30`) : new Date()
  const today = isoDay(now)
  const [y, m] = today.split('-').map(Number)
  if (id === 'today') return { from: today, to: today }
  if (id === '7d') return { from: isoDay(new Date(now.getTime() - 6 * 86_400_000)), to: today }
  if (id === 'month') return { from: `${today.slice(0, 7)}-01`, to: today }
  if (id === 'last-month') {
    const py = m === 1 ? y - 1 : y
    const pm = m === 1 ? 12 : m - 1
    const last = new Date(Date.UTC(py, pm, 0)).getUTCDate()
    return { from: `${py}-${String(pm).padStart(2, '0')}-01`, to: `${py}-${String(pm).padStart(2, '0')}-${last}` }
  }
  if (id === 'quarter') return { from: `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`, to: today }
  if (id === 'fy') return { from: `${m >= 4 ? y : y - 1}-04-01`, to: today }
  return {}
}
const RANGES = [
  { id: 'all', label: 'All time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 days' },
  { id: 'month', label: 'This month' },
  { id: 'last-month', label: 'Last month' },
  { id: 'quarter', label: 'This quarter' },
  { id: 'fy', label: 'This financial year' },
  { id: 'custom', label: 'Custom dates' },
]

function cell(c: PCol, r: PRow) {
  const v = r[c.key]
  if (v === '' || v == null) return <span className="text-subtle">—</span>
  switch (c.kind) {
    case 'money': {
      const n = Number(v)
      return <span className={n < 0 ? 'text-danger-700 tabular-nums' : 'tabular-nums'}>₹{n.toLocaleString('en-IN')}</span>
    }
    case 'pct':
      return `${v}%`
    case 'num':
      return <span className="tabular-nums">{Number(v).toLocaleString('en-IN')}</span>
    case 'date':
      return /^\d{4}-\d{2}-\d{2}/.test(String(v)) ? fmtD(String(v)) : String(v)
    case 'datetime':
      return fmtDT(String(v))
    case 'status': {
      const s = String(v)
      const tone = /overage|late|mismatch|reorder|due in|pending|hold/i.test(s)
        ? 'warning'
        : /shortage|breach|fail|reject/i.test(s)
          ? 'danger'
          : /paid|matched|active|verified|complete|approved|ok/i.test(s)
            ? 'success'
            : 'neutral'
      return <Badge tone={tone}>{s}</Badge>
    }
    default:
      return String(v)
  }
}

export function ReportView() {
  const { id = '' } = useParams()
  const toast = useToast()
  const role = useRole()
  useModuleRights()
  const def = getReport(id)
  const frs = franchiseStore.use()
  const [params, setParams] = useSearchParams()
  const range = params.get('range') || 'all'
  const q = params.get('q') || ''
  const custom = { from: params.get('from') || '', to: params.get('to') || '' }
  const dates = range === 'custom' ? { from: custom.from || undefined, to: custom.to || undefined } : rangeDates(range)
  // Sample rows are dated around the sample set's own "today", so presets count back from that day instead.
  const sampleDates = range === 'custom' ? dates : rangeDates(range, REF_DATE)
  const blocked = reportBlock(id, role)
  const [draftQ, setDraftQ] = useState(q)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = usePageSize(25)
  const [state, setState] = useState<{
    kind: 'loading' | 'live' | 'sample' | 'error'
    cols: PCol[]
    rows: PRow[]
    error?: string
    available?: boolean
  }>({ kind: 'loading', cols: [], rows: [] })
  const [saving, setSaving] = useState(false)
  const [scheduling, setScheduling] = useState(false)
  const canExport = canIn('Reports', 'Export', role)

  const setParam = (next: Record<string, string>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k)
        return p
      },
      { replace: true },
    )
  useEffect(() => {
    const t = setTimeout(() => draftQ.trim() !== q && setParam({ q: draftQ.trim() }), 350)
    return () => clearTimeout(t)
  }, [draftQ]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!def || blocked) return
    let gone = false
    setPage(1)
    const sample = (error?: string) => {
      // Same as the current hub preview: sample rows when the server does not run this report.
      const rows = (def.build?.({ frs }) ?? []).filter((r) => {
        const d = def.dateKey ? String(r[def.dateKey] ?? '').slice(0, 10) : ''
        if (d && sampleDates.from && d < sampleDates.from) return false
        if (d && sampleDates.to && d > sampleDates.to) return false
        return !q || Object.values(r).some((v) => String(v).toLowerCase().includes(q.toLowerCase()))
      })
      if (!gone) setState({ kind: error ? 'error' : 'sample', cols: def.columns ?? [], rows, error })
    }
    if (!apiEnabled) return sample()
    setState((s) => ({ ...s, kind: 'loading' }))
    backendReportIds()
      .then(async (ids) => {
        if (!ids.has(id)) return sample()
        const data = await fetchLiveReport(id, { from: dates.from, to: dates.to, q: q || undefined })
        if (!gone) setState({ kind: 'live', cols: data.columns, rows: data.rows, available: data.available })
      })
      .catch((e: Error) => sample(e.message))
    return () => {
      gone = true
    }
  }, [id, range, custom.from, custom.to, q, blocked]) // eslint-disable-line react-hooks/exhaustive-deps

  if (def && blocked) {
    return (
      <>
        <PageHeader title={def.name} breadcrumbs={[{ label: 'Reports', to: '/reports' }]} />
        <EmptyState
          icon="lock"
          title="You don't have access"
          description={`${blocked} This report is not available to your role.`}
          action={
            <LinkButton to="/reports" variant="secondary" size="sm">
              Back to reports
            </LinkButton>
          }
        />
      </>
    )
  }
  if (!def || def.to) {
    return (
      <>
        <PageHeader title="Report not found" breadcrumbs={[{ label: 'Reports', to: '/reports' }]} />
        <EmptyState
          icon="chart"
          title="This report does not exist"
          description="Open a report from the catalogue."
          action={
            <LinkButton to={def?.to ?? '/reports'} variant="secondary" size="sm">
              {def?.to ? 'Open the report' : 'Back to reports'}
            </LinkButton>
          }
        />
      </>
    )
  }
  const rows = state.rows
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const sampleNote =
    range !== 'all' && range !== 'custom' ? ` Date presets count from the sample data's reference day, ${SAMPLE_DAY}, not today.` : ''
  const exportCsv = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      `${def.id}-export`,
      state.cols.map((c) => c.label),
      rows.map((r) => state.cols.map((c) => String(r[c.key] ?? ''))),
    )
    toast.success(`Exported ${rows.length} rows`)
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={def.name}
        breadcrumbs={[{ label: 'Reports', to: '/reports' }]}
        meta={
          <>{state.kind === 'sample' || state.kind === 'error' ? <Badge tone="warning">Sample data · as of {SAMPLE_DAY}</Badge> : null}</>
        }
        singleLine
        actions={
          <>
            {isNetworkCrm() ? null : (
              <Button size="sm" variant="ghost" icon="star" onClick={() => setSaving(true)}>
                Save view
              </Button>
            )}
            {canExport && !isNetworkCrm() ? (
              <>
                <Button size="sm" variant="ghost" icon="calendar" onClick={() => setScheduling(true)}>
                  Schedule
                </Button>
              </>
            ) : null}
            {def.gridTo ? (
              <LinkButton size="sm" variant="brand-outline" to={def.gridTo} iconRight="externalLink">
                Open module
              </LinkButton>
            ) : null}
          </>
        }
      />
      <p className="mb-2 shrink-0 text-label text-muted">
        {def.desc} · Source: {def.source ?? 'Switch MIS'}
      </p>
      {state.kind === 'sample' && apiEnabled ? (
        <Alert tone="warning" className="mb-3">
          The server does not run this report yet. The rows below are sample data, not real records.{sampleNote}
        </Alert>
      ) : null}
      {state.kind === 'sample' && !apiEnabled ? (
        <Alert tone="info" className="mb-3">
          Demo mode: sample data.{sampleNote}
        </Alert>
      ) : null}
      {state.kind === 'error' ? (
        <Alert tone="error" className="mb-3">
          Could not load live data: {state.error}. Showing sample data instead.{sampleNote}
        </Alert>
      ) : null}
      {state.kind === 'live' && state.available === false ? (
        <Alert tone="warning" className="mb-3">
          The source module for this report has no data on the server yet.
        </Alert>
      ) : null}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={state.kind === 'loading' ? null : rows.length}
          noun={['row', 'rows']}
          view={
            <>
              <Select
                className="w-44"
                value={range}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setParam({ range: e.target.value === 'all' ? '' : e.target.value })}
                aria-label="Date range"
              >
                {RANGES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </Select>
              {range === 'custom' ? (
                <>
                  <Input
                    type="date"
                    className="w-36!"
                    value={custom.from}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setParam({ from: e.target.value })}
                    aria-label="From date"
                  />
                  <Input
                    type="date"
                    className="w-36!"
                    value={custom.to}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setParam({ to: e.target.value })}
                    aria-label="To date"
                  />
                </>
              ) : null}
            </>
          }
          search={{ value: draftQ, onChange: setDraftQ, placeholder: 'Search this report' }}
        >
          {canExport ? (
            <Button size="sm" variant="secondary" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <DataTable
          loading={state.kind === 'loading'}
          rows={pageRows.map((r, i) => ({ ...r, __i: (page - 1) * limit + i }))}
          rowKey={(r: PRow) => String(r.__i)}
          minWidth={Math.max(720, state.cols.length * 140)}
          empty={
            <EmptyState
              icon={q || range !== 'all' ? 'search' : 'chart'}
              title="No rows"
              description={q || range !== 'all' ? 'Try another search or a wider date range.' : 'This report has no data yet.'}
            />
          }
          columns={state.cols.map((c) => ({
            key: c.key,
            header: c.label,
            align: c.kind === 'money' || c.kind === 'num' || c.kind === 'pct' ? 'right' : undefined,
            cell: (r: PRow) => cell(c, r),
          }))}
        />
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} />
        ) : null}
      </Card>
      <SaveViewModal open={saving} onClose={() => setSaving(false)} view={{ reportId: def.id, category: def.category, range, query: q }} />
      <SchedulesModal open={scheduling} onClose={() => setScheduling(false)} defaultReport={def.id} />
    </div>
  )
}

// ── Saved views ────────────────────────────────────────────────────────────
const rangeLabel = (id: string) => RANGES.find((r) => r.id === id)?.label ?? id
function SaveViewModal({
  open,
  onClose,
  view,
}: {
  open: boolean
  onClose: () => void
  view: { reportId: string; category: string; range: string; query: string }
}) {
  const toast = useToast()
  const list = savedViewStore.use()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  // Always mounted: start clean on every open (no name or error left from a cancelled save).
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setName('')
      setError('')
    }
  }
  const save = async () => {
    const n = name.trim()
    if (n.length < 2) return setError('Name this view (at least 2 characters)')
    if (list.some((v) => v.name.toLowerCase() === n.toLowerCase())) return setError('A saved view with this name already exists')
    if (
      !(await addSavedView({
        id: `SV-${Date.now().toString(36)}`,
        name: n,
        ...view,
        range: view.range === 'custom' ? 'all' : view.range,
        savedAt: new Date().toISOString(),
        by: getSession()?.name ?? '',
      }))
    )
      return
    setName('')
    setError('')
    toast.success(`Saved “${n}”`)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Save this view"
      description={`${getReport(view.reportId)?.name ?? view.reportId} · ${rangeLabel(view.range === 'custom' ? 'all' : view.range)}${view.query ? ` · search “${view.query}”` : ''}`}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="star" onClick={save}>
            Save view
          </Button>
        </>
      }
    >
      <Field label="View name" required error={error} htmlFor="sv-name">
        <Input
          id="sv-name"
          value={name}
          invalid={!!error}
          placeholder="e.g. Pune network, this month"
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => (setName(e.target.value), setError(''))}
          onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && save()}
        />
      </Field>
      {view.range === 'custom' ? (
        <p className="mt-2 text-label text-muted">Custom dates are not kept in a saved view; it opens on all dates.</p>
      ) : null}
    </Modal>
  )
}

function SavedViewsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  savedViewsLoader.use()
  const list = savedViewStore.use()
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title="Saved views"
      description="Open a report with its saved date range and search. Save a view from any data report."
      footer={
        <Button icon="x" variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <DataTable
        rows={list}
        rowKey={(v: { id: string }) => v.id}
        minWidth={560}
        empty={
          <EmptyState
            icon="star"
            title="No saved views yet"
            description="Open a data report, set the dates and search, then choose Save view."
          />
        }
        columns={[
          {
            key: 'n',
            header: 'View',
            cell: (v: { name: string; reportId: string }) => (
              <span className="block">
                <span className="block font-medium text-ink">{v.name}</span>
                <span className="block text-caption text-muted">{getReport(v.reportId)?.name ?? v.reportId}</span>
              </span>
            ),
          },
          {
            key: 'r',
            header: 'Dates',
            cell: (v: { range: string; query: string }) => (
              <span className="text-ink-soft">
                {rangeLabel(v.range)}
                {v.query ? ` · “${v.query}”` : ''}
              </span>
            ),
          },
          {
            key: 's',
            header: 'Saved',
            cell: (v: { savedAt: string }) => <span className="whitespace-nowrap text-muted">{fmtDT(v.savedAt)}</span>,
          },
          {
            key: 'a',
            header: '',
            align: 'right',
            cell: (v: { id: string; reportId: string; range: string; query: string; name: string }) => (
              <span className="flex justify-end gap-1">
                <Button
                  icon="eye"
                  size="sm"
                  variant="brand-outline"
                  onClick={() => {
                    const r = getReport(v.reportId)
                    const qs = new URLSearchParams({
                      ...(v.range && v.range !== 'all' ? { range: v.range } : {}),
                      ...(v.query ? { q: v.query } : {}),
                    }).toString()
                    onClose()
                    navigate(r?.to ?? `/reports/view/${v.reportId}${qs ? `?${qs}` : ''}`)
                  }}
                >
                  Open
                </Button>
                <Button
                  size="sm"
                  variant="danger-outline"
                  icon="trash"
                  onClick={() => (removeSavedView(v.id), toast.info('Saved view removed'))}
                >
                  Remove
                </Button>
              </span>
            ),
          },
        ]}
      />
    </Modal>
  )
}

// ── Scheduled exports ──────────────────────────────────────────────────────
function SchedulesModal({
  open,
  onClose,
  defaultReport = 'cash-reconciliation',
}: {
  open: boolean
  onClose: () => void
  defaultReport?: string
}) {
  const toast = useToast()
  const role = useRole()
  schedulesLoader.use()
  const list = scheduleStore.use()
  const blank = {
    reportId: reportBlock(defaultReport, role) ? '' : defaultReport,
    frequency: 'Weekly' as Schedule['frequency'],
    time: '09:00',
    format: '.xlsx' as Schedule['format'],
    recipients: '',
  }
  const [form, setForm] = useState(blank)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [removing, setRemoving] = useState<Schedule | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) {
      setForm(blank)
      setErrors({})
    }
  }
  const name = (id: string) => getReport(id)?.name ?? id
  const add = async () => {
    if (!guardAct('Reports', 'Export', 'schedule report exports')) return
    const e: Record<string, string> = {}
    if (!form.reportId) e.reportId = 'Choose a report'
    else if (reportBlock(form.reportId, role)) e.reportId = 'This report is not available to your role'
    if (!form.time) e.time = 'Choose a time'
    const emails = form.recipients.split(/[,;\s]+/).filter(Boolean)
    if (!emails.length) e.recipients = 'Add at least one recipient'
    else if (emails.some((m) => !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m))) e.recipients = 'One or more email addresses are not valid'
    setErrors(e)
    if (Object.keys(e).length) return
    const s: Schedule = {
      id: `SCH-${Date.now().toString(36)}`,
      ...form,
      recipients: emails.join(', '),
      createdBy: getSession()?.name ?? '',
      createdAt: todayIso(),
      active: true,
    }
    if (!(await addSchedule(s))) return
    setForm((f) => ({ ...f, recipients: '' }))
    toast.success(`${name(s.reportId)} scheduled`, `${s.frequency} at ${s.time} IST`)
  }
  const remove = (s: Schedule, reason: string) => {
    setRemoving(null)
    if (!apiEnabled) {
      removeSchedule(s.id)
      return toast.info('Schedule removed')
    }
    // Same call as the current app: soft delete with a mandatory reason (DELETE /reports/schedules/:id {reason}).
    scheduleStore.set((l) => l.filter((x) => x.id !== s.id))
    del(`/reports/schedules/${s.id}`, { reason })
      .then(() => toast.info('Schedule removed'))
      .catch((e: Error) => toast.error('Could not delete the schedule', e.message))
      .finally(() => void schedulesLoader.reload())
  }
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }
  return (
    <>
      <Modal
        open={open && !removing}
        onClose={onClose}
        size="2xl"
        title="Scheduled exports"
        description={`${list.length} schedule${list.length === 1 ? '' : 's'}. Exports are emailed and recorded in the audit trail.`}
        footer={
          <Button icon="x" variant="secondary" onClick={onClose}>
            Close
          </Button>
        }
      >
        <div className="-mx-6 border-y border-line">
          <DataTable
            rows={list}
            rowKey={(s: Schedule) => s.id}
            minWidth={860}
            empty={<EmptyState icon="calendar" title="No scheduled exports yet" description="Add one below." />}
            columns={[
              {
                key: 'r',
                header: 'Report',
                cell: (s: Schedule) => (
                  <span className="block">
                    <span className="block font-medium text-ink">{name(s.reportId)}</span>
                    <span className="block max-w-[16rem] truncate text-caption text-muted" title={s.recipients}>
                      {s.recipients}
                    </span>
                  </span>
                ),
              },
              {
                key: 'f',
                header: 'When',
                cell: (s: Schedule) => (
                  <span className="whitespace-nowrap text-ink-soft">
                    {s.frequency} at {s.time} · {s.format}
                  </span>
                ),
              },
              {
                key: 'n',
                header: 'Next run',
                cell: (s: Schedule) => <span className="whitespace-nowrap text-ink-soft">{nextRun(s)}</span>,
              },
              {
                key: 'by',
                header: 'Created by',
                cell: (s: Schedule) => (
                  <span className="whitespace-nowrap text-muted">
                    {s.createdBy || '—'}
                    {s.createdAt ? ` · ${fmtD(s.createdAt)}` : ''}
                  </span>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                cell: (s: Schedule) => (
                  <Badge tone={s.active ? 'success' : 'neutral'} dot>
                    {s.active ? 'Active' : 'Paused'}
                  </Badge>
                ),
              },
              {
                key: 'a',
                header: '',
                align: 'right',
                cell: (s: Schedule) => (
                  <span className="flex justify-end gap-1">
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={s.active ? 'pause' : 'play'}
                      onClick={() => {
                        if (!guardAct('Reports', 'Export', 'change schedules')) return
                        toggleSchedule(s.id)
                        toast.info(`${name(s.reportId)} schedule ${s.active ? 'paused' : 'resumed'}`)
                      }}
                    >
                      {s.active ? 'Pause' : 'Resume'}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger-outline"
                      icon="trash"
                      onClick={() => guardAct('Reports', 'Export', 'remove schedules') && (apiEnabled ? setRemoving(s) : remove(s, ''))}
                    >
                      Remove
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        </div>
        <p className="mt-4 mb-2 text-caption font-bold tracking-wider text-ink-soft uppercase">Add a schedule</p>
        <FormGrid>
          <Field label="Report" required error={errors.reportId} htmlFor="sch-report">
            <Select id="sch-report" invalid={!!errors.reportId} value={form.reportId} onChange={set('reportId')}>
              <option value="">Choose a report</option>
              {CATEGORIES.map((c) => (
                <optgroup key={c.id} label={c.name}>
                  {REPORTS.filter((r) => r.category === c.id && !reportBlock(r.id, role)).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Frequency" required htmlFor="sch-freq">
            <Select id="sch-freq" value={form.frequency} onChange={set('frequency')}>
              {['Daily', 'Weekly', 'Monthly'].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          </Field>
          <Field label="Time (IST)" required error={errors.time} htmlFor="sch-time">
            <Input id="sch-time" type="time" invalid={!!errors.time} value={form.time} onChange={set('time')} />
          </Field>
          <Field label="Format" required htmlFor="sch-format">
            <Select id="sch-format" value={form.format} onChange={set('format')}>
              <option>.xlsx</option>
              <option>.csv</option>
            </Select>
          </Field>
          <Field
            label="Recipients"
            required
            error={errors.recipients}
            hint="Separate addresses with commas"
            className="sm:col-span-2"
            htmlFor="sch-to"
          >
            <Input
              id="sch-to"
              invalid={!!errors.recipients}
              placeholder="finance@dexterindia.in, meera.iyer@dexterindia.in"
              value={form.recipients}
              onChange={set('recipients')}
            />
          </Field>
        </FormGrid>
        <div className="mt-3 flex justify-end">
          <Button icon="calendar" onClick={add}>
            Add schedule
          </Button>
        </div>
      </Modal>
      <ReasonDialog
        open={!!removing}
        title="Delete this scheduled export?"
        description={
          removing
            ? `${name(removing.reportId)} · ${removing.frequency} at ${removing.time}. It is deactivated, hidden and audited.`
            : undefined
        }
        confirmLabel="Delete schedule"
        tone="danger"
        label="Reason"
        minLength={3}
        onClose={() => setRemoving(null)}
        onConfirm={(r) => removing && remove(removing, r)}
      />
    </>
  )
}
