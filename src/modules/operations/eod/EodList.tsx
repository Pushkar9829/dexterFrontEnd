// EOD (Routine and Cash Audit, CRM machines): one list with the daily queues as tabs. Replaces the EOD hub,
// the EOD master (/operations/eod/crm) and the exception review queue (/operations/eod/exceptions).
import { ownEntryOk } from '@/lib/access'
import { isReportView } from '@/lib/reportView'
import { EodDocketMis } from './EodDocketMis'
import { useMemo, useState } from 'react'
import { EOD_PAGES, PageSwitch } from '@/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { actorName } from '@/data/workflow'
import {
  EOD_PURPOSES,
  eodAmountOf,
  eodLoader,
  exportCrmEodCsv,
  purposeOf,
  reviewExceptionAsync,
  useEod,
  type EodRecord,
  type EodStage,
} from '@/data/eodStore'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton, FilterText } from '@/modules/setup/workflow/shared'
import { NoAccess, contains, day, inr, onSelect, when } from '../shared'
import { NcrMarkModal, useEodRights } from './common'
import { SortHeader } from '@/ds/SortHeader'

const IN_FLOW: EodStage[] = ['Docket Generated', 'OTC Generated', 'Vault Opened']
const TABS: { value: string; label: string; match: (r: EodRecord) => boolean }[] = [
  { value: 'verify', label: 'To verify', match: (r) => r.stage === 'Pending Verification' },
  { value: 'exceptions', label: 'Exceptions', match: (r) => r.stage === 'Exception Review' },
  { value: 'returned', label: 'Returned', match: (r) => r.stage === 'Returned for Correction' },
  { value: 'flow', label: 'Docket, OTC, vault', match: (r) => IN_FLOW.includes(r.stage) },
  { value: 'approval', label: 'Awaiting approval', match: (r) => r.stage === 'Cash Acknowledged' },
  { value: 'approved', label: 'Approved', match: (r) => r.stage === 'Approved' },
  { value: 'rejected', label: 'Rejected', match: (r) => r.stage === 'Rejected' },
  { value: 'decisions', label: 'Exception decisions', match: (r) => !!r.rule.decision },
  { value: 'all', label: 'All', match: () => true },
]
const FILTERS = [
  'tab',
  'q',
  'type',
  'purpose',
  'funding',
  'stage',
  'category',
  'from',
  'to',
  'mobile',
  'remark',
  'atm',
  'docket',
  'franchise',
  'slip',
  'sort',
] as const
// client UAT 15.12.2026: Sumit's columns sort on a header click (first click ascending, next descending)
// client UAT 16.12.2026 (Table 05): S.N. | Date | ATM ID | FR Name | Mobile | Docket No. | EOD Type | EOD Amount | Remark
const SORT_VALUE: Record<string, (r: EodRecord) => string | number> = {
  atm: (r) => r.atmId,
  docket: (r) => r.docket?.no ?? '',
  franchise: (r) => r.franchiseName,
  mobile: (r) => r.mobileNo ?? '',
  purpose: (r) => purposeOf(r),
  amount: (r) => eodAmountOf(r),
  date: (r) => r.eodDate,
  remark: (r) => r.remark ?? '',
}
// client 14.12.2026: Sumit's CRM EOD Docket filters, in the standard Filters box (applied as they are chosen)
const BOX = ['atm', 'docket', 'franchise', 'mobile', 'funding', 'purpose', 'slip', 'from', 'to', 'remark'] as const
type BoxKey = (typeof BOX)[number]
const NO_BOX = Object.fromEntries(BOX.map((k) => [k, ''])) as Record<BoxKey, string>

/** In MIS & Reports the list opens as a view-only report of every request (EodDocketMis). */
export default function EodList({ defaultTab = 'verify' }: { defaultTab?: string }) {
  return isReportView() ? <EodDocketMis /> : <EodDesk defaultTab={defaultTab} />
}

function EodDesk({ defaultTab }: { defaultTab: string }) {
  const { records } = useEod()
  const load = eodLoader.use()
  const rights = useEodRights()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const [ncr, setNcr] = useState(false)
  const [act, setAct] = useState<{ r: EodRecord; d: 'Cleared' | 'Returned' } | null>(null)
  const [busy, setBusy] = useState(false)
  const tab = TABS.find((t) => t.value === (values.tab || defaultTab)) ?? TABS[0]
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [exportOpen, setExportOpen] = useState(false)
  const set = (k: BoxKey) => onSelect((v) => update({ [k]: v }))
  const put = (k: BoxKey) => (v: string) => update({ [k]: v }, { replace: true })

  const base = useMemo(
    () =>
      records.filter(
        (r) =>
          (!values.type || r.type === values.type) &&
          (!values.purpose || purposeOf(r) === values.purpose) &&
          (!values.funding || r.funding === values.funding) &&
          (!values.stage || r.stage === values.stage) &&
          (!values.category || r.category === values.category) &&
          (!values.from || r.eodDate >= values.from) &&
          (!values.to || r.eodDate <= values.to) &&
          (!values.mobile || (r.mobileNo ?? '').includes(values.mobile.trim())) &&
          (!values.remark || (r.remark ?? '').toLowerCase().includes(values.remark.trim().toLowerCase())) &&
          (!values.atm || r.atmId === values.atm) &&
          (!values.docket || (r.docket?.no ?? '').toLowerCase().includes(values.docket.trim().toLowerCase())) &&
          (!values.franchise || r.franchiseName === values.franchise) &&
          (!values.slip || (values.slip === 'Uploaded') === !!r.counterSlip.file) &&
          contains(values.q, r.id, r.atmId, r.siteId, r.franchiseName, r.docket?.no, r.otc?.code),
      ),
    [
      records,
      values.type,
      values.purpose,
      values.funding,
      values.stage,
      values.category,
      values.from,
      values.to,
      values.mobile,
      values.remark,
      values.q,
      values.atm,
      values.docket,
      values.franchise,
      values.slip,
    ],
  )
  const rows = useMemo(() => {
    const list = base.filter(tab.match)
    const key = (values.sort ?? '').replace(/^-/, '')
    const val = SORT_VALUE[key]
    if (!val) return list
    const dir = values.sort!.startsWith('-') ? -1 : 1
    return [...list].sort((a, b) => {
      const x = val(a)
      const y = val(b)
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).toLowerCase().localeCompare(String(y).toLowerCase())) * dir
    })
  }, [base, tab, values.sort])
  const sortHead = (label: string, key: string) => {
    const dir = values.sort === key ? 'asc' : values.sort === `-${key}` ? 'desc' : null
    return <SortHeader label={label} dir={dir} onSort={() => update({ sort: dir === 'asc' ? `-${key}` : key })} />
  }
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(
    values.q ||
    values.type ||
    values.purpose ||
    values.funding ||
    values.stage ||
    values.category ||
    values.from ||
    values.to ||
    values.mobile ||
    values.remark ||
    values.atm ||
    values.docket ||
    values.franchise ||
    values.slip,
  )
  const clearAll = () => {
    // keeps the current tab (one update, so no clear is overwritten)
    search.reset()
    update({ ...NO_BOX, q: '', type: '', stage: '', category: '' })
  }
  const atmOptions = [...new Set(records.map((r) => r.atmId).filter(Boolean))].sort()
  const franchiseOptions = [...new Set(records.map((r) => r.franchiseName).filter(Boolean))].sort()
  if (!rights.view) return <NoAccess what="EOD" />

  const decide = async (text: string) => {
    if (!act) return
    setBusy(true)
    const e = await reviewExceptionAsync(act.r.id, act.d, text)
    setBusy(false)
    if (e) return toast.error(e)
    toast.success(
      act.d === 'Cleared' ? `${act.r.id} cleared. It moves to Operations verification.` : `${act.r.id} returned to the franchise.`,
    )
    setAct(null)
  }
  const exceptionTab = tab.value === 'exceptions' || tab.value === 'returned' || tab.value === 'decisions'

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="CRM EOD Request Docket Number Data"
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'CRM EOD request', to: '/operations/crm-eod-request' },
          { label: 'Docket Data Report' },
        ]}
        actions={
          <>
            {
              <>
                <Button variant="secondary" size="sm" icon="refresh" onClick={() => void eodLoader.reload()}>
                  Refresh
                </Button>
                {rights.create ? (
                  <>
                    <Button variant="secondary" size="sm" icon="check" onClick={() => setNcr(true)}>
                      Mark EOD done (NCR / Perto)
                    </Button>
                    <Button size="sm" icon="plus" onClick={() => navigate('/operations/crm-eod-request/new')}>
                      New Docket
                    </Button>
                  </>
                ) : null}
              </>
            }
          </>
        }
      />
      <PageSwitch items={EOD_PAGES} active="/operations/crm-eod-request" />

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['request', 'requests']}
          note="CRM EOD Docket Data Report"
          view={
            defaultTab === 'all' ? null : (
              <Select
                className="w-48! shrink-0"
                value={tab.value}
                onChange={onSelect((v) => update({ tab: v === defaultTab ? '' : v }))}
                aria-label="Queue"
              >
                {TABS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.value === 'all' ? 'All requests' : t.label} ({base.filter(t.match).length})
                  </option>
                ))}
              </Select>
            )
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search EOD ID, ATM, site, franchise, docket, OTC',
            label: 'Search EOD requests',
          }}
        >
          <FiltersButton cols={3} count={BOX.filter((k) => values[k]).length} onReset={() => update(NO_BOX)}>
            <FilterField label="ATM ID">
              <Select value={values.atm} onChange={set('atm')} aria-label="ATM ID">
                <option value="">All ATMs</option>
                {atmOptions.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Docket Number">
              <FilterText value={values.docket} onCommit={put('docket')} placeholder="Docket no." aria-label="Docket Number" />
            </FilterField>
            <FilterField label="Franchise Name">
              <Select value={values.franchise} onChange={set('franchise')} aria-label="Franchise Name">
                <option value="">All franchises</option>
                {franchiseOptions.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Mobile No.">
              <FilterText value={values.mobile} onCommit={put('mobile')} placeholder="Mobile no." aria-label="Mobile No." inputMode="tel" />
            </FilterField>
            <FilterField label="Site Type">
              <Select value={values.funding} onChange={set('funding')} aria-label="Site Type">
                <option value="">All site types</option>
                <option value="Full Funding">FFM</option>
                <option value="Self Funding">SF</option>
              </Select>
            </FilterField>
            <FilterField label="Purpose">
              <Select value={values.purpose} onChange={set('purpose')} aria-label="Purpose">
                <option value="">All purposes</option>
                {EOD_PURPOSES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Counter Slip">
              <Select value={values.slip} onChange={set('slip')} aria-label="Counter Slip">
                <option value="">All</option>
                <option>Uploaded</option>
                <option>Pending</option>
              </Select>
            </FilterField>
            <FilterField label="EOD Date From">
              <Input type="date" value={values.from} max={values.to || undefined} onChange={set('from')} aria-label="EOD Date From" />
            </FilterField>
            <FilterField label="EOD Date To">
              <Input type="date" value={values.to} min={values.from || undefined} onChange={set('to')} aria-label="EOD Date To" />
            </FilterField>
            <FilterField label="Remark">
              <FilterText value={values.remark} onCommit={put('remark')} placeholder="Remark" aria-label="Remark" />
            </FilterField>
          </FiltersButton>
          {rights.export ? (
            <span className="relative shrink-0">
              <Button size="sm" variant="secondary" icon="download" onClick={() => setExportOpen((o) => !o)}>
                Export CSV
              </Button>
              {exportOpen ? (
                <span className="absolute right-0 z-30 mt-1 flex w-48 flex-col rounded-lg border border-line bg-surface py-1 shadow-lg">
                  <button
                    type="button"
                    className="px-3 py-1.5 text-left text-label hover:bg-subtle"
                    onClick={() => (exportCrmEodCsv(rows), setExportOpen(false), toast.success(`Exported ${rows.length} EOD requests`))}
                  >
                    Export Filtered ({rows.length})
                  </button>
                  <button
                    type="button"
                    className="px-3 py-1.5 text-left text-label hover:bg-subtle"
                    onClick={() => (
                      exportCrmEodCsv(records),
                      setExportOpen(false),
                      toast.success(`Exported ${records.length} EOD requests`)
                    )}
                  >
                    Export All ({records.length})
                  </button>
                </span>
              ) : null}
            </span>
          ) : null}
        </ListBar>
        <>
          {load.error && records.length ? (
            <Alert
              tone="error"
              className="m-3 mb-0 shrink-0"
              action={
                <Button size="sm" variant="secondary" icon="refresh" onClick={() => void eodLoader.reload()}>
                  Retry
                </Button>
              }
            >
              Could not refresh the EOD requests: {load.error}. Showing the last loaded data.
            </Alert>
          ) : null}
          {load.error && !records.length ? (
            <ErrorState message={load.error} onRetry={() => void eodLoader.reload()} />
          ) : (
            <DataTable
              numberFrom={(page - 1) * limit}
              loading={load.loading && !records.length}
              rows={pageRows}
              rowKey={(r: EodRecord) => r.id}
              onRowClick={(r: EodRecord) => navigate(`/operations/crm-eod-request/record/${r.id}`)}
              minWidth={1460}
              empty={
                <EmptyState
                  icon={filtered ? 'search' : 'listChecks'}
                  title={filtered ? 'No matching EOD requests' : `Nothing in “${tab.label.toLowerCase()}”`}
                  description={
                    filtered
                      ? 'Try another search or filter.'
                      : 'Requests raised by franchises from the mobile app, or by CRM in exceptional cases, show up here.'
                  }
                  action={
                    filtered ? (
                      <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : tab.value !== 'all' ? (
                      <Button icon="eye" variant="secondary" size="sm" onClick={() => update({ tab: 'all' })}>
                        Show all requests
                      </Button>
                    ) : null
                  }
                />
              }
              // client UAT 16.12.2026 (Table 05) columns; the exception decision (exception tabs) and actions follow.
              columns={[
                {
                  key: 'sn',
                  header: 'S.N.',
                  align: 'center',
                  cell: (r: EodRecord) => <span className="tabular-nums text-muted">{rows.indexOf(r) + 1}</span>,
                },
                {
                  key: 'date',
                  header: sortHead('Date', 'date'),
                  cell: (r: EodRecord) => <span className="whitespace-nowrap">{day(r.eodDate)}</span>,
                },
                {
                  key: 'atm',
                  header: sortHead('ATM ID', 'atm'),
                  cell: (r: EodRecord) => <span className="font-medium whitespace-nowrap text-brand-700">{r.atmId}</span>,
                },
                {
                  key: 'fr',
                  header: sortHead('FR Name', 'franchise'),
                  cell: (r: EodRecord) => (
                    <span className="block max-w-[12rem] truncate" title={r.franchiseName}>
                      {r.franchiseName}
                    </span>
                  ),
                },
                {
                  key: 'mob',
                  header: sortHead('Mobile', 'mobile'),
                  cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{r.mobileNo || '—'}</span>,
                },
                {
                  key: 'dk',
                  header: sortHead('Docket No.', 'docket'),
                  cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{r.docket?.no ?? '—'}</span>,
                },
                {
                  key: 'pur',
                  header: sortHead('EOD Type', 'purpose'),
                  cell: (r: EodRecord) => <Badge tone={r.type === 'Routine' ? 'sky' : 'warning'}>{purposeOf(r)}</Badge>,
                },
                {
                  key: 'amt',
                  header: sortHead('EOD Amount', 'amount'),
                  align: 'right',
                  cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{inr(eodAmountOf(r))}</span>,
                },
                {
                  key: 'rmk',
                  header: sortHead('Remark', 'remark'),
                  cell: (r: EodRecord) => (
                    <span className="block max-w-[12rem] truncate text-xs" title={r.remark}>
                      {r.remark || '—'}
                    </span>
                  ),
                },
                ...(exceptionTab
                  ? [
                      {
                        key: 'dec',
                        header: tab.value === 'returned' ? 'Return reason' : 'Decision',
                        cell: (r: EodRecord) =>
                          (() => {
                            const t =
                              tab.value === 'returned'
                                ? (r.trail.returnReason ?? '—')
                                : r.rule.decision
                                  ? `${r.rule.decision} by ${r.rule.reviewedBy}: ${r.rule.remark}`
                                  : `Pending · submitted ${when(r.trail.submittedAt)}`
                            return (
                              <span className="block max-w-[16rem] truncate text-xs text-ink-soft" title={t}>
                                {t}
                              </span>
                            )
                          })(),
                      },
                    ]
                  : []),
                {
                  key: 'act',
                  header: 'Actions',
                  ...PIN_ACTIONS,
                  cell: (r: EodRecord) => {
                    const view = (
                      <span className="flex gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <Button
                          size="sm"
                          icon="eye"
                          title="View / Edit Docket"
                          onClick={() => navigate(`/operations/crm-eod-request/record/${r.id}`)}
                          variant="brand-outline"
                        >
                          View
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="download"
                          title="Download Docket Data"
                          onClick={() => exportCrmEodCsv([r], `crm-eod-${r.id}`)}
                        >
                          Download
                        </Button>
                      </span>
                    )
                    if (r.stage !== 'Exception Review' || !rights.verify) return view
                    const own = !ownEntryOk() && [r.trail.createdBy, r.trail.submittedBy].includes(actorName())
                    return (
                      <span className="flex gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {view}
                        <Button
                          variant="success-outline"
                          size="sm"
                          icon="check"
                          disabled={own}
                          title={own ? 'You submitted this request (maker-checker)' : undefined}
                          onClick={() => setAct({ r, d: 'Cleared' })}
                        >
                          Clear
                        </Button>
                        <Button
                          size="sm"
                          icon="arrowLeft"
                          disabled={own}
                          title={own ? 'You submitted this request (maker-checker)' : undefined}
                          onClick={() => setAct({ r, d: 'Returned' })}
                          variant="edit-outline"
                        >
                          Return
                        </Button>
                      </span>
                    )
                  },
                },
              ]}
            />
          )}
          {rows.length > 0 ? (
            <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
          ) : null}
        </>
      </Card>

      <ReasonDialog
        key={act ? `${act.r.id}-${act.d}` : 'none'}
        open={!!act}
        title={act?.d === 'Cleared' ? 'Clear exception' : 'Return to franchise'}
        description={act ? `${act.r.id}${act.r.counterSlip.amount ? ` · slip ${inr(act.r.counterSlip.amount)}` : ''}` : undefined}
        label={act?.d === 'Cleared' ? 'Why the rule exception is acceptable' : 'Reason for return'}
        confirmLabel={act?.d === 'Cleared' ? 'Clear' : 'Return'}
        busy={busy}
        onClose={() => setAct(null)}
        onConfirm={(t) => void decide(t)}
        hint="Stored in the audit trail."
      />
      <NcrMarkModal open={ncr} onClose={() => setNcr(false)} />
    </div>
  )
}
