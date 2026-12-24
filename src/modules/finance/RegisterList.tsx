import { FinanceMis } from './FinanceMis'
import { isReportView } from '@/lib/reportView'
import { useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { del, get, patch, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import { useRole } from '@/lib/rbac'
import { isNetworkCrm } from '@/lib/auth'
import { routeGate } from '@/shell/access'
import { useReportMode } from '@/lib/useReportMode'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { useMasterOptions } from '@/lib/masters'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { useStageRights } from './approvals'
import {
  FIN_STATUSES,
  errText,
  isTwoStage,
  sentence,
  statusLabel,
  statusesOf,
  fetchAllPages,
  fyOptions,
  getPath,
  inr,
  isDeletable,
  isMaker,
  sameFy,
  todayIso,
  type FinPage,
  type FinRec,
  type FinStatus,
} from './lib'
import { BANK_NAMES, CLF_BANKS, STATES, useDepartments } from './lookup'
import { printGstInvoice } from './print'
import { GROUPS, GROUP_TITLE, type Filter, type Kpi, type Register } from './registers'
import { useSwitchItems } from '@/shell/PageSwitch'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { BulkImportModal, serverExport } from './BulkImport'
import { SortHeader } from '@/ds/SortHeader'
import { MoneyInput } from '@/ds/RupeeInput'

/** List filter whose options are an admin-editable master's active values (the filter's `options` = fallback). */
function MasterFilterSelect({ filter: f, value, onChange }: { filter: Filter; value: string; onChange: (v: string) => void }) {
  const { options } = useMasterOptions(f.master!, { fallback: Array.isArray(f.options) ? (f.options as readonly string[]) : [] })
  const all = f.allLabel ?? `Any ${f.label.toLowerCase()}`
  return (
    <Select value={value} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)} aria-label={f.label}>
      {f.initial ? <option value="all">{all}</option> : <option value="">{all}</option>}
      {value && value !== 'all' && !options.some((o) => o.value === value) ? <option value={value}>{value}</option> : null}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </Select>
  )
}

/** Group switch (GST, Bank & settlement, HR payments): one place per job instead of hub tiles. */
/** A register's related Finance overview tab (SD ledger, CLF limits, GST approvals) — a link, not a new menu box. */
const RELATED: Record<string, { label: string; to: string; icon: string }> = {
  'security-deposits': { label: 'SD ledger', to: '/finance?tab=ledger', icon: 'wallet' },
  clf: { label: 'CLF limits', to: '/finance?tab=limits', icon: 'banknote' },
  'gst-invoices': { label: 'PAN groups', to: '/finance?tab=groups', icon: 'users' },
  'icici-sr': { label: 'Account mapping', to: '/finance/account-mapping', icon: 'layers' },
}

export function GroupTabs({ cfg, report = false }: { cfg: Register; report?: boolean }) {
  const navigate = useNavigate()
  const own = cfg.group ? GROUPS[cfg.group].find((i) => i.key === cfg.key) : undefined
  const allowed = useSwitchItems(cfg.group ? GROUPS[cfg.group] : [], own?.to ?? '')
  // client 12.12.2026: the settlement-account pages (Account mapping, A/C change requests, Account opening, Settlement banks)
  // each show only their own table — no tabs between them
  // client 13.12.2026: the GST pages (Invoices, Monthly run, Exceptions, Payments, Dispatch log, GST mapping) too
  if (!cfg.group || cfg.group === 'bank' || cfg.group === 'gst') return null
  const items = GROUPS[cfg.group].filter((i) => allowed.some((a) => a.to === i.to))
  if (items.length < 2) return null
  return (
    <Tabs
      chips
      className="shrink-0 !mb-3"
      value={cfg.key}
      onChange={(k: string) => navigate(`${items.find((i) => i.key === k)!.to}${report ? '?source=report' : ''}`)}
      tabs={items.map((i) => ({ value: i.key, label: i.label }))}
    />
  )
}

/** Banner for roles that can only look (the current app's ViewOnlyNote). */
export function ViewOnlyBanner() {
  const allow = useCanIn('Finance')
  const role = useRole()
  if (isReportView()) return null
  if (allow('Create') || allow('Edit') || allow('Approve')) return null
  const text = isNetworkCrm()
    ? 'View only: Dexter enters and approves these records.'
    : `View only: your role (${role}) cannot create, edit or approve in Finance.`
  return (
    <Alert tone="warning" className="mb-2 shrink-0 !py-1.5 text-label">
      <span className="block truncate" title={text}>
        {text}
      </span>
    </Alert>
  )
}

const rangeKeys = (f: Filter) => [`${f.key}From`, `${f.key}To`]
const urlKeysOf = (cfg: Register) => [
  'q',
  'status',
  'atmId',
  'sort',
  ...cfg.filters.flatMap((f) => (f.type === 'dateRange' ? rangeKeys(f) : [f.key])),
]
const isClient = (f: Filter) => !f.server
const fieldValue = (r: FinRec, path: string) =>
  path === '@atmId' ? r.atmId : path === '@siteId' ? r.siteId : path === '@recordId' ? r.recordId : getPath(r.data, path)
const contains = (v: unknown, q: string) =>
  String(v ?? '')
    .toLowerCase()
    .includes(q.toLowerCase())

/** A register KPI as a small header badge; still a click filter (click again to clear). Hidden while zero. */
function KpiBadge({ kpi, count, active, onClick }: { kpi: Kpi; count?: number; active: boolean; onClick: () => void }) {
  if (!count) return null
  return (
    <button
      type="button"
      aria-pressed={active}
      title={active ? `${kpi.hint} · showing these, click to clear` : `${kpi.hint} · click to show these`}
      onClick={onClick}
      className={`rounded-full ${active ? 'ring-2 ring-brand-500' : 'hover:opacity-80'}`}
    >
      <Badge tone={kpi.tone}>
        {count} {kpi.label.toLowerCase()}
      </Badge>
    </button>
  )
}

/** In MIS & Reports the register opens as a view-only report of all its data (FinanceMis). */
export default function RegisterList(props: { cfg: Register; report?: boolean }) {
  return isReportView() ? <FinanceMis key={props.cfg.key} cfg={props.cfg} /> : <RegisterDesk {...props} />
}

function RegisterDesk({ cfg, report: reportProp = false }: { cfg: Register; report?: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Finance')
  const role = useRole()
  const { isReport } = useReportMode()
  const report = reportProp || isReport
  const departments = useDepartments()
  const [rawParams] = useSearchParams()
  const keys = urlKeysOf(cfg)
  const { values, page, update } = useUrlFilters(keys as readonly string[])
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const atm = useDebouncedSearch(values.atmId, (atmId) => update({ atmId }, { replace: true }))
  const [rejecting, setRejecting] = useState<FinRec | null>(null)
  const [approving, setApproving] = useState<FinRec | null>(null)
  const [deleting, setDeleting] = useState<FinRec | null>(null)
  const [paying, setPaying] = useState<FinRec | null>(null)
  const [pay, setPay] = useState<{ status: string; date: string; utr: string; amount: number | null }>({
    status: '',
    date: todayIso(),
    utr: '',
    amount: null,
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const [tick, setTick] = useState(0)
  const [importing, setImporting] = useState(false)

  // A filter with an opening value (TDS: current financial year) uses it until the URL says otherwise ('all' = none).
  const eff = (f: Filter) => {
    const raw = values[f.key]
    if (raw === 'all') return ''
    return raw || (rawParams.has(f.key) ? '' : (f.initial?.() ?? ''))
  }
  // CLF settlement bank: the settlement channels (admin-editable master 'settlementChannels') then the bank names
  const channels = useMasterOptions('settlementChannels', { fallback: CLF_BANKS.slice(0, 3) }).options.map((o) => o.value)
  const clfBanks = [...channels, ...CLF_BANKS.slice(3).filter((b) => !channels.includes(b))]
  const optionsOf = (f: Filter): readonly string[] =>
    f.options === 'banks'
      ? BANK_NAMES
      : f.options === 'states'
        ? STATES
        : f.options === 'clfBanks'
          ? clfBanks
          : f.options === 'departments'
            ? departments
            : f.options === 'fy'
              ? fyOptions()
              : (f.options ?? [])

  // server part of the query: status, search, exact filters, sort
  const serverQuery: Record<string, string | number | undefined> = { q: values.q || undefined, sort: values.sort || cfg.defaultSort }
  for (const f of cfg.filters) if (f.server && f.type !== 'dateRange' && eff(f)) serverQuery[f.key] = eff(f)
  // browser part: partial ATM, text / bank contains, date ranges, financial years in both spellings
  const clientChecks: ((r: FinRec) => boolean)[] = []
  if (values.atmId) clientChecks.push((r) => contains(r.atmId, values.atmId))
  for (const f of cfg.filters.filter(isClient)) {
    const paths = f.paths ?? [f.key]
    if (f.type === 'dateRange') {
      const [from, to] = rangeKeys(f).map((k) => values[k])
      if (from || to)
        clientChecks.push((r) => {
          const v = String(paths.map((p) => fieldValue(r, p)).find((x) => x) ?? '').slice(0, 10)
          return !!v && (!from || v >= from) && (!to || v <= to)
        })
    } else if (eff(f)) {
      const want = eff(f)
      clientChecks.push(
        f.options === 'fy'
          ? (r) => paths.some((p) => sameFy(fieldValue(r, p), want))
          : (r) => paths.some((p) => contains(fieldValue(r, p), want)),
      )
    }
  }
  const clientMode = clientChecks.length > 0

  const list = useApi(async (): Promise<FinPage> => {
    if (!clientMode) return get<FinPage>(`/finance/${cfg.key}`, { ...serverQuery, status: values.status || undefined, page, limit })
    // filters the API cannot do: every record matching the server part, filtered and paged here
    const all = (await fetchAllPages(cfg.key, serverQuery)).filter((r) => clientChecks.every((c) => c(r)))
    const counts = Object.fromEntries(FIN_STATUSES.map((s) => [s, all.filter((r) => r.status === s).length])) as Record<FinStatus, number>
    const rows = values.status ? all.filter((r) => r.status === values.status) : all
    return {
      items: rows.slice((page - 1) * limit, page * limit),
      total: rows.length,
      page,
      limit,
      pages: Math.max(1, Math.ceil(rows.length / limit)),
      counts,
    }
  }, [cfg.key, JSON.stringify(values), page, limit, tick])
  const kpis = useApi(
    () => Promise.all((cfg.kpis ?? []).map((k) => get<FinPage>(`/finance/${cfg.key}`, { ...k.query, limit: 1 }).then((p) => p.total))),
    [cfg.key, tick],
  )
  const reload = () => setTick((t) => t + 1)

  const counts = list.data?.counts
  const all = counts ? FIN_STATUSES.reduce((a, s) => a + (counts[s] ?? 0), 0) : undefined
  const filtered = keys.some((k) => k !== 'status' && k !== 'sort' && values[k] && values[k] !== 'all')
  const canApprove = !report && allow('Approve')
  const stageRights = useStageRights(cfg.key, allow)
  const twoStage = isTwoStage(cfg.key)
  const waiting = (counts?.Submitted ?? 0) + (counts?.Verified ?? 0)
  // the server lets Finance 'Approve' or 'Reject' holders reject (engine canDecide)
  const canReject = !report && (allow('Reject') || allow('Approve'))
  const canDelete = !report && allow('Delete') && allow('Edit') // DELETE /finance/<key>/:id is checked against Edit on the server

  // the current GST list offered "Mark paid / unpaid" to Approve holders only (the server needs Edit for the change)
  const canPay = !report && !!cfg.payment && allow('Edit') && (cfg.key !== 'gst-invoices' || allow('Approve'))

  /** Clear the filters only: the status tab and sort stay (one URL update). */
  const clearAll = () => {
    search.reset()
    atm.reset()
    update(Object.fromEntries(keys.filter((k) => k !== 'status' && k !== 'sort').map((k) => [k, ''])))
  }
  const open = (r: FinRec) => navigate(`${cfg.recordBase}/${encodeURIComponent(r.recordId)}${report ? '?source=report' : ''}`)
  const approveStage = approving && stageRights(approving).stage === 'verify' ? 'verify' : 'approve'
  const path = (r: FinRec) => `/finance/${cfg.key}/${encodeURIComponent(r.recordId)}`

  const run = async (r: FinRec, name: string, fn: () => Promise<unknown>, done: string, fail: string) => {
    setBusy(`${name}:${r.recordId}`)
    try {
      await fn()
      toast.success(done)
      setRejecting(null)
      setApproving(null)
      setDeleting(null)
      setPaying(null)
      reload()
    } catch (e) {
      toast.error(fail, errText(e))
    } finally {
      setBusy(null)
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = clientMode
        ? (await fetchAllPages(cfg.key, serverQuery)).filter(
            (r) => clientChecks.every((c) => c(r)) && (!values.status || r.status === values.status),
          )
        : await fetchAllPages(cfg.key, { ...serverQuery, status: values.status || undefined })
      const cols: [string, (r: FinRec) => string][] = cfg.columns.flatMap((c) =>
        c.csvCols ? c.csvCols : c.csv ? [[c.header, c.csv] as [string, (r: FinRec) => string]] : [],
      )
      const seen = new Set(cols.map(([h]) => h))
      const extra = (cfg.csvExtra ?? []).filter(([h]) => !seen.has(h))
      downloadCsv(
        `${cfg.key}-${todayIso()}`,
        ['#', ...cols.map(([h]) => h), ...extra.map(([h]) => h), 'Created by', 'Approved by', 'Approved on'],
        rows.map((r, i) => [
          String(i + 1),
          ...cols.map(([, f]) => f(r)),
          ...extra.map(([, f]) => f(r)),
          r.createdByName ?? '',
          r.approvedByName ?? '',
          r.approvedAt ? r.approvedAt.slice(0, 10) : '',
        ]),
      )
      toast.success(`Exported ${rows.length} records`)
    } catch (e) {
      toast.error('Could not export', errText(e))
    } finally {
      setExporting(false)
    }
  }

  const print = (r: FinRec) => {
    if (!printGstInvoice(r)) toast.error('The invoice window was blocked', 'Allow pop-ups for this site, then try again.')
  }
  const startPay = (r: FinRec) => {
    const p = cfg.payment!
    setPay({
      status: r.data.paymentStatus === p.paid ? p.unpaid : p.paid,
      date: r.data.paymentDate ?? todayIso(),
      utr: r.data.utrNumber ?? '',
      amount: p.amountKey ? (r.data[p.amountKey] ?? null) : null,
    })
    setPaying(r)
  }
  const savePay = (r: FinRec) => {
    const p = cfg.payment!
    const paid = pay.status === p.paid
    const body: Record<string, unknown> = { paymentStatus: pay.status }
    if (paid && pay.date) body.paymentDate = pay.date
    if (paid && pay.utr.trim()) body.utrNumber = pay.utr.trim().toUpperCase()
    if (p.amountKey && pay.amount != null) body[p.amountKey] = pay.amount
    void run(
      r,
      'pay',
      () => patch(path(r), body),
      `${r.recordId}: payment ${pay.status.toLowerCase()}`,
      'Could not change the payment status',
    )
  }
  const payInvalid = (() => {
    if (!cfg.payment || pay.status !== cfg.payment.paid) return false
    if (cfg.payment.needsDate && !pay.date) return true
    if ((cfg.payment.needsUtr || (cfg.payment.amountKey && (pay.amount ?? 0) > 0)) && !/^[A-Z0-9]{8,22}$/i.test(pay.utr.trim())) return true
    return false
  })()

  const sortBy = (key?: string) => {
    if (!key) return
    const cur = values.sort || cfg.defaultSort || ''
    update({ sort: cur === key ? `-${key}` : key })
  }
  const sortHeader = (header: string, key?: string): ReactNode => {
    if (!key) return header
    const cur = values.sort || cfg.defaultSort || ''
    const dir = cur === key ? 'asc' : cur === `-${key}` ? 'desc' : null
    return <SortHeader label={header} dir={dir} onSort={() => sortBy(key)} />
  }
  const sortable = !!cfg.defaultSort

  const columns = [
    ...cfg.columns.map((c) => (sortable && c.sortKey ? { ...c, header: sortHeader(c.header, c.sortKey) } : c)),
    {
      key: 'act',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (r: FinRec) => {
        const b = (n: string) => busy === `${n}:${r.recordId}`
        const sr = stageRights(r)
        const decide = !report && !!sr.stage && (canApprove || canReject)
        return (
          <span className="flex items-center gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
            {/* 19.12.2026 (design system): Open first on every row, then Print / pay / decide / delete */}
            <Button size="sm" icon="eye" onClick={() => open(r)} variant="brand-outline">
              Open
            </Button>
            {cfg.key === 'gst-invoices' ? (
              <Button
                size="sm"
                variant="secondary"
                icon="printer"
                aria-label={`Print ${r.recordId}`}
                title="View / print invoice"
                onClick={() => print(r)}
              >
                Print
              </Button>
            ) : null}
            {canPay && (r.status === 'Draft' || r.status === 'Rejected') ? (
              <Button
                size="sm"
                variant={r.data.paymentStatus === cfg.payment!.paid ? 'danger-outline' : 'success-outline'}
                icon="wallet"
                loading={b('pay')}
                onClick={() => startPay(r)}
              >
                {r.data.paymentStatus === cfg.payment!.paid ? 'Mark unpaid' : 'Mark paid'}
              </Button>
            ) : null}
            {decide ? (
              !sr.can ? (
                <span
                  className="ml-1 text-caption whitespace-nowrap text-muted"
                  title={
                    isMaker(r)
                      ? 'Maker-checker: another user approves records you created or submitted'
                      : twoStage
                        ? 'Finance verifies first, then an Admin gives the final approval'
                        : undefined
                  }
                >
                  {sr.reason || (isMaker(r) ? 'Your record' : 'Waiting')}
                </span>
              ) : (
                <>
                  {canApprove || sr.stage === 'verify' ? (
                    <Button size="sm" icon="check" variant="success-outline" onClick={() => setApproving(r)}>
                      {sr.stage === 'verify' ? 'Verify' : 'Approve'}
                    </Button>
                  ) : null}
                  {canReject ? (
                    <Button size="sm" icon="x" onClick={() => setRejecting(r)} variant="danger-outline">
                      Reject
                    </Button>
                  ) : null}
                </>
              )
            ) : null}
            {canDelete && isDeletable(r) ? (
              <Button
                size="sm"
                icon="trash"
                aria-label={`Delete ${r.recordId}`}
                title="Delete draft"
                onClick={() => setDeleting(r)}
                variant="danger-outline"
              >
                Delete
              </Button>
            ) : null}
          </span>
        )
      },
    },
  ]

  const title =
    report && cfg.reportTitle
      ? cfg.reportTitle
      : cfg.key === 'settlement-mappings'
        ? 'Account mapping'
        : cfg.group && cfg.group !== 'bank' && cfg.group !== 'gst'
          ? GROUP_TITLE[cfg.group]
          : cfg.title
  const kpiActive = (k: Kpi) => Object.keys(k.query).length > 0 && Object.entries(k.query).every(([q, v]) => values[q] === v)
  const toggleKpi = (k: Kpi) => {
    const keysOfKpis = [...new Set((cfg.kpis ?? []).flatMap((x) => Object.keys(x.query)))]
    const reset = Object.fromEntries(keysOfKpis.map((q) => [q, '']))
    update(kpiActive(k) || !Object.keys(k.query).length ? reset : { ...reset, ...k.query })
  }

  /** Every list filter sits in the Filters panel (count + Reset); `inline` is kept for the month input width. */
  const activeFilters =
    cfg.filters.filter((f) => (f.type === 'dateRange' ? rangeKeys(f).some((k) => values[k]) : !!values[f.key] && values[f.key] !== 'all'))
      .length + (values.atmId ? 1 : 0)

  const filterControl = (f: Filter, inline = false) => {
    if (f.type === 'dateRange') {
      const [fk, tk] = rangeKeys(f)
      return (
        <span key={f.key} className="flex items-center gap-1 text-xs text-muted">
          <Input
            type="date"
            className="min-w-0 flex-1"
            aria-label={`${f.label} from`}
            title={`${f.label} from`}
            value={values[fk]}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ [fk]: e.target.value })}
          />
          –
          <Input
            type="date"
            className="min-w-0 flex-1"
            aria-label={`${f.label} to`}
            title={`${f.label} to`}
            value={values[tk]}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => update({ [tk]: e.target.value })}
          />
        </span>
      )
    }
    if (f.type === 'text' || f.type === 'month')
      return (
        <Input
          key={`${f.key}:${values[f.key]}`}
          type={f.type === 'month' ? 'month' : 'text'}
          className={inline && f.type === 'month' ? '!min-w-0 !flex-none w-36!' : undefined}
          title={f.label}
          defaultValue={values[f.key]}
          placeholder={f.label}
          aria-label={f.label}
          onBlur={(e: React.FocusEvent<HTMLInputElement>) =>
            e.target.value.trim() !== values[f.key] && update({ [f.key]: e.target.value.trim() })
          }
          onKeyDown={(e: React.KeyboardEvent<HTMLInputElement>) =>
            e.key === 'Enter' && update({ [f.key]: (e.target as HTMLInputElement).value.trim() })
          }
        />
      )
    if (f.master)
      return (
        <MasterFilterSelect
          key={f.key}
          filter={f}
          value={values[f.key] === 'all' ? 'all' : eff(f)}
          onChange={(x) => update({ [f.key]: x === '' && f.initial ? 'all' : x })}
        />
      )
    const opts = optionsOf(f)
    const v = eff(f)
    return (
      <Select
        key={f.key}
        value={values[f.key] === 'all' ? 'all' : v}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
          update({ [f.key]: e.target.value === '' && f.initial ? 'all' : e.target.value })
        }
        aria-label={f.label}
      >
        {f.initial ? (
          <option value="all">{f.allLabel ?? `Any ${f.label.toLowerCase()}`}</option>
        ) : (
          <option value="">{f.allLabel ?? `Any ${f.label.toLowerCase()}`}</option>
        )}
        {v && !opts.includes(v) ? <option value={v}>{v}</option> : null}
        {opts.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    )
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        info={report ? cfg.reportSubtitle : undefined}
        breadcrumbs={
          report
            ? [{ label: 'Reports', to: '/reports' }]
            : cfg.key === 'tds-compliance'
              ? [{ label: 'Account Management', to: '/finance/account-management' }]
              : []
        }
        meta={
          list.data ? (
            <span className="flex items-center gap-1.5">
              {waiting ? <Badge tone="warning">{`${waiting} waiting for approval`}</Badge> : null}
              {(cfg.kpis ?? []).map((k, i) =>
                Object.keys(k.query).length ? (
                  <KpiBadge key={k.label} kpi={k} count={kpis.data?.[i]} active={kpiActive(k)} onClick={() => toggleKpi(k)} />
                ) : null,
              )}
            </span>
          ) : null
        }
        singleLine
        actions={
          <>
            {
              <>
                <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
                  Refresh
                </Button>
                {!report && RELATED[cfg.key] && !routeGate(RELATED[cfg.key]!.to.split('?')[0], role) ? (
                  <LinkButton variant="brand-outline" size="sm" icon={RELATED[cfg.key]!.icon} to={RELATED[cfg.key]!.to}>
                    {RELATED[cfg.key]!.label}
                  </LinkButton>
                ) : null}
                {!report && cfg.bulkImport && allow('Import') ? (
                  <Button variant="secondary" size="sm" icon="file" onClick={() => setImporting(true)}>
                    Bulk upload
                  </Button>
                ) : null}
                {!report && allow('Create') ? (
                  <LinkButton size="sm" icon="plus" to={`${cfg.recordBase}/new`}>
                    {cfg.newLabel ?? `New ${sentence(cfg.singular)}`}
                  </LinkButton>
                ) : null}
              </>
            }
          </>
        }
      />
      {!report ? <ViewOnlyBanner /> : null}
      <GroupTabs cfg={cfg} report={report} />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={list.data?.total ?? 0}
          noun={['record', 'records']}
          view={
            <Select
              className="w-48! shrink-0"
              value={values.status || ''}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => update({ status: e.target.value })}
              aria-label="Status"
            >
              <option value="">All statuses{all != null ? ` (${all})` : ''}</option>
              {statusesOf(cfg.key).map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s, cfg.key)}
                  {counts ? ` (${counts[s] ?? 0})` : ''}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: /^search/i.test(cfg.search) ? cfg.search : `Search ${cfg.search.charAt(0).toLowerCase()}${cfg.search.slice(1)}`,
            label: `Search ${cfg.title.toLowerCase()}`,
          }}
        >
          {cfg.site === 'required' || cfg.filters.length ? (
            <FiltersButton count={activeFilters} onReset={clearAll}>
              {cfg.site === 'required' ? (
                <FilterField label="ATM ID">
                  <Input
                    value={atm.draft}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => atm.onChange(e.target.value.toUpperCase())}
                    placeholder="ATM ID"
                    aria-label="ATM ID (part of it is enough)"
                    title="ATM ID (part of it is enough)"
                  />
                </FilterField>
              ) : null}
              {cfg.filters.map((f) => (
                <FilterField key={f.key} label={f.label}>
                  {filterControl(f)}
                </FilterField>
              ))}
            </FiltersButton>
          ) : null}
          {allow('Export') ? (
            <Button variant="secondary" size="sm" icon="download" loading={exporting} onClick={exportCsv} disabled={!list.data?.total}>
              Export CSV
            </Button>
          ) : null}
          {cfg.serverExport && allow('Export') ? (
            <Button
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!list.data?.total}
              onClick={() => {
                const dr = cfg.filters.find((f) => f.type === 'dateRange')
                serverExport(cfg, 'xlsx', {
                  ...serverQuery,
                  status: values.status || undefined,
                  atmId: values.atmId || undefined,
                  from: dr ? values[`${dr.key}From`] : undefined,
                  to: dr ? values[`${dr.key}To`] : undefined,
                }).catch((e) => toast.error('Could not export', errText(e)))
              }}
            >
              Export Excel
            </Button>
          ) : null}
        </ListBar>
        <>
          {list.error ? (
            <ErrorState message={list.error} onRetry={reload} />
          ) : (
            <DataTable
              numberFrom={(page - 1) * limit}
              loading={list.loading && !list.data}
              rows={list.data?.items ?? []}
              rowKey={(r: FinRec) => r.recordId}
              onRowClick={open}
              minWidth={1100}
              empty={
                <EmptyState
                  icon={filtered || values.status ? 'search' : cfg.icon}
                  title={filtered || values.status ? 'No matching records' : `No ${cfg.title.toLowerCase()} yet`}
                  description={
                    filtered || values.status
                      ? 'Try another search, filter or tab.'
                      : report
                        ? 'Nothing has been recorded yet.'
                        : `Add the first ${sentence(cfg.singular)}; it goes for approval when you submit it.`
                  }
                  action={
                    filtered ? (
                      <Button icon="refresh" variant="edit-outline" size="sm" onClick={clearAll}>
                        Reset filters
                      </Button>
                    ) : values.status ? (
                      <Button icon="list" variant="secondary" size="sm" onClick={() => update({ status: '' })}>
                        Show all
                      </Button>
                    ) : !report && allow('Create') ? (
                      <LinkButton size="sm" icon="plus" to={`${cfg.recordBase}/new`}>
                        {cfg.newLabel ?? `New ${sentence(cfg.singular)}`}
                      </LinkButton>
                    ) : null
                  }
                />
              }
              columns={columns}
            />
          )}
          {list.data?.total ? (
            <Pagination page={page} limit={limit} total={list.data.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null}
        </>
      </Card>

      <ReasonDialog
        open={!!approving}
        onClose={() => setApproving(null)}
        title={`${approveStage === 'verify' ? 'Verify' : 'Approve'} ${approving?.recordId ?? ''}?`}
        description={
          approveStage === 'verify'
            ? 'Finance verification: the record then goes to an Admin for the final approval.'
            : cfg.key === 'gst-invoices'
              ? 'Approval locks the invoice and generates the e-invoice (IRN). Later changes need a correction, which cancels the IRN.'
              : 'Approval locks the record; later changes go through a correction with a reason.'
        }
        confirmLabel={approveStage === 'verify' ? 'Verify' : 'Approve'}
        label="Note"
        required={false}
        maxLength={500}
        busy={!!approving && busy === `${approveStage}:${approving.recordId}`}
        onConfirm={(note) =>
          approving &&
          run(
            approving,
            approveStage,
            () => post(`${path(approving)}/${approveStage}`, note ? { note } : {}),
            approveStage === 'verify' ? `${approving.recordId} verified — sent to Admin for approval` : `${approving.recordId} approved`,
            approveStage === 'verify' ? 'Could not verify' : 'Could not approve',
          )
        }
      />
      <ReasonDialog
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title={`Reject ${rejecting?.recordId ?? ''}`}
        description="The maker sees this reason and can correct and resubmit."
        confirmLabel="Reject"
        tone="danger"
        minLength={3}
        maxLength={500}
        hint="At least 3 characters"
        busy={!!rejecting && busy === `reject:${rejecting.recordId}`}
        onConfirm={(reason) =>
          rejecting &&
          run(
            rejecting,
            'reject',
            () => post(`${path(rejecting)}/reject`, { reason }),
            `${rejecting.recordId} rejected`,
            'Could not reject',
          )
        }
      />
      <ConfirmDialog
        open={!!deleting}
        title={`Delete ${deleting?.recordId ?? ''}?`}
        description="Only drafts that were never submitted can be deleted. This cannot be undone."
        confirmLabel="Delete draft"
        busy={!!deleting && busy === `delete:${deleting.recordId}`}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && run(deleting, 'delete', () => del(path(deleting)), `${deleting.recordId} deleted`, 'Could not delete')}
      />
      {cfg.payment ? (
        <Modal
          size="lg"
          open={!!paying}
          onClose={() => setPaying(null)}
          title={`Payment of ${paying?.recordId ?? ''}`}
          description="Saved on the draft; it goes for approval with the record. Approved records change through a correction."
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setPaying(null)}>
                Cancel
              </Button>
              <Button
                icon="check"
                loading={!!paying && busy === `pay:${paying.recordId}`}
                disabled={payInvalid}
                onClick={() => paying && savePay(paying)}
              >
                Save
              </Button>
            </>
          }
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Payment status" htmlFor="pay-status">
              <Select
                id="pay-status"
                value={pay.status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setPay((x) => ({ ...x, status: e.target.value }))}
              >
                {cfg.payment.statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </Field>
            {pay.status === cfg.payment.paid ? (
              <>
                <Field label="Payment date" required={cfg.payment.needsDate} htmlFor="pay-date">
                  <Input
                    id="pay-date"
                    type="date"
                    value={pay.date}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPay((x) => ({ ...x, date: e.target.value }))}
                  />
                </Field>
                {cfg.payment.amountKey ? (
                  <Field label="Paid amount" hint={paying ? `Net payable ${inr(paying.data.netAmount)}` : undefined} htmlFor="pay-amt">
                    <MoneyInput id="pay-amt" value={pay.amount} onChange={(p: number | null) => setPay((x) => ({ ...x, amount: p }))} />
                  </Field>
                ) : null}
                <Field label="UTR" required={cfg.payment.needsUtr || (pay.amount ?? 0) > 0} hint="8–22 letters or digits" htmlFor="pay-utr">
                  <Input
                    id="pay-utr"
                    value={pay.utr}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPay((x) => ({ ...x, utr: e.target.value.toUpperCase() }))}
                  />
                </Field>
              </>
            ) : null}
          </div>
        </Modal>
      ) : null}
      {importing ? <BulkImportModal cfg={cfg} onClose={() => setImporting(false)} onDone={reload} /> : null}
    </div>
  )
}
