// MIS & Reports › EOD consolidated report, client 23.12.2026: every EOD on record of every ATM (CRM request, or the
// EOD ledger with its NCR / Perto marks), plus the ATM-days of the last 7 days that have none yet (Pending), and each
// ATM's last counter clear. View only: nothing is marked or raised here.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Badge } from '@/ds/ui'
import { counterLoader, counterStore, type CounterClear } from '@/data/cbr'
import {
  crmEodSites,
  dispenserEodSites,
  eodAmountOf,
  eodLoader,
  frNameOf,
  useEod,
  type EodRecord,
  type HistoryEntry,
} from '@/data/eodStore'
import { useSites } from '@/data/network'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { NoAccess, todayIso } from '../shared'
import { useEodRights } from './common'

type Row = {
  id: string
  date: string
  atmId: string
  siteId: string
  frId: string
  location: string
  machine: string
  rec?: EodRecord
  his?: HistoryEntry
  counter?: CounterClear
}
const DAYS = 7
const lastDays = () => {
  const t = new Date(`${todayIso()}T00:00:00Z`).getTime()
  return Array.from({ length: DAYS }, (_, i) => new Date(t - i * 86400_000).toISOString().slice(0, 10))
}
const done = (r: Row) => !!(r.rec || r.his)
const status = (r: Row) => (done(r) ? 'Uploaded' : 'Pending')
const fileOf = (r: Row) => r.rec?.counterSlip.file || (r.his?.source === 'NCR / Perto EOD mark' ? 'EOD done mark' : '')
const onOf = (r: Row) => r.his?.at ?? r.rec?.docket?.at ?? r.rec?.rule.checkedAt
const byOf = (r: Row) => r.his?.by ?? r.rec?.docket?.by ?? r.rec?.channel ?? ''
const amountOf = (r: Row) => (r.rec ? eodAmountOf(r.rec) : (r.his?.amount ?? null))
const sourceOf = (r: Row) => r.his?.source ?? (r.rec ? `CRM ${r.rec.type} EOD` : '')

const COLUMNS: MisColumn<Row>[] = [
  { header: 'Date', text: (r) => onDay(r.date) },
  { header: 'ATM ID', text: (r) => r.atmId },
  { header: 'Site ID', text: (r) => r.siteId },
  { header: 'Location', text: (r) => r.location, wide: true },
  { header: 'Status', text: status, cell: (r) => <Badge tone={done(r) ? 'success' : 'danger'}>{status(r)}</Badge> },
  { header: 'Attached File', text: fileOf, wide: true },
  { header: 'Uploaded On', text: (r) => at(onOf(r)) },
  { header: 'Uploaded By', text: byOf },
  { header: 'Franchise', text: (r) => frNameOf(r.frId), wide: true },
  { header: 'Franchise ID', text: (r) => r.frId },
  { header: 'Machine type', text: (r) => r.machine },
  { header: 'EOD source', text: sourceOf },
  { header: 'EOD stage', text: (r) => r.rec?.stage ?? '' },
  { header: 'EOD amount', align: 'right', text: (r) => money(amountOf(r)) },
  { header: 'Docket no.', text: (r) => r.rec?.docket?.no ?? r.his?.docketNo ?? '' },
  { header: 'EOD ID', text: (r) => r.rec?.id ?? r.his?.refId ?? '' },
  { header: 'Ledger', text: (r) => r.his?.ledger ?? '' },
  { header: 'Ledger note', text: (r) => r.his?.text ?? '', wide: true },
  { header: 'Make / Machine', text: (r) => r.counter?.make ?? '' },
  { header: 'EOD Recorded At', text: (r) => at(r.counter?.eodAt) },
  { header: 'Last Counter Cleared', text: (r) => at(r.counter?.lastClear) },
  { header: 'Cleared By', text: (r) => r.counter?.by ?? '' },
]

export function EodConsolidatedMis() {
  const navigate = useNavigate()
  const { records, history } = useEod()
  const { sites } = useSites()
  const load = eodLoader.use()
  const counters = counterStore.use()
  const rights = useEodRights()
  const rows = useMemo(() => {
    const clear = new Map(counters.map((c) => [c.atmId, c]))
    const siteOf = new Map(sites.map((s) => [s.siteId, s]))
    const key = (siteId: string, date: string) => `${siteId}|${date}`
    const out = new Map<string, Row>()
    const add = (x: { siteId: string; atmId: string; frId: string; machineType?: string | null }, date: string, more: Partial<Row>) => {
      const id = key(x.siteId, date)
      const s = siteOf.get(x.siteId)
      const row = out.get(id) ?? {
        id,
        date,
        atmId: x.atmId,
        siteId: x.siteId,
        frId: x.frId,
        location: s?.location ?? '',
        machine: s?.machineType ?? x.machineType ?? '',
        counter: clear.get(x.atmId),
      }
      out.set(id, { ...row, ...more })
    }
    // a rejected request is not an upload; the latest request of the day stands for the day
    for (const r of [...records].sort((a, b) => a.id.localeCompare(b.id))) if (r.stage !== 'Rejected') add(r, r.eodDate, { rec: r })
    for (const h of history) add(h, h.date, { his: h })
    const tracked = [...crmEodSites(sites), ...dispenserEodSites(sites)]
    for (const date of lastDays()) for (const s of tracked) add(s, date, {})
    return [...out.values()].sort((a, b) => b.date.localeCompare(a.date) || a.atmId.localeCompare(b.atmId))
  }, [records, history, sites, counters])
  if (!rights.view) return <NoAccess what="EOD overview" />
  return (
    <MisReport<Row>
      title="EOD consolidated report"
      info={`Every EOD on record of every ATM, and the ATM-days of the last ${DAYS} days that have none yet (Pending), with each ATM's last counter clear. View only.`}
      file="eod-consolidated-report"
      noun={['ATM-day', 'ATM-days']}
      load={{
        data: load.loading && !records.length && !history.length ? null : rows,
        error: rows.length ? null : load.error,
        loading: load.loading,
        reload: () => (void eodLoader.reload(), void counterLoader.reload()),
      }}
      columns={COLUMNS}
      canExport={rights.export}
      rowKey={(r) => r.id}
      onOpen={(r) => (r.rec ? navigate(`/operations/crm-eod-request/record/${encodeURIComponent(r.rec.id)}?source=report`) : undefined)}
      date={(r) => r.date}
      dateLabel="EOD date"
      search={(r) => [r.atmId, r.siteId, r.location, frNameOf(r.frId), byOf(r), r.rec?.id, r.rec?.docket?.no]}
      searchHint="Search ATM, site, location"
      filters={[
        { key: 'status', label: 'Upload status', any: 'All statuses', of: status, bar: true },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'site', label: 'Site ID', any: 'All sites', of: (r) => r.siteId },
        { key: 'location', label: 'Location', any: 'All locations', of: (r) => r.location },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => frNameOf(r.frId) },
        { key: 'machine', label: 'Machine type', any: 'All machines', of: (r) => r.machine },
        { key: 'kind', label: 'EOD source', any: 'All', of: sourceOf },
        { key: 'by', label: 'Uploaded by', any: 'Anyone', of: byOf },
      ]}
      facts={(list) => {
        const up = list.filter(done).length
        return [
          { label: 'EODs uploaded', value: count(up), icon: 'checkCircle' },
          { label: 'EOD pending', value: count(list.length - up), icon: 'clock', hint: `In the last ${DAYS} days`, tone: 'warning' },
          { label: 'Uploaded', value: `${percent(up, list.length)}%`, icon: 'chart', hint: `Of ${count(list.length)} ATM-days` },
          { label: 'EOD amount', value: totalOf(list, (r) => amountOf(r) ?? 0), icon: 'banknote' },
          { label: 'NCR / Perto marks', value: countOf(list, (r) => r.his?.source === 'NCR / Perto EOD mark'), icon: 'listChecks' },
          { label: 'ATMs', value: distinct(list, (r) => r.atmId), icon: 'atm' },
        ]
      }}
      groups={[
        { title: 'By upload status', icon: 'listChecks', by: status, pick: 'status' },
        { title: 'By EOD source', icon: 'layers', by: (r) => sourceOf(r) || null, pick: 'kind' },
        { title: 'Pending by ATM', icon: 'atm', by: (r) => (done(r) ? null : r.atmId), pick: 'atm' },
        { title: 'Pending by location', icon: 'mapPin', by: (r) => (done(r) ? null : r.location), pick: 'location' },
        { title: 'Uploaded by', icon: 'users', by: (r) => byOf(r) || null, pick: 'by' },
        { title: 'EOD amount by ATM', icon: 'banknote', by: (r) => r.atmId, sum: (r) => amountOf(r) ?? 0, pick: 'atm' },
      ]}
    />
  )
}
