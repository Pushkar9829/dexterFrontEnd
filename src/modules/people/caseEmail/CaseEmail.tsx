import { useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { guardAct } from '@/lib/guard'
import { emailStore, timelineOf, trackerById, TRACKERS } from '@/data/email'
import { tasksStore } from '@/data/tasks'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import { Avatar, Badge, Button, Card, CRISP_SCOPE, DetailList, EmptyState, ErrorState, Loading, PageHeader } from '@/ds/ui'
import { Facts } from '@/ds/Facts'
import { fmtDayTime, fmtSize } from '@/lib/format'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { downloadFileById, errMsg } from '../lib'
import { composeHref, mailHref, type Mail } from '../email/mailTypes'

// Case email (/communication-hub/email/case/:trackerId): the case header with key facts, case tabs and the email history of the record.
// With a backend: GET /mail/cases/:refId (the user's linked mails + workflow system emails), the linked complaint
// (GET /complaints/:id) for the facts, SLA, customer and related cases (same ATM), and linked tasks (GET /tasks?entityId=).
// Without a backend: the current app's local mailbox, its sample case trackers and the local task store (as the current app).

const TABS = ['Overview', 'Activity', 'Email', 'Documents', 'Tasks', 'SLA', 'Customer', 'Related Cases'] as const
type Tab = (typeof TABS)[number]
const PRIORITY_TONE: Record<string, string> = { Critical: 'danger', High: 'danger', Medium: 'warning', Normal: 'brand', Low: 'neutral' }

type CaseMail = { id: string; href: string; subject: string; inbound: boolean; who: string; at: string; state: string }
type Doc = { name: string; size: number; at: string; by: string; fileId?: string }
type Event = { at: string; title: string; detail: string }
type Ref = { id: string; title: string; status: string; href: string }
type CaseView = {
  id: string
  title?: string
  status?: string
  facts: { label: string; value: ReactNode }[]
  summary: string
  mails: CaseMail[]
  timeline: Event[]
  docs: Doc[]
  tasks: Ref[]
  sla: { label: string; value: ReactNode }[]
  customer?: { name: string; lines: string[]; href?: string }
  related: Ref[]
  /** Record link (with a backend: the linked complaint). */
  recordHref?: string
}

type Complaint = {
  complaintId: string
  title: string
  status: string
  priority: string
  category: string
  subcategory?: string
  atmId: string
  siteId?: string
  frId?: string
  franchiseName?: string
  state?: string
  receivedAt: string
  ownerName?: string
  department?: string
  slaDueAt?: string
  respondedAt?: string
  slaState?: string
  raisedByName?: string
  reportingAuthority?: string
  channel?: string
}
type CaseItem = { at?: string; kind: string; title: string; detail: string; mailId?: string }
type CaseAnswer = { refId: string; items: CaseItem[]; mails: Mail[] }
type TaskRow = { taskId: string; title: string; status: string }

export function CaseEmailRoute() {
  const { trackerId = '' } = useParams()
  // keyed on the URL id: following a related-case link never shows the previous case meanwhile
  return apiEnabled ? <ServerCase key={trackerId} refId={trackerId} /> : <LocalCase key={trackerId} trackerId={trackerId} />
}
export default CaseEmailRoute

/* ------------------------------------------------------------------ with a backend */

function ServerCase({ refId }: { refId: string }) {
  const id = encodeURIComponent(refId)
  const data = useApi(async () => {
    const [cs, complaint, tasks] = await Promise.all([
      get<CaseAnswer>(`/mail/cases/${id}`),
      /^CMP/i.test(refId) ? get<Complaint>(`/complaints/${id}`).catch(() => null) : Promise.resolve(null),
      get<Page<TaskRow>>('/tasks', { entityId: refId, limit: 100 }).catch(() => null),
    ])
    const related = complaint?.atmId
      ? await get<Page<Complaint>>('/complaints', { atmId: complaint.atmId, limit: 20 }).catch(() => null)
      : null
    return { cs, complaint, tasks: tasks?.items ?? [], related: (related?.items ?? []).filter((c) => c.complaintId !== refId) }
  }, [refId])

  if (data.loading && !data.data) return <Loading />
  if (data.error || !data.data) return <ErrorState message={data.error ?? undefined} onRetry={data.reload} />
  const { cs, complaint: c, tasks, related } = data.data
  const mails = cs.mails.filter((m) => m.folder !== 'drafts').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const firstReply = [...mails].filter((m) => m.folder === 'sent').sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0]
  const module = mails.find((m) => m.link?.module)?.link?.module
  const view: CaseView = {
    id: refId,
    title: c?.title,
    status: c?.status,
    recordHref: c ? `/operations/complaints/${encodeURIComponent(c.complaintId)}` : undefined,
    facts: c
      ? [
          { label: 'Priority', value: <Badge tone={PRIORITY_TONE[c.priority] ?? 'neutral'}>{c.priority}</Badge> },
          { label: 'Category', value: [c.category, c.subcategory].filter(Boolean).join(' · ') },
          { label: 'Customer', value: c.franchiseName || c.frId || '—' },
          { label: 'Location', value: [c.atmId, c.state].filter(Boolean).join(' · ') },
          { label: 'Created on', value: fmtDayTime(c.receivedAt) },
          { label: 'Assigned to', value: c.ownerName ? `${c.ownerName}${c.department ? ` (${c.department})` : ''}` : 'Unassigned' },
        ]
      : [
          { label: 'Linked module', value: module ?? '—' },
          { label: 'Emails', value: mails.length },
        ],
    summary: c
      ? `${c.title} · ${c.category} at ${c.atmId}${c.franchiseName ? ` (${c.franchiseName})` : ''}. Currently ${c.status.toLowerCase()}${c.ownerName ? ` and assigned to ${c.ownerName}` : ''}.`
      : `Emails linked to ${refId}${module ? ` (${module})` : ''}.`,
    mails: mails.map((m) => ({
      id: m.mailId,
      href: mailHref(m),
      subject: m.subject || '(no subject)',
      inbound: m.folder === 'inbox',
      who: m.folder === 'inbox' ? `From: ${m.fromEmail}` : `To: ${m.to.join(', ')}`,
      at: m.scheduledAt ?? m.at,
      state: m.folder === 'inbox' ? 'Reply received' : (m.sendState ?? 'Sent'),
    })),
    timeline: [...cs.items]
      .sort((a, b) => Date.parse(b.at ?? '') - Date.parse(a.at ?? ''))
      .map((e) => ({
        at: e.at ?? '',
        title:
          e.kind === 'event'
            ? e.title
            : `${e.kind === 'received' ? 'Reply received' : e.kind === 'scheduled' ? 'Scheduled' : e.kind === 'draft' ? 'Draft' : 'Sent'} · ${e.title}`,
        detail: e.detail,
      })),
    docs: mails.flatMap((m) => m.attachments.map((a) => ({ ...a, at: m.at, by: m.fromName }))),
    tasks: tasks.map((t) => ({
      id: t.taskId,
      title: t.title,
      status: t.status,
      href: `/communication-hub/team-tasks/my/${encodeURIComponent(t.taskId)}`,
    })),
    sla: [
      { label: 'Case created', value: c ? fmtDayTime(c.receivedAt) : mails.length ? fmtDayTime(mails[mails.length - 1].at) : '—' },
      { label: 'First response', value: c?.respondedAt ? fmtDayTime(c.respondedAt) : firstReply ? fmtDayTime(firstReply.at) : 'Pending' },
      { label: 'Last update', value: mails[0] ? fmtDayTime(mails[0].at) : '—' },
      ...(c?.slaDueAt ? [{ label: 'Resolution due', value: `${fmtDayTime(c.slaDueAt)}${c.slaState ? ` · ${c.slaState}` : ''}` }] : []),
    ],
    customer: c
      ? {
          name: c.franchiseName || c.frId || c.atmId,
          lines: [
            c.frId ? `Franchise ${c.frId}` : '',
            `ATM ${c.atmId}`,
            c.state ?? '',
            c.raisedByName ? `Raised by ${c.raisedByName}` : '',
            [c.reportingAuthority, c.channel].filter(Boolean).join(' · '),
          ].filter(Boolean),
          href: c.siteId ? `/projects/site-master/${encodeURIComponent(c.siteId)}` : undefined,
        }
      : undefined,
    related: related.map((r) => ({
      id: r.complaintId,
      title: r.title,
      status: r.status,
      href: `/communication-hub/email/case/${encodeURIComponent(r.complaintId)}`,
    })),
  }
  return <CaseScreen view={view} onRefresh={data.reload} />
}

/* ------------------------------------------------------------------ without a backend (current app's local data) */

function LocalCase({ trackerId }: { trackerId: string }) {
  const { mails } = emailStore.use()
  const { tasks } = tasksStore.use()
  const tr = trackerById(trackerId)
  if (!tr)
    return (
      <EmptyState
        icon="mail"
        title={`Case ${trackerId} not found`}
        action={
          <Link to="/communication-hub/email/inbox" className="text-body font-semibold text-brand-700 hover:underline">
            Back to the inbox
          </Link>
        }
      />
    )
  const caseMails = mails.filter((m) => m.tracker === tr.id && m.folder !== 'drafts').sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  const firstReply = caseMails.filter((m) => m.folder === 'sent').sort((a, b) => Date.parse(a.at) - Date.parse(b.at))[0]
  const view: CaseView = {
    id: tr.id,
    title: tr.title,
    status: tr.status,
    facts: [
      { label: 'Priority', value: <Badge tone={PRIORITY_TONE[tr.priority] ?? 'neutral'}>{tr.priority}</Badge> },
      { label: 'Category', value: tr.category },
      { label: 'Customer', value: tr.customer.name },
      { label: 'Location', value: tr.customer.location },
      { label: 'Created on', value: fmtDayTime(tr.createdOn) },
      { label: 'Assigned to', value: tr.assignedTo },
    ],
    summary: `${tr.title} · ${tr.category} reported by ${tr.customer.name} (${tr.customer.role}, ${tr.customer.org}). Currently ${tr.status.toLowerCase()} and assigned to ${tr.assignedTo}.`,
    mails: caseMails.map((m) => ({
      id: m.id,
      href: `/communication-hub/email/${m.folder}?m=${m.id}`,
      subject: m.subject,
      inbound: m.folder === 'inbox',
      who: m.folder === 'inbox' ? `From: ${m.fromEmail}` : `To: ${m.to.join(', ')}`,
      at: m.scheduledAt ?? m.at,
      state: m.folder === 'inbox' ? 'Reply received' : (m.sendState ?? 'Sent'),
    })),
    timeline: timelineOf(tr.id, mails).map((e) => ({ at: e.at, title: e.title, detail: e.detail.split('\n')[0] })),
    docs: caseMails.flatMap((m) => m.attachments.map((a) => ({ ...a, at: m.at, by: m.fromName }))),
    tasks: tasks
      .filter((t) => t.entityId === tr.id)
      .map((t) => ({ id: t.id, title: t.title, status: t.status, href: `/communication-hub/team-tasks/my/${t.id}` })),
    sla: [
      { label: 'Case created', value: fmtDayTime(tr.createdOn) },
      { label: 'First response', value: firstReply ? fmtDayTime(firstReply.at) : 'Pending' },
      { label: 'Last update', value: caseMails[0] ? fmtDayTime(caseMails[0].at) : '—' },
    ],
    customer: {
      name: tr.customer.name,
      lines: [tr.customer.email, tr.customer.phone, `${tr.customer.role} · ${tr.customer.org}`, tr.customer.location],
    },
    related: TRACKERS.filter(
      (t) =>
        t.id !== tr.id && (t.category === tr.category || t.customer.name === tr.customer.name || t.id.slice(0, 3) === tr.id.slice(0, 3)),
    ).map((t) => ({
      id: t.id,
      title: t.title,
      status: t.status,
      href: `/communication-hub/email/case/${t.id}`,
    })),
  }
  return <CaseScreen view={view} local />
}

/* ------------------------------------------------------------------ shared screen */

function CaseScreen({ view: v, local = false, onRefresh }: { view: CaseView; local?: boolean; onRefresh?: () => void }) {
  const nav = useNavigate()
  const toast = useToast()
  const [tab, setTab] = useState<Tab>('Email')
  const compose = () =>
    guardAct('Email', 'Create', 'send email') && nav(composeHref(undefined, undefined, { tracker: v.id, module: 'Case' }))
  const openDoc = async (d: Doc) => {
    if (!d.fileId)
      return toast.info(local ? `${d.name} is a demo attachment — no file content is stored.` : `${d.name} has no stored file.`)
    try {
      await downloadFileById(d.fileId, d.name)
    } catch (e) {
      toast.error(errMsg(e, 'Download failed'))
    }
  }

  return (
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={v.id}
        breadcrumbs={[{ label: 'Email', to: '/communication-hub/email/inbox' }]}
        meta={
          <>
            {v.status ? <StatusBadge value={v.status} /> : null}
            {v.title ? <span className="truncate text-body text-muted">{v.title}</span> : null}
          </>
        }
        actions={
          <>
            {onRefresh ? (
              <Button size="sm" variant="secondary" icon="refresh" onClick={onRefresh}>
                Refresh
              </Button>
            ) : null}
            {v.recordHref ? (
              <Button size="sm" variant="brand-outline" icon="externalLink" onClick={() => nav(v.recordHref!)}>
                Open record
              </Button>
            ) : null}
            <Button size="sm" icon="send" onClick={compose}>
              Send email
            </Button>
          </>
        }
      />
      <Card className="overflow-hidden">
        <Facts items={v.facts} />
      </Card>
      <Card>
        <div className="px-4 pt-4">
          <Tabs
            chips
            tabs={TABS.map((t) => ({
              value: t,
              label: t,
              count:
                t === 'Email'
                  ? v.mails.length
                  : t === 'Documents'
                    ? v.docs.length
                    : t === 'Tasks'
                      ? v.tasks.length
                      : t === 'Related Cases'
                        ? v.related.length
                        : undefined,
            }))}
            value={tab}
            onChange={(t: Tab) => setTab(t)}
          />
        </div>
        <div className="px-4 pb-4">
          {tab === 'Email' && (
            <>
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-body font-semibold text-ink">Email history</h2>
                <Button size="sm" variant="secondary" icon="send" onClick={compose}>
                  Compose email
                </Button>
              </div>
              <ul className="mt-2 divide-y divide-line">
                {v.mails.map((m) => (
                  <li key={m.id}>
                    <Link to={m.href} className="flex items-center gap-3 py-2.5 hover:bg-brand-50/40">
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${m.inbound ? 'bg-success-50 text-success-700' : 'bg-brand-50 text-brand-700'}`}
                      >
                        <Icon name={m.inbound ? 'mail' : 'send'} size={13} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium text-ink">{m.subject}</span>
                        <span className="block truncate text-caption text-muted">
                          {m.who} · {fmtDayTime(m.at)}
                        </span>
                      </span>
                      <Badge tone={m.inbound ? 'success' : m.state === 'Scheduled' ? 'warning' : 'brand'}>{m.state}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
              {!v.mails.length && <EmptyState icon="mail" title="No emails on this case yet" />}
            </>
          )}
          {tab === 'Overview' && (
            <>
              <p className="text-body text-ink">{v.summary}</p>
              <p className="mt-2 text-label text-muted">
                {v.mails.length} emails · {v.docs.length} documents · {v.tasks.length} linked tasks
              </p>
            </>
          )}
          {tab === 'Activity' &&
            (v.timeline.length ? (
              <Timeline items={v.timeline.map((e) => ({ at: e.at, text: e.title, detail: e.detail }))} />
            ) : (
              <EmptyState icon="history" title="No activity yet" />
            ))}
          {tab === 'Documents' &&
            (v.docs.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {v.docs.map((d, i) => (
                  <button
                    key={d.name + i}
                    type="button"
                    onClick={() => void openDoc(d)}
                    className="flex items-center gap-3 rounded-lg border border-line px-3 py-2.5 text-left hover:border-brand-300"
                  >
                    <span
                      className={`grid h-8 w-8 place-items-center rounded ${/\.(png|jpe?g)$/i.test(d.name) ? 'bg-success-50 text-success-700' : 'bg-danger-50 text-danger-600'}`}
                    >
                      <Icon name={/\.(png|jpe?g)$/i.test(d.name) ? 'image' : 'fileText'} size={14} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-label font-medium">{d.name}</span>
                      <span className="block text-caption text-muted">
                        {fmtSize(d.size)} · {d.by} · {fmtDayTime(d.at)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState icon="file" title="No documents on this case" />
            ))}
          {tab === 'Tasks' &&
            (v.tasks.length ? (
              <RefList items={v.tasks} icon="listChecks" />
            ) : (
              <EmptyState
                icon="listChecks"
                title="No tasks linked to this case"
                description="Use “Follow-up task” while composing to create one."
              />
            ))}
          {tab === 'SLA' && <DetailList items={v.sla} className="-mx-4" />}
          {tab === 'Customer' &&
            (v.customer ? (
              <div className="flex gap-3 text-label">
                <Avatar name={v.customer.name} size={40} />
                <div className="space-y-0.5 text-ink-soft">
                  <div className="font-semibold text-ink">{v.customer.name}</div>
                  {v.customer.lines.map((l) => (
                    <div key={l}>{l}</div>
                  ))}
                  {v.customer.href ? (
                    <Link to={v.customer.href} className="font-medium text-brand-700 hover:underline">
                      Open site
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : (
              <EmptyState
                icon="user"
                title="No customer details"
                description="Customer details come from the linked complaint; this record has none."
              />
            ))}
          {tab === 'Related Cases' && (v.related.length ? <RefList items={v.related} /> : <EmptyState title="No related cases" />)}
        </div>
      </Card>
    </div>
  )
}

function RefList({ items, icon }: { items: Ref[]; icon?: string }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((t) => (
        <li key={t.id}>
          <Link to={t.href} className="flex items-center gap-3 py-2.5 text-body hover:text-brand-700">
            {icon ? <Icon name={icon} size={14} className="text-brand-600" /> : null}
            <span className="font-medium text-brand-700 tabular-nums">{t.id}</span>
            <span className="min-w-0 flex-1 truncate">{t.title}</span>
            <StatusBadge value={t.status} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
