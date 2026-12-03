// Setup › Email templates (v2). Same data as the current app: useTemplates + GET /workflow/templates, /workflow/emails.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import { WF_EVENTS, WF_MODULES, useTemplates, useWorkflow, useWorkflowLoad, type EmailTemplate } from '@/data/workflow'
import { Button, DataTable, ErrorState, LinkButton, PageHeader, StatCard } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { Empty, FilterBar, FilterSelect, ListCard, StatusBadge, crumbs, fmtDT, usePaged } from './shared'

const enc = encodeURIComponent

export default function EmailTemplates() {
  const role = useRole()
  const canCreate = can('Create', role)
  const canEdit = can('Edit', role)
  const templates = useTemplates()
  const load = useWorkflowLoad(['templates', 'emails']) // API mode: /workflow/templates + /workflow/emails
  const { emails } = useWorkflow()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [mod, setMod] = useState('all')
  const [ev, setEv] = useState('all')
  const [st, setSt] = useState('all')

  const lastSent = useMemo(() => {
    const m = new Map<string, string>()
    for (const e of emails) if (!m.has(e.templateCode)) m.set(e.templateCode, e.at)
    return m
  }, [emails])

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
      rows.map((t) => [t.code, t.name, t.module, t.event, t.subject, t.to, t.cc.join('; '), t.bcc.join('; '), t.timing, String(t.reminderEveryHours), `L${t.escalationLevel}`, `v${t.version}`, t.status]),
    )

  const open = (t: EmailTemplate) => `/setup/email-templates/${enc(t.code)}`
  const columns = [
    { key: 'code', header: 'Code', cell: (t: EmailTemplate) => <Link to={open(t)} className="font-semibold text-brand-700 hover:underline">{t.code}</Link> },
    { key: 'name', header: 'Template name', cell: (t: EmailTemplate) => t.name },
    { key: 'module', header: 'Module', cell: (t: EmailTemplate) => t.module },
    { key: 'event', header: 'Trigger event', cell: (t: EmailTemplate) => t.event },
    { key: 'subject', header: 'Subject', cell: (t: EmailTemplate) => <span className="block max-w-72 truncate" title={t.subject}>{t.subject}</span> },
    { key: 'to', header: 'To', cell: (t: EmailTemplate) => t.to },
    { key: 'timing', header: 'Timing', cell: (t: EmailTemplate) => t.timing },
    { key: 'esc', header: 'Esc. level', cell: (t: EmailTemplate) => `L${t.escalationLevel}` },
    { key: 'ver', header: 'Version', cell: (t: EmailTemplate) => `v${t.version}` },
    { key: 'status', header: 'Status', cell: (t: EmailTemplate) => <StatusBadge s={t.status} /> },
    { key: 'last', header: 'Last sent', cell: (t: EmailTemplate) => <span className="whitespace-nowrap">{fmtDT(lastSent.get(t.code))}</span> },
    {
      key: 'act',
      header: 'Actions',
      cell: (t: EmailTemplate) => (
        <Link to={open(t)} className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline">
          <Icon name={canEdit ? 'edit' : 'eye'} size={13} /> {canEdit ? 'Edit' : 'View'}
        </Link>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Email templates"
        breadcrumbs={crumbs()}
        actions={
          <>
            <LinkButton to="/setup/email-log" variant="secondary" icon="mail">
              Email log
            </LinkButton>
            {canCreate ? (
              <Button icon="plus" onClick={() => nav('/setup/email-templates/new')}>
                New template
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 text-xs text-muted">Pre-set templates for every ERP module. Recipients resolve from the hierarchy, never fixed email IDs. Every change creates a new version.</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Templates" value={templates.length} icon="mail" />
        <StatCard label="Active" value={templates.filter((t) => t.status === 'Active').length} tone="success" />
        <StatCard label="Inactive" value={templates.filter((t) => t.status === 'Inactive').length} tone="warning" />
        <StatCard label="Modules covered" value={new Set(templates.map((t) => t.module)).size} tone="brand" />
      </div>
      <FilterBar search={q} onSearch={setQ} placeholder="Code, name, subject…" onReset={reset} onDownload={download}>
        <FilterSelect label="Module" value={mod} onChange={setMod} options={WF_MODULES} all="All modules" />
        <FilterSelect label="Trigger event" value={ev} onChange={setEv} options={WF_EVENTS} all="All events" />
        <FilterSelect label="Status" value={st} onChange={setSt} options={['Active', 'Inactive']} all="All statuses" />
      </FilterBar>
      <ListCard title="Email template master" total={rows.length} pg={pg}>
        {load.error && !templates.length ? (
          <ErrorState message={load.error} onRetry={() => window.location.reload()} />
        ) : (
          <DataTable columns={columns} rows={pg.slice} rowKey={(t: EmailTemplate) => t.code} loading={load.loading && !templates.length} onRowClick={(t: EmailTemplate) => nav(open(t))} minWidth={1300} empty={<Empty />} />
        )}
      </ListCard>
    </div>
  )
}
