import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { guardAct, useCanIn } from '@/lib/guard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CRISP_SCOPE,
  DataTable,
  EmptyState,
  ErrorState,
  LinkButton,
  PageHeader,
  Select,
} from '@/ds/ui'
import { BarList, Stat } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { downloadServerCsv, errMsg, istToday, type SelectEv } from '../lib'
import { B_DEPARTMENTS, B_PRIORITY_TONE, B_STATUS_LABEL, CHANNELS, type Broadcast } from './broadcastTypes'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Announcement reports (/communication-hub/announcements/reports): reach, read and acknowledgement rates, channel use, a
// department matrix and the per-announcement log, all computed from GET /broadcasts (read / ack counts per announcement
// come from the server's deliveries). The current screen showed fixed sample figures for the KPI cards, the channel bars
// and the department matrix; those are replaced by real numbers. Date range and department are real filters (in the URL).
// Export is the server CSV (GET /broadcasts/export.csv) behind Broadcast › Export. Without a backend the current screen is used.

const B = '/communication-hub/announcements'
const RANGES = [
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'quarter', label: 'Current quarter' },
  { value: 'year', label: 'This year' },
  { value: 'all', label: 'All time' },
]
const FILTERS = ['range', 'dept'] as const
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0)

function rangeStart(range: string) {
  const today = istToday()
  const [y, m] = today.split('-').map(Number)
  if (range === '7' || range === '30') return new Date(Date.now() - Number(range) * 86_400_000).toISOString()
  if (range === 'quarter') return `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01T00:00:00+05:30`
  if (range === 'year') return `${y}-01-01T00:00:00+05:30`
  return ''
}
/** Department key: a named department, or "franchisees". All-staff announcements reach every department. */
function reaches(b: Broadcast, dept: string) {
  if (!dept) return true
  if (dept === 'franchisees') return b.audience.allFranchisees || b.audience.states.length > 0 || b.audience.franchiseIds.length > 0
  return b.audience.allStaff || b.audience.departments.includes(dept)
}
const health = (read: number) =>
  read >= 90
    ? ['Optimal', 'success']
    : read >= 75
      ? ['Good', 'info']
      : read >= 60
        ? ['Needs attention', 'warning']
        : ['Follow-up required', 'danger']

export default function BroadcastReports() {
  return apiEnabled ? <Reports /> : <NeedsBackend />
}

function Reports() {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Broadcast')
  const { values, update } = useUrlFilters(FILTERS)
  // departments = the admin-editable 'departments' master (B_DEPARTMENTS is the offline fallback)
  const deptOpts = useMasterOptions('departments', { fallback: B_DEPARTMENTS }).options
  const range = values.range || '30'
  const dept = values.dept
  const [exporting, setExporting] = useState(false)
  const data = useApi(async () => {
    const out: Broadcast[] = []
    for (let page = 1; page <= 5; page++) {
      const r = await get<Page<Broadcast>>('/broadcasts', { page, limit: 200 })
      out.push(...r.items)
      if (page >= r.pages) return { items: out, truncated: false }
    }
    return { items: out, truncated: true }
  }, [])

  const since = rangeStart(range)
  const inRange = useMemo(
    () => (data.data?.items ?? []).filter((b) => !since || (b.publishedAt ?? b.createdAt) >= since),
    [data.data, since],
  )
  const rows = useMemo(() => inRange.filter((b) => reaches(b, dept)), [inRange, dept])
  const published = rows.filter((b) => b.status === 'Published')
  const recipients = published.reduce((s, b) => s + (b.recipientsCount || 0), 0)
  const reads = published.reduce((s, b) => s + (b.readCount || 0), 0)
  const ackOn = published.filter((b) => b.ackRequired)
  const ackRecipients = ackOn.reduce((s, b) => s + (b.recipientsCount || 0), 0)
  const acks = ackOn.reduce((s, b) => s + (b.ackCount || 0), 0)
  const channels = CHANNELS.filter((c) => c !== 'All Channels').map((c) => {
    const on = published.filter((b) => b.channels.includes(c) || b.channels.includes('All Channels'))
    return {
      label: c,
      value: on.length,
      hint: `· ${on.reduce((s, b) => s + (b.recipientsCount || 0), 0).toLocaleString('en-IN')} recipients`,
    }
  })
  const matrix = [...deptOpts.map((d) => ({ key: d.value, label: d.label })), { key: 'franchisees', label: 'Franchisees' }].map(
    ({ key, label }) => {
      const on = inRange.filter((b) => b.status === 'Published' && reaches(b, key))
      const rec = on.reduce((s, b) => s + (b.recipientsCount || 0), 0)
      const ackList = on.filter((b) => b.ackRequired)
      const ackRec = ackList.reduce((s, b) => s + (b.recipientsCount || 0), 0)
      return {
        key,
        label,
        total: on.length,
        recipients: rec,
        read: pct(
          on.reduce((s, b) => s + (b.readCount || 0), 0),
          rec,
        ),
        ack: ackRec
          ? pct(
              ackList.reduce((s, b) => s + (b.ackCount || 0), 0),
              ackRec,
            )
          : null,
      }
    },
  )

  const exportCsv = async () => {
    if (!guardAct('Broadcast', 'Export')) return
    setExporting(true)
    try {
      await downloadServerCsv('/broadcasts/export.csv', { audience: dept || undefined }, `dexter-broadcast-mis-report-${istToday()}`)
      toast.success('Broadcast MIS report exported as CSV')
    } catch (e) {
      toast.error(errMsg(e, 'Export failed'))
    } finally {
      setExporting(false)
    }
  }

  const columns = [
    { key: 'id', header: 'ID', cell: (b: Broadcast) => <span className="font-mono text-label text-brand-700">{b.broadcastId}</span> },
    {
      key: 'title',
      header: 'Title',
      cell: (b: Broadcast) => <span className="block max-w-xs truncate font-medium text-ink">{b.title}</span>,
    },
    { key: 'type', header: 'Type', cell: (b: Broadcast) => b.type },
    { key: 'aud', header: 'Audience', cell: (b: Broadcast) => <span className="block max-w-[200px] truncate">{b.audienceLabel}</span> },
    { key: 'prio', header: 'Priority', cell: (b: Broadcast) => <Badge tone={B_PRIORITY_TONE[b.priority]}>{b.priority}</Badge> },
    {
      key: 'date',
      header: 'Date',
      cell: (b: Broadcast) => <span className="whitespace-nowrap">{fmtDateTime(b.publishedAt ?? b.scheduledFor ?? b.createdAt)}</span>,
    },
    { key: 'status', header: 'Status', cell: (b: Broadcast) => <StatusBadge value={b.status} label={B_STATUS_LABEL[b.status]} /> },
    {
      key: 'recip',
      header: 'Recipients',
      align: 'right',
      cell: (b: Broadcast) => (
        <span className="tabular-nums">{b.status === 'Published' ? (b.recipientsCount ?? 0).toLocaleString('en-IN') : '—'}</span>
      ),
    },
    {
      key: 'read',
      header: 'Read %',
      align: 'right',
      cell: (b: Broadcast) => <span className="font-medium tabular-nums">{b.status === 'Published' ? `${b.readPct ?? 0}%` : '—'}</span>,
    },
    {
      key: 'ack',
      header: 'Ack %',
      align: 'right',
      cell: (b: Broadcast) => <span className="tabular-nums">{b.status === 'Published' && b.ackRequired ? `${b.ackPct ?? 0}%` : '—'}</span>,
    },
  ]

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title="Announcement reports"
        breadcrumbs={[{ label: 'Announcements', to: B }]}
        actions={
          <>
            <Select
              className="w-40!"
              value={range}
              onChange={(e: SelectEv) => update({ range: e.target.value === '30' ? '' : e.target.value })}
              aria-label="Date range"
            >
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </Select>
            <Select className="w-44!" value={dept} onChange={(e: SelectEv) => update({ dept: e.target.value })} aria-label="Department">
              <option value="">All departments</option>
              {deptOpts.map((d) => (
                <option key={d.value} value={d.value}>
                  {d.label}
                </option>
              ))}
              <option value="franchisees">Franchisees</option>
            </Select>
            <Button size="sm" variant="secondary" icon="refresh" onClick={data.reload}>
              Refresh
            </Button>
            {allow('Export') ? (
              <Button size="sm" variant="secondary" icon="download" loading={exporting} onClick={() => void exportCsv()}>
                Export CSV
              </Button>
            ) : null}
          </>
        }
      />
      {data.error && !data.data ? (
        <Card>
          <ErrorState message={data.error} onRetry={data.reload} />
        </Card>
      ) : (
        <>
          {data.data?.truncated ? <Alert tone="warning">Only the latest 1,000 announcements are included.</Alert> : null}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Audience reach"
              value={data.loading && !data.data ? '…' : recipients.toLocaleString('en-IN')}
              hint={`${published.length} published announcements`}
            />
            <Stat
              label="Average read rate"
              value={data.loading && !data.data ? '…' : `${pct(reads, recipients)}%`}
              hint={`${reads.toLocaleString('en-IN')} reads`}
            />
            <Stat
              label="Mandatory ack rate"
              value={data.loading && !data.data ? '…' : ackRecipients ? `${pct(acks, ackRecipients)}%` : '—'}
              hint={`Required on ${ackOn.length} announcement${ackOn.length === 1 ? '' : 's'}`}
            />
            <Stat
              label="In this view"
              value={data.loading && !data.data ? '…' : rows.length}
              hint="All statuses, this range and department"
            />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader title="Channels used" description="Published announcements per channel" icon="send" />
              <div className="p-4">
                {published.length ? (
                  <BarList items={channels} />
                ) : (
                  <p className="text-body text-muted">No published announcements in this range.</p>
                )}
              </div>
            </Card>
            <Card className="lg:col-span-2">
              <CardHeader title="Department performance" description="Published announcements reaching each department" icon="users" />
              <DataTable
                rowKey={(r: (typeof matrix)[number]) => r.key}
                rows={matrix}
                numberFrom={0}
                minWidth={560}
                onRowClick={(r: (typeof matrix)[number]) => update({ dept: r.key })}
                columns={[
                  {
                    key: 'd',
                    header: 'Department',
                    cell: (r: (typeof matrix)[number]) => (
                      <span className={`font-medium ${dept === r.key ? 'text-brand-700' : 'text-ink'}`}>{r.label}</span>
                    ),
                  },
                  {
                    key: 't',
                    header: 'Announcements',
                    align: 'right',
                    cell: (r: (typeof matrix)[number]) => <span className="tabular-nums">{r.total}</span>,
                  },
                  {
                    key: 'r',
                    header: 'Recipients',
                    align: 'right',
                    cell: (r: (typeof matrix)[number]) => <span className="tabular-nums">{r.recipients.toLocaleString('en-IN')}</span>,
                  },
                  {
                    key: 'rr',
                    header: 'Read rate',
                    align: 'right',
                    cell: (r: (typeof matrix)[number]) => <span className="font-medium tabular-nums">{r.total ? `${r.read}%` : '—'}</span>,
                  },
                  {
                    key: 'a',
                    header: 'Ack rate',
                    align: 'right',
                    cell: (r: (typeof matrix)[number]) => <span className="tabular-nums">{r.ack == null ? '—' : `${r.ack}%`}</span>,
                  },
                  {
                    key: 's',
                    header: 'Status',
                    cell: (r: (typeof matrix)[number]) => {
                      if (!r.total) return <span className="text-muted">—</span>
                      const [label, tone] = health(r.read)
                      return <Badge tone={tone}>{label}</Badge>
                    },
                  },
                ]}
              />
            </Card>
          </div>
          <Card className="flex flex-col">
            <CardHeader
              title="Performance log"
              description="Delivery and acknowledgement per announcement"
              icon="chart"
              action={
                <LinkButton to={B} size="sm" variant="brand-outline" iconRight="arrowRight">
                  View all in the list
                </LinkButton>
              }
            />
            <DataTable
              columns={columns}
              rows={rows}
              loading={data.loading && !data.data}
              rowKey={(b: Broadcast) => b.broadcastId}
              onRowClick={(b: Broadcast) => navigate(`${B}/b/${encodeURIComponent(b.broadcastId)}`)}
              numberFrom={0}
              minWidth={1000}
              empty={<EmptyState icon="megaphone" title="No announcements" description="Nothing in this range for this department." />}
            />
          </Card>
        </>
      )}
    </div>
  )
}
