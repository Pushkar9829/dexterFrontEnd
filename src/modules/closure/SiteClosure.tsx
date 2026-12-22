// Site Closure & FNF Settlement (`/projects/site-closure`, client spec "Final Draft for Web CRM – 14.11.2026").
// Three tabs: 1. Under Closure Site Status · 2. FR Return Cheque Record (after site closed) · 3. FNF Closure Site.
// Each tab: search, filters, export. "Initiate closure" (ATM / Site ID search → site + franchise details auto) opens the
// closure; a row opens its one-page Closure History (cheques, dak, SD, deductions, FNF, approval, timeline).
// Rights: Franchise Edit initiates / returns cheques, Finance Edit does the FNF, Admin / Super Admin approve (server-enforced).
import { MasterSelect } from '@/lib/MasterSelect'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { downloadAuthed } from '@/data/docsApi'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  DataTable,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  StatCard,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { Tabs } from '@/ds/kit'
import { ListBar } from '@/ds/ListBar'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { useRights } from '@/modules/franchise/shared'
import { NoAccess, onSelect, todayIso } from '@/modules/operations/shared'
import { BASE, ddmmyyyy, inr, type ChequeReturn, type Closure, type Meta, type Page } from './lib'

const TABS = [
  { key: 'under', label: 'Under Closure Site Status' },
  { key: 'cheques', label: 'FR Return Cheque Record' },
  { key: 'fnf', label: 'FNF Closure Site' },
] as const
type Summary = { byStatus: Record<string, number>; pendingApproval: number; chequesInTransit: number }
type ReturnRow = ChequeReturn & {
  closureId: string
  closureStatus: string
  siteId: string
  atmId: string
  frId: string
  franchiseName: string
  closureDate: string
}

export default function SiteClosurePage() {
  const fr = useRights('Franchise')
  const fin = useRights('Finance')
  if (!(fr('View') || fin('View'))) return <NoAccess what="Site Closure & FNF" />
  if (!apiEnabled)
    return (
      <>
        <PageHeader title="Site Closure & FNF Settlement" />
        <Alert tone="info">Site closures are kept on the server. Connect the backend (VITE_API_URL) to use this module.</Alert>
      </>
    )
  return <SiteClosure canInitiate={fr('Edit')} canExport={fr('Export') || fin('Export')} />
}

function SiteClosure({ canInitiate, canExport }: { canInitiate: boolean; canExport: boolean }) {
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(['tab', 'q', 'status', 'from', 'to'] as const)
  const tab = (TABS.find((t) => t.key === values.tab)?.key ?? 'under') as (typeof TABS)[number]['key']
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [initiating, setInitiating] = useState(false)
  const meta = useApi(() => get<Meta>('/site-closures/meta'), [], { live: false })
  const summary = useApi(() => get<Summary>('/site-closures/summary'), [])
  const query = useMemo(
    () => ({ q: values.q, status: values.status, from: values.from, to: values.to, page, limit }),
    [values.q, values.status, values.from, values.to, page, limit],
  )
  // the answer carries its tab: while another tab loads, the old rows are not drawn with the new columns
  const list = useApi<{ tab: string; page: Page<ReturnRow> | Page<Closure> }>(
    async () => ({
      tab,
      page:
        tab === 'cheques'
          ? await get<Page<ReturnRow>>('/site-closures/cheque-returns', { q: query.q, status: query.status, page, limit })
          : await get<Page<Closure>>('/site-closures', { ...query, tab: tab === 'fnf' ? 'fnf' : 'all' }),
    }),
    [tab, query],
  )
  const rows = list.data?.tab === tab ? list.data.page.items : []
  const rowsLoading = list.loading && list.data?.tab !== tab
  const total = list.data?.tab === tab ? list.data.page.total : 0
  const filtered = Boolean(values.q || values.status || values.from || values.to)
  const clearAll = () => {
    search.reset()
    update({ q: '', status: '', from: '', to: '' })
  }
  const s = summary.data
  const statuses = tab === 'cheques' ? (meta.data?.returnStatuses ?? []) : (meta.data?.statuses ?? [])

  const exportCsv = async () => {
    const qs = new URLSearchParams(
      Object.entries({
        q: values.q,
        status: values.status,
        ...(tab === 'cheques' ? {} : { from: values.from, to: values.to, tab: tab === 'fnf' ? 'fnf' : 'all' }),
      }).filter(([, v]) => v),
    )
    try {
      await downloadAuthed(`/site-closures/${tab === 'cheques' ? 'cheque-returns/' : ''}export.csv?${qs}`, `site-closure-${tab}.csv`)
      toast.success('Exported')
    } catch {
      /* toast shown */
    }
  }

  const closureCols = [
    {
      key: 'closureId',
      header: 'Closure ID',
      cell: (c: Closure) => <span className="font-mono text-label font-semibold text-brand-700">{c.closureId}</span>,
    },
    {
      key: 'site',
      header: 'ATM / Site',
      cell: (c: Closure) => (
        <div className="leading-tight">
          <div className="font-medium">{c.atmId || '—'}</div>
          <div className="text-caption text-muted">{c.siteId}</div>
        </div>
      ),
    },
    {
      key: 'fr',
      header: 'Franchise',
      cell: (c: Closure) => (
        <div className="leading-tight">
          <div>{c.franchiseName}</div>
          <div className="text-caption text-muted">
            {c.frId} · {c.state}
          </div>
        </div>
      ),
    },
  ]
  const underCols = [
    ...closureCols,
    { key: 'reason', header: 'Reason', cell: (c: Closure) => <span className="text-label">{c.reason}</span> },
    { key: 'date', header: 'Closure date', cell: (c: Closure) => ddmmyyyy(c.closureDate) },
    { key: 'checks', header: 'Formalities', cell: (c: Closure) => `${c.checklist.filter((i) => i.done).length}/${c.checklist.length}` },
    {
      key: 'cheques',
      header: 'Cheques returned',
      cell: (c: Closure) => `${c.chequeReturns.filter((r) => r.status === 'Returned to FR').length}/${c.chequeReturns.length}`,
    },
    { key: 'status', header: 'Status', cell: (c: Closure) => <StatusCell c={c} /> },
  ]
  const fnfCols = [
    ...closureCols,
    { key: 'sd', header: 'SD', align: 'right', cell: (c: Closure) => inr(c.fnf?.sdNetPaise) },
    { key: 'out', header: 'Outstanding', align: 'right', cell: (c: Closure) => inr(c.fnf?.outstandingPaise) },
    { key: 'ded', header: 'Deductions', align: 'right', cell: (c: Closure) => inr(c.fnf?.deductionsPaise) },
    {
      key: 'net',
      header: 'Net FNF',
      align: 'right',
      cell: (c: Closure) =>
        c.fnf ? (
          <span className={c.fnf.netPaise < 0 ? 'text-danger-700' : 'font-semibold'}>{inr(c.fnf.netPaise)}</span>
        ) : (
          <span className="text-subtle">Not calculated</span>
        ),
    },
    {
      key: 'pay',
      header: 'Payment',
      cell: (c: Closure) =>
        c.payment ? (
          <div className="leading-tight">
            <div>
              {ddmmyyyy(c.payment.date)} · {c.payment.mode}
            </div>
            <div className="font-mono text-caption text-muted">{c.payment.utr || '—'}</div>
          </div>
        ) : (
          '—'
        ),
    },
    { key: 'status', header: 'Status', cell: (c: Closure) => <StatusCell c={c} /> },
  ]
  const returnCols = [
    {
      key: 'closureId',
      header: 'Closure',
      cell: (r: ReturnRow) => <span className="font-mono text-label font-semibold text-brand-700">{r.closureId}</span>,
    },
    {
      key: 'site',
      header: 'ATM / Franchise',
      cell: (r: ReturnRow) => (
        <div className="leading-tight">
          <div className="font-medium">{r.atmId || r.siteId}</div>
          <div className="text-caption text-muted">{r.franchiseName}</div>
        </div>
      ),
    },
    {
      key: 'cheque',
      header: 'Cheque',
      cell: (r: ReturnRow) => (
        <div className="leading-tight">
          <div className="font-mono">{r.chequeNumber}</div>
          <div className="text-caption text-muted">
            {r.bankName} · {r.chequeRecordId}
          </div>
        </div>
      ),
    },
    {
      key: 'dak',
      header: 'Dispatch ID / Tracking',
      cell: (r: ReturnRow) => (
        <div className="leading-tight">
          <div className="font-mono text-label">{r.dakId}</div>
          <div className="text-caption text-muted">
            {r.courier} {r.awb}
          </div>
        </div>
      ),
    },
    {
      key: 'sent',
      header: 'Dak sent',
      cell: (r: ReturnRow) => (
        <div className="leading-tight">
          <div>{ddmmyyyy(r.dispatchDate)}</div>
          <div className="text-caption text-muted">
            {r.sentBy}
            {r.sentByCode ? ` (${r.sentByCode})` : ''}
          </div>
        </div>
      ),
    },
    { key: 'recv', header: 'Received by FR', cell: (r: ReturnRow) => ddmmyyyy(r.deliveredOn) },
    { key: 'status', header: 'Status', cell: (r: ReturnRow) => <StatusBadge value={r.status} /> },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Site Closure & FNF Settlement"
        singleLine
        info="Site closure → cheque return → postal delivery → security deposit refund → full & final payment, in one linked record."
        breadcrumbs={[{ label: 'Projects', to: '/section/projects' }, { label: 'Site Closure & FNF' }]}
        actions={
          canInitiate ? (
            <Button size="sm" icon="plus" onClick={() => setInitiating(true)}>
              Initiate closure
            </Button>
          ) : null
        }
      />

      <div className="grid shrink-0 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatCard label="Under Closure" value={s?.byStatus['Under Closure'] ?? 0} icon="clock" tone="warning" loading={!s} />
        <StatCard label="Cheques Returned" value={s?.byStatus['Cheques Returned'] ?? 0} icon="send" tone="info" loading={!s} />
        <StatCard label="FNF Pending" value={s?.byStatus['FNF Pending'] ?? 0} icon="wallet" tone="brand" loading={!s} />
        <StatCard label="Awaiting approval" value={s?.pendingApproval} icon="shield" tone="warning" loading={!s} />
        <StatCard label="Closed" value={s?.byStatus.Closed ?? 0} icon="checkCircle" tone="success" loading={!s} />
        <StatCard
          label="Cheques in transit"
          value={s?.chequesInTransit}
          icon="truck"
          tone="info"
          loading={!s}
          hint="Sites with a dak on the way"
        />
      </div>

      <Tabs
        chips
        className="!mb-0 shrink-0"
        tabs={TABS.map((t, i) => ({ value: t.key, label: `${i + 1}. ${t.label}` }))}
        value={tab}
        onChange={(v: string) => update({ tab: v === 'under' ? '' : v, status: '' })}
      />

      <Card className={`flex min-h-0 flex-1 flex-col overflow-hidden ${CRISP_CARD} [&_.scrollbar-thin]:no-hscrollbar`}>
        <ListBar
          count={total}
          noun={tab === 'cheques' ? 'cheque records' : 'closures'}
          view={
            <Select className="w-44 shrink-0" value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
              <option value="">All statuses</option>
              {statuses.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: tab === 'cheques' ? 'Search closure, ATM, cheque, dak' : 'Search closure, ATM, site, dak',
            label: 'Search',
          }}
        >
          {tab !== 'cheques' ? (
            <FiltersButton count={(values.from ? 1 : 0) + (values.to ? 1 : 0)} onReset={() => update({ from: '', to: '' })}>
              <FilterField label="Closure date from">
                <Input
                  type="date"
                  value={values.from}
                  max={values.to || undefined}
                  onChange={onSelect((from) => update({ from }))}
                  aria-label="Closure date from"
                />
              </FilterField>
              <FilterField label="Closure date to">
                <Input
                  type="date"
                  value={values.to}
                  min={values.from || undefined}
                  onChange={onSelect((to) => update({ to }))}
                  aria-label="Closure date to"
                />
              </FilterField>
            </FiltersButton>
          ) : null}
          {filtered ? (
            <Button className="shrink-0" variant="edit-outline" size="sm" icon="refresh" onClick={clearAll}>
              Reset
            </Button>
          ) : null}
          {canExport ? (
            <Button className="shrink-0" variant="secondary" size="sm" icon="download" onClick={exportCsv}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        {list.error ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : tab === 'cheques' ? (
          <DataTable
            numberFrom={(page - 1) * limit}
            columns={returnCols}
            rows={rows as unknown as ReturnRow[]}
            rowKey={(r: ReturnRow) => `${r.closureId}-${r.returnId}`}
            loading={rowsLoading}
            onRowClick={(r: ReturnRow) => navigate(`${BASE}/${r.closureId}`)}
            minWidth={980}
          />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            columns={tab === 'fnf' ? fnfCols : underCols}
            rows={rows as unknown as Closure[]}
            rowKey={(c: Closure) => c.closureId}
            loading={rowsLoading}
            onRowClick={(c: Closure) => navigate(`${BASE}/${c.closureId}`)}
            minWidth={1000}
          />
        )}
        <div className="border-t border-line p-2">
          <Pagination page={page} limit={limit} total={total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        </div>
      </Card>

      {initiating ? (
        <InitiateModal
          reasons={meta.data?.reasons ?? []}
          onClose={() => setInitiating(false)}
          onDone={(c) => navigate(`${BASE}/${c.closureId}`)}
        />
      ) : null}
    </div>
  )
}

function StatusCell({ c }: { c: Closure }) {
  return (
    <div className="flex flex-col items-start gap-0.5">
      <StatusBadge value={c.status} />
      {c.approval?.status === 'Pending' ? <span className="text-caption text-warning-700">Awaiting final approval</span> : null}
    </div>
  )
}

type Preview = {
  site: {
    siteId: string
    atmId: string
    frId: string
    location: string
    address: string
    state: string
    district: string
    siteType: string
    machineType: string
    operational: boolean
    lifecycle?: string
  }
  franchise: { frId: string; name: string; owner: string; mobile?: string; email?: string; address?: string } | null
  chequesOnRecord: number
  sd: { netPaise: number; receivedPaise: number; refundedPaise: number }
  closure: { closureId: string; status: string } | null
}

function InitiateModal({ reasons, onClose, onDone }: { reasons: string[]; onClose: () => void; onDone: (c: Closure) => void }) {
  const toast = useToast()
  const [ref, setRef] = useState('')
  const [preview, setPreview] = useState<Preview | null>(null)
  const [lookErr, setLookErr] = useState('')
  const [form, setForm] = useState({ reason: '', reasonDetail: '', closureDate: todayIso(), remarks: '' })
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    setPreview(null)
    setLookErr('')
    const r = ref.trim()
    if (r.length < 4) return
    let live = true
    const t = setTimeout(() => {
      get<Preview>('/site-closures/site-lookup', { ref: r })
        .then((p) => live && setPreview(p))
        .catch((e: Error) => live && setLookErr(e.message))
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [ref])
  const blocked = !!preview?.closure
  const ok = preview && !blocked && form.reason && form.closureDate && (form.reason !== 'Other' || form.reasonDetail.trim())
  const submit = async () => {
    if (!ok) return
    setBusy(true)
    try {
      const c = await apiCall(
        () =>
          post<Closure>('/site-closures', {
            ref: preview!.site.siteId,
            ...form,
            reasonDetail: form.reasonDetail || undefined,
            remarks: form.remarks || undefined,
          }),
        'Could not initiate the closure',
      )
      toast.success(`Closure ${c.closureId} initiated — site is Under Closure`)
      onDone(c)
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Initiate site closure"
      description="Search the ATM / Site ID; site and franchise details are filled from the Site Master."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="logOut" loading={busy} disabled={!ok} onClick={submit}>
            Initiate closure
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="ATM ID / Site ID" required error={lookErr || undefined}>
          <Input value={ref} onChange={onSelect(setRef)} placeholder="e.g. DX-UP-0012 or the Site ID" autoFocus />
        </Field>
        {preview ? (
          <Card className="grid gap-x-4 gap-y-1 p-3 text-body sm:grid-cols-2">
            <div>
              <span className="text-muted">Site / ATM:</span> {preview.site.siteId} · {preview.site.atmId || '—'}
            </div>
            <div>
              <span className="text-muted">Lifecycle:</span> {preview.site.lifecycle ?? '—'}
            </div>
            <div className="sm:col-span-2">
              <span className="text-muted">Location:</span> {preview.site.location}, {preview.site.district}, {preview.site.state}
            </div>
            <div>
              <span className="text-muted">Franchise:</span> {preview.franchise?.name ?? preview.site.frId} ({preview.site.frId})
            </div>
            <div>
              <span className="text-muted">Owner / mobile:</span> {preview.franchise?.owner ?? '—'} · {preview.franchise?.mobile ?? '—'}
            </div>
            <div>
              <span className="text-muted">Cheques on record:</span> {preview.chequesOnRecord}
            </div>
            <div>
              <span className="text-muted">Security deposit:</span> {inr(preview.sd.netPaise)}
            </div>
            {blocked ? (
              <Alert className="sm:col-span-2" tone="warning">
                This site already has closure {preview.closure!.closureId} ({preview.closure!.status}).
              </Alert>
            ) : null}
          </Card>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Closure reason" required>
            {/* 'closureReasons' master (labels as the admin named them); /site-closures/meta reasons are the fallback */}
            <MasterSelect
              masterKey="closureReasons"
              value={form.reason}
              onChange={(reason) => setForm((f) => ({ ...f, reason }))}
              fallback={reasons}
              placeholder="Select…"
            />
          </Field>
          <Field label="Closure date" required>
            <Input type="date" value={form.closureDate} onChange={onSelect((closureDate) => setForm((f) => ({ ...f, closureDate })))} />
          </Field>
        </div>
        <Field label="Reason details" required={form.reason === 'Other'}>
          <Input
            value={form.reasonDetail}
            maxLength={500}
            onChange={onSelect((reasonDetail) => setForm((f) => ({ ...f, reasonDetail })))}
          />
        </Field>
        <Field label="Remarks">
          <Textarea value={form.remarks} maxLength={1000} onChange={onSelect((remarks) => setForm((f) => ({ ...f, remarks })))} />
        </Field>
      </div>
    </Modal>
  )
}
