// EOD history: CBR history (Full Funding) and Cash loading history (Self Funding) are separate ledgers (§19.1),
// plus the daily EOD compliance check per site. Same data, filters and export as the current page.
import { useMemo, useState } from 'react'
import { EOD_PAGES, PageSwitch } from '@/shell/PageSwitch'
import { Link } from 'react-router-dom'
import { useSites } from '@/data/network'
import {
  crmEodSites,
  dispenserEodSites,
  eodFundingOf,
  exportHistoryCsv,
  frNameOf,
  ledgerOf,
  useEod,
  type HistoryEntry,
} from '@/data/eodStore'
import type { Site } from '@/data/network'
import { counterStore, type CounterClear } from '@/data/cbr'
import { CRISP_SCOPE, Badge, Button, Card, DataTable, EmptyState, Input, PageHeader, Pagination, Select } from '@/ds/ui'
import { Stat, Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { NoAccess, StatusPill, contains, day, inr, onSelect, todayIso, when } from '../shared'
import { NcrMarkModal, useEodRights } from './common'

const FILTERS = ['ledger', 'q', 'machine', 'source', 'from', 'to', 'day'] as const
type Comp = { s: Site; crm: boolean; funding: string; done: boolean; ref?: string; stage?: string }
const yesterday = () => new Date(Date.now() + 5.5 * 3600_000 - 86400_000).toISOString().slice(0, 10)

export default function EodHistory() {
  const { records, history } = useEod()
  const { sites } = useSites()
  const rights = useEodRights()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [ncr, setNcr] = useState(false)
  const counters = counterStore.use()
  const tab =
    values.ledger === 'Cash Loading History' || values.ledger === 'Compliance' || values.ledger === 'Counters'
      ? values.ledger
      : 'CBR History'
  const date = values.day || yesterday()
  // ?source=report (Reports hub link) is the report-mode marker, not a history source filter.
  const src = values.source === 'report' ? '' : values.source

  const ledgerRows = useMemo(
    () =>
      tab === 'Compliance' || tab === 'Counters'
        ? []
        : history.filter(
            (h) =>
              h.ledger === tab &&
              (!values.machine || h.machineType === values.machine) &&
              (!src || h.source === src) &&
              (!values.from || h.date >= values.from) &&
              (!values.to || h.date <= values.to) &&
              contains(values.q, h.atmId, h.siteId, h.refId, h.docketNo, h.otc, frNameOf(h.frId)),
          ),
    [history, tab, values.machine, src, values.from, values.to, values.q],
  )
  const compliance = useMemo<Comp[]>(() => {
    if (tab !== 'Compliance') return []
    return [...crmEodSites(sites), ...dispenserEodSites(sites)]
      .map((s) => {
        const crm = s.machineType === 'CRM'
        const rec = crm ? records.find((r) => r.siteId === s.siteId && r.eodDate === date && r.stage !== 'Rejected') : undefined
        const mark = !crm ? history.find((h) => h.refId === `${s.atmId}|${date}`) : undefined
        return { s, crm, funding: eodFundingOf(s) ?? '—', done: crm ? !!rec : !!mark, ref: rec?.id ?? mark?.id, stage: rec?.stage }
      })
      .filter(
        (x) => contains(values.q, x.s.atmId, x.s.siteId, frNameOf(x.s.frId)) && (!values.machine || x.s.machineType === values.machine),
      )
  }, [tab, sites, records, history, date, values.q, values.machine])

  if (!rights.view) return <NoAccess what="EOD history" />
  const count = (l: string) => history.filter((h) => h.ledger === l).length
  const monthStart = `${todayIso().slice(0, 8)}01`
  const marksThisMonth = history.filter((h) => h.source === 'NCR / Perto EOD mark' && h.date >= monthStart).length
  const marksAll = history.filter((h) => h.source === 'NCR / Perto EOD mark').length
  const kpis = [
    { ledger: 'CBR History', label: 'CBR history entries', value: count('CBR History'), hint: 'Full Funding' },
    { ledger: 'Cash Loading History', label: 'Cash loading history entries', value: count('Cash Loading History'), hint: 'Self Funding' },
    { label: 'NCR / Perto marks (all time)', value: marksAll, hint: 'No docket' },
    { label: 'CRM EODs written', value: history.length - marksAll, hint: 'After cash acknowledgement' },
  ]
  const counterRows = tab === 'Counters' ? counters.filter((c) => contains(values.q, c.atmId, c.make, c.by)) : []
  const total = tab === 'Compliance' ? compliance.length : tab === 'Counters' ? counterRows.length : ledgerRows.length
  const fileOf = (h: HistoryEntry) => records.find((r) => r.id === h.refId)?.counterSlip.file
  const filtered = Boolean(values.q || values.machine || src || values.from || values.to)
  const clearAll = () => {
    search.reset()
    // keeps the ledger tab and the compliance day (one update)
    update({ q: '', machine: '', source: src ? '' : values.source, from: '', to: '' })
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="EOD history"
        singleLine
        meta={<Badge>{marksThisMonth} NCR / Perto marks this month</Badge>}
        actions={
          <>
            {rights.create ? (
              <Button size="sm" icon="check" onClick={() => setNcr(true)}>
                Mark EOD done (NCR / Perto)
              </Button>
            ) : null}
          </>
        }
      />
      <PageSwitch items={EOD_PAGES} active="/operations/crm-eod-request/history" />

      <div className="mb-3 grid shrink-0 grid-cols-2 gap-2 lg:grid-cols-4">
        {kpis.map((k) =>
          k.ledger ? (
            <button
              key={k.label}
              type="button"
              onClick={() => update({ ledger: k.ledger === 'CBR History' ? '' : k.ledger })}
              aria-pressed={tab === k.ledger}
              className={`rounded-lg text-left transition focus-visible:outline-2 focus-visible:outline-brand-500 ${tab === k.ledger ? 'ring-2 ring-brand-200' : 'hover:shadow-card'}`}
            >
              <Stat
                label={k.label}
                value={k.value.toLocaleString('en-IN')}
                hint={k.hint}
                className={tab === k.ledger ? 'border-brand-500' : ''}
              />
            </button>
          ) : (
            <Stat key={k.label} label={k.label} value={k.value.toLocaleString('en-IN')} hint={k.hint} />
          ),
        )}
      </div>

      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="shrink-0 border-b border-line px-3 pt-2">
          <Tabs
            chips
            className="mb-0! border-b-0!"
            value={tab}
            onChange={(v: string) => update({ ledger: v === 'CBR History' ? '' : v })}
            tabs={[
              { value: 'CBR History', label: 'CBR history (Full Funding)', count: count('CBR History') },
              { value: 'Cash Loading History', label: 'Cash loading history (Self Funding)', count: count('Cash Loading History') },
              { value: 'Compliance', label: 'Daily compliance' },
              { value: 'Counters', label: 'CBR Last Counter Cleared Status', count: counters.length },
            ]}
          />
        </div>
        <ListBar
          count={total}
          noun={tab === 'Compliance' ? 'sites' : tab === 'Counters' ? 'ATMs' : total === 1 ? 'entry' : 'entries'}
          note={
            <>
              {tab === 'Counters'
                ? `Monitoring ${counters.length} registered ATMs`
                : tab === 'Compliance'
                  ? `${compliance.filter((c) => !c.done).length} of ${compliance.length} sites without an EOD on ${day(date)}`
                  : tab === 'CBR History'
                    ? 'Full Funding sites only (CBR master)'
                    : 'Self Funding sites only (cash loading master)'}
            </>
          }
          view={
            tab === 'Compliance' ? (
              <Input
                type="date"
                className="w-36! shrink-0"
                value={date}
                max={todayIso()}
                onChange={onSelect((d) => update({ day: d }))}
                aria-label="EOD date"
                title="EOD date"
              />
            ) : null
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM, site, franchise, EOD ID, docket, OTC',
            label: 'Search history',
          }}
        >
          {tab === 'Counters' ? null : (
            <FiltersButton
              count={(tab === 'Compliance' ? [values.machine] : [values.machine, src, values.from, values.to]).filter(Boolean).length}
              onReset={() => update({ machine: '', source: src ? '' : values.source, from: '', to: '' })}
            >
              <FilterField label="Machine">
                <Select value={values.machine} onChange={onSelect((machine) => update({ machine }))} aria-label="Machine">
                  <option value="">Any machine</option>
                  {['CRM', 'NCR', 'Perto'].map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </Select>
              </FilterField>
              {tab === 'Compliance' ? null : (
                <>
                  <FilterField label="Source">
                    <Select
                      value={src}
                      onChange={onSelect((source) => update({ source: source || (values.source === 'report' ? 'report' : '') }))}
                      aria-label="Source"
                    >
                      <option value="">Any source</option>
                      {['CRM Routine EOD', 'CRM Cash Audit EOD', 'NCR / Perto EOD mark'].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </Select>
                  </FilterField>
                  <FilterField label="Date From">
                    <Input
                      type="date"
                      value={values.from}
                      max={values.to || undefined}
                      onChange={onSelect((from) => update({ from }))}
                      aria-label="Date From"
                    />
                  </FilterField>
                  <FilterField label="Date To">
                    <Input
                      type="date"
                      value={values.to}
                      min={values.from || undefined}
                      onChange={onSelect((to) => update({ to }))}
                      aria-label="Date To"
                    />
                  </FilterField>
                </>
              )}
            </FiltersButton>
          )}
          {rights.export && tab !== 'Compliance' && tab !== 'Counters' ? (
            <Button
              className="shrink-0"
              variant="secondary"
              size="sm"
              icon="download"
              disabled={!ledgerRows.length}
              onClick={() => (
                exportHistoryCsv(ledgerRows, tab.toLowerCase().replace(/\s+/g, '-')),
                toast.success(`Exported ${ledgerRows.length} entries`)
              )}
            >
              Export CSV
            </Button>
          ) : null}
        </ListBar>

        {tab === 'Compliance' ? (
          <DataTable
            numberFrom={(page - 1) * limit}
            rows={compliance.slice((page - 1) * limit, page * limit)}
            rowKey={(c: Comp) => c.s.siteId}
            minWidth={980}
            empty={<EmptyState icon="search" title="No sites match" description="Try another search or machine type." />}
            columns={[
              { key: 'atm', header: 'ATM / site', cell: (c: Comp) => <Two a={c.s.atmId} b={c.s.siteId} /> },
              { key: 'fr', header: 'Franchise', cell: (c: Comp) => frNameOf(c.s.frId) },
              { key: 'm', header: 'Make / Machine', cell: (c: Comp) => c.s.machineType },
              { key: 'f', header: 'Funding', cell: (c: Comp) => c.funding },
              { key: 'l', header: 'Ledger', cell: (c: Comp) => (c.funding === '—' ? '—' : ledgerOf(c.funding as 'Full Funding')) },
              {
                key: 'p',
                header: 'Process',
                cell: (c: Comp) => (
                  <span className="text-xs text-muted">{c.crm ? 'CRM EOD request and docket' : 'EOD done mark only'}</span>
                ),
              },
              {
                key: 'e',
                header: 'EOD',
                cell: (c: Comp) =>
                  c.done ? (
                    <StatusPill status={c.stage ?? 'Done'} />
                  ) : (
                    <Badge tone="danger" dot>
                      Pending EOD
                    </Badge>
                  ),
              },
              {
                key: 'r',
                header: 'Reference',
                cell: (c: Comp) =>
                  c.ref ? (
                    c.crm ? (
                      <Link className="text-brand-700 hover:underline" to={`/operations/crm-eod-request/record/${c.ref}`}>
                        {c.ref}
                      </Link>
                    ) : (
                      c.ref
                    )
                  ) : (
                    '—'
                  ),
              },
            ]}
          />
        ) : tab === 'Counters' ? (
          <DataTable
            numberFrom={(page - 1) * limit}
            rows={counterRows.slice((page - 1) * limit, page * limit)}
            rowKey={(c: CounterClear) => c.atmId}
            minWidth={900}
            empty={
              <EmptyState
                icon="search"
                title="No counter clears"
                description="Counter clears recorded from the CBR EOD summary show up here."
              />
            }
            columns={[
              { key: 'atm', header: 'ATM ID', cell: (c: CounterClear) => <span className="font-medium text-ink">{c.atmId}</span> },
              { key: 'make', header: 'Make / Machine', cell: (c: CounterClear) => c.make },
              {
                key: 'eod',
                header: 'EOD Recorded At',
                cell: (c: CounterClear) => <span className="whitespace-nowrap">{when(c.eodAt)}</span>,
              },
              {
                key: 'clr',
                header: 'Last Counter Cleared',
                cell: (c: CounterClear) => <span className="whitespace-nowrap">{when(c.lastClear)}</span>,
              },
              { key: 'by', header: 'Cleared By', cell: (c: CounterClear) => c.by || <span className="text-muted">—</span> },
              {
                key: 'st',
                header: 'Status',
                cell: () => (
                  <Badge tone="success" dot>
                    Cleared
                  </Badge>
                ),
              },
            ]}
          />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            rows={ledgerRows.slice((page - 1) * limit, page * limit)}
            rowKey={(h: HistoryEntry) => h.id}
            minWidth={1380}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'history'}
                title={filtered ? 'No matching entries' : 'No history yet'}
                description={
                  filtered
                    ? 'Try another search or filter.'
                    : 'CRM EODs are written here after cash acknowledgement; NCR / Perto marks straight away.'
                }
                action={
                  filtered ? (
                    <Button icon="x" variant="secondary" size="sm" onClick={clearAll}>
                      Clear filters
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              { key: 'd', header: 'Date', cell: (h: HistoryEntry) => <span className="whitespace-nowrap">{day(h.date)}</span> },
              { key: 'atm', header: 'ATM / site', cell: (h: HistoryEntry) => <Two a={h.atmId} b={h.siteId} /> },
              { key: 'fr', header: 'Franchise', cell: (h: HistoryEntry) => frNameOf(h.frId) },
              { key: 'm', header: 'Machine', cell: (h: HistoryEntry) => h.machineType },
              {
                key: 's',
                header: 'Source',
                cell: (h: HistoryEntry) => <Badge tone={h.source === 'NCR / Perto EOD mark' ? 'violet' : 'sky'}>{h.source}</Badge>,
              },
              {
                key: 'r',
                header: 'Reference',
                cell: (h: HistoryEntry) =>
                  h.source === 'NCR / Perto EOD mark' ? (
                    h.refId
                  ) : (
                    <Link className="text-brand-700 hover:underline" to={`/operations/crm-eod-request/record/${h.refId}`}>
                      {h.refId}
                    </Link>
                  ),
              },
              { key: 'dk', header: 'Docket / OTC', cell: (h: HistoryEntry) => <Two a={h.docketNo ?? '—'} b={h.otc ?? '—'} /> },
              {
                key: 'a',
                header: 'Amount',
                align: 'right',
                cell: (h: HistoryEntry) => <span className="tabular-nums">{h.amount != null ? inr(h.amount) : '—'}</span>,
              },
              {
                key: 'f',
                header: 'Attached File',
                cell: (h: HistoryEntry) => (
                  <span className="block max-w-[12rem] truncate text-xs" title={fileOf(h)}>
                    {fileOf(h) || '—'}
                  </span>
                ),
              },
              {
                key: 't',
                header: 'Detail',
                cell: (h: HistoryEntry) => <span className="block max-w-[18rem] text-xs whitespace-normal">{h.text}</span>,
              },
              { key: 'b', header: 'Recorded by', cell: (h: HistoryEntry) => <Two a={h.by} b={when(h.at)} /> },
            ]}
          />
        )}
        {total > 0 ? (
          <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
      <NcrMarkModal open={ncr} onClose={() => setNcr(false)} />
    </div>
  )
}

function Two({ a, b }: { a: string; b: string }) {
  return (
    <span className="block">
      <span className="block text-ink">{a}</span>
      <span className="block text-caption text-muted">{b}</span>
    </span>
  )
}
