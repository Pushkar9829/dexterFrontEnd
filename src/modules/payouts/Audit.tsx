// /finance/payouts/audit: payout audit log. Same as the current screen: from / to date, entries count, search,
// area and user filters, CSV download (itself logged), 25 rows per page. Entries are read-only.
import { useMemo, useState } from 'react'
import { logPayout, usePayoutAudit, type PayoutAudit } from '@/data/payout'
import { actor } from './overview/compute'
import { CRISP_SCOPE, Badge, Input, PageHeader } from '@/ds/ui'
import { AreaTabs, PayoutDataNotice, dateTime } from './shared'
import { XTable, type XCol, type XFilter } from './table'

const COLS: XCol<PayoutAudit>[] = [
  { label: 'Date & time', value: (e) => dateTime(e.at) },
  { label: 'User', value: (e) => e.by },
  { label: 'Area', value: (e) => e.area },
  { label: 'Reference', value: (e) => e.ref, cell: (e) => <Cut text={e.ref} w="max-w-[260px]" /> },
  { label: 'Action', value: (e) => e.action, cell: (e) => <Cut text={e.action} w="max-w-[300px]" /> },
  { label: 'Before', value: (e) => e.before ?? '—', cell: (e) => <Cut text={e.before ?? '—'} w="max-w-[260px] text-muted" /> },
  { label: 'After', value: (e) => e.after ?? '—', cell: (e) => <Cut text={e.after ?? '—'} w="max-w-[260px]" /> },
]
/** Long text on one line; the full text in the tooltip. */
function Cut({ text, w }: { text: string; w: string }) {
  return (
    <span className={`block truncate ${w}`} title={text}>
      {text}
    </span>
  )
}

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
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="" />
      <PayoutDataNotice />
      <PageHeader
        info="Complete change history for payouts: calculations, adjustments, approvals, rule changes, AI reviews and report exports. Entries cannot be edited."
        title="Payout audit log"
        singleLine
        breadcrumbs={[{ label: 'Payouts', to: '/finance/payouts' }]}
        meta={
          <Badge>
            {from || to
              ? `${rows.length.toLocaleString('en-IN')} of ${all.length.toLocaleString('en-IN')}`
              : all.length.toLocaleString('en-IN')}{' '}
            entries
          </Badge>
        }
      />
      <XTable
        fill
        toolbar={
          <span className="flex items-center gap-1 text-label text-muted">
            <Input
              type="date"
              className="w-[8.5rem]!"
              value={from}
              max={to || undefined}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setFrom(e.target.value)}
              aria-label="From date"
              title="From date"
            />
            –
            <Input
              type="date"
              className="w-[8.5rem]!"
              value={to}
              min={from || undefined}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setTo(e.target.value)}
              aria-label="To date"
              title="To date"
            />
          </span>
        }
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
