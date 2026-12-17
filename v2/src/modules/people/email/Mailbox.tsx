import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { del, get, patch } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorState, LinkButton, PageHeader, Select, Skeleton, Switch } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '~/lib/listState'
import { useMasterOptions } from '~/lib/masters'
import { errMsg, istToday, type SelectEv } from '../lib'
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
  // filters read the same masters as the compose form / mail record (status + priority are fixed codes, labels only)
  const statusOpts = useMasterOptions('mailStatuses', { fallback: MAIL_STATUSES }).options
  const priorityOpts = useMasterOptions('mailPriorities', { fallback: MAIL_PRIORITIES }).options
  const deptOpts = useMasterOptions('departments', { fallback: MAIL_DEPTS }).options
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const folder = (FOLDERS.some((f) => f.value === values.folder) ? values.folder : routeFolder) as Folder
  const local = useMailLocal()
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState<Bulk | null>(null)
  /** Ids waiting for the delete confirmation (the selection, or one row's hover delete). */
  const [confirmDelete, setConfirmDelete] = useState<string[] | null>(null)
  const [options, setOptions] = useState(false)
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

  // `only` = one row's hover action (the selection is left alone); otherwise the current selection
  const bulk = async (op: Bulk, only?: string[]) => {
    const ids = only ? [...only] : [...selected]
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
    setConfirmDelete(null)
    // only the failed messages stay selected, so a retry touches just those
    if (!only) setSelected(failedIds)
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
  const canEdit = allow('Edit')
  const canDelete = allow('Delete')
  const allSel = ids.length > 0 && ids.every((id) => selected.includes(id))
  const someSel = !allSel && ids.some((id) => selected.includes(id))
  const toggleAll = () => setSelected((s) => (allSel || someSel ? s.filter((id) => !ids.includes(id)) : [...new Set([...s, ...ids])]))
  const toggleOne = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const pageLimit = localRows ? limit : list.data?.limit || limit
  const pages = Math.max(1, Math.ceil(total / pageLimit))
  const from = total ? (page - 1) * pageLimit + 1 : 0
  const to = Math.min(page * pageLimit, total)
  const folderLabel = FOLDERS.find((f) => f.value === folder)!.label

  // active filters shown as removable chips under the search bar (Gmail's search chips)
  const chips = [
    range !== '30' ? { key: 'range', label: RANGES.find((r) => r.value === range)!.label, clear: () => update({ range: '30' }) } : null,
    values.status ? { key: 'status', label: `Status: ${values.status}`, clear: () => update({ status: '' }) } : null,
    values.priority ? { key: 'priority', label: `Priority: ${values.priority}`, clear: () => update({ priority: '' }) } : null,
    values.department ? { key: 'department', label: values.department, clear: () => update({ department: '' }) } : null,
    values.tracker ? { key: 'tracker', label: `Tracker: ${values.tracker}`, clear: () => update({ tracker: '' }) } : null,
    values.att ? { key: 'att', label: 'Has attachment', clear: () => update({ att: '' }) } : null,
    values.unread && tab !== 'unread' ? { key: 'unread', label: 'Unread', clear: () => update({ unread: '' }) } : null,
  ].filter(Boolean) as { key: string; label: string; clear: () => void }[]

  const CATEGORIES: { value: Tab; label: string; icon: string; count?: number }[] = [
    { value: '', label: 'All', icon: 'inbox' },
    { value: 'unread', label: 'Unread', icon: 'mail', count: folder === 'inbox' ? list.data?.unread || undefined : undefined },
    { value: 'assigned', label: 'Assigned to me', icon: 'user' },
    { value: 'mentions', label: 'Mentions', icon: 'message' },
    { value: 'followups', label: 'Follow-ups', icon: 'clock', count: followCount.data || undefined },
  ]

  const followUpSelected = () => {
    if (!mailLocalMode) return void bulk('followUp')
    const on = !selected.every((id) => mailLocal.isFollowUp(id))
    selected.forEach((id) => mailLocal.isFollowUp(id) !== on && mailLocal.toggleFollowUp(id))
    toast.success(on ? 'Added to follow-ups' : 'Removed from follow-ups')
  }

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Email"
        singleLine
        meta={list.data && list.data.unread > 0 ? <Badge tone="brand">{list.data.unread} unread</Badge> : null}
        actions={
          allow('Create') ? (
            <span className="lg:hidden">
              <LinkButton to={composeHref()} size="sm" icon="edit">
                Compose
              </LinkButton>
            </span>
          ) : null
        }
      />
      <ViewOnlyNote module="Email" />
      <div className="flex min-h-0 flex-1 gap-3">
        {/* Gmail-style left rail: Compose + folders */}
        <nav aria-label="Mail folders" className="hidden w-52 shrink-0 flex-col gap-3 lg:flex">
          {allow('Create') ? (
            <Link
              to={composeHref()}
              className="flex h-12 w-fit items-center gap-3 rounded-2xl bg-brand-100 px-5 text-[14px] font-medium text-brand-900 shadow-sm transition hover:shadow-md"
            >
              <Icon name="edit" size={18} />
              Compose
            </Link>
          ) : null}
          <ul className="flex flex-col">
            {FOLDERS.map((f) => {
              const active = f.value === folder
              const count = f.value === 'inbox' ? list.data?.unread || 0 : 0
              return (
                <li key={f.value}>
                  <button
                    type="button"
                    onClick={() => goFolder(f.value)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex h-8 w-full items-center gap-4 rounded-r-full pr-3 pl-5 text-left text-[13px] transition ${
                      active ? 'bg-brand-100 font-semibold text-brand-900' : `text-ink-soft hover:bg-sunken ${count ? 'font-semibold text-ink' : ''}`
                    }`}
                  >
                    <Icon name={FOLDER_ICON[f.value]} size={16} />
                    <span className="flex-1">{f.label}</span>
                    {count ? <span className="text-[12px] tabular-nums">{count}</span> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {/* search pill with the search-options dropdown (every filter lives here) */}
          <div className="relative shrink-0">
            <div className="flex h-11 items-center gap-2 rounded-full bg-sunken px-4 transition focus-within:bg-paper focus-within:shadow-md">
              <Icon name="search" size={18} className="text-muted" />
              <input
                value={search.draft}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder="Search mail"
                aria-label="Search mail"
                className="h-full min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted"
              />
              {search.draft ? (
                <IconBtn icon="x" label="Clear search" onClick={() => search.reset()} />
              ) : null}
              <IconBtn icon="filter" label="Show search options" active={options} onClick={() => setOptions((o) => !o)} />
            </div>
            {options ? (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setOptions(false)} aria-hidden />
                <div role="dialog" aria-label="Search options" className="absolute top-12 right-0 left-0 z-40 rounded-xl border border-line bg-paper p-4 shadow-xl">
                  <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                    <OptionRow label="Date within">
                      <Select value={range} onChange={(e: SelectEv) => update({ range: e.target.value })} aria-label="Date range">
                        {RANGES.map((r) => (
                          <option key={r.value} value={r.value}>
                            {r.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Status">
                      <Select value={values.status} onChange={(e: SelectEv) => update({ status: e.target.value })} aria-label="Status">
                        <option value="">Any status</option>
                        {statusOpts.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Priority">
                      <Select value={values.priority} onChange={(e: SelectEv) => update({ priority: e.target.value })} aria-label="Priority">
                        <option value="">All priorities</option>
                        {priorityOpts.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Department">
                      <Select value={values.department} onChange={(e: SelectEv) => update({ department: e.target.value })} aria-label="Department">
                        <option value="">All departments</option>
                        {deptOpts.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Tracker">
                      <Select value={values.tracker} onChange={(e: SelectEv) => update({ tracker: e.target.value })} aria-label="Tracker type">
                        <option value="">Any tracker</option>
                        {TRACKER_TYPES.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Sort">
                      <Select value={sort} onChange={(e: SelectEv) => update({ sort: e.target.value })} aria-label="Sort">
                        {SORTS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Rows per page">
                      <Select value={String(limit)} onChange={(e: SelectEv) => setLimit(Number(e.target.value))} aria-label="Rows per page">
                        {[10, 25, 50, 100].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </Select>
                    </OptionRow>
                    <OptionRow label="Attachments">
                      <label className="flex h-9 items-center gap-2 text-[13px] text-ink-soft">
                        <Switch checked={!!values.att} onChange={(v: boolean) => update({ att: v ? '1' : '' })} label="Has attachments" />
                        Has attachment
                      </label>
                    </OptionRow>
                  </div>
                  <div className="mt-4 flex justify-end gap-2 border-t border-line pt-3">
                    {filtered ? (
                      <Button variant="ghost" size="sm" onClick={clearAll}>
                        Clear filters
                      </Button>
                    ) : null}
                    <Button size="sm" onClick={() => setOptions(false)}>
                      Done
                    </Button>
                  </div>
                </div>
              </>
            ) : null}
          </div>

          {/* folder switcher on small screens (the rail is hidden there) */}
          <Tabs className="lg:hidden" value={folder} onChange={goFolder} tabs={FOLDERS.map((f) => ({ value: f.value, label: f.label, count: f.value === 'inbox' ? list.data?.unread || undefined : undefined }))} />

          {chips.length ? (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              {chips.map((c) => (
                <span key={c.key} className="flex h-7 items-center gap-1 rounded-lg border border-line bg-paper pr-1 pl-2.5 text-[12px] text-ink-soft">
                  {c.label}
                  <button type="button" aria-label={`Remove ${c.label}`} onClick={c.clear} className="rounded-full p-0.5 text-muted hover:bg-sunken hover:text-ink">
                    <Icon name="x" size={12} />
                  </button>
                </span>
              ))}
              <button type="button" onClick={clearAll} className="px-1 text-[12px] font-medium text-brand-700 hover:underline">
                Clear all
              </button>
            </div>
          ) : null}

          <Card className="flex min-h-72 flex-1 flex-col overflow-hidden rounded-2xl">
            {/* action bar: select-all, refresh / selection actions, pager */}
            <div className="flex h-11 shrink-0 items-center gap-1 px-3">
              {canEdit || canDelete ? (
                <span className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-sunken">
                  <input
                    type="checkbox"
                    aria-label="Select all on this page"
                    checked={allSel}
                    ref={(el) => {
                      if (el) el.indeterminate = someSel
                    }}
                    onChange={toggleAll}
                  />
                </span>
              ) : null}
              {selected.length ? (
                <>
                  {canEdit && folder !== 'drafts' ? (
                    <>
                      {folder === 'archived' ? (
                        <IconBtn icon="inbox" label="Move to inbox" disabled={!!busy} onClick={() => bulk('unarchive')} />
                      ) : (
                        <IconBtn icon="folder" label="Archive" disabled={!!busy} onClick={() => bulk('archive')} />
                      )}
                    </>
                  ) : null}
                  {canDelete ? <IconBtn icon="trash" label={folder === 'drafts' ? 'Discard drafts' : 'Delete'} disabled={!!busy} onClick={() => setConfirmDelete([...selected])} /> : null}
                  {canEdit && folder !== 'drafts' ? (
                    <>
                      <span className="mx-1 h-5 w-px bg-line" />
                      <IconBtn icon="mail" label="Mark as read" disabled={!!busy} onClick={() => bulk('read')} />
                      <IconBtn icon="eye" label="Mark as unread" disabled={!!busy} onClick={() => bulk('unread')} />
                      <IconBtn icon="star" label={folder === 'starred' ? 'Unstar' : 'Star'} disabled={!!busy} onClick={() => bulk(folder === 'starred' ? 'unstar' : 'star')} />
                      <IconBtn icon="clock" label="Follow-up" disabled={!!busy} onClick={followUpSelected} />
                    </>
                  ) : null}
                  <span className="ml-2 text-[12px] text-muted">
                    {busy ? 'Working…' : `${selected.length} selected`}
                  </span>
                </>
              ) : (
                <IconBtn icon="refresh" label="Refresh" onClick={() => list.reload()} />
              )}
              <span className="ml-auto flex items-center gap-1 text-[12px] text-muted">
                {total ? (
                  <span className="px-2 tabular-nums">
                    <span className="text-ink-soft">
                      {from}–{to}
                    </span>{' '}
                    of {total}
                  </span>
                ) : null}
                <IconBtn icon="chevronLeft" label="Newer" disabled={page <= 1} onClick={() => update({ page: page - 1 })} />
                <IconBtn icon="chevronRight" label="Older" disabled={page >= pages} onClick={() => update({ page: page + 1 })} />
                <IconBtn
                  icon="list"
                  label={compact ? 'Show previews' : 'Compact rows'}
                  active={compact}
                  onClick={() => {
                    writeCompact(!compact)
                    setCompact(!compact)
                  }}
                />
              </span>
            </div>

            {/* category tabs (Gmail's Primary / Promotions row) */}
            <div role="tablist" className="flex shrink-0 overflow-x-auto border-b border-line">
              {CATEGORIES.map((c) => {
                const active = tab === c.value
                return (
                  <button
                    key={c.value || 'all'}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => update({ tab: c.value, unread: '' })}
                    className={`relative flex h-12 min-w-36 shrink-0 items-center gap-3 px-4 text-[13px] font-medium transition hover:bg-sunken ${active ? 'text-brand-700' : 'text-muted'}`}
                  >
                    <Icon name={c.icon} size={17} />
                    {c.label}
                    {c.count ? <span className="rounded-full bg-brand-600 px-1.5 text-[11px] leading-[18px] text-white tabular-nums">{c.count}</span> : null}
                    {active ? <span className="absolute inset-x-2 bottom-0 h-[3px] rounded-t bg-brand-600" /> : null}
                  </button>
                )
              })}
            </div>
            {tab === 'assigned' || tab === 'mentions' ? (
              <p className="shrink-0 border-b border-line px-4 py-1 text-[11px] text-muted">
                {tab === 'assigned' ? 'Mail where you are in To, or that was assigned to you.' : 'Mail that mentions you as @first-name or by your full name.'}
              </p>
            ) : null}

            {list.error && !list.data ? (
              <ErrorState message={list.error} onRetry={list.reload} />
            ) : list.loading && !list.data ? (
              <div className="min-h-0 flex-1 overflow-hidden" aria-busy>
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="flex h-10 items-center gap-4 border-b border-line px-4">
                    <Skeleton className="h-3 w-4" />
                    <Skeleton className="h-3 w-36" />
                    <Skeleton className="h-3 flex-1" />
                    <Skeleton className="h-3 w-14" />
                  </div>
                ))}
              </div>
            ) : pageRows.length === 0 ? (
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <EmptyState
                  icon={filtered ? 'search' : 'inbox'}
                  title={filtered ? 'No matching mail' : `Nothing in ${folderLabel.toLowerCase()}`}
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
              </div>
            ) : (
              <ul className={`scrollbar-thin min-h-0 flex-1 overflow-y-auto ${list.loading ? 'opacity-60' : ''}`} aria-label={`${folderLabel} messages`}>
                {pageRows.map((m) => {
                  const unread = !m.read && !outgoing
                  const sel = selected.includes(m.mailId)
                  const link = linkOf(m)
                  const isDraft = m.folder === 'drafts'
                  return (
                    <li
                      key={m.mailId}
                      onClick={() => openMail(m)}
                      className={`group relative flex h-10 cursor-pointer items-center gap-1 border-b border-line pr-3 pl-2 text-[13px] hover:z-10 hover:shadow-[inset_1px_0_0_var(--color-line),inset_-1px_0_0_var(--color-line),0_1px_3px_rgba(15,23,42,0.18)] ${
                        sel ? 'bg-brand-50' : unread ? 'bg-paper' : 'bg-sunken/60'
                      }`}
                    >
                      {canEdit || canDelete ? (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" aria-label={`Select ${m.subject || 'message'}`} checked={sel} onChange={() => toggleOne(m.mailId)} />
                        </span>
                      ) : null}
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center">
                        {isDraft ? null : (
                          <button
                            type="button"
                            aria-label={m.starred ? 'Unstar' : 'Star'}
                            disabled={!canStar}
                            title={canStar ? (m.starred ? 'Starred' : 'Not starred') : 'Your role cannot change stars (needs Email edit)'}
                            className={`rounded-full p-1 ${m.starred ? 'text-warning-500' : 'text-subtle hover:text-ink-soft'} disabled:cursor-not-allowed disabled:opacity-50`}
                            onClick={(e) => {
                              e.stopPropagation()
                              if (canStar) void star(m)
                            }}
                          >
                            <Icon name="star" size={16} className={m.starred ? 'fill-current' : ''} />
                          </button>
                        )}
                      </span>
                      <span className={`w-28 shrink-0 truncate pr-3 sm:w-44 ${unread ? 'font-bold text-ink' : 'text-ink-soft'}`}>
                        {isDraft ? (
                          <span className="text-danger-600">Draft</span>
                        ) : outgoing ? (
                          `To: ${m.to.join(', ') || '(no recipient)'}`
                        ) : (
                          m.fromName || m.fromEmail
                        )}
                      </span>
                      <span className="flex min-w-0 flex-1 items-center gap-2">
                        {m.priority !== 'Normal' ? <Badge className="hidden shrink-0 md:inline-flex" tone={MAIL_PRIORITY_TONE[m.priority]}>{m.priority}</Badge> : null}
                        {m.folder === 'inbox' && !compact ? <Badge className="hidden shrink-0 md:inline-flex" tone={MAIL_STATUS_TONE[m.status]}>{m.status}</Badge> : null}
                        {isFollowUp(m) ? <Icon name="clock" size={13} className="shrink-0 text-warning-600" aria-label="Follow-up" /> : null}
                        <span className="min-w-0 truncate">
                          <span className={unread ? 'font-bold text-ink' : 'text-ink'}>{m.subject || '(no subject)'}</span>
                          {compact ? null : <span className="text-muted"> - {snippet(m.body, 140)}</span>}
                        </span>
                      </span>
                      <span className="ml-2 hidden shrink-0 items-center gap-1.5 xl:flex">
                        {link?.refId ? (
                          <Link
                            to={caseHref(link.refId)}
                            onClick={(e) => e.stopPropagation()}
                            className="rounded border border-line bg-paper px-1.5 text-[11px] leading-[18px] text-brand-700 tabular-nums hover:underline"
                          >
                            {link.refId}
                          </Link>
                        ) : null}
                        {m.department && !compact ? <span className="rounded bg-sunken px-1.5 text-[11px] leading-[18px] text-muted">{m.department}</span> : null}
                        {m.attachments?.length ? <Icon name="file" size={14} className="text-muted" aria-label={`${m.attachments.length} attachments`} /> : null}
                      </span>
                      {/* date, replaced by quick actions on hover (as in Gmail) */}
                      <span className={`w-20 shrink-0 text-right text-[12px] tabular-nums ${unread ? 'font-bold text-ink' : 'text-muted'} ${canEdit || canDelete ? 'group-hover:hidden' : ''}`}>
                        {shortDate(folder === 'scheduled' && m.scheduledAt ? m.scheduledAt : m.at)}
                      </span>
                      {canEdit || canDelete ? (
                        <span className="hidden w-auto shrink-0 items-center justify-end group-hover:flex" onClick={(e) => e.stopPropagation()}>
                          {canEdit && !isDraft ? (
                            m.archived || folder === 'archived' ? (
                              <IconBtn icon="inbox" label="Move to inbox" disabled={!!busy} onClick={() => bulk('unarchive', [m.mailId])} />
                            ) : (
                              <IconBtn icon="folder" label="Archive" disabled={!!busy} onClick={() => bulk('archive', [m.mailId])} />
                            )
                          ) : null}
                          {canDelete ? <IconBtn icon="trash" label={isDraft ? 'Discard' : 'Delete'} disabled={!!busy} onClick={() => setConfirmDelete([m.mailId])} /> : null}
                          {canEdit && !isDraft && !outgoing ? (
                            <IconBtn icon={m.read ? 'mail' : 'eye'} label={m.read ? 'Mark as unread' : 'Mark as read'} disabled={!!busy} onClick={() => bulk(m.read ? 'unread' : 'read', [m.mailId])} />
                          ) : null}
                        </span>
                      ) : null}
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => bulk('delete', confirmDelete ?? [])}
        title={
          folder === 'drafts'
            ? `Discard ${confirmDelete?.length ?? 0} draft${confirmDelete?.length === 1 ? '' : 's'}?`
            : `Delete ${confirmDelete?.length ?? 0} message${confirmDelete?.length === 1 ? '' : 's'}?`
        }
        description={folder === 'drafts' ? 'Discarded drafts cannot be recovered.' : 'Messages move to trash and leave your mailbox.'}
        confirmLabel={folder === 'drafts' ? 'Discard' : 'Delete'}
        tone="danger"
        busy={busy === 'delete'}
      />
    </div>
  )
}

const FOLDER_ICON: Record<Folder, string> = { inbox: 'inbox', starred: 'star', sent: 'send', scheduled: 'clock', drafts: 'file', archived: 'folder' }

/** Gmail list date: time today, "27 Nov" this year, dd/mm/yy before that (IST). */
function shortDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const day = (x: Date) => x.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  const now = new Date()
  if (day(d) === day(now)) return d.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })
  if (day(d).slice(0, 4) === day(now).slice(0, 4)) return d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' })
  return d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: '2-digit' })
}

/** Round icon button with a tooltip (Gmail toolbar / row actions). */
function IconBtn({ icon, label, onClick, disabled, active }: { icon: string; label: string; onClick: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? 'bg-brand-100 text-brand-800' : 'text-ink-soft hover:bg-sunken hover:text-ink'
      }`}
    >
      <Icon name={icon} size={16} />
    </button>
  )
}

function OptionRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid grid-cols-[7rem_1fr] items-center gap-3 text-[13px] text-ink-soft">
      <span>{label}</span>
      {children}
    </label>
  )
}
