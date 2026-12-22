// Cash loading overview (`/operations/cash-loading-overview`): the current page's two tabs on MealJi components.
// • Register overview: API mode derives its rows from the live Cash Loading Master (GET /cash-loading/records via
//   `useCashLoadingRegister`, same as the current page): opening, withdrawal, loading and the provisional balance.
//   Without a backend the same hook returns the generated 32-row demo sheet (INITIAL_LOADING_RECORDS), so that view
//   carries a "Sample data" banner.
// • SF checklist: browser-only demo store (`cashLoadingOverviewStore`, never sent to the server). The current page
//   kept it in code without a button to open it; here it is a tab marked "Demo" with a "not saved" banner.
// Filters, tab and page live in the URL (?tab=sf, q, atm, date, audit, limit; SF: sq, machine, status, rdate).
import { useMemo, useState } from 'react'
import {
  addOverviewRow,
  cashLoadingOverviewStore,
  SF_MACHINE_TYPES,
  SF_STATUS_OPTIONS,
  updateOverviewRow,
  type SfMachineType,
} from '@/data/cashLoadingOverview'
import { clMaster, exportCashLoadingRegisterCsv, useCashLoadingRegister, type CashLoadingRow } from '@/data/cashLoadingRegisterStore'
import { apiEnabled } from '@/data/opsApi'
import { downloadCsv } from '@/lib/export'
import { franchiseNameOf, resolveSite } from '@/lib/siteRef'
import { statusTone } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  LinkButton,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatCard,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useMasterOptions } from '@/lib/masters'
import { useDebouncedSearch, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { inr, onSelect } from '../shared'
import { fmtDay, todayIso } from '@/lib/format'

const LIMITS = [10, 15, 30, 50]
const DEFAULT_LIMIT = 15
const DEFAULT_REPORT_DATE = '2026-11-03' // as in the current page
const AUDIT = [
  ['', 'All loading entries'],
  ['VARIANCE_ONLY', 'Flagged discrepancies only'],
  ['BALANCED_ONLY', 'Balanced and matched only'],
] as const

const hasVariance = (r: CashLoadingRow) => r.overage > 0 || r.shortage > 0 || r.purgeBin > 0 || r.closingBalance !== r.switchBalance
const n = (v: number) => v.toLocaleString('en-IN')
/** The sheet keeps dates as dd-mm-yyyy; show them as "18 Oct 2026". */
const sheetDay = (v: string) => {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(v)
  if (!m) return v || '—'
  return fmtDay(`${m[3]}-${m[2]}-${m[1]}`)
}

const DOT: Record<string, string> = { success: 'bg-success-600', danger: 'bg-danger-600', warning: 'bg-warning-600' }

export default function CashOverview() {
  const f = useUrlFilters(['tab', 'q', 'atm', 'date', 'audit', 'limit', 'sq', 'machine', 'status', 'rdate'] as const)
  const tab = f.values.tab === 'sf' ? 'sf' : 'register'
  const sfCount = cashLoadingOverviewStore.use().length
  const { records } = useCashLoadingRegister()

  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        info="Consolidated replenishment metrics, terminal vault balances, dispense totals and register overview."
        title="Cash loading overview"
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'Cash loading', to: '/operations/cash-loading-overview' },
          { label: 'Overview' },
        ]}
        meta={<Badge>Self Funding</Badge>}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void clMaster.loader.reload()}>
              Refresh
            </Button>
            <LinkButton to="/section/operations" variant="secondary" size="sm" icon="arrowLeft">
              Back to Operations
            </LinkButton>
          </>
        }
      />
      <Tabs
        chips
        className="mb-3"
        value={tab}
        onChange={(v: string) => f.update({ tab: v === 'sf' ? 'sf' : '' }, { replace: true })}
        tabs={[
          { value: 'register', label: 'Register overview', count: records.length },
          { value: 'sf', label: 'SF checklist (demo)', count: sfCount },
        ]}
      />
      {tab === 'register' ? <RegisterTab f={f} records={records} /> : <SfTab f={f} />}
    </div>
  )
}

type Filters = ReturnType<typeof useUrlFilters<'tab' | 'q' | 'atm' | 'date' | 'audit' | 'limit' | 'sq' | 'machine' | 'status' | 'rdate'>>

function RegisterTab({ f, records }: { f: Filters; records: CashLoadingRow[] }) {
  const toast = useToast()
  const load = clMaster.loader.use()
  const { values, page, update } = f
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const limit = LIMITS.includes(Number(values.limit)) ? Number(values.limit) : DEFAULT_LIMIT

  const atmOptions = useMemo(() => Array.from(new Set(records.map((r) => r.atmId).filter(Boolean))).sort(), [records])
  const dateOptions = useMemo(() => Array.from(new Set(records.map((r) => r.date).filter(Boolean))), [records])

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        if (values.atm && r.atmId !== values.atm) return false
        if (values.date && r.date !== values.date) return false
        const v = hasVariance(r)
        if (values.audit === 'VARIANCE_ONLY' && !v) return false
        if (values.audit === 'BALANCED_ONLY' && v) return false
        const q = values.q.trim().toLowerCase()
        return !q || [r.atmId, r.indentNo, r.mfName, r.remarks].some((x) => x.toLowerCase().includes(q))
      }),
    [records, values.atm, values.date, values.audit, values.q],
  )

  // Totals over the whole register (not the filtered view), as in the current page
  const m = useMemo(() => {
    const sum = (k: keyof CashLoadingRow) => records.reduce((s, r) => s + (Number(r[k]) || 0), 0)
    const variance = records.filter(hasVariance).length
    const loading = sum('loading')
    return {
      loading,
      dispense: sum('dispense'),
      physical: sum('physicalCash'),
      closing: sum('closingBalance'),
      opening: sum('openingBalance'),
      purge: sum('purgeBin'),
      overage: sum('overage'),
      variance,
      balanced: records.length - variance,
      avg: records.length ? Math.round(loading / records.length) : 0,
      cycles: records.length,
    }
  }, [records])

  const hasFilter = Boolean(values.q || values.atm || values.date || values.audit)
  const reset = () => {
    search.reset()
    update({ q: '', atm: '', date: '', audit: '' })
    toast.info('Filters reset to default')
  }
  const exportCsv = () => {
    exportCashLoadingRegisterCsv(filtered, `cash-loading-register-overview-${todayIso()}`)
    toast.success('Exported the cash loading register overview to CSV')
  }

  return (
    <div className="space-y-3">
      {!apiEnabled ? (
        <Alert tone="warning" title="Sample data — not saved to the server">
          No backend is connected: these rows are a generated demo loading sheet, not the cash loading master.
        </Alert>
      ) : (
        <Alert tone="info">
          Rows come from the cash loading master (drafts and rejected entries left out). The master does not capture purge bin, overage or
          shortage, so they show as 0 and the switch balance equals the provisional balance (opening + loading − withdrawal).
        </Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <StatCard
          label="Total cash loaded"
          value={inr(m.loading)}
          icon="banknote"
          tone="brand"
          hint={`Across ${m.cycles} loading cycles`}
          loading={apiEnabled && load.loading && !records.length}
        />
        <StatCard
          label="Total dispensed"
          value={inr(m.dispense)}
          icon="arrowLeftRight"
          tone="warning"
          hint="Customer ATM cash withdrawals"
          loading={apiEnabled && load.loading && !records.length}
        />
        <StatCard
          label="Physical cash verified"
          value={inr(m.physical)}
          icon="checkCircle"
          tone="success"
          hint="Counted in machine before replenishment"
          loading={apiEnabled && load.loading && !records.length}
        />
        <StatCard
          label="Net closing balance"
          value={inr(m.closing)}
          icon="layers"
          tone="indigo"
          hint="Current total terminal vault cash"
          loading={apiEnabled && load.loading && !records.length}
        />
        <StatCard
          label="Reconciliation health"
          value={`${m.balanced} / ${m.cycles}`}
          icon={m.variance ? 'alertTriangle' : 'checkCircle'}
          tone={m.variance ? 'warning' : 'success'}
          hint={m.variance ? `${m.variance} record(s) flagged with variance` : 'All switch balances match'}
          loading={apiEnabled && load.loading && !records.length}
        />
      </div>

      <Card className={CRISP_CARD}>
        <CardHeader
          title="Cash flow and audit equation"
          description="Opening + loading − dispense + overage − shortage − purge = closing"
        />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Flow label="Opening" value={inr(m.opening)} hint="Aggregate opening vault cash" />
          <Flow label="+ Cash loading" value={inr(m.loading)} hint={`Average ${inr(m.avg)} per cycle`} tone="text-brand-700" />
          <Flow label="− ATM dispense" value={inr(m.dispense)} hint="Total customer cash out" tone="text-warning-700" />
          <Flow
            label="= Closing vault"
            value={inr(m.closing)}
            hint={`Purge bin ${inr(m.purge)} · net overage ${inr(m.overage)}`}
            tone="text-success-700"
          />
        </div>
      </Card>

      <Card className={`flex min-h-72 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={filtered.length}
          noun={['record', 'records']}
          view={
            <Select
              className="w-48! shrink-0"
              value={values.audit}
              onChange={onSelect((audit) => update({ audit }))}
              aria-label="Audit status"
            >
              {AUDIT.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM ID, indent, MF, remarks…',
            label: 'Search register',
          }}
        >
          <FiltersButton count={[values.atm, values.date].filter(Boolean).length} onReset={reset}>
            <FilterField label="ATM ID">
              <Select value={values.atm} onChange={onSelect((atm) => update({ atm }))} aria-label="ATM ID">
                <option value="">All ATM terminals</option>
                {atmOptions.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Date">
              <Select value={values.date} onChange={onSelect((date) => update({ date }))} aria-label="Date">
                <option value="">All recorded dates</option>
                {dateOptions.map((d) => (
                  <option key={d} value={d}>
                    {sheetDay(d)}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" className="shrink-0" onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        {apiEnabled && load.error && records.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void clMaster.loader.reload()}>
                Retry
              </Button>
            }
          >
            Could not refresh the cash loading master: {load.error}. Showing the last loaded records.
          </Alert>
        ) : null}
        {apiEnabled && load.error && !records.length ? (
          <ErrorState message={`Could not load the cash loading master: ${load.error}`} onRetry={() => void clMaster.loader.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={apiEnabled && load.loading && !records.length}
            rows={filtered.slice((page - 1) * limit, page * limit)}
            rowKey={(r: CashLoadingRow) => String(r.no)}
            minWidth={1300}
            empty={
              <EmptyState
                icon="search"
                title="No cash loading records found"
                description={hasFilter ? 'No records match your filters.' : 'Nothing has been recorded yet.'}
              />
            }
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                cell: (r: CashLoadingRow) => <span className="text-muted tabular-nums">{filtered.indexOf(r) + 1}</span>,
              },
              {
                key: 'date',
                header: 'Date and time',
                cell: (r: CashLoadingRow) => (
                  <span className="whitespace-nowrap">
                    {sheetDay(r.date)}
                    {r.eodTime ? <span className="block text-caption text-muted">{r.eodTime}</span> : null}
                  </span>
                ),
              },
              {
                key: 'atm',
                header: 'ATM ID',
                cell: (r: CashLoadingRow) => <span className="font-mono font-medium text-brand-700">{r.atmId}</span>,
              },
              {
                key: 'indent',
                header: apiEnabled ? 'Record / indent no.' : 'Indent no.',
                cell: (r: CashLoadingRow) => <span className="font-mono text-label">{r.indentNo}</span>,
              },
              {
                key: 'mf',
                header: 'MF / franchise',
                cell: (r: CashLoadingRow) => (
                  <span className="block max-w-40 truncate" title={r.mfName}>
                    {r.mfName}
                  </span>
                ),
              },
              {
                key: 'open',
                header: 'Opening (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="tabular-nums">{n(r.openingBalance)}</span>,
              },
              {
                key: 'disp',
                header: 'Dispense (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="text-warning-700 tabular-nums">{n(r.dispense)}</span>,
              },
              {
                key: 'load',
                header: 'Cash loaded (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="font-semibold text-brand-700 tabular-nums">{n(r.loading)}</span>,
              },
              {
                key: 'phys',
                header: 'Physical (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="tabular-nums">{n(r.physicalCash)}</span>,
              },
              {
                key: 'close',
                header: 'Closing (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="font-semibold tabular-nums">{n(r.closingBalance)}</span>,
              },
              {
                key: 'switch',
                header: 'Switch (₹)',
                align: 'right',
                cell: (r: CashLoadingRow) => <span className="text-muted tabular-nums">{n(r.switchBalance)}</span>,
              },
              { key: 'st', header: 'Status', cell: (r: CashLoadingRow) => <VarianceBadge r={r} /> },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: CashLoadingRow) => (
                  // API mode: the indent column is the record id, so open that record; otherwise the register list
                  <LinkButton
                    to={
                      apiEnabled
                        ? `/operations/cash-loading-register?record=${encodeURIComponent(r.indentNo)}`
                        : '/operations/cash-loading-register'
                    }
                    size="sm"

                    icon="eye"
                    title="View in register"
                    variant="brand-outline"
                  >
                    View
                  </LinkButton>
                ),
              },
            ]}
          />
        )}
        {filtered.length ? (
          <Pagination
            page={page}
            limit={limit}
            total={filtered.length}
            limits={LIMITS}
            onPage={(p: number) => update({ page: p })}
            onLimit={(l: number) => update({ limit: l === DEFAULT_LIMIT ? '' : l }, { replace: true })}
          />
        ) : null}
      </Card>
    </div>
  )
}

function Flow({ label, value, hint, tone = 'text-ink' }: { label: string; value: string; hint: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-line bg-sunken px-3 py-2.5">
      <p className="text-caption font-medium tracking-wide text-muted uppercase">{label}</p>
      <p className={`mt-0.5 text-title font-semibold tabular-nums ${tone}`}>{value}</p>
      <p className="text-caption text-muted">{hint}</p>
    </div>
  )
}

function VarianceBadge({ r }: { r: CashLoadingRow }) {
  if (r.overage > 0) return <Badge tone="success">+{n(r.overage)} overage</Badge>
  if (r.shortage > 0) return <Badge tone="danger">−{n(r.shortage)} shortage</Badge>
  if (r.closingBalance === r.switchBalance) return <Badge tone="neutral">Balanced</Badge>
  return <Badge tone="warning">Flagged</Badge>
}

/* ---------- SF checklist (browser-only demo store) ---------- */

/** SF checklist statuses: admin-editable master 'opsChecklistStatuses' (shared with HAMP); SF_STATUS_OPTIONS = offline fallback. */
const useSfStatuses = () => useMasterOptions('opsChecklistStatuses', { fallback: SF_STATUS_OPTIONS }).options

function SfTab({ f }: { f: Filters }) {
  const machines = useMasterOptions('rpMachineTypes', { fallback: SF_MACHINE_TYPES }).options // Masters: NCR / Perto / CRM (fixed codes, labels editable)
  const statuses = useSfStatuses()
  const toast = useToast()
  const rows = cashLoadingOverviewStore.use()
  const { values, update } = f
  const search = useDebouncedSearch(values.sq, (sq) => update({ sq }, { replace: true }))
  const [adding, setAdding] = useState(false)
  const reportDate = values.rdate || DEFAULT_REPORT_DATE

  const filtered = useMemo(
    () =>
      rows.filter((r) => {
        if (values.machine && r.machineType !== values.machine) return false
        if (values.status === 'EMPTY' && r.status) return false
        if (values.status && values.status !== 'EMPTY' && r.status !== values.status) return false
        const q = values.sq.trim().toLowerCase()
        return !q || [r.atmId, r.franchiseeName, r.spoc, r.machineType, r.status || ''].some((x) => x.toLowerCase().includes(q))
      }),
    [rows, values.machine, values.status, values.sq],
  )

  const exportCsv = () => {
    downloadCsv(
      `Cash_Loading_SF_Checklist_${reportDate}`,
      ['S.N.', 'SPOC', 'Machine Type', 'ATM ID', 'Franchisee Name', 'CBR Last Update', 'Counter Last Update', 'Status'],
      filtered.map((r) => [String(r.sn), r.spoc, r.machineType, r.atmId, r.franchiseeName, r.cbrDate, r.counterDate, r.status || 'Select']),
    )
    toast.success('Exported the SF checklist to CSV')
  }

  return (
    <div className="space-y-3">
      <Alert tone="warning" title="Demo only — not saved to the server">
        The Self Funding CBR and counter checklist is kept in this browser only. Status changes and added rows are not sent to the server
        and other users do not see them.
      </Alert>
      <Card className={`flex min-h-72 flex-col overflow-hidden ${CRISP_CARD}`}>
        <CardHeader
          title="Self Funding CBR and counter verification"
          description="Machine types, CBR last updates and franchisee counter clearance"
          action={
            <span className="flex items-center gap-2">
              <Input
                type="date"
                className="h-7! w-36!"
                value={reportDate}
                onChange={onSelect((d) => update({ rdate: d === DEFAULT_REPORT_DATE ? '' : d }, { replace: true }))}
                aria-label="Report date"
                title="Report date (used for new rows and the export file name)"
              />
              <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
                Export CSV
              </Button>
              <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                Add row
              </Button>
            </span>
          }
        />
        <ListBar
          count={filtered.length}
          of={rows.length}
          noun="rows"
          view={
            <Select
              className="w-48! shrink-0"
              value={values.status}
              onChange={onSelect((status) => update({ status }))}
              aria-label="Status"
            >
              <option value="">All statuses</option>
              <option value="EMPTY">Pending / not selected</option>
              {statuses.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM ID, SPOC, franchisee…',
            label: 'Search checklist',
          }}
        >
          <FiltersButton
            count={values.machine ? 1 : 0}
            onReset={() => {
              search.reset()
              update({ sq: '', machine: '', status: '' })
            }}
          >
            <FilterField label="Machine type">
              <Select value={values.machine} onChange={onSelect((machine) => update({ machine }))} aria-label="Machine type">
                <option value="">All machines</option>
                {machines.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
        </ListBar>
        <DataTable
          rows={filtered}
          rowKey={(r: (typeof rows)[number]) => r.id}
          minWidth={1050}
          empty={<EmptyState icon="search" title="No matching rows" description="Try clearing the search or filters." />}
          columns={[
            { key: 'sn', header: 'S.N.', cell: (r: (typeof rows)[number]) => <span className="text-muted tabular-nums">{r.sn}</span> },
            { key: 'spoc', header: 'SPOC', cell: (r: (typeof rows)[number]) => r.spoc },
            { key: 'mt', header: 'Machine type', cell: (r: (typeof rows)[number]) => <span className="font-medium">{r.machineType}</span> },
            {
              key: 'atm',
              header: 'ATM ID',
              cell: (r: (typeof rows)[number]) => <span className="font-mono font-medium text-brand-700">{r.atmId}</span>,
            },
            { key: 'fr', header: 'Franchisee name', cell: (r: (typeof rows)[number]) => r.franchiseeName },
            {
              key: 'cbr',
              header: 'CBR last update',
              cell: (r: (typeof rows)[number]) => <span className="font-mono text-label">{fmtDay(r.cbrDate)}</span>,
            },
            {
              key: 'ctr',
              header: 'Counter last update',
              cell: (r: (typeof rows)[number]) => <span className="font-mono text-label">{fmtDay(r.counterDate)}</span>,
            },
            {
              key: 'st',
              header: 'Status',
              cell: (r: (typeof rows)[number]) => (
                <span className="flex items-center gap-2">
                  <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[statusTone(r.status) ?? ''] ?? 'bg-line-strong'}`} aria-hidden />
                  <Select
                    className="h-8! w-60!"
                    value={r.status || ''}
                    onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                      updateOverviewRow(r.id, { status: e.target.value })
                      toast.info('Status updated (this browser only)')
                    }}
                    aria-label={`Status for ${r.atmId}`}
                  >
                    <option value="">Select status</option>
                    {statuses.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </Select>
                </span>
              ),
            },
          ]}
        />
      </Card>
      {adding ? <AddSfRow reportDate={reportDate} onClose={() => setAdding(false)} /> : null}
    </div>
  )
}

function AddSfRow({ reportDate, onClose }: { reportDate: string; onClose: () => void }) {
  const machines = useMasterOptions('rpMachineTypes', { fallback: SF_MACHINE_TYPES }).options // Masters: NCR / Perto / CRM (fixed codes, labels editable)
  const statuses = useSfStatuses()
  const toast = useToast()
  const [v, setV] = useState({
    spoc: 'Harsh',
    machineType: 'NCR' as SfMachineType,
    atmId: '',
    franchiseeName: '',
    cbrDate: '02.11.2026',
    counterDate: '02.11.2026',
    status: '',
  })
  const set = (k: keyof typeof v) => onSelect((x) => setV((p) => ({ ...p, [k]: x })))
  const submit = () => {
    if (!v.spoc.trim()) return toast.error('Enter the SPOC')
    if (!v.atmId.trim()) return toast.error('Please enter ATM ID')
    const site = resolveSite(v.atmId)
    if (!site) return toast.error(`ATM / site "${v.atmId.trim()}" was not found in the Site Master`)
    const franchiseeName = v.franchiseeName.trim() || franchiseNameOf(site)
    if (!franchiseeName) return toast.error('Enter the franchisee name')
    addOverviewRow({
      siteId: site.siteId,
      spoc: v.spoc,
      machineType: v.machineType,
      atmId: site.atmId,
      franchiseeName,
      cbrDate: v.cbrDate,
      counterDate: v.counterDate,
      status: v.status,
      date: reportDate,
    })
    toast.success('Added a new row to the SF checklist (this browser only)')
    onClose()
  }
  return (
    <Modal
      open
      size="lg"
      title="Add SF checklist row"
      description="Demo only: saved in this browser, not on the server."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" onClick={submit}>
            Save record
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="SPOC" required>
          <Input value={v.spoc} onChange={set('spoc')} placeholder="e.g. Harsh" />
        </Field>
        <Field label="Machine type" required>
          <Select value={v.machineType} onChange={set('machineType')}>
            {machines.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="ATM ID" required>
          <Input
            className="font-mono uppercase"
            value={v.atmId}
            placeholder="Site Master ATM ID or site ID"
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
              const x = e.target.value
              const site = resolveSite(x)
              setV((p) => ({ ...p, atmId: x, ...(site ? { franchiseeName: franchiseNameOf(site) } : {}) }))
            }}
          />
        </Field>
        <Field label="Franchisee name" required>
          <Input value={v.franchiseeName} onChange={set('franchiseeName')} placeholder="Filled from the Site Master" />
        </Field>
        <Field label="CBR last update" hint="DD.MM.YYYY">
          <Input value={v.cbrDate} onChange={set('cbrDate')} placeholder="DD.MM.YYYY" />
        </Field>
        <Field label="Counter last update" hint="DD.MM.YYYY">
          <Input value={v.counterDate} onChange={set('counterDate')} placeholder="DD.MM.YYYY" />
        </Field>
        <Field label="Status" className="sm:col-span-2">
          <Select value={v.status} onChange={set('status')}>
            <option value="">Select status</option>
            {statuses.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </Modal>
  )
}
