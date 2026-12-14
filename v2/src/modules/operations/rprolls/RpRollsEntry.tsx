// RP roll request / entry form (`/operations/rp-rolls/entry`, `/request`, `/new`: the same form on every path, as in
// the current app). The ATM / Site ID must exist in the Site Master (site fields come from it); the record is saved
// with addRpRollRecordAsync (API: optional document upload, then POST /ops-intel/rp-rolls; mock: browser sheet).
// Save draft / Reset keep using the same browser draft. The current page pre-filled a sample dispatch (MCRM0389,
// KVP-H-610, Z49557733…); v2 does that only without a server, under a "Sample data" banner.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { resolveSite, siteFields } from '~/lib/siteRef'
import {
  COURIER_LIST, HUB_LOCATIONS_LIST, KNOWN_ATMS, RP_API_STATUSES, STATES_LIST, addRpRollRecordAsync, clearStoredDraft, getStoredDraft, rpDateToIso, saveStoredDraft, type RpRollRecord,
} from '@/data/rpRolls'
import { Alert, Button, Field, Input, PageHeader, Select } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { DropZone, Section, fmtSize, onSelect } from '../shared'

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** yyyy-mm-dd → "19-Nov-2026" (the register's date format). */
const toRp = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}-${MON[Number(iso.slice(5, 7)) - 1]}-${iso.slice(0, 4)}` : iso)
const MAX_BYTES = 5 * 1024 * 1024
const STATES = STATES_LIST.filter((s) => s !== 'All States')

type FormState = Pick<RpRollRecord, 'atmId' | 'siteId' | 'franchiseeName' | 'frName' | 'frNumber' | 'hubLocations' | 'frAddressWithPin' | 'state' | 'pinCode' | 'despatchChallanNo' | 'dispatchedViaCourierName' | 'docketNo' | 'dispatchDate' | 'deliveryStatusDate' | 'remarks'>
const EMPTY: FormState = {
  atmId: '', siteId: '', franchiseeName: '', frName: '', frNumber: '', hubLocations: HUB_LOCATIONS_LIST[0], frAddressWithPin: '', state: 'UTTAR PRADESH', pinCode: '',
  despatchChallanNo: '', dispatchedViaCourierName: 'DTDC', docketNo: '', dispatchDate: '', deliveryStatusDate: '', remarks: '',
}
function initial(): { form: FormState; sample: boolean } {
  const d = getStoredDraft()
  if (!apiEnabled) {
    // mock mode keeps the current page's sample pre-fill (draft values win)
    const k = KNOWN_ATMS[0]
    const base: FormState = { ...EMPTY, atmId: k.atmId, siteId: k.siteId, franchiseeName: k.franchiseeName, frName: k.frName, frNumber: k.frNumber, hubLocations: k.hubLocations, frAddressWithPin: k.frAddressWithPin, state: k.state, pinCode: k.pinCode, despatchChallanNo: 'KVP-H-610', docketNo: 'Z49557733', dispatchDate: '19-Nov-2026', deliveryStatusDate: '24-Nov-2026', remarks: 'Delivered' }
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
  const [init] = useState(initial)
  const [f, setF] = useState<FormState>(init.form)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)
  const set = (k: keyof FormState) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))

  const site = f.atmId.trim() ? resolveSite(f.atmId) : undefined
  const atmUnknown = Boolean(f.atmId.trim()) && !site
  const onAtm = (v: string) => {
    const known = KNOWN_ATMS.find((k) => k.atmId.toLowerCase() === v.trim().toLowerCase())
    if (known) {
      setF((p) => ({ ...p, atmId: known.atmId, siteId: known.siteId, franchiseeName: known.franchiseeName, frName: known.frName, frNumber: known.frNumber, hubLocations: known.hubLocations, frAddressWithPin: known.frAddressWithPin, state: known.state, pinCode: known.pinCode }))
      toast.info(`Loaded details for ATM ${known.atmId}`)
      return
    }
    const s = resolveSite(v)
    setF((p) => ({ ...p, atmId: v, ...(s ? { siteId: s.siteId, franchiseeName: siteFields(s).franchise, state: s.state.toUpperCase(), pinCode: s.pin, frAddressWithPin: `${s.address}, ${s.state} ${s.pin}` } : {}) }))
  }

  const saveDraft = () => {
    saveStoredDraft({ ...f })
    toast.success('RP roll request draft saved (in this browser)')
  }
  const reset = () => {
    setF(EMPTY)
    setFile(null)
    setTried(false)
    clearStoredDraft()
    toast.info('Form cleared')
  }

  const submit = async () => {
    setTried(true)
    if (!f.atmId.trim()) return toast.error('Please enter ATM ID')
    const s = resolveSite(f.atmId) ?? resolveSite(f.siteId)
    if (!s) return toast.error(`ATM / Site "${f.atmId.trim()}" was not found in the Site Master`)
    if (!f.frAddressWithPin.trim()) return toast.error('Please enter FR address with PIN code')
    if (!f.state.trim()) return toast.error('Please choose the state')
    if (!f.pinCode.trim()) return toast.error('Please enter the PIN code')
    if (!f.despatchChallanNo.trim()) return toast.error('Please enter Despatch Challan Number')
    if (!f.docketNo.trim()) return toast.error('Please enter Courier Docket Number')
    if (!f.dispatchDate.trim() || !rpDateToIso(f.dispatchDate)) return toast.error('Please enter the dispatch date')
    const sf = siteFields(s)
    const remarks = f.remarks.trim() || 'Delivered' // as in the current app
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
          remarks,
          documentName: file?.name,
          status: remarks,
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
  const dateInput = (k: 'dispatchDate' | 'deliveryStatusDate', label: string, required?: boolean) => (
    <Field label={label} required={required} error={required ? req(f[k]) : undefined}>
      <Input type="date" value={rpDateToIso(f[k])} onChange={onSelect((v) => setF((p) => ({ ...p, [k]: toRp(v) })))} />
    </Field>
  )

  return (
    <div className="space-y-3">
      <PageHeader
        title="RP Rolls – Entry Form"
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'RP rolls', to: '/operations/rp-rolls' }, { label: 'Entry form' }]}
        actions={
          <>
            <Button variant="ghost" size="sm" icon="arrowLeft" onClick={() => navigate('/operations/rp-rolls')}>
              Back
            </Button>
            <Button variant="secondary" size="sm" icon="refresh" onClick={reset}>
              Reset
            </Button>
            <Button variant="secondary" size="sm" icon="file" onClick={saveDraft}>
              Save draft
            </Button>
            <Button size="sm" icon="send" loading={busy} onClick={() => void submit()}>
              Submit for delivery
            </Button>
          </>
        }
      />
      <p className="-mt-2 text-[13px] text-muted">Enter RP roll dispatch, courier and delivery details.</p>
      {!apiEnabled ? (
        <Alert tone="warning" title="Sample data — not saved to the server">
          {init.sample ? 'The form is pre-filled with a sample dispatch. ' : ''}Without a server connection the entry is kept in this browser only.
        </Alert>
      ) : null}

      <Section title="Site & Franchise Details">
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="ATM ID" required error={atmUnknown ? 'Not found in the Site Master. Enter a Site Master ATM ID or Site ID.' : req(f.atmId)}>
            <Input className="font-mono uppercase" list="rp-known-atms" value={f.atmId} onChange={onSelect(onAtm)} placeholder="ATM ID or Site ID (Site Master)" invalid={atmUnknown} />
            <datalist id="rp-known-atms">
              {KNOWN_ATMS.map((k) => (
                <option key={k.atmId} value={k.atmId}>
                  {k.franchiseeName}
                </option>
              ))}
            </datalist>
          </Field>
          <Field label="Site ID">
            <Input value={f.siteId} onChange={set('siteId')} placeholder="Site Master Site ID" />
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
      </Section>

      <Section title="Location / Address Details">
        <div className="grid gap-3 p-4 md:grid-cols-12">
          <Field label="Hub Locations" className="md:col-span-3">
            <Select value={f.hubLocations} onChange={set('hubLocations')}>
              {(HUB_LOCATIONS_LIST.includes(f.hubLocations) || !f.hubLocations ? HUB_LOCATIONS_LIST : [f.hubLocations, ...HUB_LOCATIONS_LIST]).map((h) => (
                <option key={h}>{h}</option>
              ))}
            </Select>
          </Field>
          <Field label="FR Address with PIN Code" required error={req(f.frAddressWithPin)} className="md:col-span-5">
            <Input value={f.frAddressWithPin} onChange={set('frAddressWithPin')} placeholder="Complete delivery address with PIN code" />
          </Field>
          <Field label="State" required className="md:col-span-2">
            <Select value={f.state} onChange={set('state')}>
              {(STATES.includes(f.state) || !f.state ? STATES : [f.state, ...STATES]).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          </Field>
          <Field label="Pin Code" required error={req(f.pinCode)} className="md:col-span-2">
            <Input value={f.pinCode} onChange={set('pinCode')} placeholder="e.g. 205001" inputMode="numeric" />
          </Field>
        </div>
      </Section>

      <Section title="Dispatch Details">
        <div className="grid gap-3 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <Field label="Despatch Challan No." required error={req(f.despatchChallanNo)}>
            <Input value={f.despatchChallanNo} onChange={set('despatchChallanNo')} placeholder="e.g. KVP-H-610" />
          </Field>
          <Field label="Dispatched Via Courier Name" required>
            <Select value={f.dispatchedViaCourierName} onChange={set('dispatchedViaCourierName')}>
              {(COURIER_LIST.includes(f.dispatchedViaCourierName) || !f.dispatchedViaCourierName ? COURIER_LIST : [f.dispatchedViaCourierName, ...COURIER_LIST]).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="Docket No." required error={req(f.docketNo)}>
            <Input className="font-mono" value={f.docketNo} onChange={set('docketNo')} placeholder="e.g. Z49557733" />
          </Field>
          {dateInput('dispatchDate', 'Dispatch Date', true)}
          {dateInput('deliveryStatusDate', 'Delivery Status (Date)')}
          <Field label="Remarks" hint="Delivery status; empty → Delivered">
            <Input list="rp-statuses" value={f.remarks} onChange={set('remarks')} placeholder="e.g. Delivered" />
            <datalist id="rp-statuses">
              {RP_API_STATUSES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </Field>
        </div>
      </Section>

      <Section title="Document Upload" description="Optional">
        <div className="space-y-2 p-4">
          <DropZone
            label={file ? `${file.name} (${fmtSize(file.size)})` : 'Upload a document (if any)'}
            hint="JPG, PNG or PDF, max 5 MB"
            disabled={busy}
            onFile={(x) => {
              if (!/\.(pdf|jpe?g|png)$/i.test(x.name)) return toast.error('Choose a JPG, PNG or PDF file')
              if (x.size > MAX_BYTES) return toast.error('The file is larger than 5 MB')
              setFile(x)
              toast.info(`Attached ${x.name}`)
            }}
          />
          {file ? (
            <Button size="sm" variant="ghost" icon="x" onClick={() => setFile(null)}>
              Remove {file.name}
            </Button>
          ) : null}
        </div>
      </Section>
    </div>
  )
}
