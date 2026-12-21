// "CRM EOD Request for Docket Number" — client UAT 15.12.2026: same fields, sequence and buttons as Sumit's form
// (frontend-main pages/operations/CrmEodDocketForm.tsx), saved through the v2 EOD API (POST /eod/records).
// client UAT 16.12.2026: page text and helper notes removed, no Machine field, the 16-option Purpose list, Site Type FFM / SF
// dropdown, the counter-slip / declared cash / category / reason / acknowledgement block removed (the acknowledgement is on
// the franchise app only) and replaced by the "EOD Data" table with Counter 1 / Counter 2; Back | Email | Save | Submit.
// Comparison: wt-fe/docs/eod-sumit-parity-1512.md.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import {
  AUDIT_REASONS, CBR_DENOMS, CBR_PARTICULARS, EOD_DATA_COLS, EOD_DATA_DENOMS, EOD_PURPOSES, cbrRowTotal, cbrSummaryOf, createEodRequestAsync, crmEodSites, eodDataOf, eodFundingOf, eodLoader, frNameOf,
  purposeType, useEod, validateEodRequest,
  type CbrParticular, type CbrSummary, type EodDataCol, type EodFunding, type EodPurpose, type EodRequestInput,
} from '@/data/eodStore'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DetailList, Field, Input, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { MasterSelect } from '~/lib/MasterSelect'
import { resolveSite } from '~/lib/siteRef'
import { siteAccounts } from '~/modules/finance/lookup'
import { NoAccess, fmtSize, inr, onSelect, todayIso } from '../shared'
import { AtmSearch, FormFooter, viewPickedFile } from '../sumitForm'
import { registerOf } from '../cash/kinds'
import { useEodRights } from './common'

type Fields = Pick<EodRequestInput, 'siteId' | 'eodDate' | 'auditReason' | 'auditReasonOther' | 'mobileNo' | 'remark'>
const blank = (): Fields => ({ siteId: '', eodDate: todayIso(), auditReason: '', auditReasonOther: '', mobileNo: '', remark: '' })
/** EOD data table cells as typed (rupees), per denomination and column. */
type DataGrid = Record<number, Record<EodDataCol, string>>
const blankGrid = (): DataGrid => Object.fromEntries(EOD_DATA_DENOMS.map((d) => [d, Object.fromEntries(EOD_DATA_COLS.map((c) => [c.key, '']))])) as DataGrid
const MAX = 5 * 1024 * 1024
const DRAFT_KEY = 'dexter.v2.eod.crm-draft.v2'
type Draft = { purpose: EodPurpose; q: string; f: Fields; cbr: CbrSummary | null; mobileTouched: boolean; siteType: '' | 'FFM' | 'SF'; dataAt: string; grid: DataGrid; at: string }
type FileKey = 'slip' | 'counter1' | 'counter2'
const FILE_LABEL: Record<FileKey, string> = { slip: 'Counter Slip', counter1: 'Counter 1', counter2: 'Counter 2' }
const isPurpose = (v: unknown): v is EodPurpose => (EOD_PURPOSES as readonly unknown[]).includes(v)
const fundingOfType = (t: 'FFM' | 'SF'): EodFunding => (t === 'FFM' ? 'Full Funding' : 'Self Funding')

export default function EodForm() {
  const { id } = useParams()
  const { records } = useEod()
  eodLoader.use()
  // Sumit opens a saved docket at /operations/eod/crm/:docketNumber — in v2 that is the EOD record page.
  const rec = id && id !== 'new' ? records.find((r) => r.id === id || r.docket?.no === id) : undefined
  if (rec) return <Navigate to={`/operations/crm-eod-request/record/${encodeURIComponent(rec.id)}`} replace />
  return <EodRequestForm />
}

function EodRequestForm() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const rights = useEodRights()
  const { sites } = useSites()
  const crmSites = useMemo(() => crmEodSites(sites), [sites])
  const [purpose, setPurpose] = useState<EodPurpose>(params.get('type') === 'Cash Audit' ? 'Cash Audit' : 'Routine EOD')
  const type = purposeType(purpose)
  const [q, setQ] = useState('')
  const [f, setF] = useState<Fields>(blank)
  const [files, setFiles] = useState<Record<FileKey, File | null>>({ slip: null, counter1: null, counter2: null })
  const [cbr, setCbr] = useState<CbrSummary | null>(null)
  const [cbrOpen, setCbrOpen] = useState(false)
  const [preview, setPreview] = useState(false)
  const [mobileTouched, setMobileTouched] = useState(false)
  const [siteType, setSiteType] = useState<'' | 'FFM' | 'SF'>('')
  const [dataAt, setDataAt] = useState('')
  const [grid, setGrid] = useState<DataGrid>(blankGrid)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const refs = { slip: useRef<HTMLInputElement>(null), counter1: useRef<HTMLInputElement>(null), counter2: useRef<HTMLInputElement>(null) }
  const site = crmSites.find((s) => s.siteId === f.siteId)
  const masterFunding = site ? eodFundingOf(site) : null
  // Site Type: from the Site Master, changeable (FFM / SF)
  const funding: EodFunding | null = masterFunding ? (siteType ? fundingOfType(siteType) : masterFunding) : null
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
      if (isPurpose(d.purpose)) setPurpose(d.purpose)
      setQ(d.q)
      setF({ ...blank(), ...d.f })
      setCbr(d.cbr)
      setMobileTouched(d.mobileTouched)
      setSiteType(d.siteType ?? '')
      setDataAt(d.dataAt ?? '')
      if (d.grid) setGrid({ ...blankGrid(), ...d.grid })
      toast.info('Your saved draft was restored. Choose the files again.')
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

  // EOD data: rows ₹100 / ₹200 / ₹500 (amounts in ₹) with column totals; stored only when something was entered
  const dataRows = EOD_DATA_DENOMS.map((denom) => ({ denom, ...(Object.fromEntries(EOD_DATA_COLS.map((c) => [c.key, Number(grid[denom][c.key]) || 0])) as Record<EodDataCol, number>) }))
  const eodData = eodDataOf(dataRows, dataAt)
  const hasData = !!dataAt || EOD_DATA_DENOMS.some((d) => EOD_DATA_COLS.some((c) => grid[d][c.key] !== ''))

  const input: EodRequestInput = {
    ...f, type, purpose, category: '', slipNo: '', slipDate: '', slipAmount: '', declaredCash: '', ackLang: 'Hindi', ackChecked: false,
    file: files.slip ? { name: files.slip.name, size: files.slip.size } : null,
    counterFile: files.counter1 ? { name: files.counter1.name, size: files.counter1.size } : null,
    counter2File: files.counter2 ? { name: files.counter2.name, size: files.counter2.size } : null,
    siteFunding: siteType && masterFunding && fundingOfType(siteType) !== masterFunding ? siteType : undefined,
    eodData: hasData ? eodData : null, cbrSummary: cbr,
    cbrRecord: cashEntry ? { recordId: cashEntry.id, ledger: funding === 'Full Funding' ? 'CBR' : 'Cash Loading', date: cashEntry.date, status: cashEntry.status } : null,
  }
  const docketPreview = `DKT/${(f.eodDate || todayIso()).replace(/-/g, '')}/····`

  if (!rights.create) return <NoAccess what="raising EOD requests" />

  const pick = (which: FileKey) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    if (picked.size > MAX) return toast.error(`${FILE_LABEL[which]} must be 5 MB or smaller`)
    setFiles((p) => ({ ...p, [which]: picked }))
    if (which === 'slip') setErrors((p) => ({ ...p, file: '' }))
    toast.info(`Attached ${FILE_LABEL[which]}: ${picked.name}`)
  }
  const cell = (denom: number, k: EodDataCol, v: string) => setGrid((p) => ({ ...p, [denom]: { ...p[denom], [k]: v.replace(/[^0-9.]/g, '') } }))
  const saveDraft = () => {
    const d: Draft = { purpose, q, f, cbr, mobileTouched, siteType, dataAt, grid, at: new Date().toISOString() }
    localStorage.setItem(DRAFT_KEY, JSON.stringify(d))
    toast.success('Draft saved on this device. Attachments are not kept in a draft.')
  }
  const email = () => {
    if (!site) return toast.info('Select the ATM ID first')
    const subject = `CRM EOD Request · ${purpose} · ATM ${site.atmId} · ${f.eodDate}`
    const body = [
      `ATM ID: ${site.atmId}`, `Franchise: ${contact?.frName ?? frNameOf(site.frId)}`, `Mobile No.: ${f.mobileNo || '—'}`, `Purpose: ${purpose}`, `EOD Date: ${f.eodDate}`,
      `Site Type: ${funding === 'Self Funding' ? 'SF' : 'FFM'}`, hasData ? `EOD Data closing balance: ${inr(eodData.totals.closing)}` : '', f.remark ? `Remark: ${f.remark}` : '',
    ].filter(Boolean).join('\n')
    window.location.href = `mailto:${encodeURIComponent(contact?.frEmail ?? '')}?${new URLSearchParams({ subject, body }).toString().replace(/\+/g, '%20')}`
  }
  const submit = async () => {
    const e = validateEodRequest(input, 'Web (CRM exceptional)')
    setErrors(e)
    if (Object.keys(e).length) return toast.error(`Complete the ${Object.keys(e).length} highlighted field${Object.keys(e).length === 1 ? '' : 's'}`)
    setBusy(true)
    const res = await createEodRequestAsync(input, 'Web (CRM exceptional)', files.slip, files.counter1, files.counter2)
    setBusy(false)
    if (!res.rec) {
      if (res.error) setErrors((x) => ({ ...x, form: res.error! }))
      return
    }
    localStorage.removeItem(DRAFT_KEY)
    toast.success(`CRM EOD Request ${res.rec.id} submitted.`)
    navigate(`/operations/crm-eod-request/record/${res.rec.id}`)
  }
  const fileBox = (which: FileKey, opts: { required?: boolean; error?: string } = {}) => (
    <Field label={FILE_LABEL[which]} required={opts.required} error={opts.error}>
      <span className="flex min-w-0 items-center gap-3">
        <input ref={refs[which]} type="file" className="sr-only" accept=".jpg,.jpeg,.png,.pdf" onChange={pick(which)} />
        <Button size="sm" variant="secondary" icon="file" onClick={() => refs[which].current?.click()}>
          Choose Files
        </Button>
        <span className="truncate text-label text-muted" title={files[which]?.name}>{files[which] ? `${files[which]!.name} · ${fmtSize(files[which]!.size)}` : 'No file chosen'}</span>
        {files[which] && which !== 'slip' ? <Button size="sm" variant="secondary" icon="eye" aria-label={`View ${FILE_LABEL[which]}`} title="View the chosen file" onClick={() => viewPickedFile(files[which])} /> : null}
      </span>
    </Field>
  )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader title="CRM EOD Request for Docket Number" breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'EOD', to: '/operations/eod' }, { label: 'CRM EOD Request', to: '/operations/crm-eod-request' }]} />
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <Card>
        <CardHeader icon="fileText" tone="brand" title="EOD Request Details" />
        <div className="grid gap-x-8 gap-y-4 p-4 md:grid-cols-2">
          {/* ── left column: ATM ID, Purpose, Docket Number, CBR, Remark ── */}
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
                  if (site && v !== site.atmId) (set('siteId')(''), setMobileTouched(false), setSiteType(''))
                }}
                onPick={(s) => {
                  setQ(s.atmId)
                  set('siteId')(s.siteId)
                  setMobileTouched(false)
                  setSiteType('')
                  toast.info(`Fetched details for ATM ${s.atmId}`)
                }}
              />
              {errors.siteId ? <p className="mt-1 text-label text-danger-700">{errors.siteId}</p> : null}
            </div>
            <Field label="Purpose" required>
              <Select value={purpose} onChange={onSelect((v) => (setPurpose(v as EodPurpose), setErrors((p) => ({ ...p, auditReason: '', eodDate: '' }))))}>
                {EOD_PURPOSES.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </Field>
            {type === 'Cash Audit' ? (
              <>
                <Field label="Cash audit reason" required error={errors.auditReason}>
                  <MasterSelect masterKey="eodAuditReasons" value={f.auditReason ?? ''} onChange={set('auditReason')} invalid={!!errors.auditReason} fallback={AUDIT_REASONS} />
                </Field>
                {f.auditReason?.startsWith('Other') ? (
                  <Field label="Describe the requirement or dispute" required error={errors.auditReasonOther}>
                    <Input value={f.auditReasonOther ?? ''} onChange={onSelect(set('auditReasonOther'))} invalid={!!errors.auditReasonOther} />
                  </Field>
                ) : null}
              </>
            ) : null}
            <Field label="Docket Number">
              <Input readOnly value={site ? docketPreview : ''} placeholder="Auto-generated" />
            </Field>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-body font-medium text-ink">
                  <Icon name="banknote" size={14} className="text-brand-600" /> CBR - For Physical Cash Summary
                </span>
                <a
                  href={cbrFormUrl}
                  target="_blank"
                  rel="noopener"
                  aria-disabled={!site}
                  onClick={(e) => !site && (e.preventDefault(), toast.info('Select the ATM ID first'))}
                  className="inline-flex items-center gap-1 text-label font-medium text-brand-700 hover:underline"
                  title={cashEntry ? `Open ${cashEntry.id} in the ${reg.title}` : `New ${reg.noun} for this ATM and EOD date`}
                >
                  Open {funding === 'Self Funding' ? 'Cash Loading' : 'CBR'} Form <Icon name="externalLink" size={12} />
                </a>
              </div>
              <div className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 ${cashEntry || cbr ? 'border-success-200 bg-success-50/50' : 'border-line bg-paper'}`}>
                <span className="min-w-0">
                  <span className="block truncate text-body font-semibold text-ink">
                    {!site ? 'Select the ATM ID' : cashEntry ? 'Available & Attached' : 'Not available'}
                  </span>
                  {site && (cashEntry || cbr) ? (
                    <span className="block truncate text-label text-muted">
                      {cashEntry ? `${cashEntry.id} · ${cashEntry.status}` : ''}
                      {cbr ? `${cashEntry ? ' · ' : ''}Physical: ${inr(cbr.physicalTotal)} · Replenished: ${inr(cbr.replenishTotal)}` : ''}
                    </span>
                  ) : null}
                </span>
                <Button size="sm" variant={cbr ? 'edit-outline' : 'primary'} icon={cbr ? 'edit' : 'plus'} onClick={() => setCbrOpen(true)}>
                  {cbr ? 'Edit CBR' : 'Fill CBR'}
                </Button>
              </div>
            </div>

            <Field label="Remark">
              <Textarea rows={2} maxLength={500} value={f.remark ?? ''} onChange={onSelect(set('remark'))} placeholder="Enter Remark (if any)" />
            </Field>
          </div>

          {/* ── right column: Franchise, Mobile No., Counter Slip, View Uploaded Counter, EOD Date, Site Type ── */}
          <div className="flex min-w-0 flex-col gap-4">
            <Field label="Franchise">
              <Input readOnly value={site ? (contact?.frName ?? frNameOf(site.frId)) : ''} placeholder="Auto-filled from the Site Master" />
            </Field>
            <Field label="Mobile No.">
              <Input inputMode="tel" maxLength={20} value={f.mobileNo ?? ''} onChange={onSelect((v) => (setMobileTouched(true), set('mobileNo')(v)))} />
            </Field>
            {fileBox('slip', { required: true, error: errors.file })}
            <Field label="View Uploaded Counter">
              <span>
                <Button size="sm" variant="brand-outline" icon="eye" onClick={() => (files.slip ? setPreview(true) : toast.info('No counter slip uploaded yet. Please choose a file first.'))}>
                  View Uploaded File
                </Button>
              </span>
            </Field>
            <Field label="EOD Date" required error={errors.eodDate}>
              <Input type="date" max={todayIso()} value={f.eodDate} onChange={onSelect(set('eodDate'))} invalid={!!errors.eodDate} />
            </Field>
            <Field label="Site Type" required>
              <Select value={site && funding ? (funding === 'Full Funding' ? 'FFM' : 'SF') : ''} disabled={!site} onChange={onSelect((v) => setSiteType(v as 'FFM' | 'SF'))}>
                {!site ? <option value="">Select the ATM ID</option> : null}
                <option value="FFM">FFM</option>
                <option value="SF">SF</option>
              </Select>
            </Field>
          </div>
        </div>
      </Card>

      {/* client UAT 16.12.2026 (Form 04): EOD data and the counters taken at EOD time */}
      <Card>
        <CardHeader icon="banknote" tone="brand" title="EOD Data" />
        <div className="space-y-4 p-4">
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[980px] border-collapse text-label">
              <thead className="bg-[#f4f6fa] text-left text-caption font-bold tracking-wider text-ink-soft uppercase">
                <tr>
                  <th className="border-b border-line px-3 py-2">EOD Date &amp; Time</th>
                  <th className="border-b border-line px-3 py-2">Denomination</th>
                  {EOD_DATA_COLS.map((c) => (
                    <th key={c.key} className="border-b border-line px-2 py-2 text-right">{c.label} (₹)</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {EOD_DATA_DENOMS.map((d, i) => (
                  <tr key={d} className="border-b border-line">
                    {i === 0 ? (
                      <td rowSpan={EOD_DATA_DENOMS.length} className="px-2 py-1 align-top">
                        <Input type="datetime-local" aria-label="EOD date and time" value={dataAt} onChange={onSelect(setDataAt)} />
                      </td>
                    ) : null}
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap">₹{d}</td>
                    {EOD_DATA_COLS.map((c) => (
                      <td key={c.key} className="px-1.5 py-1">
                        <Input inputMode="decimal" className="text-right" aria-label={`${c.label} · ₹${d}`} placeholder="0" value={grid[d][c.key]} onChange={onSelect((v) => cell(d, c.key, v))} />
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="bg-subtle font-semibold">
                  <td className="px-3 py-2" />
                  <td className="px-3 py-2">Total</td>
                  {EOD_DATA_COLS.map((c) => (
                    <td key={c.key} className="px-3 py-2 text-right tabular-nums">{inr(eodData.totals[c.key])}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {fileBox('counter1')}
            {fileBox('counter2')}
          </div>
        </div>
      </Card>

      <FormFooter
        onBack={() => navigate('/operations/crm-eod-request')}
        onSubmit={() => void submit()}
        busy={busy}
        extra={
          <>
            <Button variant="secondary" icon="mail" onClick={email}>
              Email
            </Button>
            <Button variant="secondary" icon="file" onClick={saveDraft}>
              Save
            </Button>
          </>
        }
      />

      <CbrModal open={cbrOpen} atmId={site?.atmId} eodDate={f.eodDate} value={cbr} onClose={() => setCbrOpen(false)} onSave={(v) => (setCbr(v), setCbrOpen(false), toast.success('CBR - Physical Cash Summary updated successfully!'))} />
      <SlipPreview open={preview} file={files.slip} atmId={site?.atmId} eodDate={f.eodDate} onClose={() => setPreview(false)} />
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
    <Modal open={open} size="lg" title={`Document Preview: ${file.name}`} description={`Counter slip for ATM ${atmId ?? '—'} · EOD date ${eodDate}`} onClose={onClose} footer={<Button icon="x" variant="secondary" onClick={onClose}>Close Preview</Button>}>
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
          <span className="mr-auto text-label text-muted">
            Physical Cash: <b className="text-success-700">{inr(total('physical'))}</b> · Replenished: <b className="text-brand-700">{inr(total('replenishment'))}</b> · Closing: <b className="text-ink">{inr(total('closing'))}</b>
          </span>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="checkCircle" onClick={save}>
            Submit CBR Summary
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-body font-medium text-ink">Cash &amp; Transaction Details</p>
        <div className="max-h-[380px] overflow-auto rounded-lg border border-line">
          <table className="w-full border-collapse text-label">
            <thead className="sticky top-0 bg-[#f4f6fa] text-left text-caption font-bold tracking-wider text-ink-soft uppercase">
              <tr>
                <th className="border-b border-line px-3 py-2">Particular</th>
                {DENOM_HEADS.map((h, i) => (
                  <th key={h} className="border-b border-line px-2 py-2 text-center">
                    <span className="block">{h}</span>
                    <span className="block text-caption font-normal text-muted">(₹{CBR_DENOMS[i].toLocaleString('en-IN')})</span>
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
