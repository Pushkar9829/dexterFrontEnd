import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { del, get, patch } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, LinkButton, PageHeader, Pagination, SearchInput, Select, Switch } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDateTime } from '~/lib/dates'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { errMsg, istToday, type SelectEv } from '../lib'
import { SelectionBar, Toolbar, selectColumn } from '../ui'
import { ViewOnlyNote } from '../hrms/ViewOnlyNote'
import ComposeDialog from './ComposeDialog'
import MailRecord from './MailRecord'
import { mailLocal, mailLocalMode, readCompact, useMailLocal, writeCompact } from './mailLocal'
import { FOLDERS, MAIL_DEPTS, MAIL_PRIORITIES, MAIL_PRIORITY_TONE, MAIL_STATUSES, MAIL_STATUS_TONE, TRACKER_TYPES, caseHref, composeHref, snippet, type Folder, type Mail } from './mailTypes'

// Mailbox (current /email/inbox, /email/sent, /email/drafts, /email/inbox/compose): GET /mail per folder (inbox,
// starred, sent, scheduled, drafts, archived); ?m=<id> opens that mail in place; /email/inbox/compose opens the v2
// composer over the inbox. Every filter, tab and sort is applied by the server over the whole folder: search, status,
// priority, department, unread, date range (from / to, IST days), has attachments (att), tracker type (ATM / FIN / LEG
// from the linked record), the Assigned (assigned=me: in To or explicitly assigned), Mentions (mentions=me: @first-name
// or full name) and Follow-ups (followUp=true, the user's own flag) tabs, and the sorts (-at, at, unread, priority).
// There is one mailbox per user (no connected accounts), so the current "account" filter has nothing to filter.
// Without a backend (mock mode) follow-up flags and after-send links are kept in this browser (mailLocal).

const FILTERS = ['folder', 'q', 'status', 'priority', 'department', 'unread', 'tab', 'range', 'att', 'tracker', 'sort'] as const
type Bulk = 'read' | 'unread' | 'star' | 'unstar' | 'archive' | 'unarchive' | 'followUp' | 'delete'
type Tab = '' | 'unread' | 'assigned' | 'mentions' | 'followups'
const RANGES = [
  { value: 'today', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: 'all', label: 'All time' },
]
const SORTS = [
  { value: '', label: 'Newest first' },
  { value: 'unread', label: 'Unread first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'priority', label: 'Priority' },
]
const SORT_PARAM: Record<string, string> = { '': '-at', oldest: 'at', unread: 'unread', priority: 'priority' }
/** IST day `n` days before today (yyyy-mm-dd). */
const istDaysAgo = (n: number) => new Date(Date.now() + 330 * 60_000 - n * 86_400_000).toISOString().slice(0, 10)

export default function Mailbox({ folder, compose = false }: { folder: 'inbox' | 'sent' | 'drafts'; compose?: boolean }) {
  const [params] = useSearchParams()
  const open = params.get('m')
  if (open && !compose) return <MailRecord key={open} mailId={open} />
  // a new compose target (another reply / draft / tracker link) starts a fresh composer, never the previous form
  const composeKey = ['draft', 'reply', 'replyAll', 'forward', 'tracker', 'module', 'to', 'subject'].map((k) => params.get(k) ?? '').join('|')
  return (
    <>
      <MailList routeFolder={folder} />
      {compose ? <ComposeDialog key={composeKey} /> : null}
    </>
  )
}

function MailList({ routeFolder }: { routeFolder: 'inbox' | 'sent' | 'drafts' }) {
  const navigate = useNavigate()
  const toast = useToast()
  const allow = useCanIn('Email')
  const [, setParams] = useSearchParams()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const folder = (FOLDERS.some((f) => f.value === values.folder) ? values.folder : routeFolder) as Folder
  const local = useMailLocal()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState<Bulk | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [compact, setCompact] = useState(readCompact)

  // the date range defaults to the last 30 days and is written to the URL (one replace update, page kept)
  useEffect(() => {
    if (values.range) return
    setParams(
      (prev) => {
        const q = new URLSearchParams(prev)
        if (!q.get('range')) q.set('range', '30')
        return q
      },
      { replace: true },
    )
  }, [values.range]) // eslint-disable-line react-hooks/exhaustive-deps
  const range = RANGES.some((r) => r.value === values.range) ? values.range : '30'
  const tab = (['unread', 'assigned', 'mentions', 'followups'].includes(values.tab) ? values.tab : '') as Tab
  const sort = values.sort
  const unreadOnly = tab === 'unread' || !!values.unread
  // follow-ups are server flags; without a backend they are kept in this browser and matched by id
  const localFollowUps = mailLocalMode && tab === 'followups'

  const query = {
    folder,
    q: values.q || undefined,
    status: values.status || undefined,
    priority: values.priority || undefined,
    department: values.department || undefined,
    unread: unreadOnly ? 'true' : undefined,
    from: range === 'today' ? istToday() : range === '7' || range === '30' ? istDaysAgo(Number(range)) : undefined,
    att: values.att ? 'true' : undefined,
    tracker: values.tracker || undefined,
    assigned: tab === 'assigned' ? 'me' : undefined,
    mentions: tab === 'mentions' ? 'me' : undefined,
    followUp: tab === 'followups' && !localFollowUps ? 'true' : undefined,
    sort: SORT_PARAM[sort] ?? '-at',
  }
  const queryKey = JSON.stringify(query)
  const list = useApi(() => get<Page<Mail> & { unread: number }>('/mail', { ...query, page: localFollowUps ? 1 : page, limit: localFollowUps ? 200 : limit }), [queryKey, localFollowUps ? 0 : page, localFollowUps ? 0 : limit])
  // follow-ups tab count (server mode): the total of a one-row query
  const followCount = useApi(
    () => (mailLocalMode ? Promise.resolve(local.followUps.length) : get<Page<Mail>>('/mail', { folder, followUp: 'true', limit: 1 }).then((r) => r.total)),
    [folder, mailLocalMode ? local.followUps.length : list.data],
  )

  const isFollowUp = (m: Mail) => (mailLocalMode ? local.followUps.includes(m.mailId) : !!m.followUp)
  const linkOf = (m: Mail) => m.link ?? (mailLocalMode ? local.links[m.mailId] : undefined)
  const all = list.data?.items ?? []
  const localRows = localFollowUps ? all.filter((m) => local.followUps.includes(m.mailId)) : null
  const total = localRows ? localRows.length : (list.data?.total ?? 0)
  const pageRows = localRows ? localRows.slice((page - 1) * limit, page * limit) : all

  const filtered = Boolean(values.q || values.status || values.priority || values.department || values.unread || values.att || values.tracker || tab || range !== '30')
  // Clear: one URL update that keeps the folder (starred / scheduled / archived) and the sort
  const clearAll = () => {
    search.reset()
    update({ q: '', status: '', priority: '', department: '', unread: '', tab: '', att: '', tracker: '', range: '30' })
  }
  // a selection never outlives the page, filters or folder it was made on
  const viewKey = JSON.stringify([folder, page, limit, values])
  useEffect(() => setSelected([]), [viewKey])

  const outgoing = folder === 'sent' || folder === 'drafts' || folder === 'scheduled'
  const openMail = (m: Mail) => navigate(m.folder === 'drafts' ? composeHref('draft', m.mailId) : `/email/m/${encodeURIComponent(m.mailId)}`)
  const goFolder = (f: string) => navigate(FOLDERS.find((x) => x.value === f)!.path)

  const bulk = async (op: Bulk) => {
    const ids = [...selected]
    setBusy(op)
    const failedIds: string[] = []
    // follow-up: flag all selected unless every one is flagged already (then clear them)
    const followOn = !ids.every((id) => all.find((r) => r.mailId === id)?.followUp)
    for (const id of ids) {
      const m = all.find((r) => r.mailId === id)
      try {
        // drafts can only be discarded through /mail/drafts/:id
        if (op === 'delete') await (folder === 'drafts' || m?.folder === 'drafts' ? del(`/mail/drafts/${encodeURIComponent(id)}`) : del(`/mail/${encodeURIComponent(id)}`))
        else {
          const body = { read: { read: true }, unread: { read: false }, star: { starred: true }, unstar: { starred: false }, archive: { archived: true }, unarchive: { archived: false }, followUp: { followUp: followOn } }[op]
          await patch(`/mail/${encodeURIComponent(id)}`, body)
        }
      } catch {
        failedIds.push(id)
      }
    }
    setBusy(null)
    setConfirmDelete(false)
    // only the failed messages stay selected, so a retry touches just those
    setSelected(failedIds)
    const failed = failedIds.length
    const done = ids.length - failed
    const verb = { read: 'marked read', unread: 'marked unread', star: 'starred', unstar: 'unstarred', archive: 'archived', unarchive: 'moved to inbox', followUp: followOn ? 'added to follow-ups' : 'removed from follow-ups', delete: folder === 'drafts' ? 'discarded' : 'moved to trash' }[op]
    if (done) toast.success(`${done} message${done === 1 ? '' : 's'} ${verb}`)
    if (failed) toast.error(`${failed} could not be updated`)
    list.reload()
  }
  const star = async (m: Mail) => {
    try {
      await patch(`/mail/${encodeURIComponent(m.mailId)}`, { starred: !m.starred })
      list.setData((d) => (d ? { ...d, items: d.items.map((x) => (x.mailId === m.mailId ? { ...x, starred: !m.starred } : x)) } : d))
    } catch (e) {
      toast.error('Could not update the star', errMsg(e))
    }
  }

  const ids = pageRows.map((r) => r.mailId)
  const canStar = allow('Edit')
  const columns = [
    ...(allow('Edit') || allow('Delete') ? [selectColumn<Mail>(ids, selected, setSelected, (r) => r.mailId)] : []),
    {
      key: 'star',
      header: '',
      className: 'w-8',
      cell: (m: Mail) =>
        m.folder === 'drafts' ? null : (
          <button
            type="button"
            aria-label={m.starred ? 'Unstar' : 'Star'}
            disabled={!canStar}
            title={canStar ? (m.starred ? 'Unstar' : 'Star') : 'Your role cannot change stars (needs Email edit)'}
            className={`${m.starred ? 'text-warning-600' : 'text-subtle hover:text-ink-soft'} disabled:cursor-not-allowed disabled:opacity-50`}
            onClick={(e) => {
              e.stopPropagation()
              if (canStar) void star(m)
            }}
          >
            <Icon name="star" size={15} />
          </button>
        ),
    },
    {
      key: 'who',
      header: outgoing ? 'To' : 'From',
      cell: (m: Mail) => (
        <span className={`block max-w-[14rem] truncate ${!m.read && !outgoing ? 'font-semibold text-ink' : 'text-ink-soft'}`}>
          {outgoing ? m.to.join(', ') || '(no recipient)' : m.fromName || m.fromEmail}
        </span>
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      cell: (m: Mail) => (
        <span className="block max-w-[34rem] truncate">
          {isFollowUp(m) ? <Icon name="clock" size={12} className="mr-1 inline text-warning-600" aria-label="Follow-up" /> : null}
          <span className={!m.read && !outgoing ? 'font-semibold text-ink' : 'text-ink'}>{m.subject || '(no subject)'}</span>
          {compact ? null : <span className="text-muted"> — {snippet(m.body, 90)}</span>}
        </span>
      ),
    },
    {
      key: 'tags',
      header: '',
      cell: (m: Mail) => {
        const link = linkOf(m)
        return (
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {m.attachments?.length ? <Icon name="file" size={13} className="text-muted" aria-label={`${m.attachments.length} attachments`} /> : null}
            {link?.refId ? (
              <Link to={caseHref(link.refId)} onClick={(e) => e.stopPropagation()} className="text-[12px] text-brand-700 tabular-nums hover:underline">
                {link.refId}
              </Link>
            ) : null}
            {m.priority !== 'Normal' ? <Badge tone={MAIL_PRIORITY_TONE[m.priority]}>{m.priority}</Badge> : null}
            {m.folder === 'inbox' && !compact ? <Badge tone={MAIL_STATUS_TONE[m.status]}>{m.status}</Badge> : null}
            {m.department && !compact ? <span className="text-[12px] text-muted">{m.department}</span> : null}
          </span>
        )
      },
    },
    {
      key: 'at',
      header: folder === 'scheduled' ? 'Sends at' : 'Date',
      align: 'right',
      cell: (m: Mail) => <span className="whitespace-nowrap text-ink-soft tabular-nums">{fmtDateTime(folder === 'scheduled' && m.scheduledAt ? m.scheduledAt : m.at)}</span>,
    },
  ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Email"
        singleLine
        meta={list.data && list.data.unread > 0 ? <Badge tone="brand">{list.data.unread} unread</Badge> : null}
        actions={
          allow('Create') ? (
            <LinkButton to={composeHref()} size="sm" icon="edit">
              Compose
            </LinkButton>
          ) : null
        }
      />
      <ViewOnlyNote module="Email" />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <Tabs value={folder} onChange={goFolder} tabs={FOLDERS.map((f) => ({ value: f.value, label: f.label, count: f.value === 'inbox' ? list.data?.unread || undefined : undefined }))} />
        <Toolbar>
          <Tabs
            inline
            value={tab}
            onChange={(v: string) => update({ tab: v, unread: '' })}
            tabs={[
              { value: '', label: 'All' },
              { value: 'unread', label: 'Unread' },
              { value: 'assigned', label: 'Assigned to me' },
              { value: 'mentions', label: 'Mentions' },
              { value: 'followups', label: 'Follow-ups', count: followCount.data || undefined },
            ]}
          />
          <SearchInput className="w-full sm:w-56" value={search.draft} onChange={search.onChange} placeholder="Subject, sender or text" aria-label="Search mail" />
          <Select className="w-36" value={range} onChange={(e: SelectEv) => update({ range: e.target.value })} aria-label="Date range">
            {RANGES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
          <Select className="w-32" value={values.status} onChange={(e: SelectEv) => update({ status: e.target.value })} aria-label="Status">
            <option value="">Any status</option>
            {MAIL_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select className="w-32" value={values.priority} onChange={(e: SelectEv) => update({ priority: e.target.value })} aria-label="Priority">
            <option value="">Any priority</option>
            {MAIL_PRIORITIES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select className="w-36" value={values.department} onChange={(e: SelectEv) => update({ department: e.target.value })} aria-label="Department">
            <option value="">All departments</option>
            {MAIL_DEPTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </Select>
          <Select className="w-44" value={values.tracker} onChange={(e: SelectEv) => update({ tracker: e.target.value })} aria-label="Tracker type">
            <option value="">Any tracker</option>
            {TRACKER_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
          <label className="flex items-center gap-2 text-[13px] whitespace-nowrap text-ink-soft">
            <Switch checked={!!values.att} onChange={(v: boolean) => update({ att: v ? '1' : '' })} label="Has attachments" />
            Attachments
          </label>
          {filtered ? (
            <Button variant="ghost" size="sm" icon="x" onClick={clearAll}>
              Clear
            </Button>
          ) : null}
          <span className="ml-auto flex flex-wrap items-center gap-2">
            <Select className="w-36" value={sort} onChange={(e: SelectEv) => update({ sort: e.target.value })} aria-label="Sort">
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant={compact ? 'secondary' : 'ghost'}
              icon="list"
              aria-pressed={compact}
              title={compact ? 'Show previews' : 'Compact rows'}
              onClick={() => {
                writeCompact(!compact)
                setCompact(!compact)
              }}
            >
              {compact ? 'Compact' : 'Previews'}
            </Button>
          </span>
        </Toolbar>
        {tab === 'assigned' || tab === 'mentions' ? (
          <p className="shrink-0 border-b border-line px-3 py-1 text-[11px] text-muted">
            {tab === 'assigned' ? 'Mail where you are in To, or that was assigned to you.' : 'Mail that mentions you as @first-name or by your full name.'}
          </p>
        ) : null}
        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          {allow('Edit') && folder !== 'drafts' ? (
            <>
              <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === 'read'} onClick={() => bulk('read')}>
                Mark read
              </Button>
              <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === 'unread'} onClick={() => bulk('unread')}>
                Mark unread
              </Button>
              <Button size="sm" variant="secondary" icon="star" disabled={!!busy} loading={busy === 'star'} onClick={() => bulk('star')}>
                Star
              </Button>
              {folder === 'starred' ? (
                <Button size="sm" variant="secondary" disabled={!!busy} loading={busy === 'unstar'} onClick={() => bulk('unstar')}>
                  Unstar
                </Button>
              ) : null}
              {folder === 'archived' ? (
                <Button size="sm" variant="secondary" icon="inbox" disabled={!!busy} loading={busy === 'unarchive'} onClick={() => bulk('unarchive')}>
                  Move to inbox
                </Button>
              ) : (
                <Button size="sm" variant="secondary" icon="folder" disabled={!!busy} loading={busy === 'archive'} onClick={() => bulk('archive')}>
                  Archive
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                icon="clock"
                disabled={!!busy}
                onClick={() => {
                  if (!mailLocalMode) return void bulk('followUp')
                  const on = !selected.every((id) => mailLocal.isFollowUp(id))
                  selected.forEach((id) => mailLocal.isFollowUp(id) !== on && mailLocal.toggleFollowUp(id))
                  toast.success(on ? 'Added to follow-ups' : 'Removed from follow-ups')
                }}
              >
                Follow-up
              </Button>
            </>
          ) : null}
          {allow('Delete') ? (
            <Button size="sm" variant="danger-soft" icon="trash" disabled={!!busy} onClick={() => setConfirmDelete(true)}>
              {folder === 'drafts' ? 'Discard' : 'Delete'}
            </Button>
          ) : null}
        </SelectionBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading}
            rows={pageRows}
            rowKey={(m: Mail) => m.mailId}
            onRowClick={openMail}
            minWidth={900}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'inbox'}
                title={filtered ? 'No matching mail' : `Nothing in ${FOLDERS.find((f) => f.value === folder)!.label.toLowerCase()}`}
                description={filtered && range !== 'all' ? 'Only the selected date range is shown. Widen it or clear the filters.' : undefined}
                action={
                  filtered ? (
                    <span className="flex gap-2">
                      {range !== 'all' ? (
                        <Button variant="secondary" size="sm" onClick={() => update({ range: 'all' })}>
                          All time
                        </Button>
                      ) : null}
                      <Button variant="secondary" size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    </span>
                  ) : null
                }
              />
            }
            columns={columns}
          />
        )}
        {total > 0 ? <Pagination page={page} limit={localRows ? limit : list.data?.limit || limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => bulk('delete')}
        title={folder === 'drafts' ? `Discard ${selected.length} draft${selected.length === 1 ? '' : 's'}?` : `Delete ${selected.length} message${selected.length === 1 ? '' : 's'}?`}
        description={folder === 'drafts' ? 'Discarded drafts cannot be recovered.' : 'Messages move to trash and leave your mailbox.'}
        confirmLabel={folder === 'drafts' ? 'Discard' : 'Delete'}
        tone="danger"
        busy={busy === 'delete'}
      />
    </div>
  )
}
