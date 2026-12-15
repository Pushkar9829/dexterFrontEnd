// EOD (Routine and Cash Audit, CRM machines): one list with the daily queues as tabs. Replaces the EOD hub,
// the EOD master (/operations/eod/crm) and the exception review queue (/operations/eod/exceptions).
import { useMemo, useState } from 'react'
import { EOD_PAGES, PageSwitch } from '~/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { actorName } from '@/data/workflow'
import { COUNTER_SLIP_RULE, eodLoader, exportEodCsv, reviewExceptionAsync, useEod, type EodRecord, type EodStage } from '@/data/eodStore'
import { Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Field, Input, PageHeader, Pagination, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { NoAccess, ReasonDialog, contains, day, inr, onSelect, when } from '../shared'
import { NcrMarkModal, useEodRights } from './common'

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
const FILTERS = ['tab', 'q', 'type', 'funding', 'stage', 'category', 'from', 'to', 'mobile', 'remark', 'atm', 'docket', 'franchise', 'slip', 'sort'] as const
// client UAT 15.12.2026: Sumit's columns sort on a header click (first click ascending, next descending)
const SORT_VALUE: Record<string, (r: EodRecord) => string> = {
  atm: (r) => r.atmId, docket: (r) => r.docket?.no ?? '', franchise: (r) => r.franchiseName, mobile: (r) => r.mobileNo ?? '', purpose: (r) => r.type,
  slip: (r) => (r.counterSlip.file ? 'Uploaded' : 'Pending'), date: (r) => r.eodDate, remark: (r) => r.remark ?? '',
}
// client 14.12.2026: Sumit's CRM EOD Docket filter card (frontend-main CrmEodDocketList.tsx); applied with Search.
const DRAFT_KEYS = ['atm', 'docket', 'franchise', 'mobile', 'funding', 'type', 'slip', 'from', 'to', 'remark'] as const
type Draft = Record<(typeof DRAFT_KEYS)[number], string>

export default function EodList({ defaultTab = 'verify' }: { defaultTab?: string }) {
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
  const fromUrl = (): Draft => Object.fromEntries(DRAFT_KEYS.map((k) => [k, values[k] ?? ''])) as Draft
  const [draft, setDraft] = useState<Draft>(fromUrl)
  const [exportOpen, setExportOpen] = useState(false)
  const dset = (k: keyof Draft) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))

  const base = useMemo(
    () =>
      records.filter(
        (r) =>
          (!values.type || r.type === values.type) &&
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
    [records, values.type, values.funding, values.stage, values.category, values.from, values.to, values.mobile, values.remark, values.q, values.atm, values.docket, values.franchise, values.slip],
  )
  const rows = useMemo(() => {
    const list = base.filter(tab.match)
    const key = (values.sort ?? '').replace(/^-/, '')
    const val = SORT_VALUE[key]
    if (!val) return list
    const dir = values.sort!.startsWith('-') ? -1 : 1
    return [...list].sort((a, b) => val(a).toLowerCase().localeCompare(val(b).toLowerCase()) * dir)
  }, [base, tab, values.sort])
  const sortHead = (label: string, key: string) => {
    const dir = values.sort === key ? 'asc' : values.sort === `-${key}` ? 'desc' : null
    return (
      <button type="button" className="inline-flex items-center gap-1 hover:text-brand-700" title="Sort" aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : undefined} onClick={() => update({ sort: dir === 'asc' ? `-${key}` : key })}>
        {label}
        <Icon name={dir ? 'chevronDown' : 'chevronsUpDown'} size={12} className={dir === 'asc' ? 'rotate-180' : dir ? '' : 'opacity-50'} />
      </button>
    )
  }
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(values.q || values.type || values.funding || values.stage || values.category || values.from || values.to || values.mobile || values.remark || values.atm || values.docket || values.franchise || values.slip)
  const clearAll = () => {
    // keeps the current tab (one update, so no clear is overwritten)
    setDraft(Object.fromEntries(DRAFT_KEYS.map((k) => [k, ''])) as Draft)
    update({ q: '', type: '', funding: '', stage: '', category: '', from: '', to: '', mobile: '', remark: '', atm: '', docket: '', franchise: '', slip: '' })
  }
  const atmOptions = [...new Set(records.map((r) => r.atmId).filter(Boolean))].sort()
  const franchiseOptions = [...new Set(records.map((r) => r.franchiseName).filter(Boolean))].sort()
  const purposeOf = (r: EodRecord) => (r.type === 'Routine' ? 'Routine EOD' : 'Cash Audit')
  if (!rights.view) return <NoAccess what="EOD" />

  const decide = async (text: string) => {
    if (!act) return
    setBusy(true)
    const e = await reviewExceptionAsync(act.r.id, act.d, text)
    setBusy(false)
    if (e) return toast.error(e)
    toast.success(act.d === 'Cleared' ? `${act.r.id} cleared. It moves to Operations verification.` : `${act.r.id} returned to the franchise.`)
    setAct(null)
  }
  const exceptionTab = tab.value === 'exceptions' || tab.value === 'returned' || tab.value === 'decisions'

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="CRM EOD Request Docket Number Data"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'CRM EOD', to: '/operations/eod' }, { label: 'Docket Data Report' }]}
        actions={
          rights.create ? (
            <>
              <Button variant="secondary" icon="check" onClick={() => setNcr(true)}>
                Mark EOD done (NCR / Perto)
              </Button>
              <Button icon="plus" onClick={() => navigate('/operations/eod/crm/new')}>
                New Docket
              </Button>
            </>
          ) : null
        }
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">View, search and manage CRM EOD docket request records.</p>
      <PageSwitch items={EOD_PAGES} active="/operations/eod" />

      <Card className="mb-3 shrink-0">
        <CardHeader icon="filter" tone="brand" title="Filter" description="Use below filters to search and view CRM EOD docket records." />
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={dset('atm')}>
              <option value="">Select ATM ID</option>
              {atmOptions.map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Docket Number">
            <Input value={draft.docket} onChange={dset('docket')} placeholder="Enter docket no." />
          </Field>
          <Field label="Franchise Name">
            <Select value={draft.franchise} onChange={dset('franchise')}>
              <option value="">Select franchise</option>
              {franchiseOptions.map((x) => <option key={x}>{x}</option>)}
            </Select>
          </Field>
          <Field label="Mobile No.">
            <Input inputMode="tel" value={draft.mobile} onChange={dset('mobile')} placeholder="Enter mobile no." />
          </Field>
          <Field label="Site Type">
            <Select value={draft.funding} onChange={dset('funding')}>
              <option value="">Select site type</option>
              <option value="Full Funding">FFM</option>
              <option value="Self Funding">SF</option>
            </Select>
          </Field>
          <Field label="Purpose">
            <Select value={draft.type} onChange={dset('type')}>
              <option value="">Select purpose</option>
              <option value="Routine">Routine EOD</option>
              <option value="Cash Audit">Cash Audit</option>
            </Select>
          </Field>
          <Field label="Counter Slip">
            <Select value={draft.slip} onChange={dset('slip')}>
              <option value="">Select slip status</option>
              <option>Uploaded</option>
              <option>Pending</option>
            </Select>
          </Field>
          <Field label="EOD Date From">
            <Input type="date" value={draft.from} max={draft.to || undefined} onChange={dset('from')} />
          </Field>
          <Field label="EOD Date To">
            <Input type="date" value={draft.to} min={draft.from || undefined} onChange={dset('to')} />
          </Field>
          <Field label="Remark">
            <Input value={draft.remark} onChange={dset('remark')} placeholder="Enter remark" />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 pb-4">
          {defaultTab === 'all' ? null : (
            <Select className="mr-auto w-56" value={tab.value} onChange={onSelect((v) => update({ tab: v === defaultTab ? '' : v }))} aria-label="Queue">
              {TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.value === 'all' ? 'All requests' : t.label} ({base.filter(t.match).length})
                </option>
              ))}
            </Select>
          )}
          <Button icon="search" onClick={() => update({ ...draft })}>Search</Button>
          <Button variant="secondary" icon="refresh" onClick={clearAll}>Reset</Button>
          {rights.export ? (
            <span className="relative">
              <Button variant="secondary" icon="download" onClick={() => setExportOpen((o) => !o)}>Export</Button>
              {exportOpen ? (
                <span className="absolute right-0 z-30 mt-1 flex w-48 flex-col rounded-lg border border-line bg-surface py-1 shadow-lg">
                  <button type="button" className="px-3 py-1.5 text-left text-[12px] hover:bg-subtle" onClick={() => (exportEodCsv(rows), setExportOpen(false), toast.success(`Exported ${rows.length} EOD requests`))}>Export Filtered ({rows.length})</button>
                  <button type="button" className="px-3 py-1.5 text-left text-[12px] hover:bg-subtle" onClick={() => (exportEodCsv(records), setExportOpen(false), toast.success(`Exported ${records.length} EOD requests`))}>Export All ({records.length})</button>
                </span>
              ) : null}
            </span>
          ) : null}
        </div>
      </Card>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <CardHeader icon="fileText" tone="brand" title="CRM EOD Docket Data Report" action={<span className="text-[12.5px] text-muted">Total Records: <strong className="text-ink">{rows.length}</strong></span>} />
        {exceptionTab ? (
          (() => {
            const rule = `Counter-slip rule: the slip must show ${COUNTER_SLIP_RULE.mode === 'exact' ? 'exactly' : 'at least'} ₹${COUNTER_SLIP_RULE.amount.toLocaleString('en-IN')}. Failures come here instead of normal verification; Operations clears them (to verification) or returns them to the franchise. ${COUNTER_SLIP_RULE.pendingNote}`
            return (
              <p className="shrink-0 truncate border-b border-line bg-warning-50 px-3 py-1.5 text-[12px] text-warning-700" title={rule}>
                {rule}
              </p>
            )
          })()
        ) : null}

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
          loading={load.loading && !records.length}
          rows={pageRows}
          rowKey={(r: EodRecord) => r.id}
          onRowClick={(r: EodRecord) => navigate(`/operations/eod/record/${r.id}`)}
          minWidth={1460}
          empty={
            <EmptyState
              icon={filtered ? 'search' : 'listChecks'}
              title={filtered ? 'No matching EOD requests' : `Nothing in “${tab.label.toLowerCase()}”`}
              description={filtered ? 'Try another search or filter.' : 'Requests raised by franchises from the mobile app, or by CRM in exceptional cases, show up here.'}
              action={filtered ? <Button variant="secondary" size="sm" onClick={clearAll}>Clear filters</Button> : tab.value !== 'all' ? <Button variant="secondary" size="sm" onClick={() => update({ tab: 'all' })}>Show all requests</Button> : null}
            />
          }
          // client 13.12.2026: Sumit's CRM EOD Docket columns first, same order (frontend-main CrmEodDocketList.tsx); the v2 workflow
          // columns (stage, next step) follow.
          columns={[
            { key: 'sn', header: 'S.N.', align: 'center', cell: (r: EodRecord) => <span className="tabular-nums text-muted">{rows.indexOf(r) + 1}</span> },
            { key: 'atm', header: sortHead('ATM ID', 'atm'), cell: (r: EodRecord) => <span className="font-medium whitespace-nowrap text-brand-700">{r.atmId}</span> },
            { key: 'dk', header: sortHead('Docket Number', 'docket'), cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{r.docket?.no ?? '—'}</span> },
            { key: 'fr', header: sortHead('Franchise', 'franchise'), cell: (r: EodRecord) => <span className="block max-w-[12rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
            { key: 'mob', header: sortHead('Mobile No.', 'mobile'), cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{r.mobileNo || '—'}</span> },
            { key: 'pur', header: sortHead('Purpose', 'purpose'), cell: (r: EodRecord) => <Badge tone={r.type === 'Routine' ? 'sky' : 'warning'}>{purposeOf(r)}</Badge> },
            { key: 'slip', header: sortHead('Counter Slip', 'slip'), align: 'center', cell: (r: EodRecord) => (r.counterSlip.file ? <Badge tone="success">Uploaded</Badge> : <Badge tone="danger">Pending</Badge>) },
            { key: 'date', header: sortHead('EOD Date', 'date'), cell: (r: EodRecord) => <span className="whitespace-nowrap">{day(r.eodDate)}</span> },
            { key: 'rmk', header: sortHead('Remark', 'remark'), cell: (r: EodRecord) => <span className="block max-w-[12rem] truncate text-xs" title={r.remark}>{r.remark || '—'}</span> },
            ...(exceptionTab
              ? [{
                  key: 'dec',
                  header: tab.value === 'returned' ? 'Return reason' : 'Decision',
                  cell: (r: EodRecord) => (
                    (() => {
                      const t = tab.value === 'returned' ? (r.trail.returnReason ?? '—') : r.rule.decision ? `${r.rule.decision} by ${r.rule.reviewedBy}: ${r.rule.remark}` : `Pending · submitted ${when(r.trail.submittedAt)}`
                      return (
                        <span className="block max-w-[16rem] truncate text-xs text-ink-soft" title={t}>
                          {t}
                        </span>
                      )
                    })()
                  ),
                }]
              : []),
            {
              key: 'act',
              header: 'Action',
              align: 'right',
              cell: (r: EodRecord) => {
                const view = (
                  <span className="flex justify-end gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <Button size="sm" variant="ghost" icon="eye" title="View / Edit Docket" aria-label="View docket" onClick={() => navigate(`/operations/eod/record/${r.id}`)} />
                    <Button size="sm" variant="ghost" icon="download" title="Download Docket Data" aria-label="Download docket" onClick={() => exportEodCsv([r])} />
                  </span>
                )
                if (r.stage !== 'Exception Review' || !rights.verify) return view
                const own = [r.trail.createdBy, r.trail.submittedBy].includes(actorName())
                return (
                  <span className="flex justify-end gap-1 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {view}
                    <Button size="sm" variant="secondary" icon="check" disabled={own} title={own ? 'You submitted this request (maker-checker)' : undefined} onClick={() => setAct({ r, d: 'Cleared' })}>
                      Clear
                    </Button>
                    <Button size="sm" variant="ghost" disabled={own} title={own ? 'You submitted this request (maker-checker)' : undefined} onClick={() => setAct({ r, d: 'Returned' })}>
                      Return
                    </Button>
                  </span>
                )
              },
            },
          ]}
        />
        )}
        {rows.length > 0 ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      <ReasonDialog
        key={act ? `${act.r.id}-${act.d}` : 'none'}
        open={!!act}
        title={act?.d === 'Cleared' ? 'Clear exception' : 'Return to franchise'}
        description={act ? `${act.r.id} · slip ${inr(act.r.counterSlip.amount)}` : undefined}
        label={act?.d === 'Cleared' ? 'Why the rule exception is acceptable' : 'Reason for return'}
        confirmLabel={act?.d === 'Cleared' ? 'Clear' : 'Return'}
        busy={busy}
        onClose={() => setAct(null)}
        onConfirm={(t) => void decide(t)}
      />
      <NcrMarkModal open={ncr} onClose={() => setNcr(false)} />
    </div>
  )
}
