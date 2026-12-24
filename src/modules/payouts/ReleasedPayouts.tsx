// Released payouts of an SMF / MF / franchise and its network (GET /payout/history). Runs Dexter is still working on
// are not listed; the server leaves them out.
import { get } from '@/lib/api'
import { fmtDay } from '@/lib/format'
import { useApi } from '@/lib/useApi'
import { Badge } from '@/ds/ui'
import { ClientList, type Col } from '@/modules/admin/shared'
import { monthLabel } from '@/data/payout'
import { inr2 } from './overview/compute'

type Line = {
  lineId: string
  month: string
  atmId: string
  siteId: string
  frId: string
  frName: string
  gross: number
  taxAmt: number
  /** Net payout with later adjustments, in paise. */
  paid: number
  status: string
  utr?: string
  paidDate?: string
}

const tone = (s: string) => (s === 'Paid' ? 'green' : s === 'Failed' ? 'red' : s === 'On hold' ? 'amber' : 'blue')

export default function ReleasedPayouts() {
  const q = useApi(() => get<{ items: Line[] }>('/payout/history'))
  const rows = q.data?.items ?? null
  const uniq = (xs: string[]) => [...new Set(xs)].sort()
  const money = (key: 'gross' | 'taxAmt' | 'paid', header: string): Col<Line> => ({
    key,
    header,
    align: 'right',
    cell: (l) => <span className={`tabular-nums ${key === 'paid' ? 'font-semibold' : ''}`}>{inr2(l[key])}</span>,
    csv: (l) => (l[key] / 100).toFixed(2),
  })
  const columns: Col<Line>[] = [
    { key: 'month', header: 'Month', cell: (l) => <span className="whitespace-nowrap">{monthLabel(l.month)}</span>, csv: (l) => l.month },
    { key: 'atm', header: 'ATM ID', cell: (l) => <span className="font-medium text-ink">{l.atmId}</span>, csv: (l) => l.atmId },
    { key: 'fr', header: 'Franchisee', cell: (l) => l.frName, csv: (l) => l.frName },
    money('gross', 'Gross'),
    money('taxAmt', 'TDS/GST'),
    money('paid', 'Net payout'),
    { key: 'status', header: 'Status', cell: (l) => <Badge tone={tone(l.status)}>{l.status}</Badge>, csv: (l) => l.status },
    { key: 'utr', header: 'UTR', cell: (l) => l.utr ?? '—', csv: (l) => l.utr ?? '' },
    { key: 'date', header: 'Paid on', cell: (l) => (l.paidDate ? fmtDay(l.paidDate) : '—'), csv: (l) => l.paidDate ?? '' },
  ]
  return (
    <ClientList
      title="Franchise"
      info="Payouts Dexter has released for your organisation and the members below it."
      noun={['payout', 'payouts']}
      rows={rows}
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      rowKey={(l) => l.lineId}
      columns={columns}
      search={(l) => `${l.atmId} ${l.siteId} ${l.frName} ${l.utr ?? ''}`}
      searchPlaceholder="Search ATM ID, franchisee or UTR"
      filters={[
        { key: 'month', label: 'Month', options: uniq((rows ?? []).map((l) => l.month)).reverse(), get: (l) => l.month },
        { key: 'status', label: 'Status', options: uniq((rows ?? []).map((l) => l.status)), get: (l) => l.status },
      ]}
      exportName="payouts"
      emptyTitle="No released payouts"
      emptyText="A payout is listed here once Dexter has released it."
      minWidth={1000}
      crisp={{ columnsKey: 'released-payouts' }}
    />
  )
}
