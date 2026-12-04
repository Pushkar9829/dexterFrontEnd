// Setup › Workflow audit log (v2). Append-only; API mode reads GET /audit?category=workflow.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { useWorkflow, useWorkflowLoad } from '@/data/workflow'
import { DataTable, ErrorState, PageHeader } from '~/ds/ui'
import { Empty, FilterBar, FilterSelect, ListCard, crumbs, fmtDT, usePaged } from './shared'

const COLS = ['Audit ID', 'Date / Time', 'By', 'Area', 'Reference', 'Action', 'Detail']
type Entry = ReturnType<typeof useWorkflow>['audit'][number]

export default function WorkflowAudit() {
  const { audit } = useWorkflow()
  const load = useWorkflowLoad(['audit']) // API mode: GET /audit?category=workflow
  const [q, setQ] = useState('')
  const [area, setArea] = useState('all')
  const [by, setBy] = useState('all')
  const [range, setRange] = useState('all')
  const areas = useMemo(() => [...new Set(audit.map((a) => a.area))].sort(), [audit])
  const users = useMemo(() => [...new Set(audit.map((a) => a.by))].sort(), [audit])
  const [openedAt] = useState(() => Date.now())
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    const days = range === 'Last 24 hours' ? 1 : range === 'Last 7 days' ? 7 : range === 'Last 30 days' ? 30 : 0
    // relative to when the page was opened (no clock read during render)
    const from = days ? openedAt - days * 86_400_000 : 0
    return audit.filter(
      (a) =>
        (area === 'all' || a.area === area) &&
        (by === 'all' || a.by === by) &&
        (!from || new Date(a.at).getTime() >= from) &&
        (!s || [a.id, a.ref, a.action, a.detail ?? ''].some((v) => v.toLowerCase().includes(s))),
    )
  }, [audit, q, area, by, range, openedAt])
  const pg = usePaged(rows, `${q}|${area}|${by}|${range}`, 25)

  const columns = [
    { key: 'id', header: 'Audit ID', cell: (a: Entry) => <span className="font-semibold">{a.id}</span> },
    { key: 'at', header: 'Date / time', cell: (a: Entry) => <span className="whitespace-nowrap">{fmtDT(a.at)}</span> },
    { key: 'by', header: 'By', cell: (a: Entry) => a.by },
    { key: 'area', header: 'Area', cell: (a: Entry) => a.area },
    { key: 'ref', header: 'Reference', cell: (a: Entry) => a.ref },
    { key: 'act', header: 'Action', cell: (a: Entry) => a.action },
    { key: 'det', header: 'Detail', cell: (a: Entry) => <span className="block max-w-[460px] truncate" title={a.detail}>{a.detail ?? '—'}</span> },
  ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader title="Workflow audit log" breadcrumbs={crumbs()} />
      <p className="-mt-2 shrink-0 text-xs text-muted">Every workflow event, template change, hierarchy change, reassignment and escalation, append-only. Historical identities are never rewritten.</p>
      <FilterBar
        search={q}
        onSearch={setQ}
        placeholder="Reference, action, detail…"
        onReset={() => {
          setQ('')
          setArea('all')
          setBy('all')
          setRange('all')
        }}
        onDownload={() => downloadCsv('workflow-audit', COLS, rows.map((a) => [a.id, fmtDT(a.at), a.by, a.area, a.ref, a.action, a.detail ?? '']))}
      >
        <FilterSelect label="Area / module" value={area} onChange={setArea} options={areas} all="All areas" />
        <FilterSelect label="Performed by" value={by} onChange={setBy} options={users} all="Everyone" />
        <FilterSelect label="Period" value={range} onChange={setRange} options={['Last 24 hours', 'Last 7 days', 'Last 30 days']} all="All time" />
      </FilterBar>
      <ListCard title="Audit trail" total={rows.length} pg={pg}>
        {load.error && !audit.length ? (
          <ErrorState message={load.error} onRetry={() => window.location.reload()} />
        ) : (
          <DataTable columns={columns} rows={pg.slice} rowKey={(a: Entry) => a.id} loading={load.loading && !audit.length} minWidth={1100} empty={<Empty text={audit.length ? 'No entries match the filters.' : 'No workflow activity recorded yet.'} />} />
        )}
      </ListCard>
    </div>
  )
}
