// Add a charge-back dispute by hand (`/operations/reconciliation/charge-back/new`), laid out like Sumit's
// ChargeBackDisputeForm (client 14.12.2026): Charge Back Dispute Details, then Communication & Remarks.
// Saved through the same intake as an NPCI / bank notice (Manual), then the communication fields are added.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { NATURES_OF_INCIDENT, SF_NATURE_OF_INCIDENT, importChargebacksAsync, saveCbCommunicationAsync, type CbSource } from '@/data/chargeBackDisputes'
import { useSites } from '@/data/network'
import { resolveSite } from '~/lib/siteRef'
import { atmInfo } from '@/pages/operations/recon2/atmDirectory'
import { canCrmAct, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { AtmSearch, FetchedBoxes, useAtmDetails } from '~/modules/operations/sumitForm'
import { CB_BASE, SignedInAs, useRep } from './shared'

// Sumit's error descriptions; "Other" lets the user type one
const ERROR_OPTIONS = ['POWER INTERRUPTION D TRXN STATUS JAM', 'TRXN STATUS JAM', 'SHUTTER OPEN TIMEOUT', 'PARTIAL CASH DISPENSED', 'NETWORK TIMEOUT / COMM FAIL', 'CARD RETRACTED / PURGE ERROR', 'Other']
const NATURES = [...NATURES_OF_INCIDENT, SF_NATURE_OF_INCIDENT]
type Ev = React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>

const EMPTY = { atmId: '', cardNumber: '', rrn: '', txnAmt: '', disputeAmt: '', mspRef: '', adjAmt: '', nature: '', error: '', errorOther: '', txnDate: '', txnTime: '', source: 'Bank' as CbSource, wlaoRemark: '', hitachiEmailDate: '', emailResponseDate: '', frRemark: '', remarks: '' }

export default function CbForm() {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const allowed = canCrmAct(useOpsUser())
  const { sites } = useSites()
  const [f, setF] = useState(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof EMPTY) => (e: Ev) => setF((p) => ({ ...p, [k]: e.target.value }))
  const site = resolveSite(f.atmId)
  const boxes = useAtmDetails(site)
  const funding = f.atmId && site ? atmInfo(f.atmId).funding : ''

  const validate = () => {
    const e: Record<string, string> = {}
    if (!site) e.atmId = 'Search and select an ATM ID from the Site Master'
    if (!f.cardNumber.trim()) e.cardNumber = 'Card number is required'
    if (!/^\d{12}$/.test(f.rrn.trim())) e.rrn = 'RRN is 12 digits'
    if (!(Number(f.txnAmt) > 0)) e.txnAmt = 'Enter the transaction amount'
    if (!(Number(f.disputeAmt) > 0)) e.disputeAmt = 'Enter the dispute amount'
    if (f.adjAmt && !(Number(f.adjAmt) >= 0)) e.adjAmt = 'Zero or more'
    if (!f.nature) e.nature = 'Select the nature of incident'
    if (!f.error || (f.error === 'Other' && !f.errorOther.trim())) e.error = 'Select the error description'
    if (!f.txnDate) e.txnDate = 'TXN date is required'
    if (!f.txnTime) e.txnTime = 'TXN time is required'
    return e
  }

  const save = async () => {
    const e = validate()
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    const errorText = f.error === 'Other' ? f.errorOther.trim() : f.error
    const reason = [errorText, `Txn amount Rs ${Number(f.txnAmt)}`, f.remarks.trim() && `Remarks: ${f.remarks.trim()}`].filter(Boolean).join(' · ')
    const res = await importChargebacksAsync(
      [{ atmId: site!.atmId, cardNumber: f.cardNumber.trim(), rrn: f.rrn.trim(), amount: String(Number(f.disputeAmt)), txnDate: f.txnDate, txnTime: f.txnTime.length === 5 ? `${f.txnTime}:00` : f.txnTime, reason, caseRef: f.mspRef.trim() || undefined }],
      { kind: 'Manual', raw: '' },
      f.source,
    )
    if (res.errors.length || !res.ids.length) {
      setBusy(false)
      return setErrors({ form: res.errors.join(' · ') || 'The dispute could not be created.' })
    }
    const id = res.ids[0]!
    const comms = { natureOfIncident: f.nature, adjustedAmount: f.adjAmt ? Number(f.adjAmt) : undefined, hitachiEmailDate: f.hitachiEmailDate || undefined, emailResponseDate: f.emailResponseDate || undefined, frRemark: f.frRemark.trim() || undefined, wlaoRemark: f.wlaoRemark.trim() || undefined }
    const c = await saveCbCommunicationAsync(id, comms)
    setBusy(false)
    if (!c.ok && c.error !== 'Nothing changed') toast.info(`${id} created, but the remarks were not saved: ${c.error}`)
    else toast.success(`${id} created. CRM verifies the details next.`)
    navigate(rep(`${CB_BASE}/${encodeURIComponent(id)}`))
  }

  const fe = (k: string) => errors[k]
  return (
    <div className="mx-auto w-full max-w-[1100px] space-y-3 pb-12">
      <PageHeader title="Add Charge Back Dispute" breadcrumbs={[{ label: 'Reconciliation', to: '/operations/reconciliation' }, { label: 'Charge Back Dispute', to: rep(CB_BASE) }, { label: 'Add' }]} />
      <SignedInAs />
      {!allowed ? <Alert tone="warning">Your role cannot add charge-back disputes (CRM Executive / Admin).</Alert> : null}

      <Card>
        <CardHeader title="Charge Back Dispute Details" icon="alertTriangle" />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <AtmSearch sites={sites} value={f.atmId} pickedSiteId={site?.siteId} onChange={(v) => setF((p) => ({ ...p, atmId: v.toUpperCase() }))} onPick={(x) => setF((p) => ({ ...p, atmId: x.atmId }))} />
              {fe('atmId') ? <p className="mt-1 text-[12px] text-danger-700">{fe('atmId')}</p> : null}
            </div>
            <Field label="Received from" required hint="Who raised the charge-back">
              <Select value={f.source} onChange={set('source')}>
                <option value="Bank">Bank</option>
                <option value="NPCI">NPCI</option>
              </Select>
            </Field>
          </div>
          <FetchedBoxes items={[...boxes, { label: 'Funding Type', value: funding, icon: 'wallet' }]} cols={3} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Card Number" required error={fe('cardNumber')}>
              <Input value={f.cardNumber} onChange={set('cardNumber')} placeholder="e.g. 6082********2486" invalid={!!fe('cardNumber')} />
            </Field>
            <Field label="RRN Number" required error={fe('rrn')}>
              <Input inputMode="numeric" maxLength={12} value={f.rrn} onChange={set('rrn')} placeholder="e.g. 626915392411" invalid={!!fe('rrn')} />
            </Field>
            <Field label="Txn Amt (₹)" required error={fe('txnAmt')}>
              <Input type="number" min={0} value={f.txnAmt} onChange={set('txnAmt')} placeholder="e.g. 5000" invalid={!!fe('txnAmt')} />
            </Field>
            <Field label="Dispute Amt (₹)" required error={fe('disputeAmt')}>
              <Input type="number" min={0} value={f.disputeAmt} onChange={set('disputeAmt')} placeholder="e.g. 400" invalid={!!fe('disputeAmt')} />
            </Field>
            <Field label="MSP reference No">
              <Input value={f.mspRef} onChange={set('mspRef')} placeholder="e.g. 4192" />
            </Field>
            <Field label="Adj Amount (₹)" error={fe('adjAmt')}>
              <Input type="number" min={0} value={f.adjAmt} onChange={set('adjAmt')} placeholder="e.g. 0" invalid={!!fe('adjAmt')} />
            </Field>
            <Field label="Nature of Incident" required error={fe('nature')}>
              <Select value={f.nature} onChange={set('nature')} invalid={!!fe('nature')}>
                <option value="">Select</option>
                {NATURES.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <Field label="Error Description" required error={fe('error')}>
              <Select value={f.error} onChange={set('error')} invalid={!!fe('error')}>
                <option value="">Select</option>
                {ERROR_OPTIONS.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </Select>
            </Field>
            {f.error === 'Other' ? (
              <Field label="Describe the error" required className="sm:col-span-2">
                <Input value={f.errorOther} maxLength={200} onChange={set('errorOther')} />
              </Field>
            ) : null}
            <Field label="TXN Date" required error={fe('txnDate')}>
              <Input type="date" value={f.txnDate} onChange={set('txnDate')} invalid={!!fe('txnDate')} />
            </Field>
            <Field label="TXN Time" required error={fe('txnTime')}>
              <Input type="time" step={1} value={f.txnTime} onChange={set('txnTime')} invalid={!!fe('txnTime')} />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Communication & Remarks" icon="message" />
        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <Field label="WLAO Remark">
            <Input value={f.wlaoRemark} maxLength={500} onChange={set('wlaoRemark')} placeholder="Enter WLAO Remark" />
          </Field>
          <Field label="Hitachi Email Date">
            <Input type="date" value={f.hitachiEmailDate} onChange={set('hitachiEmailDate')} />
          </Field>
          <Field label="Email Response Date">
            <Input type="date" value={f.emailResponseDate} onChange={set('emailResponseDate')} />
          </Field>
          <Field label="FR Remark" className="sm:col-span-3">
            <Input value={f.frRemark} maxLength={500} onChange={set('frRemark')} placeholder="FR Confirm No Overage Found." />
          </Field>
          <Field label="Remarks" className="sm:col-span-3">
            <Textarea rows={3} value={f.remarks} maxLength={500} onChange={set('remarks')} placeholder="Enter remarks (if any)" />
          </Field>
        </div>
      </Card>

      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}
      <div className="flex items-center justify-between gap-3">
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(rep(CB_BASE))}>
          Back
        </Button>
        <span className="flex gap-2">
          <Button variant="secondary" icon="download" onClick={() => navigate(rep(`${CB_BASE}/import`))}>
            Import NPCI / bank notice
          </Button>
          <Button icon="send" loading={busy} disabled={!allowed} onClick={() => void save()}>
            Submit
          </Button>
        </span>
      </div>
    </div>
  )
}
