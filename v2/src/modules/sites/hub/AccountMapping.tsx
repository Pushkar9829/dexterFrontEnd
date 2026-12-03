// Master Data › Account mapping (v2 of pages/masterdata/hub/AccountMapping). Settlement account (WLA / Axis Indent /
// ICICI) and payout mapping for every site (§8.4, §17). A change never deletes the old record — it moves to history.
// Account numbers are shown in full only to Finance / Admin (masked otherwise, also in the CSV) and never kept in drafts.
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { maskAccount } from '@/lib/mask'
import { nowIso, useCategories, useSites, type AccountMapping as Account, type Site } from '@/data/network'
import { saveSite } from '../actions'
import { useFrMap, useHubRights } from '@/pages/masterdata/hub/hooks'
import { actor, fmtDate, todayIso } from '@/pages/masterdata/hub/hubStore'
import { clearDraft, getDraft, saveDraft, useDraftRestore } from '../siteMeta'
import { Badge, Button, Modal } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { toneOf } from '../lib'
import { DataTable, FilterSelect, FormActions, HubLoad, PageShell, Panel, PickField, ReadOnlyNote, SiteFetchBox, StatStrip, TableBar, Tabs, TextAreaField, TextField, type Col } from './kit'

type Tab = 'register' | 'map' | 'history'
const DRAFT = 'account-mapping'
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/
type Ev = { target: { value: string } }

export default function AccountMapping() {
  return (
    <PageShell title="Account mapping" sub="Settlement account (WLA / Axis Indent / ICICI) and payout mapping for every site (§8.4, §17). An account change never deletes the old record — it moves to history.">
      <HubLoad which={['sites', 'categories']}>
        <Body />
      </HubLoad>
    </PageShell>
  )
}

function Body() {
  const { sites } = useSites()
  const frMap = useFrMap()
  const frName = useCallback((id: string) => frMap.get(id)?.name ?? id, [frMap])
  const [tab, setTab] = useState<Tab>('register')
  const [prefill, setPrefill] = useState<string | null>(null)
  const history = useMemo(() => sites.flatMap((s) => s.accountHistory.map((h, i) => ({ ...h, siteId: s.siteId, atmId: s.atmId, frId: s.frId, key: `${s.siteId}-${i}` }))), [sites])
  const pending = useMemo(() => sites.filter((s) => s.account?.approval === 'Pending').length, [sites])

  return (
    <>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'register', label: 'Account register', count: pending },
          { key: 'map', label: 'Map / change account' },
          { key: 'history', label: 'Account history', count: history.length },
        ]}
      />
      {tab === 'register' ? (
        <Register
          sites={sites}
          frName={frName}
          onChange={(atm) => {
            setPrefill(atm)
            setTab('map')
          }}
        />
      ) : null}
      {tab === 'map' ? <MapForm key={prefill ?? 'blank'} initialAtm={prefill} sites={sites} frName={frName} /> : null}
      {tab === 'history' ? <History rows={history} frName={frName} /> : null}
    </>
  )
}

function Register({ sites, frName, onChange }: { sites: Site[]; frName: (id: string) => string; onChange: (atm: string) => void }) {
  const toast = useToast()
  const rights = useHubRights()
  const cats = useCategories()
  const typeName = useCallback((code?: string) => cats.settlementTypes.find((t) => t.code === code)?.name ?? code ?? '—', [cats])
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [approval, setApproval] = useState('Pending')
  const [settle, setSettle] = useState('all')
  const [reject, setReject] = useState<Site | null>(null)
  const [busy, setBusy] = useState<string | null>(null) // site being approved
  const acc = (v?: string) => (rights.seeAccounts ? v ?? '—' : maskAccount(v))

  const counts = useMemo(() => ({ approved: sites.filter((s) => s.account?.approval === 'Approved').length, pending: sites.filter((s) => s.account?.approval === 'Pending').length, rejected: sites.filter((s) => s.account?.approval === 'Rejected').length, none: sites.filter((s) => !s.account).length }), [sites])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sites.filter(
      (x) =>
        (type === 'all' || x.account?.type === type) &&
        (approval === 'all' || (approval === 'none' ? !x.account : x.account?.approval === approval)) &&
        (settle === 'all' || x.account?.settlement === settle) &&
        (!s || `${x.siteId} ${x.atmId} ${frName(x.frId)} ${x.account?.bank ?? ''} ${x.account?.holder ?? ''} ${x.account?.ifsc ?? ''}`.toLowerCase().includes(s)),
    )
  }, [sites, q, type, approval, settle, frName])

  const approve = async (x: Site) => {
    if (!x.account || busy) return
    setBusy(x.siteId)
    const res = await saveSite(
      x.siteId,
      (s) => ({ account: s.account ? { ...s.account, approval: 'Approved', settlement: 'Active' } : s.account, steps: { ...s.steps, accountMapping: { ...s.steps.accountMapping, status: 'Completed', assignedTo: actor(), updatedAt: nowIso() } } }),
      { action: 'Account mapping approved', before: 'Pending', after: `Approved · ${x.account.bank} ${maskAccount(x.account.accountNo)}` },
    )
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    toast.success(`Account mapping for ${x.siteId} approved`)
  }

  const cols: Col<Site>[] = [
    { key: 's', header: 'Site ID', render: (x) => <Link to={`/master-data/sites/${encodeURIComponent(x.siteId)}`} className="font-medium text-brand-700 hover:underline">{x.siteId}</Link> },
    { key: 'f', header: 'Franchise', render: (x) => frName(x.frId) },
    { key: 't', header: 'Account type', render: (x) => typeName(x.account?.type) },
    { key: 'b', header: 'Bank', render: (x) => x.account?.bank ?? '—' },
    { key: 'h', header: 'Account holder', render: (x) => x.account?.holder ?? '—' },
    { key: 'n', header: 'Account no.', render: (x) => <span className="font-mono">{acc(x.account?.accountNo)}</span> },
    { key: 'i', header: 'IFSC', render: (x) => x.account?.ifsc ?? '—' },
    { key: 'br', header: 'Branch', render: (x) => x.account?.branch ?? '—' },
    { key: 'd', header: 'Mapping date', render: (x) => fmtDate(x.account?.mappedOn) },
    { key: 'ap', header: 'Approval', render: (x) => <Badge tone={x.account ? toneOf(x.account.approval) : 'neutral'}>{x.account?.approval ?? 'Not mapped'}</Badge> },
    { key: 'se', header: 'Settlement', render: (x) => (x.account ? <Badge tone={toneOf(x.account.settlement)}>{x.account.settlement}</Badge> : '—') },
    { key: 'p', header: 'Payout', render: (x) => <Badge tone={x.payout?.status === 'Mapped' ? 'success' : 'warning'}>{x.payout?.status ?? 'Pending'}</Badge> },
    {
      key: 'x',
      header: 'Action',
      render: (x) =>
        rights.finance ? (
          <div className="flex flex-wrap gap-1.5">
            {x.account?.approval === 'Pending' ? (
              <>
                <Button size="sm" icon="checkCircle" loading={busy === x.siteId} disabled={!!busy} onClick={() => approve(x)}>Approve</Button>
                <Button size="sm" variant="danger-soft" icon="x" disabled={!!busy} onClick={() => setReject(x)}>Reject</Button>
              </>
            ) : null}
            <Button size="sm" variant="secondary" icon="edit" onClick={() => onChange(x.atmId)}>{x.account ? 'Change' : 'Map'}</Button>
          </div>
        ) : (
          '—'
        ),
    },
  ]

  return (
    <div className="space-y-4">
      <StatStrip
        items={[
          { label: 'Approved', value: counts.approved, tone: 'green' },
          { label: 'Approval pending', value: counts.pending, tone: 'amber' },
          { label: 'Rejected', value: counts.rejected, tone: 'red' },
          { label: 'Not mapped', value: counts.none },
        ]}
      />
      {!rights.finance ? <ReadOnlyNote text="Read-only: account numbers are masked and only Finance / Admin can approve, reject or change account mapping." /> : null}
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(x) => x.siteId}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Site, ATM, franchise, bank, IFSC…"
            onDownload={() => downloadCsv('account-mapping-register', ['Site ID', 'ATM ID', 'Franchise', 'Account type', 'Bank', 'Holder', 'Account no', 'IFSC', 'Branch', 'Mapping date', 'Approval', 'Settlement', 'Payout'], rows.map((x) => [x.siteId, x.atmId, frName(x.frId), typeName(x.account?.type), x.account?.bank ?? '', x.account?.holder ?? '', rights.seeAccounts ? x.account?.accountNo ?? '' : maskAccount(x.account?.accountNo), x.account?.ifsc ?? '', x.account?.branch ?? '', x.account?.mappedOn ?? '', x.account?.approval ?? 'Not mapped', x.account?.settlement ?? '', x.payout?.status ?? '']))}
          >
            <FilterSelect label="Account type" value={type} onChange={setType} options={cats.settlementTypes.map((t) => ({ value: t.code, label: t.name }))} />
            <FilterSelect label="Approval" value={approval} onChange={setApproval} options={[{ value: 'Pending', label: 'Pending' }, { value: 'Approved', label: 'Approved' }, { value: 'Rejected', label: 'Rejected' }, { value: 'none', label: 'Not mapped' }]} />
            <FilterSelect label="Settlement" value={settle} onChange={setSettle} options={['Active', 'Pending', 'Stopped']} />
          </TableBar>
        }
      />
      {reject ? <RejectModal key={reject.siteId} site={reject} onClose={() => setReject(null)} /> : null}
    </div>
  )
}

function RejectModal({ site, onClose }: { site: Site; onClose: () => void }) {
  const toast = useToast()
  const [remark, setRemark] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (busy) return
    if (!remark.trim()) return setErr('Give the reason for rejection')
    if (remark.trim().length > 300) return setErr('Keep the reason within 300 characters')
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => ({ account: s.account ? { ...s.account, approval: 'Rejected', settlement: 'Pending' } : s.account, steps: { ...s.steps, accountMapping: { ...s.steps.accountMapping, status: 'Pending', remark: remark.trim(), updatedAt: nowIso() } } }),
      { action: 'Account mapping rejected', before: 'Pending', after: `Rejected — ${remark.trim()}`, remark: remark.trim() },
    )
    setBusy(false)
    if (!res.ok) return setErr(res.error)
    onClose()
    toast.success(`Account mapping for ${site.siteId} rejected`)
  }
  return (
    <Modal
      title="Reject account mapping"
      description={`${site.siteId} · ${site.account?.bank ?? ''} ${maskAccount(site.account?.accountNo)}`}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>Back</Button>
          <Button variant="danger" loading={busy} disabled={busy} onClick={save}>Reject</Button>
        </>
      }
    >
      <TextAreaField label="Reason" required value={remark} onChange={(e: Ev) => { setRemark(e.target.value); setErr('') }} error={err} />
    </Modal>
  )
}

const BLANK = { atm: '', type: '', bank: '', holder: '', accountNo: '', confirmNo: '', ifsc: '', branch: '', date: '' }
function MapForm({ initialAtm, sites, frName }: { initialAtm: string | null; sites: Site[]; frName: (id: string) => string }) {
  const toast = useToast()
  const rights = useHubRights()
  const cats = useCategories()
  const [f, setF] = useState<Record<string, string>>(() => {
    const base = { ...BLANK, date: todayIso() }
    return initialAtm ? { ...base, atm: initialAtm } : { ...base, ...getDraft(DRAFT) }
  })
  // API mode: my draft from the server (per user), merged in once it loads.
  useDraftRestore(DRAFT, !initialAtm, (d) => setF((x) => ({ ...x, ...d })))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: string, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }
  const site = useMemo(() => {
    const a = f.atm.trim().toLowerCase()
    return a ? sites.find((s) => s.atmId.toLowerCase() === a) : undefined
  }, [f.atm, sites])

  const submit = async () => {
    if (busy) return
    const e: Record<string, string> = {}
    const ifsc = f.ifsc.trim().toUpperCase()
    const no = f.accountNo.replace(/\s/g, '')
    if (!f.atm.trim()) e.atm = 'ATM ID is required'
    else if (!site) e.atm = 'No site found for this ATM ID'
    if (!f.type) e.type = 'Select the account / settlement type'
    if (!f.bank.trim()) e.bank = 'Bank name is required'
    if (!f.holder.trim()) e.holder = 'Account holder is required'
    if (!/^\d{9,18}$/.test(no)) e.accountNo = 'Account number must be 9–18 digits'
    if (f.confirmNo.replace(/\s/g, '') !== no) e.confirmNo = 'Account numbers do not match'
    if (!IFSC.test(ifsc)) e.ifsc = 'Enter a valid IFSC (e.g. HDFC0001234)'
    if (!f.branch.trim()) e.branch = 'Branch is required'
    if (!f.date) e.date = 'Mapping date is required'
    else if (f.date > todayIso()) e.date = 'Mapping date cannot be in the future'
    if (site?.account && site.account.accountNo === no && site.account.ifsc === ifsc) e.accountNo = 'This account is already the current mapping'
    setErrors(e)
    if (Object.values(e).some(Boolean) || !site) return
    const next: Account = { type: f.type, bank: f.bank.trim(), holder: f.holder.trim(), accountNo: no, ifsc, branch: f.branch.trim(), mappedOn: f.date, approval: 'Pending', settlement: 'Pending' }
    const old = site.account
    const by = actor()
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => ({
        account: next,
        accountHistory: s.account ? [{ ...s.account, replacedOn: f.date, replacedBy: by }, ...s.accountHistory] : s.accountHistory,
        steps: { ...s.steps, accountMapping: { ...s.steps.accountMapping, status: 'Email Submitted', updatedAt: nowIso() } },
      }),
      { action: old ? 'Account changed' : 'Account mapped', before: old ? `${old.bank} ${maskAccount(old.accountNo)}` : '—', after: `${next.bank} ${maskAccount(next.accountNo)} (approval pending)` },
    )
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    void clearDraft(DRAFT)
    setF({ ...BLANK, date: todayIso() })
    toast.success(old ? `New account mapped to ${site.siteId}; old account kept in history. Awaiting Finance approval.` : `Account mapped to ${site.siteId}. Awaiting Finance approval.`)
  }

  const dis = !rights.finance
  return (
    <Panel title="Map / change settlement account by ATM ID" sub="The new account becomes the current mapping with approval Pending; the old one moves to Account history.">
      {dis ? <div className="mb-4"><ReadOnlyNote text="Only Finance / Admin can map or change accounts." /></div> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <TextField label="ATM ID" required value={f.atm} onChange={(e: Ev) => set('atm', e.target.value)} placeholder="e.g. DXMH70007" error={errors.atm} disabled={dis} />
        <PickField
          label="Account / settlement type"
          required
          value={f.type}
          onChange={(v) => {
            setF((x) => ({ ...x, type: v, bank: v === 'AXIS' ? 'Axis Bank' : v === 'ICICI' ? 'ICICI Bank' : x.bank }))
            setErrors((x) => ({ ...x, type: '' }))
          }}
          options={cats.settlementTypes.filter((t) => t.active).map((t) => ({ value: t.code, label: t.name }))}
          error={errors.type}
          disabled={dis}
        />
        <TextField label="Bank" required value={f.bank} onChange={(e: Ev) => set('bank', e.target.value)} error={errors.bank} disabled={dis} />
        <TextField label="Account holder" required value={f.holder} onChange={(e: Ev) => set('holder', e.target.value)} error={errors.holder} disabled={dis} />
        <TextField label="Account number" required inputMode="numeric" autoComplete="off" value={f.accountNo} onChange={(e: Ev) => set('accountNo', e.target.value)} error={errors.accountNo} disabled={dis} />
        <TextField label="Confirm account number" required inputMode="numeric" autoComplete="off" value={f.confirmNo} onChange={(e: Ev) => set('confirmNo', e.target.value)} error={errors.confirmNo} disabled={dis} />
        <TextField label="IFSC" required value={f.ifsc} onChange={(e: Ev) => set('ifsc', e.target.value.toUpperCase())} error={errors.ifsc} disabled={dis} />
        <TextField label="Branch" required value={f.branch} onChange={(e: Ev) => set('branch', e.target.value)} error={errors.branch} disabled={dis} />
        <TextField label="Mapping date" type="date" required max={todayIso()} value={f.date} onChange={(e: Ev) => set('date', e.target.value)} error={errors.date} disabled={dis} />
      </div>
      {site ? (
        <div className="mt-4">
          <SiteFetchBox
            site={site}
            frName={frName(site.frId)}
            extra={
              <div className="sm:col-span-3">
                <span className="text-muted">Current account</span>
                <div className="font-semibold text-ink">{site.account ? `${site.account.bank} · ${rights.seeAccounts ? site.account.accountNo : maskAccount(site.account.accountNo)} · ${site.account.approval} — will move to history` : 'None mapped'}</div>
              </div>
            }
          />
        </div>
      ) : null}
      <div className="mt-5">
        <FormActions
          onDraft={async () => {
            // Account numbers are never stored in drafts.
            const res = await saveDraft(DRAFT, { ...f, accountNo: '', confirmNo: '' })
            if (res.ok) toast.success('Draft saved (account number is not saved in drafts)')
            else toast.error('Draft not saved', res.error)
          }}
          onSubmit={submit}
          submitLabel="Submit for approval"
          disabled={dis || busy}
        />
      </div>
    </Panel>
  )
}

type HRow = Account & { replacedOn: string; replacedBy: string; siteId: string; atmId: string; frId: string; key: string }
function History({ rows: all, frName }: { rows: HRow[]; frName: (id: string) => string }) {
  const rights = useHubRights()
  const cats = useCategories()
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter((r) => (type === 'all' || r.type === type) && (!s || `${r.siteId} ${r.atmId} ${r.bank} ${r.holder}`.toLowerCase().includes(s))).sort((a, b) => b.replacedOn.localeCompare(a.replacedOn))
  }, [all, q, type])
  const acc = (v: string) => (rights.seeAccounts ? v : maskAccount(v))
  const cols: Col<HRow>[] = [
    { key: 's', header: 'Site ID', render: (r) => r.siteId },
    { key: 'f', header: 'Franchise', render: (r) => frName(r.frId) },
    { key: 't', header: 'Type', render: (r) => cats.settlementTypes.find((c) => c.code === r.type)?.name ?? r.type },
    { key: 'b', header: 'Bank', render: (r) => r.bank },
    { key: 'n', header: 'Account no.', render: (r) => <span className="font-mono">{acc(r.accountNo)}</span> },
    { key: 'i', header: 'IFSC', render: (r) => r.ifsc },
    { key: 'm', header: 'Mapped on', render: (r) => fmtDate(r.mappedOn) },
    { key: 'a', header: 'Approval (then)', render: (r) => r.approval },
    { key: 'r', header: 'Replaced on', render: (r) => fmtDate(r.replacedOn) },
    { key: 'rb', header: 'Replaced by', render: (r) => r.replacedBy },
  ]
  return (
    <DataTable
      rows={rows}
      cols={cols}
      rowKey={(r) => r.key}
      empty="No account has been changed yet."
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder="Site, ATM, bank, holder…"
          onDownload={() => downloadCsv('account-change-history', ['Site ID', 'ATM ID', 'Franchise', 'Type', 'Bank', 'Holder', 'Account no', 'IFSC', 'Mapped on', 'Approval', 'Replaced on', 'Replaced by'], rows.map((r) => [r.siteId, r.atmId, frName(r.frId), r.type, r.bank, r.holder, acc(r.accountNo), r.ifsc, r.mappedOn, r.approval, r.replacedOn, r.replacedBy]))}
        >
          <FilterSelect label="Type" value={type} onChange={setType} options={cats.settlementTypes.map((t) => ({ value: t.code, label: t.name }))} />
        </TableBar>
      }
    />
  )
}
