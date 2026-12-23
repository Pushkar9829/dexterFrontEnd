import { isReportView } from '@/lib/reportView'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get, patch } from '@/lib/api'
import { Badge, Button, Card, CardHeader, DetailList, SearchInput, Textarea } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { errMsg, type TextEv } from '../lib'
import { answer, suggestReply, summarize, type AssistantOut } from './assistant'
import { mailLocal, mailLocalMode, useMailLocal } from './mailLocal'
import { caseHref, composeHref, type Mail } from './mailTypes'

// Reader side panels: the related record (real complaint / task data, link picker), the communication timeline
// (this thread + GET /mail/cases/:refId) and the rule-based assistant.

type Link_ = { module: string; refId: string; label?: string }
type Complaint = {
  complaintId: string
  title: string
  status: string
  priority?: string
  category?: string
  atmId?: string
  franchiseName?: string
  ownerName?: string
  department?: string
}
type WorkTask = {
  taskId: string
  title: string
  status: string
  priority?: string
  department?: string
  dueAt?: string
  assignee?: { name?: string }
}
type Record_ = { kind: 'complaint'; c: Complaint } | { kind: 'task'; t: WorkTask } | { kind: 'none' }
type CaseItem = { at?: string; kind: 'received' | 'sent' | 'scheduled' | 'draft' | 'event'; title: string; detail: string; mailId?: string }

/** The record a mail is linked to: its server link, else (no-backend mode only) a link kept in this browser. */
export function useMailLink(m: Mail): { link?: Link_; local: boolean } {
  useMailLocal()
  if (m.link?.refId) return { link: m.link, local: false }
  const l = mailLocalMode ? mailLocal.link(m.mailId) : undefined
  return { link: l, local: !!l }
}

async function loadRecord(link: Link_): Promise<Record_> {
  const id = encodeURIComponent(link.refId)
  const mod = link.module.toLowerCase()
  if (/^CMP/i.test(link.refId) || /complaint|case/.test(mod)) {
    const c = await get<Complaint>(`/complaints/${id}`).catch(() => null)
    if (c) return { kind: 'complaint', c }
  }
  if (!/legal|financ/.test(mod)) {
    const t = await get<WorkTask>(`/tasks/${id}`).catch(() => null)
    if (t) return { kind: 'task', t }
  }
  return { kind: 'none' }
}

export function RelatedPanel({ m, thread, canLink, onChange }: { m: Mail; thread: Mail[]; canLink: boolean; onChange: (m: Mail) => void }) {
  const toast = useToast()
  const { link, local } = useMailLink(m)
  const [saving, setSaving] = useState(false)
  // link / unlink after send: PATCH /mail/:id { link } (this copy, audited); in no-backend mode kept in this browser
  const setLink = async (x: Link_ | null) => {
    if (mailLocalMode) {
      mailLocal.setLink(m.mailId, x)
      setQ('')
      return toast.success(x ? `Linked to ${x.refId}` : 'Link removed')
    }
    setSaving(true)
    try {
      onChange(await patch<Mail>(`/mail/${encodeURIComponent(m.mailId)}`, { link: x ? { module: x.module, refId: x.refId } : null }))
      setQ('')
      toast.success(x ? `Linked to ${x.refId}` : 'Link removed')
    } catch (e) {
      toast.error(x ? 'Could not link the record' : 'Could not remove the link', errMsg(e))
    } finally {
      setSaving(false)
    }
  }
  const rec = useApi(() => (link ? loadRecord(link) : Promise.resolve({ kind: 'none' } as Record_)), [link?.refId, link?.module])
  const timeline = useApi(
    () =>
      link
        ? get<{ items: CaseItem[] }>(`/mail/cases/${encodeURIComponent(link.refId)}`).then((r) => r.items)
        : Promise.resolve([] as CaseItem[]),
    [link?.refId],
  )
  const [q, setQ] = useState('')
  const found = useApi(async () => {
    if (q.trim().length < 2) return [] as Link_[]
    const [cs, ts] = await Promise.all([
      get<Page<Complaint>>('/complaints', { q: q.trim(), limit: 5 })
        .then((p) => p.items)
        .catch(() => [] as Complaint[]),
      get<Page<WorkTask>>('/tasks', { q: q.trim(), limit: 5 })
        .then((p) => p.items)
        .catch(() => [] as WorkTask[]),
    ])
    return [
      ...cs.map((c) => ({ module: 'Complaint', refId: c.complaintId, label: c.title })),
      ...ts.map((t) => ({ module: 'Task', refId: t.taskId, label: t.title })),
    ]
  }, [q])
  const r = rec.data

  const threadItems: CaseItem[] = [...thread]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
    .map((x) => ({
      at: x.at,
      kind: x.folder === 'inbox' ? 'received' : x.folder === 'drafts' ? 'draft' : x.sendState === 'Scheduled' ? 'scheduled' : 'sent',
      title: x.subject || '(no subject)',
      detail: x.folder === 'inbox' ? `From ${x.fromName || x.fromEmail}` : `To ${x.to.join(', ') || '—'}`,
      mailId: x.mailId,
    }))
  const items = link && timeline.data?.length ? timeline.data : threadItems
  const ICON: Record<CaseItem['kind'], string> = { received: 'inbox', sent: 'send', scheduled: 'clock', draft: 'edit', event: 'listChecks' }

  return (
    <>
      <Card>
        <CardHeader title="Related record" icon="folder" />
        {link ? (
          <div className="px-4 py-3 text-body">
            <div className="flex items-center gap-2">
              <Link
                to={caseHref(link.refId)}
                className="font-semibold text-brand-700 tabular-nums hover:underline"
                title="Open the case email history"
              >
                {link.refId}
              </Link>
              <span className="text-muted">{link.module}</span>
              {local ? <Badge tone="neutral">Linked in this browser</Badge> : null}
            </div>
            {rec.loading ? (
              <p className="mt-2 text-muted">Loading the record…</p>
            ) : r?.kind === 'complaint' ? (
              <DetailList
                className="-mx-4 mt-2"
                items={[
                  {
                    label: 'Complaint',
                    value: (
                      <Link to={`/operations/complaints/${encodeURIComponent(r.c.complaintId)}`} className="text-brand-700 hover:underline">
                        {r.c.title}
                      </Link>
                    ),
                  },
                  { label: 'Status', value: r.c.status },
                  r.c.priority ? { label: 'Priority', value: r.c.priority } : null,
                  r.c.category ? { label: 'Category', value: r.c.category } : null,
                  r.c.atmId ? { label: 'ATM', value: r.c.atmId } : null,
                  r.c.franchiseName ? { label: 'Franchise', value: r.c.franchiseName } : null,
                ]}
              />
            ) : r?.kind === 'task' ? (
              <DetailList
                className="-mx-4 mt-2"
                items={[
                  {
                    label: 'Task',
                    value: (
                      <Link
                        to={`/communication-hub/team-tasks/my/${encodeURIComponent(r.t.taskId)}`}
                        className="text-brand-700 hover:underline"
                      >
                        {r.t.title}
                      </Link>
                    ),
                  },
                  { label: 'Status', value: r.t.status },
                  r.t.priority ? { label: 'Priority', value: r.t.priority } : null,
                  r.t.assignee?.name ? { label: 'Assignee', value: r.t.assignee.name } : null,
                  r.t.dueAt ? { label: 'Due', value: `${fmtDateTime(r.t.dueAt)} IST` } : null,
                ]}
              />
            ) : (
              <p className="mt-2 text-label text-muted">No complaint or task with this id that your role can open.</p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              {isReportView() ? null : (
                <Link
                  to={composeHref(undefined, undefined, { tracker: link.refId, module: link.module })}
                  className="text-label text-brand-700 hover:underline"
                >
                  New mail on this record
                </Link>
              )}
              {canLink && m.folder !== 'drafts' ? (
                <button
                  type="button"
                  disabled={saving}
                  className="text-label text-muted hover:text-ink disabled:opacity-50"
                  onClick={() => void setLink(null)}
                >
                  Remove link
                </button>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="space-y-2 px-4 py-3 text-body">
            <p className="text-muted">No record linked to this mail.</p>
            {canLink && m.folder !== 'drafts' ? (
              <>
                <SearchInput value={q} onChange={setQ} placeholder="Find a complaint or task" aria-label="Find a record to link" />
                {found.data?.length ? (
                  <ul className="divide-y divide-line rounded-md border border-line">
                    {found.data.map((x) => (
                      <li key={`${x.module}-${x.refId}`}>
                        <button
                          type="button"
                          disabled={saving}
                          className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-sunken disabled:opacity-50"
                          onClick={() => void setLink(x)}
                        >
                          <span className="font-medium text-ink tabular-nums">{x.refId}</span>
                          <span className="truncate text-ink-soft">{x.label}</span>
                          <span className="ml-auto text-caption text-muted">{x.module}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : q.trim().length >= 2 && !found.loading ? (
                  <p className="text-label text-muted">No matching complaints or tasks.</p>
                ) : null}
                <p className="text-caption text-muted">
                  {mailLocalMode
                    ? 'No backend: this link is kept in this browser.'
                    : 'Links your copy of this mail; it then shows in that record’s email timeline. Replies you send from here carry the link.'}
                </p>
              </>
            ) : null}
          </div>
        )}
      </Card>

      <Card>
        <CardHeader
          title="Communication timeline"
          description={link && timeline.data?.length ? `Everything on ${link.refId}` : 'This conversation'}
          icon="history"
        />
        {items.length ? (
          <ol className="space-y-3 px-4 py-3">
            {items.map((e, i) => (
              <li key={`${e.mailId ?? 'ev'}-${i}`} className="flex gap-2.5 text-label">
                <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700">
                  <Icon name={ICON[e.kind]} size={11} />
                </span>
                <span className="min-w-0">
                  {e.mailId && e.mailId !== m.mailId ? (
                    <Link
                      to={`/communication-hub/email/m/${encodeURIComponent(e.mailId)}`}
                      className="block truncate font-medium text-ink hover:text-brand-700"
                    >
                      {e.title}
                    </Link>
                  ) : (
                    <span className="block truncate font-medium text-ink">
                      {e.title}
                      {e.mailId === m.mailId ? <span className="font-normal text-muted"> (this mail)</span> : null}
                    </span>
                  )}
                  <span className="block truncate text-muted">{e.detail}</span>
                  <span className="block text-subtle tabular-nums">{e.at ? `${fmtDateTime(e.at)} IST` : ''}</span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-4 py-3 text-label text-muted">{timeline.loading ? 'Loading…' : 'No other messages.'}</p>
        )}
      </Card>
    </>
  )
}

export function AssistantPanel({ m, thread, canReply }: { m: Mail; thread: Mail[]; canReply: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { link } = useMailLink(m)
  const [out, setOut] = useState<AssistantOut | null>(null)
  const [prompt, setPrompt] = useState('')
  const ask = () => {
    if (!prompt.trim()) return
    setOut(answer(prompt, m, thread, link?.refId))
    setPrompt('')
  }
  return (
    <Card id="mail-assistant">
      <CardHeader title="Rule-based assistant" description="Fixed rules over this thread; no AI model is called" icon="sparkles" />
      <div className="space-y-2 px-4 py-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            icon="fileText"
            onClick={() => setOut({ kind: 'summary', text: summarize(m, thread, link?.refId) })}
          >
            Summarise thread
          </Button>
          {m.folder !== 'drafts' && !isReportView() ? (
            <Button
              size="sm"
              variant="secondary"
              icon="sparkles"
              onClick={() => setOut({ kind: 'reply', text: suggestReply(m, link?.refId) })}
            >
              Suggest reply
            </Button>
          ) : null}
        </div>
        <Textarea
          rows={2}
          aria-label="Ask the assistant"
          placeholder="Ask: summarise, draft a reply, next step, tone…"
          value={prompt}
          onChange={(e: TextEv) => setPrompt(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              ask()
            }
          }}
        />
        <Button size="sm" variant="secondary" onClick={ask} disabled={!prompt.trim()}>
          Ask
        </Button>
        {out ? (
          <div className="rounded-md border border-brand-100 bg-brand-50 p-3">
            <p className="mb-1 flex items-center justify-between text-caption font-medium text-brand-800">
              Rule-based suggestion
              <button type="button" aria-label="Dismiss" className="text-muted hover:text-ink" onClick={() => setOut(null)}>
                <Icon name="x" size={13} />
              </button>
            </p>
            <p className="text-label whitespace-pre-line text-ink">{out.text}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                icon="copy"
                onClick={() => {
                  void navigator.clipboard?.writeText(out.text).catch(() => undefined)
                  toast.info('Copied')
                }}
              >
                Copy
              </Button>
              {out.kind === 'reply' && canReply ? (
                <Button
                  size="sm"
                  variant="secondary"
                  icon="send"
                  onClick={() => navigate(composeHref('reply', m.mailId), { state: { body: out.text } })}
                >
                  Use in reply
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  )
}

/** Print view of one mail: a plain page in a new window, then the browser print dialog. */
export function printMail(m: Mail) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const body = esc(
    m.body
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<[^>]+>/g, ''),
  )
  const w = window.open('', '_blank', 'width=800,height=900')
  if (!w) return false
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(m.subject || 'Mail')}</title>
<style>body{font:13px/1.6 Inter,system-ui,sans-serif;color:black;margin:32px}h1{font-size:18px;margin:0 0 12px}dl{display:grid;grid-template-columns:80px 1fr;gap:2px 12px;margin:0 0 16px;font-size:12px}dt{color:gray}pre{white-space:pre-wrap;font:inherit;border-top:1px solid silver;padding-top:12px}</style></head><body>
<h1>${esc(m.subject || '(no subject)')}</h1><dl><dt>From</dt><dd>${esc(`${m.fromName} <${m.fromEmail}>`)}</dd><dt>To</dt><dd>${esc(m.to.join(', '))}</dd>${m.cc?.length ? `<dt>Cc</dt><dd>${esc(m.cc.join(', '))}</dd>` : ''}<dt>Date</dt><dd>${esc(fmtDateTime(m.at))} IST</dd>${m.link?.refId ? `<dt>Record</dt><dd>${esc(m.link.refId)}</dd>` : ''}${m.attachments?.length ? `<dt>Attached</dt><dd>${esc(m.attachments.map((a) => a.name).join(', '))}</dd>` : ''}</dl><pre>${body}</pre></body></html>`)
  w.document.close()
  w.focus()
  w.print()
  return true
}
