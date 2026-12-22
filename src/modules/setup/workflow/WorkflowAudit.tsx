// Setup › Workflow audit log (v2). Append-only; API mode reads GET /audit?category=workflow.
import { fmtDayTime } from '@/lib/format'
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { apiEnabled, get } from '@/lib/api'
import { toWfAudit, useWorkflow, type ApiWfAudit } from '@/data/workflow'
import { useApi } from '@/lib/useApi'
import { CRISP_SCOPE, DataTable, ErrorState, PageHeader } from '@/ds/ui'
import { Empty, FilterSelect, ListCard, ListToolbar, usePaged } from './shared'
import { useServerList } from './serverList'

const COLS = ['Audit ID', 'Date / Time', 'By', 'Area', 'Reference', 'Action', 'Detail']
type Entry = ReturnType<typeof useWorkflow>['audit'][number]

export default function WorkflowAudit() {
  const { audit } = useWorkflow()
  const [q, setQ] = useState('')
  const [area, setArea] = useState('all')
  const [by, setBy] = useState('all')
  const [range, setRange] = useState('all')
  const choices = useApi(
    () => (apiEnabled ? get<{ entities: string[]; people: string[] }>('/audit/filters', { category: 'workflow' }) : Promise.resolve(null)),
    [],
    { live: false },
  )
  const areas = useMemo(() => choices.data?.entities ?? [...new Set(audit.map((a) => a.area))].sort(), [audit, choices.data])
  const users = useMemo(() => choices.data?.people ?? [...new Set(audit.map((a) => a.by))].sort(), [audit, choices.data])
  const [openedAt] = useState(() => Date.now())
  const days = range === 'Last 24 hours' ? 1 : range === 'Last 7 days' ? 7 : range === 'Last 30 days' ? 30 : 0
  // relative to when the page was opened (no clock read during render)
  const from = days ? openedAt - days * 86_400_000 : 0
  const list = useServerList<ApiWfAudit, Entry>('/audit', {
    search: q,
    filters: { entity: area, byName: by, from: from ? new Date(from).toISOString() : undefined },
    fixed: { category: 'workflow', sort: '-at' },
    map: toWfAudit,
    initial: 25,
  })
  const localRows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return audit.filter(
      (a) =>
        (area === 'all' || a.area === area) &&
        (by === 'all' || a.by === by) &&
        (!from || new Date(a.at).getTime() >= from) &&
        (!s || [a.id, a.ref, a.action, a.detail ?? ''].some((v) => v.toLowerCase().includes(s))),
    )
  }, [audit, q, area, by, from])
  const localPg = usePaged(localRows, `${q}|${area}|${by}|${range}`, 25)
  const pg = apiEnabled ? list.pg : localPg
  const rows = apiEnabled ? list.rows : localPg.slice
  const total = apiEnabled ? list.total : localRows.length
  const all = apiEnabled ? list.all : audit.length

  const columns = [
    { key: 'id', header: 'Audit ID', cell: (a: Entry) => <span className="font-semibold">{a.id}</span> },
    { key: 'at', header: 'Date / time', cell: (a: Entry) => <span className="whitespace-nowrap">{fmtDayTime(a.at)}</span> },
    { key: 'by', header: 'By', cell: (a: Entry) => a.by },
    { key: 'area', header: 'Area', cell: (a: Entry) => a.area },
    { key: 'ref', header: 'Reference', cell: (a: Entry) => a.ref },
    { key: 'act', header: 'Action', cell: (a: Entry) => a.action },
    {
      key: 'det',
      header: 'Detail',
      cell: (a: Entry) => (
        <span className="block max-w-[460px] truncate" title={a.detail}>
          {a.detail ?? '—'}
        </span>
      ),
    },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Workflow audit log"
        info="Every workflow event, template change, hierarchy change, reassignment and escalation, append-only. Historical identities are never rewritten."
      />
      <ListCard
        total={total}
        pg={pg}
        bar={
          <ListToolbar
            count={total}
            total={all}
            noun={['entry', 'entries']}
            filterCount={[area, by, range].filter((v) => v !== 'all').length}
            search={q}
            onSearch={setQ}
            placeholder="Search reference, action, detail"
            onReset={() => {
              setQ('')
              setArea('all')
              setBy('all')
              setRange('all')
            }}
            onExport={async () =>
              downloadCsv(
                'workflow-audit',
                COLS,
                (apiEnabled ? await list.fetchAll() : localRows).map((a) => [
                  a.id,
                  fmtDayTime(a.at),
                  a.by,
                  a.area,
                  a.ref,
                  a.action,
                  a.detail ?? '',
                ]),
              )
            }
          >
            <FilterSelect label="Area / module" value={area} onChange={setArea} options={areas} all="All areas" />
            <FilterSelect label="Performed by" value={by} onChange={setBy} options={users} all="Everyone" />
            <FilterSelect
              label="Period"
              value={range}
              onChange={setRange}
              options={['Last 24 hours', 'Last 7 days', 'Last 30 days']}
              all="All time"
            />
          </ListToolbar>
        }
      >
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={(pg.page - 1) * pg.pageSize}
            columns={columns}
            rows={rows}
            rowKey={(a: Entry) => a.id}
            loading={list.loading && !rows.length}
            minWidth={1100}
            empty={<Empty text={all ? 'No entries match the filters.' : 'No workflow activity recorded yet.'} />}
          />
        )}
      </ListCard>
    </div>
  )
}
