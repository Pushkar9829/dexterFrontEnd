// DMS Database (`/operations/dms`, client UAT 16.12.2026 "DMS database – Operation only in admin & Super admin editable").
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
import { opsCan, opsMeIntelLoader } from '@/pages/operations/intel/opsData'
import { CRISP_CARD, CRISP_SCOPE, PIN_ACTIONS, Alert, Badge, Button, Card, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Spinner, StatCard, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { FilterField, FiltersButton } from '../../setup/workflow/shared'
import { DropZone, NoAccess, onSelect, todayIso } from '../shared'

const MONEY = ['dispensePaise', 'icdPaise', 'reconSwitchPaise', 'disputePaise', 'refundPaise', 'indentIssuedPaise', 'indentWithdrawnPaise', 'cashBalancePaise'] as const
type MoneyKey = (typeof MONEY)[number]
const SIGNED: MoneyKey[] = ['disputePaise', 'reconSwitchPaise']
type Hist = { at: string; by: string; text: string; diff?: { field: string; from: unknown; to: unknown }[] }
/** CRM rows come with the excluded (Deposit TXN) amounts as null (17.12.2026). */
type DmsRow = { dmsId: string; atmId: string; siteId?: string; frId?: string; machine?: Machine; transDate: string; reportMonth: string; indentIssuedDate: string; source?: string; updatedByName?: string; createdByName?: string; history?: Hist[] } & Record<MoneyKey, number>
type Totals = Partial<Record<MoneyKey, number | null>> & { atms?: number; rows?: number; days?: number }
type ListRes = { items: DmsRow[]; total: number; totals: Totals; byType?: Record<string, Partial<Record<Machine, number>>> }
type MailItem = { atmId: string; frId: string; franchiseName: string; siteType: string; email: string; rows: number; status: string; sentAt: string | null; sentByName: string; attempts: number; error: string }
type Summary = { atmId: string; siteId: string; frId: string; franchiseName: string; siteType: string; machine?: Machine; month: string; monthLabel: string; rows: DmsRow[]; totals: Totals; subject: string; mail: (Omit<MailItem, 'rows'> & { rows: number }) | null }

/** Columns in the client's order (key → label); money keys are paise. */
const COLS: { key: 'atmId' | 'transDate' | 'indentIssuedDate' | MoneyKey; label: string }[] = [
  { key: 'atmId', label: 'ATMID' }, { key: 'transDate', label: 'Trans Date' }, { key: 'dispensePaise', label: 'Actual ATM Dispense' }, { key: 'icdPaise', label: 'Customer Deposit (ICD)' },
  { key: 'reconSwitchPaise', label: 'Recon Switch Issue' }, { key: 'disputePaise', label: 'Customer Dispute' }, { key: 'refundPaise', label: 'Refund Amount' }, { key: 'indentIssuedDate', label: 'Indent Issued Date' },
  { key: 'indentIssuedPaise', label: 'Indent Issued' }, { key: 'indentWithdrawnPaise', label: 'Indent Withdrawn' }, { key: 'cashBalancePaise', label: 'Cash Balance as On 11:00 PM' },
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
const rupee = (p: number | null | undefined) => {
  if (p == null) return '—'
  const n = p / 100
  return `${n < 0 ? '−' : ''}₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}
const ddmmyyyy = (iso?: string) => (iso ? iso.split('-').reverse().join('-') : '')
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const monthLabel = (m: string) => (m ? `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ''} ${m.slice(0, 4)}` : '')
const shiftMonth = (m: string, d: number) => {
  const x = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + d, 1))
  return x.toISOString().slice(0, 7)
}
const MAIL_TONE: Record<string, string> = { Sent: 'success', Pending: 'warning', Failed: 'danger', 'Not sent': 'neutral' }
const TH = 'border-b border-[#dfe5ee] bg-[#f4f6fa] px-2.5 py-2 text-center text-[11px] font-bold tracking-wider whitespace-nowrap text-ink-soft uppercase'
const TD = 'border-r border-line px-2.5 py-1.5 text-right tabular-nums last:border-r-0'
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
    get<{ months: string[] }>('/dms/options').then((r) => setMonths(r.months)).catch(() => undefined)
  }, [tick, canView])

  if (!canView) return <NoAccess what="the DMS Database" />
  const monthChoices = [...new Set([...months, todayIso().slice(0, 7), shiftMonth(todayIso().slice(0, 7), -1)])].sort().reverse()
  const tab = (v: string, label: string, icon: string) => (
    <button
      type="button"
      aria-pressed={view === v}
      onClick={() => update({ view: v === 'list' ? '' : v })}
      className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-[12.5px] font-semibold transition-colors ${view === v ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-soft hover:text-ink'}`}
    >
      <Icon name={icon} size={14} /> {label}
    </button>
  )

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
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
      <p className="-mt-3 text-[13px] text-muted">
        Daily DMS figures per ATM (11:00 PM cut-off): dispense, customer deposit (ICD), recon switch issues, disputes, refunds, indents and cash balance.{' '}
        {canEdit ? 'You can add, edit, delete and upload rows.' : 'View only — Super Admin / Admin maintain this database.'}
      </p>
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
            <ListView values={values} page={page} update={update} months={monthChoices} tick={tick} reload={reload} canEdit={canEdit} canExport={canExport} onEdit={setEditing} />
          ) : view === 'summary' ? (
            <SummaryView atm={values.atm} month={values.month || monthChoices[0]!} months={monthChoices} update={update} tick={tick} canEdit={canEdit} />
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

function ListView({ values, page, update, months, tick, reload, canEdit, canExport, onEdit }: { values: Vals; page: number; update: Upd; months: string[]; tick: number; reload: () => void; canEdit: boolean; canExport: boolean; onEdit: (r: DmsRow) => void }) {
  const toast = useToast()
  const [limit, setLimit] = usePageSize(25)
  const [draft, setDraft] = useState(values.q)
  const [atmDraft, setAtmDraft] = useState(values.atm)
  useEffect(() => setDraft(values.q), [values.q])
  useEffect(() => setAtmDraft(values.atm), [values.atm])
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [deleting, setDeleting] = useState<DmsRow | null>(null)
  const [history, setHistory] = useState<string | null>(null)
  const query = useMemo(
    () => ({ q: values.q, atmId: values.atm, month: values.month, from: values.from, to: values.to, funding: values.funding, machine: values.machine, sort: values.sort, page, limit }),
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
    const qs = new URLSearchParams(Object.entries({ ...query, format, page: '', limit: '' }).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)]))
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
  const cols = LIST_COLS.length + (canEdit ? 1 : 0) + 1
  const count = (ty: string, m?: Machine) => {
    const x = data?.byType?.[ty]
    return x ? (m ? x[m] ?? 0 : (x.CRM ?? 0) + (x.ATM ?? 0)) : 0
  }
  const seg = (funding: string, machine: string, label: string, n?: number) => {
    const on = values.funding === funding && values.machine === machine
    return (
      <button
        key={`${funding}-${machine}`}
        type="button"
        aria-pressed={on}
        onClick={() => update({ funding, machine })}
        className={`inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1 text-[12.5px] font-semibold whitespace-nowrap transition-colors ${on ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-soft hover:text-ink'}`}
      >
        {label}
        {n !== undefined && data?.byType && !(values.funding || values.machine) ? <span className={`rounded-md px-1.5 text-[11px] ${on ? 'bg-brand-50' : 'bg-white/70 text-muted'}`}>{n}</span> : null}
      </button>
    )
  }

  return (
    <>
      <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Rows" value={data?.total} icon="database" tone="brand" loading={!data} hint={t ? `${t.atms ?? 0} ATM(s)` : undefined} />
        <StatCard label="Actual ATM Dispense" value={t ? rupee(t.dispensePaise) : undefined} icon="trendingUp" tone="info" loading={!data} />
        <StatCard
          label="Customer Deposit (ICD)"
          value={crmOnly ? 'Excluded' : t ? rupee(t.icdPaise) : undefined}
          icon="wallet"
          tone="success"
          loading={!data && !crmOnly}
          hint={crmOnly ? EXCLUDED_HINT : values.machine === 'ATM' ? undefined : 'CRM rows not counted'}
        />
        <StatCard label="Indent Issued / Withdrawn" value={t ? `${rupee(t.indentIssuedPaise)} / ${rupee(t.indentWithdrawnPaise)}` : undefined} icon="arrowLeftRight" tone="warning" loading={!data} />
      </div>
      {/* DMS structure (17.12.2026): type FFM / SF × machine CRM / ATM */}
      <div className="no-hscrollbar flex shrink-0 items-center gap-0.5 self-start overflow-x-auto rounded-[10px] border border-line bg-[#e6ebf2] p-[3px]" role="group" aria-label="DMS type and machine">
        {seg('', '', 'All')}
        {DMS_TYPES.map((ty) => (
          <span key={ty.key} className="flex items-center gap-0.5 border-l border-[#cdd5e1] pl-0.5" title={`${ty.key} — ${ty.label}`}>
            {seg(ty.key, '', ty.key, count(ty.key))}
            {MACHINES.map((m) => seg(ty.key, m, `${ty.key} · ${m}`, count(ty.key, m)))}
          </span>
        ))}
        {crmOnly ? <span className="ml-auto px-2 text-[12px] text-muted">{EXCLUDED_HINT}.</span> : null}
      </div>
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <form
          className="flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4"
          onSubmit={(e) => {
            e.preventDefault()
            update({ q: draft.trim(), atm: atmDraft.trim().toUpperCase() })
          }}
        >
          <p className="flex shrink-0 items-center gap-1.5 text-[13px] whitespace-nowrap text-muted">
            <span className="font-semibold text-ink tabular-nums">{(data?.total ?? 0).toLocaleString('en-IN')}</span> rows
            {loading ? <Spinner size={14} /> : null}
          </p>
          <span className="flex-1" />
          <Select value={values.month} onChange={onSelect((month) => update({ month }))} aria-label="Report month" className="w-40! shrink-0" title="Month = report month: a Trans Date runs 11:00 PM → 11:00 PM, so the last day of the previous month belongs to this month's report.">
            <option value="">All months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </Select>
          <Input value={atmDraft} onChange={onSelect(setAtmDraft)} placeholder="ATM ID" aria-label="ATM ID" className="w-28! shrink-0" />
          <SearchInput className="w-60 min-w-40 shrink" value={draft} onChange={setDraft} placeholder="Search ATM, site, franchise, date…" aria-label="Search" />
          <Button type="submit" variant="secondary" size="sm" icon="filter" className="shrink-0">
            Apply
          </Button>
          <FiltersButton
            count={[values.from, values.to, values.funding, values.machine].filter(Boolean).length}
            onReset={() => {
              setDraft('')
              setAtmDraft('')
              update({ q: '', atm: '', month: '', from: '', to: '', funding: '', machine: '' })
            }}
          >
            <FilterField label="Trans Date">
              <span className="flex items-center gap-1.5 text-xs text-muted">
                <Input type="date" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="Trans Date from" title="Trans Date from" className="min-w-0 flex-1" />
                –
                <Input type="date" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="Trans Date to" title="Trans Date to" className="min-w-0 flex-1" />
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
              <Button variant="secondary" size="sm" icon="download" className="shrink-0" disabled={!data?.total} onClick={() => void exportAs('xlsx')}>
                Export Excel
              </Button>
              <Button variant="secondary" size="sm" icon="download" className="shrink-0" disabled={!data?.total} onClick={() => void exportAs('csv')}>
                Export CSV
              </Button>
            </>
          ) : null}
        </form>
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[1250px] border-collapse text-[12.5px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  {LIST_COLS.map((c) => (
                    <th key={c.key} className={TH} aria-sort={sortKey === c.key ? (values.sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                      <button type="button" onClick={() => toggleSort(c.key)} className="inline-flex items-center gap-1 uppercase hover:text-brand-700">
                        {c.label}
                        <Icon name={sortKey === c.key ? 'chevronDown' : 'chevronsUpDown'} size={11} className={sortKey === c.key && !values.sort.startsWith('-') ? 'rotate-180' : ''} />
                      </button>
                    </th>
                  ))}
                  <th className={TH}>History</th>
                  {canEdit ? <th className={`${TH} sticky ${PIN_ACTIONS.headerClassName}`}>Actions</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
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
                      <p className="mt-0.5 text-[12px] text-muted">{canEdit ? 'Use “Add row” or “Bulk upload” to add the DMS figures.' : 'Try another month or reset the filters.'}</p>
                    </td>
                  </tr>
                ) : (
                  items.map((r, i) => (
                    <tr key={r.dmsId} className={`transition-colors hover:bg-brand-50/50 ${i % 2 ? 'bg-canvas' : 'bg-paper'}`}>
                      <td className={`${TD} text-center font-mono font-semibold text-ink`}>
                        <button type="button" className="hover:text-brand-700 hover:underline" title="Monthly summary" onClick={() => update({ view: 'summary', atm: r.atmId, month: r.reportMonth })}>
                          {r.atmId}
                        </button>
                      </td>
                      <td className={`${TD} text-center whitespace-nowrap`}>{ddmmyyyy(r.transDate)}</td>
                      {MONEY.slice(0, 5)
                        .filter(show)
                        .map((k) => (
                          <td key={k} className={`${TD} ${r[k] < 0 ? 'text-danger-700' : ''} ${r[k] === null ? 'text-subtle' : ''}`} title={r[k] === null ? EXCLUDED_HINT : undefined}>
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
                        <Button variant="secondary" size="sm" icon="history" aria-label={`History of ${r.atmId} ${r.transDate}`} onClick={() => setHistory(r.dmsId)}>
                          History
                        </Button>
                      </td>
                      {canEdit ? (
                        <td className={`${TD} text-center whitespace-nowrap ${PIN_ACTIONS.className}`}>
                          <span className="inline-flex gap-1">
                            <Button variant="secondary" size="sm" icon="edit" aria-label={`Edit ${r.atmId} ${r.transDate}`} onClick={() => onEdit(r)}>
                              Edit
                            </Button>
                            <Button variant="danger-outline" size="sm" icon="trash" aria-label={`Delete ${r.atmId} ${r.transDate}`} onClick={() => setDeleting(r)}>
                              Delete
                            </Button>
                          </span>
                        </td>
                      ) : null}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex shrink-0 items-center border-t border-[#dfe5ee] px-4 py-2 text-[12px] text-muted">
          <span>Every change is kept in the row history (who / when / from → to).</span>
        </div>
        {(data?.total ?? 0) > limit ? <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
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
function SummaryView({ atm, month, months, update, tick, canEdit }: { atm: string; month: string; months: string[]; update: Upd; tick: number; canEdit: boolean }) {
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
      const r = await apiCall(() => post<{ results: { status: string; to: string[] }[] }>('/dms/mail/send', { month, atmId: atm }), 'Could not send the report')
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
      <form
        className="mb-3 flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4"
        onSubmit={(e) => {
          e.preventDefault()
          update({ atm: draft.trim().toUpperCase() })
        }}
      >
        <Input value={draft} onChange={onSelect(setDraft)} placeholder="ATM ID" aria-label="ATM ID" className="w-40" />
        <Select value={month} onChange={onSelect((m) => update({ month: m }))} aria-label="Report month" className="w-44">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        <Button type="submit" variant="secondary" size="sm">
          Show
        </Button>
        {data?.mail ? (
          <span className="ml-auto flex items-center gap-2 text-[12px] text-muted">
            Report e-mail <Badge tone={MAIL_TONE[data.mail.status] ?? 'neutral'} dot>{data.mail.status}</Badge>
            {data.mail.sentAt ? `${new Date(data.mail.sentAt).toLocaleString('en-IN')} by ${data.mail.sentByName}` : ''}
          </span>
        ) : null}
        {canEdit && data?.rows.length ? (
          <Button variant="secondary" size="sm" icon="send" loading={busy} className={data?.mail ? '' : 'ml-auto'} onClick={() => void send()}>
            {data.mail ? 'Resend report' : 'Send report'}
          </Button>
        ) : null}
      </form>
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
          <p className="mb-2 text-[13px] text-ink-soft">
            <b className="font-mono text-ink">{data.atmId}</b> · {data.franchiseName} ({data.frId}) · {data.siteType}
            {data.machine ? ` · ${data.machine}` : ''} · report month <b>{monthLabel(data.month)}</b>
            {data.machine === 'CRM' ? <span className="ml-2 text-[12px] text-muted">({EXCLUDED_HINT})</span> : null}
            <span className="ml-2 text-[12px] text-muted">E-mail subject: {data.subject}</span>
          </p>
          <div className="scrollbar-thin no-hscrollbar min-h-0 flex-1 overflow-auto rounded-[10px] border border-[#dfe5ee]">
            <table className="w-full min-w-[1150px] border-collapse text-[12.5px]">
              <thead className="sticky top-0 z-10">
                <tr>
                  {colsOf(data.machine).map((c) => (
                    <th key={c.key} className={TH}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.rows.length ? (
                  data.rows.map((r) => (
                    <tr key={r.dmsId}>
                      <td className={`${TD} text-center font-mono`}>{r.atmId}</td>
                      <td className={`${TD} text-center`}>{ddmmyyyy(r.transDate)}</td>
                      {MONEY.slice(0, 5).filter(shown(data.machine)).map((k) => (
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
                    {MONEY.slice(0, 5).filter(shown(data.machine)).map((k) => (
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
            </table>
          </div>
          <p className="mt-2 text-[11.5px] text-muted">Totals: movement columns summed; Cash Balance = the balance on the last Trans Date of the month.</p>
        </>
      )}
    </Card>
  )
}

/** "Send Franchisee ATM Report": per-ATM e-mail status of a report month; send one, or all FFM ATMs with data. */
function MailView({ month, months, update, tick, canEdit }: { month: string; months: string[]; update: Upd; tick: number; canEdit: boolean }) {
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
      const r = await apiCall(() => post<{ sent: number; failed: number }>('/dms/mail/send', { month, ...(atmId ? { atmId } : {}) }), 'Could not send the report')
      if (r.failed) toast.error(`${r.sent} report(s) queued, ${r.failed} failed`, 'A franchise without a contact e-mail cannot receive the report.')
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
      <div className="mb-3 flex min-w-0 shrink-0 items-center gap-2 border-b border-[#dfe5ee] px-3 py-2.5 sm:px-4">
        <h2 className="shrink-0 text-[13px] font-semibold whitespace-nowrap text-ink">FFMODEL – Franchisee ATM Report</h2>
        <span className="flex-1" />
        <Select value={month} onChange={onSelect((m) => update({ month: m }))} aria-label="Report month" className="w-44! shrink-0">
          {months.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </Select>
        {canEdit ? (
          <Button variant="secondary" size="sm" icon="send" loading={busy === '*'} disabled={!items?.length || !!busy} onClick={() => void send()}>
            Send to all FFM ATMs with data
          </Button>
        ) : null}
      </div>
      <p className="mb-2 text-[12px] text-muted">To = the franchise contact e-mail (franchise mapping). The e-mail lists the month's daily rows (Summary table) and the note on whom to contact.</p>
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
          <table className="w-full border-collapse text-[13px]">
            <thead className="sticky top-0 bg-sunken text-left text-[12px] text-ink-soft">
              <tr>
                {['ATM ID', 'Franchise', 'To', 'Rows', 'Status', 'Sent', 'Actions'].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((x) => (
                <tr key={x.atmId}>
                  <td className="px-3 py-2 font-mono font-semibold">
                    <button type="button" className="hover:text-brand-700 hover:underline" onClick={() => update({ view: 'summary', atm: x.atmId, month })}>
                      {x.atmId}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    {x.franchiseName || '—'} <span className="text-[12px] text-muted">{x.frId}</span>
                  </td>
                  <td className="px-3 py-2 text-[12.5px]">{x.email || <span className="text-danger-700">No contact e-mail</span>}</td>
                  <td className="px-3 py-2 tabular-nums">{x.rows}</td>
                  <td className="px-3 py-2">
                    <Badge tone={MAIL_TONE[x.status] ?? 'neutral'} dot>
                      {x.status}
                    </Badge>
                    {x.error ? <span className="ml-1 text-[11.5px] text-danger-700">{x.error}</span> : null}
                  </td>
                  <td className="px-3 py-2 text-[12px] text-muted">{x.sentAt ? `${new Date(x.sentAt).toLocaleString('en-IN')} · ${x.sentByName}${x.attempts > 1 ? ` · ${x.attempts} sends` : ''}` : '—'}</td>
                  <td className="px-3 py-2 text-right">
                    {canEdit && x.rows ? (
                      <Button size="sm" variant="secondary" icon="send" loading={busy === x.atmId} disabled={!!busy} onClick={() => void send(x.atmId)}>
                        {x.status === 'Not sent' ? 'Send' : 'Resend'}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
  const [f, setF] = useState<Record<MoneyKey, string>>(() => Object.fromEntries(MONEY.map((k) => [k, row && row[k] !== null ? String(row[k] / 100) : ''])) as Record<MoneyKey, string>)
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
      if (row) await apiCall(() => patch(`/dms/${encodeURIComponent(row.dmsId)}`, { ...money, indentIssuedDate: issued }), 'Could not save the row')
      else await apiCall(() => post('/dms', { atmId: atm.trim().toUpperCase(), transDate: date, indentIssuedDate: issued, ...money }), 'Could not add the row')
      toast.success(row ? 'DMS row updated' : 'DMS row added')
      onSaved()
    } catch {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      size="xl"
      title={row ? `Edit DMS row · ${row.atmId} · ${ddmmyyyy(row.transDate)}` : 'Add DMS row'}
      description="One row per ATM and Trans Date. Amounts in ₹. Every change is kept in the row history."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {row ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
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
          <Field key={k} label={`${LABEL[k]} (₹)`} hint={SIGNED.includes(k) ? 'May be negative' : EXCLUDED.CRM.includes(k) ? 'Not used for CRM machines' : undefined} error={bad.includes(k) ? (SIGNED.includes(k) ? 'Enter an amount' : 'Enter an amount ≥ 0') : undefined}>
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
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void go()}>
            Delete
          </Button>
        </>
      }
    >
      <Field label="Reason" required>
        <Textarea rows={3} maxLength={500} value={reason} onChange={onSelect(setReason)} placeholder="e.g. Uploaded against the wrong ATM" />
      </Field>
    </Modal>
  )
}

function HistoryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const [r, setR] = useState<DmsRow | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    get<DmsRow>(`/dms/${encodeURIComponent(id)}`).then(setR).catch((e: Error) => setError(e.message))
  }, [id])
  return (
    <Modal open size="lg" title={r ? `History · ${r.atmId} · ${ddmmyyyy(r.transDate)}` : 'History'} onClose={onClose}>
      {error ? (
        <Alert tone="error">{error}</Alert>
      ) : !r ? (
        <Spinner size={18} />
      ) : (
        <ol className="space-y-2.5">
          {[...(r.history ?? [])].reverse().map((h, i) => (
            <li key={i} className="rounded-lg border border-line p-2.5 text-[13px]">
              <div className="flex justify-between gap-2 text-[12px] text-muted">
                <span className="font-semibold text-ink">{h.by}</span>
                <span>{new Date(h.at).toLocaleString('en-IN')}</span>
              </div>
              <p className="mt-0.5 text-ink-soft">{h.text}</p>
              {h.diff?.length ? (
                <ul className="mt-1 space-y-0.5 text-[12px]">
                  {h.diff.map((d) => (
                    <li key={d.field}>
                      <b>{LABEL[d.field] ?? d.field}</b>: {histValue(d.field, d.from)} → {histValue(d.field, d.to)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      )}
    </Modal>
  )
}

type PreviewRow = { line: number; atmId: string; transDate: string; action: 'Create' | 'Update' | null; errors: string[] } & Record<string, unknown>
type UploadRes = { summary: { total: number; valid: number; invalid: number; create: number; update: number; created?: number; updated?: number; unchanged?: number }; rows: PreviewRow[] }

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
      const r = await apiCall(() => api<UploadRes>('/dms/upload', { method: 'POST', form, query: dryRun ? { dryRun: 'true' } : undefined }), dryRun ? 'Could not read the file' : 'Upload failed')
      if (dryRun) setPreview(r)
      else {
        toast.success('DMS rows uploaded', `${r.summary.created ?? 0} added · ${r.summary.updated ?? 0} updated · ${r.summary.unchanged ?? 0} unchanged${r.summary.invalid ? ` · ${r.summary.invalid} skipped` : ''}`)
        onDone()
      }
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }
  const tpl = (format: 'csv' | 'xlsx') => downloadAuthed(`/dms/template?format=${format}`, `dms-upload-template.${format}`).catch((e: Error) => toast.error(e.message))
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
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {preview ? (
            <Button loading={busy} disabled={!s?.valid} onClick={() => void send(false)}>
              Upload {s?.valid ?? 0} valid row{s?.valid === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button loading={busy} disabled={!file} onClick={() => void send(true)}>
              Preview
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="text-ink-soft">Template:</span>
          <Button size="sm" variant="secondary" icon="download" onClick={() => void tpl('xlsx')}>
            Excel
          </Button>
          <Button size="sm" variant="secondary" icon="download" onClick={() => void tpl('csv')}>
            CSV
          </Button>
        </div>
        <DropZone
          label={file ? file.name : 'Choose or drop the Excel / CSV file'}
          hint=".xlsx or .csv"
          busy={busy}
          onFile={(f) => {
            setFile(f)
            setPreview(null)
          }}
        />
        {s ? (
          <>
            <Alert tone={s.invalid ? 'warning' : 'success'}>
              {s.total} row(s): {s.valid} valid ({s.create} new, {s.update} update existing), {s.invalid} with errors{s.invalid ? ' — these are skipped' : ''}.
            </Alert>
            {errors.length ? (
              <div className="max-h-64 overflow-auto rounded-lg border border-line">
                <table className="w-full text-[12.5px]">
                  <thead className="sticky top-0 bg-sunken text-left">
                    <tr>
                      <th className="px-2 py-1.5">Line</th>
                      <th className="px-2 py-1.5">ATMID</th>
                      <th className="px-2 py-1.5">Trans Date</th>
                      <th className="px-2 py-1.5">Errors</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {errors.map((r) => (
                      <tr key={r.line}>
                        <td className="px-2 py-1.5 tabular-nums">{r.line}</td>
                        <td className="px-2 py-1.5 font-mono">{r.atmId || '—'}</td>
                        <td className="px-2 py-1.5">{r.transDate || '—'}</td>
                        <td className="px-2 py-1.5 text-danger-700">{r.errors.join('; ')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  )
}
