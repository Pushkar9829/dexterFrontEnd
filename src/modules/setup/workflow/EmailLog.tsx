// Setup › Email templates › Email log (v2). Same data as the current app (GET /workflow/emails in API mode).
import { fmtDayTime } from '@/lib/format'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { apiEnabled, get } from '@/lib/api'
import { WF_MODULES, toEmail, useWorkflow, type ApiEmail, type EmailLog as Mail } from '@/data/workflow'
import { useApi } from '@/lib/useApi'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button, CRISP_SCOPE, DataTable, ErrorState, PIN_ACTIONS, PageHeader } from '@/ds/ui'
import { Empty, FilterSelect, ListCard, ListToolbar, MailModal, crumbs, usePaged } from './shared'
import { useServerList } from './serverList'

export default function EmailLog() {
  const { emails } = useWorkflow()
  const [q, setQ] = useState('')
  const [st, setSt] = useState('all')
  const [mod, setMod] = useState('all')
  const [tpl, setTpl] = useState('all')
  const [view, setView] = useState<Mail | null>(null)
  const choices = useApi(
    () => (apiEnabled ? get<{ templates: { code: string }[] }>('/workflow/emails/filters') : Promise.resolve(null)),
    [],
    { live: false },
  )
  const codes = useMemo(
    () => choices.data?.templates.map((t) => t.code) ?? [...new Set(emails.map((e) => e.templateCode))].sort(),
    [emails, choices.data],
  )
  const list = useServerList<ApiEmail, Mail>('/workflow/emails', {
    search: q,
    filters: { status: st, module: mod, templateCode: tpl },
    map: toEmail,
  })
  const localRows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return emails.filter(
      (e) =>
        (st === 'all' || e.status === st) &&
        (mod === 'all' || e.module === mod) &&
        (tpl === 'all' || e.templateCode === tpl) &&
        (!s || [e.id, e.refId, e.subject, e.templateCode, ...e.to, ...e.cc, e.taskId ?? ''].some((v) => v.toLowerCase().includes(s))),
    )
  }, [emails, q, st, mod, tpl])
  const localPg = usePaged(localRows, `${q}|${st}|${mod}|${tpl}`)
  const pg = apiEnabled ? list.pg : localPg
  const rows = apiEnabled ? list.rows : localPg.slice
  const total = apiEnabled ? list.total : localRows.length
  const all = apiEnabled ? list.all : emails.length

  const columns = [
    { key: 'id', header: 'Email ID', cell: (e: Mail) => <span className="font-semibold">{e.id}</span> },
    { key: 'at', header: 'Date / time', cell: (e: Mail) => <span className="whitespace-nowrap">{fmtDayTime(e.at)}</span> },
    { key: 'st', header: 'Status', cell: (e: Mail) => <StatusBadge value={e.status} /> },
    {
      key: 'tpl',
      header: 'Template',
      cell: (e: Mail) => (
        <Link className="text-brand-700 hover:underline" to={`/communication-hub/email-templates/${encodeURIComponent(e.templateCode)}`}>
          {e.templateCode}
        </Link>
      ),
    },
    { key: 'v', header: 'Version', cell: (e: Mail) => `v${e.templateVersion}` },
    { key: 'mod', header: 'Module', cell: (e: Mail) => e.module },
    { key: 'ev', header: 'Event', cell: (e: Mail) => e.event },
    { key: 'ref', header: 'Record', cell: (e: Mail) => e.refId },
    { key: 'task', header: 'Task', cell: (e: Mail) => e.taskId ?? '—' },
    {
      key: 'to',
      header: 'To',
      cell: (e: Mail) => (
        <span className="block max-w-48 truncate" title={e.to.join(', ')}>
          {e.to.join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'cc',
      header: 'CC',
      cell: (e: Mail) => (
        <span className="block max-w-40 truncate" title={e.cc.join(', ')}>
          {e.cc.join(', ') || '—'}
        </span>
      ),
    },
    {
      key: 'sub',
      header: 'Subject',
      cell: (e: Mail) => (
        <span className="block max-w-72 truncate" title={e.subject}>
          {e.subject}
        </span>
      ),
    },
    {
      key: 'x',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (e: Mail) => (
        <Button
          size="sm"
          variant="brand-outline"
          icon="eye"
          onClick={(ev: { stopPropagation: () => void }) => {
            ev.stopPropagation()
            setView(e)
          }}
        >
          View
        </Button>
      ),
    },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Email log"
        breadcrumbs={crumbs({ label: 'Email templates', to: '/communication-hub/email-templates' })}
        info="Every delivery attempt by the workflow engine: recipient, template code and version, record and status (mock delivery, no real email is sent)."
      />
      <ListCard
        total={total}
        pg={pg}
        bar={
          <ListToolbar
            count={total}
            total={all}
            noun={['email', 'emails']}
            filterCount={[st, mod, tpl].filter((v) => v !== 'all').length}
            search={q}
            onSearch={setQ}
            placeholder="Search record, subject, recipient, task"
            onReset={() => {
              setQ('')
              setSt('all')
              setMod('all')
              setTpl('all')
            }}
            onExport={async () =>
              downloadCsv(
                'email-log',
                ['Email ID', 'At', 'Status', 'Template', 'Version', 'Module', 'Event', 'Record', 'Task', 'To', 'CC', 'Subject'],
                (apiEnabled ? await list.fetchAll() : localRows).map((e) => [
                  e.id,
                  fmtDayTime(e.at),
                  e.status,
                  e.templateCode,
                  `v${e.templateVersion}`,
                  e.module,
                  e.event,
                  e.refId,
                  e.taskId ?? '',
                  e.to.join('; '),
                  e.cc.join('; '),
                  e.subject,
                ]),
              )
            }
          >
            <FilterSelect label="Status" value={st} onChange={setSt} options={['Sent', 'Failed', 'Pending']} all="All statuses" />
            <FilterSelect label="Module" value={mod} onChange={setMod} options={WF_MODULES} all="All modules" />
            <FilterSelect label="Template" value={tpl} onChange={setTpl} options={codes} all="All templates" />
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
            rowKey={(e: Mail) => e.id}
            loading={list.loading && !rows.length}
            onRowClick={setView}
            minWidth={1500}
            empty={
              <Empty
                text={
                  all
                    ? 'No emails match the filters.'
                    : 'No emails yet. They appear here when a module fires a workflow event or a test email is sent.'
                }
              />
            }
          />
        )}
      </ListCard>
      {view ? <MailModal mail={view} onClose={() => setView(null)} /> : null}
    </div>
  )
}
