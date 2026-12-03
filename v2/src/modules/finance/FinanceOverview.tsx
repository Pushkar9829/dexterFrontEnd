import { useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { Badge, Button, Card, DataTable, ErrorState, LinkButton, PageHeader } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useApi } from '~/lib/useApi'
import { FIN_STATUSES, STATUS, type FinStatus } from './lib'
import { GROUP_TITLE, REGISTERS, type Register } from './registers'

// Replaces the Finance hub of tiles: every register in one table with its approval counts; a row opens the list,
// a count opens the list on that tab.
type Summary = { modules: Record<string, Record<FinStatus, number>>; pendingApprovals: number }

export default function FinanceOverview() {
  const navigate = useNavigate()
  const sum = useApi(() => get<Summary>('/finance/summary'))
  const counts = (r: Register) => sum.data?.modules[r.key]
  const total = (r: Register) => FIN_STATUSES.reduce((a, s) => a + (counts(r)?.[s] ?? 0), 0)

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Finance"
        meta={sum.data ? <Badge tone={sum.data.pendingApprovals ? 'warning' : 'neutral'}>{sum.data.pendingApprovals} waiting for approval</Badge> : null}
        singleLine
        actions={
          <>
            <Button variant="ghost" size="sm" icon="refresh" onClick={sum.reload}>
              Refresh
            </Button>
            <LinkButton variant="ghost" size="sm" icon="settings" to="/finance/company-settings">
              Company settings
            </LinkButton>
            <LinkButton variant="secondary" size="sm" icon="wallet" to="/finance/payouts">
              Payout management
            </LinkButton>
          </>
        }
      />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        {sum.error && !sum.data ? (
          <ErrorState message={sum.error} onRetry={sum.reload} />
        ) : (
          <DataTable
            loading={sum.loading && !sum.data}
            rows={REGISTERS}
            rowKey={(r: Register) => r.key}
            onRowClick={(r: Register) => navigate(r.list)}
            minWidth={820}
            columns={[
              {
                key: 'name',
                header: 'Register',
                cell: (r: Register) => (
                  <span className="flex items-center gap-2">
                    <Icon name={r.icon} size={15} className="text-muted" />
                    <span className="block">
                      <span className="block font-medium text-ink">{r.title}</span>
                      <span className="block text-[11px] text-muted">{r.group ? GROUP_TITLE[r.group] : 'Finance'}</span>
                    </span>
                  </span>
                ),
              },
              ...FIN_STATUSES.map((s) => ({
                key: s,
                header: STATUS[s].label,
                align: 'right' as const,
                cell: (r: Register) => {
                  const n = counts(r)?.[s] ?? 0
                  return n ? (
                    <button type="button" className="tabular-nums hover:underline" onClick={() => navigate(`${r.list}?status=${s}`)}>
                      {s === 'Submitted' ? <Badge tone="warning">{n}</Badge> : n}
                    </button>
                  ) : (
                    <span className="text-subtle">0</span>
                  )
                },
              })),
              { key: 'total', header: 'Total', align: 'right' as const, cell: (r: Register) => <span className="font-medium tabular-nums">{total(r)}</span> },
              { key: 'go', header: '', align: 'right' as const, cell: () => <Icon name="chevronRight" size={14} className="text-subtle" /> },
            ]}
          />
        )}
      </Card>
    </div>
  )
}
