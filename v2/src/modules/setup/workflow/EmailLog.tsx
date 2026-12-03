// Setup › Email templates › Email log (v2). Same data as the current app (GET /workflow/emails in API mode).
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { WF_MODULES, useWorkflow, useWorkflowLoad, type EmailLog as Mail } from '@/data/workflow'
import { DataTable, ErrorState, PageHeader, StatCard } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { Empty, FilterBar, FilterSelect, ListCard, MailModal, StatusBadge, crumbs, fmtDT, usePaged } from './shared'

export default function EmailLog() {
  const { emails } = useWorkflow()
  const load = useWorkflowLoad(['emails']) // API mode: GET /workflow/emails
  const [q, setQ] = useState('')
  const [st, setSt] = useState('all')
  const [mod, setMod] = useState('all')
  const [tpl, setTpl] = useState('all')
  const [view, setView] = useState<Mail | null>(null)
  const codes = useMemo(() => [...new Set(emails.map((e) => e.templateCode))].sort(), [emails])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return emails.filter(
      (e) =>
        (st === 'all' || e.status === st) &&
        (mod === 'all' || e.module === mod) &&
        (tpl === 'all' || e.templateCode === tpl) &&
        (!s || [e.id, e.refId, e.subject, e.templateCode, ...e.to, ...e.cc, e.taskId ?? ''].some((v) => v.toLowerCase().includes(s))),
    )
  }, [emails, q, st, mod, tpl])
  const pg = usePaged(rows, `${q}|${st}|${mod}|${tpl}`)
  const count = (s: Mail['status']) => emails.filter((e) => e.status === s).length

  const columns = [
    { key: 'id', header: 'Email ID', cell: (e: Mail) => <span className="font-semibold">{e.id}</span> },
    { key: 'at', header: 'Date / time', cell: (e: Mail) => <span className="whitespace-nowrap">{fmtDT(e.at)}</span> },
    { key: 'st', header: 'Status', cell: (e: Mail) => <StatusBadge s={e.status} /> },
    { key: 'tpl', header: 'Template', cell: (e: Mail) => <Link className="text-brand-700 hover:underline" to={`/setup/email-templates/${encodeURIComponent(e.templateCode)}`}>{e.templateCode}</Link> },
    { key: 'v', header: 'Version', cell: (e: Mail) => `v${e.templateVersion}` },
    { key: 'mod', header: 'Module', cell: (e: Mail) => e.module },
    { key: 'ev', header: 'Event', cell: (e: Mail) => e.event },
    { key: 'ref', header: 'Record', cell: (e: Mail) => e.refId },
    { key: 'task', header: 'Task', cell: (e: Mail) => e.taskId ?? '—' },
    { key: 'to', header: 'To', cell: (e: Mail) => <span className="block max-w-48 truncate" title={e.to.join(', ')}>{e.to.join(', ') || '—'}</span> },
    { key: 'cc', header: 'CC', cell: (e: Mail) => <span className="block max-w-40 truncate" title={e.cc.join(', ')}>{e.cc.join(', ') || '—'}</span> },
    { key: 'sub', header: 'Subject', cell: (e: Mail) => <span className="block max-w-72 truncate" title={e.subject}>{e.subject}</span> },
    {
      key: 'x',
      header: '',
      cell: (e: Mail) => (
        <button type="button" className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline" onClick={() => setView(e)}>
          <Icon name="eye" size={13} /> View
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader title="Email log" breadcrumbs={crumbs({ label: 'Email templates', to: '/setup/email-templates' })} />
      <p className="-mt-2 text-xs text-muted">Every delivery attempt by the workflow engine: recipient, template code and version, record and status (mock delivery, no real email is sent).</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total" value={emails.length} icon="mail" />
        <StatCard label="Sent" value={count('Sent')} tone="success" />
        <StatCard label="Failed" value={count('Failed')} tone="warning" hint="No recipient could be resolved" />
        <StatCard label="Pending" value={count('Pending')} tone="info" />
      </div>
      <FilterBar
        search={q}
        onSearch={setQ}
        placeholder="Record, subject, recipient, task…"
        onReset={() => {
          setQ('')
          setSt('all')
          setMod('all')
          setTpl('all')
        }}
        onDownload={() => downloadCsv('email-log', ['Email ID', 'At', 'Status', 'Template', 'Version', 'Module', 'Event', 'Record', 'Task', 'To', 'CC', 'Subject'], rows.map((e) => [e.id, fmtDT(e.at), e.status, e.templateCode, `v${e.templateVersion}`, e.module, e.event, e.refId, e.taskId ?? '', e.to.join('; '), e.cc.join('; '), e.subject]))}
      >
        <FilterSelect label="Status" value={st} onChange={setSt} options={['Sent', 'Failed', 'Pending']} all="All statuses" />
        <FilterSelect label="Module" value={mod} onChange={setMod} options={WF_MODULES} all="All modules" />
        <FilterSelect label="Template" value={tpl} onChange={setTpl} options={codes} all="All templates" />
      </FilterBar>
      <ListCard title="Email delivery log" total={rows.length} pg={pg}>
        {load.error && !emails.length ? (
          <ErrorState message={load.error} onRetry={() => window.location.reload()} />
        ) : (
          <DataTable
            columns={columns}
            rows={pg.slice}
            rowKey={(e: Mail) => e.id}
            loading={load.loading && !emails.length}
            onRowClick={setView}
            minWidth={1500}
            empty={<Empty text={emails.length ? 'No emails match the filters.' : 'No emails yet. They appear here when a module fires a workflow event or a test email is sent.'} />}
          />
        )}
      </ListCard>
      {view ? <MailModal mail={view} onClose={() => setView(null)} /> : null}
    </div>
  )
}
