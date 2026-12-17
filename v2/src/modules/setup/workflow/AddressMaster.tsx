// Setup › Address master (v2). Saved dispatch addresses with version history.
// API mode: the Dak desk's existing Address Master endpoint (/courier/addresses — the same rows Outward Dak reuses):
// adding / editing waits for the server, edits need a reason and keep the old version, and an address is deactivated
// rather than deleted. Without a backend: the current app's local store (addressStore in @/data/workflow).
import { useMemo, useState } from 'react'
import { downloadCsv } from '@/lib/export'
import { actorName, addressSnapshot, addressStore, logAudit, nowIso, useAddresses, type Address } from '@/data/workflow'
import { Alert, Badge, Button, DataTable, ErrorState, Field, Input, Modal, PageHeader } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { addressApi, apiEnabled, errMsg, type ApiAddress } from '../config/api'
import { useServerRows } from '../config/shared'
import { Empty, FilterBar, FilterSelect, ListCard, crumbs, fmtD, fmtDT, usePaged, val } from './shared'

const CSV_COLS = ['Address ID', 'Name / Attention', 'Organization', 'Address', 'City', 'State', 'PIN', 'Phone', 'Tags', 'Status', 'Updated']
type Form = { name: string; organization: string; line1: string; city: string; state: string; pin: string; phone: string; tags: string }
type Errors = Partial<Record<keyof Form | 'reason', string>>
const EMPTY: Form = { name: '', organization: '', line1: '', city: '', state: '', pin: '', phone: '', tags: '' }
/** Row shown on this screen: the shared Address shape + the server's active flag (always true locally). */
type Row = Address & { active: boolean }

/** Server history holds the snapshot written by each change; earlier versions are all but the last, each valid until the next change. */
const fromApi = (a: ApiAddress): Row => {
  const h = a.history ?? []
  return {
    id: a.addressId, name: a.name, organization: a.organization, line1: a.line1, city: a.city, state: a.state, pin: a.pin, phone: a.phone, tags: a.tags ?? [], active: a.active !== false,
    updatedAt: (a.updatedAt ?? h.at(-1)?.at ?? '').slice(0, 10),
    history: h.slice(0, -1).map((x, i) => ({ at: h[i + 1]!.at, by: `${h[i + 1]!.by}${h[i + 1]!.reason ? ` (${h[i + 1]!.reason})` : ''}`, snapshot: x.snapshot })),
  }
}

export default function AddressMaster() {
  // client 17.12.2026: view only here — addresses are added / edited in Operations › Postal & courier › Addresses
  const canCreate = false
  const canEdit = false
  const localList = useAddresses()
  const server = useServerRows(addressApi.list, fromApi)
  const list: Row[] = server.rows ?? (apiEnabled ? [] : localList.map((a) => ({ ...a, active: true })))
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('all')
  const [state, setState] = useState('all')
  const [status, setStatus] = useState('all')
  const [edit, setEdit] = useState<Row | 'new' | null>(null)
  const [hist, setHist] = useState<Row | null>(null)
  const tags = useMemo(() => [...new Set(list.flatMap((a) => a.tags))].sort(), [list])
  const states = useMemo(() => [...new Set(list.map((a) => a.state))].sort(), [list])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return list.filter(
      (a) =>
        (tag === 'all' || a.tags.includes(tag)) && (state === 'all' || a.state === state) && (status === 'all' || (status === 'Active') === a.active) &&
        (!s || addressSnapshot(a).toLowerCase().includes(s) || a.id.toLowerCase().includes(s)),
    )
  }, [list, q, tag, state, status])
  const pg = usePaged(rows, `${q}|${tag}|${state}|${status}`)

  const columns = [
    { key: 'id', header: 'Address ID', cell: (a: Row) => <span className="font-semibold">{a.id}</span> },
    { key: 'name', header: 'Name / attention', cell: (a: Row) => a.name },
    { key: 'org', header: 'Organization', cell: (a: Row) => a.organization },
    { key: 'line', header: 'Address', cell: (a: Row) => <span className="block max-w-56 truncate" title={a.line1}>{a.line1}</span> },
    { key: 'city', header: 'City', cell: (a: Row) => a.city },
    { key: 'state', header: 'State', cell: (a: Row) => a.state },
    { key: 'pin', header: 'PIN', cell: (a: Row) => a.pin },
    { key: 'phone', header: 'Phone', cell: (a: Row) => a.phone },
    { key: 'tags', header: 'Tags', cell: (a: Row) => <span className="flex flex-wrap gap-1">{a.tags.map((t) => <Badge key={t} tone="brand">{t}</Badge>)}{a.active ? null : <Badge tone="neutral" dot>Inactive</Badge>}</span> },
    { key: 'upd', header: 'Updated', cell: (a: Row) => <span className="whitespace-nowrap">{a.updatedAt ? fmtD(a.updatedAt) : '—'}</span> },
    { key: 'ver', header: 'Versions', cell: (a: Row) => a.history.length + 1 },
    {
      key: 'act',
      header: 'Actions',
      cell: (a: Row) => (
        <div className="flex gap-3 font-medium text-brand-700">
          {canEdit ? (
            <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => setEdit(a)}>
              <Icon name="edit" size={13} /> Edit
            </button>
          ) : null}
          <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => setHist(a)}>
            <Icon name="history" size={13} /> History
          </button>
        </div>
      ),
    },
  ]

  return (
    <div data-fill className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader
        title="Address master"
        breadcrumbs={crumbs()}
        actions={canCreate ? <Button icon="plus" onClick={() => setEdit('new')}>Add address</Button> : null}
      />
      <p className="-mt-2 shrink-0 text-xs text-muted">
        Saved addresses for outgoing dak / courier and letters: search and reuse instead of typing again. View only: add or edit addresses in Postal & courier. Dispatch records keep their own snapshot.
        {apiEnabled ? ' These are the Dak desk’s saved addresses (also used by Outward Dak). Addresses are deactivated, not deleted.' : ' Stored in this browser only (no server in this demo).'}
      </p>
      <FilterBar
        search={q}
        onSearch={setQ}
        placeholder="Name, organisation, city, PIN…"
        onReset={() => {
          setQ('')
          setTag('all')
          setState('all')
          setStatus('all')
        }}
        onDownload={() => downloadCsv('address-master', CSV_COLS, rows.map((a) => [a.id, a.name, a.organization, a.line1, a.city, a.state, a.pin, a.phone, a.tags.join('; '), a.active ? 'Active' : 'Inactive', a.updatedAt]))}
      >
        <FilterSelect label="Tag" value={tag} onChange={setTag} options={tags} all="All tags" />
        <FilterSelect label="State" value={state} onChange={setState} options={states} all="All states" />
        {apiEnabled ? <FilterSelect label="Status" value={status} onChange={setStatus} options={['Active', 'Inactive']} all="All statuses" /> : null}
      </FilterBar>
      <ListCard title="Saved addresses" total={rows.length} pg={pg}>
        {server.error ? (
          <ErrorState message={server.error} onRetry={server.reload} />
        ) : (
          <DataTable columns={columns} rows={pg.slice} rowKey={(a: Row) => a.id} loading={server.loading && !server.rows} minWidth={1300} empty={<Empty text={list.length ? undefined : 'No saved addresses yet.'} />} />
        )}
      </ListCard>
      {edit ? <AddressModal key={edit === 'new' ? 'new' : edit.id} addr={edit === 'new' ? undefined : edit} list={list} onSaved={server.reload} onClose={() => setEdit(null)} /> : null}
      {hist ? (
        <Modal open title="Address history" description={`${hist.id} · ${hist.organization}`} onClose={() => setHist(null)} size="xl" footer={<Button onClick={() => setHist(null)}>Close</Button>}>
          <ul className="space-y-2 text-[12px]">
            <li className="rounded-lg border border-success-600/20 bg-success-50 p-3">
              <div className="font-semibold text-ink">Current · {hist.updatedAt ? fmtD(hist.updatedAt) : '—'}{hist.active ? '' : ' · Inactive'}</div>
              {addressSnapshot(hist)}
            </li>
            {[...hist.history].reverse().map((x, i) => (
              <li key={`${x.at}-${i}`} className="rounded-lg border border-line p-3">
                <div className="font-semibold text-ink-soft">Until {fmtDT(x.at)} · changed by {x.by}</div>
                {x.snapshot}
              </li>
            ))}
            {hist.history.length === 0 ? <li className="text-muted">No earlier versions.</li> : null}
          </ul>
        </Modal>
      ) : null}
    </div>
  )
}

function AddressModal({ addr, list, onSaved, onClose }: { addr?: Row; list: Row[]; onSaved: () => void; onClose: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<Form>(addr ? { ...addr, tags: addr.tags.join(', ') } : EMPTY)
  const [reason, setReason] = useState('')
  const [active, setActive] = useState(addr?.active ?? true)
  const [err, setErr] = useState<Errors>({})
  const [serverErr, setServerErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof Form, v: string) => {
    setF((p) => ({ ...p, [k]: v }))
    setErr((e) => ({ ...e, [k]: undefined }))
    setServerErr(null)
  }
  const save = async () => {
    if (busy) return
    const e: Errors = {}
    if (f.name.trim().length < 2) e.name = 'Name / attention is required.'
    if (f.organization.trim().length < 2) e.organization = 'Organisation is required.'
    if (f.line1.trim().length < 2) e.line1 = 'Address line is required.'
    if (f.city.trim().length < 2) e.city = 'City is required.'
    if (f.state.trim().length < 2) e.state = 'State is required.'
    if (!/^[1-9]\d{5}$/.test(f.pin.trim())) e.pin = 'Enter a valid 6-digit PIN code.'
    if (!/^[0-9+\-\s()]{8,16}$/.test(f.phone.trim())) e.phone = 'Enter a valid phone number.'
    if (apiEnabled && addr && reason.trim().length < 3) e.reason = 'Give the reason for the change (at least 3 characters).'
    setErr(e)
    if (Object.keys(e).length) return
    const tags = [...new Set(f.tags.split(',').map((t) => t.trim()).filter(Boolean))]
    const data = { name: f.name.trim(), organization: f.organization.trim(), line1: f.line1.trim(), city: f.city.trim(), state: f.state.trim(), pin: f.pin.trim(), phone: f.phone.trim(), tags }
    const dupe = list.find((a) => a.id !== addr?.id && addressSnapshot({ ...a }).toLowerCase() === addressSnapshot({ ...a, ...data }).toLowerCase())
    if (dupe) {
      setServerErr(`This address already exists as ${dupe.id}. Reuse it instead.`)
      return
    }
    const changed = !addr || active !== addr.active || (Object.keys(data) as (keyof typeof data)[]).some((k) => JSON.stringify(data[k]) !== JSON.stringify(addr[k]))
    if (!changed) {
      toast.info('No changes to save.')
      return
    }
    if (apiEnabled) {
      setBusy(true)
      try {
        if (addr) {
          await addressApi.update(addr.id, { ...data, ...(active !== addr.active ? { active } : {}), reason: reason.trim() })
          toast.success(`${addr.id} updated. The previous version is kept in history.`)
        } else {
          const a = await addressApi.create(data)
          toast.success(`Address ${a.addressId} saved.`)
        }
        onSaved()
        onClose()
      } catch (x) {
        setServerErr(errMsg(x))
      } finally {
        setBusy(false)
      }
      return
    }
    const today = nowIso().slice(0, 10)
    if (addr) {
      addressStore.set((l) => l.map((a) => (a.id === addr.id ? { ...a, ...data, updatedAt: today, history: [...a.history, { at: nowIso(), by: actorName(), snapshot: addressSnapshot(a) }] } : a)))
      logAudit('Address Master', addr.id, 'Address updated (old version kept)', addressSnapshot(addr))
      toast.success(`${addr.id} updated. The previous version is kept in history.`)
    } else {
      const n = list.reduce((m, a) => Math.max(m, Number(a.id.replace(/\D/g, '')) || 0), 0) + 1
      const id = `ADR-${String(n).padStart(3, '0')}`
      addressStore.set((l) => [{ id, ...data, updatedAt: today, history: [] }, ...l])
      logAudit('Address Master', id, 'Address added', `${data.organization}, ${data.city}`)
      toast.success(`Address ${id} saved.`)
    }
    onClose()
  }
  const field = (k: keyof Form, label: string, opts: { required?: boolean; wide?: boolean; hint?: string; numeric?: boolean } = {}) => (
    <Field label={label} required={opts.required} error={err[k]} hint={opts.hint} htmlFor={`adr-${k}`} className={opts.wide ? 'sm:col-span-2' : ''}>
      <Input
        id={`adr-${k}`}
        invalid={!!err[k]}
        value={f[k]}
        inputMode={opts.numeric ? 'numeric' : undefined}
        maxLength={opts.numeric ? 6 : undefined}
        onChange={(e: { target: { value: string } }) => set(k, opts.numeric ? val(e).replace(/\D/g, '') : val(e))}
      />
    </Field>
  )
  return (
    <Modal
      open
      title={addr ? `Edit ${addr.id}` : 'Add address'}
      description={addr ? 'Saving keeps the current version in history.' : 'Saved addresses can be searched and reused in dispatch.'}
      onClose={busy ? undefined : onClose}
      size="xl"
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>Save</Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {serverErr ? <Alert tone="error" className="sm:col-span-2">{serverErr}</Alert> : null}
        {field('name', 'Name / attention', { required: true })}
        {field('organization', 'Organization', { required: true })}
        {field('line1', 'Address line', { required: true, wide: true })}
        {field('city', 'City', { required: true })}
        {field('state', 'State', { required: true })}
        {field('pin', 'PIN code', { required: true, numeric: true })}
        {field('phone', 'Phone', { required: true })}
        {field('tags', 'Tags', { wide: true, hint: 'Comma separated, e.g. Bank, NPCI, Internal' })}
        {apiEnabled && addr ? (
          <>
            <Field label="Reason for change" required error={err.reason} htmlFor="adr-reason" className="sm:col-span-2">
              <Input id="adr-reason" invalid={!!err.reason} value={reason} placeholder="e.g. New office address" onChange={(e: { target: { value: string } }) => (setReason(val(e)), setErr((x) => ({ ...x, reason: undefined })))} />
            </Field>
            <label className="flex items-center gap-2 text-[13px] sm:col-span-2">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (inactive addresses are not offered in Outward Dak)
            </label>
          </>
        ) : null}
      </div>
    </Modal>
  )
}
