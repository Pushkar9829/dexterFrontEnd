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
  BUSINESS_CLOSE_NOTE, CURRENT_MONTH, FORMULA_PENDING_NOTE, MONTHS, acceptDifferenceAsync, approveMonthlyAsync, buildMonthly, correctDayAsync, exportMonthlyCsv, loadMonthlyRow, monthLabel, monthlyLoadState, reconcileMonthlyAsync, sourceOf, startReviewAsync, useMonthlyMeta, verifyMonthlyAsync,
  type MonthlyRow, type MonthlyStatus,
} from '@/pages/operations/eod2/monthly'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { Stat, Tabs } from '~/ds/kit'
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
  const { values, page, update } = useUrlFilters(['fund', 'month', 'status', 'q', 'open'] as const)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [roles, setRoles] = useState(false)
  const funding: EodFunding = values.fund === 'sf' ? 'Self Funding' : 'Full Funding'
  const month = (MONTHS as readonly string[]).includes(values.month) ? values.month : DEFAULT_MONTH

  const all = useMemo(() => crmEodSites(sites).map((s) => buildMonthly(s, month, meta)).filter((r): r is MonthlyRow => !!r), [sites, month, meta])
  const inModel = all.filter((r) => r.funding === funding)
  const rows = inModel.filter((r) => (!values.status || r.status === values.status) && contains(values.q, r.atmId, r.siteId, r.franchiseName))
  const open = values.open ? all.find((r) => r.id === values.open) : undefined
  if (!rights.view) return <NoAccess what="Monthly EOD" />
  const cnt = (s: MonthlyStatus) => inModel.filter((r) => r.status === s).length
  const loadState = apiEnabled ? monthlyLoadState(month) : undefined
  const filtered = Boolean(values.q || values.status)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Monthly EOD"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'Monthly EOD' }]}
        meta={<Badge>CRM</Badge>}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="key" onClick={() => setRoles(true)}>
              Who can do what
            </Button>
            {rights.export ? (
              <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={() => exportMonthlyCsv(rows, `monthly-eod-${funding === 'Full Funding' ? 'cbr' : 'cash-loading'}-${month}`)}>
                Export CSV
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-[13px] text-muted">Monthly EOD data is matched against the consolidated cash of the site's own funding model. Mismatches are highlighted for review and correction.</p>
      <div className="mb-3 grid shrink-0 gap-2 md:grid-cols-2">
        <Alert tone="info">{BUSINESS_CLOSE_NOTE}</Alert>
        <Alert tone="warning">{FORMULA_PENDING_NOTE}</Alert>
      </div>
      {loadState === 'loading' ? <Alert tone="info" className="mb-3 shrink-0">Loading Monthly EOD for {monthLabel(month)}…</Alert> : null}
      {loadState === 'error' ? <Alert tone="error" className="mb-3 shrink-0">Could not load Monthly EOD for {monthLabel(month)}.</Alert> : null}

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-7">
        {STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={values.status === s} className="rounded-lg text-left hover:shadow-card" onClick={() => update({ status: values.status === s ? '' : s })}>
            <Stat label={s} value={cnt(s)} className={values.status === s ? 'border-brand-500' : ''} />
          </button>
        ))}
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            className="mb-0! border-b-0!"
            value={funding === 'Self Funding' ? 'sf' : 'ff'}
            onChange={(v: string) => update({ fund: v === 'ff' ? '' : v, status: '' })}
            tabs={[
              { value: 'ff', label: `Full Funding → ${sourceOf('Full Funding')}`, count: all.filter((r) => r.funding === 'Full Funding').length },
              { value: 'sf', label: `Self Funding → ${sourceOf('Self Funding')}`, count: all.filter((r) => r.funding === 'Self Funding').length },
            ]}
          />
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
          <SearchInput className="w-full sm:w-64" value={search.draft} onChange={search.onChange} placeholder="ATM, site or franchise" aria-label="Search sites" />
          <Select className="w-40!" value={month} onChange={onSelect((m) => update({ month: m === DEFAULT_MONTH ? '' : m }))} aria-label="Month">
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </Select>
          <Select className="w-40!" value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          {filtered ? (
            <Button
              variant="ghost"
              size="sm"
              icon="x"
              onClick={() => {
                search.reset()
                update({ q: '', status: '' })
              }}
            >
              Clear
            </Button>
          ) : null}
          <span className="ml-auto text-[12px] text-muted">
            {monthLabel(month)} · {funding} · {rows.length} CRM site(s) · vs {sourceOf(funding)}
          </span>
        </div>
        <DataTable
          rows={rows.slice((page - 1) * limit, page * limit)}
          rowKey={(r: MonthlyRow) => r.id}
          onRowClick={(r: MonthlyRow) => update({ open: r.id, page })}
          minWidth={1250}
          empty={<EmptyState icon={filtered ? 'search' : 'calendar'} title={filtered ? 'No matching sites' : 'No CRM sites for this funding model and month'} />}
          columns={[
            { key: 'atm', header: 'ATM / site', cell: (r: MonthlyRow) => <span className="block"><span className="block font-medium">{r.atmId}</span><span className="block text-[11px] text-muted">{r.siteId}</span></span> },
            { key: 'fr', header: 'Franchise', cell: (r: MonthlyRow) => <span className="block max-w-[12rem] truncate" title={r.franchiseName}>{r.franchiseName}</span> },
            { key: 'src', header: 'Source', cell: (r: MonthlyRow) => <span className="block"><span className="block">{r.source}</span><span className="block max-w-[200px] truncate text-[11px] text-muted" title={r.sourceOrigin}>{r.sourceOrigin}</span></span> },
            { key: 'sc', header: 'Source closing', align: 'right', cell: (r: MonthlyRow) => <span className="tabular-nums">{inr(r.totals.source.closing)}</span> },
            { key: 'ec', header: 'EOD closing', align: 'right', cell: (r: MonthlyRow) => <span className="tabular-nums">{inr(r.totals.eod.closing)}</span> },
            {
              key: 'dc',
              header: 'Δ closing',
              align: 'right',
              cell: (r: MonthlyRow) => {
                const d = r.totals.eod.closing - r.totals.source.closing
                return <span className={`tabular-nums ${d !== 0 ? 'font-medium text-danger-700' : ''}`}>{signedInr(d)}</span>
              },
            },
            { key: 'sl', header: 'Source loaded', align: 'right', cell: (r: MonthlyRow) => <span className="tabular-nums">{inr(r.totals.source.loaded)}</span> },
            { key: 'el', header: 'EOD loaded', align: 'right', cell: (r: MonthlyRow) => <span className={`tabular-nums ${r.totals.eod.loaded !== r.totals.source.loaded ? 'font-medium text-danger-700' : ''}`}>{inr(r.totals.eod.loaded)}</span> },
            { key: 'md', header: 'Mismatch days', align: 'right', cell: (r: MonthlyRow) => <span className={r.mismatchDays > 0 ? 'font-semibold text-danger-700' : ''}>{r.mismatchDays}</span> },
            { key: 'st', header: 'Status', cell: (r: MonthlyRow) => <Badge tone={tone(r.status)} dot>{r.status}</Badge> },
          ]}
        />
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
      <RolesModal open={roles} modules={['Monthly EOD']} onClose={() => setRoles(false)} />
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
                header: '',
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
