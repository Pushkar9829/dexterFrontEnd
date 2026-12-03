// /finance/payouts/audit: payout audit log. Same as the current screen: from / to date, entries count, search,
// area and user filters, CSV download (itself logged), 25 rows per page. Entries are read-only.
import { useMemo, useState } from 'react'
import { logPayout, usePayoutAudit, type PayoutAudit } from '@/data/payout'
import { actor } from '@/pages/payout/overview/compute'
import { Card, PageHeader } from '~/ds/ui'
import { AreaTabs, PayoutDataNotice, dateTime } from './shared'
import { FIn, XTable, type XCol, type XFilter } from './table'

const COLS: XCol<PayoutAudit>[] = [
  { label: 'Date & time', value: (e) => dateTime(e.at) },
  { label: 'User', value: (e) => e.by },
  { label: 'Area', value: (e) => e.area },
  { label: 'Reference', value: (e) => e.ref, className: 'max-w-[260px] whitespace-normal' },
  { label: 'Action', value: (e) => e.action, className: 'max-w-[300px] whitespace-normal' },
  { label: 'Before', value: (e) => e.before ?? '—', className: 'max-w-[260px] whitespace-normal text-muted' },
  { label: 'After', value: (e) => e.after ?? '—', className: 'max-w-[260px] whitespace-normal' },
]
const FILTERS: XFilter<PayoutAudit>[] = [
  { label: 'Area', get: (e) => e.area },
  { label: 'User', get: (e) => e.by },
]

export default function Audit() {
  const all = usePayoutAudit()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const rows = useMemo(() => all.filter((e) => (!from || e.at.slice(0, 10) >= from) && (!to || e.at.slice(0, 10) <= to)), [all, from, to])
  return (
    <div className="flex flex-col">
      <AreaTabs current="" />
      <PayoutDataNotice />
      <PageHeader title="Payout audit log" breadcrumbs={[{ label: 'Payouts', to: '/finance/payouts' }]} />
      <p className="-mt-2 mb-3 text-[13px] text-muted">Complete change history for payouts: calculations, adjustments, approvals, rule changes, AI reviews and report exports. Entries cannot be edited.</p>
      <Card className="mb-3 flex flex-wrap items-end gap-3 p-3">
        <FIn label="From date" type="date" value={from} onChange={setFrom} className="w-44" />
        <FIn label="To date" type="date" value={to} onChange={setTo} className="w-44" />
        <span className="ml-auto text-[12px] text-muted">
          {rows.length.toLocaleString('en-IN')} of {all.length.toLocaleString('en-IN')} entries
        </span>
      </Card>
      <XTable
        title="Audit entries"
        cols={COLS}
        rows={rows}
        filters={FILTERS}
        rowKey={(e) => e.id}
        fileName="Payout_Audit_Log"
        pageSize={25}
        totals={false}
        empty="No audit entries yet."
        onExport={(n) => logPayout({ by: actor(), area: 'Audit Log', ref: 'Payout audit log', action: `Exported ${n} entries (CSV)` })}
      />
    </div>
  )
}
