// Master Data › Engineer mapping (v2 of pages/masterdata/hub/EngineerMapping). Engineers are mapped by ATM ID (§12);
// changing the engineer keeps the previous one in the site's history. Tabs: assign, engineer-wise, without engineer,
// mapping history. Engineer list = the shared ENGINEERS list (same as the current app).
import { siteLink } from '@/lib/helpers'
import { useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { ENGINEERS, nowIso, useCategories, useSites, type EngineerAssignment, type Site } from '@/data/network'
import { saveSite } from '../actions'
import { useFrMap, useHubRights } from '../masterdata/hub/hooks'
import { actor } from '../masterdata/hub/hubStore'
import { clearDraft, getDraft, saveDraft, useDraftRestore } from '../siteMeta'
import { Button, Modal } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { Status } from '../lib'
import {
  DataTable,
  FilterSelect,
  FormActions,
  HubLoad,
  MiniTable,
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

type Tab = 'assign' | 'engineers' | 'unmapped' | 'history'
const DRAFT = 'engineer-mapping'
type Ev = { target: { value: string } }

export default function EngineerMapping() {
  return (
    <PageShell
      fill
      refresh={['sites', 'categories']}
      title="Engineer mapping"
      sub="Engineers are mapped by ATM ID. Changing the engineer keeps the previous one in the site's history."
    >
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
  const [tab, setTab] = useState<Tab>('assign')
  const [prefill, setPrefill] = useState<string | null>(null)

  const unmapped = useMemo(() => sites.filter((s) => !s.engineer), [sites])
  const history = useMemo(
    () =>
      sites.flatMap((s) =>
        s.engineerHistory.map((h, i) => ({
          ...h,
          siteId: s.siteId,
          atmId: s.atmId,
          frId: s.frId,
          current: s.engineer?.name ?? '—',
          key: `${s.siteId}-${i}`,
        })),
      ),
    [sites],
  )
  const engineerCount = useMemo(() => new Set(sites.filter((s) => s.engineer).map((s) => s.engineer!.engineerId)).size, [sites])

  return (
    <>
      <Tabs<Tab>
        value={tab}
        onChange={setTab}
        tabs={[
          { key: 'assign', label: 'Assign engineer' },
          { key: 'engineers', label: 'Engineer-wise', count: engineerCount },
          { key: 'unmapped', label: 'Without engineer', count: unmapped.length },
          { key: 'history', label: 'Mapping history', count: history.length },
        ]}
      />
      {tab === 'assign' ? <AssignForm key={prefill ?? 'blank'} initialAtm={prefill} sites={sites} frName={frName} /> : null}
      {tab === 'engineers' ? <EngineerWise sites={sites} frName={frName} /> : null}
      {tab === 'unmapped' ? (
        <Unmapped
          rows={unmapped}
          frName={frName}
          onAssign={(atm) => {
            setPrefill(atm)
            setTab('assign')
          }}
        />
      ) : null}
      {tab === 'history' ? <History rows={history} frName={frName} /> : null}
    </>
  )
}

function AssignForm({ initialAtm, sites, frName }: { initialAtm: string | null; sites: Site[]; frName: (id: string) => string }) {
  const toast = useToast()
  const rights = useHubRights()
  const cats = useCategories()
  const blank = () => ({ atm: '', engineerId: '', type: '', date: todayIso(), remark: '' })
  const [f, setF] = useState<Record<string, string>>(() =>
    initialAtm ? { ...blank(), atm: initialAtm } : { ...blank(), ...getDraft(DRAFT) },
  )
  // API mode: my draft from the server (per user), merged in once it loads.
  useDraftRestore(DRAFT, !initialAtm, (d) => setF((x) => ({ ...x, ...d })))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const site = useMemo(() => {
    const a = f.atm.trim().toLowerCase()
    return a ? sites.find((s) => s.atmId.toLowerCase() === a) : undefined
  }, [f.atm, sites])
  const eng = ENGINEERS.find((e) => e.id === f.engineerId)
  const types = cats.engineerTypes.filter((t) => t.active).map((t) => ({ value: t.name, label: t.name }))
  const set = (k: string, v: string) => {
    setF((x) => ({ ...x, [k]: v }))
    setErrors((x) => ({ ...x, [k]: '' }))
  }

  const submit = async () => {
    if (busy) return
    const e: Record<string, string> = {}
    if (!f.atm.trim()) e.atm = 'ATM ID is required'
    else if (!site) e.atm = 'No site found for this ATM ID'
    if (!eng) e.engineerId = 'Select an engineer'
    else if (site?.engineer?.engineerId === eng.id) e.engineerId = 'This engineer is already mapped to the site'
    if (!f.type) e.type = 'Select the engineer type'
    if (!f.date) e.date = 'Assignment date is required'
    else if (f.date > todayIso()) e.date = 'Assignment date cannot be in the future'
    setErrors(e)
    if (Object.values(e).some(Boolean) || !site || !eng) return
    const next: EngineerAssignment = {
      engineerId: eng.id,
      name: eng.name,
      mobile: eng.mobile,
      type: f.type,
      assignedOn: f.date,
      assignedBy: actor(),
    }
    const old = site.engineer
    setBusy(true)
    const res = await saveSite(
      site.siteId,
      (s) => ({
        engineer: next,
        engineerHistory: s.engineer ? [{ ...s.engineer, removedOn: f.date }, ...s.engineerHistory] : s.engineerHistory,
        steps: {
          ...s.steps,
          engineerMapping: {
            ...s.steps.engineerMapping,
            status: 'Completed',
            assignedTo: actor(),
            updatedAt: nowIso(),
            remark: f.remark || s.steps.engineerMapping?.remark,
          },
        },
      }),
      { action: 'Engineer mapped', before: old ? `${old.name} (${old.type})` : '—', after: `${next.name} (${next.type})` },
    )
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    void clearDraft(DRAFT)
    setF(blank())
    toast.success(old ? `${next.name} mapped to ${site.siteId}; ${old.name} moved to history` : `${next.name} mapped to ${site.siteId}`)
  }

  return (
    <Panel title="Assign engineer by ATM ID" description="Type the ATM ID — the site's details are fetched automatically.">
      {!rights.project ? (
        <div className="mb-4">
          <ReadOnlyNote text="Your role can view engineer mapping but cannot change it." />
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
          label="Engineer"
          required
          value={f.engineerId}
          disabled={!rights.project}
          onChange={(v) => {
            const en = ENGINEERS.find((x) => x.id === v)
            setF((x) => ({ ...x, engineerId: v, type: x.type || en?.type || '' }))
            setErrors((x) => ({ ...x, engineerId: '' }))
          }}
          options={ENGINEERS.map((e) => ({ value: e.id, label: `${e.name} · ${e.id} · ${e.type}` }))}
          error={errors.engineerId}
        />
        <TextField label="Mobile number" value={eng?.mobile ?? ''} readOnly placeholder="Auto-filled" />
        <PickField
          label="Type"
          required
          value={f.type}
          onChange={(v) => set('type', v)}
          options={types}
          error={errors.type}
          disabled={!rights.project}
        />
        <TextField
          label="Assignment date"
          type="date"
          required
          value={f.date}
          max={todayIso()}
          onChange={(e: Ev) => set('date', e.target.value)}
          error={errors.date}
          disabled={!rights.project}
        />
        <TextField label="Assigned by" value={actor()} readOnly />
        <TextField
          className="md:col-span-3"
          label="Remark"
          value={f.remark}
          onChange={(e: Ev) => set('remark', e.target.value)}
          placeholder="Optional"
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
                <span className="text-muted">Current engineer</span>
                <div className="font-semibold text-ink">
                  {site.engineer
                    ? `${site.engineer.name} · ${site.engineer.mobile} · ${site.engineer.type} (since ${fmtDay(site.engineer.assignedOn)}) — will move to history`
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
            if (res.ok) toast.success('Draft saved — it will be restored when you come back')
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

type EngRow = { id: string; name: string; mobile: string; type: string; sites: Site[] }
function EngineerWise({ sites, frName }: { sites: Site[]; frName: (id: string) => string }) {
  const [q, setQ] = useState('')
  const [type, setType] = useState('all')
  const [load, setLoad] = useState('all')
  const [view, setView] = useState<EngRow | null>(null)
  const all = useMemo<EngRow[]>(() => {
    const m = new Map<string, Site[]>()
    sites.forEach((s) => s.engineer && m.set(s.engineer.engineerId, [...(m.get(s.engineer.engineerId) ?? []), s]))
    return ENGINEERS.map((e) => ({ id: e.id, name: e.name, mobile: e.mobile, type: e.type ?? '—', sites: m.get(e.id) ?? [] })).sort(
      (a, b) => b.sites.length - a.sites.length,
    )
  }, [sites])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (r) =>
        (type === 'all' || r.type === type) &&
        (load === 'all' || (load === '0' ? r.sites.length === 0 : r.sites.length > 0)) &&
        (!s || `${r.id} ${r.name} ${r.mobile}`.toLowerCase().includes(s)),
    )
  }, [all, q, type, load])
  const cols: Col<EngRow>[] = [
    { key: 'id', header: 'Engineer ID', render: (r) => r.id },
    { key: 'n', header: 'Engineer name', render: (r) => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'm', header: 'Mobile', render: (r) => r.mobile },
    { key: 't', header: 'Type', render: (r) => r.type },
    { key: 's', header: 'Sites mapped', render: (r) => <b>{r.sites.length}</b> },
    { key: 'st', header: 'States', render: (r) => [...new Set(r.sites.map((s) => s.state))].join(', ') || '—' },
    {
      key: 'a',
      header: 'Actions',
      render: (r) => (
        <Button size="sm" variant="brand-outline" icon="eye" disabled={!r.sites.length} onClick={() => setView(r)}>
          View sites
        </Button>
      ),
    },
  ]
  return (
    <>
      <DataTable
        rows={rows}
        cols={cols}
        rowKey={(r) => r.id}
        noun="engineers"
        pageSize={25}
        toolbar={
          <TableBar
            search={q}
            onSearch={setQ}
            placeholder="Engineer ID, name, mobile"
            onDownload={() =>
              downloadCsv(
                'engineer-wise-sites',
                ['Engineer ID', 'Name', 'Mobile', 'Type', 'Sites mapped', 'Site IDs'],
                rows.map((r) => [r.id, r.name, r.mobile, r.type, String(r.sites.length), r.sites.map((s) => s.siteId).join(' ')]),
              )
            }
          >
            <FilterSelect label="Type" value={type} onChange={setType} options={['ATM', 'UPS', 'Network']} />
            <FilterSelect
              label="Load"
              value={load}
              onChange={setLoad}
              options={[
                { value: '1', label: 'Has sites' },
                { value: '0', label: 'No sites' },
              ]}
            />
          </TableBar>
        }
      />
      {view ? (
        <Modal
          title={`${view.name} — ${view.sites.length} site(s)`}
          description={`${view.id} · ${view.mobile} · ${view.type}`}
          onClose={() => setView(null)}
          size="xl"
        >
          <MiniTable headers={['Site ID', 'ATM ID', 'Franchise', 'Assigned on', 'Type']}>
            {view.sites.map((s) => (
              <tr key={s.siteId}>
                <td className="px-3 py-1.5">
                  <Link to={siteLink(s.siteId)} className="font-medium text-brand-700 hover:underline">
                    {s.siteId}
                  </Link>
                </td>
                <td className="px-3 py-1.5">{s.atmId}</td>
                <td className="px-3 py-1.5">{frName(s.frId)}</td>
                <td className="px-3 py-1.5">{fmtDay(s.engineer?.assignedOn)}</td>
                <td className="px-3 py-1.5">{s.engineer?.type}</td>
              </tr>
            ))}
          </MiniTable>
        </Modal>
      ) : null}
    </>
  )
}

function Unmapped({ rows: all, frName, onAssign }: { rows: Site[]; frName: (id: string) => string; onAssign: (atm: string) => void }) {
  const rights = useHubRights()
  const [q, setQ] = useState('')
  const [state, setState] = useState('all')
  const [step, setStep] = useState('all')
  const states = useMemo(() => [...new Set(all.map((s) => s.state))].sort(), [all])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return all.filter(
      (x) =>
        (state === 'all' || x.state === state) &&
        (step === 'all' || x.steps.engineerMapping?.status === step) &&
        (!s || `${x.siteId} ${x.atmId} ${frName(x.frId)}`.toLowerCase().includes(s)),
    )
  }, [all, q, state, step, frName])
  const cols: Col<Site>[] = [
    {
      key: 's',
      header: 'Site ID',
      render: (x) => (
        <Link to={siteLink(x.siteId)} className="font-medium text-brand-700 hover:underline">
          {x.siteId}
        </Link>
      ),
    },
    { key: 'a', header: 'ATM ID', render: (x) => x.atmId },
    { key: 'f', header: 'Franchise', render: (x) => frName(x.frId) },
    { key: 'l', header: 'Location', render: (x) => x.location },
    { key: 'st', header: 'State', render: (x) => x.state },
    { key: 'e', header: 'Engineer mapping step', render: (x) => <Status s={x.steps.engineerMapping?.status ?? 'Not Started'} /> },
    {
      key: 'x',
      header: 'Actions',
      render: (x) => (
        <Button size="sm" variant="brand-outline" icon="userPlus" disabled={!rights.project} onClick={() => onAssign(x.atmId)}>
          Assign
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
          placeholder="Site ID, ATM ID, franchise"
          onDownload={() =>
            downloadCsv(
              'sites-without-engineer',
              ['Site ID', 'ATM ID', 'Franchise', 'Location', 'State', 'Engineer mapping step'],
              rows.map((x) => [x.siteId, x.atmId, frName(x.frId), x.location, x.state, x.steps.engineerMapping?.status ?? '']),
            )
          }
        >
          <FilterSelect label="State" value={state} onChange={setState} options={states} />
          <FilterSelect
            label="Step status"
            value={step}
            onChange={setStep}
            options={['Not Started', 'Pending', 'In Progress', 'Email Submitted', 'On Hold']}
          />
        </TableBar>
      }
    />
  )
}

type HistRow = EngineerAssignment & { removedOn: string; siteId: string; atmId: string; frId: string; current: string; key: string }
function History({ rows, frName }: { rows: HistRow[]; frName: (id: string) => string }) {
  const cols: Col<HistRow>[] = [
    { key: 's', header: 'Site ID', render: (r) => r.siteId },
    { key: 'a', header: 'ATM ID', render: (r) => r.atmId },
    { key: 'f', header: 'Franchise', render: (r) => frName(r.frId) },
    { key: 'n', header: 'Previous engineer', render: (r) => `${r.name} (${r.engineerId})` },
    { key: 'm', header: 'Mobile', render: (r) => r.mobile },
    { key: 't', header: 'Type', render: (r) => r.type },
    { key: 'o', header: 'Assigned on', render: (r) => fmtDay(r.assignedOn) },
    { key: 'r', header: 'Removed on', render: (r) => fmtDay(r.removedOn) },
    { key: 'b', header: 'Assigned by', render: (r) => r.assignedBy },
    { key: 'c', header: 'Current engineer', render: (r) => r.current },
  ]
  return (
    <HistoryTab
      rows={rows}
      cols={cols}
      rowKey={(r) => r.key}
      empty="No engineer has been replaced yet. Previous engineers appear here when a site's engineer is changed."
      date={(r) => r.removedOn}
      text={(r) => `${r.siteId} ${r.atmId} ${r.name} ${r.current}`}
      filters={[{ label: 'Type', options: ['ATM', 'UPS', 'Network'], match: (r, v) => r.type === v }]}
      search="Site, ATM, engineer"
      file="engineer-mapping-history"
      csv={[
        ['Site ID', (r) => r.siteId],
        ['ATM ID', (r) => r.atmId],
        ['Franchise', (r) => frName(r.frId)],
        ['Previous engineer', (r) => r.name],
        ['Engineer ID', (r) => r.engineerId],
        ['Mobile', (r) => r.mobile],
        ['Type', (r) => r.type],
        ['Assigned on', (r) => r.assignedOn],
        ['Removed on', (r) => r.removedOn],
        ['Assigned by', (r) => r.assignedBy],
        ['Current engineer', (r) => r.current],
      ]}
    />
  )
}
