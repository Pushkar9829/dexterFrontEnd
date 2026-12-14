// CBR register (Full Funding) and Cash loading register (Self Funding): one list per master, with the daily
// queues as tabs. Same data, filters, export and record links (?record=ID) as the current Cash Replacement
// Management / Detailed Cash Loading Register pages, which also replaces the CBR and Cash Loading hub pages.
import { useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { KIND_META, canCreateRole, cbrMaster, clBalance, type CashKind, type CashRecord } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import type { OpsStatus } from '@/data/workflow'
import { Alert, Badge, Button, Card, DataTable, DetailList, EmptyState, ErrorState, Field, Input, LinkButton, Modal, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { MiniTable, StatusPill, day, inr, onSelect, todayIso } from '../shared'
import { cbrBaseOf, registerOf, type RegisterKey } from './kinds'
import CashRecordPage from './CashRecord'
import { rowTotalOrNull, useCashExtras, type CashExtras } from './extras'

const TABS: { value: string; label: string; match: (r: CashRecord) => boolean }[] = [
  { value: 'all', label: 'All', match: () => true },
  { value: 'pv', label: 'Pending verification', match: (r) => r.status === 'Pending Verification' },
  { value: 'pa', label: 'Pending approval', match: (r) => r.status === 'Pending Approval' },
  { value: 'ret', label: 'Returned', match: (r) => r.status === 'Returned for Correction' },
  { value: 'master', label: 'Approved and locked', match: (r) => r.locked },
  { value: 'rej', label: 'Rejected', match: (r) => r.status === 'Rejected' },
  { value: 'draft', label: 'Draft', match: (r) => r.status === 'Draft' },
]
const FILTERS = ['tab', 'q', 'fr', 'from', 'to'] as const

export default function CashRegister({ register: key }: { register: RegisterKey }) {
  const [params] = useSearchParams()
  const recordId = params.get('record')
  const { pathname } = useLocation()
  const reg = registerOf(key, cbrBaseOf(pathname))
  if (recordId) return <CashRecordPage key={recordId} reg={reg} id={recordId} />
  return <RegisterList key={key} reg={reg} />
}

function RegisterList({ reg }: { reg: ReturnType<typeof registerOf> }) {
  const { master, kind } = reg
  const m = master.meta
  const isCl = kind === 'Cash Loading'
  const list = master.store.use()
  const load = master.loader.use()
  const role = useRole()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update, params } = useUrlFilters(FILTERS)
  const [, setParams] = useSearchParams()
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [summary, setSummary] = useState(false)
  const [about, setAbout] = useState(false)
  const { isReport } = useReportMode()
  const rl = (to: string) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)
  const tab = TABS.find((t) => t.value === values.tab) ?? TABS[0]
  // Sumit's register columns (EOD Time, Opening Balance, Purge Bin, Physical Cash) come from the form details
  const extras = useCashExtras(kind)
  const xOf = (r: CashRecord): CashExtras | undefined => extras[r.id]
  const opening = (r: CashRecord) => rowTotalOrNull(xOf(r)?.cashDetails, 'opening') ?? (isCl ? r.openingBalance : null)
  const purge = (r: CashRecord) => rowTotalOrNull(xOf(r)?.cashDetails, 'purge')
  const physical = (r: CashRecord) => rowTotalOrNull(xOf(r)?.cashDetails, 'physical')
  const grid = (r: CashRecord, key: string) => rowTotalOrNull(xOf(r)?.cashDetails, key)
  const csvNum = (n: number | null) => (n == null ? '' : String(n))

  const franchises = useMemo(() => [...new Set(list.map((r) => r.franchiseName))].sort(), [list])
  const base = useMemo(() => {
    const needle = values.q.toLowerCase()
    return list
      .filter((r) => !needle || [r.id, r.atmId, r.siteId, r.franchiseName, r.frId].some((v) => v.toLowerCase().includes(needle)))
      .filter((r) => !values.fr || r.franchiseName === values.fr)
      .filter((r) => (!values.from || r.date >= values.from) && (!values.to || r.date <= values.to))
  }, [list, values.q, values.fr, values.from, values.to])
  const rows = useMemo(() => base.filter(tab.match).sort((a, b) => (a.date === b.date ? b.id.localeCompare(a.id) : b.date.localeCompare(a.date))), [base, tab])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.fr || values.from || values.to)

  const open = (id: string) => {
    const q = new URLSearchParams(params)
    q.set('record', id)
    setParams(q)
  }
  // Clear keeps the current tab (as in the current app)
  const clearAll = () => {
    search.reset()
    update({ q: '', fr: '', from: '', to: '' })
  }
  // Workflow status of the whole master (not filtered)
  const kpis = useMemo(() => {
    const count = (t: string) => list.filter(TABS.find((x) => x.value === t)!.match).length
    return { pv: count('pv'), pa: count('pa'), ret: count('ret'), master: count('master'), amount: list.filter((r) => r.locked).reduce((s, r) => s + r.amount, 0) }
  }, [list])
  const exportCsv = () => {
    downloadCsv(
      `${m.master.toLowerCase().replace(/\s+/g, '-')}-${todayIso()}`,
      ['Funding Model', 'Record ID', 'Date', 'EOD Time', 'Form', 'ATM ID', 'Site ID', 'Franchise ID', 'Franchise Firm Name', 'Bank', 'WLA Account', 'Opening Balance', 'Purge Bin', 'Physical Cash', m.amountLabel, 'Daily Indent', 'Cash Withdrawal', ...(isCl ? ['Balance (provisional)'] : []), 'Status', 'Locked', 'Channel', 'Submitted By', 'Verified By', 'Approved By'],
      rows.map((r) => [
        r.fundingModel, r.id, r.date, xOf(r)?.eodTime ?? '', r.formName, r.atmId, r.siteId, r.frId, r.franchiseName, r.bank, r.wlaAccount, csvNum(opening(r)), csvNum(purge(r)), csvNum(physical(r)),
        String(r.amount), String(r.dailyIndent), String(r.cashWithdrawal),
        ...(isCl ? [String(clBalance(r))] : []),
        r.status, r.locked ? 'Yes' : 'No', r.channel, r.trail.submittedBy ?? '', r.trail.verifiedBy ?? '', r.trail.approvedBy ?? '',
      ]),
    )
    toast.success(`Exported ${rows.length} records`)
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={reg.title}
        singleLine
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <span title={`${kpis.master} approved and locked in the ${m.master} · approved ${m.amountLabel.toLowerCase()} ${inr(kpis.amount)}`}>
              <Badge>{list.length} records</Badge>
            </span>
            <Badge tone={isCl ? 'warning' : 'violet'}>{m.funding} only</Badge>
            {kpis.pv + kpis.pa ? (
              <span title={`${kpis.pv} pending verification · ${kpis.pa} pending approval`}>
                <Badge tone="warning">{kpis.pv + kpis.pa} pending</Badge>
              </span>
            ) : null}
            {kpis.ret ? <Badge tone="danger">{kpis.ret} returned</Badge> : null}
          </span>
        }
        actions={
          <>
            {isCl ? (
              <>
                <LinkButton to={rl('/operations/cash-loading/overview')} variant="ghost" size="sm" icon="chart">
                  Overview
                </LinkButton>
                <LinkButton to={rl('/operations/alf')} variant="ghost" size="sm" icon="wallet">
                  ALF register
                </LinkButton>
              </>
            ) : null}
            {/* client 13.12.2026: Cash Replenishment Management (CBR) shows only the New CBR button */}
            {isCl ? (
              <>
                <Button variant="ghost" size="sm" icon="info" title="About this register" aria-label="About this register" onClick={() => setAbout(true)} />
                <Button variant="ghost" size="sm" icon="chart" onClick={() => setSummary(true)}>
                  Summary
                </Button>
                <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
                  Export CSV
                </Button>
              </>
            ) : null}
            {canCreateRole(role) ? (
              <Button size="sm" icon="plus" onClick={() => navigate(rl(reg.formPath))}>
                {reg.newLabel}
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={tab.value} onChange={onSelect((v) => update({ tab: v === 'all' ? '' : v }))} aria-label="Status">
            {TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value === 'all' ? 'All statuses' : t.label} ({base.filter(t.match).length})
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="Record ID, ATM ID, site ID, franchise" aria-label="Search records" />
          <Select value={values.fr} onChange={onSelect((fr) => update({ fr }))} aria-label="Franchise Firm Name" title="Franchise Firm Name">
            <option value="">All franchises</option>
            {franchises.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
          <Input type="date" className="!min-w-0 !flex-none w-36!" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="From date" title="From date" />
          <Input type="date" className="!min-w-0 !flex-none w-36!" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="To date" title="To date" />
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>

        {load.error && list.length ? (
          <Alert
            tone="error"
            className="m-3 mb-0 shrink-0"
            action={
              <Button size="sm" variant="secondary" icon="refresh" onClick={() => void master.loader.reload()}>
                Retry
              </Button>
            }
          >
            Could not refresh the {m.master}: {load.error}. Showing the last loaded records.
          </Alert>
        ) : null}
        {load.error && !list.length ? (
          <ErrorState message={`Could not load the ${m.master}: ${load.error}`} onRetry={() => void master.loader.reload()} />
        ) : (
          <DataTable
            loading={load.loading && !list.length}
            rows={pageRows}
            rowKey={(r: CashRecord) => r.id}
            onRowClick={(r: CashRecord) => open(r.id)}
            minWidth={isCl ? 1540 : 1440}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'banknote'}
                title={filtered ? 'No matching records' : `No ${tab.value === 'all' ? '' : `${tab.label.toLowerCase()} `}records`}
                description={filtered ? 'Try another search, franchise or date range.' : `Records of the ${m.master} show up here once they are entered.`}
                action={filtered ? <Button variant="secondary" size="sm" onClick={clearAll}>Clear filters</Button> : null}
              />
            }
            // client 13.12.2026: Sumit's Cash Loading Register / CBR Cash Replenishment columns, same order (frontend-main CashLoadingRegister.tsx,
            // cbr/CashReplenishment.tsx); the
            // amounts are the row totals of the record's Type 1-4 cash grid. Status stays last (verification workflow).
            columns={[
              { key: 'no', header: 'No', align: 'center', cell: (r: CashRecord) => <span className="tabular-nums text-muted">{rows.indexOf(r) + 1}</span> },
              { key: 'date', header: 'Date', cell: (r: CashRecord) => <span className="whitespace-nowrap">{day(r.date)}</span> },
              { key: 'atm', header: 'ATM ID', cell: (r: CashRecord) => <span className="font-medium whitespace-nowrap text-brand-700">{r.atmId}</span> },
              { key: 'fr', header: 'MF Name', cell: (r: CashRecord) => <span className="block max-w-[14rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
              { key: 'ind', header: 'Indent No', cell: (r: CashRecord) => <span className="whitespace-nowrap tabular-nums">{xOf(r)?.withdrawalIndent || <span className="text-muted">—</span>}</span> },
              { key: 'eod', header: 'EOD Time', cell: (r: CashRecord) => <span className="whitespace-nowrap tabular-nums">{xOf(r)?.eodTime || <span className="text-muted">—</span>}</span> },
              ...([
                ['ob', 'Opening Balance', opening],
                ['disp', 'Dispense', (r: CashRecord) => grid(r, 'dispensed')],
                ['pb', 'Purge Bin', purge],
                ['ov', 'Overage', (r: CashRecord) => grid(r, 'overage')],
                ['sh', 'Shortage', (r: CashRecord) => grid(r, 'shortage')],
                ['pc', 'Physical Cash', physical],
                ['ld', 'Loading', (r: CashRecord) => grid(r, isCl ? 'loading' : 'replenishment') ?? r.amount],
                ['cb', 'Closing Balance', (r: CashRecord) => grid(r, 'closing')],
              ] as [string, string, (r: CashRecord) => number | null][]).map(([key, header, f]) => ({ key, header, align: 'right' as const, cell: (r: CashRecord) => <span className="whitespace-nowrap tabular-nums">{inr(f(r))}</span> })),
              { key: 'rmk', header: 'Remarks', cell: (r: CashRecord) => <span className="block max-w-[12rem] truncate text-xs" title={r.remarks}>{r.remarks || '—'}</span> },
              { key: 'sw', header: 'Switch Balance', align: 'right', cell: (r: CashRecord) => <span className="whitespace-nowrap tabular-nums">{inr(grid(r, 'switch'))}</span> },
              { key: 'st', header: 'Status', cell: (r: CashRecord) => <StatusPill status={r.status} locked={r.locked} /> },
              {
                key: 'act',
                header: 'Action',
                align: 'center',
                cell: (r: CashRecord) => (
                  <Button
                    size="sm"
                    variant="ghost"
                    icon="eye"
                    aria-label={`View ${r.id}`}
                    onClick={(e: React.MouseEvent) => {
                      e.stopPropagation()
                      open(r.id)
                    }}
                  />
                ),
              },
            ]}
          />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {summary ? <SummaryModal open initial={kind} onClose={() => setSummary(false)} /> : null}
      <SeparationModal open={about} onClose={() => setAbout(false)} />
    </div>
  )
}

const SEPARATION: [string, string][] = [
  ['CBR (cash balance report)', 'Cash loading register'],
  ['CBR master', 'Cash loading master'],
  ['Full Funding EOD', 'Self Funding EOD'],
  ['Monthly CBR reconciliation', 'Monthly cash loading reconciliation'],
  ['Detailed CBR register', 'Detailed cash loading register'],
]

/** Data separation rule, Full Funding vs Self Funding (§3.2 / §19.1). */
export function SeparationModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} size="lg" title="About this register" description="Data separation: Full Funding vs Self Funding (§3.2 / §19.1)" onClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <MiniTable heads={['Full Funding model (FFM)', 'Self Funding model (SF)']} rows={SEPARATION.map(([a, b]) => [a, b])} empty="" />
        </div>
        <ul className="list-disc space-y-1 pl-5 text-[13px] text-ink-soft">
          <li>The funding model comes from the Site Master (type of site: FFM / SF). A Full Funding ATM can only be used in CBR; a Self Funding ATM only in the cash loading register.</li>
          <li>CBR and cash loading have separate masters, record IDs (CBR-… / CL-…), validations, approvals and reports. Their financial data never mixes.</li>
          <li>Reports always need a funding model; there is no combined CBR + cash loading total.</li>
        </ul>
      </div>
    </Modal>
  )
}

function summarise(list: CashRecord[]) {
  const by = (s: OpsStatus) => list.filter((r) => r.status === s).length
  const approved = list.filter((r) => r.locked)
  return {
    total: list.length,
    pv: by('Pending Verification'),
    pa: by('Pending Approval'),
    returned: by('Returned for Correction'),
    approved: approved.length,
    rejected: by('Rejected'),
    drafts: by('Draft'),
    approvedAmount: approved.reduce((s, r) => s + r.amount, 0),
    approvedWithdrawal: approved.reduce((s, r) => s + r.cashWithdrawal, 0),
  }
}

/** MIS summary by funding model (§19.1): a model must be chosen — figures are never combined. */
function SummaryModal({ open, initial, onClose }: { open: boolean; initial: CashKind; onClose: () => void }) {
  const [kind, setKind] = useState<CashKind>(initial)
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const s = summarise(kind === 'CBR' ? cbr : cl)
  const m = KIND_META[kind]
  const exportIt = () =>
    downloadCsv(
      `${m.master.toLowerCase().replace(/\s+/g, '-')}-summary-${todayIso()}`,
      ['Funding Model', 'Master', 'Total Records', 'Pending Verification', 'Pending Approval', 'Returned', 'Approved & Locked', 'Rejected', `Approved ${m.amountLabel}`, 'Approved Cash Withdrawal'],
      [[m.funding, m.master, String(s.total), String(s.pv), String(s.pa), String(s.returned), String(s.approved), String(s.rejected), String(s.approvedAmount), String(s.approvedWithdrawal)]],
    )
  return (
    <Modal
      open={open}
      size="lg"
      title="Summary by funding model"
      description={`Source: ${m.master} only (${m.register}).`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" icon="download" onClick={exportIt}>
            Export CSV
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Funding model" required>
          <Select value={kind} onChange={onSelect((v) => setKind(v as CashKind))}>
            <option value="CBR">Full Funding (CBR master)</option>
            <option value="Cash Loading">Self Funding (cash loading master)</option>
          </Select>
        </Field>
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Total records', value: s.total },
              { label: 'Pending verification / approval', value: `${s.pv} / ${s.pa}` },
              { label: 'Approved and locked', value: s.approved },
              { label: 'Returned / rejected', value: `${s.returned} / ${s.rejected}` },
              { label: `Approved ${m.amountLabel.toLowerCase()}`, value: inr(s.approvedAmount) },
              { label: 'Approved cash withdrawal', value: inr(s.approvedWithdrawal) },
              { label: 'Drafts', value: s.drafts },
            ]}
          />
        </div>
        <Alert tone="info" title="Full Funding and Self Funding never mix">
          The Site Master decides the model (FFM / SF). A Full Funding ATM can only be used in CBR; a Self Funding ATM only in the cash loading register. Each has its own master, record IDs (CBR-… / CL-…), approvals, EOD history, monthly reconciliation and reports. There is no combined total.
        </Alert>
      </div>
    </Modal>
  )
}
