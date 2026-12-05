// Raise a failed-transaction dispute (CRM web entry) or correct a draft / returned one (changes need a reason).
// Current app: pages/operations/FailedTxnsDisputeCreate.tsx (FtdForm). Same store / API helpers and checks.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { allSites, resolveSite } from '~/lib/siteRef'
import { BANK_RECIPIENTS, FTD_EDITABLE, FTD_TXN_TYPES, editFtdAsync, raiseFtdAsync, refreshFtd, useFailedTxnDisputes, validateFtd, type FailedTxnDisputeRecord, type FtdInput } from '@/data/failedTxnDisputes'
import { atmInfo, atmOptions, sourceLabel } from '@/pages/operations/recon2/atmDirectory'
import { canCrmAct, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { uploadPicked } from '@/pages/operations/recon2/util'
import { Alert, Badge, Button, Card, CardHeader, EmptyState, ErrorState, Field, Input, Loading, PageHeader, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { FTD_BASE, FileChip, FilePick, ReasonBox, SignedInAs, SiteLink, errText, useFreshRecord, useRep, type PickedFile } from './shared'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>

const blank = (): FtdInput => ({
  raisedVia: 'CRM Web',
  atmId: '',
  machineType: 'ATM',
  txnType: 'Withdrawal - Card',
  txnId: '',
  utr: '',
  txnDate: new Date().toISOString().slice(0, 10),
  txnTime: '',
  customerName: '',
  customerMobile: '',
  accountNo: '',
  bankName: '',
  ifscCode: '',
  cardDetails: '',
  branch: '',
  rrn: '',
  amount: 0,
  remarks: '',
  recipient: BANK_RECIPIENTS[0],
})
const toInput = (r: FailedTxnDisputeRecord): FtdInput => ({
  raisedVia: r.raisedVia,
  atmId: r.atmId,
  machineType: r.machineType,
  txnType: r.txnType,
  txnId: r.txnId,
  utr: r.utr,
  txnDate: r.txnDate,
  txnTime: r.txnTime,
  customerName: r.customerName,
  customerMobile: r.customerMobile,
  accountNo: r.accountNo,
  bankName: r.bankName,
  ifscCode: r.ifscCode,
  cardDetails: r.cardDetails,
  branch: r.branch,
  rrn: r.rrn,
  amount: r.amount,
  txnSlipName: r.txnSlipName,
  remarks: r.remarks,
  recipient: r.recipient,
})

/** /failed-txns/new */
export function FtdCreatePage() {
  return <FtdForm />
}

/** /failed-txns/:id/edit: the record is fetched fresh first; a record that is not found opens the record page's not-found view. */
export function FtdEditPage() {
  const { id = '' } = useParams()
  const rep = useRep()
  const list = useFailedTxnDisputes()
  const fresh = useFreshRecord(id, refreshFtd)
  const rec = list.find((r) => r.id === id)
  if (!fresh.done) return <Loading label={`Loading ${id}…`} />
  if (!rec)
    return (
      <Card className="mx-auto mt-6 max-w-xl">
        {fresh.error ? (
          <ErrorState title={`Could not open ${id}`} message={fresh.error} onRetry={fresh.retry} />
        ) : (
          <EmptyState icon="search" title={`Dispute ${id} not found`} action={<Link className="text-[13px] text-brand-700 hover:underline" to={rep(FTD_BASE)}>Back to disputes</Link>} />
        )}
      </Card>
    )
  return <FtdForm key={rec.id} existing={rec} />
}

function FtdForm({ existing }: { existing?: FailedTxnDisputeRecord }) {
  const navigate = useNavigate()
  const rep = useRep()
  const toast = useToast()
  const u = useOpsUser()
  const allowed = canCrmAct(u)
  const [f, setF] = useState<FtdInput>(() => (existing ? toInput(existing) : blank()))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [slip, setSlip] = useState<PickedFile | null>(null)
  const [busy, setBusy] = useState(false)
  // ATM picker = Site Master ATMs only (one common Site / ATM ID across modules)
  const atms = useMemo(() => [...new Set([...atmOptions().filter((a) => resolveSite(a)), ...allSites().map((x) => x.atmId)])], [])
  const info = useMemo(() => atmInfo(f.atmId), [f.atmId])
  const set = <K extends keyof FtdInput>(k: K, v: FtdInput[K]) => setF((x) => ({ ...x, [k]: v }))

  const save = async (draft: boolean) => {
    if (busy) return
    if (existing) {
      setBusy(true)
      try {
        const slipFileId = slip?.file ? await uploadPicked(slip, { entity: 'FailedTxnDispute', ref: existing.id }) : undefined
        const res = await editFtdAsync(existing.id, f, reason, { slipFileId })
        if (!res.ok) return toast.error('Could not save the changes', res.error)
        toast.success('Dispute updated', 'The modification is logged with your reason.')
        navigate(rep(`${FTD_BASE}/${encodeURIComponent(existing.id)}`))
      } catch (err) {
        toast.error('Upload failed', errText(err, 'Upload failed'))
      } finally {
        setBusy(false)
      }
      return
    }
    const e = draft ? {} : validateFtd(f)
    if (apiEnabled) delete e.atmId // Site Master lookup happens on the server
    if (apiEnabled && !f.atmId.trim()) e.atmId = 'ATM ID is required'
    setErrors(e)
    if (Object.keys(e).length) return toast.error('Please fix the highlighted fields')
    setBusy(true)
    try {
      const slipFileId = await uploadPicked(slip, { entity: 'FailedTxnDispute' })
      const res = await raiseFtdAsync(f, { draft, slipFileId })
      if (!res.ok) return toast.error(draft ? 'Could not save the draft' : 'Could not raise the dispute', res.error)
      toast.success(draft ? `Draft ${res.id} saved` : `Dispute ${res.id} raised`, draft ? undefined : 'A CRM verification task was created.')
      navigate(rep(`${FTD_BASE}/${encodeURIComponent(res.id)}`))
    } catch (err) {
      toast.error('Upload failed', errText(err, 'Upload failed'))
    } finally {
      setBusy(false)
    }
  }

  const crumbs = [{ label: 'Disputes', to: rep(FTD_BASE) }]
  if (existing && !FTD_EDITABLE.includes(existing.status)) {
    return (
      <div>
        <PageHeader title={`Edit ${existing.id}`} breadcrumbs={crumbs} />
        <Card>
          <EmptyState
            icon="lock"
            title={`${existing.id} is ${existing.status}`}
            description="Editing is locked at this stage."
            action={
              <Link className="text-[13px] text-brand-700 hover:underline" to={rep(`${FTD_BASE}/${encodeURIComponent(existing.id)}`)}>
                Open record
              </Link>
            }
          />
        </Card>
      </div>
    )
  }
  const fe = (k: string) => errors[k]

  return (
    <div className="mx-auto w-full max-w-[1100px] pb-12">
      <PageHeader
        title={existing ? `Edit ${existing.id}` : 'Raise failed transaction dispute'}
        breadcrumbs={crumbs}
        meta={existing ? <Badge>{existing.status}</Badge> : null}
      />
      <p className="mb-3 text-[13px] text-muted">
        Operations §11.1, mainly for Self Funding sites. A system dispute ID is generated on save; a CRM Executive other than you verifies it, then Admin approves and the email is triggered.
      </p>
      <SignedInAs />
      {!allowed ? (
        <Alert tone="warning" className="mb-3">
          Your role cannot raise disputes on the web portal (CRM Executive / Admin). Franchises raise from the mobile app.
        </Alert>
      ) : null}

      <Card className="mb-4">
        <CardHeader title="ATM and transaction" icon="atm" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="ATM ID" required error={fe('atmId')} htmlFor="ftd-atm">
            <Input id="ftd-atm" list="ftd-atms" value={f.atmId} invalid={!!fe('atmId')} onChange={(e: InputEv) => set('atmId', e.target.value.toUpperCase())} />
            <datalist id="ftd-atms">
              {atms.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </Field>
          <Field label="Site ID">
            <Input value={info.siteId} disabled />
          </Field>
          <Field label="Franchise">
            <Input value={info.franchiseName} disabled />
          </Field>
          <Field label="Funding model">
            <div className="flex min-h-8 flex-col justify-center gap-1">
              <span>{f.atmId ? <Badge tone={info.funding === 'Self Funding' ? 'violet' : 'indigo'}>{info.funding}</Badge> : <span className="text-muted">—</span>}</span>
              {f.atmId && !resolveSite(f.atmId) ? <span className="text-[11px] text-warning-700">ATM not found in the Site Master</span> : null}
              {f.atmId && resolveSite(f.atmId) ? (
                <span className="text-[11px]">
                  <SiteLink atmId={f.atmId} />
                </span>
              ) : null}
            </div>
          </Field>
          <Field label="Machine type" htmlFor="ftd-machine">
            <Select id="ftd-machine" value={f.machineType} onChange={(e: SelectEv) => set('machineType', e.target.value)}>
              {['ATM', 'CRM'].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field label="Txn type" htmlFor="ftd-type">
            <Select id="ftd-type" value={f.txnType} onChange={(e: SelectEv) => set('txnType', e.target.value)}>
              {FTD_TXN_TYPES.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field label="Txn ID" htmlFor="ftd-txnid">
            <Input id="ftd-txnid" value={f.txnId} onChange={(e: InputEv) => set('txnId', e.target.value)} />
          </Field>
          <Field label="UTR" htmlFor="ftd-utr">
            <Input id="ftd-utr" value={f.utr} onChange={(e: InputEv) => set('utr', e.target.value)} />
          </Field>
          <Field label="TXN Date & Time" required error={fe('txnDate')} htmlFor="ftd-date" className="sm:col-span-2">
            <div className="grid grid-cols-2 gap-2">
              <Input id="ftd-date" type="date" aria-label="TXN Date" value={f.txnDate} invalid={!!fe('txnDate')} onChange={(e: InputEv) => set('txnDate', e.target.value)} />
              <Input id="ftd-time" type="time" aria-label="TXN Time" value={f.txnTime} onChange={(e: InputEv) => set('txnTime', e.target.value)} />
            </div>
          </Field>
          <Field label="RRN (12 digits)" required error={fe('rrn')} htmlFor="ftd-rrn">
            <Input id="ftd-rrn" inputMode="numeric" maxLength={12} value={f.rrn} invalid={!!fe('rrn')} onChange={(e: InputEv) => set('rrn', e.target.value.replace(/\D/g, ''))} />
          </Field>
          <Field label="Amount (₹)" required error={fe('amount')} htmlFor="ftd-amt">
            <Input id="ftd-amt" type="number" min={0} value={f.amount ? String(f.amount) : ''} invalid={!!fe('amount')} onChange={(e: InputEv) => set('amount', Number(e.target.value))} />
          </Field>
        </div>
        {f.atmId ? (
          <p className="border-t border-line px-4 py-2 text-xs text-muted">
            Source records used for verification: <b className="text-ink">{sourceLabel(info.funding)}</b>
          </p>
        ) : null}
      </Card>

      <Card className="mb-4">
        <CardHeader title="Customer" icon="user" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Customer name" required error={fe('customerName')} htmlFor="ftd-cust">
            <Input id="ftd-cust" value={f.customerName} invalid={!!fe('customerName')} onChange={(e: InputEv) => set('customerName', e.target.value)} />
          </Field>
          <Field label="Mobile" htmlFor="ftd-mob">
            <Input id="ftd-mob" value={f.customerMobile} onChange={(e: InputEv) => set('customerMobile', e.target.value)} />
          </Field>
          <Field label="Bank" required error={fe('bankName')} htmlFor="ftd-bank">
            <Input id="ftd-bank" value={f.bankName} invalid={!!fe('bankName')} onChange={(e: InputEv) => set('bankName', e.target.value)} />
          </Field>
          <Field label="IFSC" htmlFor="ftd-ifsc">
            <Input id="ftd-ifsc" value={f.ifscCode} onChange={(e: InputEv) => set('ifscCode', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Account No" htmlFor="ftd-acc">
            <Input id="ftd-acc" value={f.accountNo} onChange={(e: InputEv) => set('accountNo', e.target.value)} />
          </Field>
          <Field label="Card Details" htmlFor="ftd-card">
            <Input id="ftd-card" placeholder="Enter Card Details (Last 4 Digits)" value={f.cardDetails} onChange={(e: InputEv) => set('cardDetails', e.target.value)} />
          </Field>
          <Field label="Branch" htmlFor="ftd-branch">
            <Input id="ftd-branch" value={f.branch} onChange={(e: InputEv) => set('branch', e.target.value)} />
          </Field>
          <Field label="Dispute email recipient" htmlFor="ftd-recipient">
            <Select id="ftd-recipient" value={f.recipient.name} onChange={(e: SelectEv) => set('recipient', BANK_RECIPIENTS.find((b) => b.name === e.target.value) ?? BANK_RECIPIENTS[0])}>
              {/* a recipient saved earlier that is no longer in the list stays selectable */}
              {[...BANK_RECIPIENTS, ...(BANK_RECIPIENTS.some((b) => b.name === f.recipient.name) ? [] : [f.recipient])].map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="What failed (remarks)" required error={fe('remarks')} htmlFor="ftd-remarks" className="sm:col-span-2 lg:col-span-3">
            <Textarea id="ftd-remarks" rows={3} value={f.remarks} invalid={!!fe('remarks')} onChange={(e: TextEv) => set('remarks', e.target.value)} />
          </Field>
          <Field label="TXN Slip">
            <div className="flex flex-wrap items-center gap-2">
              <FilePick
                label={f.txnSlipName ? 'Replace' : 'Upload'}
                accept="image/*,.pdf"
                onPick={(x) => {
                  set('txnSlipName', x[0].name)
                  setSlip(x[0])
                }}
              />
              {f.txnSlipName ? <FileChip name={f.txnSlipName} /> : null}
            </div>
          </Field>
        </div>
      </Card>

      {existing ? (
        <Card className="mb-4">
          <CardHeader title="Modification reason" icon="edit" />
          <div className="p-4">
            <ReasonBox value={reason} onChange={setReason} label="Modification reason" />
          </div>
        </Card>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        {!existing ? (
          <Button variant="secondary" icon="file" disabled={!allowed || busy} onClick={() => void save(true)}>
            Save draft
          </Button>
        ) : null}
        <Button icon="send" loading={busy} disabled={!allowed || (!!existing && !reason.trim())} onClick={() => void save(false)}>
          {existing ? 'Save changes' : 'Raise dispute'}
        </Button>
      </div>
    </div>
  )
}
