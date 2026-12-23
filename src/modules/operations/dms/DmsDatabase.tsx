// DMS Database (`/operations/dms-database`, client UAT 16.12.2026 "DMS database – Operation only in admin & Super admin editable").
// One row per ATM per Trans Date with the 11 columns of the "FFMODEL – Franchisee ATM Report for the Month" e-mail:
// ATMID | Trans Date | Actual ATM Dispense | Customer Deposit (ICD) | Recon Switch Issue | Customer Dispute | Refund Amount |
// Indent Issued Date | Indent Issued | Indent Withdrawn | Cash Balance as On 11:00 PM (₹; stored in paise server-side).
// Views (?view=): Database (filters ATM / month / date range / funding FFM-SF / search, sort, pages, Excel / CSV export),
// Monthly summary (one ATM + month with totals and the e-mail status) and Report e-mails (send / resend per ATM or all
// FFM ATMs with data). Add / edit / delete (with reason) / bulk upload / e-mail: Super Admin and Admin login role only —
// the server refuses everyone else (403 DMS_ADMIN_ONLY); other Operations users see the page read-only.
// Report month: a Trans Date runs 11:00 PM → 11:00 PM, so it belongs to the month of the next day (client sample: the
// December report lists Trans Date 30-11).
import { accessCan } from '@/lib/access'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, apiEnabled, del, get, patch, post } from '@/lib/api'
import { currentRole } from '@/lib/rbac'
import { apiCall } from '@/data/opsApi'
import { downloadAuthed } from '@/data/docsApi'
import { opsCan, opsMeIntelLoader } from '../intel/opsData'
import { FileDrop } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Button,
  Card,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  StatCard,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FilterText, FiltersButton } from '@/modules/setup/workflow/shared'
import { NoAccess, onSelect, todayIso } from '../shared'
import { fmtDay, fmtMonth, fmtSheetDay, fromPaise } from '@/lib/format'
import { Table } from '@/ds/Table'
import { SortHeader, sortDir } from '@/ds/SortHeader'

const MONEY = [
  'dispensePaise',
  'icdPaise',
  'reconSwitchPaise',
  'disputePaise',
  'refundPaise',
  'indentIssuedPaise',
  'indentWithdrawnPaise',
  'cashBalancePaise',
] as const
type MoneyKey = (typeof MONEY)[number]
const SIGNED: MoneyKey[] = ['disputePaise', 'reconSwitchPaise']
type Hist = { at: string; by: string; text: string; diff?: { field: string; from: unknown; to: unknown }[] }
/** CRM rows come with the excluded (Deposit TXN) amounts as null (17.12.2026). */
type DmsRow = {
  dmsId: string
  atmId: string
  siteId?: string
  frId?: string
  machine?: Machine
  transDate: string
  reportMonth: string
  indentIssuedDate: string
  source?: string
  updatedByName?: string
  createdByName?: string
  history?: Hist[]
} & Record<MoneyKey, number>
type Totals = Partial<Record<MoneyKey, number | null>> & { atms?: number; rows?: number; days?: number }
type ListRes = { items: DmsRow[]; total: number; totals: Totals; byType?: Record<string, Partial<Record<Machine, number>>> }
type MailItem = {
  atmId: string
  frId: string
  franchiseName: string
  siteType: string
  email: string
  rows: number
  status: string
  sentAt: string | null
  sentByName: string
  attempts: number
  error: string
}
type Summary = {
  atmId: string
  siteId: string
  frId: string
  franchiseName: string
  siteType: string
  machine?: Machine
  month: string
  monthLabel: string
  rows: DmsRow[]
  totals: Totals
  subject: string
  mail: (Omit<MailItem, 'rows'> & { rows: number }) | null
}

/** Columns in the client's order (key → label); money keys are paise. */
const COLS: { key: 'atmId' | 'transDate' | 'indentIssuedDate' | MoneyKey; label: string }[] = [
  { key: 'atmId', label: 'ATMID' },
  { key: 'transDate', label: 'Trans Date' },
  { key: 'dispensePaise', label: 'Actual ATM Dispense' },
  { key: 'icdPaise', label: 'Customer Deposit (ICD)' },
  { key: 'reconSwitchPaise', label: 'Recon Switch Issue' },
  { key: 'disputePaise', label: 'Customer Dispute' },
  { key: 'refundPaise', label: 'Refund Amount' },
  { key: 'indentIssuedDate', label: 'Indent Issued Date' },
  { key: 'indentIssuedPaise', label: 'Indent Issued' },
  { key: 'indentWithdrawnPaise', label: 'Indent Withdrawn' },
  { key: 'cashBalancePaise', label: 'Cash Balance as On 11:00 PM' },
]
const LABEL: Record<string, string> = Object.fromEntries(COLS.map((c) => [c.key, c.label]))
// WhatsApp UAT 17.12.2026: DMS has two types — FFM (Field Force Management) and SF (Support Function) — each with CRM and
// ATM machines; for CRM the Deposit TXN data (Customer Deposit (ICD)) is excluded: not shown, not counted in totals.
// Type = Site Master funding model (siteType FFM / SF), machine = Site Master machine type (CRM, else ATM).
type Machine = 'CRM' | 'ATM'
const DMS_TYPES = [
  { key: 'FFM', label: 'Field Force Management' },
  { key: 'SF', label: 'Support Function' },
] as const
const MACHINES: Machine[] = ['CRM', 'ATM']
/** Money columns left out per machine. */
const EXCLUDED: Record<Machine, MoneyKey[]> = { CRM: ['icdPaise'], ATM: [] }
const shown = (machine?: string) => (k: MoneyKey) => !(machine === 'CRM' && EXCLUDED.CRM.includes(k))
const colsOf = (machine?: string) => COLS.filter((c) => !isMoney(c.key) || shown(machine)(c.key))
const EXCLUDED_HINT = 'Deposit TXN is excluded for CRM machines'
const isMoney = (k: string): k is MoneyKey => (MONEY as readonly string[]).includes(k)
const rupee = (paise: number | null | undefined) => fromPaise(paise)
const ddmmyyyy = (iso?: string) => fmtSheetDay(iso, '')
const monthLabel = (m: string) => fmtMonth(m, true, '')
const shiftMonth = (m: string, d: number) => {
  const x = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + d, 1))
  return x.toISOString().slice(0, 7)
}
const TH = 'text-center'
const TD = 'text-right tabular-nums'
const histValue = (field: string, v: unknown) => (isMoney(field) && typeof v === 'number' ? rupee(v) : String(v ?? '') || '—')

export default function DmsDatabase() {
  opsMeIntelLoader.use()
  const role = currentRole()
  const canView = role !== 'Franchisee' && opsCan('DMS', 'View')
  const canExport = opsCan('DMS', 'Export')
  const canEdit = accessCan('ops.dms-admin', 'Edit', role === 'Super Admin' || role === 'Admin', role) // server: DMS_ADMIN_ONLY (catalogue ops.dms-admin)
  const { values, page, update } = useUrlFilters(['view', 'q', 'atm', 'month', 'from', 'to', 'funding', 'machine', 'sort'] as const)
  const view = values.view === 'summary' || values.view === 'mail' ? values.view : 'list'
  const [months, setMonths] = useState<string[]>([])
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((n) => n + 1), [])
  const [editing, setEditing] = useState<DmsRow | 'new' | null>(null)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    if (!apiEnabled || !canView) return
    get<{ months: string[] }>('/dms/options')
      .then((r) => setMonths(r.months))
      .catch(() => undefined)
  }, [tick, canView])

  if (!canView) return <NoAccess what="the DMS Database" />
  const monthChoices = [...new Set([...months, todayIso().slice(0, 7), shiftMonth(todayIso().slice(0, 7), -1)])].sort().reverse()
  const tab = (v: string, label: string, icon: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => update({ view: v === 'list' ? '' : v })}
      className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-body font-semibold transition-colors ${view === v ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-soft hover:text-ink'}`}
    >
      <Icon name={icon} size={14} /> {label}
    </button>
  )

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info={`Daily DMS figures per ATM (11:00 PM cut-off): dispense, customer deposit (ICD), recon switch issues, disputes, refunds, indents and cash balance. ${canEdit ? 'You can add, edit, delete and upload rows.' : 'View only — Super Admin / Admin maintain this database.'}`}
        title="DMS Database"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'DMS Database' }]}
        actions={
          apiEnabled ? (
            <span className="flex gap-2">
              <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
                Refresh
              </Button>
              {canEdit ? (
                <>
                  <Button variant="secondary" size="sm" icon="file" onClick={() => setUploading(true)}>
                    Bulk upload
                  </Button>
                  <Button size="sm" icon="plus" onClick={() => setEditing('new')}>
                    Add row
                  </Button>
                </>
              ) : null}
            </span>
          ) : null
        }
      />
      {!apiEnabled ? (
        <Alert tone="info">The DMS Database keeps its records on the server. Connect the backend (VITE_API_URL) to use it.</Alert>
      ) : (
        <>
          <div className="inline-flex shrink-0 gap-0.5 self-start rounded-[10px] border border-line bg-[#e6ebf2] p-[3px]" role="tablist">
            {tab('list', 'Database', 'database')}
            {tab('summary', 'Monthly summary', 'listChecks')}
            {tab('mail', 'Franchisee ATM Report', 'mail')}
          </div>
          {view === 'list' ? (
            <ListView
              values={values}
              page={page}
              update={update}
              months={monthChoices}
              tick={tick}
              reload={reload}
              canEdit={canEdit}
              canExport={canExport}
              onEdit={setEditing}
            />
          ) : view === 'summary' ? (
            <SummaryView
              atm={values.atm}
              month={values.month || monthChoices[0]!}
              months={monthChoices}
              update={update}
              tick={tick}
              canEdit={canEdit}
            />
          ) : (
            <MailView month={values.month || monthChoices[0]!} months={monthChoices} update={update} tick={tick} canEdit={canEdit} />
          )}
        </>
      )}
      {editing ? (
        <RowModal
          row={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            reload()
          }}
        />
      ) : null}
      {uploading ? (
        <UploadModal
          onClose={() => setUploading(false)}
          onDone={() => {
            setUploading(false)
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

type Vals = Record<'view' | 'q' | 'atm' | 'month' | 'from' | 'to' | 'funding' | 'machine' | 'sort', string>
type Upd = (next: Partial<Record<keyof Vals | 'page', string | number>>, opts?: { replace?: boolean }) => void

function ListView({
  values,
  page,
  update,
  months,
  tick,
  reload,
  canEdit,
  canExport,
  onEdit,
}: {
  values: Vals
  page: number
  update: Upd
  months: string[]
  tick: number
  reload: () => void
  canEdit: boolean
  canExport: boolean
  onEdit: (r: DmsRow) => void
}) {
  const toast = useToast()
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState<DmsRow | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const query = useMemo(
    () => ({
      q: values.q,
      atmId: values.atm,
      month: values.month,
      from: values.from,
      to: values.to,
      funding: values.funding,
      machine: values.machine,
      sort: values.sort,
      page,
      limit,
    }),
    [values.q, values.atm, values.month, values.from, values.to, values.funding, values.machine, values.sort, page, limit],
  )
  useEffect(() => {
    let live = true
    setLoading(true)
    get<ListRes>('/dms', query)
      .then((r) => live && (setData(r), setError(null)))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [query, tick])
  const sortKey = values.sort.replace(/^-/, '')
  const toggleSort = (k: string) => update({ sort: sortKey === k && !values.sort.startsWith('-') ? `-${k}` : k })
  const exportAs = async (format: 'csv' | 'xlsx') => {
    const qs = new URLSearchParams(
      Object.entries({ ...query, format, page: '', limit: '' })
        .filter(([, v]) => v !== '' && v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    )
    try {
      await downloadAuthed(`/dms/export?${qs}`, `dms-database.${format}`)
      toast.success(`Exported the DMS database (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const filtersOn = !!(values.q || values.atm || values.month || values.from || values.to || values.funding || values.machine)
  const items = data?.items ?? []
  const t = data?.totals
  const crmOnly = values.machine === 'CRM'
  const LIST_COLS = colsOf(values.machine)
  const show = shown(values.machine)
  const cols = LIST_COLS.length + (canEdit ? 1 : 0) + 2
  const count = (ty: string, m?: Machine) => {
    const x = data?.byType?.[ty]
    return x ? (m ? (x[m] ?? 0) : (x.CRM ?? 0) + (x.ATM ?? 0)) : 0
  }
  const seg = (funding: string, machine: string, label: string, n?: number) => {
    const on = values.funding === funding && values.machine === machine
    return (
      <button
        key={`${funding}-${machine}`}
        type="button"
        aria-pressed={on}
        onClick={() => update({ funding, machine })}
        className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-body font-semibold whitespace-nowrap transition-colors ${on ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-soft hover:text-ink'}`}
      >
        {label}
        {n !== undefined && data?.byType && !(values.funding || values.machine) ? (
          <span className={`rounded-md px-1.5 text-caption ${on ? 'bg-brand-50' : 'bg-white/70 text-muted'}`}>{n}</span>
        ) : null}
      </button>
    )
  }

  return (
    <>
      <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Rows"
          value={data?.total}
          icon="database"
          tone="brand"
          loading={!data}
          hint={t ? `${t.atms ?? 0} ATM(s)` : undefined}
        />
        <StatCard
          label="Actual ATM Dispense"
          value={t ? rupee(t.dispensePaise) : undefined}
          icon="trendingUp"
          tone="info"
          loading={!data}
        />
        <StatCard
          label="Customer Deposit (ICD)"
          value={crmOnly ? 'Excluded' : t ? rupee(t.icdPaise) : undefined}
          icon="wallet"
          tone="success"
          loading={!data && !crmOnly}
          hint={crmOnly ? EXCLUDED_HINT : values.machine === 'ATM' ? undefined : 'CRM rows not counted'}
        />
        <StatCard
          label="Indent Issued / Withdrawn"
          value={t ? `${rupee(t.indentIssuedPaise)} / ${rupee(t.indentWithdrawnPaise)}` : undefined}
          icon="arrowLeftRight"
          tone="warning"
          loading={!data}
        />
      </div>
      {/* DMS structure (17.12.2026): type FFM / SF × machine CRM / ATM */}
      <div
        className="no-hscrollbar flex shrink-0 items-center gap-0.5 self-start overflow-x-auto rounded-[10px] border border-line bg-[#e6ebf2] p-[3px]"
        role="group"
        aria-label="DMS type and machine"
      >
        {seg('', '', 'All')}
        {DMS_TYPES.map((ty) => (
          <span key={ty.key} className="flex items-center gap-0.5 border-l border-[#cdd5e1] pl-0.5" title={`${ty.key} — ${ty.label}`}>
            {seg(ty.key, '', ty.key, count(ty.key))}
            {MACHINES.map((m) => seg(ty.key, m, `${ty.key} · ${m}`, count(ty.key, m)))}
          </span>
        ))}
        {crmOnly ? <span className="ml-auto px-2 text-label text-muted">{EXCLUDED_HINT}.</span> : null}
      </div>
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={data?.total ?? 0}
          loading={loading}
          noun="rows"
          view={
            <Select
              value={values.month}
              onChange={onSelect((month) => update({ month }))}
              aria-label="Report month"
              className="w-40! shrink-0"
              title="Month = report month: a Trans Date runs 11:00 PM → 11:00 PM, so the last day of the previous month belongs to this month's report."
            >
              <option value="">All months</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          }
          search={{ value: search.draft, onChange: search.onChange, placeholder: 'Search ATM, site, franchise, date…', label: 'Search' }}
        >
          <FiltersButton
            count={[values.atm, values.from, values.to, values.funding, values.machine].filter(Boolean).length}
            onReset={() => {
              search.reset()
              update({ q: '', atm: '', month: '', from: '', to: '', funding: '', machine: '' })
            }}
          >
            <FilterField label="ATM ID">
              <FilterText
                className="uppercase"
                value={values.atm}
                onCommit={(atm) => update({ atm: atm.toUpperCase() }, { replace: true })}
                placeholder="ATM ID"
                aria-label="ATM ID"
              />
            </FilterField>
            <FilterField label="Trans Date">
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <Input
                  type="date"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={onSelect((from) => update({ from }))}
                  aria-label="Trans Date from"
                  title="Trans Date from"
                  className="min-w-0 flex-1"
                />
                –
                <Input
                  type="date"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={onSelect((to) => update({ to }))}
                  aria-label="Trans Date to"
                  title="Trans Date to"
                  className="min-w-0 flex-1"
                />
              </span>
            </FilterField>
            <FilterField label="DMS type">
              <Select value={values.funding} onChange={onSelect((funding) => update({ funding }))} aria-label="DMS type">
                <option value="">All types</option>
                {DMS_TYPES.map((ty) => (
                  <option key={ty.key} value={ty.key}>
                    {ty.key} — {ty.label}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Machine">
              <Select value={values.machine} onChange={onSelect((machine) => update({ machine }))} aria-label="Machine">
                <option value="">CRM + ATM</option>
                {MACHINES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {canExport ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('xlsx')}
              >
                Export Excel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('csv')}
              >
                Export CSV
              </Button>
            </>
          ) : null}
        </ListBar>
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto">
            <Table minWidth={1250} className="pin-sn-id">
              <thead className="sticky top-0 z-10">
                <tr>
                  <th className={TH}>S.N.</th>
                  {LIST_COLS.map((c) => (
                    <th
                      key={c.key}
                      className={TH}
                      aria-sort={sortKey === c.key ? (values.sort.startsWith('-') ? 'descending' : 'ascending') : undefined}
                    >
                      <SortHeader label={c.label} dir={sortDir(values.sort, c.key)} onSort={() => toggleSort(c.key)} />
                    </th>
                  ))}
                  <th className={TH}>History</th>
                  {canEdit ? <th className={`${TH} sticky ${PIN_ACTIONS.headerClassName}`}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {!data ? (
                  <tr>
                    <td colSpan={cols} className="py-12 text-center text-muted">
                      <Spinner size={20} />
                    </td>
                  </tr>
                ) : !items.length ? (
                  <tr>
                    <td colSpan={cols} className="py-12 text-center">
                      <Icon name="database" size={28} className="mx-auto mb-2 text-subtle" />
                      <p className="font-medium text-ink-soft">{filtersOn ? 'No matching rows' : 'No DMS rows yet'}</p>
                      <p className="mt-0.5 text-label text-muted">
                        {canEdit ? 'Use “Add row” or “Bulk upload” to add the DMS figures.' : 'Try another month or reset the filters.'}
                      </p>
                    </td>
                  </tr>
                ) : (
                  items.map((r, i) => (
                    <tr key={r.dmsId} className="group/row transition-colors hover:bg-brand-50/50">
                      <td className="text-center text-muted tabular-nums">{(page - 1) * limit + i + 1}</td>
                      <td className={`${TD} text-center font-mono font-semibold text-ink`}>
                        <button
                          type="button"
                          className="hover:text-brand-700 hover:underline"
                          title="Monthly summary"
                          onClick={() => update({ view: 'summary', atm: r.atmId, month: r.reportMonth })}
                        >
                          {r.atmId}
                        </button>
                      </td>
                      <td className={`${TD} text-center whitespace-nowrap`}>{ddmmyyyy(r.transDate)}</td>
                      {MONEY.slice(0, 5)
                        .filter(show)
                        .map((k) => (
                          <td
                            key={k}
                            className={`${TD} ${r[k] < 0 ? 'text-danger-700' : ''} ${r[k] === null ? 'text-subtle' : ''}`}
                            title={r[k] === null ? EXCLUDED_HINT : undefined}
                          >
                            {r[k] === null ? 'n/a' : rupee(r[k])}
                          </td>
                        ))}
                      <td className={`${TD} text-center whitespace-nowrap`}>{ddmmyyyy(r.indentIssuedDate) || '—'}</td>
                      {MONEY.slice(5).map((k) => (
                        <td key={k} className={TD}>
                          {rupee(r[k])}
                        </td>
                      ))}
                      <td className={`${TD} text-center`}>
                        <Button
                          variant="brand-outline"
                          size="sm"
                          icon="history"
                          aria-label={`History of ${r.atmId} ${r.transDate}`}
                          onClick={() => setHistory(r.dmsId)}
                        >
                          History
                        </Button>
                      </td>
                      {canEdit ? (
                        <td className={`${TD} text-center whitespace-nowrap ${PIN_ACTIONS.className}`}>
                          <span className="inline-flex gap-1">
                            <Button
                              variant="edit-outline"
                              size="sm"
                              icon="edit"
                              aria-label={`Edit ${r.atmId} ${r.transDate}`}
                              onClick={() => onEdit(r)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="danger-outline"
                              size="sm"
                              icon="trash"
                              aria-label={`Delete ${r.atmId} ${r.transDate}`}
                              onClick={() => setDeleting(r)}
                            >
                              Delete
                            </Button>
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </Table>
          </div>
        )}
        <div className="flex shrink-0 items-center border-t border-[#dfe5ee] px-4 py-2 text-label text-muted">
          <span>Every change is kept in the row history (who / when / from → to).</span>
        </div>
        {(data?.total ?? 0) > limit ? (
          <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      {deleting ? (
        <DeleteModal
          row={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null)
            reload()
          }}
        />
      ) : null}
      {history ? <HistoryModal id={history} onClose={() => setHistory(null)} /> : null}
    </>
  )
}

/** Monthly summary of one ATM: its daily rows for the report month, totals and the report e-mail status. */
function SummaryView({
  atm,
  month,
  months,
  update,
  tick,
  canEdit,
}: {
  atm: string
  month: string
  months: string[]
  update: Upd
  tick: number
  canEdit: boolean
}) {
  const toast = useToast()
  const [draft, setDraft] = useState(atm)
  useEffect(() => setDraft(atm), [atm])
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!atm) return setData(null)
    let live = true
    setData(null)
    get<Summary>('/dms/summary', { atmId: atm, month })
      .then((r) => live && (setData(r), setError(null)))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [atm, month, tick, n])
  const send = async () => {
    setBusy(true)
    try {
      const r = await apiCall(
        () => post<{ results: { status: string; to: string[] }[] }>('/dms/mail/send', { month, atmId: atm }),
        'Could not send the report',
      )
      const x = r.results[0]
      if (x?.status === 'Failed') toast.error('Report not sent', 'The franchise has no contact e-mail in the franchise mapping.')
      else toast.success('Franchisee ATM Report queued', `To ${x?.to.join(', ')}`)
      setN((v) => v + 1)
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }
  const t = data?.totals
  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&>*:not(form)]:mx-4 [&>*:last-child]:mb-4`}>
      <ListBar
        className="mb-3"
        onSubmit={() => update({ atm: draft.trim().toUpperCase() })}
        summary={
          data?.mail ? (
            <span className="flex items-center gap-2 text-label">
              Report e-mail <StatusBadge value={data.mail.status} />
              {data.mail.sentAt ? `${new Date(data.mail.sentAt).toLocaleString('en-IN')} by ${data.mail.sentByName}` : ''}
            </span>
          ) : null
        }
        view={
          <>
            <Input value={draft} onChange={onSelect(setDraft)} placeholder="ATM ID" aria-label="ATM ID" className="w-40" />
            <Select value={month} onChange={onSelect((m) => update({ month: m }))} aria-label="Report month" className="w-44! shrink-0">
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          </>
        }
      >
        <Button icon="eye" type="submit" variant="secondary" size="sm">
          Show
        </Button>
        {canEdit && data?.rows.length ? (
          <Button variant="secondary" size="sm" icon="send" loading={busy} onClick={() => void send()}>
            {data.mail ? 'Resend report' : 'Send report'}
          </Button>
        ) : null}
      </ListBar>
      {!atm ? (
        <p className="py-12 text-center text-muted">Enter an ATM ID and pick the month to see its daily DMS rows and totals.</p>
      ) : error && !data ? (
        <ErrorState message={error} onRetry={() => setN((v) => v + 1)} />
      ) : !data ? (
        <div className="py-12 text-center">
          <Spinner size={20} />
        </div>
      ) : (
        <>
          <p className="mb-2 text-body text-ink-soft">
            <b className="font-mono text-ink">{data.atmId}</b> · {data.franchiseName} ({data.frId}) · {data.siteType}
            {data.machine ? ` · ${data.machine}` : ''} · report month <b>{monthLabel(data.month)}</b>
            {data.machine === 'CRM' ? <span className="ml-2 text-label text-muted">({EXCLUDED_HINT})</span> : null}
            <span className="ml-2 text-label text-muted">E-mail subject: {data.subject}</span>
          </p>
          <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto rounded-[10px] border border-[#dfe5ee]">
            <Table minWidth={1150} className="pin-id">
              <thead className="sticky top-0 z-10">
                <tr>
                  {colsOf(data.machine).map((c) => (
                    <th key={c.key} className={TH}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.length ? (
                  data.rows.map((r) => (
                    <tr key={r.dmsId}>
                      <td className={`${TD} text-center font-mono`}>{r.atmId}</td>
                      <td className={`${TD} text-center`}>{ddmmyyyy(r.transDate)}</td>
                      {MONEY.slice(0, 5)
                        .filter(shown(data.machine))
                        .map((k) => (
                          <td key={k} className={`${TD} ${r[k] < 0 ? 'text-danger-700' : ''}`}>
                            {rupee(r[k])}
                          </td>
                        ))}
                      <td className={`${TD} text-center`}>{ddmmyyyy(r.indentIssuedDate) || '—'}</td>
                      {MONEY.slice(5).map((k) => (
                        <td key={k} className={TD}>
                          {rupee(r[k])}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={colsOf(data.machine).length} className="py-10 text-center text-muted">
                      No DMS rows for {data.atmId} in {monthLabel(data.month)}.
                    </td>
                  </tr>
                )}
              </tbody>
              {data.rows.length && t ? (
                <tfoot>
                  <tr className="bg-brand-50 font-semibold text-ink">
                    <td className={`${TD} text-center`} colSpan={2}>
                      Total ({t.days} day{t.days === 1 ? '' : 's'})
                    </td>
                    {MONEY.slice(0, 5)
                      .filter(shown(data.machine))
                      .map((k) => (
                        <td key={k} className={TD}>
                          {rupee(t[k])}
                        </td>
                      ))}
                    <td className={TD} />
                    {MONEY.slice(5).map((k) => (
                      <td key={k} className={TD} title={k === 'cashBalancePaise' ? 'Balance on the last Trans Date' : undefined}>
                        {rupee(t[k])}
                      </td>
                    ))}
                  </tr>
                </tfoot>
              ) : null}
            </Table>
          </div>
          <p className="mt-2 text-label text-muted">
            Totals: movement columns summed; Cash Balance = the balance on the last Trans Date of the month.
          </p>
        </>
      )}
    </Card>
  )
}

/** "Send Franchisee ATM Report": per-ATM e-mail status of a report month; send one, or all FFM ATMs with data. */
function MailView({
  month,
  months,
  update,
  tick,
  canEdit,
}: {
  month: string
  months: string[]
  update: Upd
  tick: number
  canEdit: boolean
}) {
  const toast = useToast()
  const [items, setItems] = useState<MailItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [n, setN] = useState(0)
  useEffect(() => {
    let live = true
    setItems(null)
    get<{ items: MailItem[] }>('/dms/mail', { month })
      .then((r) => live && (setItems(r.items), setError(null)))
      .catch((e: Error) => live && setError(e.message))
    return () => {
      live = false
    }
  }, [month, tick, n])
  const send = async (atmId?: string) => {
    setBusy(atmId ?? '*')
    try {
      const r = await apiCall(
        () => post<{ sent: number; failed: number }>('/dms/mail/send', { month, ...(atmId ? { atmId } : {}) }),
        'Could not send the report',
      )
      if (r.failed)
        toast.error(`${r.sent} report(s) queued, ${r.failed} failed`, 'A franchise without a contact e-mail cannot receive the report.')
      else toast.success(`${r.sent} Franchisee ATM Report${r.sent === 1 ? '' : 's'} queued`)
      setN((v) => v + 1)
    } catch {
      /* toast shown */
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&>*:not(:first-child)]:mx-4 [&>*:last-child]:mb-4`}>
      <ListBar
        className="mb-3"
        title="FFMODEL – Franchisee ATM Report"
        view={
          <Select value={month} onChange={onSelect((m) => update({ month: m }))} aria-label="Report month" className="w-44! shrink-0">
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </Select>
        }
      >
        {canEdit ? (
          <Button
            variant="secondary"
            size="sm"
            icon="send"
            loading={busy === '*'}
            disabled={!items?.length || !!busy}
            onClick={() => void send()}
          >
            Send to all FFM ATMs with data
          </Button>
        ) : null}
      </ListBar>
      <p className="mb-2 text-label text-muted">
        To = the franchise contact e-mail (franchise mapping). The e-mail lists the month's daily rows (Summary table) and the note on whom
        to contact.
      </p>
      {error && !items ? (
        <ErrorState message={error} onRetry={() => setN((v) => v + 1)} />
      ) : !items ? (
        <div className="py-12 text-center">
          <Spinner size={20} />
        </div>
      ) : !items.length ? (
        <p className="py-12 text-center text-muted">No Full Funding (FFM) ATM has DMS rows for {monthLabel(month)}.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line">
          <Table>
            <thead className="sticky top-0">
              <tr>
                {['ATM ID', 'Franchise', 'To', 'Rows', 'Status', 'Sent', 'Actions'].map((h) => (
                  <th key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((x) => (
                <tr key={x.atmId}>
                  <td className="font-mono font-semibold">
                    <button
                      type="button"
                      className="hover:text-brand-700 hover:underline"
                      onClick={() => update({ view: 'summary', atm: x.atmId, month })}
                    >
                      {x.atmId}
                    </button>
                  </td>
                  <td>
                    {x.franchiseName || '—'} <span className="text-label text-muted">{x.frId}</span>
                  </td>
                  <td className="text-body">{x.email || <span className="text-danger-700">No contact e-mail</span>}</td>
                  <td className="tabular-nums">{x.rows}</td>
                  <td>
                    <StatusBadge value={x.status} />
                    {x.error ? <span className="ml-1 text-label text-danger-700">{x.error}</span> : null}
                  </td>
                  <td className="text-label text-muted">
                    {x.sentAt
                      ? `${new Date(x.sentAt).toLocaleString('en-IN')} · ${x.sentByName}${x.attempts > 1 ? ` · ${x.attempts} sends` : ''}`
                      : '—'}
                  </td>
                  <td className="text-right">
                    {canEdit && x.rows ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="send"
                        loading={busy === x.atmId}
                        disabled={!!busy}
                        onClick={() => void send(x.atmId)}
                      >
                        {x.status === 'Not sent' ? 'Send' : 'Resend'}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}

/** Add / edit one row (amounts in ₹; Customer Dispute and Recon Switch Issue may be negative). */
function RowModal({ row, onClose, onSaved }: { row?: DmsRow; onClose: () => void; onSaved: () => void }) {
  const toast = useToast()
  const [atm, setAtm] = useState(row?.atmId ?? '')
  const [date, setDate] = useState(row?.transDate ?? '')
  const [issued, setIssued] = useState(row?.indentIssuedDate ?? '')
  const [f, setF] = useState<Record<MoneyKey, string>>(
    () => Object.fromEntries(MONEY.map((k) => [k, row && row[k] !== null ? String(row[k] / 100) : ''])) as Record<MoneyKey, string>,
  )
  const [busy, setBusy] = useState(false)
  const bad = MONEY.filter((k) => f[k].trim() !== '' && (Number.isNaN(Number(f[k])) || (!SIGNED.includes(k) && Number(f[k]) < 0)))
  const submit = async () => {
    if (!row && !atm.trim()) return toast.error('Enter the ATM ID')
    if (!row && !date) return toast.error('Pick the Trans Date')
    if (bad.length) return toast.error(`Check ${bad.map((k) => LABEL[k]).join(', ')}`)
    // a CRM row's excluded (Deposit TXN) amount is not shown, so it is not sent either (the stored value stays)
    const money = Object.fromEntries(MONEY.filter((k) => !(row && row[k] === null)).map((k) => [k, Math.round(Number(f[k] || 0) * 100)]))
    setBusy(true)
    try {
      if (row)
        await apiCall(
          () => patch(`/dms/${encodeURIComponent(row.dmsId)}`, { ...money, indentIssuedDate: issued }),
          'Could not save the row',
        )
      else
        await apiCall(
          () => post('/dms', { atmId: atm.trim().toUpperCase(), transDate: date, indentIssuedDate: issued, ...money }),
          'Could not add the row',
        )
      toast.success(row ? 'DMS row updated' : 'DMS row added')
      onSaved()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="lg"
      title={row ? `Edit DMS row · ${row.atmId} · ${ddmmyyyy(row.transDate)}` : 'Add DMS row'}
      description="One row per ATM and Trans Date. Amounts in ₹. Every change is kept in the row history."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void submit()}>
            {row ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="ATMID" required hint={row ? undefined : 'Must exist in the Site Master'}>
          <Input value={atm} disabled={!!row} onChange={onSelect((v) => setAtm(v.toUpperCase()))} placeholder="e.g. MPB01434" />
        </Field>
        <Field label="Trans Date" required>
          <Input type="date" value={date} disabled={!!row} onChange={onSelect(setDate)} />
        </Field>
        <Field label="Indent Issued Date">
          <Input type="date" value={issued} onChange={onSelect(setIssued)} />
        </Field>
        {MONEY.filter((k) => !(row && row[k] === null)).map((k) => (
          <Field
            key={k}
            label={`${LABEL[k]} (₹)`}
            hint={SIGNED.includes(k) ? 'May be negative' : EXCLUDED.CRM.includes(k) ? 'Not used for CRM machines' : undefined}
            error={bad.includes(k) ? (SIGNED.includes(k) ? 'Enter an amount' : 'Enter an amount ≥ 0') : undefined}
          >
            <Input type="number" step="0.01" value={f[k]} placeholder="0" onChange={onSelect((v) => setF((p) => ({ ...p, [k]: v })))} />
          </Field>
        ))}
      </div>
    </Modal>
  )
}

function DeleteModal({ row, onClose, onDone }: { row: DmsRow; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (reason.trim().length < 3) return toast.error('Give a reason (min 3 characters)')
    setBusy(true)
    try {
      await apiCall(() => del(`/dms/${encodeURIComponent(row.dmsId)}`, { reason: reason.trim() }), 'Could not delete the row')
      toast.success('DMS row deleted')
      onDone()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title={`Delete ${row.atmId} · ${ddmmyyyy(row.transDate)}?`}
      description="The row leaves the database and reports; it stays in the audit trail with your reason."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="trash" variant="danger" loading={busy} onClick={() => void go()}>
            Delete
          </Button>
        </>
      }
    >
      <Field label="Reason" required>
        <Textarea
          rows={3}
          maxLength={500}
          value={reason}
          onChange={onSelect(setReason)}
          placeholder="e.g. Uploaded against the wrong ATM"
        />
      </Field>
    </Modal>
  )
}

function HistoryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [r, setR] = useState<DmsRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    get<DmsRow>(`/dms/${encodeURIComponent(id)}`)
      .then(setR)
      .catch((e: Error) => setError(e.message))
  }, [id])
  return (
    <Modal open size="lg" title={r ? `History · ${r.atmId} · ${ddmmyyyy(r.transDate)}` : 'History'} onClose={onClose}>
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !r ? (
        <Spinner size={18} />
      ) : (
        <Timeline
          oldestFirst
          items={(r.history ?? []).map((h) => ({
            at: h.at,
            by: h.by,
            text: h.text,
            detail: h.diff?.length
              ? h.diff.map((d) => `${LABEL[d.field] ?? d.field}: ${histValue(d.field, d.from)} → ${histValue(d.field, d.to)}`).join('\n')
              : null,
          }))}
        />
      )}
    </Modal>
  )
}

type PreviewRow = { line: number; atmId: string; transDate: string; action: 'Create' | 'Update' | null; errors: string[] } & Record<
  string,
  unknown
>
type UploadRes = {
  summary: {
    total: number
    valid: number
    invalid: number
    create: number
    update: number
    created?: number
    updated?: number
    unchanged?: number
  }
  rows: PreviewRow[]
}

/** Bulk upload: template → pick the file → preview (row errors) → commit (upsert on ATM + Trans Date; error rows skipped). */
function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<UploadRes | null>(null)
  const [busy, setBusy] = useState(false)
  const send = async (dryRun: boolean) => {
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    setBusy(true)
    try {
      const r = await apiCall(
        () => api<UploadRes>('/dms/upload', { method: 'POST', form, query: dryRun ? { dryRun: 'true' } : undefined }),
        dryRun ? 'Could not read the file' : 'Upload failed',
      )
      if (dryRun) setPreview(r)
      else {
        toast.success(
          'DMS rows uploaded',
          `${r.summary.created ?? 0} added · ${r.summary.updated ?? 0} updated · ${r.summary.unchanged ?? 0} unchanged${r.summary.invalid ? ` · ${r.summary.invalid} skipped` : ''}`,
        )
        onDone()
      }
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }
  const tpl = (format: 'csv' | 'xlsx') =>
    downloadAuthed(`/dms/template?format=${format}`, `dms-upload-template.${format}`).catch((e: Error) => toast.error(e.message))
  const s = preview?.summary
  const errors = preview?.rows.filter((r) => r.errors.length) ?? []
  return (
    <Modal
      open
      size="xl"
      title="Bulk upload DMS rows"
      description="Excel or CSV with the template headers (ATMID … Cash Balance as On 11:00 PM; “Indent Withdrawan” is accepted). Dates yyyy-mm-dd or dd-mm-yyyy. Rows upsert on ATM + Trans Date."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          {preview ? (
            <Button icon="file" loading={busy} disabled={!s?.valid} onClick={() => void send(false)}>
              Upload {s?.valid ?? 0} valid row{s?.valid === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button icon="eye" loading={busy} disabled={!file} onClick={() => void send(true)}>
              Preview
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-body">
          <span className="text-ink-soft">Template:</span>
          <Button size="sm" variant="secondary" icon="download" onClick={() => void tpl('xlsx')}>
            Excel
          </Button>
          <Button size="sm" variant="secondary" icon="download" onClick={() => void tpl('csv')}>
            CSV
          </Button>
        </div>
        <FileDrop
          label={file ? file.name : 'Choose or drop the Excel / CSV file'}
          hint=".xlsx or .csv"
          busy={busy}
          onFiles={([f]) => {
            setFile(f)
            setPreview(null)
          }}
        />
        {s ? (
          <>
            <Alert tone={s.invalid ? 'warning' : 'success'}>
              {s.total} row(s): {s.valid} valid ({s.create} new, {s.update} update existing), {s.invalid} with errors
              {s.invalid ? ' — these are skipped' : ''}.
            </Alert>
            {errors.length ? (
              <div className="max-h-64 overflow-auto rounded-lg border border-line">
                <Table>
                  <thead className="sticky top-0">
                    <tr>
                      <th>Line</th>
                      <th>ATMID</th>
                      <th>Trans Date</th>
                      <th>Errors</th>
                    </tr>
                  </thead>
                  <tbody>
                    {errors.map((r) => (
                      <tr key={r.line}>
                        <td className="tabular-nums">{r.line}</td>
                        <td className="font-mono">{r.atmId || '—'}</td>
                        <td>{fmtDay(r.transDate)}</td>
                        <td className="text-danger-700">{r.errors.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  )
}
