import { useMemo, useState } from 'react'
import { apiEnabled, del, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import {
  AUDIENCE_OPTIONS,
  DEPARTMENTS_LIST,
  DESIGNATIONS_LIST,
  ORG_UNITS_LIST,
  createPushNotification,
  deletePushNotification,
  pushLoader,
  toggleNotificationStatus,
  usePushNotifications,
  type PushNotification,
} from '@/data/pushNotifications'
import { Alert, Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { useMasterOptions } from '~/lib/masters'
import { errMsg, istToday, type InputEv, type SelectEv, type TextEv } from '../lib'

// Push notifications (/governance/push-notifications, alias /push-notifications): campaigns shown on users' dashboards
// for a date window. With a backend: GET /broadcasts/push, POST /broadcasts/push (create; sent at once when active),
// POST /broadcasts/push/:id/toggle (activate / deactivate) and DELETE /broadcasts/push/:id, each awaited before the
// success message. Without a backend: the current app's local store. Search and filters are kept in the URL.

const STATUS_TONE: Record<string, string> = { Active: 'success', Scheduled: 'violet', Expired: 'neutral', Draft: 'neutral' }
const PRIORITY_TONE: Record<string, string> = { Critical: 'danger', High: 'warning', Normal: 'info' }
const FILTERS = ['q', 'status', 'audience'] as const

export default function PushNotifications() {
  const toast = useToast()
  const allow = useCanIn('Broadcast')
  const rows = usePushNotifications()
  const load = pushLoader.use()
  const { values, page, update } = useUrlFilters(FILTERS)
  const audienceOpts = useMasterOptions('pushAudiences', { fallback: AUDIENCE_OPTIONS }).options
  const [limit, setLimit] = usePageSize(25)
  const [creating, setCreating] = useState(false)
  const [viewing, setViewing] = useState<PushNotification | null>(null)
  const [deleting, setDeleting] = useState<PushNotification | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const count = (s: string) => rows.filter((n) => n.status === s).length
  const filtered = useMemo(() => {
    const q = values.q.trim().toLowerCase()
    return rows.filter(
      (n) =>
        (!values.status || n.status === values.status) &&
        (!values.audience || n.audience === values.audience) &&
        (!q || [n.title, n.campaignName, n.description, n.id].some((x) => x.toLowerCase().includes(q))),
    )
  }, [rows, values.q, values.status, values.audience])

  const toggle = async (n: PushNotification) => {
    setBusy(n.id)
    try {
      if (apiEnabled) {
        await post(`/broadcasts/push/${encodeURIComponent(n.id)}/toggle`)
        await pushLoader.reload()
      } else toggleNotificationStatus(n.id)
      toast.success(n.status === 'Active' ? 'Notification deactivated' : 'Notification activated')
    } catch (e) {
      toast.error(errMsg(e, 'Could not change push notification'))
    } finally {
      setBusy(null)
    }
  }
  const remove = async () => {
    const n = deleting
    if (!n) return
    setBusy(n.id)
    try {
      if (apiEnabled) {
        await del(`/broadcasts/push/${encodeURIComponent(n.id)}`)
        await pushLoader.reload()
      } else deletePushNotification(n.id)
      toast.info(`Push notification "${n.campaignName}" deleted`)
      setDeleting(null)
    } catch (e) {
      toast.error(errMsg(e, 'Could not delete push notification'))
    } finally {
      setBusy(null)
    }
  }

  const columns = [
    { key: 'sn', header: 'S.N.', className: 'w-10 text-muted tabular-nums', cell: (n: PushNotification) => filtered.indexOf(n) + 1 },
    {
      key: 'campaign',
      header: 'Campaign & Title',
      cell: (n: PushNotification) => (
        <div className="min-w-0">
          <div className="font-mono text-caption whitespace-nowrap text-brand-700">{n.id}</div>
          <div className="max-w-[240px] truncate font-medium text-ink" title={n.campaignName}>{n.campaignName}</div>
          <div className="max-w-[240px] truncate text-label text-muted" title={n.title}>{n.title}</div>
        </div>
      ),
    },
    { key: 'desc', header: 'Description', cell: (n: PushNotification) => <div className="max-w-[280px] truncate text-label text-ink-soft" title={n.description}>{n.description}</div> },
    {
      key: 'audience',
      header: 'Target Audience & Org Units',
      cell: (n: PushNotification) => (
        <div>
          <span className="whitespace-nowrap"><Badge tone="indigo">{n.audience}</Badge></span>
          <div className="mt-1 max-w-[240px] truncate text-caption text-muted" title={n.organizationUnits.join(', ')}>{n.organizationUnits.join(', ')}</div>
        </div>
      ),
    },
    {
      key: 'window',
      header: 'Broadcast Schedule',
      cell: (n: PushNotification) => (
        <span className="text-label whitespace-nowrap tabular-nums">
          {n.fromDate} → {n.toDate}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (n: PushNotification) => (
        <div className="flex items-center gap-1 whitespace-nowrap">
          <Badge tone={STATUS_TONE[n.status] ?? 'neutral'} dot>
            {n.status}
          </Badge>
          {n.priority ? <Badge tone={PRIORITY_TONE[n.priority] ?? 'neutral'}>{n.priority}</Badge> : null}
        </div>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      cell: (n: PushNotification) => (
        <div className="flex justify-end gap-1 whitespace-nowrap">
          <Button size="sm" variant="ghost" icon="eye" onClick={() => setViewing(n)} aria-label="Preview" title="Preview" />
          {allow('Edit') ? (
            <>
              <Button size="sm" variant="secondary" icon="power" loading={busy === n.id} onClick={() => void toggle(n)} title={n.status === 'Active' ? 'Deactivate' : 'Activate'}>
                {n.status === 'Active' ? 'Deactivate' : 'Activate'}
              </Button>
              <Button size="sm" variant="ghost" icon="trash" onClick={() => setDeleting(n)} aria-label="Delete" title="Delete campaign" />
            </>
          ) : null}
        </div>
      ),
    },
  ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Push notifications"
        breadcrumbs={[{ label: 'Governance', to: '/governance' }]}
        meta={
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Badge>{rows.length} campaigns</Badge>
            <span title="Showing on dashboards now"><Badge tone="success">{count('Active')} active</Badge></span>
            <span title="Start automatically on their date"><Badge tone="info">{count('Scheduled')} scheduled</Badge></span>
            <span title="Past their window or deactivated"><Badge>{count('Expired')} expired</Badge></span>
          </span>
        }
        singleLine
        actions={
          allow('Create') ? (
            <Button size="sm" icon="plus" onClick={() => setCreating(true)}>
              Create push notification
            </Button>
          ) : null
        }
      />
      {apiEnabled && load.error && load.loaded ? (
        <Alert className="mb-2 shrink-0" action={<Button variant="ghost" size="sm" icon="refresh" onClick={() => pushLoader.reload()}>Retry</Button>}>
          Could not refresh from the server: {load.error}
        </Alert>
      ) : null}
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center gap-2 overflow-x-auto border-b border-line px-3 py-2">
          <Select className="w-52! shrink-0" value={values.status} onChange={(e: SelectEv) => update({ status: e.target.value })} aria-label="Status">
            <option value="">All statuses ({rows.length})</option>
            <option value="Active">Active (broadcasting) ({count('Active')})</option>
            <option value="Scheduled">Scheduled ({count('Scheduled')})</option>
            <option value="Expired">Expired ({count('Expired')})</option>
          </Select>
          <SearchInput className="min-w-44 flex-1" value={values.q} onChange={(q: string) => update({ q }, { replace: true })} placeholder="Search campaign, title, keywords" />
          <Select className="w-60! shrink-0" value={values.audience} onChange={(e: SelectEv) => update({ audience: e.target.value })} aria-label="Target Audience">
            <option value="">All Audiences</option>
            {audienceOpts.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
          {values.q || values.status || values.audience ? (
            <Button size="sm" variant="ghost" onClick={() => update({ q: '', status: '', audience: '' })}>
              Clear
            </Button>
          ) : null}
          <span className="shrink-0 whitespace-nowrap text-label text-muted">Active ones show on the dashboard</span>
        </div>
        {apiEnabled && load.error && !load.loaded ? (
          <ErrorState message={load.error} onRetry={() => pushLoader.reload()} />
        ) : (
          <DataTable
            columns={columns}
            rows={filtered.slice((page - 1) * limit, page * limit)}
            rowKey={(n: PushNotification) => n.id}
            loading={apiEnabled && !load.loaded}
            onRowClick={(n: PushNotification) => setViewing(n)}
            minWidth={980}
            empty={
              <EmptyState
                icon="bell"
                title="No push notifications found"
                description={rows.length ? 'Nothing matches these filters.' : 'Create a push notification to show an announcement on dashboards.'}
              />
            }
          />
        )}
        {filtered.length ? <Pagination page={page} limit={limit} total={filtered.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
      </Card>

      {creating ? <CreateDialog onClose={() => setCreating(false)} /> : null}

      <Modal
        open={!!viewing}
        onClose={() => setViewing(null)}
        size="lg"
        title={viewing ? `Notification ${viewing.id}` : ''}
        footer={
          <Button variant="secondary" onClick={() => setViewing(null)}>
            Close preview
          </Button>
        }
      >
        {viewing ? (
          <div className="space-y-3">
            <p className="text-caption font-semibold tracking-wide text-muted uppercase">Preview (as shown on the dashboard)</p>
            <div className="rounded-lg border border-brand-100 bg-brand-50/60 p-3">
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-body font-semibold text-ink">{viewing.title}</h4>
                <Badge tone={STATUS_TONE[viewing.status] ?? 'neutral'}>{viewing.status}</Badge>
              </div>
              <p className="mt-1 text-label leading-relaxed whitespace-pre-wrap text-ink-soft">{viewing.description}</p>
              <p className="mt-2 text-caption text-muted">
                Campaign: {viewing.campaignName} · Audience: {viewing.audience} · Valid: {viewing.fromDate} to {viewing.toDate}
              </p>
            </div>
            <dl className="space-y-1 rounded-lg border border-line bg-sunken/60 p-3 text-label">
              <div>
                <dt className="inline font-semibold">Organization unit(s): </dt>
                <dd className="inline">{viewing.organizationUnits.join(', ')}</dd>
              </div>
              <div>
                <dt className="inline font-semibold">Department(s): </dt>
                <dd className="inline">{viewing.departments.join(', ')}</dd>
              </div>
              <div>
                <dt className="inline font-semibold">Designation(s): </dt>
                <dd className="inline">{viewing.designations.join(', ')}</dd>
              </div>
              {viewing.priority ? (
                <div>
                  <dt className="inline font-semibold">Priority: </dt>
                  <dd className="inline">{viewing.priority}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!deleting}
        title="Delete campaign?"
        description={deleting ? `"${deleting.campaignName}" will be removed from dashboards and this list.` : ''}
        confirmLabel="Delete"
        busy={!!deleting && busy === deleting.id}
        onConfirm={() => void remove()}
        onClose={() => setDeleting(null)}
      />
    </div>
  )
}

/** Create form (fields reset each time the dialog opens, because it mounts fresh). */
function CreateDialog({ onClose }: { onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ campaignName: '', title: '', description: '', orgUnit: '', department: '', designation: '', audience: '', fromDate: istToday(), toDate: '' })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const append = (s: string) => setF((x) => ({ ...x, description: `${x.description}${s}` }))
  const [link, setLink] = useState('')
  // admin-editable masters ('All …' entries are the "everyone" sentinels, offered as the empty option)
  const real = (o: { value: string }) => !o.value.startsWith('All ')
  const deptOpts = useMasterOptions('departments', { fallback: DEPARTMENTS_LIST }).options.filter(real)
  const desigOpts = useMasterOptions('designations', { fallback: DESIGNATIONS_LIST }).options.filter(real)
  const audOpts = useMasterOptions('pushAudiences', { fallback: AUDIENCE_OPTIONS }).options.filter(real)

  const submit = async () => {
    if (!f.campaignName.trim()) return setError('Campaign name is required')
    if (!f.title.trim()) return setError('Notification title is required')
    if (!f.description.trim()) return setError('Notification description is required')
    if (!f.fromDate || !f.toDate) return setError('Specify both the from and to dates')
    if (f.toDate < f.fromDate) return setError('The to date cannot be before the from date')
    if (apiEnabled && (f.campaignName.trim().length < 3 || f.title.trim().length < 3 || f.description.trim().length < 3)) return setError('Name, title and description need at least 3 characters')
    const data = {
      campaignName: f.campaignName.trim(),
      title: f.title.trim(),
      description: f.description.trim(),
      organizationUnits: f.orgUnit ? [f.orgUnit] : ['All Organization Units'],
      departments: f.department ? [f.department] : ['All Departments'],
      designations: f.designation ? [f.designation] : ['All Designations'],
      audience: f.audience || 'All Active Users (System-wide)',
      fromDate: f.fromDate,
      toDate: f.toDate,
    }
    setSaving(true)
    setError(null)
    try {
      if (apiEnabled) {
        await post('/broadcasts/push', { ...data, priority: 'High' })
        await pushLoader.reload()
      } else createPushNotification(data)
      toast.success(`Campaign "${data.campaignName}" created`)
      onClose()
    } catch (e) {
      setError(errMsg(e, 'Could not create push notification'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      size="xl"
      title="Create push notification"
      onClose={onClose}
      dismissible={!saving}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button loading={saving} onClick={() => void submit()}>
            Submit
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {error ? <Alert className="sm:col-span-2">{error}</Alert> : null}
        <Field label="Campaign name" required htmlFor="pn-campaign">
          <Input id="pn-campaign" value={f.campaignName} maxLength={120} onChange={(e: InputEv) => set('campaignName', e.target.value)} />
        </Field>
        <Field label="Notification title" required htmlFor="pn-title">
          <Input id="pn-title" value={f.title} maxLength={120} onChange={(e: InputEv) => set('title', e.target.value)} />
        </Field>
        <Field label="Notification description" required htmlFor="pn-desc" className="sm:col-span-2">
          <div className="mb-1 flex flex-wrap items-center gap-1">
            <Input className="w-56!" placeholder="Link URL" value={link} onChange={(e: InputEv) => setLink(e.target.value)} aria-label="Link URL" />
            <Button
              size="sm"
              variant="secondary"
              icon="externalLink"
              disabled={!link.trim()}
              onClick={() => {
                append(` [link](${link.trim()})`)
                setLink('')
              }}
            >
              Insert link
            </Button>
            <Button size="sm" variant="ghost" icon="list" onClick={() => append('\n• ')}>
              Bullet
            </Button>
            <Button size="sm" variant="ghost" icon="listChecks" onClick={() => append('\n1. ')}>
              Numbered
            </Button>
          </div>
          <Textarea id="pn-desc" rows={4} maxLength={1000} placeholder="Type your notification here…" value={f.description} onChange={(e: TextEv) => set('description', e.target.value)} />
        </Field>
        <Field label="Organization unit(s)" htmlFor="pn-org">
          <Select id="pn-org" value={f.orgUnit} onChange={(e: SelectEv) => set('orgUnit', e.target.value)}>
            <option value="">All organization units</option>
            {ORG_UNITS_LIST.filter((u) => !u.startsWith('All ')).map((u) => (
              <option key={u} value={u}>
                {u}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Department(s)" htmlFor="pn-dept">
          <Select id="pn-dept" value={f.department} onChange={(e: SelectEv) => set('department', e.target.value)}>
            <option value="">All departments</option>
            {deptOpts.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Designation(s)" htmlFor="pn-desig">
          <Select id="pn-desig" value={f.designation} onChange={(e: SelectEv) => set('designation', e.target.value)}>
            <option value="">All designations</option>
            {desigOpts.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Audience" htmlFor="pn-aud">
          <Select id="pn-aud" value={f.audience} onChange={(e: SelectEv) => set('audience', e.target.value)}>
            <option value="">All active users (system-wide)</option>
            {audOpts.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="From date" required htmlFor="pn-from">
          <Input id="pn-from" type="date" value={f.fromDate} onChange={(e: InputEv) => set('fromDate', e.target.value)} />
        </Field>
        <Field label="To date" required htmlFor="pn-to">
          <Input id="pn-to" type="date" min={f.fromDate || undefined} value={f.toDate} onChange={(e: InputEv) => set('toDate', e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}
