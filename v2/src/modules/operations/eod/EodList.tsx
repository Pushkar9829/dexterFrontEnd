// EOD (Routine and Cash Audit, CRM machines): one list with the daily queues as tabs. Replaces the EOD hub,
// the EOD master (/operations/eod/crm) and the exception review queue (/operations/eod/exceptions).
import { useMemo, useState } from 'react'
import { EOD_PAGES, PageSwitch } from '~/shell/PageSwitch'
import { useNavigate } from 'react-router-dom'
import { actorName } from '@/data/workflow'
import { COUNTER_SLIP_RULE, EOD_CATEGORIES, EOD_STAGES, eodLoader, exportEodCsv, reviewExceptionAsync, useEod, type EodRecord, type EodStage } from '@/data/eodStore'
import { nextActionOf } from '@/pages/operations/eod2/flow'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LinkButton, Modal, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { NoAccess, ReasonDialog, StatusPill, contains, day, inr, onSelect, statusLabel, todayIso, when } from '../shared'
import { NcrMarkModal, RolesModal, useEodRights } from './common'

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
const FILTERS = ['tab', 'q', 'type', 'funding', 'stage', 'category', 'from', 'to', 'mobile', 'remark'] as const

export default function EodList({ defaultTab = 'verify' }: { defaultTab?: string }) {
  const { records, history } = useEod()
  const load = eodLoader.use()
  const rights = useEodRights()
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [ncr, setNcr] = useState(false)
  const [roles, setRoles] = useState(false)
  const [act, setAct] = useState<{ r: EodRecord; d: 'Cleared' | 'Returned' } | null>(null)
  const [busy, setBusy] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const tab = TABS.find((t) => t.value === (values.tab || defaultTab)) ?? TABS[0]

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
          contains(values.q, r.id, r.atmId, r.siteId, r.franchiseName, r.docket?.no, r.otc?.code),
      ),
    [records, values.type, values.funding, values.stage, values.category, values.from, values.to, values.mobile, values.remark, values.q],
  )
  const rows = useMemo(() => base.filter(tab.match), [base, tab])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const marksThisMonth = useMemo(() => {
    const monthStart = `${todayIso().slice(0, 8)}01`
    return history.filter((h) => h.source === 'NCR / Perto EOD mark' && h.date >= monthStart).length
  }, [history])
  const moreActive = [values.stage, values.category, values.from || values.to, values.mobile, values.remark].filter(Boolean).length
  const counts = useMemo(() => ({ verify: records.filter(TABS[0].match).length, exceptions: records.filter(TABS[1].match).length }), [records])
  const filtered = Boolean(values.q || values.type || values.funding || values.stage || values.category || values.from || values.to || values.mobile || values.remark)
  const clearAll = () => {
    search.reset()
    // keeps the current tab (one update, so no clear is overwritten)
    update({ q: '', type: '', funding: '', stage: '', category: '', from: '', to: '', mobile: '', remark: '' })
  }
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
        title="EOD"
        singleLine
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>{records.length} requests</Badge>
            {counts.verify ? <Badge tone="warning">{counts.verify} to verify</Badge> : null}
            {counts.exceptions ? <Badge tone="danger">{counts.exceptions} exceptions</Badge> : null}
            <span title="NCR / Perto EOD marks this month">
              <Badge tone="violet">{marksThisMonth} NCR / Perto marks</Badge>
            </span>
          </span>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            <LinkButton to="/operations/eod/monthly" variant="ghost" size="sm" icon="calendar">
              Monthly EOD
            </LinkButton>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => (exportEodCsv(rows), toast.success(`Exported ${rows.length} EOD requests`))}>
                Export CSV
              </Button>
            ) : null}
            {rights.create ? (
              <>
                <Button variant="secondary" size="sm" icon="check" onClick={() => setNcr(true)}>
                  Mark EOD done (NCR / Perto)
                </Button>
                <Button size="sm" icon="plus" onClick={() => navigate('/operations/eod/crm/new')}>
                  Raise EOD
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <PageSwitch items={EOD_PAGES} active="/operations/eod" />

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={tab.value} onChange={onSelect((v) => update({ tab: v === defaultTab ? '' : v }))} aria-label="Queue">
            {TABS.map((t) => (
              <option key={t.value} value={t.value}>
                {t.value === 'all' ? 'All requests' : t.label} ({base.filter(t.match).length})
              </option>
            ))}
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="EOD ID, ATM, site, franchise, docket, OTC" aria-label="Search EOD requests" />
          <Select value={values.type} onChange={onSelect((type) => update({ type }))} aria-label="EOD type">
            <option value="">Any type</option>
            <option value="Routine">Routine</option>
            <option value="Cash Audit">Cash audit</option>
          </Select>
          <Select value={values.funding} onChange={onSelect((funding) => update({ funding }))} aria-label="Funding model">
            <option value="">Any funding</option>
            <option>Full Funding</option>
            <option>Self Funding</option>
          </Select>
          <Button className="!min-w-0 !flex-none" variant={moreActive ? 'secondary' : 'ghost'} size="sm" icon="filter" onClick={() => setMoreOpen(true)}>
            More{moreActive ? ` (${moreActive})` : ''}
          </Button>
          {filtered ? (
            <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
        </div>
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
          columns={[
            {
              key: 'id',
              header: 'EOD',
              cell: (r: EodRecord) => (
                <span className="block whitespace-nowrap">
                  <span className="block font-medium text-brand-700 tabular-nums">{r.id}</span>
                  {r.channel !== 'Mobile App' ? <span className="block text-[11px] text-warning-700">Raised by CRM</span> : null}
                </span>
              ),
            },
            { key: 'type', header: 'Type', cell: (r: EodRecord) => <Badge tone={r.type === 'Routine' ? 'sky' : 'violet'}>{r.type === 'Routine' ? 'Routine' : 'Cash audit'}</Badge> },
            {
              key: 'atm',
              header: 'ATM / site',
              cell: (r: EodRecord) => (
                <span className="block whitespace-nowrap">
                  <span className="block font-medium text-ink">{r.atmId}</span>
                  <span className="block text-[11px] text-muted">{r.siteId}</span>
                </span>
              ),
            },
            { key: 'fr', header: 'Franchise', cell: (r: EodRecord) => <span className="block max-w-[12rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
            { key: 'mob', header: 'Mobile No.', cell: (r: EodRecord) => <span className="whitespace-nowrap tabular-nums">{r.mobileNo || '—'}</span> },
            { key: 'fund', header: 'Funding', cell: (r: EodRecord) => <span className="whitespace-nowrap">{r.funding}</span> },
            { key: 'cat', header: 'Category', cell: (r: EodRecord) => <span className="whitespace-nowrap">{r.category ?? <span className="text-muted">Not needed (SF)</span>}</span> },
            { key: 'date', header: 'EOD date', cell: (r: EodRecord) => <span className="whitespace-nowrap">{day(r.eodDate)}</span> },
            { key: 'rmk', header: 'Remark', cell: (r: EodRecord) => <span className="block max-w-[12rem] truncate text-xs" title={r.remark}>{r.remark || '—'}</span> },
            {
              key: 'slip',
              header: 'Counter slip',
              align: 'right',
              cell: (r: EodRecord) => (
                <span className="block whitespace-nowrap">
                  <span className="block tabular-nums">{inr(r.counterSlip.amount)}</span>
                  <span className={`block text-[11px] ${r.rule.passed ? 'text-success-700' : 'text-danger-700'}`}>{r.rule.passed ? 'Rule passed' : `Rule failed${r.rule.decision ? ` · ${r.rule.decision.toLowerCase()}` : ''}`}</span>
                </span>
              ),
            },
            {
              key: 'dk',
              header: 'Docket / OTC',
              cell: (r: EodRecord) => (
                <span className="block text-xs whitespace-nowrap">
                  <span className="block">{r.docket?.no ?? '—'}</span>
                  <span className="block text-muted">{r.otc?.code ?? '—'}</span>
                </span>
              ),
            },
            { key: 'ev', header: 'Openings', align: 'right', cell: (r: EodRecord) => <span className="tabular-nums">{r.events.length}</span> },
            { key: 'st', header: 'Stage', cell: (r: EodRecord) => <StatusPill status={r.stage} /> },
            exceptionTab
              ? {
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
                }
              : { key: 'next', header: 'Next step', cell: (r: EodRecord) => <span className="block max-w-[14rem] truncate text-xs text-muted" title={nextActionOf(r)}>{nextActionOf(r)}</span> },
            {
              key: 'act',
              header: '',
              align: 'right',
              cell: (r: EodRecord) => {
                if (r.stage !== 'Exception Review' || !rights.verify) return null
                const own = [r.trail.createdBy, r.trail.submittedBy].includes(actorName())
                return (
                  <span className="flex justify-end gap-1 whitespace-nowrap">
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

      <Modal open={moreOpen} size="sm" onClose={() => setMoreOpen(false)} title="More filters" description="Applied as you change them." footer={<Button onClick={() => setMoreOpen(false)}>Done</Button>}>
        <div className="space-y-3">
          <Field label="Stage">
            <Select value={values.stage} onChange={onSelect((stage) => update({ stage }))} aria-label="Stage">
              <option value="">Any stage</option>
              {EOD_STAGES.map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Category">
            <Select value={values.category} onChange={onSelect((category) => update({ category }))} aria-label="Category">
              <option value="">Any category</option>
              {EOD_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Mobile No.">
            <Input inputMode="tel" value={values.mobile} onChange={onSelect((mobile) => update({ mobile }))} placeholder="Enter mobile number" aria-label="Mobile No." />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="EOD Date From">
              <Input type="date" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="EOD Date From" />
            </Field>
            <Field label="EOD Date To">
              <Input type="date" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="EOD Date To" />
            </Field>
          </div>
          <Field label="Remark">
            <Input value={values.remark} onChange={onSelect((remark) => update({ remark }))} placeholder="Search remark" aria-label="Remark" />
          </Field>
        </div>
      </Modal>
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
      <RolesModal open={roles} modules={['Routine EOD', 'Cash Audit EOD', 'Monthly EOD']} onClose={() => setRoles(false)} />
    </div>
  )
}
