// /finance/payouts/reports (?r=<report id>): MIS & reports. Same as the current screen: the catalogue in three
// groups with a vertical filter; a report opened by ?r= with FY / month / vertical (consolidated reports only) /
// site category / ATM / MF / Super MF filters and Reset, the provisional note, and the result table (search,
// status filters, totals, CSV — every export logged with the filters used).
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { logPayout, monthLabel } from '@/data/payout'
import { actor, buildView, emptyFilters, fyOfMonth, optionLists, useModel, type Filters, type VerticalSel } from '@/pages/payout/overview/compute'
import { REPORTS, type ReportGroup } from '@/pages/payout/overview/reportDefs'
import { Alert, Badge, Button, Card, CardHeader, PageHeader } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { AreaTabs, PayoutDataNotice } from './shared'
import { FIn, FSel, ResultTable } from './table'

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
                <Link to={`/finance/payouts/reports?r=${r.id}`} className="flex items-center gap-2 px-4 py-2 text-[13px] text-ink-soft hover:bg-brand-50/50 hover:text-brand-700">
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
  const [params, setParams] = useSearchParams()
  const id = params.get('r') ?? ''
  const report = REPORTS.find((r) => r.id === id)
  const fresh = () => emptyFilters(m.latestMonth, fyOfMonth(m.latestMonth || '2026-09'))
  const [f, setF] = useState<Filters>(fresh)
  const [vf, setVf] = useState('')
  const opts = useMemo(() => optionLists(m), [m])
  const set = (k: keyof Filters) => (val: string) => setF((x) => ({ ...x, [k]: val }))
  const vertical: VerticalSel = report ? (report.group === 'Consolidated' ? ((vf || 'Consolidated') as VerticalSel) : report.group) : 'Consolidated'
  const eff = useMemo(() => ({ ...f, vertical }), [f, vertical])
  const view = useMemo(() => (report ? buildView(m, eff) : null), [m, eff, report])
  const data = useMemo(() => (report && view ? report.build(m, view, f.month) : null), [report, view, m, f.month])
  const frCats = opts.frCategories.map((c) => ({ value: `FR|${c}`, label: `FR · ${c}` }))
  const cats = vertical === 'Business Model' ? opts.bmCategories : vertical === 'Franchise Model' ? frCats : [...frCats, ...opts.bmCategories]
  const mfs = vertical === 'Business Model' ? opts.mfBm : vertical === 'Franchise Model' ? opts.mfFr : [...new Set([...opts.mfFr, ...opts.mfBm])].sort()
  const smfs = vertical === 'Business Model' ? opts.smfBm : vertical === 'Franchise Model' ? opts.smfFr : [...new Set([...opts.smfFr, ...opts.smfBm])].sort()

  return (
    <div className="flex flex-col">
      <AreaTabs current="/finance/payouts/reports" />
      <PayoutDataNotice />
      {!report ? (
        <>
          <PageHeader title="Payout reports" meta={<Badge>{REPORTS.length}</Badge>} />
          <p className="-mt-2 mb-3 text-[13px] text-muted">Franchise Model, Business Model and Consolidated reports generated from payout records. Every export is recorded in the payout audit log.</p>
          {id ? <Alert tone="warning" className="mb-3">Report “{id}” does not exist. Pick one from the catalogue.</Alert> : null}
          <Card className="mb-3 flex flex-wrap items-end gap-3 p-3">
            <FSel label="Vertical" value={vf} onChange={setVf} options={GROUPS} all="All verticals" className="w-56" />
          </Card>
          <ReportCatalogue group={vf} />
        </>
      ) : (
        <>
          <PageHeader title={report.name} breadcrumbs={[{ label: 'Payout reports', to: '/finance/payouts/reports' }]} meta={<Badge tone="brand">{report.group}</Badge>} actions={<Button variant="secondary" size="sm" icon="arrowLeft" onClick={() => setParams({})}>All reports</Button>} />
          <Card className="mb-3 grid grid-cols-2 gap-3 p-3 sm:grid-cols-4 xl:grid-cols-8">
            <FSel label="Financial year" value={f.fy} onChange={set('fy')} options={m.fys} all="All years" />
            <FSel label="Month" value={f.month} onChange={set('month')} options={m.months.map((x) => ({ value: x, label: monthLabel(x) }))} all="All months" />
            {report.group === 'Consolidated' ? (
              <FSel label="Vertical" value={vf} onChange={setVf} options={['Franchise Model', 'Business Model']} all="Consolidated" />
            ) : (
              <FIn label="Vertical" value={report.group} onChange={() => undefined} readOnly />
            )}
            <FSel label="Site category" value={f.category} onChange={set('category')} options={cats} />
            <FIn label="ATM ID / Site ID" value={f.atm} onChange={set('atm')} placeholder="Search" />
            <FSel label="Master franchise" value={f.mf} onChange={set('mf')} options={mfs} />
            <FSel label="Super MF" value={f.smf} onChange={set('smf')} options={smfs} />
            <div className="flex items-end">
              <Button variant="secondary" icon="refresh" onClick={() => { setF(fresh()); setVf('') }}>Reset</Button>
            </div>
          </Card>
          {data?.note ? <Alert tone="warning" className="mb-3">{data.note}</Alert> : null}
          {data ? (
            <ResultTable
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
