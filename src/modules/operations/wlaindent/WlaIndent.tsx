// Axis Indent (`/operations/axis-indent`, client spec "Final Draft for Web CRM – 14.11.2026": dedicated page & database).
// Renamed from "WLA Indent" (UAT WhatsApp 17.12.2026) — user-facing text only: the route, API /wla-indents and the
// Operations matrix module key 'WLA Indent' stay. Cash indents per ATM and Indent Date with ₹100 / ₹200 / ₹500 note
// counts. Flow: Save (Draft) → View → Submit (Raised) → Finance review / Admin approval → Operations issue → withdrawal.
// 17.12.2026 table (= Excel / CSV export): S.N. | Indent Date | ATM ID | FR Name | Mobile | Indent Amount | Revised Requested
// Amount | Revised Issued Amount | Indent Withdrawn Amount | Status | Branch | Sol ID; ATM ID search box; "Edit by ATM ID".
// Rights: Operations matrix module "WLA Indent" (View · Create · Process = issue / withdraw · Review · Approve).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiEnabled, get, patch, post, uploadFile } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { useAccess } from '@/lib/access'
import { ChainSignoffs, handlePendingApproval, useChainApproveState } from '@/shell/ChainSignoffs'
import { downloadAuthed } from '@/data/docsApi'
import { useSites, type Site } from '@/data/network'
import { opsCan, opsMeIntelLoader } from '../intel/opsData'
import { resolveSite } from '@/lib/siteRef'
import { FileDrop } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  DetailList,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Pagination,
  Select,
  Spinner,
  StatCard,
  Textarea,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useDebouncedSearch, usePageSize, useUrlFilters } from '@/lib/listState'
import { MasterSelect } from '@/lib/MasterSelect'
import { NoAccess, onSelect, todayIso } from '../shared'
import { FilterField, FilterText, FiltersButton } from '@/modules/setup/workflow/shared'
import { AtmSearch } from '../sumitForm'
import { fmtSheetDay, fromPaise } from '@/lib/format'
import { Table } from '@/ds/Table'
import { SortHeader, sortDir } from '@/ds/SortHeader'

const STATUSES = ['Draft', 'Raised', 'Approved', 'Issued', 'Withdrawn', 'Rejected'] as const
type Status = (typeof STATUSES)[number]
type Denoms = { d100: number; d200: number; d500: number }
type Hist = { at: string; by: string; text: string; diff?: { field: string; from: unknown; to: unknown }[] }
export type WlaIndentRow = {
  indentId: string
  sn?: number
  indentDate: string
  atmId: string
  siteId: string
  frId: string
  franchiseeName: string
  frMobile?: string
  branch?: string
  solId?: string
  wla: string
  indentAmountPaise: number
  revisedRequestedAmountPaise?: number
  denominations: Denoms
  requestedBy: string
  status: Status
  issuedAmountPaise?: number
  issuedDate?: string
  withdrawnAmountPaise?: number
  withdrawnDate?: string
  referenceNo: string
  remarks: string
  documentFileIds: string[]
  reviewedByName?: string
  reviewNote?: string
  approvedByName?: string
  rejectReason?: string
  createdByName: string
  history?: Hist[]
}
type Tiles = { total: number; counts: Record<Status, number>; indentPaise: number; issuedPaise: number; withdrawnPaise: number }
type ListRes = { items: WlaIndentRow[]; total: number; tiles: Tiles }
type OpenIndent = { indentId: string; indentDate: string; status: Status; indentAmountPaise: number }
type Lookup = { franchiseeName: string; frMobile: string; branch: string; solId: string; wla: string; openIndent: OpenIndent | null }
/** User-facing module name (17.12.2026); internal keys keep "WLA Indent". */
export const INDENT_LABEL = 'Axis Indent'

const TONE: Record<string, string> = { Approved: 'info', Issued: 'brand' }
const rs = (paise?: number | null) => fromPaise(paise)
const ddmmyyyy = (iso?: string) => fmtSheetDay(iso)
const notesTotal = (d: Denoms) => (d.d100 * 100 + d.d200 * 200 + d.d500 * 500) * 100
const TH = 'text-center'
const TD = 'text-center'

export default function WlaIndentPage() {
  const toast = useToast()
  opsMeIntelLoader.use()
  const canView = opsCan('WLA Indent', 'View')
  const canCreate = opsCan('WLA Indent', 'Create')
  const { values, page, update } = useUrlFilters(['from', 'to', 'status', 'wla', 'atm', 'q', 'sort', 'id'] as const)
  const [limit, setLimit] = usePageSize(25)
  const search = useDebouncedSearch(values.q, (q) => update({ q }, { replace: true }))
  const [byAtm, setByAtm] = useState(false)
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [wlas, setWlas] = useState<string[]>(['HPY'])
  const [editing, setEditing] = useState<WlaIndentRow | 'new' | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((n) => n + 1), [])

  const query = useMemo(
    () => ({
      from: values.from,
      to: values.to,
      status: values.status,
      wla: values.wla,
      atmId: values.atm,
      q: values.q,
      sort: values.sort,
      page,
      limit,
    }),
    [values.from, values.to, values.status, values.wla, values.atm, values.q, values.sort, page, limit],
  )
  useEffect(() => {
    if (!apiEnabled || !canView) return
    let live = true
    setLoading(true)
    get<ListRes>('/wla-indents', query)
      .then((r) => live && (setData(r), setError(null)))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false))
    return () => {
      live = false
    }
  }, [query, tick, canView])
  useEffect(() => {
    if (!apiEnabled || !canView) return
    get<{ wlas: string[] }>('/wla-indents/options')
      .then((r) => setWlas(r.wlas))
      .catch(() => undefined)
  }, [canView, tick])

  if (!canView) return <NoAccess what={INDENT_LABEL} />

  const exportAs = async (format: 'csv' | 'xlsx') => {
    const qs = new URLSearchParams(
      Object.entries({ ...query, format, page: '', limit: '' })
        .filter(([, v]) => v !== '' && v !== undefined)
        .map(([k, v]) => [k, String(v)]),
    )
    try {
      await downloadAuthed(`/wla-indents/export?${qs}`, `axis-indents.${format}`)
      toast.success(`Exported the Axis indents (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const sortKey = values.sort.replace(/^-/, '')
  const toggleSort = (k: string) => update({ sort: sortKey === k && !values.sort.startsWith('-') ? `-${k}` : k })
  const t = data?.tiles
  const items = data?.items ?? []
  const filtersOn = !!(values.q || values.status || values.wla || values.atm || values.from || values.to)
  // client list 17.12.2026, exactly in this order (the Excel / CSV export uses the same columns)
  const cols: { key: string; label: string; sort?: string }[] = [
    { key: 'sn', label: 'S.N.' },
    { key: 'date', label: 'Indent Date', sort: 'indentDate' },
    { key: 'atm', label: 'ATM ID', sort: 'atmId' },
    { key: 'fr', label: 'FR Name', sort: 'franchiseeName' },
    { key: 'mobile', label: 'Mobile' },
    { key: 'amt', label: 'Indent Amount', sort: 'indentAmountPaise' },
    { key: 'rreq', label: 'Revised Requested Amount', sort: 'revisedRequestedAmountPaise' },
    { key: 'riss', label: 'Revised Issued Amount', sort: 'issuedAmountPaise' },
    { key: 'wd', label: 'Indent Withdrawn Amount', sort: 'withdrawnAmountPaise' },
    { key: 'status', label: 'Status', sort: 'status' },
    { key: 'branch', label: 'Branch', sort: 'branch' },
    { key: 'sol', label: 'Sol ID', sort: 'solId' },
  ]

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info="Axis cash indents per ATM: save, view, submit; Finance reviews, Admin approves, Operations records the issue and the withdrawal."
        title={INDENT_LABEL}
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: INDENT_LABEL }]}
        actions={
          apiEnabled ? (
            <span className="flex gap-2">
              <Button variant="secondary" size="sm" icon="refresh" onClick={reload}>
                Refresh
              </Button>
              {canCreate ? (
                <>
                  <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setByAtm(true)}>
                    Edit by ATM ID
                  </Button>
                  <Button size="sm" icon="plus" onClick={() => setEditing('new')}>
                    New indent
                  </Button>
                </>
              ) : null}
            </span>
          ) : null
        }
      />
      {!apiEnabled ? (
        <Alert tone="info">Axis indents are kept on the server. Connect the backend (VITE_API_URL) to use this page.</Alert>
      ) : (
        <>
          <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard
              label="Indents"
              value={t?.total}
              icon="listChecks"
              tone="brand"
              loading={!t}
              hint={t ? `${rs(t.indentPaise)} indented` : undefined}
            />
            <StatCard label="Raised (to approve)" value={t?.counts.Raised} icon="clock" tone="warning" loading={!t} />
            <StatCard label="Approved (to issue)" value={t?.counts.Approved} icon="checkCircle" tone="info" loading={!t} />
            <StatCard
              label="Issued"
              value={t ? rs(t.issuedPaise) : undefined}
              icon="banknote"
              tone="success"
              loading={!t}
              hint={t ? `${t.counts.Issued + t.counts.Withdrawn} indents` : undefined}
            />
            <StatCard
              label="Withdrawn"
              value={t ? rs(t.withdrawnPaise) : undefined}
              icon="wallet"
              tone="neutral"
              loading={!t}
              hint={t ? `${t.counts.Withdrawn} indents` : undefined}
            />
          </div>

          <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
            <ListBar
              count={data?.total ?? 0}
              noun={['indent', 'indents']}
              loading={loading}
              view={
                <Select
                  className="w-48! shrink-0"
                  value={values.status}
                  onChange={onSelect((status) => update({ status }))}
                  aria-label="Status"
                >
                  <option value="">All statuses</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                      {t ? ` (${t.counts[s] ?? 0})` : ''}
                    </option>
                  ))}
                </Select>
              }
              search={{
                value: search.draft,
                onChange: search.onChange,
                placeholder: 'Search indent no., ATM, FR name, mobile, branch, Sol ID, reference…',
                label: 'Search',
              }}
            >
              <FiltersButton
                count={[values.atm, values.from, values.to, values.wla].filter(Boolean).length}
                onReset={() => {
                  search.reset()
                  update({ q: '', status: '', wla: '', atm: '', from: '', to: '' })
                }}
              >
                <FilterField label="ATM ID">
                  <FilterText
                    className="font-mono uppercase"
                    value={values.atm}
                    onCommit={(atm) => update({ atm: atm.toUpperCase() }, { replace: true })}
                    placeholder="ATM ID"
                    aria-label="ATM ID"
                    title="ATM ID (starts with)"
                  />
                </FilterField>
                <FilterField label="Indent date">
                  <span className="flex items-center gap-1.5">
                    <Input
                      type="date"
                      className="min-w-0 flex-1"
                      value={values.from}
                      max={values.to || undefined}
                      onChange={onSelect((from) => update({ from }))}
                      aria-label="Indent date from"
                      title="Indent date from"
                    />
                    <Input
                      type="date"
                      className="min-w-0 flex-1"
                      value={values.to}
                      min={values.from || undefined}
                      onChange={onSelect((to) => update({ to }))}
                      aria-label="Indent date to"
                      title="Indent date to"
                    />
                  </span>
                </FilterField>
                <FilterField label="WLA">
                  <Select value={values.wla} onChange={onSelect((wla) => update({ wla }))} aria-label="WLA">
                    <option value="">All WLAs</option>
                    {wlas.map((w) => (
                      <option key={w} value={w}>
                        {w}
                      </option>
                    ))}
                  </Select>
                </FilterField>
              </FiltersButton>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('xlsx')}
              >
                Export Excel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                className="shrink-0"
                disabled={!data?.total}
                onClick={() => void exportAs('csv')}
              >
                Export CSV
              </Button>
            </ListBar>
            {error && !data ? (
              <ErrorState message={error} onRetry={reload} />
            ) : (
              <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
                <Table minWidth={1400}>
                  <thead className="sticky top-0 z-10">
                    <tr>
                      {cols.map((c) => (
                        <th
                          key={c.key}
                          className={c.key === 'atm' ? `${TH} pin-cell` : TH}
                          aria-sort={c.sort && sortKey === c.sort ? (values.sort.startsWith('-') ? 'descending' : 'ascending') : undefined}
                        >
                          {c.sort ? (
                            <SortHeader label={c.label} dir={sortDir(values.sort, c.sort)} onSort={() => toggleSort(c.sort!)} />
                          ) : (
                            c.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {!data ? (
                      <tr>
                        <td colSpan={cols.length} className="py-12 text-center text-muted">
                          <Spinner size={20} />
                        </td>
                      </tr>
                    ) : !items.length ? (
                      <tr>
                        <td colSpan={cols.length} className="py-12 text-center">
                          <Icon name="send" size={28} className="mx-auto mb-2 text-subtle" />
                          <p className="font-medium text-ink-soft">{filtersOn ? 'No matching indents' : 'No Axis indents yet'}</p>
                          <p className="mt-0.5 text-label text-muted">
                            {canCreate && !filtersOn ? 'Use “New indent” to raise one.' : 'Try other filters.'}
                          </p>
                        </td>
                      </tr>
                    ) : (
                      items.map((r) => (
                        <tr
                          key={r.indentId}
                          className="cursor-pointer transition-colors hover:bg-brand-50/50"
                          onClick={() => update({ id: r.indentId }, { replace: true })}
                        >
                          <td className={`${TD} tabular-nums text-ink-soft`} title={r.indentId}>
                            {r.sn}
                          </td>
                          <td className={`${TD} whitespace-nowrap tabular-nums`}>{ddmmyyyy(r.indentDate)}</td>
                          <td
                            className={`${TD} pin-cell font-mono font-semibold text-brand-700`}
                            title={`${r.indentId} · Site ${r.siteId}`}
                          >
                            {r.atmId}
                          </td>
                          <td className={`${TD} text-left font-medium text-ink`}>{r.franchiseeName}</td>
                          <td className={`${TD} tabular-nums text-ink-soft`}>{r.frMobile || '—'}</td>
                          <td className={`${TD} text-right tabular-nums font-semibold`}>{rs(r.indentAmountPaise)}</td>
                          <td className={`${TD} text-right tabular-nums`}>{rs(r.revisedRequestedAmountPaise)}</td>
                          <td
                            className={`${TD} text-right tabular-nums`}
                            title={r.issuedDate ? `Issued on ${ddmmyyyy(r.issuedDate)}` : undefined}
                          >
                            {rs(r.issuedAmountPaise)}
                          </td>
                          <td
                            className={`${TD} text-right tabular-nums`}
                            title={r.withdrawnDate ? `Withdrawn on ${ddmmyyyy(r.withdrawnDate)}` : undefined}
                          >
                            {rs(r.withdrawnAmountPaise)}
                          </td>
                          <td className={TD}>
                            <StatusBadge value={r.status} map={TONE} />
                          </td>
                          <td className={`${TD} text-ink-soft`}>{r.branch || '—'}</td>
                          <td className={`${TD} tabular-nums text-ink-soft`}>{r.solId || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </Table>
              </div>
            )}
            {(data?.total ?? 0) > limit ? (
              <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
            ) : null}
          </Card>
        </>
      )}
      {byAtm ? (
        <EditByAtm
          onClose={() => setByAtm(false)}
          onOpen={(r) => {
            setByAtm(false)
            if (r.status === 'Draft' || r.status === 'Rejected') setEditing(r)
            else update({ id: r.indentId }, { replace: true })
          }}
        />
      ) : null}
      {editing ? (
        <IndentForm
          row={editing === 'new' ? null : editing}
          wlas={wlas}
          onSwitch={(r) => {
            if (r.status === 'Draft' || r.status === 'Rejected') return setEditing(r)
            setEditing(null)
            update({ id: r.indentId }, { replace: true })
          }}
          onClose={() => setEditing(null)}
          onSaved={(r) => {
            setEditing(null)
            reload()
            update({ id: r.indentId }, { replace: true })
          }}
        />
      ) : null}
      {values.id && !editing ? (
        <IndentView id={values.id} onClose={() => update({ id: '' }, { replace: true })} onEdit={(r) => setEditing(r)} onChanged={reload} />
      ) : null}
    </div>
  )
}

/**
 * "Edit by ATM ID" (17.12.2026): type / pick the ATM ID → its open indent (Draft / Rejected = edit form; Raised = view,
 * where the requested amount can be revised). The FR name, mobile, branch and Sol ID come from the masters.
 */
function EditByAtm({ onClose, onOpen }: { onClose: () => void; onOpen: (r: WlaIndentRow) => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const [atm, setAtm] = useState('')
  const [busy, setBusy] = useState(false)
  const [none, setNone] = useState<string | null>(null)
  const go = async (v = atm) => {
    const a = v.trim().toUpperCase()
    if (!a) return toast.error('Enter the ATM ID')
    setBusy(true)
    setNone(null)
    try {
      onOpen(await get<WlaIndentRow>(`/wla-indents/open/${encodeURIComponent(a)}`))
    } catch (e) {
      const msg = (e as Error).message
      if (/open axis indent/i.test(msg)) setNone(`${a} has no open indent (Draft, Rejected or Raised). Use “New indent” to raise one.`)
      else toast.error(msg)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      title="Edit by ATM ID"
      description="Opens the ATM’s open indent: Draft / Rejected indents are edited, a Raised one can have its requested amount revised."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="eye" variant="brand-outline" loading={busy} onClick={() => void go()}>
            Open indent
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <AtmSearch sites={sites} value={atm} onChange={setAtm} onPick={(s) => (setAtm(s.atmId), void go(s.atmId))} />
        {none ? <Alert tone="info">{none}</Alert> : null}
      </div>
    </Modal>
  )
}

/** Save (Draft): ATM from the Site Master, note counts (amount = their total) or the amount alone. */
function IndentForm({
  row,
  wlas,
  onClose,
  onSaved,
  onSwitch,
}: {
  row: WlaIndentRow | null
  wlas: string[]
  onClose: () => void
  onSaved: (r: WlaIndentRow) => void
  onSwitch: (r: WlaIndentRow) => void
}) {
  const toast = useToast()
  const { sites } = useSites()
  const [atm, setAtm] = useState(row?.atmId ?? '')
  const [site, setSite] = useState<Site | undefined>()
  const [fr, setFr] = useState(row?.franchiseeName ?? '')
  const [info, setInfo] = useState({ frMobile: row?.frMobile ?? '', branch: row?.branch ?? '', solId: row?.solId ?? '' })
  const [openIndent, setOpenIndent] = useState<OpenIndent | null>(null)
  const [revised, setRevised] = useState(row?.revisedRequestedAmountPaise ? String(row.revisedRequestedAmountPaise / 100) : '')
  const [date, setDate] = useState(row?.indentDate ?? todayIso())
  const [wla, setWla] = useState(row?.wla ?? 'HPY')
  const [den, setDen] = useState<Denoms>(row?.denominations ?? { d100: 0, d200: 0, d500: 0 })
  const [amount, setAmount] = useState(
    row && !notesTotal(row.denominations ?? { d100: 0, d200: 0, d500: 0 }) ? String(row.indentAmountPaise / 100) : '',
  )
  const [requestedBy, setRequestedBy] = useState(row?.requestedBy ?? '')
  const [referenceNo, setReferenceNo] = useState(row?.referenceNo ?? '')
  const [remarks, setRemarks] = useState(row?.remarks ?? '')
  const [docs, setDocs] = useState<string[]>(row?.documentFileIds ?? [])
  const [busy, setBusy] = useState(false)
  const byNotes = notesTotal(den)

  const pick = (s: Site | undefined, typed: string) => {
    setSite(s)
    setAtm(s ? s.atmId : typed)
    setFr('')
    setInfo({ frMobile: '', branch: '', solId: '' })
    setOpenIndent(null)
    if (!s) return
    get<Lookup>(`/wla-indents/lookup/${encodeURIComponent(s.atmId)}`)
      .then((r) => {
        setFr(r.franchiseeName)
        setInfo({ frMobile: r.frMobile, branch: r.branch, solId: r.solId })
        if (!row) setWla(r.wla)
        // edit by ATM ID: the ATM already has an open indent (other than the one being edited)
        if (r.openIndent && r.openIndent.indentId !== row?.indentId) setOpenIndent(r.openIndent)
      })
      .catch((e: Error) => toast.error(e.message))
  }
  const switchTo = async (id: string) => {
    try {
      onSwitch(await apiCall(() => get<WlaIndentRow>(`/wla-indents/${encodeURIComponent(id)}`), 'Could not open the indent'))
    } catch {
      /* toast shown */
    }
  }
  const save = async (submit: boolean) => {
    const s = site ?? resolveSite(atm)
    if (!s && !row) return toast.error(atm.trim() ? `ATM "${atm.trim()}" was not found in the Site Master` : 'Pick the ATM ID')
    const typed = amount.trim() ? Math.round(Number(amount) * 100) : undefined
    if (!byNotes && (!typed || Number.isNaN(typed) || typed <= 0)) return toast.error('Enter the note counts or the indent amount')
    const rev = revised.trim() ? Math.round(Number(revised) * 100) : undefined
    if (rev !== undefined && (Number.isNaN(rev) || rev <= 0)) return toast.error('Enter a valid revised requested amount')
    const body = {
      atmOrSite: s?.atmId ?? row?.atmId,
      indentDate: date,
      wla: wla.trim() || undefined,
      denominations: den,
      indentAmountPaise: byNotes ? undefined : typed,
      // blank on an edit clears a revised amount set before (create: omitted)
      revisedRequestedAmountPaise: rev ?? (row?.revisedRequestedAmountPaise ? null : undefined),
      requestedBy: requestedBy.trim() || undefined,
      referenceNo: referenceNo.trim(),
      remarks: remarks.trim(),
      documentFileIds: docs,
    }
    setBusy(true)
    try {
      const r = row
        ? await apiCall(() => patch<WlaIndentRow>(`/wla-indents/${encodeURIComponent(row.indentId)}`, body), 'Could not save the indent')
        : await apiCall(() => post<WlaIndentRow>('/wla-indents', { ...body, submit }), 'Could not save the indent')
      toast.success(submit ? `${r.indentId} raised` : `${r.indentId} saved as draft`)
      onSaved(r)
    } catch {
      setBusy(false)
    }
  }
  const upload = async (f: File) => {
    try {
      const up = await apiCall(() => uploadFile(f, { entity: 'WlaIndent', purpose: 'wla-indent' }), 'Upload failed')
      setDocs((d) => [...d, up.fileId])
    } catch {
      /* toast shown */
    }
  }
  const count = (k: keyof Denoms) => (
    <Field label={`₹${k.slice(1)} notes`}>
      <Input
        type="number"
        min={0}
        inputMode="numeric"
        value={den[k] || ''}
        placeholder="0"
        onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
          setDen((d) => ({ ...d, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))
        }
      />
    </Field>
  )
  return (
    <Modal
      open
      size="lg"
      title={row ? `Edit ${row.indentId}` : 'New Axis indent'}
      description="FR name, mobile, branch and Sol ID come from the Site Master / Axis account mapping. With note counts the indent amount is their total."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" variant={row ? 'primary' : 'secondary'} loading={busy} onClick={() => void save(false)}>
            Save
          </Button>
          {row ? null : (
            <Button icon="check" loading={busy} onClick={() => void save(true)}>
              Save &amp; submit
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AtmSearch
          sites={sites}
          value={atm}
          pickedSiteId={site?.siteId}
          onChange={(v) => pick(resolveSite(v), v)}
          onPick={(s) => pick(s, s.atmId)}
        />
        <Field label="FR Name">
          <Input value={fr} readOnly placeholder="Filled after picking the ATM" />
        </Field>
        {openIndent ? (
          <Alert tone="warning" className="sm:col-span-2">
            <span className="flex flex-wrap items-center gap-2">
              {atm} already has an open indent {openIndent.indentId} ({openIndent.status}, {ddmmyyyy(openIndent.indentDate)},{' '}
              {rs(openIndent.indentAmountPaise)}).
              <Button size="sm" variant="secondary" icon="edit" onClick={() => void switchTo(openIndent.indentId)}>
                {openIndent.status === 'Raised' ? 'Open it' : 'Edit it instead'}
              </Button>
            </span>
          </Alert>
        ) : null}
        <Field label="Mobile">
          <Input value={info.frMobile} readOnly placeholder="FR mobile" />
        </Field>
        <Field label="Branch / Sol ID" hint="Axis Indent account mapping">
          <Input value={[info.branch, info.solId].filter(Boolean).join(' · ')} readOnly placeholder="From the account mapping" />
        </Field>
        <Field label="Indent Date" required>
          <Input type="date" value={date} onChange={onSelect(setDate)} />
        </Field>
        <Field label="WLA" hint="Operator the cash is indented from">
          {/* admin-editable master 'wlaOperators' (HPY locked: the default); the indent's stored operator stays selectable */}
          <MasterSelect masterKey="wlaOperators" value={wla} onChange={setWla} current={row?.wla} fallback={wlas} />
        </Field>
        {count('d100')}
        {count('d200')}
        {count('d500')}
        <Field label="Indent Amount (₹)" required hint={byNotes ? 'Total of the notes' : 'Or enter the note counts'}>
          <Input
            inputMode="decimal"
            value={byNotes ? String(byNotes / 100) : amount}
            readOnly={!!byNotes}
            onChange={onSelect((v) => setAmount(v.replace(/[^\d.]/g, '')))}
          />
        </Field>
        <Field label="Revised Requested Amount (₹)" hint="Optional — caps the issued amount">
          <Input inputMode="decimal" value={revised} onChange={onSelect((v) => setRevised(v.replace(/[^\d.]/g, '')))} />
        </Field>
        <Field label="Requested By" hint="Blank = you">
          <Input value={requestedBy} onChange={onSelect(setRequestedBy)} />
        </Field>
        <Field label="Reference No.">
          <Input value={referenceNo} onChange={onSelect(setReferenceNo)} />
        </Field>
        <Field label="Remarks" className="sm:col-span-2">
          <Textarea rows={2} value={remarks} onChange={onSelect(setRemarks)} />
        </Field>
        <Field label="Documents" className="sm:col-span-2" hint={docs.length ? `${docs.length} attached` : 'Optional (PDF / image)'}>
          <FileDrop aria-label="Attach a document" onFiles={([f]) => void upload(f)} />
        </Field>
      </div>
    </Modal>
  )
}

/** View: details, history and the next step for the user's rights. */
function IndentView({
  id,
  onClose,
  onEdit,
  onChanged,
}: {
  id: string
  onClose: () => void
  onEdit: (r: WlaIndentRow) => void
  onChanged: () => void
}) {
  const toast = useToast()
  const [r, setR] = useState<WlaIndentRow | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [act, setAct] = useState<'review' | 'approve' | 'reject' | 'issue' | 'withdraw' | 'revise' | null>(null)
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayIso())
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [signKey, setSignKey] = useState(0)
  const { canChain } = useAccess()
  const load = useCallback(() => {
    get<WlaIndentRow>(`/wla-indents/${encodeURIComponent(id)}`)
      .then((x) => (setR(x), setErr(null)))
      .catch((e: Error) => setErr(e.message))
  }, [id])
  useEffect(load, [load])
  const can = {
    create: opsCan('WLA Indent', 'Create'),
    process: opsCan('WLA Indent', 'Process'),
    review: opsCan('WLA Indent', 'Review'),
    approve: opsCan('WLA Indent', 'Approve'),
  }
  // RBAC phase 6: chain ops.wla-indent.indent step buttons (legacy / shadow → today's opsCan rule, unchanged)
  const WLA = 'ops.wla-indent.indent'
  const chainReview = canChain(WLA, 'Review', can.review)
  // hide Approve for a user who already signed this round or may not sign the next step (the server would refuse)
  const signoff = useChainApproveState(WLA, r?.status === 'Raised' ? r.indentId : null, 'Approve', signKey)
  const chainApprove = canChain(WLA, 'Approve', can.approve) && !signoff.hide
  const chainReject = canChain(WLA, ['Approve', 'Review'], can.review || can.approve)
  const done = () => {
    setAct(null)
    setText('')
    setAmount('')
    load()
    onChanged()
    setSignKey((k) => k + 1)
  }
  const run = async (path: string, body: unknown, msg: string) => {
    setBusy(true)
    try {
      await apiCall(() => post(`/wla-indents/${encodeURIComponent(id)}/${path}`, body), 'Action failed')
      toast.success(msg)
      done()
    } catch (e) {
      /* toast shown (a 202 "approval recorded — waiting for the next approver" as info): close the step and re-read */
      handlePendingApproval(e, done)
    } finally {
      setBusy(false)
    }
  }
  const open = (a: NonNullable<typeof act>) => {
    setAct(a)
    setText('')
    setDate(todayIso())
    setAmount(
      r ? String(((a === 'withdraw' ? r.issuedAmountPaise : (r.revisedRequestedAmountPaise ?? r.indentAmountPaise)) ?? 0) / 100) : '',
    )
  }
  const paise = Math.round(Number(amount) * 100)
  const confirm = () => {
    if (act === 'review') return run('review', { note: text.trim() || undefined }, 'Review noted')
    if (act === 'approve') return run('approve', { note: text.trim() || undefined }, 'Indent approved')
    if (act === 'reject')
      return text.trim().length < 3 ? toast.error('Give the reason') : run('reject', { reason: text.trim() }, 'Indent rejected')
    if (!paise || Number.isNaN(paise) || paise <= 0) return toast.error('Enter the amount')
    if (act === 'revise') return run('revise', { revisedRequestedAmountPaise: paise }, 'Requested amount revised')
    if (act === 'issue')
      return run('issue', { issuedAmountPaise: paise, issuedDate: date, referenceNo: text.trim() || undefined }, 'Issue recorded')
    if (act === 'withdraw') return run('withdraw', { withdrawnAmountPaise: paise, withdrawnDate: date }, 'Withdrawal recorded')
  }
  const s = r?.status
  return (
    <Modal
      open
      size="xl"
      title={r ? `${r.indentId} · ${r.atmId}` : 'Axis indent'}
      description={r ? `${r.franchiseeName} · ${ddmmyyyy(r.indentDate)}` : undefined}
      onClose={onClose}
      footer={
        r ? (
          <>
            <Button icon="x" variant="secondary" onClick={onClose}>
              Close
            </Button>
            {can.create && (s === 'Draft' || s === 'Rejected') ? (
              <Button variant="edit-outline" icon="edit" onClick={() => onEdit(r)}>
                Edit
              </Button>
            ) : null}
            {can.create && (s === 'Draft' || s === 'Rejected') ? (
              <Button icon="send" loading={busy} onClick={() => void run('submit', {}, `${r.indentId} raised`)}>
                Submit
              </Button>
            ) : null}
            {s === 'Raised' && can.create ? (
              <Button icon="edit" variant="edit-outline" onClick={() => open('revise')}>
                Revise amount
              </Button>
            ) : null}
            {s === 'Raised' && chainReview ? (
              <Button icon="eye" variant="brand-outline" onClick={() => open('review')}>
                Review
              </Button>
            ) : null}
            {s === 'Raised' && chainReject ? (
              <Button icon="x" variant="danger-outline" onClick={() => open('reject')}>
                Reject
              </Button>
            ) : null}
            {s === 'Raised' && chainApprove ? (
              <Button icon="check" variant="success-outline" onClick={() => open('approve')}>
                Approve
              </Button>
            ) : null}
            {s === 'Approved' && can.process ? (
              <Button icon="check" onClick={() => open('issue')}>
                Record issue
              </Button>
            ) : null}
            {s === 'Issued' && can.process ? (
              <Button icon="check" onClick={() => open('withdraw')}>
                Record withdrawal
              </Button>
            ) : null}
          </>
        ) : null
      }
    >
      {err ? (
        <ErrorState message={err} onRetry={load} />
      ) : !r ? (
        <div className="py-10 text-center">
          <Spinner size={20} />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <StatusBadge value={r.status} map={TONE} />
            {r.rejectReason && r.status === 'Rejected' ? (
              <span className="text-label text-rose-700">Rejected: {r.rejectReason}</span>
            ) : null}
          </div>
          {r.status === 'Raised' ? <ChainSignoffs chain={WLA} refId={r.indentId} data={signoff.signoffs} /> : null}
          {r.status === 'Raised' && signoff.reason ? <p className="text-label text-muted">{signoff.reason}</p> : null}
          <Card>
            <DetailList
              items={[
                { label: 'ATM / Site', value: `${r.atmId} · ${r.siteId}` },
                { label: 'FR Name', value: r.franchiseeName },
                { label: 'Mobile', value: r.frMobile || null },
                { label: 'Branch / Sol ID', value: [r.branch, r.solId].filter(Boolean).join(' · ') || null },
                { label: 'WLA', value: r.wla },
                { label: 'Indent Date', value: ddmmyyyy(r.indentDate) },
                { label: 'Indent Amount', value: rs(r.indentAmountPaise) },
                {
                  label: 'Revised Requested Amount',
                  value: r.revisedRequestedAmountPaise != null ? rs(r.revisedRequestedAmountPaise) : null,
                },
                {
                  label: 'Notes (100 / 200 / 500)',
                  value: `${r.denominations?.d100 ?? 0} / ${r.denominations?.d200 ?? 0} / ${r.denominations?.d500 ?? 0}`,
                },
                { label: 'Requested By', value: r.requestedBy },
                {
                  label: 'Revised Issued Amount',
                  value: r.issuedAmountPaise != null ? `${rs(r.issuedAmountPaise)} on ${ddmmyyyy(r.issuedDate)}` : null,
                },
                {
                  label: 'Indent Withdrawn Amount',
                  value: r.withdrawnAmountPaise != null ? `${rs(r.withdrawnAmountPaise)} on ${ddmmyyyy(r.withdrawnDate)}` : null,
                },
                { label: 'Reference No.', value: r.referenceNo || null },
                {
                  label: 'Finance review',
                  value: r.reviewedByName ? `${r.reviewedByName}${r.reviewNote ? ` — ${r.reviewNote}` : ''}` : null,
                },
                { label: 'Approved by', value: r.approvedByName ?? null },
                { label: 'Remarks', value: r.remarks || null },
                { label: 'Documents', value: r.documentFileIds?.length ? `${r.documentFileIds.length} attached` : null },
              ]}
            />
          </Card>
          {act ? (
            <Card className="space-y-2 p-3">
              <p className="text-body font-semibold text-ink">
                {
                  {
                    review: 'Finance review',
                    approve: 'Approve indent',
                    reject: 'Reject indent',
                    issue: 'Record issue',
                    withdraw: 'Record withdrawal',
                    revise: 'Revise the requested amount',
                  }[act]
                }
              </p>
              {act === 'revise' ? (
                <Field label="Revised requested amount (₹)" required hint="The issued amount cannot exceed it">
                  <Input inputMode="decimal" value={amount} onChange={onSelect((v) => setAmount(v.replace(/[^\d.]/g, '')))} />
                </Field>
              ) : act === 'issue' || act === 'withdraw' ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label={act === 'issue' ? 'Revised issued amount (₹)' : 'Withdrawn amount (₹)'} required>
                    <Input inputMode="decimal" value={amount} onChange={onSelect((v) => setAmount(v.replace(/[^\d.]/g, '')))} />
                  </Field>
                  <Field label={act === 'issue' ? 'Issued date' : 'Withdrawn date'}>
                    <Input type="date" value={date} onChange={onSelect(setDate)} />
                  </Field>
                  {act === 'issue' ? (
                    <Field label="Reference No.">
                      <Input value={text} onChange={onSelect(setText)} placeholder={r.referenceNo || ''} />
                    </Field>
                  ) : null}
                </div>
              ) : (
                <Field label={act === 'reject' ? 'Reason' : 'Note'} required={act === 'reject'}>
                  <Textarea rows={2} value={text} onChange={onSelect(setText)} />
                </Field>
              )}
              <div className="flex justify-end gap-2">
                <Button variant="danger-outline" icon="x" size="sm" onClick={() => setAct(null)}>
                  Cancel
                </Button>
                <Button
                  icon="check"
                  size="sm"
                  variant={act === 'reject' ? 'danger' : 'primary'}
                  loading={busy}
                  onClick={() => void confirm()}
                >
                  Confirm
                </Button>
              </div>
            </Card>
          ) : null}
          <Card className="p-3">
            <p className="mb-2 text-label font-semibold tracking-wide text-muted uppercase">History</p>
            <Timeline oldestFirst items={r.history ?? []} />
          </Card>
        </div>
      )}
    </Modal>
  )
}
