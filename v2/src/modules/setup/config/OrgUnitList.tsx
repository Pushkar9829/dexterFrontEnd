// Setup › Business settings › Organization units (v2). Port of the current app's screen. API mode: stored on the
// server (/setup-config/org-units — read by all staff, changed by Super Admin / Admin, audited; the parent must be an
// existing unit or the company, no loops, a unit with children cannot be deleted, a rename moves its children).
// Without a backend: the current app's sample values, kept in the page only.
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { useRole } from '@/lib/rbac'
import { Badge, Button, Card, ConfirmDialog, DataTable, EmptyState, ErrorState, Field, Input, Modal, PageHeader, SearchInput, Select, StatCard } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { ORG_ROOT, apiEnabled, errMsg, isConfigAdmin, unitApi, type ApiUnit, type UnitBody } from './api'
import { INITIAL_UNITS, type OrgUnit, type OrgUnitType } from './sampleData'
import { Fact, FormError, IconAction, SampleDataNote, ev, today, useServerRows, useUrlFilters } from './shared'

const TYPES: OrgUnitType[] = ['Corporate Headquarters', 'Zonal Office', 'Regional Division', 'Functional Department']
const TYPE_TONE: Record<OrgUnitType, string> = { 'Corporate Headquarters': 'violet', 'Zonal Office': 'info', 'Regional Division': 'success', 'Functional Department': 'warning' }
const PARENTS = ['Dexter India Ltd', 'Corporate Headquarters', 'West Zone Operations Hub', 'North Zone Operations Hub', 'South Zone Operations Hub']
type Form = { code: string; name: string; type: OrgUnitType; parent: string; head: string; location: string; staff: string; atms: string; email: string; phone: string; status: OrgUnit['status'] }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const fromApi = (u: ApiUnit): OrgUnit => ({ ...u, id: u.code, type: u.type as OrgUnitType })

export default function OrgUnitList() {
  const toast = useToast()
  const role = useRole()
  const canWrite = !apiEnabled || isConfigAdmin(role)
  const server = useServerRows(unitApi.list, fromApi)
  const [local, setLocal] = useState<OrgUnit[]>(INITIAL_UNITS)
  const units = server.rows ?? (apiEnabled ? [] : local)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** Parent choices: the company root + every unit name (API mode), or the current app's fixed list. */
  const parents = useMemo(() => (apiEnabled ? [ORG_ROOT, ...units.map((u) => u.name).sort()] : PARENTS), [units])
  const f = useUrlFilters(['q', 'type', 'status'] as const)
  const [view, setView] = useState<OrgUnit | null>(null)
  const [editing, setEditing] = useState<OrgUnit | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [del, setDel] = useState<OrgUnit | null>(null)

  const stats = useMemo(
    () => ({
      total: units.length,
      zones: units.filter((u) => u.type === 'Zonal Office' || u.type === 'Corporate Headquarters').length,
      departments: units.filter((u) => u.type === 'Functional Department').length,
      staff: units.reduce((a, u) => a + u.staffCount, 0),
    }),
    [units],
  )
  const search = f.get('q')
  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    const t = f.get('type'), s = f.get('status')
    return units.filter(
      (u) =>
        (!q || u.code.toLowerCase().includes(q) || u.name.toLowerCase().includes(q) || u.headOfUnit.toLowerCase().includes(q) || u.location.toLowerCase().includes(q)) &&
        (!t || u.type === t) &&
        (!s || u.status === s),
    )
  }, [units, search, f])

  const openCreate = () => {
    setEditing(null)
    setErrors({})
    setFormError(null)
    setForm({ code: `ORG-DIV-${String(units.length + 1).padStart(3, '0')}`, name: '', type: 'Regional Division', parent: 'Corporate Headquarters', head: '', location: '', staff: '12', atms: '100', email: '', phone: '', status: 'Active' })
  }
  const openEdit = (u: OrgUnit) => {
    setEditing(u)
    setErrors({})
    setFormError(null)
    setForm({ code: u.code, name: u.name, type: u.type, parent: u.parentUnit, head: u.headOfUnit, location: u.location, staff: String(u.staffCount), atms: String(u.managedAtms), email: u.contactEmail || '', phone: u.contactPhone || '', status: u.status })
  }
  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((x) => (x ? { ...x, [k]: v } : x))
    setErrors((x) => ({ ...x, [k]: undefined }))
    setFormError(null)
  }
  const save = async () => {
    if (!form || busy) return
    const e: typeof errors = {}
    const count = (v: string) => (v.trim() === '' ? 0 : Number(v))
    if (!form.code.trim()) e.code = 'Enter the unit code.'
    else if (!/^[A-Za-z0-9][A-Za-z0-9-]{2,39}$/.test(form.code.trim())) e.code = 'Use letters, digits and - (3-40 characters).'
    else if (!editing && units.some((u) => u.code.toUpperCase() === form.code.trim().toUpperCase())) e.code = 'This unit code already exists.'
    if (form.name.trim().length < 2) e.name = 'Enter the unit name.'
    else if (units.some((u) => u.id !== editing?.id && u.name.toLowerCase() === form.name.trim().toLowerCase())) e.name = 'A unit with this name already exists.'
    if (form.head.trim().length < 2) e.head = 'Enter the head of unit.'
    if (form.location.trim().length < 2) e.location = 'Enter the operating location.'
    if (!Number.isInteger(count(form.staff)) || count(form.staff) < 0) e.staff = 'Enter a whole number (0 or more).'
    if (!Number.isInteger(count(form.atms)) || count(form.atms) < 0) e.atms = 'Enter a whole number (0 or more).'
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) e.email = 'Enter a valid e-mail address.'
    if (editing && form.parent.toLowerCase() === editing.name.toLowerCase()) e.parent = 'A unit cannot be its own parent.'
    setErrors(e)
    if (Object.keys(e).length) return
    const patch = {
      name: form.name.trim(), type: form.type, parentUnit: form.parent, headOfUnit: form.head.trim(), location: form.location.trim(),
      staffCount: count(form.staff), managedAtms: count(form.atms), contactEmail: form.email.trim(), contactPhone: form.phone.trim(), status: form.status,
    }
    if (apiEnabled) {
      setBusy(true)
      try {
        if (editing) await unitApi.update(editing.code, patch)
        else await unitApi.create({ code: form.code.trim().toUpperCase(), ...patch } satisfies UnitBody)
        toast.success(editing ? `Unit ${patch.name} updated` : `New unit ${patch.name} added`)
        setForm(null)
        server.reload()
      } catch (err) {
        setFormError(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    if (editing) {
      setLocal((prev) => prev.map((u) => (u.id === editing.id ? { ...u, ...patch } : u)))
      toast.success(`Unit ${form.name} updated`)
    } else {
      setLocal((prev) => [...prev, { id: `org-${Date.now()}`, code: form.code.trim(), ...patch, status: 'Active' }])
      toast.success(`New unit ${form.name} added`)
    }
    setForm(null)
  }

  const remove = async () => {
    if (!del) return
    if (apiEnabled) {
      setBusy(true)
      try {
        await unitApi.remove(del.code)
        toast.info(`Unit ${del.name} deleted`)
        setDel(null)
        server.reload()
      } catch (err) {
        toast.error(errMsg(err))
      } finally {
        setBusy(false)
      }
      return
    }
    setLocal((prev) => prev.filter((u) => u.id !== del.id))
    toast.info(`Unit ${del.name} deleted`)
    setDel(null)
  }

  const exportCsv = async () => {
    if (apiEnabled) {
      try {
        await unitApi.exportCsv({ q: search || undefined, type: f.get('type') || undefined, status: f.get('status') || undefined }, `organization-units-${today()}`)
        toast.success('Organization units exported')
      } catch (err) {
        toast.error(errMsg(err, 'Export failed'))
      }
      return
    }
    downloadCsv(
      `organization-units-${today()}`,
      ['#', 'Unit Code', 'Unit Name', 'Unit Type', 'Parent Unit', 'Head of Unit', 'Location / City', 'Associated Staff', 'Managed ATMs', 'Status'],
      filtered.map((u, i) => [String(i + 1), u.code, u.name, u.type, u.parentUnit, u.headOfUnit, u.location, String(u.staffCount), String(u.managedAtms), u.status]),
    )
    toast.success('Organization units exported')
  }

  const index = new Map(filtered.map((u, i) => [u.id, i + 1]))
  const columns = [
    { key: 'n', header: '#', cell: (u: OrgUnit) => <span className="text-muted tabular-nums">{index.get(u.id)}</span> },
    { key: 'code', header: 'Unit code', cell: (u: OrgUnit) => <span className="font-mono text-xs font-semibold whitespace-nowrap text-brand-700">{u.code}</span> },
    { key: 'name', header: 'Unit name', cell: (u: OrgUnit) => <span className="font-medium whitespace-nowrap text-ink">{u.name}</span> },
    { key: 'type', header: 'Unit type', cell: (u: OrgUnit) => <Badge tone={TYPE_TONE[u.type]}>{u.type}</Badge> },
    { key: 'parent', header: 'Parent unit', cell: (u: OrgUnit) => <span className="whitespace-nowrap">{u.parentUnit}</span> },
    { key: 'head', header: 'Head of unit / lead', cell: (u: OrgUnit) => <span className="block max-w-[220px] truncate" title={u.headOfUnit}>{u.headOfUnit}</span> },
    { key: 'loc', header: 'Location / city', cell: (u: OrgUnit) => <span className="whitespace-nowrap">{u.location}</span> },
    { key: 'staff', header: 'Staff count', align: 'right', cell: (u: OrgUnit) => <span className="whitespace-nowrap tabular-nums">{u.staffCount} staff</span> },
    { key: 'atms', header: 'Managed ATMs', align: 'right', cell: (u: OrgUnit) => <span className="tabular-nums">{u.managedAtms.toLocaleString('en-IN')}</span> },
    { key: 'st', header: 'Status', cell: (u: OrgUnit) => <Badge tone={u.status === 'Active' ? 'success' : 'neutral'} dot>{u.status}</Badge> },
    {
      key: 'x',
      header: 'Action',
      cell: (u: OrgUnit) => (
        <div className="flex items-center gap-0.5">
          <IconAction icon="eye" label="View unit details" onClick={() => setView(u)} />
          {canWrite ? <IconAction icon="edit" label="Edit unit" onClick={() => openEdit(u)} /> : null}
          {canWrite ? <IconAction icon="trash" label="Delete unit" danger onClick={() => setDel(u)} /> : null}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <PageHeader
        title="Organization units"
        breadcrumbs={[{ label: 'Onboarding', to: '/onboarding' }, { label: 'Setup', to: '/setup' }, { label: 'Business settings', to: '/setup/business-settings' }, { label: 'Organization unit' }]}
        actions={
          <>
            <Button variant="secondary" icon="download" onClick={() => void exportCsv()}>Export CSV</Button>
            {canWrite ? <Button icon="plus" onClick={openCreate}>New organization unit</Button> : null}
          </>
        }
      />
      <p className="-mt-2 text-[13px] text-muted">
        Manage corporate departments, branch divisions, regional hubs and operational hierarchy.
        {apiEnabled && !canWrite ? ' Only Super Admin and Admin can change organization units.' : null}
      </p>
      {apiEnabled ? null : <SampleDataNote what="Organization unit management" />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total business units" value={stats.total} icon="building" tone="brand" />
        <StatCard label="Zonal & HQ hubs" value={stats.zones} hint="Corporate headquarters and zonal offices" icon="mapPin" tone="violet" />
        <StatCard label="Functional departments" value={stats.departments} hint="CBR, finance, disputes" icon="layers" tone="warning" />
        <StatCard label="Associated staff" value={stats.staff} hint="Sum of unit staff counts" icon="users" tone="success" />
      </div>

      <Card className="flex min-h-0 flex-col">
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2.5">
          <SearchInput className="w-full sm:w-72" value={search} onChange={(v: string) => f.set('q', v)} placeholder="Search code, name, lead, city…" />
          <Select className="w-full sm:w-56" value={f.get('type')} onChange={ev((v) => f.set('type', v))} aria-label="Unit type">
            <option value="">All unit types</option>
            {TYPES.map((t) => <option key={t}>{t}</option>)}
          </Select>
          <Select className="w-full sm:w-36" value={f.get('status')} onChange={ev((v) => f.set('status', v))} aria-label="Status">
            <option value="">All statuses</option>
            <option>Active</option>
            <option>Inactive</option>
          </Select>
          {f.active ? <Button variant="ghost" size="sm" icon="x" onClick={f.clear}>Clear</Button> : null}
        </div>
        {server.error ? (
          <ErrorState message={server.error} onRetry={server.reload} />
        ) : (
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(u: OrgUnit) => u.id}
            loading={server.loading && !server.rows}
            minWidth={1240}
            empty={<EmptyState icon="building" title="No organization units found" description={units.length ? 'No units match your search.' : 'No organization units yet.'} />}
          />
        )}
        <div className="flex flex-col gap-1 border-t border-line px-4 py-2 text-xs text-muted sm:flex-row sm:justify-between">
          <span>Showing <b className="text-ink tabular-nums">{filtered.length}</b> of <b className="text-ink tabular-nums">{units.length}</b> business units</span>
          <span>Hierarchy governs access levels, territory assignments and reporting</span>
        </div>
      </Card>

      <Modal
        open={!!view}
        title={view ? `Organization unit: ${view.name}` : ''}
        description={view ? `${view.code} · ${view.type}` : ''}
        size="lg"
        onClose={() => setView(null)}
        footer={<Button variant="secondary" onClick={() => setView(null)}>Close</Button>}
      >
        {view ? (
          <dl className="grid gap-3 sm:grid-cols-2">
            <Fact label="Head of unit">{view.headOfUnit}</Fact>
            <Fact label="Parent organization">{view.parentUnit}</Fact>
            <Fact label="Operating location">{view.location}</Fact>
            <Fact label="Managed terminals"><b className="text-brand-700 tabular-nums">{view.managedAtms.toLocaleString('en-IN')} ATMs</b></Fact>
            <Fact label="Staff count">{view.staffCount}</Fact>
            <Fact label="Status">{view.status}</Fact>
            <Fact label="Official email"><span className="font-mono text-xs">{view.contactEmail}</span></Fact>
            <Fact label="Official phone"><span className="font-mono text-xs">{view.contactPhone}</span></Fact>
          </dl>
        ) : null}
      </Modal>

      <Modal
        open={!!form}
        title={editing ? `Edit organization unit: ${editing.code}` : 'Add organization unit'}
        description="Define unit parameters, reporting hierarchy and assigned operational management."
        size="xl"
        onClose={() => (busy ? undefined : setForm(null))}
        footer={
          <>
            <Button variant="secondary" disabled={busy} onClick={() => setForm(null)}>Cancel</Button>
            <Button loading={busy} onClick={() => void save()}>{editing ? 'Save changes' : 'Create unit'}</Button>
          </>
        }
      >
        {form ? (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              void save()
            }}
          >
            <FormError message={formError} />
            <Field label="Unit code" required error={errors.code} htmlFor="org-code">
              <Input id="org-code" className="font-mono" invalid={!!errors.code} value={form.code} disabled={!!editing} onChange={ev((v) => set('code', v.toUpperCase()))} />
            </Field>
            <Field label="Unit name" required error={errors.name} htmlFor="org-name">
              <Input id="org-name" invalid={!!errors.name} placeholder="e.g. West Zone Operations Hub" value={form.name} onChange={ev((v) => set('name', v))} />
            </Field>
            <Field label="Unit type" htmlFor="org-type">
              <Select id="org-type" value={form.type} onChange={ev((v) => set('type', v as OrgUnitType))}>
                {TYPES.map((t) => <option key={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="Parent organization unit" error={errors.parent} htmlFor="org-parent">
              <Select id="org-parent" value={form.parent} onChange={ev((v) => set('parent', v))}>
                {[...new Set([...parents, form.parent])].filter((p) => !editing || p !== editing.name).map((p) => <option key={p}>{p}</option>)}
              </Select>
            </Field>
            <Field label="Head of unit / lead" required error={errors.head} htmlFor="org-head">
              <Input id="org-head" invalid={!!errors.head} placeholder="e.g. Ranjeet Pal (Zonal VP)" value={form.head} onChange={ev((v) => set('head', v))} />
            </Field>
            <Field label="Operating location / city" required error={errors.location} htmlFor="org-loc">
              <Input id="org-loc" invalid={!!errors.location} placeholder="e.g. Ahmedabad (SG Highway)" value={form.location} onChange={ev((v) => set('location', v))} />
            </Field>
            <Field label="Staff count" error={errors.staff} htmlFor="org-staff">
              <Input id="org-staff" type="number" min={0} step={1} invalid={!!errors.staff} value={form.staff} onChange={ev((v) => set('staff', v))} />
            </Field>
            <Field label="Managed ATMs" error={errors.atms} htmlFor="org-atms">
              <Input id="org-atms" type="number" min={0} step={1} invalid={!!errors.atms} value={form.atms} onChange={ev((v) => set('atms', v))} />
            </Field>
            <Field label="Official email" error={errors.email} htmlFor="org-email">
              <Input id="org-email" type="email" className="font-mono" invalid={!!errors.email} placeholder="e.g. west.zone@dexter.in" value={form.email} onChange={ev((v) => set('email', v))} />
            </Field>
            <Field label="Official phone" htmlFor="org-phone">
              <Input id="org-phone" className="font-mono" placeholder="e.g. +91 79 4410 8800" value={form.phone} onChange={ev((v) => set('phone', v))} />
            </Field>
            {editing ? (
              <Field label="Status" htmlFor="org-status">
                <Select id="org-status" value={form.status} onChange={ev((v) => set('status', v as Form['status']))}>
                  <option>Active</option>
                  <option>Inactive</option>
                </Select>
              </Field>
            ) : null}
          </form>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={!!del}
        title="Delete organization unit"
        description={del ? `Remove unit ${del.name} (${del.code})?` : ''}
        confirmLabel="Delete"
        busy={busy}
        onClose={() => setDel(null)}
        onConfirm={() => void remove()}
      />
    </div>
  )
}
