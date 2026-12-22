// Site record › History: one timeline for the site (Master Data changes, project events, installation history and
// workflow events) and the mapping histories. Replaces Site Profile › History and the project Activity history page.
// 21.12.2026 (client): the "Tasks and emails" view was removed; tasks and mails are in Workflow tasks and the Email log.
import { accessCan } from '@/lib/access'
import { useEffect, useMemo, useState } from 'react'
import { useMasterAudit, useCategories, type MasterAudit, type Site } from '@/data/network'
import { projectAudit, useProjects } from '@/data/projects'
import { refreshInstall, useSiteInstallations } from '@/data/siteInstallation'
import { useWorkflow } from '@/data/workflow'
import { apiEnabled, get } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { maskAccount } from '@/lib/mask'
import { downloadCsv } from '@/lib/export'
import { canSeeAccountNo, catName } from './masterdata/sites/siteData'
import { Badge, Button, DataTable, EmptyState, Select } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { dDate, dTime, uniq } from './lib'
import { Panel } from '@/ds/Panel'

type Act = { id: string; at: string; by: string; source: string; action: string; before?: string; after?: string; detail?: string }
type ApiAudit = {
  _id: string
  at: string
  actor?: { name?: string }
  entity: string
  ref: string
  action: string
  detail?: string
  diff?: { path: string; before?: unknown; after?: unknown }[]
}
const str = (v: unknown) => (v === undefined ? undefined : typeof v === 'string' ? v : JSON.stringify(v))

export function ActivityTab({ site, master, view, onView }: { site: Site; master: boolean; view: string; onView: (v: string) => void }) {
  const role = useRole()
  const admin = accessCan('identity.audit', 'View', role === 'Super Admin' || role === 'Admin', role) // /audit reader
  const ps = useProjects()
  const inst = useSiteInstallations()
  const wf = useWorkflow()
  const store = useMasterAudit()
  const toast = useToast()
  const siteId = site.siteId

  // Master Data changes: the audit API is limited to Super Admin / Admin; other roles see what the shared store holds.
  const remote = useApi<(MasterAudit & { detail?: string })[] | null>(
    () =>
      master && admin && apiEnabled
        ? get<{ items: ApiAudit[] }>('/audit', { category: 'data', entity: 'Site', ref: siteId, limit: 200, sort: '-at' }).then((r) =>
            r.items.map((a) => {
              // Every changed field, not only the first one; field names shown when more than one changed.
              const many = (a.diff?.length ?? 0) > 1
              const side = (k: 'before' | 'after') =>
                (a.diff ?? [])
                  .map((d) => (str(d[k]) === undefined ? '' : many ? `${d.path}: ${str(d[k])}` : (str(d[k]) as string)))
                  .filter(Boolean)
                  .join('; ') || undefined
              return {
                id: a._id,
                at: a.at,
                by: a.actor?.name ?? 'System',
                entity: 'Site',
                ref: a.ref,
                action: a.action,
                before: side('before'),
                after: side('after'),
                detail: a.detail,
              }
            }),
          )
        : Promise.resolve(null),
    [siteId, master, admin],
  )
  const masterRows = useMemo<(MasterAudit & { detail?: string })[]>(
    () => remote.data ?? store.filter((a) => a.entity === 'Site' && a.ref === siteId),
    [remote.data, store, siteId],
  )

  const insts = useMemo(() => inst.records.filter((r) => r.siteId === siteId), [inst.records, siteId])
  const instIds = useMemo(() => new Set(insts.map((r) => r.id)), [insts])
  const instKey = insts.map((r) => r.id).join(',')
  useEffect(() => {
    instKey
      .split(',')
      .filter(Boolean)
      .forEach((id) => refreshInstall(id).catch(() => undefined))
  }, [instKey])

  const activity = useMemo<Act[]>(() => {
    const a: Act[] = [
      // Master Data changes are shown to every role that can open the record (as in the current app).
      ...masterRows.map((m) => ({
        id: `m-${m.id}`,
        at: m.at,
        by: m.by,
        source: 'Site record',
        action: m.action,
        before: m.before,
        after: m.after,
        detail: m.detail,
      })),
      ...projectAudit(ps, siteId).map((e) => ({
        id: `p-${e.id}`,
        at: e.at,
        by: e.by,
        source: 'Project',
        action: e.action,
        detail: e.detail,
      })),
      ...insts.flatMap((r) =>
        r.history.map((h) => ({
          id: `i-${h.id}`,
          at: h.at,
          by: `${h.by} (${h.role})`,
          source: `Installation ${r.id}`,
          action: h.action,
          detail: h.detail,
        })),
      ),
      ...wf.audit
        .filter((x) => instIds.has(x.ref))
        .map((x) => ({ id: `w-${x.id}`, at: x.at, by: x.by, source: 'Workflow', action: x.action, detail: x.detail })),
    ]
    return a.sort((x, y) => y.at.localeCompare(x.at))
  }, [masterRows, ps, siteId, insts, wf.audit, instIds])

  const [q, setQ] = useState('')
  const [source, setSource] = useState('')
  const [action, setAction] = useState('')
  const actions = useMemo(() => uniq(activity.map((a) => a.action)), [activity])
  const sources = useMemo(() => uniq(activity.map((a) => a.source)), [activity])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return activity.filter(
      (a) =>
        (!source || a.source === source) &&
        (!action || a.action === action) &&
        (!s || `${a.action} ${a.by} ${a.before ?? ''} ${a.after ?? ''} ${a.detail ?? ''}`.toLowerCase().includes(s)),
    )
  }, [activity, q, source, action])
  const download = () => {
    if (!rows.length) return toast.info('No history to download')
    downloadCsv(
      `site-history-${siteId}`,
      ['Date & Time', 'By', 'Action', 'Before', 'After', 'Source', 'Detail'],
      rows.map((a) => [dTime(a.at), a.by, a.action, a.before ?? '', a.after ?? '', a.source, a.detail ?? '']),
    )
  }

  const tabs = [
    { value: 'activity', label: 'Activity', count: activity.length },
    ...(master ? [{ value: 'mapping', label: 'Mapping history' }] : []),
  ]
  const current = tabs.some((t) => t.value === view) ? view : 'activity'

  return (
    <div className="space-y-4">
      {tabs.length > 1 ? <Tabs chips className="!mb-0" value={current} onChange={onView} tabs={tabs} /> : null}
      {current === 'activity' ? (
        <Panel
          flush
          title="Activity"
          icon="history"
          description="Edits, approvals, rejections and workflow events, kept regardless of the current status"
        >
          <ListBar
            count={rows.length}
            noun={['entry', 'entries']}
            search={{ value: q, onChange: setQ, placeholder: 'Search action, user, value', label: 'Search history' }}
          >
            <FiltersButton
              count={[source, action].filter(Boolean).length}
              onReset={() => {
                setSource('')
                setAction('')
              }}
            >
              <FilterField label="Source">
                <Select value={source} onChange={(e: { target: { value: string } }) => setSource(e.target.value)} aria-label="Source">
                  <option value="">Any source</option>
                  {sources.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
              </FilterField>
              <FilterField label="Action">
                <Select value={action} onChange={(e: { target: { value: string } }) => setAction(e.target.value)} aria-label="Action">
                  <option value="">All actions</option>
                  {actions.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
              </FilterField>
            </FiltersButton>
            <Button size="sm" variant="secondary" icon="download" onClick={download}>
              Export CSV
            </Button>
          </ListBar>
          <DataTable
            loading={remote.loading && !activity.length}
            rows={rows}
            rowKey={(a: Act) => a.id}
            minWidth={900}
            empty={
              <EmptyState
                icon="history"
                title={activity.length ? 'No entries match the search' : 'No changes recorded for this site yet'}
              />
            }
            columns={[
              { key: 'at', header: 'When', cell: (a: Act) => <span className="whitespace-nowrap text-muted">{dTime(a.at)}</span> },
              {
                key: 'src',
                header: 'Source',
                cell: (a: Act) => (
                  <Badge
                    tone={
                      a.source === 'Site record' ? 'brand' : a.source === 'Project' ? 'violet' : a.source === 'Workflow' ? 'teal' : 'sky'
                    }
                  >
                    {a.source}
                  </Badge>
                ),
              },
              { key: 'act', header: 'Action', cell: (a: Act) => <span className="font-medium text-ink">{a.action}</span> },
              {
                key: 'det',
                header: 'Detail',
                cell: (a: Act) => (
                  <span className="block max-w-[32rem] text-ink-soft">
                    {a.before || a.after ? (
                      <span className="block">
                        {a.before || '—'} <span className="text-muted">→</span> {a.after || '—'}
                      </span>
                    ) : null}
                    {a.detail ? <span className={a.before || a.after ? 'block text-label text-muted' : 'block'}>{a.detail}</span> : null}
                    {!a.before && !a.after && !a.detail ? '—' : null}
                  </span>
                ),
              },
              { key: 'by', header: 'By', cell: (a: Act) => <span className="whitespace-nowrap">{a.by}</span> },
            ]}
          />
        </Panel>
      ) : (
        <MappingHistory site={site} />
      )}
    </div>
  )
}

function MappingHistory({ site }: { site: Site }) {
  const cats = useCategories()
  const role = useRole()
  const show = canSeeAccountNo(role)
  type A = Site['accountHistory'][number]
  type E = Site['engineerHistory'][number]
  type M = Site['managerHistory'][number]
  return (
    <>
      <Panel flush title="Accounts" icon="landmark">
        <DataTable
          rows={site.accountHistory}
          rowKey={(h: A) => `a${site.accountHistory.indexOf(h)}`}
          minWidth={760}
          empty={<p className="px-4 py-3 text-body text-muted">No account changes.</p>}
          columns={[
            { key: 't', header: 'Account type', cell: (h: A) => catName(cats, 'settlementTypes', h.type) },
            { key: 'b', header: 'Bank', cell: (h: A) => h.bank },
            {
              key: 'n',
              header: 'Account no.',
              cell: (h: A) => <span className="tabular-nums">{show ? h.accountNo : maskAccount(h.accountNo)}</span>,
            },
            { key: 'm', header: 'Mapped on', cell: (h: A) => dDate(h.mappedOn) },
            { key: 'r', header: 'Replaced on', cell: (h: A) => dDate(h.replacedOn) },
            { key: 'by', header: 'Replaced by', cell: (h: A) => h.replacedBy },
          ]}
        />
      </Panel>
      <Panel flush title="Engineers" icon="wrench">
        <DataTable
          rows={site.engineerHistory}
          rowKey={(h: E) => `e${site.engineerHistory.indexOf(h)}`}
          minWidth={600}
          empty={<p className="px-4 py-3 text-body text-muted">No engineer changes.</p>}
          columns={[
            { key: 'n', header: 'Engineer', cell: (h: E) => h.name },
            { key: 't', header: 'Type', cell: (h: E) => h.type },
            { key: 'a', header: 'Assigned on', cell: (h: E) => dDate(h.assignedOn) },
            { key: 'r', header: 'Removed on', cell: (h: E) => dDate(h.removedOn) },
          ]}
        />
      </Panel>
      <Panel flush title="Managers / RM" icon="user">
        <DataTable
          rows={site.managerHistory}
          rowKey={(h: M) => `m${site.managerHistory.indexOf(h)}`}
          minWidth={600}
          empty={<p className="px-4 py-3 text-body text-muted">No manager changes.</p>}
          columns={[
            { key: 'n', header: 'Manager / RM', cell: (h: M) => h.name },
            { key: 'c', header: 'Emp code', cell: (h: M) => h.empCode },
            { key: 'm', header: 'Mapped on', cell: (h: M) => dDate(h.mappedOn) },
            { key: 'r', header: 'Removed on', cell: (h: M) => dDate(h.removedOn) },
          ]}
        />
      </Panel>
    </>
  )
}
