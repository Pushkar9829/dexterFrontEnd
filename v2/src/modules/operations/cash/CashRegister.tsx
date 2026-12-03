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
import { Stat, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { MiniTable, StatusPill, day, inr, onSelect, todayIso } from '../shared'
import { cbrBaseOf, registerOf, type RegisterKey } from './kinds'
import CashRecordPage from './CashRecord'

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
  const kpis = useMemo(() => {
    const count = (t: string) => list.filter(TABS.find((x) => x.value === t)!.match).length
    return [
      { tab: 'pv', label: 'Pending verification', value: String(count('pv')) },
      { tab: 'pa', label: 'Pending approval', value: String(count('pa')) },
      { tab: 'ret', label: 'Returned for correction', value: String(count('ret')) },
      { tab: 'master', label: `${m.master} (approved and locked)`, value: String(count('master')) },
      { tab: 'master', label: `Approved ${m.amountLabel.toLowerCase()}`, value: inr(list.filter((r) => r.locked).reduce((s, r) => s + r.amount, 0)) },
    ]
  }, [list, m.master, m.amountLabel])
  const exportCsv = () => {
    downloadCsv(
      `${m.master.toLowerCase().replace(/\s+/g, '-')}-${todayIso()}`,
      ['Funding Model', 'Record ID', 'Date', 'Form', 'ATM ID', 'Site ID', 'Franchise ID', 'Franchise', 'Bank', 'WLA Account', m.amountLabel, 'Daily Indent', 'Cash Withdrawal', ...(isCl ? ['Opening Balance', 'Balance (provisional)'] : []), 'Status', 'Locked', 'Channel', 'Submitted By', 'Verified By', 'Approved By'],
      rows.map((r) => [
        r.fundingModel, r.id, r.date, r.formName, r.atmId, r.siteId, r.frId, r.franchiseName, r.bank, r.wlaAccount, String(r.amount), String(r.dailyIndent), String(r.cashWithdrawal),
        ...(isCl ? [String(r.openingBalance), String(clBalance(r))] : []),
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
          <>
            <Badge>{list.length} records</Badge>
            <Badge tone={isCl ? 'warning' : 'violet'}>{m.funding} only</Badge>
          </>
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
            ) : (
              <>
                <LinkButton to={rl('/cbr/consolidated')} variant="ghost" size="sm" icon="fileText">
                  Datewise CBR
                </LinkButton>
                <LinkButton to={rl('/cbr/eod-summary')} variant="ghost" size="sm" icon="listChecks">
                  CBR EOD summary
                </LinkButton>
              </>
            )}
            <Button variant="ghost" size="sm" icon="info" onClick={() => setAbout(true)}>
              About this register
            </Button>
            <Button variant="ghost" size="sm" icon="chart" onClick={() => setSummary(true)}>
              Summary
            </Button>
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!rows.length}>
              Export CSV
            </Button>
            {canCreateRole(role) ? (
              <Button size="sm" icon="plus" onClick={() => navigate(rl(reg.formPath))}>
                {reg.newLabel}
              </Button>
            ) : null}
          </>
        }
      />

      {/* Workflow status of the whole master (not filtered); a tile opens its tab */}
      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-5">
        {kpis.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => update({ tab: k.tab })}
            aria-pressed={tab.value === k.tab}
            className={`rounded-lg text-left transition focus-visible:outline-2 focus-visible:outline-brand-500 ${tab.value === k.tab ? 'ring-2 ring-brand-200' : 'hover:shadow-card'}`}
          >
            <Stat label={k.label} value={k.value} className={tab.value === k.tab ? 'border-brand-500' : ''} />
          </button>
        ))}
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={tab.value}
            onChange={(v: string) => update({ tab: v === 'all' ? '' : v })}
            tabs={TABS.map((t) => ({ value: t.value, label: t.label, count: base.filter(t.match).length }))}
          />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="Record ID, ATM ID, site ID, franchise" aria-label="Search records" />
          <Select className="w-48" value={values.fr} onChange={onSelect((fr) => update({ fr }))} aria-label="Franchise">
            <option value="">All franchises</option>
            {franchises.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </Select>
          <span className="flex flex-wrap items-center gap-1.5">
            <Input type="date" className="w-36!" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="From date" />
            <span className="text-muted">–</span>
            <Input type="date" className="w-36!" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="To date" />
          </span>
          {filtered ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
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
            minWidth={isCl ? 1180 : 1080}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'banknote'}
                title={filtered ? 'No matching records' : `No ${tab.value === 'all' ? '' : `${tab.label.toLowerCase()} `}records`}
                description={filtered ? 'Try another search, franchise or date range.' : `Records of the ${m.master} show up here once they are entered.`}
                action={filtered ? <Button variant="secondary" size="sm" onClick={clearAll}>Clear filters</Button> : null}
              />
            }
            columns={[
              { key: 'id', header: 'Record', cell: (r: CashRecord) => <span className="font-medium text-brand-700 tabular-nums">{r.id}</span> },
              { key: 'date', header: 'Date', cell: (r: CashRecord) => <span className="whitespace-nowrap">{day(r.date)}</span> },
              {
                key: 'atm',
                header: 'ATM / site',
                cell: (r: CashRecord) => (
                  <span className="block">
                    <span className="block font-medium text-ink">{r.atmId}</span>
                    <span className="block text-[11px] text-muted">{r.siteId}</span>
                  </span>
                ),
              },
              { key: 'fr', header: 'Franchise', cell: (r: CashRecord) => <span className="block max-w-[14rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
              { key: 'form', header: 'Form', cell: (r: CashRecord) => r.formName },
              { key: 'amt', header: m.amountLabel, align: 'right', cell: (r: CashRecord) => <span className="tabular-nums">{inr(r.amount)}</span> },
              { key: 'ind', header: 'Daily indent', align: 'right', cell: (r: CashRecord) => <span className="tabular-nums">{inr(r.dailyIndent)}</span> },
              { key: 'wd', header: 'Withdrawal', align: 'right', cell: (r: CashRecord) => <span className="tabular-nums">{inr(r.cashWithdrawal)}</span> },
              ...(isCl ? [{ key: 'bal', header: 'Balance*', align: 'right', cell: (r: CashRecord) => <span className="tabular-nums">{inr(clBalance(r))}</span> }] : []),
              { key: 'st', header: 'Status', cell: (r: CashRecord) => <StatusPill status={r.status} locked={r.locked} /> },
              { key: 'ch', header: 'Channel', cell: (r: CashRecord) => <span className="text-xs text-muted">{r.channel}</span> },
            ]}
          />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
        {isCl && rows.length > 0 ? <p className="shrink-0 border-t border-line px-4 py-1.5 text-[11px] text-muted">* Balance = opening + loading − withdrawal (provisional; formula to be frozen with Finance and Operations).</p> : null}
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
