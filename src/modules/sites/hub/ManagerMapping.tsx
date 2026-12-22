// Master Data › Manager / RM mapping (v2 of pages/masterdata/hub/ManagerMapping). Each site is mapped to its Manager or
// Relationship Manager (§8.7); on change the old mapping stays in history. Manager list = the shared MANAGERS list.
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { MANAGERS, useSites, type ManagerAssignment, type Site } from '@/data/network'
import { saveSite } from '../actions'
import { useFrMap, useHubRights } from '../masterdata/hub/hooks'
import { clearDraft, getDraft, saveDraft, useDraftRestore } from '../siteMeta'
import { Button } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import {
  DataTable,
  FilterSelect,
  FormActions,
  HubLoad,
  PageShell,
  PickField,
  ReadOnlyNote,
  SiteFetchBox,
  TableBar,
  Tabs,
  TextField,
  type Col,
  HistoryTab,
} from './kit'
import { Panel } from '@/ds/Panel'
import { fmtDay, todayIso } from '@/lib/format'

type Tab = 'sites' | 'change' | 'managers' | 'history'
const DRAFT = 'manager-mapping'
const DEPTS = [...new Set(MANAGERS.map((m) => m.department ?? ''))].filter(Boolean).sort()
type Ev = { target: { value: string } }

export default function ManagerMapping() {
  return (
    <PageShell
      fill
      refresh={['sites']}
      title="Manager / RM mapping"
      sub="Each site is mapped to its Manager or Relationship Manager. On change, the old mapping stays in history."
    >
      <HubLoad which={['sites']}>
        <Body />
      </HubLoad>
    </PageShell>
  )
}

function Body() {
  const { sites } = useSites()
  const frMap = useFrMap()
  const frName = useCallback((id: string) => frMap.get(id)?.name ?? id, [frMap])
  const [tab, setTab] = useState<Tab>('sites')
  const [prefill, setPrefill] = useState<string | null>(null)
  const history = useMemo(
    () =>
      sites.flatMap((s) =>
        s.managerHistory.map((h, i) => ({
          ...h,
          siteId: s.siteId,
          atmId: s.atmId,
          current: s.manager?.name ?? '—',
          key: `${s.siteId}-${i}`,
        })),
      ),
    [sites],
  )

  return (
    <>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'sites', label: 'Site-wise mapping', count: sites.length },
          { key: 'change', label: 'Map / change manager' },
          { key: 'managers', label: 'Manager-wise', count: MANAGERS.length },
          { key: 'history', label: 'Mapping history', count: history.length },
        ]}
      />
      {tab === 'sites' ? (
        <SiteWise
          sites={sites}
          frName={frName}
          onChange={(atm) => {
            setPrefill(atm)
            setTab('change')
          }}
        />
      ) : null}
      {tab === 'change' ? <ChangeForm key={prefill ?? 'blank'} initialAtm={prefill} sites={sites} frName={frName} /> : null}
      {tab === 'managers' ? <ManagerWise sites={sites} /> : null}
      {tab === 'history' ? <History rows={history} /> : null}
    </>
  )
}

function SiteWise({ sites, frName, onChange }: { sites: Site[]; frName: (id: string) => string; onChange: (atm: string) => void }) {
  const rights = useHubRights()
  const [q, setQ] = useState('')
  const [mgr, setMgr] = useState('all')
  const [dept, setDept] = useState('all')
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sites.filter(
      (x) =>
        (mgr === 'all' || x.manager?.managerId === mgr) &&
        (dept === 'all' || x.manager?.department === dept) &&
        (!s || `${x.siteId} ${x.atmId} ${frName(x.frId)} ${x.manager?.name ?? ''} ${x.manager?.empCode ?? ''}`.toLowerCase().includes(s)),
    )
  }, [sites, q, mgr, dept, frName])
  const cols: Col<Site>[] = [
    {
      key: 's',
      header: 'Assigned site',
      render: (x) => (
        <Link to={`/projects/site-master/${encodeURIComponent(x.siteId)}`} className="font-medium text-brand-700 hover:underline">
          {x.siteId}
        </Link>
      ),
    },
    { key: 'a', header: 'ATM ID', render: (x) => x.atmId },
    { key: 'f', header: 'Franchise', render: (x) => frName(x.frId) },
    { key: 'id', header: 'Manager ID', render: (x) => x.manager?.managerId ?? '—' },
    { key: 'n', header: 'Manager name', render: (x) => <span className="font-medium text-ink">{x.manager?.name ?? 'Not mapped'}</span> },
    { key: 'e', header: 'Employee code', render: (x) => x.manager?.empCode ?? '—' },
    { key: 'm', header: 'Mobile', render: (x) => x.manager?.mobile ?? '—' },
    { key: 'em', header: 'Email', render: (x) => x.manager?.email ?? '—' },
    { key: 'd', header: 'Department', render: (x) => x.manager?.department ?? '—' },
    { key: 'dt', header: 'Mapping date', render: (x) => fmtDay(x.manager?.mappedOn) },
    { key: 'r', header: 'Reporting manager', render: (x) => x.manager?.reportingManager ?? '—' },
    {
      key: 'x',
      header: 'Actions',
      render: (x) => (
        <Button size="sm" variant="edit-outline" icon="edit" disabled={!rights.project} onClick={() => onChange(x.atmId)}>
          Change
        </Button>
      ),
    },
  ]
  return (
    <DataTable
      rows={rows}
      cols={cols}
      rowKey={(x) => x.siteId}
      noun="sites"
      pageSize={25}
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder="Site, ATM, franchise, manager"
          onDownload={() =>
            downloadCsv(
              'manager-rm-mapping',
              [
                'Site ID',
                'ATM ID',
                'Franchise',
                'Manager ID',
                'Manager name',
                'Employee code',
                'Mobile',
                'Email',
                'Department',
                'Mapping date',
                'Reporting manager',
              ],
              rows.map((x) => [
                x.siteId,
                x.atmId,
                frName(x.frId),
                x.manager?.managerId ?? '',
                x.manager?.name ?? '',
                x.manager?.empCode ?? '',
                x.manager?.mobile ?? '',
                x.manager?.email ?? '',
                x.manager?.department ?? '',
                x.manager?.mappedOn ?? '',
                x.manager?.reportingManager ?? '',
              ]),
            )
          }
        >
          <FilterSelect
            label="Manager"
            value={mgr}
            onChange={setMgr}
            options={MANAGERS.map((m) => ({ value: m.id, label: `${m.name} (${m.id})` }))}
          />
          <FilterSelect label="Department" value={dept} onChange={setDept} options={DEPTS} />
        </TableBar>
      }
    />
  )
}

function ChangeForm({ initialAtm, sites, frName }: { initialAtm: string | null; sites: Site[]; frName: (id: string) => string }) {
  const toast = useToast()
  const rights = useHubRights()
  const blank = () => ({ atm: '', managerId: '', date: todayIso(), reason: '' })
  const [f, setF] = useState<Record<string, string>>(() =>
    initialAtm ? { ...blank(), atm: initialAtm } : { ...blank(), ...getDraft(DRAFT) },
  )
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
  const m = MANAGERS.find((x) => x.id === f.managerId)

  const submit = async () => {
    if (busy) return
    const e: Record<string, string> = {}
    if (!f.atm.trim()) e.atm = 'ATM ID is required'
    else if (!site) e.atm = 'No site found for this ATM ID'
    if (!m) e.managerId = 'Select a manager'
    else if (site?.manager?.managerId === m.id) e.managerId = 'This manager is already mapped to the site'
    if (!f.date) e.date = 'Mapping date is required'
    else if (f.date > todayIso()) e.date = 'Mapping date cannot be in the future'
    if (site?.manager && !f.reason.trim()) e.reason = 'Give a reason for changing the manager'
    setErrors(e)
    if (Object.values(e).some(Boolean) || !site || !m) return
    const next: ManagerAssignment = {
      managerId: m.id,
      name: m.name,
      empCode: m.empCode ?? '',
      mobile: m.mobile,
      email: m.email,
      department: m.department ?? '',
      reportingManager: m.reportingManager ?? '',
      mappedOn: f.date,
    }
    const old = site.manager
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => ({ manager: next, managerHistory: s.manager ? [{ ...s.manager, removedOn: f.date }, ...s.managerHistory] : s.managerHistory }),
      {
        action: 'Manager / RM mapping changed',
        before: old ? `${old.name} (${old.managerId})` : '—',
        after: `${next.name} (${next.managerId})${f.reason ? ` — ${f.reason}` : ''}`,
      },
    )
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    void clearDraft(DRAFT)
    setF(blank())
    toast.success(old ? `${next.name} mapped to ${site.siteId}; ${old.name} kept in history` : `${next.name} mapped to ${site.siteId}`)
  }

  return (
    <Panel title="Map / change manager by ATM ID" description="The ATM ID is the base of every mapping.">
      {!rights.project ? (
        <div className="mb-4">
          <ReadOnlyNote text="Your role can view manager mapping but cannot change it." />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-3">
        <TextField
          label="ATM ID"
          required
          value={f.atm}
          onChange={(e: Ev) => set('atm', e.target.value)}
          placeholder="e.g. DXMH70007"
          error={errors.atm}
          disabled={!rights.project}
        />
        <PickField
          label="Manager / RM"
          required
          value={f.managerId}
          onChange={(v) => set('managerId', v)}
          options={MANAGERS.map((x) => ({ value: x.id, label: `${x.name} · ${x.id} · ${x.department}` }))}
          error={errors.managerId}
          disabled={!rights.project}
        />
        <TextField
          label="Mapping date"
          type="date"
          required
          value={f.date}
          max={todayIso()}
          onChange={(e: Ev) => set('date', e.target.value)}
          error={errors.date}
          disabled={!rights.project}
        />
        <TextField label="Employee code" value={m?.empCode ?? ''} readOnly placeholder="Auto-filled" />
        <TextField label="Mobile number" value={m?.mobile ?? ''} readOnly placeholder="Auto-filled" />
        <TextField label="Email ID" value={m?.email ?? ''} readOnly placeholder="Auto-filled" />
        <TextField label="Department" value={m?.department ?? ''} readOnly placeholder="Auto-filled" />
        <TextField label="Reporting manager" value={m?.reportingManager ?? ''} readOnly placeholder="Auto-filled" />
        <TextField
          label="Reason for change"
          required={!!site?.manager}
          value={f.reason}
          onChange={(e: Ev) => set('reason', e.target.value)}
          error={errors.reason}
          disabled={!rights.project}
        />
      </div>
      {site ? (
        <div className="mt-4">
          <SiteFetchBox
            site={site}
            frName={frName(site.frId)}
            extra={
              <div className="sm:col-span-3">
                <span className="text-muted">Current manager</span>
                <div className="font-semibold text-ink">
                  {site.manager
                    ? `${site.manager.name} · ${site.manager.empCode} · since ${fmtDay(site.manager.mappedOn)} — will move to history`
                    : 'None mapped'}
                </div>
              </div>
            }
          />
        </div>
      ) : null}
      <div className="mt-5">
        <FormActions
          onDraft={async () => {
            const res = await saveDraft(DRAFT, f)
            if (res.ok) toast.success('Draft saved')
            else toast.error('Draft not saved', res.error)
          }}
          onSubmit={submit}
          submitLabel="Submit mapping"
          disabled={!rights.project || busy}
        />
      </div>
    </Panel>
  )
}

type MgrRow = (typeof MANAGERS)[number] & { sites: number; states: string }
function ManagerWise({ sites }: { sites: Site[] }) {
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('all')
  const all = useMemo<MgrRow[]>(
    () =>
      MANAGERS.map((m) => {
        const ss = sites.filter((s) => s.manager?.managerId === m.id)
        return { ...m, sites: ss.length, states: [...new Set(ss.map((s) => s.state))].join(', ') }
      }),
    [sites],
  )
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (r) => (dept === 'all' || r.department === dept) && (!s || `${r.id} ${r.name} ${r.empCode} ${r.email}`.toLowerCase().includes(s)),
    )
  }, [all, q, dept])
  const cols: Col<MgrRow>[] = [
    { key: 'id', header: 'Manager ID', render: (r) => r.id },
    { key: 'n', header: 'Name', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'e', header: 'Employee code', render: (r) => r.empCode },
    { key: 'm', header: 'Mobile', render: (r) => r.mobile },
    { key: 'em', header: 'Email', render: (r) => r.email },
    { key: 'd', header: 'Department', render: (r) => r.department },
    { key: 'r', header: 'Reporting manager', render: (r) => r.reportingManager },
    { key: 's', header: 'Sites', render: (r) => <b>{r.sites}</b> },
    { key: 'st', header: 'States', render: (r) => r.states || '—' },
  ]
  return (
    <DataTable
      rows={rows}
      cols={cols}
      rowKey={(r) => r.id}
      noun="managers"
      pageSize={25}
      toolbar={
        <TableBar
          search={q}
          onSearch={setQ}
          placeholder="ID, name, code, email"
          onDownload={() =>
            downloadCsv(
              'manager-wise-sites',
              ['Manager ID', 'Name', 'Employee code', 'Mobile', 'Email', 'Department', 'Reporting manager', 'Sites', 'States'],
              rows.map((r) => [
                r.id,
                r.name,
                r.empCode ?? '',
                r.mobile,
                r.email,
                r.department ?? '',
                r.reportingManager ?? '',
                String(r.sites),
                r.states,
              ]),
            )
          }
        >
          <FilterSelect label="Department" value={dept} onChange={setDept} options={DEPTS} />
        </TableBar>
      }
    />
  )
}

type HistRow = ManagerAssignment & { removedOn: string; siteId: string; atmId: string; current: string; key: string }
function History({ rows }: { rows: HistRow[] }) {
  const cols: Col<HistRow>[] = [
    { key: 's', header: 'Site ID', render: (r) => r.siteId },
    { key: 'a', header: 'ATM ID', render: (r) => r.atmId },
    { key: 'n', header: 'Previous manager', render: (r) => `${r.name} (${r.managerId})` },
    { key: 'e', header: 'Employee code', render: (r) => r.empCode },
    { key: 'd', header: 'Department', render: (r) => r.department },
    { key: 'o', header: 'Mapped on', render: (r) => fmtDay(r.mappedOn) },
    { key: 'r', header: 'Removed on', render: (r) => fmtDay(r.removedOn) },
    { key: 'c', header: 'Current manager', render: (r) => r.current },
  ]
  return (
    <HistoryTab
      rows={rows}
      cols={cols}
      rowKey={(r) => r.key}
      empty="No manager has been changed yet."
      date={(r) => r.removedOn}
      text={(r) => `${r.siteId} ${r.atmId} ${r.name} ${r.current}`}
      filters={[{ label: 'Department', options: DEPTS, match: (r, v) => r.department === v }]}
      search="Site, ATM, manager"
      file="manager-mapping-history"
      csv={[
        ['Site ID', (r) => r.siteId],
        ['ATM ID', (r) => r.atmId],
        ['Previous manager', (r) => r.name],
        ['Manager ID', (r) => r.managerId],
        ['Employee code', (r) => r.empCode],
        ['Department', (r) => r.department],
        ['Mapped on', (r) => r.mappedOn],
        ['Removed on', (r) => r.removedOn],
        ['Current manager', (r) => r.current],
      ]}
    />
  )
}
