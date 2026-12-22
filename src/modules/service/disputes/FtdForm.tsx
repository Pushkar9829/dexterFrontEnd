// Raise a failed-transaction dispute (CRM web entry) or correct a draft / returned one (changes need a reason).
// Current app: pages/operations/FailedTxnsDisputeCreate.tsx (FtdForm). Same store / API helpers and checks.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { resolveSite } from '@/lib/siteRef'
import {
  BANK_RECIPIENTS,
  FTD_EDITABLE,
  FTD_TXN_TYPES,
  editFtdAsync,
  raiseFtdAsync,
  refreshFtd,
  submitFtdAsync,
  useFailedTxnDisputes,
  validateFtd,
  type FailedTxnDisputeRecord,
  type FtdInput,
} from '@/data/failedTxnDisputes'
import { atmInfo, sourceLabel } from '@/modules/operations/recon/atmDirectory'
import { canCrmAct, useOpsUser } from '@/modules/operations/recon/opsAccess'
import { uploadPicked } from '@/modules/operations/recon/util'
import {
  FORM_BAR,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { MasterSelect } from '@/lib/MasterSelect'
import { openStored } from '@/modules/legal/shared'
import { useSites } from '@/data/network'
import { AtmSearch, DocsCard, FetchedBoxes, useAtmDetails, viewPickedFile, withPicked } from '@/modules/operations/sumitForm'
import { FTD_BASE, ReasonBox, SiteLink, ftdEmailStatus, rupees, useFreshRecord, useRep } from './shared'
import { ReviewSteps, ReviewSummary } from '@/modules/common/ReviewSummary'
import { todayIso } from '@/lib/format'
import { SignedInAs } from '@/modules/common/SignedInAs'
import { FilePick, FileChip, type PickedFile } from '@/modules/common/PickedFiles'
import { errMsg } from '@/lib/helpers'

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
  txnDate: todayIso(),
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
          <EmptyState
            icon="search"
            title={`Dispute ${id} not found`}
            action={
              <Link className="text-body text-brand-700 hover:underline" to={rep(FTD_BASE)}>
                Back to disputes
              </Link>
            }
          />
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
  const viewSlip = async () => {
    if (slip?.file) {
      const url = URL.createObjectURL(slip.file)
      window.open(url, '_blank', 'noopener')
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      return
    }
    try {
      await openStored(existing?.txnSlipFileId)
    } catch {
      /* file not reachable — nothing to show */
    }
  }
  const [busy, setBusy] = useState(false)
  // client UAT 16.12.2026: Save → View → Submit → Email → Database. Save keeps a draft, View is a read-only review, Submit
  // enters the CRM verification → Admin approval flow; the bank email is triggered after approval.
  const draftFlow = !existing || existing.status === 'Draft' || existing.status === 'Returned for Correction'
  const [mode, setMode] = useState<'edit' | 'view'>('edit')
  const [draftId, setDraftId] = useState<string | undefined>(draftFlow ? existing?.id : undefined)
  const [savedSnap, setSavedSnap] = useState<string>(() => (existing ? JSON.stringify(toInput(existing)) : ''))
  // ATM picker = Site Master ATMs only (one common Site / ATM ID across modules)
  const info = useMemo(() => atmInfo(f.atmId), [f.atmId])
  const { sites: siteList } = useSites()
  const ftdSite = resolveSite(f.atmId)
  const ftdBoxes = useAtmDetails(ftdSite)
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
        toast.error('Upload failed', errMsg(err, 'Upload failed'))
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
      toast.success(
        draft ? `Draft ${res.id} saved` : `Dispute ${res.id} raised`,
        draft ? undefined : 'A CRM verification task was created.',
      )
      navigate(rep(`${FTD_BASE}/${encodeURIComponent(res.id)}`))
    } catch (err) {
      toast.error('Upload failed', errMsg(err, 'Upload failed'))
    } finally {
      setBusy(false)
    }
  }

  /** Save (draft) → View. A new dispute is created as a draft; later saves PATCH the same draft. */
  const saveAndView = async () => {
    if (busy) return
    if (apiEnabled && !f.atmId.trim()) {
      setErrors({ atmId: 'ATM ID is required' })
      return toast.error('Please fix the highlighted fields')
    }
    setErrors({})
    setBusy(true)
    try {
      if (!draftId) {
        const slipFileId = await uploadPicked(slip, { entity: 'FailedTxnDispute' })
        const res = await raiseFtdAsync(f, { draft: true, slipFileId })
        if (!res.ok) return toast.error('Could not save the draft', res.error)
        setDraftId(res.id)
        setSlip(null)
        toast.success(`Draft ${res.id} saved`, 'Review it, then Submit.')
      } else {
        const changed = JSON.stringify(f) !== savedSnap || !!slip?.file
        if (changed) {
          const slipFileId = slip?.file ? await uploadPicked(slip, { entity: 'FailedTxnDispute', ref: draftId }) : undefined
          const res = await editFtdAsync(draftId, f, reason.trim() || 'Draft updated before submit', { slipFileId })
          if (!res.ok && res.error !== 'Nothing changed') return toast.error('Could not save the changes', res.error)
          setSlip(null)
          toast.success(`Draft ${draftId} saved`)
        }
      }
      setSavedSnap(JSON.stringify(f))
      setMode('view')
      window.scrollTo?.({ top: 0 })
    } catch (err) {
      toast.error('Upload failed', errMsg(err, 'Upload failed'))
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    if (busy || !draftId) return
    setBusy(true)
    try {
      const res = await submitFtdAsync(draftId)
      if (!res.ok) return toast.error('Could not submit the dispute', res.error)
      toast.success(
        `Dispute ${draftId} submitted`,
        'A CRM Executive other than you verifies it; the bank email is triggered after Admin approval.',
      )
      navigate(rep(FTD_BASE))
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
              <Link className="text-body text-brand-700 hover:underline" to={rep(`${FTD_BASE}/${encodeURIComponent(existing.id)}`)}>
                Open record
              </Link>
            }
          />
        </Card>
      </div>
    )
  }
  const fe = (k: string) => errors[k]

  if (mode === 'view' && draftId) {
    const problems = Object.entries(validateFtd(f))
      .filter(([k]) => !(apiEnabled && k === 'atmId'))
      .map(([, v]) => v)
    const em = ftdEmailStatus({ status: 'Draft' })
    return (
      <div data-crisp-page className={`mx-auto w-full max-w-[1100px] pb-12 ${CRISP_SCOPE}`}>
        <PageHeader title={`Review ${draftId}`} breadcrumbs={crumbs} meta={<Badge>Draft</Badge>} />
        <ReviewSummary
          title="Failed transaction dispute"
          refId={draftId}
          busy={busy}
          canSubmit={allowed}
          problems={problems}
          onBack={() => setMode('edit')}
          onSubmit={() => void submit()}
          submitLabel="Submit for CRM verification"
          email={{
            status: em.label,
            tone: em.tone,
            note: (
              <>
                After Submit, a CRM Executive other than you verifies the dispute and Admin approves it. The dispute email is then triggered
                to <b className="text-ink">{f.recipient?.name || 'the bank'}</b>
                {f.recipient?.email ? ` <${f.recipient.email}>` : ''}. Its Email Status shows on the disputes list and the record.
              </>
            ),
          }}
          sections={[
            {
              title: 'ATM & Transaction Details',
              icon: 'atm',
              items: [
                { label: 'ATM ID', value: f.atmId },
                { label: 'Machine Type', value: f.machineType },
                { label: 'TXN Type', value: f.txnType },
                { label: 'Funding Type', value: f.atmId && ftdSite ? info.funding : '' },
                { label: 'TXN Date', value: f.txnDate },
                { label: 'TXN Time', value: f.txnTime },
                { label: 'TXN ID', value: f.txnId },
                { label: 'UTR', value: f.utr },
              ],
            },
            {
              title: 'Customer Details',
              icon: 'user',
              items: [
                { label: 'Name', value: f.customerName },
                { label: 'Account No', value: f.accountNo },
                { label: 'Bank Name', value: f.bankName },
                { label: 'IFSC Code', value: f.ifscCode },
                { label: 'Card Details', value: f.cardDetails },
                { label: 'Branch', value: f.branch },
                { label: 'RRN', value: f.rrn },
                { label: 'Amount', value: f.amount ? rupees(f.amount) : '' },
                { label: 'TXN Slip', value: f.txnSlipName },
              ],
            },
            { title: 'Remarks', icon: 'message', items: [{ label: 'Remarks', value: f.remarks }] },
          ]}
        />
      </div>
    )
  }

  return (
    <div data-crisp-page className={`mx-auto w-full max-w-[1100px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        title={existing ? `Edit ${existing.id}` : 'Raise failed transaction dispute'}
        breadcrumbs={crumbs}
        info="Mainly for Self Funding sites. A system dispute ID is generated on save; a CRM Executive other than you verifies it, then Admin approves and the email is triggered."
        meta={existing ? <Badge>{existing.status}</Badge> : null}
      />
      <SignedInAs />
      {draftFlow ? <ReviewSteps at="Save" /> : null}
      {!allowed ? (
        <Alert tone="warning" className="mb-3">
          Your role cannot raise disputes on the web portal (CRM Executive / Admin). Franchises raise from the mobile app.
        </Alert>
      ) : null}

      {/* client 13.12.2026: Sumit's Failed TXNs Dispute form, same sections and order (frontend-main FailedTxnsDisputeCreate.tsx) */}
      <Card className="mb-4">
        <CardHeader title="1. ATM & Transaction Details" icon="atm" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <AtmSearch
              sites={siteList}
              value={f.atmId}
              pickedSiteId={ftdSite?.siteId}
              onChange={(v) => set('atmId', v.toUpperCase())}
              onPick={(x) => set('atmId', x.atmId)}
            />
            {fe('atmId') ? <p className="mt-1 text-label text-danger-700">{fe('atmId')}</p> : null}
          </div>
          <Field label="Machine Type" required htmlFor="ftd-machine">
            <Select id="ftd-machine" value={f.machineType} onChange={(e: SelectEv) => set('machineType', e.target.value)}>
              {['ATM', 'CRM'].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          </Field>
          <Field label="TXN Type" required htmlFor="ftd-type">
            <MasterSelect
              id="ftd-type"
              masterKey="ftdTxnTypes"
              value={f.txnType}
              onChange={(v) => set('txnType', v)}
              current={existing?.txnType}
              fallback={FTD_TXN_TYPES}
            />
          </Field>
        </div>
        {/* client 14.12.2026: the ATM's details as boxes, as on the other operations forms */}
        <div className="space-y-2 border-t border-line px-4 py-3">
          {/* client 14.12.2026: Machine Type is chosen above, so the fetched "Model" box (also "ATM") is not shown twice */}
          <FetchedBoxes
            items={[
              ...ftdBoxes.filter((b) => b.label !== 'Model'),
              { label: 'Funding Type', value: f.atmId && ftdSite ? info.funding : '', icon: 'wallet' },
            ]}
            cols={3}
          />
          {f.atmId && !ftdSite ? <p className="text-caption text-warning-700">ATM not found in the Site Master</p> : null}
          {ftdSite ? (
            <p className="text-caption">
              <SiteLink atmId={f.atmId} />
            </p>
          ) : null}
        </div>
        {f.atmId ? (
          <p className="border-t border-line px-4 py-2 text-xs text-muted">
            Source records used for verification: <b className="text-ink">{sourceLabel(info.funding)}</b>
          </p>
        ) : null}
      </Card>

      <Card className="mb-4">
        {/* client 14.12.2026: "Date & Time" renamed; TXN ID and UTR moved here from the ATM section */}
        <CardHeader title="2. Transaction Details" icon="calendar" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="TXN Date & Time" required error={fe('txnDate')} htmlFor="ftd-date" className="sm:col-span-2">
            <div className="grid grid-cols-2 gap-2">
              <Input
                id="ftd-date"
                type="date"
                aria-label="TXN Date"
                value={f.txnDate}
                invalid={!!fe('txnDate')}
                onChange={(e: InputEv) => set('txnDate', e.target.value)}
              />
              <Input
                id="ftd-time"
                type="time"
                aria-label="TXN Time"
                value={f.txnTime}
                onChange={(e: InputEv) => set('txnTime', e.target.value)}
              />
            </div>
          </Field>
          <Field label="TXN ID" htmlFor="ftd-txnid">
            <Input id="ftd-txnid" value={f.txnId} onChange={(e: InputEv) => set('txnId', e.target.value)} />
          </Field>
          <Field label="UTR" htmlFor="ftd-utr">
            <Input id="ftd-utr" value={f.utr} onChange={(e: InputEv) => set('utr', e.target.value)} />
          </Field>
        </div>
      </Card>

      <Card className="mb-4">
        <CardHeader title="3. Customer Details" icon="user" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Name" required error={fe('customerName')} htmlFor="ftd-cust">
            <Input
              id="ftd-cust"
              value={f.customerName}
              invalid={!!fe('customerName')}
              onChange={(e: InputEv) => set('customerName', e.target.value)}
            />
          </Field>
          <Field label="Account No" htmlFor="ftd-acc">
            <Input id="ftd-acc" value={f.accountNo} onChange={(e: InputEv) => set('accountNo', e.target.value)} />
          </Field>
          <Field label="Bank Name" required error={fe('bankName')} htmlFor="ftd-bank">
            <Input id="ftd-bank" value={f.bankName} invalid={!!fe('bankName')} onChange={(e: InputEv) => set('bankName', e.target.value)} />
          </Field>
          <Field label="IFSC Code" htmlFor="ftd-ifsc">
            <Input id="ftd-ifsc" value={f.ifscCode} onChange={(e: InputEv) => set('ifscCode', e.target.value.toUpperCase())} />
          </Field>
          <Field label="Card Details" htmlFor="ftd-card">
            <Input
              id="ftd-card"
              placeholder="Enter Card Details (Last 4 Digits)"
              value={f.cardDetails}
              onChange={(e: InputEv) => set('cardDetails', e.target.value)}
            />
          </Field>
          <Field label="Branch" htmlFor="ftd-branch">
            <Input id="ftd-branch" value={f.branch} onChange={(e: InputEv) => set('branch', e.target.value)} />
          </Field>
          <Field label="RRN" required error={fe('rrn')} htmlFor="ftd-rrn">
            <Input
              id="ftd-rrn"
              inputMode="numeric"
              maxLength={12}
              value={f.rrn}
              invalid={!!fe('rrn')}
              onChange={(e: InputEv) => set('rrn', e.target.value.replace(/\D/g, ''))}
            />
          </Field>
          <Field label="Amount (₹)" required error={fe('amount')} htmlFor="ftd-amt">
            <Input
              id="ftd-amt"
              type="number"
              min={0}
              value={f.amount ? String(f.amount) : ''}
              invalid={!!fe('amount')}
              onChange={(e: InputEv) => set('amount', Number(e.target.value))}
            />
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
              {/* client 14.12.2026: "View Uploaded Slip" (view only) */}
              {/* client 15.12.2026: always shown, so it is clear where an upload can be seen */}
              <Button
                type="button"
                size="sm"
                variant="brand-outline"
                icon="eye"
                disabled={!slip?.file && !existing?.txnSlipFileId}
                title={slip?.file || existing?.txnSlipFileId ? 'Open the slip (view only)' : 'Upload a slip first'}
                onClick={() => void viewSlip()}
              >
                View Uploaded Slip
              </Button>
            </div>
          </Field>
        </div>
      </Card>

      {/* client 15.12.2026: "Jo bhi documents upload kiya jayega usko mean time me bhi dekha ja sakega" — same Uploaded Documents card as the other forms */}
      <div className="mb-4">
        <DocsCard
          no={4}
          docs={withPicked(
            existing?.txnSlipFileId && existing.txnSlipName
              ? [{ id: existing.txnSlipFileId, name: existing.txnSlipName, at: '', by: '', size: 0, status: 'Saved' }]
              : [],
            slip?.file ?? null,
          )}
          onRemovePicked={() => {
            setSlip(null)
            set('txnSlipName', existing?.txnSlipName ?? '')
          }}
          onView={() => void openStored(existing?.txnSlipFileId).catch(() => undefined)}
          onViewAll={() => void openStored(existing?.txnSlipFileId).catch(() => undefined)}
          onViewPicked={() => viewPickedFile(slip?.file)}
        />
      </div>

      <Card className="mb-4">
        <CardHeader title="5. Remarks" icon="message" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Remarks" required error={fe('remarks')} htmlFor="ftd-remarks" className="col-span-full">
            <Textarea
              id="ftd-remarks"
              rows={3}
              value={f.remarks}
              invalid={!!fe('remarks')}
              onChange={(e: TextEv) => set('remarks', e.target.value)}
            />
          </Field>
        </div>
      </Card>

      {existing ? (
        <Card className="mb-4">
          <CardHeader title="6. Modification reason" icon="edit" />
          <div className="p-4">
            <ReasonBox value={reason} onChange={setReason} label="Modification reason" />
          </div>
        </Card>
      ) : null}
      <div className={FORM_BAR}>
        <Button variant="danger-outline" icon="x" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        {draftFlow ? (
          // client UAT 16.12.2026: Save → View (read-only review) → Submit
          <Button
            icon="eye"
            loading={busy}
            disabled={!allowed || (existing?.status === 'Returned for Correction' && !reason.trim())}
            onClick={() => void saveAndView()}
          >
            Save &amp; View
          </Button>
        ) : (
          <Button icon="send" loading={busy} disabled={!allowed || !reason.trim()} onClick={() => void save(false)}>
            Save changes
          </Button>
        )}
      </div>
    </div>
  )
}
