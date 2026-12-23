// MIS & Reports › Monthly EOD (FFM & SF), client 23.12.2026: every month's record of every site, both funding models in
// one report, with the balance positions, the cash totals of both sides and the sign-off. View only; a row opens the
// month day by day.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { StatusBadge } from '@/ds/StatusBadge'
import { useSites } from '@/data/network'
import { eodFundingOf } from '@/data/eodStore'
import { apiEnabled } from '@/lib/api'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, addUp, at, count, joined, money, type MisColumn } from '@/modules/reports/MisReport'
import { NoAccess } from '../shared'
import { useEodRights } from './common'
import {
  BALANCE_KEYS,
  BUSINESS_CLOSE_NOTE,
  buildMonthly,
  hasVariance,
  loadMonthlyApi,
  monthLabel,
  monthlyLoadState,
  reportColumns,
  useMonthlyMeta,
  type MonthlyRow,
} from './monthly'

const last = <T,>(xs?: T[]) => (xs?.length ? xs[xs.length - 1] : undefined)
const entered = (r: MonthlyRow) => BALANCE_KEYS.some((k) => r.meta.balances?.[k] != null)
const moved = (r: MonthlyRow) => [r.totals.source, r.totals.eod].some((m) => m.opening || m.loaded || m.dispensed || m.closing)
const model = (r: MonthlyRow) => (r.funding === 'Full Funding' ? 'FFM' : 'SF')
const fundType = (r: MonthlyRow) => `${model(r)} - ${r.machineType}`
/** Cash totals: blank when the month has no movement at all. */
const cash = (f: (r: MonthlyRow) => number) => (r: MonthlyRow) => (moved(r) ? money(f(r)) : '')

export function MonthlyEodMis({
  months,
  detail,
}: {
  months: readonly string[]
  /** the month day by day, read-only here because every EOD action is off in MIS & Reports */
  detail: (row: MonthlyRow, close: () => void) => ReactNode
}) {
  const rights = useEodRights('Monthly EOD')
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const [openId, setOpenId] = useState<string | null>(null)
  useEffect(() => {
    months.forEach((m) => void loadMonthlyApi(m))
  }, [months])
  const states = months.map((m) => (apiEnabled ? monthlyLoadState(m) : 'loaded'))
  const loading = states.some((s) => s !== 'loaded' && s !== 'error')
  const failed = months.filter((_, i) => states[i] === 'error')
  const stateOf = useMemo(() => new Map(sites.map((s) => [s.siteId, s.state ?? ''])), [sites])
  // a month with neither a record nor any cash movement holds no data, so it is not listed
  const rows = useMemo(
    () =>
      months.flatMap((m) =>
        sites
          .filter((s) => s.atmId && eodFundingOf(s))
          .map((s) => buildMonthly(s, m, meta))
          .filter((r): r is MonthlyRow => !!r && (entered(r) || moved(r))),
      ),
    [months, sites, meta],
  )
  const state = (r: MonthlyRow) => r.meta.balances?.state?.trim() || stateOf.get(r.siteId) || ''
  const record = (r: MonthlyRow) => (entered(r) ? 'Entered' : 'Not entered')
  const columns: MisColumn<MonthlyRow>[] = [
    { header: 'ATM ID', text: (r) => r.atmId },
    { header: 'FR Name', text: (r) => r.franchiseName, wide: true },
    { header: 'Month', text: (r) => monthLabel(r.month) },
    { header: 'Funding Type', text: fundType },
    ...reportColumns(null).map((c): MisColumn<MonthlyRow> => ({
      header: c.header,
      group: c.group,
      align: 'right',
      text: (r) => money(c.value(r.meta.balances)),
    })),
    { header: 'Status', text: (r) => r.status, cell: (r) => <StatusBadge value={r.status} /> },
    { header: 'Balance record', text: record },
    { header: 'Site ID', text: (r) => r.siteId },
    { header: 'Franchise ID', text: (r) => r.frId },
    { header: 'State', text: state },
    { header: 'Compared with', text: (r) => r.source },
    { header: 'Register loaded', align: 'right', text: cash((r) => r.totals.source.loaded) },
    { header: 'EOD loaded', align: 'right', text: cash((r) => r.totals.eod.loaded) },
    { header: 'Register dispensed', align: 'right', text: cash((r) => r.totals.source.dispensed) },
    { header: 'EOD dispensed', align: 'right', text: cash((r) => r.totals.eod.dispensed) },
    { header: 'Mismatch days', align: 'right', text: (r) => count(r.mismatchDays) },
    { header: 'DMS days', align: 'right', text: (r) => (r.dms ? count(r.dms.days) : '') },
    { header: 'DMS dispensed', align: 'right', text: (r) => (r.dms?.days ? money(r.dms.dispense) : '') },
    { header: 'DMS ICD deposit', align: 'right', text: (r) => (r.dms?.days ? money(r.dms.icd) : '') },
    { header: 'Remarks', text: (r) => r.meta.balances?.remarks ?? '', wide: true },
    {
      header: 'Attachments',
      text: (r) => joined([r.meta.balances?.attachmentFileName, r.meta.balances?.counterFileName].filter((x): x is string => !!x)),
      wide: true,
    },
    { header: 'Entered by', text: (r) => r.meta.balances?.by ?? '' },
    { header: 'Entered on', text: (r) => at(r.meta.balances?.at) },
    { header: 'Corrections', align: 'right', text: (r) => count(r.meta.corrections.length) },
    { header: 'Last correction', text: (r) => last(r.meta.corrections)?.reason ?? '', wide: true },
    { header: 'Differences accepted', align: 'right', text: (r) => count(r.meta.accepted.length) },
    { header: 'Last review note', text: (r) => last(r.meta.reviews)?.text ?? '', wide: true },
    { header: 'Verified by', text: (r) => r.meta.verifiedBy ?? '' },
    { header: 'Verified on', text: (r) => at(r.meta.verifiedAt) },
    { header: 'Approved by', text: (r) => r.meta.approvedBy ?? '' },
    { header: 'Approved on', text: (r) => at(r.meta.approvedAt) },
  ]
  const open = openId ? rows.find((r) => r.id === openId) : undefined
  if (!rights.view) return <NoAccess what="Monthly EOD" />
  return (
    <>
      <MisReport<MonthlyRow>
        title="Monthly EOD (FFM & SF)"
        info={`Every month's EOD record of every Full Funding and Self Funding site: balance positions, cash totals, corrections and sign-off. ${BUSINESS_CLOSE_NOTE} View only.`}
        file="monthly-eod-report"
        noun={['record', 'records']}
        load={{
          data: loading && !rows.length ? null : rows,
          error: rows.length || !failed.length ? null : 'Could not load the monthly EOD records.',
          loading,
          reload: () => months.forEach((m) => void loadMonthlyApi(m, true)),
        }}
        notice={rows.length && failed.length ? `Could not load ${joined(failed.map(monthLabel))}. Refresh to try again.` : null}
        columns={columns}
        canExport={rights.export}
        rowKey={(r) => r.id}
        onOpen={(r) => setOpenId(r.id)}
        date={(r) => `${r.month}-01`}
        dateLabel="Month"
        search={(r) => [r.atmId, r.siteId, r.franchiseName]}
        searchHint="Search ATM, site, franchise"
        filters={[
          { key: 'month', label: 'Month', any: 'All months', of: (r) => monthLabel(r.month), bar: true },
          { key: 'model', label: 'Funding', any: 'FFM and SF', of: model },
          { key: 'mt', label: 'Machine type', any: 'CRM & ATM', of: (r) => r.machineType },
          { key: 'status', label: 'Reconciliation status', any: 'All statuses', of: (r) => r.status },
          { key: 'record', label: 'Balance record', any: 'All', of: record },
          {
            key: 'var',
            label: 'Discrepancy / variance',
            any: 'All records',
            of: (r) => (hasVariance(r.meta.balances) ? 'With a variance' : 'None'),
          },
          { key: 'site', label: 'Site ID', any: 'All sites', of: (r) => r.siteId },
          { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
          { key: 'fr', label: 'Franchise name', any: 'All franchises', of: (r) => r.franchiseName },
          { key: 'state', label: 'State', any: 'All states', of: state },
        ]}
        facts={(list) => [
          { label: 'Monthly records', value: count(list.length), icon: 'calendar' },
          { label: 'Balance record entered', value: countOf(list, entered), icon: 'fileText' },
          {
            label: 'Mismatch',
            value: countOf(list, (r) => r.status === 'Mismatch'),
            icon: 'alertTriangle',
            hint: `${count(addUp(list, (r) => r.mismatchDays))} mismatch days`,
            tone: 'warning',
          },
          { label: 'With a variance', value: countOf(list, (r) => hasVariance(r.meta.balances)), icon: 'alertCircle', tone: 'warning' },
          { label: 'Verified', value: countOf(list, (r) => r.meta.verifiedBy), icon: 'checkCircle' },
          { label: 'Approved', value: countOf(list, (r) => r.status === 'Approved'), icon: 'shield' },
          { label: 'EOD dispensed', value: totalOf(list, (r) => r.totals.eod.dispensed), icon: 'banknote' },
          { label: 'ATMs', value: distinct(list, (r) => r.atmId), icon: 'atm' },
        ]}
        groups={[
          { title: 'By month', icon: 'calendar', by: (r) => monthLabel(r.month), pick: 'month' },
          { title: 'By status', icon: 'listChecks', by: (r) => r.status, pick: 'status' },
          { title: 'FFM and SF', icon: 'wallet', by: model, pick: 'model' },
          { title: 'Machine type', icon: 'atm', by: (r) => r.machineType, pick: 'mt' },
          { title: 'By franchisee', icon: 'users', by: (r) => r.franchiseName, pick: 'fr' },
          {
            title: 'Franchisees with a mismatch',
            icon: 'alertTriangle',
            by: (r) => (r.status === 'Mismatch' ? r.franchiseName : null),
            pick: 'fr',
          },
        ]}
      />
      {open ? detail(open, () => setOpenId(null)) : null}
    </>
  )
}
