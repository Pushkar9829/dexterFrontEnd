// RP roll request / entry form (`/operations/rp-rolls/entry`, `/request`, `/new`: the same form on every path, as in
// the current app). The ATM / Site ID must exist in the Site Master (site fields come from it); the record is saved
// with addRpRollRecordAsync (API: optional document upload, then POST /ops-intel/rp-rolls; mock: browser sheet).
// Save draft / Reset keep using the same browser draft. The current page pre-filled a sample dispatch (MCRM0389,
// KVP-H-610, Z49557733…); v2 does that only without a server, under a "Sample data" banner.
// Client UAT 16.12.2026: "Despatch Challan No." is now "POD Number" (same stored field); the logistics company is a
// searchable list that also takes a new name; Dispatch Details read Dispatch Date | Docket Number | Logistics Company |
// Delivery Date | Status | Remark; Machine Type (NCR / CRM / Perto) defaults from the Site Master machine. `?id=RPR…`
// (the ATM ID link in the list) opens a saved record here for editing (PATCH /ops-intel/rp-rolls/:id; ATM fixed).
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { resolveSite, siteFields } from '@/lib/siteRef'
import {
  COURIER_LIST,
  HUB_LOCATIONS_LIST,
  KNOWN_ATMS,
  RP_API_STATUSES,
  RP_MACHINE_TYPES,
  STATES_LIST,
  addRpRollRecordAsync,
  clearStoredDraft,
  getRpRollAsync,
  getStoredDraft,
  rpDateToIso,
  rpMachineOf,
  saveStoredDraft,
  updateRpRollAsync,
  updateRpRollLocal,
  type RpRollRecord,
} from '@/data/rpRolls'
import { FileDrop } from '@/ds/FileDrop'
import { FORM_BAR, CRISP_SCOPE, Alert, Button, Field, Input, Loading, PageHeader, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import { fmtSize, onSelect } from '../shared'
import { Panel } from '@/ds/Panel'
import { MONTHS } from '@/lib/format'

/** yyyy-mm-dd → "19-Nov-2026" (the register's date format). */
const toRp = (iso: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${MONTHS[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}` : iso
const MAX_BYTES = 5 * 1024 * 1024
const STATES = STATES_LIST.filter((s) => s !== 'All States')

type FormState = Pick<
  RpRollRecord,
  | 'atmId'
  | 'siteId'
  | 'franchiseeName'
  | 'frName'
  | 'frNumber'
  | 'hubLocations'
  | 'frAddressWithPin'
  | 'state'
  | 'pinCode'
  | 'despatchChallanNo'
  | 'dispatchedViaCourierName'
  | 'docketNo'
  | 'dispatchDate'
  | 'deliveryStatusDate'
  | 'remarks'
> & { status: string; machineType: string }
const EMPTY: FormState = {
  atmId: '',
  siteId: '',
  franchiseeName: '',
  frName: '',
  frNumber: '',
  hubLocations: HUB_LOCATIONS_LIST[0],
  frAddressWithPin: '',
  state: 'UTTAR PRADESH',
  pinCode: '',
  despatchChallanNo: '',
  dispatchedViaCourierName: 'DTDC',
  docketNo: '',
  dispatchDate: '',
  deliveryStatusDate: '',
  remarks: '',
  status: 'Dispatched',
  machineType: '',
}
/** Saved record → form (edit mode). The register keeps the status in Remarks when no remark was typed. */
const fromRecord = (r: RpRollRecord): FormState => {
  const status = r.status || RP_API_STATUSES.find((x) => x.toLowerCase() === (r.remarks || '').toLowerCase()) || 'Dispatched'
  return {
    atmId: r.atmId,
    siteId: r.siteId,
    franchiseeName: r.franchiseeName,
    frName: r.frName,
    frNumber: r.frNumber,
    hubLocations: r.hubLocations,
    frAddressWithPin: r.frAddressWithPin,
    state: r.state,
    pinCode: r.pinCode,
    despatchChallanNo: r.despatchChallanNo || '',
    dispatchedViaCourierName: r.dispatchedViaCourierName || '',
    docketNo: r.docketNo || '',
    dispatchDate: r.dispatchDate || '',
    deliveryStatusDate: r.deliveryStatusDate || '',
    remarks: (r.remarks || '').toLowerCase() === status.toLowerCase() ? '' : r.remarks || '',
    status,
    machineType: rpMachineOf(r.machineType) || rpMachineOf(resolveSite(r.siteId || r.atmId)?.machineType),
  }
}
function initial(): { form: FormState; sample: boolean } {
  const d = getStoredDraft()
  if (!apiEnabled) {
    // mock mode keeps the current page's sample pre-fill (draft values win)
    const k = KNOWN_ATMS[0]
    const base: FormState = {
      ...EMPTY,
      atmId: k.atmId,
      siteId: k.siteId,
      franchiseeName: k.franchiseeName,
      frName: k.frName,
      frNumber: k.frNumber,
      hubLocations: k.hubLocations,
      frAddressWithPin: k.frAddressWithPin,
      state: k.state,
      pinCode: k.pinCode,
      despatchChallanNo: 'KVP-H-610',
      docketNo: 'Z49557733',
      dispatchDate: '19-Nov-2026',
      deliveryStatusDate: '24-Nov-2026',
      status: 'Delivered',
      machineType: rpMachineOf(resolveSite(k.siteId)?.machineType),
    }
    const out = { ...base }
    for (const key of Object.keys(base) as (keyof FormState)[]) if (d?.[key]) out[key] = String(d[key])
    return { form: out, sample: !d }
  }
  const out = { ...EMPTY }
  for (const key of Object.keys(EMPTY) as (keyof FormState)[]) if (d?.[key]) out[key] = String(d[key])
  return { form: out, sample: false }
}

export default function RpRollsEntry() {
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const editId = params.get('id') || ''
  const [init] = useState(() => (editId ? { form: EMPTY, sample: false } : initial()))
  const [f, setF] = useState<FormState>(init.form)
  const machines = useMasterOptions('rpMachineTypes', { fallback: RP_MACHINE_TYPES }).options // Masters: fixed codes, admin-renamed labels
  // admin-editable masters: hub locations ('hubLocations') and logistics companies (dak 'couriers'); consts = offline fallback
  const hubs = useMasterOptions('hubLocations', { current: f.hubLocations || undefined, fallback: HUB_LOCATIONS_LIST }).options
  const couriers = useMasterOptions('couriers', { fallback: COURIER_LIST }).options
  const [editing, setEditing] = useState<RpRollRecord | null>(null)
  const [editError, setEditError] = useState('')
  useEffect(() => {
    if (!editId) return
    let live = true
    setEditing(null)
    setEditError('')
    getRpRollAsync(editId)
      .then((r) => {
        if (!live) return
        if (!r) return setEditError(`RP roll record ${editId} was not found`)
        setEditing(r)
        setF(fromRecord(r))
      })
      .catch((e: unknown) => live && setEditError(e instanceof Error ? e.message : 'Could not load the record'))
    return () => {
      live = false
    }
  }, [editId])
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const set = (k: keyof FormState) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))

  const site = f.atmId.trim() ? resolveSite(f.atmId) : undefined
  const atmUnknown = Boolean(f.atmId.trim()) && !site
  const onAtm = (v: string) => {
    const known = KNOWN_ATMS.find((k) => k.atmId.toLowerCase() === v.trim().toLowerCase())
    if (known) {
      const m = rpMachineOf(resolveSite(known.siteId)?.machineType)
      setF((p) => ({
        ...p,
        atmId: known.atmId,
        siteId: known.siteId,
        franchiseeName: known.franchiseeName,
        frName: known.frName,
        frNumber: known.frNumber,
        hubLocations: known.hubLocations,
        frAddressWithPin: known.frAddressWithPin,
        state: known.state,
        pinCode: known.pinCode,
        ...(m ? { machineType: m } : {}),
      }))
      toast.info(`Loaded details for ATM ${known.atmId}`)
      return
    }
    const s = resolveSite(v)
    setF((p) => ({
      ...p,
      atmId: v,
      ...(s
        ? {
            siteId: s.siteId,
            franchiseeName: siteFields(s).franchise,
            state: s.state.toUpperCase(),
            pinCode: s.pin,
            frAddressWithPin: `${s.address}, ${s.state} ${s.pin}`,
            ...(rpMachineOf(s.machineType) ? { machineType: rpMachineOf(s.machineType) } : {}),
          }
        : {}),
    }))
  }

  const saveDraft = () => {
    saveStoredDraft({ ...f })
    toast.success('RP roll request draft saved (in this browser)')
  }
  const reset = () => {
    if (editing) {
      setF(fromRecord(editing))
      setTried(false)
      return toast.info('Changes discarded')
    }
    setF(EMPTY)
    setFile(null)
    setTried(false)
    clearStoredDraft()
    toast.info('Form cleared')
  }

  /** Edit mode: PATCH the saved record (the ATM / site stays as recorded). */
  const saveEdit = async (r: RpRollRecord) => {
    setTried(true)
    if (!f.frAddressWithPin.trim()) return toast.error('Please enter the delivery address with PIN code')
    if (!f.docketNo.trim()) return toast.error('Please enter the docket number')
    if (!f.dispatchedViaCourierName.trim()) return toast.error('Please choose or type the logistics company')
    const dispatchDate = rpDateToIso(f.dispatchDate)
    if (!dispatchDate) return toast.error('Please enter the dispatch date')
    setBusy(true)
    try {
      if (apiEnabled) {
        await updateRpRollAsync(
          r.id,
          {
            podNumber: f.despatchChallanNo.trim(),
            courierName: f.dispatchedViaCourierName.trim(),
            docketNo: f.docketNo.trim(),
            dispatchDate,
            deliveryStatus: f.status,
            deliveryStatusDate: rpDateToIso(f.deliveryStatusDate),
            remarks: f.remarks.trim(),
            hubLocation: f.hubLocations.trim(),
            machineType: f.machineType || undefined,
            frAddressWithPin: f.frAddressWithPin.trim(),
            frNumber: f.frNumber.trim(),
          },
          ['podNumber', 'remarks', 'deliveryStatusDate', 'frNumber'],
        )
      } else {
        updateRpRollLocal(r.id, { ...f, despatchChallanNo: f.despatchChallanNo.trim(), remarks: f.remarks.trim() || f.status })
      }
    } catch (err) {
      setBusy(false)
      if (err instanceof Error && !('code' in err)) toast.error(err.message)
      return
    }
    toast.success(`RP roll record for ${r.atmId} updated`)
    navigate('/operations/rp-rolls')
  }

  const submit = async () => {
    if (editing) return saveEdit(editing)
    setTried(true)
    if (!f.atmId.trim()) return toast.error('Please enter ATM ID')
    const s = resolveSite(f.atmId) ?? resolveSite(f.siteId)
    if (!s) return toast.error(`ATM / Site "${f.atmId.trim()}" was not found in the Site Master`)
    if (!f.frAddressWithPin.trim()) return toast.error('Please enter FR address with PIN code')
    if (!f.state.trim()) return toast.error('Please choose the state')
    if (!f.pinCode.trim()) return toast.error('Please enter the PIN code')
    if (!f.docketNo.trim()) return toast.error('Please enter the docket number')
    if (!f.dispatchedViaCourierName.trim()) return toast.error('Please choose or type the logistics company')
    if (!f.dispatchDate.trim() || !rpDateToIso(f.dispatchDate)) return toast.error('Please enter the dispatch date')
    const sf = siteFields(s)
    const remarks = f.remarks.trim()
    setBusy(true)
    try {
      await addRpRollRecordAsync(
        {
          atmId: sf.atmId,
          siteId: sf.siteId,
          franchiseeName: f.franchiseeName.trim() || sf.franchise,
          hubLocations: f.hubLocations.trim(),
          frName: f.frName.trim(),
          frAddressWithPin: f.frAddressWithPin.trim(),
          frNumber: f.frNumber.trim(),
          state: f.state.trim(),
          pinCode: f.pinCode.trim(),
          despatchChallanNo: f.despatchChallanNo.trim(),
          dispatchedViaCourierName: f.dispatchedViaCourierName.trim(),
          docketNo: f.docketNo.trim(),
          dispatchDate: f.dispatchDate.trim(),
          deliveryStatusDate: f.deliveryStatusDate.trim(),
          // mock sheet: an empty remark shows the status (the register's Remarks convention)
          remarks: apiEnabled ? remarks : remarks || f.status,
          documentName: file?.name,
          status: f.status,
          machineType: f.machineType,
        },
        file,
      )
    } catch (err) {
      setBusy(false)
      // API errors were already shown by the data layer; local validation errors are not
      if (err instanceof Error && !('code' in err)) toast.error(err.message)
      return
    }
    clearStoredDraft()
    toast.success('RP roll entry submitted for delivery')
    navigate('/operations/rp-rolls')
  }

  const req = (v: string) => (tried && !v.trim() ? 'Required' : undefined)
  const loadingEdit = Boolean(editId) && !editing && !editError
  const dateInput = (k: 'dispatchDate' | 'deliveryStatusDate', label: string, required?: boolean) => (
    <Field label={label} required={required} error={required ? req(f[k]) : undefined}>
      <Input type="date" value={rpDateToIso(f[k])} onChange={onSelect((v) => setF((p) => ({ ...p, [k]: toRp(v) })))} />
    </Field>
  )

  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info={
          editId
            ? `Edit the saved RP roll dispatch${editing ? ` ${editing.id}` : ''}. The ATM / site stays as recorded.`
            : 'Enter RP roll dispatch, courier and delivery details.'
        }
        title={editId ? `RP Rolls – Edit ${editing?.atmId ?? ''}`.trim() : 'RP Rolls – Entry Form'}
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'RP rolls', to: '/operations/rp-rolls' },
          { label: editId ? 'Edit record' : 'Entry form' },
        ]}
      />
      {editError ? (
        <Alert
          tone="error"
          title="Record not available"
          action={
            <Button icon="arrowLeft" size="sm" variant="secondary" onClick={() => navigate('/operations/rp-rolls')}>
              Back to list
            </Button>
          }
        >
          {editError}
        </Alert>
      ) : null}
      {loadingEdit ? <Loading /> : null}
      {editError || loadingEdit ? null : (
        <>
          {!apiEnabled && !editId ? (
            <Alert tone="warning" title="Sample data — not saved to the server">
              {init.sample ? 'The form is pre-filled with a sample dispatch. ' : ''}Without a server connection the entry is kept in this
              browser only.
            </Alert>
          ) : null}

          <Panel flush title="1. Site & Franchise Details" icon="atm">
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field
                label="ATM ID"
                required
                error={!editId && atmUnknown ? 'Not found in the Site Master. Enter a Site Master ATM ID or Site ID.' : req(f.atmId)}
                hint={editId ? 'Fixed for a saved record' : undefined}
              >
                <Input
                  className="font-mono uppercase"
                  list="rp-known-atms"
                  value={f.atmId}
                  onChange={onSelect(onAtm)}
                  placeholder="ATM ID or Site ID (Site Master)"
                  invalid={!editId && atmUnknown}
                  disabled={Boolean(editId)}
                />
                <datalist id="rp-known-atms">
                  {KNOWN_ATMS.map((k, i) => (
                    <option key={k.atmId || i} value={k.atmId}>
                      {k.franchiseeName}
                    </option>
                  ))}
                </datalist>
              </Field>
              <Field label="Site ID">
                <Input value={f.siteId} onChange={set('siteId')} placeholder="Site Master Site ID" disabled={Boolean(editId)} />
              </Field>
              <Field label="Machine Type" hint={site?.machineType ? `Site Master: ${site.machineType}` : undefined}>
                <Select value={f.machineType} onChange={set('machineType')}>
                  <option value="">Select</option>
                  {machines.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Franchisee Name">
                <Input value={f.franchiseeName} onChange={set('franchiseeName')} placeholder="Filled from the Site Master" />
              </Field>
              <Field label="FR Name">
                <Input value={f.frName} onChange={set('frName')} placeholder="e.g. Dexter India Management & Services" />
              </Field>
              <Field label="FR Number">
                <Input value={f.frNumber} onChange={set('frNumber')} placeholder="e.g. 8755555003" inputMode="tel" />
              </Field>
            </div>
          </Panel>

          <Panel flush title="2. Location / Address Details" icon="mapPin">
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Hub Locations">
                <Select value={f.hubLocations} onChange={set('hubLocations')}>
                  {hubs.map((h) => (
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="FR Address with PIN Code" required error={req(f.frAddressWithPin)} className="lg:col-span-2">
                <Input
                  value={f.frAddressWithPin}
                  onChange={set('frAddressWithPin')}
                  placeholder="Complete delivery address with PIN code"
                />
              </Field>
              <Field label="State" required>
                <Select value={f.state} onChange={set('state')}>
                  {(STATES.includes(f.state) || !f.state ? STATES : [f.state, ...STATES]).map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Pin Code" required error={req(f.pinCode)}>
                <Input value={f.pinCode} onChange={set('pinCode')} placeholder="e.g. 205001" inputMode="numeric" />
              </Field>
            </div>
          </Panel>

          <Panel flush title="3. Dispatch Details" icon="truck">
            <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {dateInput('dispatchDate', 'Dispatch Date', true)}
              <Field label="Docket Number" required error={req(f.docketNo)}>
                <Input className="font-mono" value={f.docketNo} onChange={set('docketNo')} placeholder="e.g. Z49557733" />
              </Field>
              <Field label="Logistics Company" required error={req(f.dispatchedViaCourierName)} hint="Search the list or type a new name">
                <Input
                  list="rp-couriers"
                  value={f.dispatchedViaCourierName}
                  onChange={set('dispatchedViaCourierName')}
                  placeholder="Search e.g. DTDC, Blue Dart…"
                  autoComplete="off"
                />
                <datalist id="rp-couriers">
                  {couriers.map((c) => (
                    <option key={c.value} value={c.value} />
                  ))}
                </datalist>
              </Field>
              {dateInput('deliveryStatusDate', 'Delivery Date')}
              <Field label="Status">
                <Select value={f.status} onChange={set('status')}>
                  {(RP_API_STATUSES as readonly string[]).includes(f.status) ? null : <option value={f.status}>{f.status}</option>}
                  {RP_API_STATUSES.map((x) => (
                    <option key={x} value={x}>
                      {x}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Remark">
                <Input value={f.remarks} onChange={set('remarks')} placeholder="Optional note" />
              </Field>
              <Field label="POD Number" hint="Proof of delivery (was “Despatch Challan No.”)">
                <Input value={f.despatchChallanNo} onChange={set('despatchChallanNo')} placeholder="e.g. KVP-H-610" />
              </Field>
            </div>
          </Panel>

          {!editId ? (
            <Panel flush title="4. Document Upload" icon="file" description="Optional">
              <div className="space-y-2 p-4">
                <FileDrop
                  label={file ? `${file.name} (${fmtSize(file.size)})` : 'Upload a document (if any)'}
                  hint="JPG, PNG or PDF, max 5 MB"
                  disabled={busy}
                  onFiles={([x]) => {
                    if (!/\.(pdf|jpe?g|png)$/i.test(x.name)) return toast.error('Choose a JPG, PNG or PDF file')
                    if (x.size > MAX_BYTES) return toast.error('The file is larger than 5 MB')
                    setFile(x)
                    toast.info(`Attached ${x.name}`)
                  }}
                />
                {file ? (
                  <Button size="sm" variant="danger-outline" icon="x" onClick={() => setFile(null)}>
                    Remove {file.name}
                  </Button>
                ) : null}
              </div>
            </Panel>
          ) : null}
          <div className={FORM_BAR}>
            <Button variant="secondary" icon="arrowLeft" onClick={() => navigate('/operations/rp-rolls')}>
              Back
            </Button>
            <Button variant="edit-outline" icon="refresh" disabled={loadingEdit} onClick={reset}>
              Reset
            </Button>
            {!editId ? (
              <Button variant="brand-outline" icon="file" onClick={saveDraft}>
                Save draft
              </Button>
            ) : null}
            <Button icon="send" loading={busy} disabled={Boolean(editId) && !editing} onClick={() => void submit()}>
              {editId ? 'Save changes' : 'Submit for delivery'}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
