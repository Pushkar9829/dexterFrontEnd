// "CRM EOD Request for Docket Number" — client UAT 15.12.2026: same fields, sequence and buttons as Sumit's form
// (frontend-main pages/operations/CrmEodDocketForm.tsx), saved through the v2 EOD API (POST /eod/records, CRM exceptional
// case §5.1.1). The spec fields Sumit's form does not have (counter-slip no. / date / amount, declared cash, EOD category,
// exceptional reason, acknowledgement) follow in a second card; the ₹40,000 counter-slip rule is shown before submit.
// Comparison: wt-fe/docs/eod-sumit-parity-1512.md.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import {
  AUDIT_REASONS, CBR_DENOMS, CBR_PARTICULARS, COUNTER_SLIP_RULE, EOD_CATEGORIES, cbrRowTotal, cbrSummaryOf, categoryRequired, checkCounterSlip, createEodRequestAsync, crmEodSites, eodFundingOf, eodLoader, frNameOf, ledgerOf, useEod, validateEodRequest,
  type CbrParticular, type CbrSummary, type EodRequestInput, type EodType,
} from '@/data/eodStore'
import { Alert, Badge, Button, Card, CardHeader, DetailList, Field, Input, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { MoneyInput } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { resolveSite } from '~/lib/siteRef'
import { siteAccounts } from '~/modules/finance/lookup'
import { AckBlock, NoAccess, fmtSize, inr, onSelect, todayIso } from '../shared'
import { AtmSearch, FormFooter, viewPickedFile } from '../sumitForm'
import { registerOf } from '../cash/kinds'
import { useEodRights } from './common'

type Purpose = 'Routine EOD' | 'Monthly EOD' | 'Cash Audit'
const PURPOSES: Purpose[] = ['Routine EOD', 'Monthly EOD', 'Cash Audit']
type Fields = Omit<EodRequestInput, 'type' | 'file' | 'ackLang' | 'ackChecked' | 'counterFile' | 'cbrSummary' | 'cbrRecord'>
const blank = (): Fields => ({ siteId: '', eodDate: todayIso(), category: '', auditReason: '', auditReasonOther: '', slipNo: '', slipDate: todayIso(), slipAmount: '', declaredCash: '', exceptionalReason: '', mobileNo: '', remark: '' })
const MAX = 5 * 1024 * 1024
const DRAFT_KEY = 'dexter.v2.eod.crm-draft.v1'
type Draft = { purpose: Purpose; q: string; f: Fields; cbr: CbrSummary | null; mobileTouched: boolean; at: string }

export default function EodForm() {
  const { id } = useParams()
  const { records } = useEod()
  eodLoader.use()
  // Sumit opens a saved docket at /operations/eod/crm/:docketNumber — in v2 that is the EOD record page.
  const rec = id && id !== 'new' ? records.find((r) => r.id === id || r.docket?.no === id) : undefined
  if (rec) return <Navigate to={`/operations/eod/record/${encodeURIComponent(rec.id)}`} replace />
  return <EodRequestForm />
}

function EodRequestForm() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const rights = useEodRights()
  const { sites } = useSites()
  const crmSites = useMemo(() => crmEodSites(sites), [sites])
  const [purpose, setPurpose] = useState<Purpose>(params.get('type') === 'Cash Audit' ? 'Cash Audit' : 'Routine EOD')
  const type: EodType = purpose === 'Cash Audit' ? 'Cash Audit' : 'Routine'
  const [q, setQ] = useState('')
  const [f, setF] = useState<Fields>(blank)
  const [file, setFile] = useState<File | null>(null)
  const [counterFile, setCounterFile] = useState<File | null>(null)
  const [cbr, setCbr] = useState<CbrSummary | null>(null)
  const [cbrOpen, setCbrOpen] = useState(false)
  const [preview, setPreview] = useState(false)
  const [mobileTouched, setMobileTouched] = useState(false)
  const [ackLang, setAckLang] = useState<'Hindi' | 'English'>('Hindi')
  const [ack, setAck] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [popup, setPopup] = useState(false)
  const [busy, setBusy] = useState(false)
  const slipRef = useRef<HTMLInputElement>(null)
  const counterRef = useRef<HTMLInputElement>(null)
  const site = crmSites.find((s) => s.siteId === f.siteId)
  const funding = site ? eodFundingOf(site) : null
  const set = (k: keyof Fields) => (v: string) => (setF((p) => ({ ...p, [k]: v })), setErrors((p) => (p[k] ? { ...p, [k]: '' } : p)))

  // ?atm= (ATM ID or Site ID) picks the site from the Site Master; otherwise a draft saved on this device is restored.
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !crmSites.length) return
    started.current = true
    const atm = params.get('atm')
    const s = atm ? resolveSite(atm) : undefined
    if (s && crmSites.some((c) => c.siteId === s.siteId)) {
      setQ(s.atmId)
      setF((p) => ({ ...p, siteId: s.siteId }))
      return
    }
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null') as Draft | null
      if (!d) return
      setPurpose(d.purpose)
      setQ(d.q)
      setF({ ...blank(), ...d.f })
      setCbr(d.cbr)
      setMobileTouched(d.mobileTouched)
      toast.info('Your saved draft was restored. Choose the counter slip and counter files again.')
    } catch {
      /* no usable draft */
    }
  }, [crmSites, params, toast])

  // Franchise and Mobile No. come from the Site Master / mapped accounts of the picked ATM (mobile stays editable).
  const contact = useApi(() => (site ? siteAccounts({ atmId: site.atmId }) : Promise.resolve(null)), [site?.atmId]).data
  useEffect(() => {
    if (!mobileTouched) setF((p) => ({ ...p, mobileNo: contact?.frMobile ?? '' }))
  }, [contact, mobileTouched])

  // "CBR - For Physical Cash Summary": the CBR (Full Funding) / cash loading (Self Funding) entry of this ATM for the EOD date.
  const cbrList = cbrMaster.store.use()
  const clList = clMaster.store.use()
  const reg = registerOf(funding === 'Self Funding' ? 'cl' : 'cbr')
  const cashEntry = site && funding ? (funding === 'Full Funding' ? cbrList : clList).find((r) => r.atmId === site.atmId && r.date === f.eodDate && r.status !== 'Rejected') : undefined
  const cbrFormUrl = cashEntry ? `${reg.listPath}?record=${encodeURIComponent(cashEntry.id)}` : `${reg.formPath}?${new URLSearchParams(site ? { atm: site.atmId, date: f.eodDate } : {})}`

  const input: EodRequestInput = {
    ...f, type, file: file ? { name: file.name, size: file.size } : null, ackLang, ackChecked: ack, counterFile: counterFile ? { name: counterFile.name, size: counterFile.size } : null, cbrSummary: cbr,
    cbrRecord: cashEntry ? { recordId: cashEntry.id, ledger: funding === 'Full Funding' ? 'CBR' : 'Cash Loading', date: cashEntry.date, status: cashEntry.status } : null,
  }
  const rule = checkCounterSlip(Number(f.slipAmount))
  const rupeesField = (k: 'slipAmount' | 'declaredCash') => <MoneyInput value={f[k] === '' ? null : Math.round(Number(f[k]) * 100)} invalid={!!errors[k]} onChange={(p: number | null) => set(k)(p == null ? '' : String(p / 100))} />
  const docketPreview = `DKT/${(f.eodDate || todayIso()).replace(/-/g, '')}/····`

  if (!rights.create) return <NoAccess what="raising EOD requests" />

  const pick = (which: 'slip' | 'counter') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    if (picked.size > MAX) return toast.error(`The ${which === 'slip' ? 'counter slip' : 'counter file'} must be 5 MB or smaller`)
    if (which === 'slip') (setFile(picked), setErrors((p) => ({ ...p, file: '' })), toast.info(`Attached Counter Slip: ${picked.name}`))
    else (setCounterFile(picked), setErrors((p) => ({ ...p, counterFile: '' })), toast.info(`Attached Counter Reading: ${picked.name}`))
  }
  const saveDraft = () => {
    const d: Draft = { purpose, q, f, cbr, mobileTouched, at: new Date().toISOString() }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    toast.success('Draft saved on this device. Attachments are not kept in a draft.')
  }
  const review = () => {
    if (purpose === 'Monthly EOD') return toast.error('Monthly EOD is filed on the Monthly EOD page.')
    const e = validateEodRequest(input, 'Web (CRM exceptional)')
    if (!counterFile) e.counterFile = 'Choose the counter reading file'
    setErrors(e)
    if (Object.keys(e).length) return toast.error(`Complete the ${Object.keys(e).length} highlighted field${Object.keys(e).length === 1 ? '' : 's'}`)
    setPopup(true)
  }
  const submit = async () => {
    setBusy(true)
    const res = await createEodRequestAsync(input, 'Web (CRM exceptional)', file, counterFile)
    setBusy(false)
    setPopup(false)
    if (!res.rec) {
      if (res.error) setErrors((e) => ({ ...e, form: res.error! }))
      return
    }
    localStorage.removeItem(DRAFT_KEY)
    const rec = res.rec
    if (rec.stage === 'Exception Review') toast.info(`${rec.id} created. The counter-slip rule failed, so it went to exception review.`)
    else toast.success(`CRM EOD Request ${rec.id} submitted. The docket number is generated on verification.`)
    navigate(`/operations/eod/record/${rec.id}`)
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <PageHeader title="CRM EOD Request for Docket Number" breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'CRM EOD Request', to: '/operations/eod/crm' }]} />
      <p className="-mt-2 text-[13px] text-muted">Raise and manage CRM EOD requests for the selected ATM with complete details.</p>
      <Alert tone="info">Franchises normally raise EODs from the mobile app. Use this only in exceptional cases; the reason is stored on the record.</Alert>
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <Card>
        <CardHeader icon="fileText" tone="brand" title="EOD Request Details" />
        <div className="grid gap-x-8 gap-y-4 p-4 md:grid-cols-2">
          {/* ── left column: ATM ID, Machine, Purpose, Docket Number, CBR, Remark ── */}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="relative">
              <span className="absolute top-0 right-0 z-10">
                <Badge tone="warning">Searchable</Badge>
              </span>
              <AtmSearch
                sites={crmSites}
                value={q}
                pickedSiteId={f.siteId}
                onChange={(v) => {
                  setQ(v)
                  if (site && v !== site.atmId) (set('siteId')(''), setMobileTouched(false))
                }}
                onPick={(s) => {
                  setQ(s.atmId)
                  set('siteId')(s.siteId)
                  setMobileTouched(false)
                  toast.info(`Fetched details for ATM ${s.atmId}`)
                }}
              />
              {errors.siteId ? <p className="mt-1 text-[12px] text-danger-700">{errors.siteId}</p> : null}
            </div>
            <Field label="Machine">
              <Input readOnly value={site ? [site.machineType, site.modelNo].filter(Boolean).join(' · ') : ''} placeholder="Auto-filled from the Site Master" />
            </Field>
            <Field label="Purpose" required>
              <Select value={purpose} onChange={onSelect((v) => setPurpose(v as Purpose))}>
                {PURPOSES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </Field>
            {purpose === 'Monthly EOD' ? (
              <Alert tone="warning" action={<Button size="sm" variant="secondary" onClick={() => navigate('/operations/eod/monthly')}>Open Monthly EOD</Button>}>
                Monthly EOD is a month-end reconciliation and is filed on the Monthly EOD page, not as a docket request.
              </Alert>
            ) : null}
            {purpose === 'Cash Audit' ? (
              <>
                <Field label="Cash audit reason" required error={errors.auditReason}>
                  <Select value={f.auditReason ?? ''} onChange={onSelect(set('auditReason'))} invalid={!!errors.auditReason}>
                    <option value="">Select</option>
                    {AUDIT_REASONS.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </Field>
                {f.auditReason?.startsWith('Other') ? (
                  <Field label="Describe the requirement or dispute" required error={errors.auditReasonOther}>
                    <Input value={f.auditReasonOther ?? ''} onChange={onSelect(set('auditReasonOther'))} invalid={!!errors.auditReasonOther} />
                  </Field>
                ) : null}
              </>
            ) : null}
            <Field label="Docket Number" hint="Auto-generated when Operations verifies the request (maker-checker), then emailed with the OTC link.">
              <Input readOnly value={site ? docketPreview : ''} placeholder="Auto-generated" />
            </Field>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                  <Icon name="banknote" size={14} className="text-brand-600" /> CBR - For Physical Cash Summary
                </span>
                <a
                  href={cbrFormUrl}
                  target="_blank"
                  rel="noopener"
                  aria-disabled={!site}
                  onClick={(e) => !site && (e.preventDefault(), toast.info('Select the ATM ID first'))}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-700 hover:underline"
                  title={cashEntry ? `Open ${cashEntry.id} in the ${reg.title}` : `New ${reg.noun} for this ATM and EOD date`}
                >
                  Open {funding === 'Self Funding' ? 'Cash Loading' : 'CBR'} Form <Icon name="externalLink" size={12} />
                </a>
              </div>
              <div className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${cashEntry || cbr ? 'border-success-200 bg-success-50/50' : 'border-line bg-paper'}`}>
                <span className="min-w-0">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {!site ? 'Select the ATM ID' : cashEntry ? 'Available & Attached' : 'Not available'}
                  </span>
                  <span className="block truncate text-[11.5px] text-muted">
                    {!site
                      ? 'The CBR / cash loading entry of the ATM for the EOD date is checked here.'
                      : cashEntry
                        ? `${cashEntry.id} · ${cashEntry.status} · ${reg.title}`
                        : `No ${reg.noun} for ${site.atmId} on ${f.eodDate || '—'}.`}
                    {cbr ? ` · Physical: ${inr(cbr.physicalTotal)} · Replenished: ${inr(cbr.replenishTotal)}${cbr.remarks ? ` · ${cbr.remarks}` : ''}` : ''}
                  </span>
                </span>
                <Button size="sm" variant={cbr ? 'secondary' : 'primary'} icon={cbr ? 'edit' : undefined} onClick={() => setCbrOpen(true)}>
                  {cbr ? 'Edit CBR' : 'Fill CBR'}
                </Button>
              </div>
            </div>

            <Field label="Remark" hint={`${(f.remark ?? '').length}/500`}>
              <Textarea rows={2} maxLength={500} value={f.remark ?? ''} onChange={onSelect(set('remark'))} placeholder="Enter Remark (if any)" />
            </Field>
          </div>

          {/* ── right column: Franchise, Mobile No., Counter Slip, View Counter Slip, EOD Date, Counter, Site Type ── */}
          <div className="flex min-w-0 flex-col gap-4">
            <Field label="Franchise">
              <Input readOnly value={site ? (contact?.frName ?? frNameOf(site.frId)) : ''} placeholder="Auto-filled from the Site Master" />
            </Field>
            <Field label="Mobile No." hint="Auto-filled from the franchise mapping; you can change it.">
              <Input inputMode="tel" maxLength={20} value={f.mobileNo ?? ''} onChange={onSelect((v) => (setMobileTouched(true), set('mobileNo')(v)))} />
            </Field>
            <Field label="Counter Slip" required error={errors.file}>
              <span className="flex min-w-0 items-center gap-3">
                <input ref={slipRef} type="file" className="sr-only" accept=".jpg,.jpeg,.png,.pdf" onChange={pick('slip')} />
                <Button size="sm" variant="secondary" icon="file" onClick={() => slipRef.current?.click()}>
                  Choose Files
                </Button>
                <span className="truncate text-[12px] text-muted" title={file?.name}>{file ? `${file.name} · ${fmtSize(file.size)}` : 'No file chosen'}</span>
              </span>
            </Field>
            <Field label="View Counter Slip">
              <span>
                <Button size="sm" variant="secondary" icon="eye" onClick={() => (file ? setPreview(true) : toast.info('No counter slip uploaded yet. Please choose a file first.'))}>
                  View Uploaded File
                </Button>
              </span>
            </Field>
            <Field label="EOD Date" required error={errors.eodDate}>
              <Input type="date" max={todayIso()} value={f.eodDate} onChange={onSelect(set('eodDate'))} invalid={!!errors.eodDate} />
            </Field>
            <Field label="Counter" required error={errors.counterFile}>
              <span className="flex min-w-0 items-center gap-3">
                <input ref={counterRef} type="file" className="sr-only" accept=".jpg,.jpeg,.png,.pdf" onChange={pick('counter')} />
                <Button size="sm" variant="secondary" icon="file" onClick={() => counterRef.current?.click()}>
                  Choose Files
                </Button>
                <span className="truncate text-[12px] text-muted" title={counterFile?.name}>{counterFile ? `${counterFile.name} · ${fmtSize(counterFile.size)}` : 'No file chosen'}</span>
                {counterFile ? <Button size="sm" variant="ghost" icon="eye" aria-label="View counter file" title="View the chosen file" onClick={() => viewPickedFile(counterFile)} /> : null}
              </span>
            </Field>
            <Field label="Site Type" required hint={funding ? `From the Site Master · history goes to the ${ledgerOf(funding)}` : undefined}>
              <Input readOnly value={site && funding ? `${funding === 'Full Funding' ? 'FFM' : 'SF'} (${funding})` : ''} placeholder="Auto-filled from the Site Master" />
            </Field>
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader icon="receipt" tone="brand" title="Counter slip details and acknowledgement" description="Needed for the ₹40,000 counter-slip rule, the verification and the audit trail." />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Counter Slip No." required error={errors.slipNo}>
              <Input value={f.slipNo} onChange={onSelect(set('slipNo'))} invalid={!!errors.slipNo} />
            </Field>
            <Field label="Slip date" required error={errors.slipDate}>
              <Input type="date" value={f.slipDate} onChange={onSelect(set('slipDate'))} invalid={!!errors.slipDate} />
            </Field>
            <Field label="Amount on slip" required error={errors.slipAmount}>
              {rupeesField('slipAmount')}
            </Field>
            <Field label="Declared cash" required error={errors.declaredCash}>
              {rupeesField('declaredCash')}
            </Field>
          </div>
          {f.slipAmount ? <Alert tone={rule.passed ? 'success' : 'warning'}>{rule.message}</Alert> : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="EOD Category" required={!!site && categoryRequired(site)} error={errors.category} hint={site && categoryRequired(site) ? undefined : 'Needed only for CRM machines on Full Funding sites'}>
              <Select value={f.category ?? ''} onChange={onSelect(set('category'))} invalid={!!errors.category}>
                <option value="">Select</option>
                {EOD_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Why is CRM raising this EOD instead of the franchise?" required error={errors.exceptionalReason}>
              <Textarea rows={2} value={f.exceptionalReason ?? ''} onChange={onSelect(set('exceptionalReason'))} invalid={!!errors.exceptionalReason} />
            </Field>
          </div>
          <AckBlock lang={ackLang} onLang={setAckLang} checked={ack} onChecked={(v) => (setAck(v), setErrors((p) => ({ ...p, ack: '' })))} error={errors.ack || undefined} />
          <p className="text-[12px] text-muted">
            After submit: counter-slip check → Operations verification by another user → docket number generated and emailed → OTC by the franchise’s authorised user → vault opening → cash{' '}
            {funding === 'Self Funding' ? 'loading' : 'replacement'} acknowledged in the {funding ? ledgerOf(funding) : 'CBR or cash loading history'} → Admin approval locks the record.
          </p>
        </div>
      </Card>

      <FormFooter
        onBack={() => navigate('/operations/eod/crm')}
        onSubmit={review}
        extra={
          <Button variant="secondary" icon="file" onClick={saveDraft}>
            Save
          </Button>
        }
      />

      <CbrModal open={cbrOpen} atmId={site?.atmId} eodDate={f.eodDate} value={cbr} onClose={() => setCbrOpen(false)} onSave={(v) => (setCbr(v), setCbrOpen(false), toast.success('CBR - Physical Cash Summary updated successfully!'))} />
      <SlipPreview open={preview} file={file} atmId={site?.atmId} eodDate={f.eodDate} onClose={() => setPreview(false)} />
      <Modal
        open={popup}
        title="Counter-slip rule (₹40,000)"
        description={COUNTER_SLIP_RULE.pendingNote}
        onClose={() => setPopup(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPopup(false)}>
              Edit request
            </Button>
            <Button variant={rule.passed ? 'primary' : 'danger'} loading={busy} onClick={() => void submit()}>
              {rule.passed ? 'Confirm and submit' : 'Submit for exception review'}
            </Button>
          </>
        }
      >
        <Alert tone={rule.passed ? 'success' : 'warning'}>{rule.message}</Alert>
        <p className="mt-2 text-xs text-muted">
          {purpose} · {site?.atmId} · slip {f.slipNo} · {inr(Number(f.slipAmount))} · declared {inr(Number(f.declaredCash))}
          {cashEntry ? ` · ${cashEntry.id} attached` : ''}
        </p>
      </Modal>
    </div>
  )
}

/** Document preview of the chosen counter slip ("View Counter Slip"). */
function SlipPreview({ open, file, atmId, eodDate, onClose }: { open: boolean; file: File | null; atmId?: string; eodDate: string; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!open || !file) return
    const u = URL.createObjectURL(file)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [open, file])
  if (!file) return null
  const isImg = file.type.startsWith('image/')
  return (
    <Modal open={open} size="lg" title={`Document Preview: ${file.name}`} description={`Counter slip for ATM ${atmId ?? '—'} · EOD date ${eodDate}`} onClose={onClose} footer={<Button variant="secondary" onClick={onClose}>Close Preview</Button>}>
      <div className="space-y-3">
        <DetailList items={[{ label: 'File Name', value: file.name }, { label: 'File Size', value: fmtSize(file.size) }, { label: 'Type', value: file.type || '—' }]} />
        {url ? (
          isImg ? (
            <img src={url} alt={file.name} className="max-h-[60vh] w-full rounded-lg border border-line object-contain" />
          ) : (
            <iframe src={url} title={file.name} className="h-[60vh] w-full rounded-lg border border-line" />
          )
        ) : null}
      </div>
    </Modal>
  )
}

type Matrix = Record<CbrParticular, string[]>
const blankMatrix = (): Matrix => Object.fromEntries(CBR_PARTICULARS.map((p) => [p.key, ['', '', '', '']])) as Matrix
const DENOM_HEADS = ['Type 1 - 200', 'Type 2 - 100', 'Type 3 - 500', 'Type 4 - 2000'] as const

/** "CBR - For Physical Cash Summary": note counts per particular for ₹200 / ₹100 / ₹500 / ₹2,000, row totals and remarks. */
function CbrModal({ open, atmId, eodDate, value, onClose, onSave }: { open: boolean; atmId?: string; eodDate: string; value: CbrSummary | null; onClose: () => void; onSave: (v: CbrSummary) => void }) {
  const [m, setM] = useState<Matrix>(blankMatrix)
  const [remarks, setRemarks] = useState('')
  useEffect(() => {
    if (!open) return
    const b = blankMatrix()
    if (value) for (const p of CBR_PARTICULARS) if (value.matrix[p.key]) b[p.key] = value.matrix[p.key]!.map((n) => (n ? String(n) : ''))
    setM(b)
    setRemarks(value?.remarks ?? '')
  }, [open, value])
  const cell = (k: CbrParticular, i: number, v: string) => setM((p) => ({ ...p, [k]: p[k].map((x, j) => (j === i ? v.replace(/[^0-9]/g, '') : x)) }))
  const total = (k: CbrParticular) => cbrRowTotal(m[k])
  const save = () => onSave(cbrSummaryOf(Object.fromEntries(CBR_PARTICULARS.map((p) => [p.key, m[p.key].map((x) => Number(x) || 0)])) as Partial<Record<CbrParticular, number[]>>, remarks))
  return (
    <Modal
      open={open}
      size="2xl"
      title="CBR - For Physical Cash Summary"
      description={`Daily ATM Cash Loading / Replenishment / CBR · ATM: ${atmId || 'CRM Terminal'} · Date: ${eodDate}`}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-[12px] text-muted">
            Physical Cash: <b className="text-success-700">{inr(total('physical'))}</b> · Replenished: <b className="text-brand-700">{inr(total('replenishment'))}</b> · Closing: <b className="text-ink">{inr(total('closing'))}</b>
          </span>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="checkCircle" onClick={save}>
            Submit CBR Summary
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[13px] font-medium text-ink">Cash &amp; Transaction Details</p>
        <div className="max-h-[380px] overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-[12px]">
            <thead className="sticky top-0 bg-brand-50 text-left text-[11px] font-semibold text-brand-800">
              <tr>
                <th className="border-b border-line px-3 py-2">Particular</th>
                {DENOM_HEADS.map((h, i) => (
                  <th key={h} className="border-b border-line px-2 py-2 text-center">
                    <span className="block">{h}</span>
                    <span className="block text-[11px] font-normal text-muted">(₹{CBR_DENOMS[i].toLocaleString('en-IN')})</span>
                  </th>
                ))}
                <th className="border-b border-line px-3 py-2 text-right">Total (₹)</th>
              </tr>
            </thead>
            <tbody>
              {CBR_PARTICULARS.map((p) => (
                <tr key={p.key} className="border-b border-line last:border-0">
                  <td className="px-3 py-1.5 whitespace-nowrap" title={p.info}>
                    {p.label}
                  </td>
                  {[0, 1, 2, 3].map((i) => (
                    <td key={i} className="px-1.5 py-1">
                      <Input inputMode="numeric" className="text-center" aria-label={`${p.label} · ${DENOM_HEADS[i]}`} placeholder={p.key === 'opening' ? '--' : '0'} value={m[p.key][i]} onChange={onSelect((v) => cell(p.key, i, v))} />
                    </td>
                  ))}
                  <td className="px-3 py-1.5 text-right font-medium tabular-nums">{inr(total(p.key))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Field label="Remarks">
          <Textarea rows={2} value={remarks} onChange={onSelect(setRemarks)} placeholder="Enter remarks (if any) for physical cash / replenishment count..." />
        </Field>
      </div>
    </Modal>
  )
}
