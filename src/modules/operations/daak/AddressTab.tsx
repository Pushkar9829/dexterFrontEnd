// Daak › Address Master tab: saved addresses reused by Outward Dak. Same store and calls as the current panel
// (useAddresses + saveAddressAsync → /courier/addresses in API mode). Edits need a reason; the old version goes to
// the address history; past dispatches keep their own snapshot. Search in the URL (`?aq=`).
import { useMemo, useState } from 'react'
import { addressSnapshot, useAddresses, type Address } from '@/data/workflow'
import { saveAddressAsync, useDaakLoad } from '@/data/daakData'
import { canManageDak, useOpsUser } from '../recon/opsAccess'
import { searchAddresses } from '../recon/util'
import { ListBar } from '@/ds/ListBar'
import { fmtDay } from '@/lib/format'
import { Button, Card, EmptyState, Field, Input, Modal, Textarea } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useDebouncedSearch, useUrlFilters } from '@/lib/listState'
import { useMasterOptions } from '@/lib/masters'
import { onSelect } from '../shared'
import { fmtDt } from './ui'

type AddrDraft = {
  id?: string
  name: string
  organization: string
  line1: string
  city: string
  state: string
  pin: string
  phone: string
  tags: string
}
const blank: AddrDraft = { name: '', organization: '', line1: '', city: '', state: '', pin: '', phone: '', tags: '' }

/** Create / edit one Address Master entry. Edits need a reason; the old version goes to the address history. */
export function AddressEditor({ initial, onClose, onSaved }: { initial?: Address; onClose: () => void; onSaved?: (id: string) => void }) {
  const toast = useToast()
  const [d, setD] = useState<AddrDraft>(() => (initial ? { ...initial, tags: initial.tags.join(', ') } : blank))
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  // State suggestions from the 'states' master (free text still allowed: the address master stores any string)
  const stateOpts = useMasterOptions('states').options
  const save = async () => {
    if (initial && !reason.trim()) return setErr('Reason for the address change is mandatory')
    if (busy) return
    setBusy(true)
    setErr('')
    const res = await saveAddressAsync(
      {
        ...d,
        tags: d.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      },
      reason,
    ).finally(() => setBusy(false))
    if (!res.ok) return setErr(res.error)
    toast.success(initial ? 'Address updated — past dispatches keep their snapshot' : `Address ${res.id} saved to the Address Master`)
    onSaved?.(res.id)
    onClose()
  }
  const f = (k: keyof AddrDraft, label: string, req?: boolean, cls?: string, list?: string) => (
    <Field label={label} required={req} className={cls}>
      <Input list={list} value={d[k] ?? ''} onChange={onSelect((v) => setD((x) => ({ ...x, [k]: v })))} />
    </Field>
  )
  return (
    <Modal
      open
      size="lg"
      title={initial ? `Edit ${initial.id}` : 'New address'}
      description="Address Master — saved addresses are reused in Outward Dak"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save()}>
            Save address
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {f('name', 'Contact person / designation', true)}
        {f('organization', 'Organisation', true)}
        {f('line1', 'Address line', true, 'sm:col-span-2')}
        {f('city', 'City', true)}
        {f('state', 'State', false, undefined, 'dak-addr-states')}
        <datalist id="dak-addr-states">
          {stateOpts.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </datalist>
        {f('pin', 'PIN code', true)}
        {f('phone', 'Phone')}
        {f('tags', 'Tags (comma separated)', false, 'sm:col-span-2')}
        {initial ? (
          <Field label="Reason for change" required hint="Stored in the address history." className="sm:col-span-2">
            <Textarea rows={2} value={reason} onChange={onSelect(setReason)} placeholder="Reason (mandatory)" />
          </Field>
        ) : null}
      </div>
      {err ? <p className="mt-3 rounded-md bg-danger-50 px-3 py-2 text-body text-danger-700">{err}</p> : null}
    </Modal>
  )
}

export default function AddressTab() {
  useDaakLoad() // API mode: hydrates the Address Master from /courier/addresses
  const list = useAddresses()
  const u = useOpsUser()
  const canEdit = canManageDak(u)
  const { values, update } = useUrlFilters(['aq'] as const)
  const search = useDebouncedSearch(values.aq, (aq) => update({ aq }, { replace: true }))
  const [editing, setEditing] = useState<Address | 'new' | null>(null)
  const [histId, setHistId] = useState<string | null>(null)
  const rows = useMemo(() => searchAddresses(list, values.aq), [list, values.aq])
  const hist = list.find((a) => a.id === histId)

  return (
    <div className="space-y-3">
      <Card className="overflow-hidden">
        <ListBar
          count={rows.length}
          of={list.length}
          noun={['address', 'addresses']}
          search={{
            value: search.draft,
            onChange: search.onChange,
            placeholder: 'Name, organisation, city, PIN, tag…',
            label: 'Search addresses',
          }}
        >
          {canEdit ? (
            <Button size="sm" icon="plus" onClick={() => setEditing('new')}>
              New address
            </Button>
          ) : null}
        </ListBar>
      </Card>
      <p
        className="truncate text-label text-muted"
        title="Saved addresses are reused in Outward Dak. Updating an address never changes past dispatch records — each dispatch keeps the snapshot taken at dispatch time."
      >
        Saved addresses are reused in Outward Dak. Updating an address never changes past dispatch records — each dispatch keeps the
        snapshot taken at dispatch time.
      </p>
      {rows.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((a) => (
            <Card key={a.id} className="p-4">
              <div className="flex items-start gap-2">
                <Icon name="mapPin" size={16} className="mt-0.5 shrink-0 text-brand-600" />
                <div className="min-w-0 flex-1">
                  <div className="text-body font-semibold text-ink">{a.organization}</div>
                  <div className="text-body text-ink-soft">{a.name}</div>
                  <div className="mt-1 text-label text-muted">
                    {a.line1}, {a.city}, {a.state} - {a.pin}
                  </div>
                  <div className="text-label text-muted">{a.phone}</div>
                </div>
                <span className="text-caption font-semibold text-muted">{a.id}</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {a.tags.map((t) => (
                  <span key={t} className="rounded bg-sunken px-1.5 text-caption text-ink-soft">
                    {t}
                  </span>
                ))}
                <span className="ml-auto text-caption text-muted">Updated {fmtDay(a.updatedAt)}</span>
              </div>
              <div className="mt-3 flex gap-2">
                {canEdit ? (
                  <Button size="sm" variant="edit-outline" icon="edit" onClick={() => setEditing(a)}>
                    Edit
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="brand-outline"
                  icon="history"
                  onClick={() => setHistId(a.id)}
                  className={a.history.length ? '' : 'opacity-60'}
                >
                  History ({a.history.length})
                </Button>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <EmptyState
            icon="mapPin"
            title="No address matches"
            description={values.aq ? 'Try another search.' : 'No saved addresses yet.'}
          />
        </Card>
      )}
      {editing ? <AddressEditor initial={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} /> : null}
      {hist ? (
        <Modal open size="xl" title={`${hist.id} history`} description={hist.organization} onClose={() => setHistId(null)}>
          <div className="space-y-2 text-body">
            <div className="rounded-md bg-success-50 px-3 py-2">
              <b>Current:</b> {addressSnapshot(hist)}
            </div>
            {[...hist.history].reverse().map((h, i) => (
              <div key={`${h.at}-${i}`} className="rounded-md border border-line px-3 py-2">
                <div className="text-label text-muted">
                  {fmtDt(h.at)} · {h.by}
                </div>
                <div className="text-ink-soft line-through decoration-line-strong">{h.snapshot}</div>
              </div>
            ))}
            {!hist.history.length ? <p className="text-muted">No changes since creation.</p> : null}
          </div>
        </Modal>
      ) : null}
    </div>
  )
}
