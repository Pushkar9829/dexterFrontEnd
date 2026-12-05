// Setup › Installation checklists (v2). Initial Readiness and Equipment Install items used by every site
// installation. API mode: the server's checklist config (GET / PUT /installations/checklists — the one the
// installation records are scored against; PUT needs the Setup › Edit right, audited and versioned on the server);
// saving waits for the server. Without a backend: the current app's local store (checklistStore in @/data/workflow).
import { useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { can, useRole } from '@/lib/rbac'
import { checklistStore, logAudit, useChecklists, type ChecklistConfig, type ChecklistItem } from '@/data/workflow'
import { Alert, Button, Card, CardHeader, ErrorState, Input, Loading, PageHeader, SearchInput, Select } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { apiEnabled, checklistApi, errMsg } from '../config/api'
import { Empty, crumbs, val } from './shared'

const TABS = ['Initial Readiness', 'Equipment Install'] as const
type Tab = (typeof TABS)[number]
const SECTION: Record<Tab, keyof ChecklistConfig> = { 'Initial Readiness': 'readiness', 'Equipment Install': 'equipment' }
const PHOTOS: ChecklistItem['photos'][] = ['Multiple', 'Optional', 'None']
type Row = Omit<ChecklistItem, 'statuses'> & { statuses: string }
const toRows = (items: ChecklistItem[]): Row[] => items.map((i) => ({ ...i, statuses: i.statuses.join(', ') }))
const COLS = ['#', 'Particulars', 'Allowed statuses', 'Photo rule', 'Mandatory', 'Active', 'Order', '']

export default function Checklists() {
  const [tab, setTab] = useState<Tab>('Initial Readiness')
  const localCfg = useChecklists()
  const server = useApi<ChecklistConfig | null>(() => (apiEnabled ? checklistApi.get().then((c) => ({ readiness: c.readiness, equipment: c.equipment })) : Promise.resolve(null)), [])
  const cfg = server.data ?? localCfg
  /** API mode: PUT both sections (the other one unchanged), then show the server's answer. */
  const persist = async (next: ChecklistConfig) => {
    const saved = await checklistApi.save(next)
    const c = { readiness: saved.readiness, equipment: saved.equipment }
    server.setData(c)
    checklistStore.set(c) // installation screens in this session read the same store
    return c
  }
  return (
    <div className="space-y-4">
      <PageHeader title="Installation checklist setup" breadcrumbs={crumbs()} />
      <p className="-mt-2 text-xs text-muted">
        Initial Readiness and Equipment Installation items used on every site installation form (Project spec §5.5). Changes apply to new entries; submitted records keep their values.
        {apiEnabled ? null : ' Stored in this browser only (no server in this demo).'}
      </p>
      {apiEnabled && server.error ? (
        <Card>
          <ErrorState message={server.error} onRetry={server.reload} />
        </Card>
      ) : apiEnabled && !server.data ? (
        <Loading />
      ) : (
        <>
          <Tabs tabs={TABS.map((t) => ({ value: t, label: t, count: cfg[SECTION[t]].length }))} value={tab} onChange={(v: Tab) => setTab(v)} />
          <Editor key={`${tab}-${JSON.stringify(cfg[SECTION[tab]])}`} tab={tab} items={cfg[SECTION[tab]]} save={apiEnabled ? (items) => persist({ ...cfg, [SECTION[tab]]: items }) : undefined} />
        </>
      )}
    </div>
  )
}

function Editor({ tab, items, save: saveRemote }: { tab: Tab; items: ChecklistItem[]; save?: (items: ChecklistItem[]) => Promise<ChecklistConfig> }) {
  const canEdit = can('Edit', useRole())
  const toast = useToast()
  const [rows, setRows] = useState<Row[]>(() => toRows(items))
  const [errs, setErrs] = useState<Record<string, string>>({})
  const [q, setQ] = useState('')
  const [flt, setFlt] = useState('all')
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState<string | null>(null)
  const filtering = !!q.trim() || flt !== 'all'
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => (flt === 'all' || (flt === 'Active' ? r.active : !r.active)) && (!q.trim() || r.label.toLowerCase().includes(q.trim().toLowerCase())))
  const dirty = JSON.stringify(rows) !== JSON.stringify(toRows(items))

  const upd = (i: number, patch: Partial<Row>) => {
    setRows((p) => p.map((r, j) => (j === i ? { ...r, ...patch } : r)))
    setErrs((e) => ({ ...e, [rows[i].key]: '' }))
  }
  const move = (i: number, d: -1 | 1) =>
    setRows((p) => {
      const j = i + d
      if (j < 0 || j >= p.length) return p
      const n = [...p]
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })
  const add = () => {
    setRows((p) => [...p, { key: `item_${Date.now().toString(36)}`, label: '', statuses: 'Complete, Pending, N/A', photos: 'Multiple', mandatory: true, active: true }])
    setQ('')
    setFlt('all')
  }
  const remove = (i: number) => setRows((p) => p.filter((_, j) => j !== i))

  const save = async () => {
    if (busy) return
    setServerErr(null)
    const e: Record<string, string> = {}
    const seen = new Set<string>()
    rows.forEach((r) => {
      const label = r.label.trim().toLowerCase()
      const sts = r.statuses.split(',').map((s) => s.trim()).filter(Boolean)
      if (!label) e[r.key] = 'Particular name is required.'
      else if (label.length < 2 || label.length > 80) e[r.key] = 'Use 2-80 characters.'
      else if (seen.has(label)) e[r.key] = 'Duplicate particular name.'
      else if (sts.length === 0) e[r.key] = 'Give at least one status.'
      else if (new Set(sts.map((s) => s.toLowerCase())).size !== sts.length) e[r.key] = 'Statuses must be different.'
      else if (sts.length > 10 || sts.some((s) => s.length > 50)) e[r.key] = 'Up to 10 statuses of at most 50 characters.'
      seen.add(label)
    })
    if (!rows.some((r) => r.active)) e._ = 'At least one item must stay active.'
    setErrs(e)
    if (Object.values(e).some(Boolean)) {
      toast.error('Please fix the highlighted rows.')
      return
    }
    const next: ChecklistItem[] = rows.map((r) => ({ ...r, label: r.label.trim(), statuses: r.statuses.split(',').map((s) => s.trim()).filter(Boolean) }))
    if (saveRemote) {
      setBusy(true)
      try {
        await saveRemote(next)
        toast.success(`${tab} checklist saved (${next.length} items).`)
      } catch (x) {
        setServerErr(errMsg(x))
      } finally {
        setBusy(false)
      }
      return
    }
    checklistStore.set((c) => ({ ...c, [SECTION[tab]]: next }))
    const before = new Set(items.map((i) => i.key))
    const after = new Set(next.map((i) => i.key))
    logAudit('Checklist Setup', tab, 'Checklist updated', `${next.length} items · added ${next.filter((i) => !before.has(i.key)).length} · removed ${items.filter((i) => !after.has(i.key)).length}`)
    setRows(toRows(next))
    toast.success(`${tab} checklist saved (${next.length} items).`)
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader
        title={`${tab} checklist`}
        description={`${rows.length} items`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={q} onChange={setQ} placeholder="Search items" className="w-48" aria-label="Search items" />
            <Select value={flt} onChange={(e: { target: { value: string } }) => setFlt(val(e))} className="w-32" aria-label="Filter items">
              <option value="all">All items</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </Select>
            <Button
              size="sm"
              variant="secondary"
              icon="download"
              onClick={() => downloadCsv(`checklist-${SECTION[tab]}`, ['S.N.', 'Particulars', 'Statuses', 'Photo', 'Mandatory', 'Active'], rows.map((r, i) => [String(i + 1), r.label, r.statuses, r.photos, r.mandatory ? 'Yes' : 'No', r.active ? 'Yes' : 'No']))}
            >
              Download
            </Button>
          </div>
        }
      />
      {serverErr ? <Alert tone="error" className="m-3">{serverErr}</Alert> : null}
      {filtering ? <div className="border-b border-line bg-sunken px-4 py-1.5 text-[11px] text-muted">Reordering is available when no search / filter is applied.</div> : null}
      {shown.length === 0 ? (
        <Empty />
      ) : (
        <div className="scrollbar-thin overflow-x-auto">
          <table className="w-full min-w-[1000px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr>
                {COLS.map((c, i) => (
                  <th key={`${c}-${i}`} className="border-b border-brand-100 bg-brand-50 px-3 py-2 text-[11px] font-semibold whitespace-nowrap text-brand-800">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
              {shown.map(({ r, i }) => (
                <tr key={r.key} className={r.active ? '' : 'opacity-60'}>
                  <td className="px-3 py-2 font-semibold">{i + 1}</td>
                  <td className="px-3 py-2">
                    <Input disabled={!canEdit} invalid={!!errs[r.key]} value={r.label} onChange={(e: { target: { value: string } }) => upd(i, { label: val(e) })} placeholder="e.g. Earthing" className="w-56!" aria-label="Particulars" />
                    {errs[r.key] ? <div className="mt-1 text-[11px] text-danger-700">{errs[r.key]}</div> : null}
                  </td>
                  <td className="px-3 py-2">
                    <Input disabled={!canEdit} value={r.statuses} title="Comma separated" onChange={(e: { target: { value: string } }) => upd(i, { statuses: val(e) })} className="w-56!" aria-label="Allowed statuses" />
                  </td>
                  <td className="px-3 py-2">
                    <Select disabled={!canEdit} value={r.photos} onChange={(e: { target: { value: string } }) => upd(i, { photos: val(e) as ChecklistItem['photos'] })} className="w-32" aria-label="Photo rule">
                      {PHOTOS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </Select>
                  </td>
                  <td className="px-3 py-2"><input type="checkbox" disabled={!canEdit} checked={r.mandatory} onChange={(e) => upd(i, { mandatory: e.target.checked })} aria-label="Mandatory" /></td>
                  <td className="px-3 py-2"><input type="checkbox" disabled={!canEdit} checked={r.active} onChange={(e) => upd(i, { active: e.target.checked })} aria-label="Active" /></td>
                  <td className="px-3 py-2">
                    <div className="flex gap-1">
                      <Button size="icon-sm" variant="secondary" disabled={!canEdit || filtering || i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                        <Icon name="chevronDown" size={13} className="rotate-180" />
                      </Button>
                      <Button size="icon-sm" variant="secondary" disabled={!canEdit || filtering || i === rows.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                        <Icon name="chevronDown" size={13} />
                      </Button>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    {canEdit ? (
                      <button type="button" onClick={() => remove(i)} className="inline-flex items-center gap-1 font-medium text-danger-700 hover:underline">
                        <Icon name="trash" size={13} /> Remove
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-4 py-3">
          {errs._ ? <span className="mr-auto text-[12px] text-danger-700">{errs._}</span> : null}
          <Button variant="secondary" icon="plus" className={errs._ ? '' : 'mr-auto'} onClick={add}>Add item</Button>
          <Button variant="secondary" icon="refresh" disabled={!dirty || busy} onClick={() => (setRows(toRows(items)), setErrs({}), setServerErr(null))}>Undo changes</Button>
          <Button icon="check" disabled={!dirty} loading={busy} onClick={() => void save()}>Save checklist</Button>
        </div>
      ) : null}
    </Card>
  )
}
