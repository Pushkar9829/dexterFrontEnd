import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { cbrMaster, counterLoader, counterStore, type CashKind, type CashRecord } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { Badge, Select } from '@/ds/ui'
import { todayIso } from '@/lib/format'
import { resolveSite } from '@/lib/siteRef'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { StatusPill, statusLabel } from '../shared'
import { isUploaded, isoAddDays } from './cashRows'
import CashRecordPage from '../cash/CashRecord'
import { registerOf } from '../cash/kinds'

// MIS & Reports › EOD summary (client 23.12.2026): one row per ATM and day with the CBR or cash loading record behind it,
// and the last counter clear of every ATM. View only; a row with a record opens that record.

type Atm = { siteId: string; atmId: string; franchise: string; frId: string; location: string; kind: CashKind }
type Day = Atm & { date: string; rec?: CashRecord; uploaded: boolean }
type Counter = Atm & { eodAt: string; make: string; lastClear: string; by: string; days: number | null }

const REGISTER = (r: Atm) => (r.kind === 'CBR' ? 'CBR' : 'Cash Loading')
const SETS = [
  ['', 'Upload status, 7 days'],
  ['30', 'Upload status, 30 days'],
  ['90', 'Upload status, 90 days'],
  ['counters', 'Counter clears'],
] as const

/** The report, or the entry behind one of its rows (?record=ID), so the reader never leaves EOD summary. */
export default function EodSummaryMis() {
  const id = useSearchParams()[0].get('record')
  return id ? <CashRecordPage key={id} reg={registerOf(/^CL-/i.test(id) ? 'cl' : 'cbr')} id={id} /> : <DaysReport />
}

function DaysReport() {
  const [params, setParams] = useSearchParams()
  const set = params.get('data') ?? ''
  const cbr = cbrMaster.store.use()
  const cl = clMaster.store.use()
  const loads = [cbrMaster.loader.use(), clMaster.loader.use()]
  const counters = counterStore.use()
  const counterLoad = counterLoader.use()

  const { atms, end, byDay } = useMemo(() => {
    const recs = [...cbr, ...cl]
    const sites = new Map<string, Atm>()
    const days = new Map<string, CashRecord[]>()
    for (const r of recs) {
      if (!sites.has(r.siteId))
        sites.set(r.siteId, {
          siteId: r.siteId,
          atmId: r.atmId,
          franchise: r.franchiseName,
          frId: r.frId,
          location: r.atmLocation,
          kind: r.kind,
        })
      const key = `${r.siteId}|${r.date}`
      days.set(key, [...(days.get(key) ?? []), r])
    }
    return { atms: [...sites.values()], end: recs.reduce((m, r) => (r.date > m ? r.date : m), '') || todayIso(), byDay: days }
  }, [cbr, cl])

  const span = Number(set) || 7
  const days = useMemo(
    () =>
      Array.from({ length: span }, (_, i) => isoAddDays(end, -i)).flatMap((date) =>
        atms.map((a): Day => {
          const same = byDay.get(`${a.siteId}|${date}`) ?? []
          const rec = same.find(isUploaded) ?? same.find((r) => r.status !== 'Rejected') ?? same[0]
          return { ...a, date, rec, uploaded: !!rec && isUploaded(rec) }
        }),
      ),
    [atms, byDay, end, span],
  )
  const clears = atms.map((a): Counter => {
    const c = counters.find((x) => x.atmId === a.atmId)
    return {
      ...a,
      eodAt: c?.eodAt ?? '',
      make: c?.make ?? resolveSite(a.siteId)?.machineType ?? '',
      lastClear: c?.lastClear ?? '',
      by: c?.by ?? '',
      days: c?.lastClear ? Math.max(0, Math.round((Date.parse(todayIso()) - Date.parse(c.lastClear.slice(0, 10))) / 86_400_000)) : null,
    }
  })

  const loading = loads.some((l) => l.loading)
  const error = loads.map((l) => l.error).find(Boolean)
  const view = (
    <Select
      className="w-52! shrink-0"
      value={set}
      onChange={(e: { target: { value: string } }) => {
        const q = new URLSearchParams()
        if (params.get('show')) q.set('show', params.get('show')!)
        if (e.target.value) q.set('data', e.target.value)
        setParams(q)
      }}
      aria-label="Data"
    >
      {SETS.map(([value, label]) => (
        <option key={value} value={value}>
          {label}
        </option>
      ))}
    </Select>
  )
  const common = {
    title: 'EOD summary',
    info: 'Whether each ATM uploaded its CBR or cash loading record with a document, day by day up to the latest entry, and the last counter clear of every ATM. View only.',
    view,
    canExport: true,
  }

  if (set === 'counters')
    return (
      <MisReport<Counter>
        key="counters"
        {...common}
        file="counter-clears"
        noun={['ATM', 'ATMs']}
        load={{
          data: loading || counterLoad.loading ? null : clears,
          error: error ?? counterLoad.error,
          loading: loading || counterLoad.loading,
          reload: () => void counterLoader.reload(),
        }}
        columns={[
          { header: 'ATM ID', text: (r) => r.atmId },
          { header: 'EOD date and time', text: (r) => at(r.eodAt) },
          { header: 'Make', text: (r) => r.make },
          { header: 'Last clear date and time', text: (r) => at(r.lastClear) },
          { header: 'Recorded by', text: (r) => r.by },
          { header: 'Days since clear', align: 'right', text: (r) => (r.days == null ? '' : count(r.days)) },
          { header: 'Site ID', text: (r) => r.siteId },
          { header: 'Franchise', text: (r) => r.franchise, wide: true },
          { header: 'Franchise ID', text: (r) => r.frId },
          { header: 'ATM location', text: (r) => r.location, wide: true },
          { header: 'Register', text: REGISTER },
        ]}
        rowKey={(r) => r.siteId}
        date={(r) => r.lastClear}
        dateLabel="Cleared"
        trend="Counters cleared"
        search={(r) => [r.atmId, r.siteId, r.franchise, r.location]}
        searchHint="Search ATM, site or franchise"
        filters={[
          { key: 'cleared', label: 'Counter', any: 'All ATMs', of: clearedIn, bar: true },
          { key: 'register', label: 'Register', any: 'Both registers', of: REGISTER },
          { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchise },
          { key: 'make', label: 'Make', any: 'Any make', of: (r) => r.make },
        ]}
        facts={(rows) => [
          { label: 'ATMs', value: count(rows.length), icon: 'atm' },
          { label: 'Cleared in 7 days', value: countOf(rows, (r) => r.days != null && r.days <= 7), icon: 'checkCircle' },
          { label: 'Cleared before that', value: countOf(rows, (r) => r.days != null && r.days > 7), icon: 'clock', tone: 'warning' },
          { label: 'Never recorded', value: countOf(rows, (r) => r.days == null), icon: 'alertTriangle', tone: 'warning' },
        ]}
        groups={[
          { title: 'By last clear', icon: 'refresh', by: clearedIn, pick: 'cleared' },
          { title: 'By register', icon: 'database', by: REGISTER, pick: 'register' },
          { title: 'By make', icon: 'layers', by: (r) => r.make, pick: 'make' },
          {
            title: 'Not cleared in 7 days, by franchise',
            icon: 'users',
            by: (r) => (r.days != null && r.days <= 7 ? null : r.franchise),
            pick: 'fr',
          },
        ]}
      />
    )

  const status = (r: Day) => (r.rec ? statusLabel(r.rec.status) : 'No record')
  const upload = (r: Day) => (r.uploaded ? 'Uploaded' : 'Not uploaded')
  const columns: MisColumn<Day>[] = [
    { header: 'ATM ID', text: (r) => r.atmId },
    { header: 'Register', text: REGISTER },
    { header: 'CBR date', text: (r) => onDay(r.date) },
    { header: 'CBR uploaded', text: upload, cell: (r) => <Badge tone={r.uploaded ? 'success' : 'danger'}>{upload(r)}</Badge> },
    {
      header: 'Record status',
      text: status,
      cell: (r) => (r.rec ? <StatusPill status={r.rec.status} locked={r.rec.locked} /> : 'No record'),
    },
    { header: 'Record ID', text: (r) => r.rec?.id ?? '' },
    { header: 'Site ID', text: (r) => r.siteId },
    { header: 'Franchise', text: (r) => r.franchise, wide: true },
    { header: 'Franchise ID', text: (r) => r.frId },
    { header: 'ATM location', text: (r) => r.location, wide: true },
    { header: 'Amount', align: 'right', text: (r) => money(r.rec?.amount) },
    { header: 'Documents', text: (r) => (r.rec?.documents ?? []).map((d) => d.name).join(', '), wide: true },
    { header: 'Channel', text: (r) => r.rec?.channel ?? '' },
    { header: 'Submitted by', text: (r) => r.rec?.trail.submittedBy ?? '' },
    { header: 'Submitted on', text: (r) => at(r.rec?.trail.submittedAt) },
    { header: 'Verified by', text: (r) => r.rec?.trail.verifiedBy ?? '' },
    { header: 'Verified on', text: (r) => at(r.rec?.trail.verifiedAt) },
    { header: 'Approved by', text: (r) => r.rec?.trail.approvedBy ?? '' },
    { header: 'Approved on', text: (r) => at(r.rec?.trail.approvedAt) },
    { header: 'Remarks', text: (r) => r.rec?.remarks ?? '', wide: true },
  ]
  return (
    <MisReport<Day>
      key="days"
      {...common}
      file="eod-summary"
      noun={['ATM-day', 'ATM-days']}
      load={{
        data: loading ? null : days,
        error,
        loading,
        reload: () => void Promise.all([cbrMaster.loader.reload(), clMaster.loader.reload()]),
      }}
      columns={columns}
      rowKey={(r) => `${r.siteId}|${r.date}`}
      onOpen={(r) => {
        if (!r.rec) return
        const q = new URLSearchParams(params)
        q.set('record', r.rec.id)
        setParams(q)
      }}
      date={(r) => r.date}
      dateLabel="Date"
      sum={(r) => (r.uploaded ? r.rec?.amount : null)}
      trend="Amount uploaded"
      search={(r) => [r.atmId, r.siteId, r.franchise, r.location, r.rec?.id]}
      searchHint="Search ATM, site, franchise or record"
      filters={[
        { key: 'upload', label: 'Upload', any: 'All ATM-days', of: upload, bar: true },
        { key: 'status', label: 'Record status', any: 'Any status', of: status },
        { key: 'register', label: 'Register', any: 'Both registers', of: REGISTER },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.franchise },
      ]}
      facts={(rows) => {
        const up = rows.filter((r) => r.uploaded).length
        return [
          { label: 'ATM-days', value: count(rows.length), icon: 'calendar', hint: `${onDay(isoAddDays(end, 1 - span))} to ${onDay(end)}` },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
          { label: 'Uploaded', value: count(up), icon: 'checkCircle', hint: `${percent(up, rows.length)}% of the ATM-days` },
          { label: 'Not uploaded', value: count(rows.length - up), icon: 'alertTriangle', tone: 'warning' },
          { label: 'Without any record', value: countOf(rows, (r) => !r.rec), icon: 'inbox' },
          { label: 'Awaiting check', value: countOf(rows, (r) => /^Pending/.test(r.rec?.status ?? '')), icon: 'clock' },
        ]
      }}
      groups={[
        { title: 'Uploaded per day', icon: 'checkCircle', by: (r) => (r.uploaded ? onDay(r.date) : null) },
        { title: 'Not uploaded per day', icon: 'clock', by: (r) => (r.uploaded ? null : onDay(r.date)) },
        { title: 'By record status', icon: 'listChecks', by: status, pick: 'status' },
        { title: 'By register', icon: 'database', by: (r) => `${REGISTER(r)}: ${upload(r).toLowerCase()}` },
        { title: 'Not uploaded, by franchise', icon: 'users', by: (r) => (r.uploaded ? null : r.franchise), pick: 'fr' },
        { title: 'Uploaded, by franchise', icon: 'store', by: (r) => (r.uploaded ? r.franchise : null), pick: 'fr' },
      ]}
    />
  )
}

const clearedIn = (r: Counter) =>
  r.days == null ? 'Never recorded' : r.days <= 7 ? 'In the last 7 days' : r.days <= 30 ? '8 to 30 days ago' : 'Over 30 days ago'
