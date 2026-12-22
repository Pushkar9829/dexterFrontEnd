// Master Data › Audit log (v2 of pages/masterdata/hub/AuditLog). Every master data change: who, when, what, old and new
// value. API mode: GET /audit (Site / Category / Franchise data changes). Records cannot be edited or deleted.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { useMasterAudit, type MasterAudit } from '@/data/network'
import { fmtTime } from '../masterdata/hub/hubStore'
import { DataTable, DateFilter, FilterSelect, HubLoad, PageShell, TableBar, type Col } from './kit'
import { fmtDay } from '@/lib/format'

export default function AuditLog() {
  return (
    <PageShell
      refresh={['audit']}
      title="Master data audit log"
      sub="Every master data change: who, date, time, what changed, old value and new value. Records cannot be edited or deleted."
    >
      <HubLoad which={['audit']}>
        <AuditTable />
      </HubLoad>
    </PageShell>
  )
}

function AuditTable() {
  const log = useMasterAudit()
  const [q, setQ] = useState('')
  const [entity, setEntity] = useState('all')
  const [user, setUser] = useState('all')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const entities = useMemo(() => [...new Set(log.map((l) => l.entity))].sort(), [log])
  const users = useMemo(() => [...new Set(log.map((l) => l.by))].sort(), [log])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return log.filter(
      (l) =>
        (entity === 'all' || l.entity === entity) &&
        (user === 'all' || l.by === user) &&
        (!from || l.at.slice(0, 10) >= from) &&
        (!to || l.at.slice(0, 10) <= to) &&
        (!s || `${l.ref} ${l.action} ${l.before ?? ''} ${l.after ?? ''}`.toLowerCase().includes(s)),
    )
  }, [log, q, entity, user, from, to])
  const cols: Col<MasterAudit>[] = [
    { key: 'b', header: 'Who', render: (l) => <span className="font-medium text-ink">{l.by}</span> },
    { key: 'd', header: 'Date', render: (l) => fmtDay(l.at) },
    { key: 't', header: 'Time', render: (l) => fmtTime(l.at) },
    {
      key: 'e',
      header: 'Record',
      render: (l) => (
        <>
          <div>{l.entity}</div>
          <div className="text-caption text-muted">{l.ref}</div>
        </>
      ),
    },
    { key: 'a', header: 'What changed', render: (l) => l.action },
    { key: 'o', header: 'Old value', render: (l) => <span className="text-muted">{l.before ?? '—'}</span> },
    { key: 'n', header: 'New value', render: (l) => l.after ?? '—' },
  ]
  return (
    <DataTable
      rows={rows}
      cols={cols}
      rowKey={(l) => l.id}
      pageSize={25}
      empty="No master data changes recorded yet."
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder="Record, action, value…"
          onDownload={() =>
            downloadCsv(
              'master-data-audit-log',
              ['Who', 'Date', 'Time', 'Entity', 'Record', 'What changed', 'Old value', 'New value'],
              rows.map((l) => [l.by, l.at.slice(0, 10), fmtTime(l.at), l.entity, l.ref, l.action, l.before ?? '', l.after ?? '']),
            )
          }
        >
          <FilterSelect label="Entity" value={entity} onChange={setEntity} options={entities} />
          <FilterSelect label="User" value={user} onChange={setUser} options={users} />
          <DateFilter label="From" value={from} onChange={setFrom} />
          <DateFilter label="To" value={to} onChange={setTo} />
        </TableBar>
      }
    />
  )
}
