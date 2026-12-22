// /finance/payouts/reports (?r=<report id>): MIS & reports. Same as the current screen: the catalogue in three
// groups with a vertical filter; a report opened by ?r= with FY / month / vertical (consolidated reports only) /
// site category / ATM / MF / Super MF filters and Reset, the provisional note, and the result table (search,
// status filters, totals, CSV — every export logged with the filters used).
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { logPayout, monthLabel } from '@/data/payout'
import { actor, buildView, emptyFilters, fyOfMonth, optionLists, useModel, type Filters, type VerticalSel } from './overview/compute'
import { REPORTS, type ReportGroup } from './overview/reportDefs'
import { CRISP_SCOPE, Badge, Button, Card, CardHeader, Input, PageHeader } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { AreaTabs, NoteLine, PayoutDataNotice } from './shared'
import { BAR, ResultTable, RowSel } from './table'

const GROUPS: ReportGroup[] = ['Franchise Model', 'Business Model', 'Consolidated']

/** Report catalogue: one card per group, each report opens /finance/payouts/reports?r=<id>. */
export function ReportCatalogue({ group = '' }: { group?: string }) {
  return (
    <div className="grid gap-3 lg:grid-cols-3">
      {GROUPS.filter((g) => !group || g === group).map((g) => (
        <Card key={g} className="overflow-hidden">
          <CardHeader title={`${g} reports`} description={`${REPORTS.filter((r) => r.group === g).length}`} />
          <ul className="divide-y divide-line">
            {REPORTS.filter((r) => r.group === g).map((r) => (
              <li key={r.id}>
                <Link
                  to={`/finance/payouts/reports?r=${r.id}`}
                  className="flex items-center gap-2 px-4 py-2 text-body text-ink-soft hover:bg-brand-50/50 hover:text-brand-700"
                >
                  <Icon name="chart" size={14} className="shrink-0 text-brand-600" />
                  {r.name}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  )
}

export default function Reports() {
  const m = useModel()
  const [params] = useSearchParams()
  const id = params.get('r') ?? ''
  const report = REPORTS.find((r) => r.id === id)
  const fresh = () => emptyFilters(m.latestMonth, fyOfMonth(m.latestMonth || '2026-09'))
  const [f, setF] = useState<Filters>(fresh)
  const [vf, setVf] = useState('')
  const opts = useMemo(() => optionLists(m), [m])
  const set = (k: keyof Filters) => (val: string) => setF((x) => ({ ...x, [k]: val }))
  const vertical: VerticalSel = report
    ? report.group === 'Consolidated'
      ? ((vf || 'Consolidated') as VerticalSel)
      : report.group
    : 'Consolidated'
  const eff = useMemo(() => ({ ...f, vertical }), [f, vertical])
  const view = useMemo(() => (report ? buildView(m, eff) : null), [m, eff, report])
  const data = useMemo(() => (report && view ? report.build(m, view, f.month) : null), [report, view, m, f.month])
  const frCats = opts.frCategories.map((c) => ({ value: `FR|${c}`, label: `FR · ${c}` }))
  const cats =
    vertical === 'Business Model' ? opts.bmCategories : vertical === 'Franchise Model' ? frCats : [...frCats, ...opts.bmCategories]
  const mfs =
    vertical === 'Business Model'
      ? opts.mfBm
      : vertical === 'Franchise Model'
        ? opts.mfFr
        : [...new Set([...opts.mfFr, ...opts.mfBm])].sort()
  const smfs =
    vertical === 'Business Model'
      ? opts.smfBm
      : vertical === 'Franchise Model'
        ? opts.smfFr
        : [...new Set([...opts.smfFr, ...opts.smfBm])].sort()

  return (
    <div
      data-fill={report ? true : undefined}
      data-crisp-page
      className={`${report ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'} ${CRISP_SCOPE}`}
    >
      <AreaTabs current="/finance/payouts/reports" />
      <PayoutDataNotice />
      {!report ? (
        <>
          <PageHeader
            info="Franchise Model, Business Model and Consolidated reports generated from payout records. Every export is recorded in the payout audit log."
            title="Payout reports"
            meta={<Badge>{REPORTS.length} reports</Badge>}
            singleLine
            actions={
              <span className="w-56">
                <RowSel label="Vertical" value={vf} onChange={setVf} options={GROUPS} all="All verticals" />
              </span>
            }
          />
          {id ? <NoteLine tone="warning" text={`Report “${id}” does not exist. Pick one from the catalogue.`} /> : null}
          <ReportCatalogue group={vf} />
        </>
      ) : (
        <>
          <PageHeader
            title={report.name}
            singleLine
            breadcrumbs={[{ label: 'Payout reports', to: '/finance/payouts/reports' }]}
            meta={<Badge tone="brand">{report.group}</Badge>}
          />
          <Card className={`${BAR} mb-2`}>
            <RowSel label="Financial year" value={f.fy} onChange={set('fy')} options={m.fys} all="All years" />
            <RowSel
              label="Month"
              value={f.month}
              onChange={set('month')}
              options={m.months.map((x) => ({ value: x, label: monthLabel(x) }))}
              all="All months"
            />
            {report.group === 'Consolidated' ? (
              <RowSel label="Vertical" value={vf} onChange={setVf} options={['Franchise Model', 'Business Model']} all="Consolidated" />
            ) : (
              <Input value={report.group} readOnly aria-label="Vertical" title="Vertical" />
            )}
            <RowSel label="Site category" value={f.category} onChange={set('category')} options={cats} all="All site categories" />
            <Input
              value={f.atm}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => set('atm')(e.target.value)}
              placeholder="ATM ID / Site ID"
              aria-label="ATM ID / Site ID"
              title="ATM ID / Site ID"
            />
            <RowSel label="Master franchise" value={f.mf} onChange={set('mf')} options={mfs} all="All master franchises" />
            <RowSel label="Super MF" value={f.smf} onChange={set('smf')} options={smfs} all="All super MFs" />
            <Button
              className="!min-w-0 !flex-none"
              variant="edit-outline"
              size="sm"
              icon="refresh"
              onClick={() => {
                setF(fresh())
                setVf('')
              }}
            >
              Reset
            </Button>
          </Card>
          {data?.note ? <NoteLine tone="warning" text={data.note} /> : null}
          {data ? (
            <ResultTable
              fill
              key={report.id}
              title={`${report.name} · ${f.month ? monthLabel(f.month) : 'All months'}`}
              data={data}
              fileName={`${report.name}_${f.month || 'all'}`}
              onExport={(n) =>
                logPayout({
                  by: actor(),
                  area: 'MIS & Reports',
                  ref: report.name,
                  action: `Exported ${n} rows (CSV)`,
                  after: `FY ${f.fy || 'all'} · ${f.month || 'all months'} · ${vertical}${f.category ? ` · ${f.category}` : ''}${f.atm ? ` · ${f.atm}` : ''}${f.mf ? ` · MF ${f.mf}` : ''}${f.smf ? ` · SMF ${f.smf}` : ''}`,
                })
              }
            />
          ) : null}
        </>
      )}
    </div>
  )
}
