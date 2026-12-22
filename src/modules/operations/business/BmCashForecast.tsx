// BM / FFM site cash forecast (`/operations/bm-cash-forecast`, FFM view at `?kind=ffm`). Same store, rules and server
// calls (/forecast/cash) as the current page: daily entry (add / edit a Draft or Rejected row), duplicate and eligibility
// checks, reason when the revised indent differs, bulk Submit / Approve / Reject with maker-checker, CSV export.
// Filters are applied with Search (as before) and kept in the URL with the search box, page and rows per page.
import { useMemo, useState } from 'react'
import { apiEnabled, apiForecastStatus, apiSaveForecast, forecastLoader } from '@/data/payoutApi'
import { downloadCsv } from '@/lib/export'
import { useAccess } from '@/lib/access'
import { useSites } from '@/data/network'
import { businessStore, fromPaise, logPayout, pid, sumP, useBusiness, type ForecastRow, nowIso } from '@/data/payout'
import { checkerBlock, metaOf, parseRupees, rupeesInput, touchMeta, useBmLocal } from '@/modules/payouts/business/bmStore'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  Badge,
  Button,
  Card,
  DataTable,
  LinkButton,
  EmptyState,
  Field,
  Input,
  Modal,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { onSelect } from '../shared'
import { useMasterLabel, useMasterOptions } from '@/lib/masters'
import { FilterField, FilterText, FiltersButton } from '@/modules/setup/workflow/shared'
import { ForecastSwitch, OpsFrame, StatusTag, TotalsBar, dmy, rs, selectColumn, tableNum, useCanReadPayout } from './common'
import { RupeeText } from '@/ds/RupeeInput'
import { todayIso } from '@/lib/format'
import { currentUserName } from '@/lib/auth'

/** client 14.12.2026 (4:33 pm): BM Cash Forecast and SF (self funding) Cash Forecast, one page with tabs. */
type Kind = 'BM' | 'FFM' | 'SF'
type Filters = { date: string; bank: string; state: string; city: string; atm: string; status: string }
type Entry = {
  id: string | null
  atmId: string
  cra: string
  morning: string
  dispensed: string
  today: string
  required: string
  reason: string
}
const EMPTY_ENTRY: Entry = { id: null, atmId: '', cra: 'CMS', morning: '', dispensed: '', today: '0', required: '', reason: '' }
const CRA = ['CMS', 'SIS', 'Writer', 'Brinks', 'Other']
const STATUSES: ForecastRow['status'][] = ['Draft', 'Submitted', 'Approved', 'Rejected']
const KEYS = ['kind', 'date', 'bank', 'state', 'city', 'atm', 'status', 'q'] as const

export default function BmCashForecast({ defaultKind = 'BM' }: { defaultKind?: 'BM' | 'SF' }) {
  const b = useBusiness()
  const sites = useSites()
  const local = useBmLocal()
  const toast = useToast()
  // RBAC phase 6: approve / reject = chain ops.forecasting.cash · Approve (legacy / shadow → shown as today)
  const { canChain } = useAccess()
  const canDecide = canChain('ops.forecasting.cash', 'Approve', true)
  const { values, page, update } = useUrlFilters(KEYS)
  const [limit, setLimit] = usePageSize(10)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const kind: Kind = values.kind === 'ffm' ? 'FFM' : values.kind === 'sf' ? 'SF' : values.kind === 'bm' ? 'BM' : defaultKind
  const latest = useMemo(
    () =>
      b.forecasts
        .map((f) => f.date)
        .sort()
        .reverse()[0] ?? todayIso(),
    [b.forecasts],
  )
  const applied: Filters = {
    date: values.date || latest,
    bank: values.bank || 'all',
    state: values.state || 'all',
    city: values.city || 'all',
    atm: values.atm,
    status: values.status || 'all',
  }
  const appliedKey = JSON.stringify(applied)
  const [entry, setEntry] = useState<Entry>(EMPTY_ENTRY)
  // Masters: 'craAgencies' — stored short code (CMS / SIS …), full name as label; CRA = offline fallback
  const craOptions = useMasterOptions('craAgencies', { current: entry.cra || undefined, fallback: CRA }).options
  const craLabel = useMasterLabel('craAgencies')
  const [entryErr, setEntryErr] = useState<Record<string, string>>({})
  const [sel, setSel] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const [entryOpen, setEntryOpen] = useState(false)

  // The BM site register (/payout/bm/sites) is payout data. Roles that cannot read it use the Site Master type,
  // which is the rule the server applies when a forecast is saved (forecast/service.ts eligibleSite).
  const bmRegister = useCanReadPayout()
  const siteMap = useMemo(() => new Map(sites.sites.map((s) => [s.atmId, s])), [sites.sites])
  const eligibleAtms = useMemo(
    () =>
      kind === 'BM' && bmRegister
        ? b.bmSites.filter((s) => s.approval === 'Approved' && s.status === 'Active').map((s) => s.atmId)
        : sites.sites.filter((s) => s.siteType === kind).map((s) => s.atmId),
    [kind, bmRegister, b.bmSites, sites.sites],
  )
  const kindRows = useMemo(() => b.forecasts.filter((f) => f.kind === kind), [b.forecasts, kind])
  const opts = useMemo(
    () => ({
      banks: [...new Set(kindRows.map((r) => r.bank))].sort(),
      states: [...new Set(kindRows.map((r) => r.state))].sort(),
      cities: [...new Set(kindRows.filter((r) => applied.state === 'all' || r.state === applied.state).map((r) => r.city))].sort(),
    }),
    [kindRows, applied.state],
  )

  const rows = useMemo(() => {
    const s = values.q.trim().toLowerCase()
    const a = applied
    return kindRows.filter(
      (r) =>
        r.date === a.date &&
        (a.bank === 'all' || r.bank === a.bank) &&
        (a.state === 'all' || r.state === a.state) &&
        (a.city === 'all' || r.city === a.city) &&
        (a.status === 'all' || r.status === a.status) &&
        (!a.atm.trim() || r.atmId.toLowerCase().includes(a.atm.trim().toLowerCase())) &&
        (!s || `${r.atmId} ${r.city} ${r.bank} ${r.state} ${r.nodalBranch}`.toLowerCase().includes(s)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kindRows, appliedKey, values.q])

  const kpi = useMemo(() => {
    const siteCount =
      kind === 'BM' && bmRegister
        ? b.bmSites.filter(
            (s) =>
              s.status === 'Active' &&
              s.approval === 'Approved' &&
              (applied.state === 'all' || s.state === applied.state) &&
              (applied.city === 'all' || s.city === applied.city),
          ).length
        : sites.sites.filter(
            (s) =>
              s.siteType === kind &&
              (applied.state === 'all' || s.state === applied.state) &&
              (applied.city === 'all' || s.district === applied.city),
          ).length
    return {
      siteCount,
      morning: sumP(rows.map((r) => r.morningBalance)),
      dispensed: sumP(rows.map((r) => r.dispensed)),
      today: sumP(rows.map((r) => r.todaysIndent)),
      required: sumP(rows.map((r) => r.requiredIndent)),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, kind, bmRegister, b.bmSites, sites.sites, applied.state, applied.city])

  const put = (k: keyof Filters) => (v: string) => {
    update({ [k]: v === 'all' || (k === 'date' && v === latest) ? '' : v, ...(k === 'state' ? { city: '' } : {}) })
    setSel(new Set())
  }
  const set = (k: keyof Filters) => onSelect(put(k))
  const switchKind = (k: Kind) => {
    update({ kind: k.toLowerCase() === defaultKind.toLowerCase() ? '' : k.toLowerCase() })
    setEntry(EMPTY_ENTRY)
    setEntryErr({})
    setSel(new Set())
  }

  const saveEntry = async () => {
    const e: Record<string, string> = {}
    const v = {
      morning: parseRupees(entry.morning),
      dispensed: parseRupees(entry.dispensed),
      today: parseRupees(entry.today || '0'),
      required: parseRupees(entry.required),
    }
    if (!applied.date) e.atmId = 'Pick a forecast date first'
    if (!entry.atmId) e.atmId = `Select a ${kind} ATM`
    else if (!eligibleAtms.includes(entry.atmId)) e.atmId = `${entry.atmId} is not an active ${kind} site`
    if (!Number.isFinite(v.morning) || v.morning < 0) e.morning = 'Invalid amount'
    if (!Number.isFinite(v.dispensed) || v.dispensed < 0) e.dispensed = 'Invalid amount'
    if (!Number.isFinite(v.today) || v.today < 0) e.today = 'Invalid amount'
    if (!Number.isFinite(v.required) || v.required <= 0) e.required = 'Required revised indent must be > 0'
    if (Number.isFinite(v.required) && Number.isFinite(v.today) && v.required !== v.today && !entry.reason.trim())
      e.reason = 'Reason is required when the revised indent differs'
    if (!entry.id && entry.atmId && b.forecasts.some((f) => f.kind === kind && f.date === applied.date && f.atmId === entry.atmId))
      e.atmId = `${entry.atmId} already has a forecast for ${dmy(applied.date)}: edit it in the list`
    setEntryErr(e)
    if (Object.keys(e).length) return
    const site = siteMap.get(entry.atmId)
    const bm = b.bmSites.find((s) => s.atmId === entry.atmId)
    const base = {
      date: applied.date,
      kind,
      atmId: entry.atmId,
      state: bm?.state ?? site?.state ?? '—',
      city: bm?.city ?? site?.district ?? '—',
      bank: site?.account?.bank ?? 'Axis Bank',
      nodalBranch: bm?.city ?? site?.district ?? '—',
      craFeasibility: entry.cra,
      morningBalance: v.morning,
      dispensed: v.dispensed,
      todaysIndent: v.today,
      requiredIndent: v.required,
      reason: entry.reason.trim(),
    }
    setBusy('save')
    let ok = true
    if (entry.id) {
      const id = entry.id
      if (apiEnabled) ok = await apiSaveForecast(id, base)
      else {
        businessStore.set((s) => ({ ...s, forecasts: s.forecasts.map((f) => (f.id === id ? { ...f, ...base, status: 'Draft' } : f)) }))
        touchMeta('forecastMeta', id, 'Edited', `Required indent ${rs(v.required)}`)
      }
      if (ok) toast.success(`Forecast for ${entry.atmId} updated`)
    } else {
      if (apiEnabled) ok = await apiSaveForecast(null, base)
      else {
        const id = pid('FC')
        businessStore.set((s) => ({ ...s, forecasts: [{ id, ...base, status: 'Draft' }, ...s.forecasts] }))
        touchMeta('forecastMeta', id, 'Created')
      }
      if (ok) toast.success(`Forecast for ${entry.atmId} added as Draft`)
    }
    setBusy('')
    if (ok) {
      if (entry.id) setEntryOpen(false)
      setEntry(EMPTY_ENTRY)
    }
  }

  const edit = (r: ForecastRow) => {
    if (r.status === 'Submitted' || r.status === 'Approved') {
      toast.error(`${r.status} forecasts cannot be edited`)
      return
    }
    setEntry({
      id: r.id,
      atmId: r.atmId,
      cra: r.craFeasibility,
      morning: rupeesInput(r.morningBalance),
      dispensed: rupeesInput(r.dispensed),
      today: rupeesInput(r.todaysIndent),
      required: rupeesInput(r.requiredIndent),
      reason: r.reason,
    })
    setEntryErr({})
    setEntryOpen(true)
  }

  const bulk = async (to: 'Submitted' | 'Approved' | 'Rejected') => {
    const chosen = rows.filter((r) => sel.has(r.id))
    if (!chosen.length) {
      toast.error('Select at least one forecast')
      return
    }
    const from: ForecastRow['status'][] = to === 'Submitted' ? ['Draft', 'Rejected'] : ['Submitted']
    let eligible = chosen.filter((r) => from.includes(r.status))
    if (to !== 'Submitted') {
      const blocked = eligible.filter((r) => checkerBlock(metaOf(local, 'forecastMeta', r.id).maker))
      if (blocked.length) toast.error(`${blocked.length} skipped: ${checkerBlock(metaOf(local, 'forecastMeta', blocked[0].id).maker)}`)
      eligible = eligible.filter((r) => !checkerBlock(metaOf(local, 'forecastMeta', r.id).maker))
    }
    const skipped = chosen.length - eligible.length
    if (!eligible.length) {
      toast.error(`No selected forecast can be ${to.toLowerCase()} (needs status ${from.join(' / ')})`)
      return
    }
    const ids = new Set(eligible.map((r) => r.id))
    setBusy(to)
    let ok = true
    if (apiEnabled) ok = await apiForecastStatus([...ids], to)
    else {
      businessStore.set((s) => ({ ...s, forecasts: s.forecasts.map((f) => (ids.has(f.id) ? { ...f, status: to } : f)) }))
      eligible.forEach((r) =>
        touchMeta('forecastMeta', r.id, to, undefined, to === 'Submitted' ? {} : { checker: currentUserName(), checkedAt: nowIso() }),
      )
      logPayout({
        by: currentUserName(),
        area: `${kind} Cash Forecast`,
        ref: applied.date,
        action: `${ids.size} forecast(s) ${to.toLowerCase()}`,
      })
    }
    setBusy('')
    if (!ok) return // the error toast is shown by the data layer; the selection stays for a retry
    setSel(new Set())
    toast.success(`${ids.size} forecast(s) ${to.toLowerCase()}${skipped ? ` · ${skipped} skipped` : ''}`)
  }

  const exportCsv = () => {
    downloadCsv(
      `${kind.toLowerCase()}_cash_forecast_${applied.date}`,
      [
        'ATM ID',
        'State',
        'City',
        'Bank',
        'Nodal Branch',
        'CRA Feasibility',
        'Morning Balance (₹)',
        'Cash Dispensed (₹)',
        "Today's Indent (₹)",
        'Required Revised Indent (₹)',
        'Reason',
        'Status',
      ],
      rows.map((r) => [
        r.atmId,
        r.state,
        r.city,
        r.bank,
        r.nodalBranch,
        r.craFeasibility,
        String(fromPaise(r.morningBalance)),
        String(fromPaise(r.dispensed)),
        String(fromPaise(r.todaysIndent)),
        String(fromPaise(r.requiredIndent)),
        r.reason,
        r.status,
      ]),
    )
  }

  const entrySite = siteMap.get(entry.atmId)
  const entryBm = b.bmSites.find((s) => s.atmId === entry.atmId)
  const setE = (k: keyof Entry) => (v: string) => setEntry((x) => ({ ...x, [k]: v }))
  const visible = rows.slice((page - 1) * limit, page * limit)

  const closeEntry = () => {
    setEntry(EMPTY_ENTRY)
    setEntryErr({})
    setEntryOpen(false)
  }

  // UAT 16.12.2026: the SF view is the "SF daily forecast" section of the merged ALF Forecast page
  return (
    <OpsFrame
      title={kind === 'SF' ? 'ALF Forecast · SF daily forecast' : `${kind} Cash Forecast`}
      crumb={kind === 'SF' ? 'ALF Forecast' : `${kind} Cash Forecast`}
      fill
      meta={
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <span title={`Forecast date ${dmy(applied.date)}`}>
            <Badge tone="brand">{dmy(applied.date)}</Badge>
          </span>
          <span title="Total fund required (required revised indent) for the filtered forecasts">
            <Badge tone="success">{rs(kpi.required)} required</Badge>
          </span>
        </span>
      }
      actions={
        <>
          {/* the ALF register holds the additional loading fund requests raised from these forecasts */}
          <LinkButton to="/operations/alf" size="sm" variant="brand-outline" icon="listChecks">
            ALF register
          </LinkButton>
          <ForecastSwitch value={kind} onChange={switchKind} />
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => void forecastLoader.reload()}>
            Refresh
          </Button>
          <Button size="sm" icon="plus" onClick={() => (setEntry(EMPTY_ENTRY), setEntryErr({}), setEntryOpen(true))}>
            Add forecast
          </Button>
        </>
      }
    >
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['forecast', 'forecasts']}
          view={
            <>
              <Input
                type="date"
                className="w-36! shrink-0"
                value={applied.date}
                title="Forecast date"
                aria-label="Forecast date"
                onChange={set('date')}
              />
              <Select className="w-40! shrink-0" value={applied.status} aria-label="Forecast status" onChange={set('status')}>
                <option value="all">All status</option>
                {STATUSES.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search by ATM ID, city, bank…',
            label: 'Search forecasts',
          }}
        >
          <FiltersButton
            count={[values.bank, values.state, values.city, values.atm].filter(Boolean).length}
            onReset={() => (update({ bank: '', state: '', city: '', atm: '' }), setSel(new Set()))}
          >
            <FilterField label="Bank">
              <Select value={applied.bank} aria-label="Bank" onChange={set('bank')}>
                <option value="all">All banks</option>
                {opts.banks.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="State">
              <Select value={applied.state} aria-label="State" onChange={set('state')}>
                <option value="all">All states</option>
                {opts.states.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="City">
              <Select value={applied.city} aria-label="City" onChange={set('city')}>
                <option value="all">All cities</option>
                {opts.cities.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="ATM ID">
              <FilterText value={applied.atm} onCommit={put('atm')} placeholder="ATM ID" aria-label="ATM ID" />
            </FilterField>
          </FiltersButton>
          <Button className="shrink-0" size="sm" variant="secondary" icon="download" onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-1.5 whitespace-nowrap">
          <span className="text-body font-semibold text-ink">Daily {kind} forecast list</span>
          <span className="ml-auto text-label text-muted">{sel.size} selected</span>
          <Button size="sm" variant="secondary" icon="send" loading={busy === 'Submitted'} onClick={() => void bulk('Submitted')}>
            Submit
          </Button>
          {canDecide ? (
            <>
              <Button size="sm" variant="success-outline" icon="check" loading={busy === 'Approved'} onClick={() => void bulk('Approved')}>
                Approve
              </Button>
              <Button size="sm" variant="danger-outline" icon="x" loading={busy === 'Rejected'} onClick={() => void bulk('Rejected')}>
                Reject
              </Button>
            </>
          ) : null}
        </div>
        <DataTable
          numberFrom={(page - 1) * limit}
          rows={visible}
          rowKey={(r: ForecastRow) => r.id}
          minWidth={1500}
          empty={<EmptyState icon="search" title={`No ${kind} forecasts for ${dmy(applied.date)} with these filters`} />}
          columns={[
            selectColumn(rows, sel, setSel, (r) => r.atmId),
            {
              key: 'atm',
              header: 'ATM ID',
              cell: (r: ForecastRow) => <span className="font-mono font-medium whitespace-nowrap">{r.atmId}</span>,
            },
            { key: 'st', header: 'State', cell: (r: ForecastRow) => <span className="whitespace-nowrap">{r.state}</span> },
            { key: 'city', header: 'City', cell: (r: ForecastRow) => <span className="whitespace-nowrap">{r.city}</span> },
            { key: 'bank', header: 'Bank', cell: (r: ForecastRow) => <span className="whitespace-nowrap">{r.bank}</span> },
            {
              key: 'nb',
              header: 'Nodal branch',
              cell: (r: ForecastRow) => (
                <span className="block max-w-40 truncate" title={r.nodalBranch}>
                  {r.nodalBranch}
                </span>
              ),
            },
            {
              key: 'cra',
              header: 'CRA feasibility',
              cell: (r: ForecastRow) => <span className="whitespace-nowrap">{craLabel(r.craFeasibility)}</span>,
            },
            { key: 'mb', header: 'Morning balance', align: 'right', cell: (r: ForecastRow) => tableNum(r.morningBalance) },
            { key: 'cd', header: 'Cash dispensed', align: 'right', cell: (r: ForecastRow) => tableNum(r.dispensed) },
            { key: 'ti', header: "Today's indent", align: 'right', cell: (r: ForecastRow) => tableNum(r.todaysIndent) },
            {
              key: 'ri',
              header: 'Required revised indent',
              align: 'right',
              cell: (r: ForecastRow) => <span className="font-semibold">{tableNum(r.requiredIndent)}</span>,
            },
            {
              key: 'rs',
              header: 'Reason for revised indent',
              cell: (r: ForecastRow) => (
                <span className="block max-w-[240px] truncate" title={r.reason || undefined}>
                  {r.reason || '—'}
                </span>
              ),
            },
            { key: 'status', header: 'Status', cell: (r: ForecastRow) => <StatusTag status={r.status} /> },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: ForecastRow) => (
                <Button
                  size="sm"
                  icon="edit"
                  aria-label={`Edit ${r.atmId}`}
                  disabled={r.status === 'Submitted' || r.status === 'Approved'}
                  onClick={() => edit(r)}
                  variant="edit-outline"
                >
                  Edit
                </Button>
              ),
            },
          ]}
        />
        {rows.length ? (
          <TotalsBar
            items={[
              ['Total sites', rows.length],
              ['Morning balance', rs(kpi.morning)],
              ['Cash dispensed', rs(kpi.dispensed)],
              ["Today's indent", rs(kpi.today)],
              ['Required revised indent', rs(kpi.required)],
            ]}
          />
        ) : null}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>

      <Modal
        open={entryOpen}
        size="lg"
        onClose={closeEntry}
        title={`${entry.id ? 'Edit' : 'Add'} ${kind} site cash forecast`}
        description={`${entry.id ? 'Editing' : 'New entry'} for ${dmy(applied.date)}`}
        footer={
          <>
            <Button icon="x" variant="secondary" onClick={closeEntry}>
              Close
            </Button>
            {entry.id || entry.atmId ? (
              <Button
                icon="refresh"
                variant="edit-outline"
                onClick={() => {
                  setEntry(EMPTY_ENTRY)
                  setEntryErr({})
                }}
              >
                Reset
              </Button>
            ) : null}
            <Button loading={busy === 'save'} icon={entry.id ? 'check' : 'plus'} onClick={() => void saveEntry()}>
              {entry.id ? 'Update' : 'Add'}
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ATM ID" required error={entryErr.atmId}>
            <Input
              list="fc-atms"
              value={entry.atmId}
              disabled={!!entry.id}
              invalid={!!entryErr.atmId}
              placeholder={`${kind} ATM`}
              onChange={onSelect((v) => setE('atmId')(v.trim()))}
            />
          </Field>
          <datalist id="fc-atms">
            {eligibleAtms.slice(0, 200).map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
          <Field label="CRA feasibility">
            <Select value={entry.cra} onChange={onSelect(setE('cra'))}>
              {craOptions.map((c) => (
                <option key={c.value} value={c.value} disabled={c.inactive && c.value !== entry.cra}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid grid-cols-4 gap-2 text-label sm:col-span-2">
            <span>
              <span className="text-muted">State</span>{' '}
              <span className="block truncate text-ink">{entryBm?.state ?? entrySite?.state ?? '—'}</span>
            </span>
            <span>
              <span className="text-muted">City</span>{' '}
              <span className="block truncate text-ink">{entryBm?.city ?? entrySite?.district ?? '—'}</span>
            </span>
            <span>
              <span className="text-muted">Bank</span>{' '}
              <span className="block truncate text-ink">{entrySite?.account?.bank ?? (entry.atmId ? 'Axis Bank' : '—')}</span>
            </span>
            <span>
              <span className="text-muted">Nodal branch</span>{' '}
              <span className="block truncate text-ink">{entryBm?.city ?? entrySite?.district ?? '—'}</span>
            </span>
          </div>
          <Field label="Morning balance" error={entryErr.morning}>
            <RupeeText aria-label="Morning balance" value={entry.morning} invalid={!!entryErr.morning} onChange={setE('morning')} />
          </Field>
          <Field label="Cash dispensed" error={entryErr.dispensed}>
            <RupeeText aria-label="Cash dispensed" value={entry.dispensed} invalid={!!entryErr.dispensed} onChange={setE('dispensed')} />
          </Field>
          <Field label="Today's indent" error={entryErr.today}>
            <RupeeText aria-label="Today's indent" value={entry.today} invalid={!!entryErr.today} onChange={setE('today')} />
          </Field>
          <Field label="Required revised indent" required error={entryErr.required}>
            <RupeeText
              aria-label="Required revised indent"
              value={entry.required}
              invalid={!!entryErr.required}
              onChange={setE('required')}
            />
          </Field>
          <Field
            label="Reason for revised indent"
            hint="Required when the revised indent differs from today's indent."
            error={entryErr.reason}
            className="sm:col-span-2"
          >
            <Textarea rows={2} value={entry.reason} invalid={!!entryErr.reason} onChange={onSelect(setE('reason'))} />
          </Field>
        </div>
      </Modal>
    </OpsFrame>
  )
}
