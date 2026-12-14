// Monthly EOD (CRM) (`/operations/eod/monthly`): each CRM site's month matched against the consolidated cash of
// its own funding model (CBR master or cash loading master). Same data (`eod2/monthly`), rights, review /
// correct / accept / reconcile / verify / approve actions and CSV export as the current page. Funding, month,
// status, search and the open site live in the URL.
import { useEffect, useMemo, useState } from 'react'
import { apiEnabled } from '@/data/opsApi'
import { useSites } from '@/data/network'
import { crmEodSites, type EodFunding } from '@/data/eodStore'
import type { OpsRights } from '@/pages/operations/eod2/access'
import {
  BALANCE_KEYS, BUSINESS_CLOSE_NOTE, CURRENT_MONTH, FORMULA_PENDING_NOTE, MONTHS, acceptDifferenceAsync, hasVariance, monthDates, saveBalancesAsync, approveMonthlyAsync, buildMonthly, correctDayAsync, exportMonthlyCsv, loadMonthlyRow, monthLabel, monthlyLoadState, reconcileMonthlyAsync, sourceOf, startReviewAsync, useMonthlyMeta, verifyMonthlyAsync,
  type BalanceKey, type MonthlyRow, type MonthlyStatus,
} from '@/pages/operations/eod2/monthly'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { NoAccess, contains, day, inr, onSelect, signedInr } from '../shared'
import { Timeline } from '../kit'
import { RolesModal, useEodRights } from './common'

const STATUSES: MonthlyStatus[] = ['Month open', 'Matched', 'Mismatch', 'Under Review', 'Corrected', 'Verified', 'Approved']
const tone = (s: string) => (s === 'Mismatch' ? 'danger' : s === 'Under Review' ? 'warning' : s === 'Approved' || s === 'Matched' ? 'success' : s === 'Month open' ? 'neutral' : 'info')
const DEFAULT_MONTH = '2026-10' // as in the current page

export default function MonthlyEod() {
  const rights = useEodRights('Monthly EOD')
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const { values, page, update } = useUrlFilters(['fund', 'month', 'status', 'q', 'open', 'var', 'min', 'max', 'state'] as const)
  const [moreOpen, setMoreOpen] = useState(false)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [roles, setRoles] = useState(false)
  const [adding, setAdding] = useState(false)
  const [editRow, setEditRow] = useState<MonthlyRow | null>(null)
  const [delRow, setDelRow] = useState<MonthlyRow | null>(null)
  const funding: EodFunding = values.fund === 'sf' ? 'Self Funding' : 'Full Funding'
  const month = (MONTHS as readonly string[]).includes(values.month) ? values.month : DEFAULT_MONTH

  const all = useMemo(() => crmEodSites(sites).map((s) => buildMonthly(s, month, meta)).filter((r): r is MonthlyRow => !!r), [sites, month, meta])
  const inModel = all.filter((r) => r.funding === funding)
  const bal = (r: MonthlyRow) => r.meta.balances?.actualMachine
  const rows = inModel.filter(
    (r) =>
      (!values.status || r.status === values.status) &&
      contains(values.q, r.atmId, r.siteId, r.franchiseName) &&
      (!values.var || hasVariance(r.meta.balances)) &&
      (!values.state || (r.meta.balances?.state ?? '').toLowerCase() === values.state.toLowerCase()) &&
      (!values.min || (bal(r) != null && bal(r)! >= Number(values.min))) &&
      (!values.max || (bal(r) != null && bal(r)! <= Number(values.max))),
  )
  const dates = monthDates(month)
  const money = (k: BalanceKey) => (r: MonthlyRow) => <span className="whitespace-nowrap tabular-nums">{r.meta.balances?.[k] != null ? inr(r.meta.balances[k]) : '—'}</span>
  const varCell = (k: 'openPhys' | 'closePhys', dms: 'openDms' | 'closeDms') => (r: MonthlyRow) => {
    const b = r.meta.balances
    const differs = b && b[k] != null && (b[k] ?? 0) !== (b[dms] ?? 0)
    return <span className={`whitespace-nowrap tabular-nums ${differs ? 'font-semibold text-warning-700' : ''}`}>{b?.[k] != null ? inr(b[k]) : '—'}</span>
  }
  const moreActive = [values.var, values.min, values.max, values.state].filter(Boolean).length
  const states = [...new Set(inModel.map((r) => r.meta.balances?.state?.trim()).filter((x): x is string => !!x))].sort()
  const canEdit = rights.reconcile || rights.verify
  const open = values.open ? all.find((r) => r.id === values.open) : undefined
  if (!rights.view) return <NoAccess what="Monthly EOD" />
  const cnt = (s: MonthlyStatus) => inModel.filter((r) => r.status === s).length
  const loadState = apiEnabled ? monthlyLoadState(month) : undefined
  const filtered = Boolean(values.q || values.status || moreActive)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Monthly EOD"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'Monthly EOD' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>CRM</Badge>
            <span title={`${monthLabel(month)} · ${funding} · vs ${sourceOf(funding)}`}>
              <Badge tone="brand">{inModel.length} sites · {monthLabel(month)}</Badge>
            </span>
            {cnt('Mismatch') ? <Badge tone="danger">{cnt('Mismatch')} mismatch</Badge> : null}
            {cnt('Under Review') ? <Badge tone="warning">{cnt('Under Review')} under review</Badge> : null}
            {cnt('Approved') ? <Badge tone="success">{cnt('Approved')} approved</Badge> : null}
          </span>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportMonthlyCsv(rows, `monthly-eod-${funding === 'Full Funding' ? 'cbr' : 'cash-loading'}-${month}`)}>
                Download CSV
              </Button>
            ) : null}
            {canEdit ? (
              <Button size="sm" icon="plus" onClick={() => setAdding(true)}>
                Add Record
              </Button>
            ) : null}
          </>
        }
      />
      {(() => {
        const note = `Monthly EOD data is matched against the consolidated cash of the site's own funding model. Mismatches are highlighted for review and correction. ${BUSINESS_CLOSE_NOTE} ${FORMULA_PENDING_NOTE}`
        return (
          <p className="-mt-1 mb-2 shrink-0 truncate text-[12px] text-muted" title={note}>
            {note}
          </p>
        )
      })()}
      {loadState === 'loading' ? <Alert tone="info" className="mb-2 shrink-0">Loading Monthly EOD for {monthLabel(month)}…</Alert> : null}
      {loadState === 'error' ? <Alert tone="error" className="mb-2 shrink-0">Could not load Monthly EOD for {monthLabel(month)}.</Alert> : null}

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2 [&>*]:min-w-[6.5rem] [&>*]:flex-1">
          <Select value={funding === 'Self Funding' ? 'sf' : 'ff'} onChange={onSelect((v) => update({ fund: v === 'ff' ? '' : v, status: '' }))} aria-label="Funding model">
            <option value="ff">Full Funding (FFM) · {sourceOf('Full Funding')} ({all.filter((r) => r.funding === 'Full Funding').length})</option>
            <option value="sf">Self Funding (SF) · {sourceOf('Self Funding')} ({all.filter((r) => r.funding === 'Self Funding').length})</option>
          </Select>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={search.draft} onChange={search.onChange} placeholder="ATM, site or franchise" aria-label="Search sites" />
          <Select value={month} onChange={onSelect((m) => update({ month: m === DEFAULT_MONTH ? '' : m }))} aria-label="Month">
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </Select>
          <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
            <option value="">All statuses ({inModel.length})</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s} ({cnt(s)})
              </option>
            ))}
          </Select>
          <Button className="!min-w-0 !flex-none" variant={moreActive ? 'secondary' : 'ghost'} size="sm" icon="filter" onClick={() => setMoreOpen(true)}>
            More{moreActive ? ` (${moreActive})` : ''}
          </Button>
          {filtered ? (
            <Button
              className="!min-w-0 !flex-none"
              variant="ghost"
              size="sm"
              icon="x"
              onClick={() => {
                search.reset()
                update({ q: '', status: '', var: '', min: '', max: '', state: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
        </div>
        <DataTable
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: MonthlyRow) => r.id}
          onRowClick={(r: MonthlyRow) => update({ open: r.id, page })}
          minWidth={2600}
          empty={<EmptyState icon={filtered ? 'search' : 'calendar'} title={filtered ? 'No matching sites' : 'No CRM sites for this funding model and month'} />}
          columns={[
            // client 14.12.2026: Sumit's Monthly EOD columns (S.N., ATM ID, FR Name, the balance positions, Action)
            { key: 'sn', header: 'S.N.', align: 'center', cell: (r: MonthlyRow) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
            { key: 'atm', header: 'ATM ID', cell: (r: MonthlyRow) => <span className="font-medium whitespace-nowrap">{r.atmId}</span> },
            { key: 'fr', header: 'FR Name', cell: (r: MonthlyRow) => <span className="block max-w-[12rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
            { key: 'oDms', header: `Machine Balance as per DMS @11:00 PM (${dates.openingDate})`, align: 'right', cell: money('openDms') },
            { key: 'oPhys', header: `Physical Balance as per FR @11:00 PM (${dates.openingDate})`, align: 'right', cell: varCell('openPhys', 'openDms') },
            { key: 'oOv', header: `Actual Overage as on ${dates.openingDate}`, align: 'right', cell: money('openOverage') },
            { key: 'hpy', header: `HPY Gen Fund ${dates.monthYear}`, align: 'right', cell: money('hpyFund') },
            { key: 'frl', header: `FR Loading Fund ${dates.monthYear}`, align: 'right', cell: money('frLoading') },
            { key: 'apna', header: `Apna App Dispenser Fund ${dates.monthYear}`, align: 'right', cell: money('apnaDispense') },
            { key: 'am', header: `Actual Machine Balance ${dates.closingDate}`, align: 'right', cell: money('actualMachine') },
            { key: 'cDms', header: `Machine Balance as per DMS @11:00 PM (${dates.closingDate})`, align: 'right', cell: money('closeDms') },
            { key: 'cPhys', header: `Physical Balance as per FR @11:00 PM (${dates.closingDate})`, align: 'right', cell: varCell('closePhys', 'closeDms') },
            { key: 'cOv', header: `Actual Overage as on ${dates.closingDate}`, align: 'right', cell: money('closeOverage') },
            { key: 'st', header: 'Status', cell: (r: MonthlyRow) => <Badge tone={tone(r.status)} dot>{r.status}</Badge> },
            {
              key: 'act',
              header: 'Action',
              align: 'center',
              cell: (r: MonthlyRow) => (
                <span className="flex justify-center gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="ghost" icon="eye" aria-label={`View ${r.atmId}`} title="View" onClick={() => update({ open: r.id, page })} />
                  {canEdit && !r.meta.verifiedBy ? <Button size="sm" variant="ghost" icon="edit" aria-label={`Edit ${r.atmId}`} title="Edit Record" onClick={() => setEditRow(r)} /> : null}
                  {canEdit && !r.meta.verifiedBy && hasBalances(r) ? <Button size="sm" variant="ghost" icon="trash" aria-label={`Delete ${r.atmId}`} title="Delete Record" onClick={() => setDelRow(r)} /> : null}
                </span>
              ),
            },
          ]}
        />
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
      <RolesModal open={roles} modules={['Monthly EOD']} onClose={() => setRoles(false)} />
      {adding ? (
        <AddRecordModal
          rows={inModel.filter((r) => !r.meta.verifiedBy)}
          onPick={(r) => {
            setAdding(false)
            setEditRow(r)
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {editRow ? <BalancesModal row={editRow} onClose={() => setEditRow(null)} /> : null}
      {delRow ? <DeleteRecordModal row={delRow} onClose={() => setDelRow(null)} /> : null}
      <Modal open={moreOpen} size="sm" onClose={() => setMoreOpen(false)} title="More filters" description="Applied as you change them." footer={<Button onClick={() => setMoreOpen(false)}>Done</Button>}>
        <div className="space-y-3">
          <Field label="Discrepancy / Variance">
            <Select value={values.var} onChange={onSelect((v) => update({ var: v }))} aria-label="Discrepancy / Variance">
              <option value="">All records</option>
              <option value="1">Show Variance Only</option>
            </Select>
          </Field>
          <Field label="State">
            <Select value={values.state} onChange={onSelect((state) => update({ state }))} aria-label="State">
              <option value="">All states</option>
              {states.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Min Machine Balance (₹)">
            <Input type="number" min={0} placeholder="e.g. 200000" value={values.min} onChange={onSelect((min) => update({ min }))} aria-label="Min Machine Balance (₹)" />
          </Field>
          <Field label="Max Machine Balance (₹)">
            <Input type="number" min={0} placeholder="e.g. 800000" value={values.max} onChange={onSelect((max) => update({ max }))} aria-label="Max Machine Balance (₹)" />
          </Field>
        </div>
      </Modal>
      {open ? <MonthlyDetail key={open.id} row={open} rights={rights} onClose={() => update({ open: '', page })} /> : null}
    </div>
  )
}

function MonthlyDetail({ row, rights, onClose }: { row: MonthlyRow; rights: OpsRights; onClose: () => void }) {
  const toast = useToast()
  const [onlyMismatch, setOnlyMismatch] = useState(row.mismatchDays > 0)
  const [edit, setEdit] = useState<{ date: string; mode: 'correct' | 'accept' } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [balOpen, setBalOpen] = useState(false)
  const canFix = rights.reconcile || rights.verify || rights.approve
  useEffect(() => {
    if (apiEnabled) void loadMonthlyRow(row.siteId, row.month).catch(() => undefined)
  }, [row.siteId, row.month])
  const days = onlyMismatch ? row.days.filter((d) => d.mismatch || d.corrected || d.accepted) : row.days
  // in API mode the data layer already shows the server error, as in the current page
  const run = async (key: string, fn: () => Promise<string | null>, ok: string, after?: () => void) => {
    setBusy(key)
    const e = await fn()
    setBusy(null)
    if (e) {
      if (!apiEnabled) toast.error(e)
      return
    }
    toast.success(ok)
    after?.()
  }
  const log = [
    ...row.meta.reviews,
    ...row.meta.corrections.map((c) => ({ at: c.at, by: c.by, text: `Corrected ${day(c.date)} ${c.field}: ${inr(c.old)} → ${inr(c.value)} · ${c.reason}` })),
    ...row.meta.accepted.map((a) => ({ at: a.at, by: a.by, text: `Accepted difference on ${day(a.date)} · ${a.reason}` })),
    ...(row.meta.verifiedAt ? [{ at: row.meta.verifiedAt, by: row.meta.verifiedBy!, text: 'Verified' }] : []),
    ...(row.meta.approvedAt ? [{ at: row.meta.approvedAt, by: row.meta.approvedBy!, text: 'Approved' }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at))

  return (
    <Modal
      open
      size="2xl"
      title={`Monthly EOD · ${row.atmId} · ${monthLabel(row.month)}`}
      description={`${row.franchiseName} · ${row.funding} → ${row.source}`}
      onClose={onClose}
      footer={
        <>
          {rights.verify && !row.meta.verifiedBy ? (
            <Button icon="checkCircle" loading={busy === 'verify'} disabled={row.mismatchDays > 0 || row.status === 'Month open'} title={row.mismatchDays > 0 ? 'Resolve the mismatch days first' : undefined} onClick={() => void run('verify', () => verifyMonthlyAsync(row), 'Monthly EOD verified. An approval task was created.')}>
              Verify
            </Button>
          ) : null}
          {rights.approve && row.meta.verifiedBy && !row.meta.approvedBy ? (
            <Button icon="lock" loading={busy === 'approve'} onClick={() => void run('approve', () => approveMonthlyAsync(row), 'Monthly EOD approved')}>
              Approve
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="overflow-hidden rounded-lg border border-line">
          <DetailList
            items={[
              { label: 'Status', value: <Badge tone={tone(row.status)} dot>{row.status}</Badge> },
              { label: 'Source (auto)', value: row.source },
              { label: 'Source feed', value: row.sourceOrigin },
              { label: 'Mismatch days', value: <b className={row.mismatchDays ? 'text-danger-700' : 'text-success-700'}>{row.mismatchDays}</b> },
              { label: 'Source: loaded / dispensed', value: `${inr(row.totals.source.loaded)} / ${inr(row.totals.source.dispensed)}` },
              { label: 'EOD: loaded / dispensed', value: `${inr(row.totals.eod.loaded)} / ${inr(row.totals.eod.dispensed)}` },
              { label: 'Closing: source / EOD', value: `${inr(row.totals.source.closing)} / ${inr(row.totals.eod.closing)}` },
              { label: 'Verified / approved', value: `${row.meta.verifiedBy ?? '—'} / ${row.meta.approvedBy ?? '—'}` },
            ]}
          />
        </div>
        <Card>
          <CardHeader
            title="Monthly balances"
            description={row.meta.balances?.by ? `Saved by ${row.meta.balances.by}` : 'Opening position, fund movements and closing position for the month'}
            action={
              (rights.reconcile || rights.verify) && !row.meta.verifiedBy ? (
                <Button size="sm" variant="secondary" icon={row.meta.balances ? 'edit' : 'plus'} onClick={() => setBalOpen(true)}>
                  {row.meta.balances ? 'Edit balances' : 'Add balances'}
                </Button>
              ) : null
            }
          />
          {row.meta.balances ? (
            <DetailList
              items={(() => {
                const d = monthDates(row.month)
                const b = row.meta.balances!
                return [
                  { label: `Machine Balance as per DMS (${d.openingDate})`, value: inr(b.openDms) },
                  { label: `Physical Balance as per FR (${d.openingDate})`, value: inr(b.openPhys) },
                  { label: `Actual Overage on ${d.openingDate}`, value: inr(b.openOverage) },
                  { label: 'HPY Gen Fund', value: inr(b.hpyFund) },
                  { label: 'FR Loading Fund', value: inr(b.frLoading) },
                  { label: 'Apna App Dispenser Fund', value: inr(b.apnaDispense) },
                  { label: 'Actual Machine Balance', value: inr(b.actualMachine) },
                  { label: 'DMS Balance (Closing)', value: inr(b.closeDms) },
                  { label: 'Physical Balance (Closing)', value: inr(b.closePhys) },
                  { label: 'Actual Overage (Closing)', value: inr(b.closeOverage) },
                  b.state ? { label: 'State', value: b.state } : null,
                ]
              })()}
            />
          ) : (
            <p className="px-4 py-3 text-[13px] text-muted">No balances recorded for this month yet.</p>
          )}
        </Card>
        {row.status === 'Month open' ? <Alert tone="info">{monthLabel(CURRENT_MONTH)} is still running. Verification opens after month end.</Alert> : null}
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={onlyMismatch} onChange={(e) => setOnlyMismatch(e.target.checked)} className="accent-brand-600" /> Show only mismatch / corrected days
        </label>
        <div className="max-h-[360px] overflow-auto rounded-lg border border-line">
          <DataTable
            rows={days}
            rowKey={(d: MonthlyRow['days'][number]) => d.date}
            minWidth={1000}
            empty={<EmptyState icon="checkCircle" title="No mismatch days" description="All days match the source." />}
            columns={[
              { key: 'date', header: 'Date', cell: (d: MonthlyRow['days'][number]) => <span className="whitespace-nowrap">{day(d.date)}</span> },
              { key: 'open', header: 'Opening', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.opening) },
              { key: 'sl', header: 'Src loaded', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.loaded) },
              { key: 'el', header: 'EOD loaded', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="loaded" /> },
              { key: 'sd', header: 'Src dispensed', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.dispensed) },
              { key: 'ed', header: 'EOD dispensed', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="dispensed" /> },
              { key: 'sc', header: 'Src closing', align: 'right', cell: (d: MonthlyRow['days'][number]) => inr(d.source.closing) },
              { key: 'ec', header: 'EOD closing', align: 'right', cell: (d: MonthlyRow['days'][number]) => <Bad d={d} k="closing" /> },
              {
                key: 'delta',
                header: 'Δ',
                align: 'right',
                cell: (d: MonthlyRow['days'][number]) => {
                  const delta = d.eod.closing - d.source.closing
                  return <span className={delta !== 0 ? 'text-danger-700' : ''}>{signedInr(delta)}</span>
                },
              },
              {
                key: 'note',
                header: 'Note',
                cell: (d: MonthlyRow['days'][number]) => (
                  <span className="block max-w-[200px] text-[11px] whitespace-normal text-muted">
                    {d.mismatch ? <span className="font-semibold text-danger-700">Mismatch</span> : null}
                    {d.corrected ? <span className="block">Corrected by {d.corrected.by}</span> : null}
                    {d.accepted ? <span className="block text-success-700">Accepted: {d.accepted.reason}</span> : null}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Action',
                cell: (d: MonthlyRow['days'][number]) =>
                  canFix && !row.meta.verifiedBy && (d.mismatch || d.corrected) ? (
                    <span className="flex gap-1">
                      <Button size="sm" variant="secondary" onClick={() => setEdit({ date: d.date, mode: 'correct' })}>
                        Correct
                      </Button>
                      {d.mismatch ? (
                        <Button size="sm" variant="ghost" onClick={() => setEdit({ date: d.date, mode: 'accept' })}>
                          Accept Δ
                        </Button>
                      ) : null}
                    </span>
                  ) : null,
              },
            ]}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <Card>
            <CardHeader title="Review / correction workflow" />
            <div className="space-y-2 p-4">
              {canFix && !row.meta.verifiedBy ? (
                <>
                  <Field label="Review note">
                    <Textarea rows={3} value={note} onChange={onSelect(setNote)} placeholder="e.g. Checked CBR consolidated report; franchise to confirm 14-Oct closing" />
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" loading={busy === 'review'} onClick={() => void run('review', () => startReviewAsync(row, note), 'Review note added. A resolution task was created.', () => setNote(''))}>
                      Add review note
                    </Button>
                    {apiEnabled && rights.reconcile ? (
                      <Button size="sm" variant="secondary" loading={busy === 'reco'} onClick={() => void run('reco', () => reconcileMonthlyAsync(row, note), 'Reconciliation note saved', () => setNote(''))}>
                        Save as reconciliation (Finance)
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="text-[13px] text-muted">{row.meta.verifiedBy ? 'Verified months are locked.' : 'View only for your role.'}</p>
              )}
            </div>
          </Card>
          <Card>
            <CardHeader title="History" />
            <div className="p-4">
              <Timeline items={log} empty="No reviews or corrections yet." />
            </div>
          </Card>
        </div>
        <p className="text-[11px] text-muted">The source is read-only here; corrections change the Monthly EOD declaration, never the {row.source}.</p>
      </div>
      {edit ? <FixModal key={`${edit.date}-${edit.mode}`} row={row} date={edit.date} mode={edit.mode} onClose={() => setEdit(null)} /> : null}
      {balOpen ? <BalancesModal row={row} onClose={() => setBalOpen(false)} /> : null}
    </Modal>
  )
}

function Bad({ d, k }: { d: MonthlyRow['days'][number]; k: 'loaded' | 'dispensed' | 'closing' }) {
  const bad = d.eod[k] !== d.source[k] && !d.accepted
  return <span className={bad ? 'font-semibold text-danger-700' : ''}>{inr(d.eod[k])}</span>
}

function FixModal({ row, date, mode, onClose }: { row: MonthlyRow; date: string; mode: 'correct' | 'accept'; onClose: () => void }) {
  const toast = useToast()
  const d = row.days.find((x) => x.date === date)!
  const [field, setField] = useState<'closing' | 'loaded' | 'dispensed'>(d.eod.closing !== d.source.closing ? 'closing' : d.eod.loaded !== d.source.loaded ? 'loaded' : 'dispensed')
  const [value, setValue] = useState(String(d.source[field]))
  const [reason, setReason] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const e = mode === 'correct' ? await correctDayAsync(row, date, field, Number(value), reason) : await acceptDifferenceAsync(row, date, reason)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(mode === 'correct' ? `Corrected ${day(date)} ${field}` : `Difference on ${day(date)} accepted`)
    onClose()
  }
  return (
    <Modal
      open
      title={mode === 'correct' ? `Correct EOD value · ${day(date)}` : `Accept difference · ${day(date)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <div className="space-y-3">
        {mode === 'correct' ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Field">
              <Select
                value={field}
                onChange={onSelect((v) => {
                  const f = v as typeof field
                  setField(f)
                  setValue(String(d.source[f]))
                })}
              >
                <option value="closing">Closing</option>
                <option value="loaded">Loaded</option>
                <option value="dispensed">Dispensed</option>
              </Select>
            </Field>
            <Field label={`EOD ${field} (₹)`} hint={`Now ${inr(d.eod[field])}, source ${inr(d.source[field])}`}>
              <Input type="number" value={value} onChange={onSelect(setValue)} />
            </Field>
          </div>
        ) : null}
        <Field label={mode === 'correct' ? 'Correction reason' : 'Why is the difference accepted?'} required>
          <Textarea rows={3} value={reason} onChange={onSelect(setReason)} />
        </Field>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

/** "Add / Edit Monthly EOD Record" (Sumit 8d8afe2): month balance positions for the site, saved on the month's record. */
function BalancesModal({ row, onClose }: { row: MonthlyRow; onClose: () => void }) {
  const toast = useToast()
  const d = monthDates(row.month)
  const init = row.meta.balances
  const [f, setF] = useState<Record<BalanceKey, string>>(
    () => Object.fromEntries(BALANCE_KEYS.map((k) => [k, init?.[k] != null ? String(init[k]) : k === 'openOverage' || k === 'closeOverage' ? '0' : ''])) as Record<BalanceKey, string>,
  )
  const [state, setState] = useState(init?.state ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const num = (k: BalanceKey, label: string, placeholder: string) => (
    <Field label={label}>
      <Input type="number" value={f[k]} placeholder={placeholder} onChange={onSelect((v) => setF((p) => ({ ...p, [k]: v })))} />
    </Field>
  )
  const save = async () => {
    if (!state.trim()) return setErr('Please enter State')
    const b: Partial<Record<BalanceKey, number>> & { state?: string } = { state }
    for (const k of BALANCE_KEYS) if (f[k].trim() !== '') b[k] = Number(f[k]) || 0
    setBusy(true)
    const e = await saveBalancesAsync(row, b)
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`${init ? 'Updated' : 'Added'} EOD record for ${row.atmId}`)
    onClose()
  }
  const head = (t: string) => <p className="text-[12px] font-semibold tracking-wide text-brand-700 uppercase">{t}</p>
  return (
    <Modal
      open
      size="xl"
      title={init ? 'Edit Monthly EOD Record' : 'Add Monthly EOD Record'}
      description={init ? `Updating record for ATM ${row.atmId} · ${d.monthYear}` : `Enter details for ${row.funding === 'Full Funding' ? 'FFM' : 'SF'} monthly EOD record`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={busy} onClick={() => void save()}>{init ? 'Update Record' : 'Save Record'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {head('Site & Identity Details')}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Funding Type" required>
            <Input value={row.funding === 'Full Funding' ? 'Full Funding (FFM)' : 'Self Funding (SF)'} readOnly disabled />
          </Field>
          <Field label="Month & Year" required>
            <Input value={d.monthYear} readOnly disabled />
          </Field>
          <Field label="State" required>
            <Input value={state} placeholder="e.g. Uttar Pradesh" onChange={onSelect(setState)} />
          </Field>
          <Field label="ATM ID" required>
            <Input value={row.atmId} readOnly disabled />
          </Field>
          <Field label="Site ID" required>
            <Input value={row.siteId} readOnly disabled />
          </Field>
          <Field label="Franchise Name (FR Name)" required>
            <Input value={row.franchiseName} readOnly disabled />
          </Field>
        </div>
        {head(`Opening Balance Position (${d.openingDate} @ 11:00 PM)`)}
        <div className="grid gap-3 sm:grid-cols-3">
          {num('openDms', 'Machine Balance as per DMS (₹)', 'e.g. 500000')}
          {num('openPhys', 'Physical Balance as per FR (₹)', 'e.g. 500000')}
          {num('openOverage', `Actual Overage on ${d.openingDate} (₹)`, 'e.g. 0')}
        </div>
        {head(`Fund Movements (${d.monthYear})`)}
        <div className="grid gap-3 sm:grid-cols-3">
          {num('hpyFund', 'HPY Gen Fund (₹)', 'e.g. 150000')}
          {num('frLoading', 'FR Loading Fund (₹)', 'e.g. 200000')}
          {num('apnaDispense', 'Apna App Dispenser Fund (₹)', 'e.g. 180000')}
        </div>
        {head(`Closing Balance Position (${d.closingDate} @ 11:00 PM)`)}
        <div className="grid gap-3 sm:grid-cols-4">
          {num('actualMachine', 'Actual Machine Balance (₹)', 'e.g. 480000')}
          {num('closeDms', 'DMS Balance (Closing) (₹)', 'e.g. 480000')}
          {num('closePhys', 'Physical Balance (Closing) (₹)', 'e.g. 480000')}
          {num('closeOverage', 'Actual Overage (Closing) (₹)', 'e.g. 0')}
        </div>
        {err ? <Alert tone="error">{err}</Alert> : null}
      </div>
    </Modal>
  )
}

const hasBalances = (r: MonthlyRow) => BALANCE_KEYS.some((k) => r.meta.balances?.[k] != null)

/** Sumit's "Add Record": pick the ATM, then fill its monthly balance positions. */
function AddRecordModal({ rows, onPick, onClose }: { rows: MonthlyRow[]; onPick: (r: MonthlyRow) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const shown = rows.filter((r) => contains(q, r.atmId, r.siteId, r.franchiseName)).slice(0, 60)
  return (
    <Modal open size="md" title="Add Monthly EOD Record" description="Choose the ATM for this month; ATMs already verified are locked." onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Cancel</Button>}>
      <div className="space-y-2">
        <Input value={q} autoFocus placeholder="Search ATM ID, site or franchise" onChange={onSelect(setQ)} />
        <ul className="max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
          {shown.length ? (
            shown.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(r)} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] hover:bg-brand-50">
                  <span className="min-w-0 truncate">
                    <span className="font-semibold">{r.atmId}</span> <span className="text-muted">· {r.franchiseName}</span>
                  </span>
                  <span className="shrink-0 text-[11px] text-subtle">{hasBalances(r) ? 'has record · edit' : r.siteId}</span>
                </button>
              </li>
            ))
          ) : (
            <li className="px-3 py-3 text-center text-[13px] text-muted">No matching ATM</li>
          )}
        </ul>
      </div>
    </Modal>
  )
}

/** Sumit's "Delete Record": clears the month's balance positions (the EOD days themselves stay). */
function DeleteRecordModal({ row, onClose }: { row: MonthlyRow; onClose: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const del = async () => {
    setBusy(true)
    const e = await saveBalancesAsync(row, {})
    setBusy(false)
    if (e) return setErr(e)
    toast.success(`Deleted EOD record for ${row.atmId}`)
    onClose()
  }
  return (
    <Modal
      open
      size="sm"
      title="Delete Monthly EOD Record?"
      description={`${row.atmId} · ${monthLabel(row.month)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" loading={busy} onClick={() => void del()}>Delete</Button>
        </>
      }
    >
      <p className="text-[13px] text-ink-soft">The balance positions entered for this ATM and month are cleared. The daily EOD data and the reconciliation are not touched.</p>
      {err ? <Alert tone="error" className="mt-2">{err}</Alert> : null}
    </Modal>
  )
}
