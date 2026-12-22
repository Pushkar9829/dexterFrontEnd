// Setup › Email templates (v2). Same data as the current app: useTemplates + GET /workflow/templates, /workflow/emails.
import { fmtDayTime } from '@/lib/format'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { apiEnabled, get } from '@/lib/api'
import { can, useRole } from '@/lib/rbac'
import { useApi } from '@/lib/useApi'
import { WF_EVENTS, WF_MODULES, useTemplates, useWorkflow, useWorkflowLoad, type EmailTemplate } from '@/data/workflow'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button, CRISP_SCOPE, DataTable, ErrorState, LinkButton, PIN_ACTIONS, PageHeader } from '@/ds/ui'
import { Empty, FilterSelect, ListCard, ListToolbar, usePaged } from './shared'

const enc = encodeURIComponent

export default function EmailTemplates() {
  const role = useRole()
  const canCreate = can('Create', role)
  const canEdit = can('Edit', role)
  const templates = useTemplates()
  const load = useWorkflowLoad(['templates']) // API mode: /workflow/templates
  const sent = useApi(() =>
    apiEnabled ? get<{ templates: { code: string; lastAt: string }[] }>('/workflow/emails/filters') : Promise.resolve(null),
  )
  const { emails } = useWorkflow()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [mod, setMod] = useState('all')
  const [ev, setEv] = useState('all')
  const [st, setSt] = useState('all')

  const lastSent = useMemo(() => {
    if (sent.data) return new Map(sent.data.templates.map((t) => [t.code, t.lastAt]))
    const m = new Map<string, string>()
    for (const e of emails) if (!m.has(e.templateCode)) m.set(e.templateCode, e.at)
    return m
  }, [emails, sent.data])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return templates.filter(
      (t) =>
        (mod === 'all' || t.module === mod) &&
        (ev === 'all' || t.event === ev) &&
        (st === 'all' || t.status === st) &&
        (!s || [t.code, t.name, t.subject, t.module, t.event].some((v) => v.toLowerCase().includes(s))),
    )
  }, [templates, q, mod, ev, st])
  const pg = usePaged(rows, `${q}|${mod}|${ev}|${st}`)

  const reset = () => {
    setQ('')
    setMod('all')
    setEv('all')
    setSt('all')
  }
  const download = () =>
    downloadCsv(
      'email-templates',
      ['Code', 'Name', 'Module', 'Event', 'Subject', 'To', 'CC', 'BCC', 'Timing', 'Reminder (h)', 'Escalation Level', 'Version', 'Status'],
      rows.map((t) => [
        t.code,
        t.name,
        t.module,
        t.event,
        t.subject,
        t.to,
        t.cc.join('; '),
        t.bcc.join('; '),
        t.timing,
        String(t.reminderEveryHours),
        `L${t.escalationLevel}`,
        `v${t.version}`,
        t.status,
      ]),
    )

  const open = (t: EmailTemplate) => `/communication-hub/email-templates/${enc(t.code)}`
  const columns = [
    {
      key: 'code',
      header: 'Code',
      cell: (t: EmailTemplate) => (
        <Link to={open(t)} className="font-semibold text-brand-700 hover:underline">
          {t.code}
        </Link>
      ),
    },
    { key: 'name', header: 'Template name', cell: (t: EmailTemplate) => t.name },
    { key: 'module', header: 'Module', cell: (t: EmailTemplate) => t.module },
    { key: 'event', header: 'Trigger event', cell: (t: EmailTemplate) => t.event },
    {
      key: 'subject',
      header: 'Subject',
      cell: (t: EmailTemplate) => (
        <span className="block max-w-72 truncate" title={t.subject}>
          {t.subject}
        </span>
      ),
    },
    { key: 'to', header: 'To', cell: (t: EmailTemplate) => t.to },
    { key: 'timing', header: 'Timing', cell: (t: EmailTemplate) => t.timing },
    { key: 'esc', header: 'Esc. level', cell: (t: EmailTemplate) => `L${t.escalationLevel}` },
    { key: 'ver', header: 'Version', cell: (t: EmailTemplate) => `v${t.version}` },
    { key: 'status', header: 'Status', cell: (t: EmailTemplate) => <StatusBadge value={t.status} /> },
    {
      key: 'last',
      header: 'Last sent',
      cell: (t: EmailTemplate) => <span className="whitespace-nowrap">{fmtDayTime(lastSent.get(t.code))}</span>,
    },
    {
      key: 'act',
      header: 'Actions',
      ...PIN_ACTIONS,
      cell: (t: EmailTemplate) => (
        <LinkButton to={open(t)} size="sm" variant={canEdit ? 'edit-outline' : 'brand-outline'} icon={canEdit ? 'edit' : 'eye'}>
          {canEdit ? 'Edit' : 'View'}
        </LinkButton>
      ),
    },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="Email templates"
        info="Pre-set templates for every ERP module. Recipients resolve from the hierarchy, never fixed email IDs. Every change creates a new version."
        actions={
          <>
            <LinkButton to="/communication-hub/email-log" size="sm" variant="brand-outline" icon="mail">
              Email log
            </LinkButton>
            {canCreate ? (
              <Button size="sm" icon="plus" onClick={() => nav('/communication-hub/email-templates/new')}>
                New template
              </Button>
            ) : null}
          </>
        }
      />
      <ListCard
        total={rows.length}
        pg={pg}
        bar={
          <ListToolbar
            count={rows.length}
            total={templates.length}
            noun={['template', 'templates']}
            filterCount={[mod, ev, st].filter((v) => v !== 'all').length}
            search={q}
            onSearch={setQ}
            placeholder="Search code, name, subject"
            onReset={reset}
            onExport={download}
          >
            <FilterSelect label="Module" value={mod} onChange={setMod} options={WF_MODULES} all="All modules" />
            <FilterSelect label="Trigger event" value={ev} onChange={setEv} options={WF_EVENTS} all="All events" />
            <FilterSelect label="Status" value={st} onChange={setSt} options={['Active', 'Inactive']} all="All statuses" />
          </ListToolbar>
        }
      >
        {load.error && !templates.length ? (
          <ErrorState message={load.error} onRetry={() => window.location.reload()} />
        ) : (
          <DataTable
            numberFrom={(pg.page - 1) * pg.pageSize}
            columns={columns}
            rows={pg.slice}
            rowKey={(t: EmailTemplate) => t.code}
            loading={load.loading && !templates.length}
            onRowClick={(t: EmailTemplate) => nav(open(t))}
            minWidth={1300}
            empty={<Empty />}
          />
        )}
      </ListCard>
    </div>
  )
}
