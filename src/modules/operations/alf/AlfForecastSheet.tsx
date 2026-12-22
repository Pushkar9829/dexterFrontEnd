// ALF Forecast (client UAT 16.12.2026): "SF Forecast" renamed "ALF Forecast" and merged with the ALF register tile.
// Form: ATM ID (FR name / mobile auto-filled from the Site Master), ALF Type Monthly / Weekend, Requested To HPY / Bank,
// requested amount, funding date, reversal date, purpose / remark, issued fund, received fund.
// Process: Save (Draft) → View (read-only, Back to edit) → Submit → Email (status on the record) → shows in the table.
// The table also lists the SF cash forecasts made before the rename (read-only, new fields blank; open them in the
// "SF daily forecast" section). URL: `?fc=new` form, `?fc=ID` view, `?fc=ID&edit=1` edit.
// API: GET /forecast/alf/sheet, GET /forecast/alf/site-info, GET /forecast/alf/:id, POST /forecast/alf,
// PATCH /forecast/alf/:id, POST /forecast/alf/:id/submit, POST /forecast/alf/:id/email.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiEnabled, get, patch, post } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { errMsg } from '@/data/opsApi'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Pagination,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { MasterSelect } from '@/lib/MasterSelect'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { inr, onSelect, todayIso } from '../shared'
import { FilterField, FiltersButton } from '@/modules/setup/workflow/shared'
import { dmy } from '../business/common'
import { fmtDayTime } from '@/lib/format'
import { RupeeText } from '@/ds/RupeeInput'

export const ALF_TYPES = ['Monthly', 'Weekend'] as const
export const REQUESTED_TO = ['HPY', 'Bank'] as const
const MAX_DAYS: Record<string, number> = { Monthly: 31, Weekend: 7, Weekly: 7 }
const STATUSES = ['Draft', 'Submitted', 'Approved', 'Rejected', 'Reversed'] as const

export type SheetRow = {
  id: string
  source: 'ALF' | 'SF forecast'
  atmId: string
  siteId: string
  frId: string
  frName: string
  mobile: string
  type: string
  requestedTo: string
  requestedAmountPaise: number
  fundingDate: string
  reversalDate: string
  purpose: string
  issuedFundPaise: number | null
  receivedFundPaise: number | null
  emailStatus: string
  status: string
  makerName: string
}
type Sheet = {
  items: SheetRow[]
  kpi: { total: number; alf: number; legacySf: number; draft: number; submitted: number; requestedPaise: number; emailFailed: number }
}
type AlfFc = {
  alfFcId: string
  atmId: string
  siteId: string
  frId: string
  frName?: string
  mobile?: string
  type: string
  requestedTo?: string
  start: string
  reversal: string
  amountPaise: number
  purpose: string
  issuedFundPaise?: number
  receivedFundPaise?: number
  status: string
  emailStatus?: string
  emailRef?: string
  emailAt?: string
  makerName?: string
  checkerName?: string
  submittedAt?: string
  log?: { at: string; by: string; text: string }[]
}
type SiteInfo = { atmId: string; siteId: string; frId: string; frName: string; mobile: string; siteType: string }
type Entry = {
  atmId: string
  type: string
  requestedTo: string
  amount: string
  start: string
  reversal: string
  purpose: string
  issued: string
  received: string
}
const EMPTY: Entry = { atmId: '', type: '', requestedTo: '', amount: '', start: '', reversal: '', purpose: '', issued: '', received: '' }

const rs = (p: number | null | undefined) => (p == null ? '—' : inr(p / 100))
const toPaise = (v: string) => Math.round(Number(v.replace(/[,\s₹]/g, '')) * 100)
const rupees = (p?: number | null) => (p == null ? '' : String(p / 100))
const days = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
const editable = (s: string) => s === 'Draft' || s === 'Rejected'

export const StatusTag = ({ status }: { status: string }) => <StatusBadge value={status} />
export const EmailTag = ({ status }: { status?: string }) =>
  status ? <StatusBadge value={status} /> : <span className="text-subtle">—</span>

/** The "ALF Forecast" section of the merged page: list, or the form / view step from `?fc=`. */
export default function AlfForecastSheet({ nav, onOpenSf }: { nav?: ReactNode; onOpenSf: (r: SheetRow) => void }) {
  const [params, setParams] = useSearchParams()
  const fc = params.get('fc')
  const editing = params.get('edit') === '1'
  const go = (next: { fc?: string | null; edit?: boolean }) => {
    const q = new URLSearchParams(params)
    if (next.fc) q.set('fc', next.fc)
    else q.delete('fc')
    if (next.edit) q.set('edit', '1')
    else q.delete('edit')
    setParams(q)
  }
  const header = (crumb?: string, actions?: ReactNode, meta?: ReactNode) => (
    <>
      {nav}
      <PageHeader
        title={crumb ? `ALF Forecast · ${crumb}` : 'ALF Forecast'}
        singleLine
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'ALF Forecast', to: '/operations/alf-forecast' },
          ...(crumb ? [{ label: crumb }] : []),
        ]}
        meta={meta}
        actions={actions}
      />
    </>
  )
  if (!apiEnabled)
    return (
      <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
        {header()}
        <Alert tone="info" title="Live server only">
          The ALF Forecast form saves to the server. Sign in to the live app to use it.
        </Alert>
      </div>
    )
  if (fc === 'new') return <AlfForm key="new" header={header} onSaved={(id) => go({ fc: id })} onCancel={() => go({})} />
  if (fc && editing)
    return <EditLoader key={`e-${fc}`} id={fc} header={header} onSaved={(id) => go({ fc: id })} onCancel={() => go({ fc })} />
  if (fc) return <AlfView key={fc} id={fc} header={header} onEdit={() => go({ fc, edit: true })} onDone={() => go({})} />
  return <SheetList header={header} onNew={() => go({ fc: 'new' })} onOpen={(r) => (r.source === 'ALF' ? go({ fc: r.id }) : onOpenSf(r))} />
}

type Header = (crumb?: string, actions?: ReactNode, meta?: ReactNode) => ReactNode

function SheetList({ header, onNew, onOpen }: { header: Header; onNew: () => void; onOpen: (r: SheetRow) => void }) {
  const sheet = useApi(() => get<Sheet>('/forecast/alf/sheet'), [])
  const { values, page, update } = useUrlFilters(['q', 'status', 'type', 'src'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const all = sheet.data?.items ?? []
  const rows = useMemo(() => {
    const n = values.q.trim().toLowerCase()
    return all
      .filter((r) => !values.status || r.status === values.status)
      .filter((r) => !values.type || r.type === values.type)
      .filter((r) => !values.src || (values.src === 'alf' ? r.source === 'ALF' : r.source !== 'ALF'))
      .filter((r) => !n || [r.id, r.atmId, r.siteId, r.frName, r.mobile, r.purpose].some((v) => v.toLowerCase().includes(n)))
  }, [all, values.q, values.status, values.type, values.src])
  const filtered = Boolean(values.q || values.status || values.type || values.src)
  const k = sheet.data?.kpi
  const exportCsv = () =>
    downloadCsv(
      `alf-forecast-${todayIso()}`,
      [
        'S.N.',
        'Record',
        'ATM ID',
        'FR Name',
        'Mobile',
        'ALF Type',
        'Requested To',
        'Requested Amount (₹)',
        'Funding Date',
        'Reversal Date',
        'Purpose / Remark',
        'Issued Fund (₹)',
        'Received Fund (₹)',
        'Email Status',
        'Status',
        'Source',
      ],
      rows.map((r, i) => [
        String(i + 1),
        r.id,
        r.atmId,
        r.frName,
        r.mobile,
        r.type,
        r.requestedTo,
        String(r.requestedAmountPaise / 100),
        r.fundingDate,
        r.reversalDate,
        r.purpose,
        r.issuedFundPaise == null ? '' : String(r.issuedFundPaise / 100),
        r.receivedFundPaise == null ? '' : String(r.receivedFundPaise / 100),
        r.emailStatus,
        r.status,
        r.source,
      ]),
    )
  const offset = (page - 1) * limit
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      {header(
        undefined,
        <>
          <Button variant="secondary" size="sm" icon="refresh" onClick={sheet.reload}>
            Refresh
          </Button>
          <Button size="sm" icon="plus" onClick={onNew}>
            New ALF forecast
          </Button>
        </>,
        k ? (
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            {k.draft ? <Badge tone="neutral">{k.draft} draft</Badge> : null}
            {k.submitted ? <Badge tone="info">{k.submitted} submitted</Badge> : null}
            {k.emailFailed ? <Badge tone="danger">{k.emailFailed} email failed</Badge> : null}
            <span title="Requested amount of ALF forecasts (excluding Rejected)">
              <Badge tone="success">{rs(k.requestedPaise)} requested</Badge>
            </span>
          </span>
        ) : null,
      )}
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={rows.length}
          noun={['forecast', 'forecasts']}
          view={
            <Select className="w-48! shrink-0" value={values.src} onChange={onSelect((src) => update({ src }))} aria-label="Records">
              <option value="">All records ({all.length})</option>
              <option value="alf">ALF forecasts ({k?.alf ?? 0})</option>
              <option value="sf">Older SF forecasts ({k?.legacySf ?? 0})</option>
            </Select>
          }
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Search ATM ID, FR name, mobile, purpose',
            label: 'Search ALF forecasts',
          }}
        >
          <FiltersButton count={[values.type, values.status].filter(Boolean).length} onReset={() => update({ status: '', type: '' })}>
            <FilterField label="ALF type">
              <Select value={values.type} onChange={onSelect((type) => update({ type }))} aria-label="ALF type">
                <option value="">All ALF types</option>
                {[...ALF_TYPES, 'Weekly'].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Status">
              <Select value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          <Button className="shrink-0" variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={exportCsv}>
            Export CSV
          </Button>
        </ListBar>
        {sheet.error && !all.length ? (
          <ErrorState message={`Could not load the ALF forecasts: ${sheet.error}`} onRetry={sheet.reload} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={sheet.loading && !all.length}
            rows={rows.slice(offset, offset + limit)}
            rowKey={(r: SheetRow) => `${r.source}-${r.id}`}
            onRowClick={onOpen}
            minWidth={1500}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'trendingUp'}
                title={filtered ? 'No ALF forecasts match these filters' : 'No ALF forecasts yet'}
                action={
                  filtered ? null : (
                    <Button size="sm" icon="plus" onClick={onNew}>
                      New ALF forecast
                    </Button>
                  )
                }
              />
            }
            columns={[
              {
                key: 'sn',
                header: 'S.N.',
                cell: (r: SheetRow) => (
                  <span className="tabular-nums text-muted">{offset + rows.slice(offset, offset + limit).indexOf(r) + 1}</span>
                ),
              },
              {
                key: 'atm',
                header: 'ATM ID',
                cell: (r: SheetRow) => (
                  <span className="block whitespace-nowrap">
                    <span className="block font-mono font-medium">{r.atmId}</span>
                    <span
                      className="block text-caption text-muted"
                      title={r.source === 'ALF' ? r.id : `${r.id} · SF cash forecast made before the rename`}
                    >
                      {r.source === 'ALF' ? r.id : `${r.id} · older SF`}
                    </span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'FR Name',
                cell: (r: SheetRow) => (
                  <span className="block max-w-[12rem] truncate" title={r.frName}>
                    {r.frName || '—'}
                  </span>
                ),
              },
              {
                key: 'mob',
                header: 'Mobile',
                cell: (r: SheetRow) => <span className="whitespace-nowrap tabular-nums">{r.mobile || '—'}</span>,
              },
              {
                key: 'type',
                header: 'ALF Type',
                cell: (r: SheetRow) => (r.type ? <Badge tone={r.type === 'Monthly' ? 'info' : 'success'}>{r.type}</Badge> : '—'),
              },
              { key: 'to', header: 'Requested To', cell: (r: SheetRow) => r.requestedTo || '—' },
              {
                key: 'amt',
                header: 'Requested Amount',
                align: 'right',
                cell: (r: SheetRow) => <span className="whitespace-nowrap tabular-nums">{rs(r.requestedAmountPaise)}</span>,
              },
              { key: 'fd', header: 'Funding Date', cell: (r: SheetRow) => <span className="whitespace-nowrap">{dmy(r.fundingDate)}</span> },
              {
                key: 'rd',
                header: 'Reversal Date',
                cell: (r: SheetRow) => <span className="whitespace-nowrap">{r.reversalDate ? dmy(r.reversalDate) : '—'}</span>,
              },
              {
                key: 'p',
                header: 'Purpose / Remark',
                cell: (r: SheetRow) => (
                  <span className="block max-w-[14rem] truncate" title={r.purpose || undefined}>
                    {r.purpose || '—'}
                  </span>
                ),
              },
              {
                key: 'iss',
                header: 'Issued Fund',
                align: 'right',
                cell: (r: SheetRow) => <span className="whitespace-nowrap tabular-nums">{rs(r.issuedFundPaise)}</span>,
              },
              {
                key: 'rec',
                header: 'Received Fund',
                align: 'right',
                cell: (r: SheetRow) => <span className="whitespace-nowrap tabular-nums">{rs(r.receivedFundPaise)}</span>,
              },
              { key: 'em', header: 'Email Status', cell: (r: SheetRow) => <EmailTag status={r.emailStatus} /> },
              { key: 'st', header: 'Status', cell: (r: SheetRow) => <StatusTag status={r.status} /> },
            ]}
          />
        )}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}

function EditLoader({
  id,
  header,
  onSaved,
  onCancel,
}: {
  id: string
  header: Header
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const rec = useApi(() => get<AlfFc>(`/forecast/alf/${encodeURIComponent(id)}`), [id])
  if (rec.loading && !rec.data) return <Loading />
  if (rec.error || !rec.data)
    return (
      <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
        {header(id)}
        <ErrorState message={`Could not load ${id}: ${rec.error ?? 'not found'}`} onRetry={rec.reload} />
      </div>
    )
  if (!editable(rec.data.status))
    return (
      <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
        {header(id)}
        <Alert tone="warning" title={`${rec.data.status} — locked`}>
          Only Draft or Rejected ALF forecasts can be edited.{' '}
          <Button icon="arrowLeft" size="sm" variant="secondary" onClick={onCancel}>
            Back to view
          </Button>
        </Alert>
      </div>
    )
  return <AlfForm rec={rec.data} header={header} onSaved={onSaved} onCancel={onCancel} />
}

/** Save step: create a Draft or update a Draft / Rejected one, then open the View step. */
function AlfForm({ rec, header, onSaved, onCancel }: { rec?: AlfFc; header: Header; onSaved: (id: string) => void; onCancel: () => void }) {
  const toast = useToast()
  const [e, setE] = useState<Entry>(
    rec
      ? {
          atmId: rec.atmId,
          type: rec.type,
          requestedTo: rec.requestedTo ?? '',
          amount: rupees(rec.amountPaise),
          start: rec.start,
          reversal: rec.reversal,
          purpose: rec.purpose ?? '',
          issued: rupees(rec.issuedFundPaise),
          received: rupees(rec.receivedFundPaise),
        }
      : EMPTY,
  )
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [site, setSite] = useState<SiteInfo | null>(
    rec ? { atmId: rec.atmId, siteId: rec.siteId, frId: rec.frId, frName: rec.frName ?? '', mobile: rec.mobile ?? '', siteType: '' } : null,
  )
  const [lookup, setLookup] = useState<'idle' | 'busy' | 'missing'>('idle')
  const set = (key: keyof Entry) => (v: string) => setE((x) => ({ ...x, [key]: v }))

  // FR name / mobile from the Site Master as the ATM ID is typed
  const atm = e.atmId.trim().toUpperCase()
  useEffect(() => {
    if (!atm || atm.length < 4) {
      setSite(null)
      setLookup('idle')
      return
    }
    if (site?.atmId === atm) return
    let live = true
    setLookup('busy')
    const t = setTimeout(() => {
      get<SiteInfo>('/forecast/alf/site-info', { atmId: atm })
        .then((s) => live && (setSite(s), setLookup('idle')))
        .catch(() => live && (setSite(null), setLookup('missing')))
    }, 350)
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [atm]) // eslint-disable-line react-hooks/exhaustive-deps

  const check = () => {
    const x: Record<string, string> = {}
    if (!atm) x.atmId = 'ATM ID is required'
    else if (lookup === 'missing' || (!site && lookup !== 'busy')) x.atmId = `${atm} not found in the Site Master`
    if (!e.type) x.type = 'Select the ALF type'
    if (!e.requestedTo) x.requestedTo = 'Select who the ALF is requested to'
    const amt = toPaise(e.amount)
    if (!Number.isFinite(amt) || amt <= 0) x.amount = 'Enter the requested amount'
    if (!e.start) x.start = 'Funding date is required'
    if (!e.reversal) x.reversal = 'Reversal date is required'
    else if (e.start && e.reversal <= e.start) x.reversal = 'Reversal date must be after the funding date'
    else if (e.start && e.type && days(e.start, e.reversal) > (MAX_DAYS[e.type] ?? 31))
      x.reversal = `${e.type} ALF can run at most ${MAX_DAYS[e.type]} days`
    if (!e.purpose.trim()) x.purpose = 'Purpose / remark is required'
    for (const [key, v] of [
      ['issued', e.issued],
      ['received', e.received],
    ] as const) {
      if (v.trim() && !(toPaise(v) >= 0)) x[key] = 'Enter a valid amount'
    }
    setErr(x)
    return !Object.keys(x).length
  }

  const save = async () => {
    if (!check()) return
    const body = {
      atmId: atm,
      type: e.type,
      requestedTo: e.requestedTo,
      amountPaise: toPaise(e.amount),
      start: e.start,
      reversal: e.reversal,
      purpose: e.purpose.trim(),
      ...(e.issued.trim() ? { issuedFundPaise: toPaise(e.issued) } : {}),
      ...(e.received.trim() ? { receivedFundPaise: toPaise(e.received) } : {}),
    }
    setBusy(true)
    try {
      const r = rec
        ? await patch<AlfFc>(`/forecast/alf/${encodeURIComponent(rec.alfFcId)}`, body)
        : await post<AlfFc>('/forecast/alf', body)
      toast.success(`${r.alfFcId} saved as Draft — review and submit`)
      onSaved(r.alfFcId)
    } catch (x) {
      toast.error(errMsg(x))
    } finally {
      setBusy(false)
    }
  }

  const types: string[] = rec && !ALF_TYPES.includes(rec.type as (typeof ALF_TYPES)[number]) ? [...ALF_TYPES, rec.type] : [...ALF_TYPES]
  return (
    <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
      {header(rec ? `Edit ${rec.alfFcId}` : 'New')}
      <Card>
        <CardHeader
          title={rec ? `Edit ${rec.alfFcId}` : 'New ALF forecast'}
          description="Step 1 of 3 — Save. Then review on the View step and Submit (the email goes out on Submit)."
        />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field
            label="ATM ID"
            required
            error={err.atmId}
            hint={lookup === 'busy' ? 'Looking up the Site Master…' : site ? `${site.siteId} · ${site.frId}` : undefined}
          >
            <Input value={e.atmId} invalid={!!err.atmId} placeholder="e.g. MPZ06423" onChange={onSelect(set('atmId'))} />
          </Field>
          <Field label="FR Name" hint="From the Site Master">
            <Input value={site?.frName ?? ''} readOnly disabled placeholder="Auto-filled" />
          </Field>
          <Field label="Mobile" hint="From the Site Master">
            <Input value={site?.mobile ?? ''} readOnly disabled placeholder="Auto-filled" />
          </Field>
          <Field label="ALF Type" required error={err.type}>
            <Select value={e.type} invalid={!!err.type} onChange={onSelect(set('type'))}>
              <option value="">Select ALF type</option>
              {types.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </Select>
          </Field>
          <Field label="Requested To" required error={err.requestedTo}>
            <MasterSelect
              masterKey="alfRequestedTo"
              value={e.requestedTo}
              invalid={!!err.requestedTo}
              onChange={set('requestedTo')}
              current={rec?.requestedTo}
              fallback={REQUESTED_TO}
            />
          </Field>
          <Field label="Requested Amount" required error={err.amount}>
            <RupeeText value={e.amount} invalid={!!err.amount} placeholder="0" onChange={set('amount')} aria-label="Requested amount" />
          </Field>
          <Field label="Funding Date" required error={err.start}>
            <Input type="date" value={e.start} invalid={!!err.start} onChange={onSelect(set('start'))} />
          </Field>
          <Field label="Reversal Date" required error={err.reversal}>
            <Input
              type="date"
              value={e.reversal}
              min={e.start || undefined}
              invalid={!!err.reversal}
              onChange={onSelect(set('reversal'))}
            />
          </Field>
          <Field label="Issued Fund" error={err.issued}>
            <RupeeText value={e.issued} invalid={!!err.issued} placeholder="0" onChange={set('issued')} aria-label="Issued fund" />
          </Field>
          <Field label="Received Fund" error={err.received}>
            <RupeeText value={e.received} invalid={!!err.received} placeholder="0" onChange={set('received')} aria-label="Received fund" />
          </Field>
          <div className="sm:col-span-2">
            <Field label="Purpose / Remark" required error={err.purpose}>
              <Textarea
                rows={2}
                value={e.purpose}
                invalid={!!err.purpose}
                maxLength={300}
                placeholder="Why the additional loading fund is needed"
                onChange={onSelect(set('purpose'))}
              />
            </Field>
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-line px-4 py-3">
          <Button variant="danger-outline" icon="x" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </div>
      </Card>
    </div>
  )
}

/** View step: everything entered, read-only; Back to edit / Submit (emails) while Draft or Rejected. */
function AlfView({ id, header, onEdit, onDone }: { id: string; header: Header; onEdit: () => void; onDone: () => void }) {
  const toast = useToast()
  const rec = useApi(() => get<AlfFc>(`/forecast/alf/${encodeURIComponent(id)}`), [id])
  const [busy, setBusy] = useState('')
  const r = rec.data
  if (rec.loading && !r) return <Loading />
  if (rec.error || !r)
    return (
      <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
        {header(id)}
        <ErrorState message={`Could not load ${id}: ${rec.error ?? 'not found'}`} onRetry={rec.reload} />
      </div>
    )
  const submit = async () => {
    setBusy('submit')
    try {
      const out = await post<AlfFc>(`/forecast/alf/${encodeURIComponent(id)}/submit`)
      if (out.emailStatus === 'Failed') toast.error(`${id} submitted, but the email could not be sent — use Resend email`)
      else toast.success(`${id} submitted · email ${out.emailStatus === 'Sent' ? 'sent' : 'queued'}`)
      onDone()
    } catch (x) {
      toast.error(errMsg(x))
      rec.reload()
    } finally {
      setBusy('')
    }
  }
  const resend = async () => {
    setBusy('email')
    try {
      const out = await post<AlfFc>(`/forecast/alf/${encodeURIComponent(id)}/email`)
      rec.setData(out)
      toast.success(`Email ${out.emailStatus === 'Failed' ? 'failed again' : 'queued'} for ${id}`)
    } catch (x) {
      toast.error(errMsg(x))
    } finally {
      setBusy('')
    }
  }
  const canEdit = editable(r.status)
  return (
    <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
      {header(
        id,
        <>
          <Button variant="secondary" size="sm" icon="arrowLeft" onClick={onDone}>
            Back to list
          </Button>
          {canEdit ? (
            <>
              <Button variant="secondary" size="sm" icon="edit" onClick={onEdit} disabled={!!busy}>
                Back to edit
              </Button>
              <Button size="sm" icon="send" loading={busy === 'submit'} onClick={() => void submit()}>
                Submit
              </Button>
            </>
          ) : r.emailStatus === 'Failed' || r.emailStatus === 'Not sent' || (!r.emailStatus && r.status !== 'Reversed') ? (
            <Button size="sm" variant="secondary" icon="mail" loading={busy === 'email'} onClick={() => void resend()}>
              Resend email
            </Button>
          ) : null}
        </>,
        <span className="flex items-center gap-1.5">
          <StatusTag status={r.status} />
          <EmailTag status={r.emailStatus} />
        </span>,
      )}
      {canEdit ? (
        <Alert tone="info" className="mb-3">
          Step 2 of 3 — check the details below. Submit sends the ALF forecast for approval and emails the configured recipients and the
          franchise.
        </Alert>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
        <Card>
          <CardHeader title="ALF forecast" />
          <DetailList
            items={[
              { label: 'ATM ID', value: <span className="font-mono">{r.atmId}</span> },
              { label: 'Site ID', value: r.siteId },
              { label: 'FR Name', value: r.frName || null },
              { label: 'Mobile', value: r.mobile || null },
              { label: 'ALF Type', value: r.type },
              { label: 'Requested To', value: r.requestedTo || null },
              { label: 'Requested Amount', value: rs(r.amountPaise) },
              { label: 'Funding Date', value: dmy(r.start) },
              { label: 'Reversal Date', value: dmy(r.reversal) },
              { label: 'Purpose / Remark', value: r.purpose || null },
              { label: 'Issued Fund', value: r.issuedFundPaise == null ? null : rs(r.issuedFundPaise) },
              { label: 'Received Fund', value: r.receivedFundPaise == null ? null : rs(r.receivedFundPaise) },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Status and email" />
          <DetailList
            items={[
              { label: 'Status', value: <StatusTag status={r.status} /> },
              { label: 'Email Status', value: <EmailTag status={r.emailStatus} /> },
              { label: 'Email ref', value: r.emailRef || null },
              { label: 'Prepared by', value: r.makerName || null },
              { label: 'Checked by', value: r.checkerName || null },
            ]}
          />
          {r.log?.length ? (
            <ul className="space-y-1 border-t border-line px-4 py-2 text-label text-muted">
              {[...r.log]
                .reverse()
                .slice(0, 8)
                .map((l, i) => (
                  <li key={i}>
                    <span className="text-ink">{l.text}</span> · {l.by} · {fmtDayTime(l.at)}
                  </li>
                ))}
            </ul>
          ) : null}
        </Card>
      </div>
    </div>
  )
}
