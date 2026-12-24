// Audit log of the own organisation (its super admin): what its people did, and what others changed on its records.
import { useState } from 'react'
import { fmtDateTime } from '@/lib/dates'
import { Button, DataTable, DetailList, Modal } from '@/ds/ui'
import { ClientList, type Col } from '@/modules/admin/shared'
import { useList } from '@/modules/admin/securityLists'

type Change = { path: string; before?: unknown; after?: unknown }
type Row = {
  id: string
  at: string
  by: string
  /** false = someone outside the organisation (Dexter or a master above). */
  own: boolean
  action: string
  entity: string
  ref: string
  detail?: string
  ip?: string
  outcome: string
  selfApproved: boolean
  diff?: Change[]
}
const show = (v: unknown) => (v === undefined || v === null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))
const record = (r: Row) => [r.entity, r.ref].filter(Boolean).join(' ')
const by = (r: Row) => (r.own ? r.by : `${r.by} (outside the organisation)`)

export function OrgAudit() {
  const load = useList<Row>({
    path: '/organisation/audit',
    slice: 'audit',
    map: (x) => x as Row,
    filters: { action: 'action', actor: 'byName', kind: 'category' },
    sort: '-at',
    policy: false,
  })
  const [open, setOpen] = useState<Row | null>(null)
  const columns: Col<Row>[] = [
    {
      key: 'at',
      header: 'When',
      cell: (r) => <span className="whitespace-nowrap text-muted">{fmtDateTime(r.at)}</span>,
      csv: (r) => fmtDateTime(r.at),
    },
    {
      key: 'actor',
      header: 'User',
      cell: (r) => (
        <span className="block">
          <span className="block font-medium whitespace-nowrap text-ink">{r.by}</span>
          {r.own ? null : <span className="block text-caption text-muted">Outside the organisation</span>}
        </span>
      ),
      csv: by,
    },
    {
      key: 'action',
      header: 'Action',
      cell: (r) => (
        <span className="block max-w-[16rem] truncate text-ink" title={r.action}>
          {r.action}
        </span>
      ),
      csv: (r) => r.action,
    },
    {
      key: 'target',
      header: 'Record',
      cell: (r) => (
        <span className="block max-w-[14rem] truncate text-ink-soft" title={record(r)}>
          {record(r) || '—'}
        </span>
      ),
      csv: record,
    },
    {
      key: 'detail',
      header: 'Detail',
      cell: (r) => (
        <span className="block max-w-[22rem] truncate text-ink-soft" title={r.detail}>
          {r.detail || '—'}
        </span>
      ),
      csv: (r) => r.detail ?? '',
    },
    {
      key: 'act',
      header: 'Actions',
      cell: (r) => (
        <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setOpen(r)}>
          View
        </Button>
      ),
    },
  ]
  return (
    <>
      <ClientList
        title="Audit log"
        noun={['event', 'events']}
        rows={load.rows}
        server={load.server}
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        rowKey={(r) => r.id}
        columns={columns}
        search={(r) => `${r.by} ${r.action} ${record(r)} ${r.detail}`}
        searchPlaceholder="Search user, action, record or detail"
        filters={[
          { key: 'action', label: 'Action', options: load.options.actions ?? [], get: (r) => r.action, width: 'w-48' },
          { key: 'actor', label: 'User', options: load.options.people ?? [], get: (r) => r.by, width: 'w-44' },
        ]}
        dateOf={(r) => r.at}
        exportName="organisation-audit-log"
        info="Everything done by the people of your organisation, and changes others made to its records. Entries cannot be edited or deleted."
        emptyTitle="No entries yet"
        emptyText="Changes to people, roles, permissions and records are listed here."
        minWidth={1000}
        crisp={{ columnsKey: 'organisation-audit' }}
      />
      {open ? (
        <Modal
          title={open.action}
          description={record(open)}
          icon="history"
          size="lg"
          onClose={() => setOpen(null)}
          footer={
            <Button variant="secondary" onClick={() => setOpen(null)}>
              Close
            </Button>
          }
        >
          <div className="space-y-4">
            <DetailList
              items={[
                { label: 'When', value: fmtDateTime(open.at) },
                { label: 'User', value: by(open) },
                { label: 'IP', value: open.ip ?? '—' },
                { label: 'Approved own entry', value: open.selfApproved ? 'Yes' : 'No' },
                { label: 'Detail', value: open.detail ?? '—' },
              ]}
            />
            {open.diff?.length ? (
              <DataTable
                rows={open.diff}
                rowKey={(c: Change) => c.path}
                columns={[
                  { key: 'p', header: 'Field', cell: (c: Change) => <span className="font-medium text-ink">{c.path}</span> },
                  { key: 'b', header: 'Before', cell: (c: Change) => <span className="break-all text-muted">{show(c.before)}</span> },
                  { key: 'a', header: 'After', cell: (c: Change) => <span className="break-all text-ink">{show(c.after)}</span> },
                ]}
              />
            ) : null}
          </div>
        </Modal>
      ) : null}
    </>
  )
}
