// WLA Indent (`/operations/wla-indent`, client spec "Final Draft for Web CRM – 14.11.2026": dedicated page & database).
// Cash indent requests to the WLA per ATM and Indent Date with ₹100 / ₹200 / ₹500 note counts. Flow like the other
// pages: Save (Draft) → View → Submit (Raised) → Finance review / Admin approval → Operations issue → withdrawal.
// Tiles, search / date / status / WLA filters, Excel / CSV export and the row history (who / when / what) come from
// /wla-indents. Rights: Operations matrix module "WLA Indent" (View · Create · Process = issue / withdraw · Review · Approve).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { apiEnabled, get, patch, post, uploadFile } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { useAccess } from '@/lib/access'
import { ChainSignoffs, handlePendingApproval } from '~/shell/ChainSignoffs'
import { downloadAuthed } from '@/data/docsApi'
import { useSites, type Site } from '@/data/network'
import { opsCan, opsMeIntelLoader } from '@/pages/operations/intel/opsData'
import { resolveSite } from '~/lib/siteRef'
import { Alert, Badge, Button, Card, DetailList, ErrorState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Spinner, StatCard, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { usePageSize, useUrlFilters } from '~/lib/listState'
import { MasterSelect } from '~/lib/MasterSelect'
import { NoAccess, onSelect, todayIso } from '../shared'
import { AtmSearch } from '../sumitForm'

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
  wla: string
  indentAmountPaise: number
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

const TONE: Record<Status, string> = { Draft: 'neutral', Raised: 'warning', Approved: 'info', Issued: 'brand', Withdrawn: 'success', Rejected: 'danger' }
const rs = (p?: number | null) => (p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`)
const ddmmyyyy = (iso?: string) => (iso ? iso.split('-').reverse().join('-') : '—')
const notesTotal = (d: Denoms) => (d.d100 * 100 + d.d200 * 200 + d.d500 * 500) * 100
const TH = 'border-r border-white/15 px-3 py-3 text-center text-[12px] font-bold tracking-wider uppercase last:border-r-0 whitespace-nowrap'
const TD = 'border-r border-line px-3 py-2 text-center last:border-r-0'

export default function WlaIndentPage() {
  const toast = useToast()
  opsMeIntelLoader.use()
  const canView = opsCan('WLA Indent', 'View')
  const canCreate = opsCan('WLA Indent', 'Create')
  const { values, page, update } = useUrlFilters(['from', 'to', 'status', 'wla', 'q', 'sort', 'id'] as const)
  const [limit, setLimit] = usePageSize(25)
  const [draft, setDraft] = useState(values.q)
  useEffect(() => setDraft(values.q), [values.q])
  const [data, setData] = useState<ListRes | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [wlas, setWlas] = useState<string[]>(['HPY'])
  const [editing, setEditing] = useState<WlaIndentRow | 'new' | null>(null)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((n) => n + 1), [])

  const query = useMemo(() => ({ from: values.from, to: values.to, status: values.status, wla: values.wla, q: values.q, sort: values.sort, page, limit }), [values.from, values.to, values.status, values.wla, values.q, values.sort, page, limit])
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
    get<{ wlas: string[] }>('/wla-indents/options').then((r) => setWlas(r.wlas)).catch(() => undefined)
  }, [canView, tick])

  if (!canView) return <NoAccess what="WLA Indent" />

  const exportAs = async (format: 'csv' | 'xlsx') => {
    const qs = new URLSearchParams(Object.entries({ ...query, format, page: '', limit: '' }).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => [k, String(v)]))
    try {
      await downloadAuthed(`/wla-indents/export?${qs}`, `wla-indents.${format}`)
      toast.success(`Exported the WLA indents (${format === 'xlsx' ? 'Excel' : 'CSV'})`)
    } catch (e) {
      toast.error((e as Error).message)
    }
  }
  const sortKey = values.sort.replace(/^-/, '')
  const toggleSort = (k: string) => update({ sort: sortKey === k && !values.sort.startsWith('-') ? `-${k}` : k })
  const t = data?.tiles
  const items = data?.items ?? []
  const filtersOn = !!(values.q || values.status || values.wla || values.from || values.to)
  const cols: { key: string; label: string; sort?: string }[] = [
    { key: 'sn', label: 'S.N.' }, { key: 'id', label: 'Indent No.' }, { key: 'date', label: 'Indent Date', sort: 'indentDate' }, { key: 'atm', label: 'ATM ID', sort: 'atmId' }, { key: 'site', label: 'Site ID' },
    { key: 'fr', label: 'FR Name', sort: 'franchiseeName' }, { key: 'wla', label: 'WLA', sort: 'wla' }, { key: 'amt', label: 'Indent Amount', sort: 'indentAmountPaise' }, { key: 'notes', label: '100 / 200 / 500' },
    { key: 'by', label: 'Requested By' }, { key: 'status', label: 'Status', sort: 'status' }, { key: 'issued', label: 'Issued', sort: 'issuedDate' }, { key: 'wd', label: 'Withdrawn' }, { key: 'ref', label: 'Reference No.' },
  ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-3">
      <PageHeader
        title="WLA Indent"
        singleLine
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'WLA Indent' }]}
        actions={
          canCreate && apiEnabled ? (
            <Button icon="plus" onClick={() => setEditing('new')}>
              New indent
            </Button>
          ) : null
        }
      />
      <p className="-mt-3 text-[13px] text-muted">Cash indents to the WLA per ATM: save, view, submit; Finance reviews, Admin approves, Operations records the issue and the withdrawal.</p>
      {!apiEnabled ? (
        <Alert tone="info">WLA indents are kept on the server. Connect the backend (VITE_API_URL) to use this page.</Alert>
      ) : (
        <>
          <div className="grid shrink-0 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard label="Indents" value={t?.total} icon="listChecks" tone="brand" loading={!t} hint={t ? `${rs(t.indentPaise)} indented` : undefined} />
            <StatCard label="Raised (to approve)" value={t?.counts.Raised} icon="clock" tone="warning" loading={!t} />
            <StatCard label="Approved (to issue)" value={t?.counts.Approved} icon="checkCircle" tone="info" loading={!t} />
            <StatCard label="Issued" value={t ? rs(t.issuedPaise) : undefined} icon="banknote" tone="success" loading={!t} hint={t ? `${t.counts.Issued + t.counts.Withdrawn} indents` : undefined} />
            <StatCard label="Withdrawn" value={t ? rs(t.withdrawnPaise) : undefined} icon="wallet" tone="neutral" loading={!t} hint={t ? `${t.counts.Withdrawn} indents` : undefined} />
          </div>

          <Card className="shrink-0 p-3">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                update({ q: draft.trim() })
              }}
            >
              <SearchInput className="min-w-56 flex-1" value={draft} onChange={setDraft} placeholder="Indent no., ATM, site, FR name, reference, remarks…" aria-label="Search" />
              <Input type="date" className="w-36" value={values.from} max={values.to || undefined} onChange={onSelect((from) => update({ from }))} aria-label="Indent date from" title="Indent date from" />
              <Input type="date" className="w-36" value={values.to} min={values.from || undefined} onChange={onSelect((to) => update({ to }))} aria-label="Indent date to" title="Indent date to" />
              <Select className="w-36" value={values.status} onChange={onSelect((status) => update({ status }))} aria-label="Status">
                <option value="">All statuses</option>
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                    {t ? ` (${t.counts[s] ?? 0})` : ''}
                  </option>
                ))}
              </Select>
              <Select className="w-36" value={values.wla} onChange={onSelect((wla) => update({ wla }))} aria-label="WLA">
                <option value="">All WLAs</option>
                {wlas.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </Select>
              <Button type="submit" size="sm">
                Apply
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!filtersOn && !draft}
                onClick={() => {
                  setDraft('')
                  update({ q: '', status: '', wla: '', from: '', to: '' })
                }}
              >
                Reset
              </Button>
            </form>
          </Card>

          <Card className="flex min-h-72 flex-1 flex-col overflow-hidden p-4">
            <div className="mb-3 flex shrink-0 items-center gap-2.5 border-b border-line pb-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-brand-200 bg-brand-50 text-brand-600">
                <Icon name="send" size={16} />
              </span>
              <h2 className="text-[16px] font-bold tracking-tight text-ink">WLA Indent Database</h2>
              {loading ? <Spinner size={14} /> : null}
              <span className="ml-auto flex gap-2">
                <Button variant="secondary" size="sm" icon="download" disabled={!data?.total} onClick={() => void exportAs('xlsx')}>
                  Export Excel
                </Button>
                <Button variant="secondary" size="sm" icon="download" disabled={!data?.total} onClick={() => void exportAs('csv')}>
                  Export CSV
                </Button>
              </span>
            </div>
            {error && !data ? (
              <ErrorState message={error} onRetry={reload} />
            ) : (
              <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-navy-900/30">
                <table className="w-full min-w-[1300px] border-collapse text-[13px]">
                  <thead className="sticky top-0 z-10">
                    <tr className="bg-navy-900 text-white">
                      {cols.map((c) => (
                        <th key={c.key} className={TH} aria-sort={c.sort && sortKey === c.sort ? (values.sort.startsWith('-') ? 'descending' : 'ascending') : undefined}>
                          {c.sort ? (
                            <button type="button" onClick={() => toggleSort(c.sort!)} className="inline-flex items-center gap-1 uppercase hover:text-brand-200">
                              {c.label}
                              <Icon name={sortKey === c.sort ? 'chevronDown' : 'chevronsUpDown'} size={12} className={sortKey === c.sort && !values.sort.startsWith('-') ? 'rotate-180' : ''} />
                            </button>
                          ) : (
                            c.label
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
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
                          <p className="font-medium text-ink-soft">{filtersOn ? 'No matching indents' : 'No WLA indents yet'}</p>
                          <p className="mt-0.5 text-[12px] text-muted">{canCreate && !filtersOn ? 'Use “New indent” to raise one.' : 'Try other filters.'}</p>
                        </td>
                      </tr>
                    ) : (
                      items.map((r) => (
                        <tr key={r.indentId} className="cursor-pointer transition-colors hover:bg-brand-50/50" onClick={() => update({ id: r.indentId }, { replace: true })}>
                          <td className={`${TD} tabular-nums text-ink-soft`}>{r.sn}</td>
                          <td className={`${TD} font-mono font-semibold text-brand-700`}>{r.indentId}</td>
                          <td className={`${TD} whitespace-nowrap tabular-nums`}>{ddmmyyyy(r.indentDate)}</td>
                          <td className={`${TD} font-mono font-semibold text-ink`}>{r.atmId}</td>
                          <td className={`${TD} text-ink-soft`}>{r.siteId}</td>
                          <td className={`${TD} text-left font-medium text-ink`}>{r.franchiseeName}</td>
                          <td className={TD}>{r.wla}</td>
                          <td className={`${TD} text-right tabular-nums font-semibold`}>{rs(r.indentAmountPaise)}</td>
                          <td className={`${TD} tabular-nums text-ink-soft`}>
                            {r.denominations ? `${r.denominations.d100} / ${r.denominations.d200} / ${r.denominations.d500}` : '—'}
                          </td>
                          <td className={`${TD} text-ink-soft`}>{r.requestedBy || '—'}</td>
                          <td className={TD}>
                            <Badge tone={TONE[r.status]} dot>
                              {r.status}
                            </Badge>
                          </td>
                          <td className={`${TD} whitespace-nowrap tabular-nums`}>{r.issuedAmountPaise != null ? `${rs(r.issuedAmountPaise)} · ${ddmmyyyy(r.issuedDate)}` : '—'}</td>
                          <td className={`${TD} whitespace-nowrap tabular-nums`}>{r.withdrawnAmountPaise != null ? rs(r.withdrawnAmountPaise) : '—'}</td>
                          <td className={`${TD} text-ink-soft`}>{r.referenceNo || '—'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
            {(data?.total ?? 0) > limit ? <Pagination page={page} limit={limit} total={data!.total} onPage={(p: number) => update({ page: p })} onLimit={setLimit} /> : null}
          </Card>
        </>
      )}
      {editing ? (
        <IndentForm
          row={editing === 'new' ? null : editing}
          wlas={wlas}
          onClose={() => setEditing(null)}
          onSaved={(r) => {
            setEditing(null)
            reload()
            update({ id: r.indentId }, { replace: true })
          }}
        />
      ) : null}
      {values.id && !editing ? (
        <IndentView
          id={values.id}
          onClose={() => update({ id: '' }, { replace: true })}
          onEdit={(r) => setEditing(r)}
          onChanged={reload}
        />
      ) : null}
    </div>
  )
}

/** Save (Draft): ATM from the Site Master, note counts (amount = their total) or the amount alone. */
function IndentForm({ row, wlas, onClose, onSaved }: { row: WlaIndentRow | null; wlas: string[]; onClose: () => void; onSaved: (r: WlaIndentRow) => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const [atm, setAtm] = useState(row?.atmId ?? '')
  const [site, setSite] = useState<Site | undefined>()
  const [fr, setFr] = useState(row?.franchiseeName ?? '')
  const [date, setDate] = useState(row?.indentDate ?? todayIso())
  const [wla, setWla] = useState(row?.wla ?? 'HPY')
  const [den, setDen] = useState<Denoms>(row?.denominations ?? { d100: 0, d200: 0, d500: 0 })
  const [amount, setAmount] = useState(row && !notesTotal(row.denominations ?? { d100: 0, d200: 0, d500: 0 }) ? String(row.indentAmountPaise / 100) : '')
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
    if (!s) return
    get<{ franchiseeName: string; wla: string }>(`/wla-indents/lookup/${encodeURIComponent(s.atmId)}`)
      .then((r) => {
        setFr(r.franchiseeName)
        if (!row) setWla(r.wla)
      })
      .catch((e: Error) => toast.error(e.message))
  }
  const save = async (submit: boolean) => {
    const s = site ?? resolveSite(atm)
    if (!s && !row) return toast.error(atm.trim() ? `ATM "${atm.trim()}" was not found in the Site Master` : 'Pick the ATM ID')
    const typed = amount.trim() ? Math.round(Number(amount) * 100) : undefined
    if (!byNotes && (!typed || Number.isNaN(typed) || typed <= 0)) return toast.error('Enter the note counts or the indent amount')
    const body = {
      atmOrSite: s?.atmId ?? row?.atmId,
      indentDate: date,
      wla: wla.trim() || undefined,
      denominations: den,
      indentAmountPaise: byNotes ? undefined : typed,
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
      <Input type="number" min={0} inputMode="numeric" value={den[k] || ''} placeholder="0" onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDen((d) => ({ ...d, [k]: Math.max(0, Math.floor(Number(e.target.value) || 0)) }))} />
    </Field>
  )
  return (
    <Modal
      open
      size="xl"
      title={row ? `Edit ${row.indentId}` : 'New WLA indent'}
      description="FR name comes from the Site Master. With note counts the indent amount is their total."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={row ? 'primary' : 'secondary'} loading={busy} onClick={() => void save(false)}>
            Save
          </Button>
          {row ? null : (
            <Button loading={busy} onClick={() => void save(true)}>
              Save &amp; submit
            </Button>
          )}
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <AtmSearch sites={sites} value={atm} pickedSiteId={site?.siteId} onChange={(v) => pick(resolveSite(v), v)} onPick={(s) => pick(s, s.atmId)} />
        <Field label="FR Name">
          <Input value={fr} readOnly placeholder="Filled after picking the ATM" />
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
          <Input inputMode="decimal" value={byNotes ? String(byNotes / 100) : amount} readOnly={!!byNotes} onChange={onSelect((v) => setAmount(v.replace(/[^\d.]/g, '')))} />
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
          <input type="file" aria-label="Attach a document" onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} className="block w-full text-[13px]" />
        </Field>
      </div>
    </Modal>
  )
}

/** View: details, history and the next step for the user's rights. */
function IndentView({ id, onClose, onEdit, onChanged }: { id: string; onClose: () => void; onEdit: (r: WlaIndentRow) => void; onChanged: () => void }) {
  const toast = useToast()
  const [r, setR] = useState<WlaIndentRow | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [act, setAct] = useState<'review' | 'approve' | 'reject' | 'issue' | 'withdraw' | null>(null)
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
  const chainApprove = canChain(WLA, 'Approve', can.approve)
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
    setAmount(r ? String(((a === 'withdraw' ? r.issuedAmountPaise : r.indentAmountPaise) ?? 0) / 100) : '')
  }
  const paise = Math.round(Number(amount) * 100)
  const confirm = () => {
    if (act === 'review') return run('review', { note: text.trim() || undefined }, 'Review noted')
    if (act === 'approve') return run('approve', { note: text.trim() || undefined }, 'Indent approved')
    if (act === 'reject') return text.trim().length < 3 ? toast.error('Give the reason') : run('reject', { reason: text.trim() }, 'Indent rejected')
    if (!paise || Number.isNaN(paise) || paise <= 0) return toast.error('Enter the amount')
    if (act === 'issue') return run('issue', { issuedAmountPaise: paise, issuedDate: date, referenceNo: text.trim() || undefined }, 'Issue recorded')
    if (act === 'withdraw') return run('withdraw', { withdrawnAmountPaise: paise, withdrawnDate: date }, 'Withdrawal recorded')
  }
  const s = r?.status
  return (
    <Modal open size="xl" title={r ? `${r.indentId} · ${r.atmId}` : 'WLA indent'} description={r ? `${r.franchiseeName} · ${ddmmyyyy(r.indentDate)}` : undefined} onClose={onClose}
      footer={
        r ? (
          <>
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
            {can.create && (s === 'Draft' || s === 'Rejected') ? (
              <Button variant="secondary" icon="edit" onClick={() => onEdit(r)}>
                Edit
              </Button>
            ) : null}
            {can.create && (s === 'Draft' || s === 'Rejected') ? (
              <Button loading={busy} onClick={() => void run('submit', {}, `${r.indentId} raised`)}>
                Submit
              </Button>
            ) : null}
            {s === 'Raised' && chainReview ? <Button variant="secondary" onClick={() => open('review')}>Review</Button> : null}
            {s === 'Raised' && chainReject ? <Button variant="danger" onClick={() => open('reject')}>Reject</Button> : null}
            {s === 'Raised' && chainApprove ? <Button onClick={() => open('approve')}>Approve</Button> : null}
            {s === 'Approved' && can.process ? <Button onClick={() => open('issue')}>Record issue</Button> : null}
            {s === 'Issued' && can.process ? <Button onClick={() => open('withdraw')}>Record withdrawal</Button> : null}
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
            <Badge tone={TONE[r.status]} dot>
              {r.status}
            </Badge>
            {r.rejectReason && r.status === 'Rejected' ? <span className="text-[12px] text-rose-700">Rejected: {r.rejectReason}</span> : null}
          </div>
          {r.status === 'Raised' ? <ChainSignoffs chain={WLA} refId={r.indentId} reloadKey={signKey} /> : null}
          <Card>
            <DetailList
              items={[
                { label: 'ATM / Site', value: `${r.atmId} · ${r.siteId}` },
                { label: 'FR Name', value: r.franchiseeName },
                { label: 'WLA', value: r.wla },
                { label: 'Indent Date', value: ddmmyyyy(r.indentDate) },
                { label: 'Indent Amount', value: rs(r.indentAmountPaise) },
                { label: 'Notes (100 / 200 / 500)', value: `${r.denominations?.d100 ?? 0} / ${r.denominations?.d200 ?? 0} / ${r.denominations?.d500 ?? 0}` },
                { label: 'Requested By', value: r.requestedBy },
                { label: 'Issued', value: r.issuedAmountPaise != null ? `${rs(r.issuedAmountPaise)} on ${ddmmyyyy(r.issuedDate)}` : null },
                { label: 'Withdrawn', value: r.withdrawnAmountPaise != null ? `${rs(r.withdrawnAmountPaise)} on ${ddmmyyyy(r.withdrawnDate)}` : null },
                { label: 'Reference No.', value: r.referenceNo || null },
                { label: 'Finance review', value: r.reviewedByName ? `${r.reviewedByName}${r.reviewNote ? ` — ${r.reviewNote}` : ''}` : null },
                { label: 'Approved by', value: r.approvedByName ?? null },
                { label: 'Remarks', value: r.remarks || null },
                { label: 'Documents', value: r.documentFileIds?.length ? `${r.documentFileIds.length} attached` : null },
              ]}
            />
          </Card>
          {act ? (
            <Card className="space-y-2 p-3">
              <p className="text-[13px] font-semibold text-ink">{{ review: 'Finance review', approve: 'Approve indent', reject: 'Reject indent', issue: 'Record issue', withdraw: 'Record withdrawal' }[act]}</p>
              {act === 'issue' || act === 'withdraw' ? (
                <div className="grid gap-2 sm:grid-cols-3">
                  <Field label={act === 'issue' ? 'Issued amount (₹)' : 'Withdrawn amount (₹)'} required>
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
                <Button variant="secondary" size="sm" onClick={() => setAct(null)}>
                  Cancel
                </Button>
                <Button size="sm" variant={act === 'reject' ? 'danger' : 'primary'} loading={busy} onClick={() => void confirm()}>
                  Confirm
                </Button>
              </div>
            </Card>
          ) : null}
          <Card className="p-3">
            <p className="mb-2 text-[12px] font-semibold tracking-wide text-muted uppercase">History</p>
            <ol className="space-y-1.5 text-[12.5px]">
              {(r.history ?? [])
                .slice()
                .reverse()
                .map((h, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="shrink-0 text-muted tabular-nums">{new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                    <span className="text-ink">
                      <b className="font-medium">{h.by}</b> — {h.text}
                    </span>
                  </li>
                ))}
            </ol>
          </Card>
        </div>
      )}
    </Modal>
  )
}

