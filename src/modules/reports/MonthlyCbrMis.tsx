// Monthly CBR MIS (/reports/monthly-cbr and /reports/monthly-cbr-mis).
// Current app: pages/reports/MonthlyCbrMis.tsx (no server source there: 48 hard-coded sample rows).
// API mode: GET /reports/monthly/cbr-mis/detail computes the month from the daily denomination-wise CBR (cbr_daily),
// with the status of the CBR master record or, failing that, the CRM EOD record of the same ATM and date; every
// filter is applied on the server and an empty month says so. Without a backend the sample rows stay behind the
// "Sample data" banner, as before.
// Kept: the filter card (Month & Year, From / To date, Site ID, ATM ID, FR Name, CBR / EOD date time, Status) with
// Search and Reset, "Add filter option" dialog (denomination, minimum dispense amount, Reset / Apply), all 31 columns
// with highlighted TOTAL rows, rows per page (15 / 20 / 50), CSV / "Excel" download (Reports › Export right, guarded).
// As in the current screen only ATM ID, denomination and minimum dispense narrow the sample rows.
import { Panel } from '@/ds/Panel'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { RankBars } from './charts'
import { ReportAnalytics, rupees, totalOf, useReportViews } from './ReportAnalytics'
import { CRISP_CARD, CRISP_SCOPE } from '@/ds/ui'
import { useMemo, useState } from 'react'
import { apiEnabled, get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { Button, Card, EmptyState, ErrorState, Field, Input, Loading, Modal, PageHeader, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { DownloadMenu, REPORTS_CRUMB, SampleBanner, monthLabel, onSelect, pickLimit, thisMonth, useAppliedFilters } from './shared'

type CbrRow = {
  sn: number
  atmId: string
  dateTime: string
  denomination: string
  opening: number
  openingAmount: number
  dispense: number
  dispenseAmount: number
  purgeBin: number
  purgeBinAmount: number
  cassettes: number
  cassettesAmount: number
  overage: number
  overageAmount: number
  shortage: number
  shortageAmount: number
  physicalBefore: number
  physicalBeforeAmount: number
  deposit: number
  depositAmount: number
  loading: number
  loadingAmount: number
  closing: number
  closingAmount: number
  switchCounter: string
  switchCounterAmount: string
  remark: string
  issuedIndent: string
  withdrawalIndent: string
  loadedAmount: string
  cashInHand: string
  isTotal: boolean
}

// Sample rows exactly as in the current screen (10 ATMs, trimmed to 48 rows).
const RAW_ATMS = [
  {
    atmId: 'MPZ06956',
    dateTime: '25-10-2026 09:30',
    indent: 'IND-06956-01',
    withIndent: 'WTH-06956-01',
    cashHand: 150000,
    denos: [
      { d: '2000', open: 10, disp: 5, purge: 0, cass: 8, phys: 0, load: 0, close: 0 },
      { d: '500', open: 200, disp: 42, purge: 6, cass: 180, phys: 1988, load: 0, close: 1988 },
      { d: '200', open: 320, disp: 110, purge: 12, cass: 298, phys: 515, load: 0, close: 515 },
      { d: '100', open: 860, disp: 310, purge: 14, cass: 790, phys: 68, load: 0, close: 68 },
    ],
  },
  {
    atmId: 'MPZ14526',
    dateTime: '25-10-2026 11:20',
    indent: 'IND-14526-02',
    withIndent: 'WTH-14526-01',
    cashHand: 220000,
    denos: [
      { d: '2000', open: 15, disp: 8, purge: 0, cass: 12, phys: 0, load: 0, close: 0 },
      { d: '500', open: 180, disp: 36, purge: 5, cass: 160, phys: 1694, load: 300, close: 1994 },
      { d: '200', open: 450, disp: 105, purge: 18, cass: 410, phys: 9, load: 444, close: 453 },
      { d: '100', open: 920, disp: 280, purge: 21, cass: 880, phys: 80, load: 612, close: 692 },
    ],
  },
  {
    atmId: 'MPZ17896',
    dateTime: '25-10-2026 14:10',
    indent: 'IND-17896-01',
    withIndent: 'WTH-17896-02',
    cashHand: 180000,
    denos: [
      { d: '2000', open: 8, disp: 4, purge: 0, cass: 10, phys: 0, load: 0, close: 0 },
      { d: '500', open: 165, disp: 28, purge: 4, cass: 150, phys: 141, load: 0, close: 141 },
      { d: '200', open: 380, disp: 92, purge: 11, cass: 360, phys: 0, load: 0, close: 0 },
      { d: '100', open: 710, disp: 210, purge: 16, cass: 690, phys: 57, load: 2000, close: 2057 },
    ],
  },
  {
    atmId: 'MPZ21405',
    dateTime: '26-10-2026 10:15',
    indent: 'IND-21405-01',
    withIndent: 'WTH-21405-01',
    cashHand: 250000,
    denos: [
      { d: '2000', open: 12, disp: 6, purge: 0, cass: 10, phys: 0, load: 0, close: 0 },
      { d: '500', open: 240, disp: 55, purge: 8, cass: 210, phys: 1485, load: 636, close: 2121 },
      { d: '200', open: 410, disp: 125, purge: 14, cass: 370, phys: 16, load: 8, close: 24 },
      { d: '100', open: 890, disp: 295, purge: 18, cass: 820, phys: 937, load: 1104, close: 2041 },
    ],
  },
  {
    atmId: 'MPZ25810',
    dateTime: '26-10-2026 13:40',
    indent: 'IND-25810-03',
    withIndent: 'WTH-25810-01',
    cashHand: 310000,
    denos: [
      { d: '2000', open: 20, disp: 10, purge: 1, cass: 15, phys: 0, load: 0, close: 0 },
      { d: '500', open: 310, disp: 68, purge: 9, cass: 275, phys: 1820, load: 500, close: 2320 },
      { d: '200', open: 480, disp: 140, purge: 20, cass: 430, phys: 12, load: 350, close: 362 },
      { d: '100', open: 950, disp: 330, purge: 25, cass: 890, phys: 640, load: 800, close: 1440 },
    ],
  },
  {
    atmId: 'MPZ29930',
    dateTime: '27-10-2026 09:45',
    indent: 'IND-29930-01',
    withIndent: 'WTH-29930-02',
    cashHand: 190000,
    denos: [
      { d: '2000', open: 14, disp: 7, purge: 0, cass: 11, phys: 0, load: 0, close: 0 },
      { d: '500', open: 195, disp: 40, purge: 6, cass: 175, phys: 1540, load: 400, close: 1940 },
      { d: '200', open: 360, disp: 100, purge: 12, cass: 320, phys: 18, load: 250, close: 268 },
      { d: '100', open: 820, disp: 260, purge: 19, cass: 760, phys: 520, load: 600, close: 1120 },
    ],
  },
  {
    atmId: 'MPZ33140',
    dateTime: '27-10-2026 12:00',
    indent: 'IND-33140-02',
    withIndent: 'WTH-33140-01',
    cashHand: 240000,
    denos: [
      { d: '2000', open: 18, disp: 9, purge: 1, cass: 14, phys: 0, load: 0, close: 0 },
      { d: '500', open: 220, disp: 48, purge: 7, cass: 195, phys: 1610, load: 350, close: 1960 },
      { d: '200', open: 390, disp: 115, purge: 15, cass: 350, phys: 24, load: 300, close: 324 },
      { d: '100', open: 880, disp: 290, purge: 22, cass: 810, phys: 710, load: 750, close: 1460 },
    ],
  },
  {
    atmId: 'MPZ38490',
    dateTime: '27-10-2026 15:30',
    indent: 'IND-38490-01',
    withIndent: 'WTH-38490-01',
    cashHand: 160000,
    denos: [
      { d: '2000', open: 10, disp: 5, purge: 0, cass: 8, phys: 0, load: 0, close: 0 },
      { d: '500', open: 175, disp: 35, purge: 5, cass: 155, phys: 1420, load: 250, close: 1670 },
      { d: '200', open: 340, disp: 95, purge: 10, cass: 310, phys: 15, load: 200, close: 215 },
      { d: '100', open: 790, disp: 250, purge: 17, cass: 730, phys: 480, load: 500, close: 980 },
    ],
  },
  {
    atmId: 'MPZ42190',
    dateTime: '28-10-2026 10:00',
    indent: 'IND-42190-02',
    withIndent: 'WTH-42190-01',
    cashHand: 280000,
    denos: [
      { d: '2000', open: 16, disp: 8, purge: 0, cass: 13, phys: 0, load: 0, close: 0 },
      { d: '500', open: 260, disp: 58, purge: 8, cass: 230, phys: 1750, load: 450, close: 2200 },
      { d: '200', open: 430, disp: 130, purge: 16, cass: 390, phys: 30, load: 320, close: 350 },
      { d: '100', open: 910, disp: 305, purge: 20, cass: 850, phys: 820, load: 700, close: 1520 },
    ],
  },
  {
    atmId: 'MPZ46820',
    dateTime: '28-10-2026 12:30',
    indent: 'IND-46820-01',
    withIndent: 'WTH-46820-02',
    cashHand: 340000,
    denos: [
      { d: '2000', open: 22, disp: 11, purge: 1, cass: 17, phys: 0, load: 0, close: 0 },
      { d: '500', open: 290, disp: 64, purge: 9, cass: 260, phys: 1890, load: 550, close: 2440 },
      { d: '200', open: 470, disp: 135, purge: 19, cass: 420, phys: 35, load: 380, close: 415 },
      { d: '100', open: 960, disp: 320, purge: 24, cass: 900, phys: 880, load: 850, close: 1730 },
    ],
  },
]

function buildRows(): CbrRow[] {
  const rows: CbrRow[] = []
  let sn = 1
  const blank = {
    overage: 0,
    overageAmount: 0,
    shortage: 0,
    shortageAmount: 0,
    deposit: 0,
    depositAmount: 0,
    switchCounter: '',
    switchCounterAmount: '',
    remark: '',
  }
  for (const atm of RAW_ATMS) {
    const t = {
      open: 0,
      openAmt: 0,
      disp: 0,
      dispAmt: 0,
      purge: 0,
      purgeAmt: 0,
      cass: 0,
      cassAmt: 0,
      phys: 0,
      physAmt: 0,
      load: 0,
      loadAmt: 0,
      close: 0,
      closeAmt: 0,
    }
    for (const item of atm.denos) {
      const val = Number(item.d)
      const a = {
        open: item.open * val,
        disp: item.disp * val,
        purge: item.purge * val,
        cass: item.cass * val,
        phys: item.phys * val,
        load: item.load * val,
        close: item.close * val,
      }
      t.open += item.open
      t.openAmt += a.open
      t.disp += item.disp
      t.dispAmt += a.disp
      t.purge += item.purge
      t.purgeAmt += a.purge
      t.cass += item.cass
      t.cassAmt += a.cass
      t.phys += item.phys
      t.physAmt += a.phys
      t.load += item.load
      t.loadAmt += a.load
      t.close += item.close
      t.closeAmt += a.close
      rows.push({
        ...blank,
        sn: sn++,
        atmId: atm.atmId,
        dateTime: atm.dateTime,
        denomination: item.d,
        opening: item.open,
        openingAmount: a.open,
        dispense: item.disp,
        dispenseAmount: a.disp,
        purgeBin: item.purge,
        purgeBinAmount: a.purge,
        cassettes: item.cass,
        cassettesAmount: a.cass,
        physicalBefore: item.phys,
        physicalBeforeAmount: a.phys,
        loading: item.load,
        loadingAmount: a.load,
        closing: item.close,
        closingAmount: a.close,
        issuedIndent: '',
        withdrawalIndent: '',
        loadedAmount: '',
        cashInHand: '',
        isTotal: false,
      })
    }
    rows.push({
      ...blank,
      sn: sn++,
      atmId: atm.atmId,
      dateTime: 'TOTAL',
      denomination: '-',
      opening: t.open,
      openingAmount: t.openAmt,
      dispense: t.disp,
      dispenseAmount: t.dispAmt,
      purgeBin: t.purge,
      purgeBinAmount: t.purgeAmt,
      cassettes: t.cass,
      cassettesAmount: t.cassAmt,
      physicalBefore: t.phys,
      physicalBeforeAmount: t.physAmt,
      loading: t.load,
      loadingAmount: t.loadAmt,
      closing: t.close,
      closingAmount: t.closeAmt,
      issuedIndent: atm.indent,
      withdrawalIndent: atm.withIndent,
      loadedAmount: t.loadAmt ? t.loadAmt.toLocaleString('en-IN') : '',
      cashInHand: atm.cashHand ? atm.cashHand.toLocaleString('en-IN') : '',
      isTotal: true,
    })
  }
  return rows.slice(0, 48)
}
const ALL_ROWS = buildRows()

const n = (v: number) => v.toLocaleString('en-IN')
const z = (v: number) => (v ? v.toLocaleString('en-IN') : '0')
const dash = (v: string) => v || '-'
/** The 31 columns, in the current screen's order; `csv` is the export text, `cell` the table text. */
const COLS: { label: string; csv: (r: CbrRow) => string; cell?: (r: CbrRow) => string; left?: boolean }[] = [
  { label: 'S.N.', csv: (r) => String(r.sn) },
  { label: 'ATM ID', csv: (r) => r.atmId },
  { label: 'CBR / EOD Date Time', csv: (r) => r.dateTime },
  { label: 'Denomination', csv: (r) => r.denomination },
  { label: 'Opening', csv: (r) => n(r.opening) },
  { label: 'Opening Amount (₹)', csv: (r) => n(r.openingAmount) },
  { label: 'Dispense', csv: (r) => n(r.dispense) },
  { label: 'Dispense Amount (₹)', csv: (r) => n(r.dispenseAmount) },
  { label: 'Cash in Purge Bin', csv: (r) => n(r.purgeBin) },
  { label: 'Cash in Purge Bin Amount (₹)', csv: (r) => n(r.purgeBinAmount) },
  { label: 'Cash in Cassettes', csv: (r) => n(r.cassettes) },
  { label: 'Cash in Cassettes Amount (₹)', csv: (r) => n(r.cassettesAmount) },
  { label: 'Overage', csv: (r) => String(r.overage) },
  { label: 'OverageAmount', csv: (r) => String(r.overageAmount) },
  { label: 'Shortage', csv: (r) => String(r.shortage) },
  { label: 'ShortageAmount', csv: (r) => String(r.shortageAmount) },
  { label: 'Physical Cash Before Replenishment', csv: (r) => z(r.physicalBefore) },
  { label: 'Physical Cash Before Replenishment Amount', csv: (r) => z(r.physicalBeforeAmount) },
  { label: 'Deposit', csv: (r) => String(r.deposit) },
  { label: 'DepositAmount', csv: (r) => String(r.depositAmount) },
  { label: 'Loading', csv: (r) => z(r.loading) },
  { label: 'LoadingAmount', csv: (r) => z(r.loadingAmount) },
  { label: 'ClosingBalance', csv: (r) => z(r.closing) },
  { label: 'ClosingBalanceAmount', csv: (r) => z(r.closingAmount) },
  { label: 'Switch Counter', csv: (r) => r.switchCounter, cell: (r) => dash(r.switchCounter) },
  { label: 'Switch Counter Amount', csv: (r) => r.switchCounterAmount, cell: (r) => dash(r.switchCounterAmount) },
  { label: 'Remark', csv: (r) => r.remark, cell: (r) => dash(r.remark), left: true },
  { label: 'Issued Indent', csv: (r) => r.issuedIndent, cell: (r) => dash(r.issuedIndent) },
  { label: 'Withdrawal Indent', csv: (r) => r.withdrawalIndent, cell: (r) => dash(r.withdrawalIndent) },
  { label: 'Loaded Amount (₹)', csv: (r) => r.loadedAmount, cell: (r) => dash(r.loadedAmount) },
  { label: 'Cash in Hand (₹)', csv: (r) => r.cashInHand, cell: (r) => dash(r.cashInHand) },
]

const MONTHS = ['October 2026', 'September 2026', 'August 2026', 'July 2026']
const SITES = ['SIT-MH-01', 'SIT-MH-02', 'SIT-KA-01']
const ATMS = ['MPZ06956', 'MPZ14526', 'MPZ17896', 'MPZ21405', 'MPZ25810']
const FRS = ['Shree Sai Services', 'Patel Cash Solutions', 'Namma Network']
const EOD_TIMES = ['25-10-2026 09:30', '25-10-2026 11:20', '25-10-2026 14:10']
const STATUSES = ['Completed', 'Verified', 'Pending']
const DENOMS: [string, string][] = [
  ['All', 'All Denominations'],
  ['2000', '₹2000 Notes Only'],
  ['500', '₹500 Notes Only'],
  ['200', '₹200 Notes Only'],
  ['100', '₹100 Notes Only'],
]
const LIMITS = [15, 20, 50]
const DEFAULTS = {
  month: 'October 2026',
  from: '01/10/2026',
  to: '31/10/2026',
  site: 'All Sites',
  atm: 'All ATM',
  fr: 'All Franchisee',
  eod: 'All',
  status: 'All Status',
  deno: 'All',
  minDisp: '',
}
type Filters = typeof DEFAULTS

export default function MonthlyCbrMis() {
  return apiEnabled ? <ServerCbrMis /> : <SampleCbrMis />
}

function SampleCbrMis() {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const { values, page, limitRaw, write } = useAppliedFilters(DEFAULTS)
  const limit = pickLimit(limitRaw, LIMITS, 20)
  const [extraOpen, setExtraOpen] = useState(false)
  // The extra-filter dialog edits a copy; Apply writes it (Reset clears both, as in the current screen).
  const [extra, setExtra] = useState({ deno: values.deno, minDisp: values.minDisp })
  // Text date fields are typed freely; they are written to the URL when the field loses focus.
  const [dates, setDates] = useState({ from: values.from, to: values.to })
  const setNow = (k: keyof Filters) => onSelect((v) => write({ [k]: v } as Partial<Filters>, true))

  const rows = useMemo(
    () =>
      ALL_ROWS.filter(
        (r) =>
          (values.atm === 'All ATM' || r.atmId === values.atm) &&
          (values.deno === 'All' || r.isTotal || r.denomination === values.deno) &&
          (!values.minDisp || r.isTotal || r.dispenseAmount >= Number(values.minDisp)),
      ),
    [values.atm, values.deno, values.minDisp],
  )
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const current = Math.min(page, pages)
  const visible = rows.slice((current - 1) * limit, current * limit)

  const search = () => {
    write({ ...dates, page: 1 } as Partial<Filters>)
    toast.info(`Filtered ${rows.length} records for ${values.month}`)
  }
  const reset = () => {
    setDates({ from: DEFAULTS.from, to: DEFAULTS.to })
    setExtra({ deno: 'All', minDisp: '' })
    write({ ...DEFAULTS })
    toast.info('Filters reset to default')
  }
  const exportFile = (format: 'csv' | 'xlsx') => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      'monthly-cbr-mis-october-2026',
      COLS.map((c) => c.label),
      rows.map((r) => COLS.map((c) => c.csv(r))),
    )
    toast.success(`Monthly CBR MIS report exported successfully (${format.toUpperCase()})`)
  }

  const th =
    'border-r border-b border-warning-600/25 bg-warning-50 px-3 py-2 text-center text-caption font-semibold whitespace-nowrap text-warning-700'
  const sel = (k: keyof Filters, label: string, all: [string, string] | null, opts: string[]) => (
    <Field label={label} required={k === 'month'}>
      <Select value={values[k]} onChange={setNow(k)} aria-label={label}>
        {all ? <option value={all[0]}>{all[1]}</option> : null}
        {opts.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </Select>
    </Field>
  )

  return (
    <div className="pb-6">
      <PageHeader
        title="Monthly CBR report"
        breadcrumbs={[REPORTS_CRUMB, { label: 'Monthly CBR report' }]}
        actions={
          <>
            <Button
              variant="ghost"
              size="sm"
              icon="filter"
              onClick={() => {
                setExtra({ deno: values.deno, minDisp: values.minDisp })
                setExtraOpen(true)
              }}
            >
              Add filter option
            </Button>
            {allowRep('Export') ? (
              <DownloadMenu
                items={[
                  { label: 'Download CSV', icon: 'fileText', onClick: () => exportFile('csv') },
                  { label: 'Download Excel', icon: 'file', onClick: () => exportFile('xlsx') },
                ]}
              />
            ) : null}
          </>
        }
      />
      <SampleBanner>
        These CBR / EOD rows are fixed sample rows kept from the current screen; there is no server source for this report yet. Only ATM ID,
        denomination and minimum dispense amount narrow the rows.
      </SampleBanner>

      <Card className="mb-3 p-4">
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-8">
          {sel('month', 'Month & Year', null, MONTHS)}
          <Field label="From Date">
            <Input
              value={dates.from}
              placeholder="DD/MM/YYYY"
              onChange={onSelect((from) => setDates((d) => ({ ...d, from })))}
              onBlur={() => write({ from: dates.from }, true)}
              aria-label="From Date"
            />
          </Field>
          <Field label="To Date">
            <Input
              value={dates.to}
              placeholder="DD/MM/YYYY"
              onChange={onSelect((to) => setDates((d) => ({ ...d, to })))}
              onBlur={() => write({ to: dates.to }, true)}
              aria-label="To Date"
            />
          </Field>
          {sel('site', 'Site ID', ['All Sites', 'All Sites'], SITES)}
          {sel('atm', 'ATM ID', ['All ATM', 'All ATM'], ATMS)}
          {sel('fr', 'FR Name', ['All Franchisee', 'All Franchisee'], FRS)}
          {sel('eod', 'CBR / EOD Date Time', ['All', 'All'], EOD_TIMES)}
          {sel('status', 'Status', ['All Status', 'All Status'], STATUSES)}
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="edit-outline" size="sm" icon="refresh" onClick={reset}>
            Reset
          </Button>
          <Button size="sm" icon="search" onClick={search}>
            Search
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-body font-semibold text-ink">Monthly CBR MIS Report – October 2026</h2>
          <span className="text-label text-muted">
            Total Records: <b className="text-ink tabular-nums">{rows.length}</b>
          </span>
        </div>
        {visible.length === 0 ? (
          <EmptyState icon="search" title="No CBR records match your filters." />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="pin-sn-id w-full border-separate border-spacing-0 text-label" style={{ minWidth: 3400 }}>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c.label} className={th}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.sn} className={r.isTotal ? 'bg-warning-50 font-semibold text-ink' : 'hover:bg-brand-50/30'}>
                    {COLS.map((c) => (
                      <td
                        key={c.label}
                        className={`border-r border-b border-line px-3 py-2 whitespace-nowrap tabular-nums ${c.left ? 'text-left' : 'text-center'}`}
                      >
                        {(c.cell ?? c.csv)(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          page={current}
          limit={limit}
          total={rows.length}
          limits={LIMITS}
          onPage={(p: number) => write({ page: p })}
          onLimit={(l: number) => write({ limit: l })}
        />
      </Card>

      <Modal
        open={extraOpen}
        title="Additional filter options"
        onClose={() => setExtraOpen(false)}
        footer={
          <>
            <Button
              variant="edit-outline"
              onClick={() => {
                setExtra({ deno: 'All', minDisp: '' })
                write({ deno: 'All', minDisp: '' })
                setExtraOpen(false)
              }}
            >
              Reset
            </Button>
            <Button
              onClick={() => {
                write({ deno: extra.deno, minDisp: extra.minDisp })
                setExtraOpen(false)
                toast.info('Additional filters applied')
              }}
            >
              Apply filters
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Filter by specific denomination">
            <Select value={extra.deno} onChange={onSelect((deno) => setExtra((x) => ({ ...x, deno })))} aria-label="Denomination">
              {DENOMS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Minimum dispense amount (₹)">
            <Input
              type="number"
              min={0}
              placeholder="e.g. 20000"
              value={extra.minDisp}
              onChange={onSelect((minDisp) => setExtra((x) => ({ ...x, minDisp })))}
              aria-label="Minimum dispense amount"
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

// ── API mode: computed on the server from the daily CBR + EOD records ──────────────────────────────
type Num = number | null
type MisRow = {
  atmId: string
  siteId: string
  frId: string
  franchiseName: string
  date: string
  dateTime: string
  denomination: number | null
  isTotal: boolean
  status: string
  opening: Num
  openingAmount: Num
  dispense: Num
  dispenseAmount: Num
  purgeBin: Num
  purgeBinAmount: Num
  cassettes: Num
  cassettesAmount: Num
  overage: Num
  overageAmount: Num
  shortage: Num
  shortageAmount: Num
  physicalBefore: Num
  physicalBeforeAmount: Num
  deposit: Num
  depositAmount: Num
  loading: Num
  loadingAmount: Num
  closing: Num
  closingAmount: Num
  switchCounter: Num
  switchCounterAmount: Num
  remark: string
  issuedIndent: string
  withdrawalIndent: string
  loadedAmount: string | number
  cashInHand: string
}
type MisOut = {
  month: string
  from: string
  to: string
  available: boolean
  months: string[]
  entries: number
  atms: number
  rows: MisRow[]
  totals: Record<string, number>
  options: {
    sites: string[]
    atms: string[]
    franchises: { frId: string; name: string }[]
    eodTimes: string[]
    statuses: string[]
    denominations: number[]
  }
}
const num = (v: Num) => (v === null || v === undefined ? '-' : v.toLocaleString('en-IN'))
const txt = (v: string | number | null | undefined) =>
  v === null || v === undefined || v === '' ? '-' : typeof v === 'number' ? v.toLocaleString('en-IN') : v
const SCOLS: { label: string; get: (r: MisRow) => string; left?: boolean }[] = [
  { label: 'ATM ID', get: (r) => r.atmId },
  { label: 'CBR / EOD Date Time', get: (r) => (r.isTotal ? 'TOTAL' : r.dateTime) },
  { label: 'Denomination', get: (r) => (r.isTotal ? '-' : String(r.denomination)) },
  ...(
    [
      ['opening', 'Opening'],
      ['dispense', 'Dispense'],
      ['purgeBin', 'Cash in Purge Bin'],
      ['cassettes', 'Cash in Cassettes'],
      ['overage', 'Overage'],
      ['shortage', 'Shortage'],
      ['physicalBefore', 'Physical Cash Before Replenishment'],
      ['deposit', 'Deposit'],
      ['loading', 'Loading'],
      ['closing', 'Closing Balance'],
      ['switchCounter', 'Switch Counter'],
    ] as const
  ).flatMap(([k, l]) => [
    { label: l, get: (r: MisRow) => num(r[k]) },
    { label: `${l} Amount (₹)`, get: (r: MisRow) => num(r[`${k}Amount`]) },
  ]),
  { label: 'Status', get: (r) => r.status },
  { label: 'Remark', get: (r) => txt(r.remark), left: true },
  { label: 'Issued Indent', get: (r) => txt(r.issuedIndent) },
  { label: 'Withdrawal Indent (₹)', get: (r) => txt(r.withdrawalIndent === '' ? '' : Number(r.withdrawalIndent)) },
  { label: 'Loaded Amount (₹)', get: (r) => txt(r.loadedAmount) },
  { label: 'Cash in Hand (₹)', get: (r) => txt(r.cashInHand) },
  { label: 'Site ID', get: (r) => txt(r.siteId) },
  { label: 'Franchise', get: (r) => txt(r.franchiseName), left: true },
  { label: 'Franchise ID', get: (r) => txt(r.frId) },
]
/** DD/MM/YYYY → YYYY-MM-DD ('' when not a full date). */
const dmyToIso = (s: string) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s.trim())
  return m ? `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}` : ''
}
const SDEFAULTS = { month: '', from: '', to: '', site: '', atm: '', fr: '', eod: '', status: '', deno: '', minDisp: '' }
type SFilters = typeof SDEFAULTS

const amt = (v: unknown) => Number(v) || 0

function ServerCbrMis() {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const { values, page, limitRaw, write } = useAppliedFilters(SDEFAULTS)
  const limit = pickLimit(limitRaw, LIMITS, 20)
  const month = values.month || thisMonth()
  const views = useReportViews()
  const setNow = (k: keyof SFilters) => onSelect((v) => write({ [k]: v } as Partial<SFilters>, true))
  const q = useApi(
    () =>
      get<MisOut>('/reports/monthly/cbr-mis/detail', {
        month,
        from: dmyToIso(values.from) || undefined,
        to: dmyToIso(values.to) || undefined,
        siteId: values.site || undefined,
        atmId: values.atm || undefined,
        frId: values.fr || undefined,
        eod: values.eod || undefined,
        status: values.status || undefined,
        deno: values.deno || undefined,
        minDispense: values.minDisp || undefined,
      }),
    [month, values.from, values.to, values.site, values.atm, values.fr, values.eod, values.status, values.deno, values.minDisp],
  )
  const out = q.data
  const rows = out?.rows ?? []
  const months = useMemo(() => [...new Set([thisMonth(), month, ...(out?.months ?? [])])].sort().reverse(), [out?.months, month])
  const lastMonth = [...(out?.months ?? [])].sort().at(-1)
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const current = Math.min(page, pages)
  const visible = rows.slice((current - 1) * limit, current * limit)
  const label = monthLabel(month)

  const setDay = (k: 'from' | 'to') => onSelect((v) => write({ [k]: v.split('-').reverse().join('/') } as Partial<SFilters>, true))
  const exportFile = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    if (!rows.length) return toast.info('No records to export')
    downloadCsv(
      `monthly-cbr-mis-${month}`,
      ['S.N.', ...SCOLS.map((c) => c.label)],
      rows.map((r, i) => [String(i + 1), ...SCOLS.map((c) => c.get(r))]),
    )
    toast.success(`Monthly CBR MIS report exported (${rows.length} rows)`)
  }
  const th =
    'sticky top-0 z-10 border-r border-b border-warning-600/25 bg-warning-50 px-3 py-2 text-center text-caption font-semibold whitespace-nowrap text-warning-700'
  const sel = (k: keyof SFilters, lbl: string, all: string, opts: (string | [string, string])[]) => (
    <FilterField label={lbl}>
      <Select value={values[k]} onChange={setNow(k)} aria-label={lbl}>
        <option value="">{all}</option>
        {opts.map((o) =>
          Array.isArray(o) ? (
            <option key={o[0]} value={o[0]}>
              {o[1]}
            </option>
          ) : (
            <option key={o}>{o}</option>
          ),
        )}
      </Select>
    </FilterField>
  )
  const totals = rows.filter((r) => r.isTotal)
  const notes = rows.filter((r) => !r.isTotal)

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Monthly CBR report"
        singleLine
        info="From the daily denomination-wise CBR uploads; status from the CBR master record or the CRM EOD of the same date. Cash in cassettes, deposit and cash in hand are not captured in the daily CBR and show “-”."
        breadcrumbs={[REPORTS_CRUMB, { label: 'Monthly CBR report' }]}
        actions={
          <>
            {views.tabs}
            <Button variant="secondary" size="sm" icon="refresh" onClick={q.reload}>
              Refresh
            </Button>
          </>
        }
      />
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={out ? out.entries : null}
          noun={['CBR entry', 'CBR entries']}
          note={out ? `${out.atms} ATM${out.atms === 1 ? '' : 's'} · ${rows.length} rows` : undefined}
          view={
            <Select
              className="w-44! shrink-0"
              value={month}
              onChange={onSelect((m) => write({ month: m, from: '', to: '' }, true))}
              aria-label="Month & Year"
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          }
        >
          <FiltersButton
            cols={2}
            count={(Object.keys(SDEFAULTS) as (keyof SFilters)[]).filter((k) => k !== 'month' && values[k]).length}
            onReset={() => write({ ...SDEFAULTS, month: values.month })}
          >
            <FilterField label="From Date">
              <Input type="date" value={dmyToIso(values.from)} onChange={setDay('from')} aria-label="From Date" />
            </FilterField>
            <FilterField label="To Date">
              <Input type="date" value={dmyToIso(values.to)} onChange={setDay('to')} aria-label="To Date" />
            </FilterField>
            {sel('site', 'Site ID', 'All Sites', out?.options.sites ?? [])}
            {sel('atm', 'ATM ID', 'All ATM', out?.options.atms ?? [])}
            {sel(
              'fr',
              'FR Name',
              'All Franchisee',
              (out?.options.franchises ?? []).map((f) => [f.frId, f.name] as [string, string]),
            )}
            {sel('eod', 'CBR / EOD Date Time', 'All', out?.options.eodTimes ?? [])}
            {sel('status', 'Status', 'All Status', out?.options.statuses ?? [])}
            {sel(
              'deno',
              'Denomination',
              'All Denominations',
              (out?.options.denominations ?? [100, 200, 500]).map((d) => [String(d), `₹${d} Notes Only`] as [string, string]),
            )}
            <FilterField label="Minimum dispense amount (₹)">
              <Input
                type="number"
                min={0}
                placeholder="e.g. 20000"
                value={values.minDisp}
                onChange={setNow('minDisp')}
                aria-label="Minimum dispense amount"
              />
            </FilterField>
          </FiltersButton>
          {allowRep('Export') ? (
            <Button className="shrink-0" variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={exportFile}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {q.error ? (
          <ErrorState title="Could not load the CBR MIS" message={q.error} onRetry={q.reload} />
        ) : !out ? (
          <Loading />
        ) : !out.available ? (
          <EmptyState
            icon="inbox"
            title={`No CBR data for ${label}`}
            description="No daily CBR has been uploaded for this month yet."
            action={
              lastMonth && lastMonth !== month ? (
                <Button size="sm" variant="brand-outline" onClick={() => write({ month: lastMonth, from: '', to: '' }, true)}>
                  Open {monthLabel(lastMonth)}
                </Button>
              ) : undefined
            }
          />
        ) : views.analytics && rows.length ? (
          <ReportAnalytics
            rows={totals}
            noun={['CBR entry', 'CBR entries']}
            date={(r) => r.date}
            sum={(r) => amt(r.loadingAmount)}
            trend="Cash loaded"
            facts={[
              { label: 'CBR entries', value: out.entries.toLocaleString('en-IN'), icon: 'database', hint: label },
              { label: 'Cash loaded', value: totalOf(totals, (r) => amt(r.loadingAmount)), icon: 'banknote' },
              { label: 'Dispensed', value: totalOf(totals, (r) => amt(r.dispenseAmount)), icon: 'wallet' },
              { label: 'Shortage', value: totalOf(totals, (r) => amt(r.shortageAmount)), icon: 'alertTriangle', tone: 'warning' },
              { label: 'Overage', value: totalOf(totals, (r) => amt(r.overageAmount)), icon: 'trendingUp' },
              { label: 'ATMs', value: out.atms.toLocaleString('en-IN'), icon: 'atm' },
            ]}
            groups={[
              {
                title: 'Cash loaded by ATM',
                icon: 'atm',
                by: (r) => r.atmId,
                sum: (r) => amt(r.loadingAmount),
                pick: (atm) => views.records({ atm }),
              },
              {
                title: 'Dispensed by ATM',
                icon: 'wallet',
                by: (r) => r.atmId,
                sum: (r) => amt(r.dispenseAmount),
                pick: (atm) => views.records({ atm }),
              },
            ]}
          >
            <Panel title="Dispensed by note" icon="banknote">
              <RankBars
                rows={[...new Set(notes.map((r) => String(r.denomination)))].map((d) => ({
                  key: d,
                  label: `₹${d}`,
                  value: notes.filter((r) => String(r.denomination) === d).reduce((s, r) => s + amt(r.dispenseAmount), 0),
                }))}
                format={rupees}
              />
            </Panel>
          </ReportAnalytics>
        ) : visible.length === 0 ? (
          <EmptyState icon="search" title="No CBR records match your filters." />
        ) : (
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className="pin-sn-id w-full border-separate border-spacing-0 text-label" style={{ minWidth: 3600 }}>
              <thead>
                <tr>
                  <th className={th}>S.N.</th>
                  {SCOLS.map((c) => (
                    <th key={c.label} className={th}>
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr
                    key={`${r.atmId}-${r.date}-${r.denomination ?? 'T'}`}
                    className={r.isTotal ? 'bg-warning-50 font-semibold text-ink' : 'hover:bg-brand-50/30'}
                  >
                    <td className="border-r border-b border-line px-3 py-2 text-center whitespace-nowrap tabular-nums">
                      {(current - 1) * limit + i + 1}
                    </td>
                    {SCOLS.map((c) => (
                      <td
                        key={c.label}
                        className={`border-r border-b border-line px-3 py-2 whitespace-nowrap tabular-nums ${c.left ? 'text-left' : 'text-center'}`}
                      >
                        {c.get(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {out && out.available && !(views.analytics && rows.length) ? (
          <Pagination
            page={current}
            limit={limit}
            total={rows.length}
            limits={LIMITS}
            onPage={(p: number) => write({ page: p })}
            onLimit={(l: number) => write({ limit: l })}
          />
        ) : null}
      </Card>
    </div>
  )
}
