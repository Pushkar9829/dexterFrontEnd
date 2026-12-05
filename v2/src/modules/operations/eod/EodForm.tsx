// Raise an EOD request on the web (CRM exceptional case, §5.1.1). Franchises normally raise EODs from the
// mobile app. The ₹40,000 counter-slip rule is shown before submit; a failure goes to exception review.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import {
  AUDIT_REASONS, CBR_DENOMS, CBR_PARTICULARS, COUNTER_SLIP_RULE, EOD_CATEGORIES, cbrRowTotal, cbrSummaryOf, categoryRequired, checkCounterSlip, createEodRequestAsync, crmEodSites, eodFundingOf, frNameOf, ledgerOf, validateEodRequest,
  type CbrParticular, type CbrSummary, type EodRequestInput, type EodType,
} from '@/data/eodStore'
import { Alert, Badge, Button, DetailList, Field, Input, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { MoneyInput, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { AckBlock, NoAccess, Section, fmtSize, inr, onSelect, todayIso } from '../shared'
import { useEodRights } from './common'

type Fields = Omit<EodRequestInput, 'type' | 'file' | 'ackLang' | 'ackChecked' | 'counterFile' | 'cbrSummary'>

export default function EodForm() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const rights = useEodRights()
  const { sites } = useSites()
  const crmSites = useMemo(() => crmEodSites(sites), [sites])
  const [q, setQ] = useState('')
  const [type, setType] = useState<EodType>(params.get('type') === 'Cash Audit' ? 'Cash Audit' : 'Routine')
  const [f, setF] = useState<Fields>({ siteId: '', eodDate: todayIso(), category: '', auditReason: '', auditReasonOther: '', slipNo: '', slipDate: todayIso(), slipAmount: '', declaredCash: '', exceptionalReason: '', mobileNo: '', remark: '' })
  const [file, setFile] = useState<File | null>(null)
  const [counterFile, setCounterFile] = useState<File | null>(null)
  const [cbr, setCbr] = useState<CbrSummary | null>(null)
  const [cbrOpen, setCbrOpen] = useState(false)
  const [preview, setPreview] = useState(false)
  const counterRef = useRef<HTMLInputElement>(null)
  const [ackLang, setAckLang] = useState<'Hindi' | 'English'>('Hindi')
  const [ack, setAck] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [popup, setPopup] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const site = crmSites.find((s) => s.siteId === f.siteId)
  const funding = site ? eodFundingOf(site) : null
  const set = (k: keyof Fields) => (v: string) => (setF((p) => ({ ...p, [k]: v })), setErrors((p) => (p[k] ? { ...p, [k]: '' } : p)))
  const shown = crmSites.filter((s) => !q.trim() || `${s.atmId} ${s.siteId} ${frNameOf(s.frId)}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 80)
  const input: EodRequestInput = { ...f, type, file: file ? { name: file.name, size: file.size } : null, ackLang, ackChecked: ack, counterFile: counterFile ? { name: counterFile.name, size: counterFile.size } : null, cbrSummary: cbr }
  const rule = checkCounterSlip(Number(f.slipAmount))
  const rupeesField = (k: 'slipAmount' | 'declaredCash') => (
    <MoneyInput value={f[k] === '' ? null : Math.round(Number(f[k]) * 100)} invalid={!!errors[k]} onChange={(p: number | null) => set(k)(p == null ? '' : String(p / 100))} />
  )

  if (!rights.create) return <NoAccess what="raising EOD requests" />

  const review = () => {
    const e = validateEodRequest(input, 'Web (CRM exceptional)')
    if (file && file.size > 5 * 1024 * 1024) e.file = 'The counter slip must be 5 MB or smaller'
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
    const rec = res.rec
    if (rec.stage === 'Exception Review') toast.info(`${rec.id} created. The counter-slip rule failed, so it went to exception review.`)
    else toast.success(`${rec.id} submitted. Operations verification task created.`)
    navigate(`/operations/eod/record/${rec.id}`)
  }

  return (
    <div className="flex flex-col gap-4 pb-8">
      <PageHeader
        title="Raise EOD"
        breadcrumbs={[{ label: 'EOD', to: '/operations/eod' }]}
        meta={<span className="text-xs text-muted">CRM exceptional case</span>}
        actions={
          <>
            <Button variant="ghost" onClick={() => navigate('/operations/eod')}>
              Cancel
            </Button>
            <Button icon="send" onClick={review}>
              Review and submit
            </Button>
          </>
        }
      />
      <Alert tone="info">Franchises normally raise EODs from the mobile app. Use this only in exceptional cases; the reason is stored on the record.</Alert>
      {errors.form ? <Alert tone="error">{errors.form}</Alert> : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-4">
          <Section title="EOD type and site">
            <div className="space-y-3 px-4 py-3">
              <Tabs
                inline
                value={type}
                onChange={(v: string) => setType(v as EodType)}
                tabs={[
                  { value: 'Routine', label: 'Routine EOD' },
                  { value: 'Cash Audit', label: 'Cash audit EOD' },
                ]}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Find a CRM site">
                  <Input value={q} onChange={onSelect(setQ)} placeholder="ATM ID, site ID or franchise" />
                </Field>
                <Field label="CRM site / ATM" required error={errors.siteId} hint={`${crmSites.length} CRM sites on CBR or cash loading funding`}>
                  <Select value={f.siteId} onChange={onSelect(set('siteId'))} invalid={!!errors.siteId}>
                    <option value="">Select a site</option>
                    {shown.map((s) => (
                      <option key={s.siteId} value={s.siteId}>
                        {s.atmId} · {s.siteId} · {frNameOf(s.frId)}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
            {site ? (
              <DetailList
                className="border-t border-line"
                items={[
                  { label: 'ATM ID', value: site.atmId },
                  { label: 'Franchise', value: frNameOf(site.frId) },
                  { label: 'Funding model', value: funding },
                  { label: 'History ledger', value: funding ? ledgerOf(funding) : null },
                ]}
              />
            ) : null}
            <div className="grid gap-3 border-t border-line px-4 py-3 sm:grid-cols-2">
              <Field label="Mobile No." hint="Franchise contact for the docket email / SMS">
                <Input inputMode="tel" maxLength={20} value={f.mobileNo ?? ''} onChange={onSelect(set('mobileNo'))} />
              </Field>
            </div>
            <div className="grid gap-3 border-t border-line px-4 py-3 sm:grid-cols-2">
              <Field label="EOD date" required error={errors.eodDate}>
                <Input type="date" max={todayIso()} value={f.eodDate} onChange={onSelect(set('eodDate'))} invalid={!!errors.eodDate} />
              </Field>
              <Field label="EOD category" required={!!site && categoryRequired(site)} error={errors.category} hint={site && categoryRequired(site) ? undefined : 'Needed only for CRM machines on Full Funding sites'}>
                <Select value={f.category ?? ''} onChange={onSelect(set('category'))} invalid={!!errors.category}>
                  <option value="">Select</option>
                  {EOD_CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </Select>
              </Field>
              {type === 'Cash Audit' ? (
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
            </div>
          </Section>

          <Section
            title="Counter slip"
            action={
              <Button size="sm" variant="secondary" icon="plus" onClick={() => fileRef.current?.click()}>
                {file ? 'Replace file' : 'Upload slip'}
              </Button>
            }
          >
            <input
              ref={fileRef}
              type="file"
              className="sr-only"
              accept=".jpg,.jpeg,.png,.pdf"
              onChange={(e) => {
                const picked = e.target.files?.[0]
                e.target.value = ''
                if (picked) (setFile(picked), setErrors((p) => ({ ...p, file: '' })))
              }}
            />
            <div className="space-y-3 px-4 py-3">
              <p className={`text-[13px] ${errors.file ? 'text-danger-700' : 'text-muted'}`}>{file ? `${file.name} · ${fmtSize(file.size)}` : (errors.file ?? 'Photo or PDF of the counter slip, up to 5 MB.')}</p>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Field label="Counter slip no." required error={errors.slipNo}>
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
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="View Counter Slip">
                  <span>
                    <Button size="sm" variant="secondary" icon="eye" onClick={() => (file ? setPreview(true) : toast.info('No counter slip uploaded yet. Please choose a file first.'))}>
                      View Uploaded File
                    </Button>
                  </span>
                </Field>
                <Field label="Counter" required hint={counterFile ? `${counterFile.name} · ${fmtSize(counterFile.size)}` : 'Counter reading photo or PDF, up to 5 MB'}>
                  <span>
                    <input
                      ref={counterRef}
                      type="file"
                      className="sr-only"
                      accept=".jpg,.jpeg,.png,.pdf"
                      onChange={(e) => {
                        const picked = e.target.files?.[0]
                        e.target.value = ''
                        if (!picked) return
                        if (picked.size > 5 * 1024 * 1024) return toast.error('The counter file must be 5 MB or smaller')
                        setCounterFile(picked)
                      }}
                    />
                    <Button size="sm" variant="secondary" icon="plus" onClick={() => counterRef.current?.click()}>
                      {counterFile ? 'Replace file' : 'Choose Files'}
                    </Button>
                  </span>
                </Field>
              </div>
              {f.slipAmount ? <Alert tone={rule.passed ? 'success' : 'warning'}>{rule.message}</Alert> : null}
            </div>
          </Section>

          <Section
            title="CBR - For Physical Cash Summary"
            action={
              <Button size="sm" variant={cbr ? 'secondary' : 'primary'} icon={cbr ? 'edit' : 'plus'} onClick={() => setCbrOpen(true)}>
                {cbr ? 'Edit CBR' : 'Fill CBR'}
              </Button>
            }
          >
            <div className="px-4 py-3 text-[13px]">
              {cbr ? (
                <p className="text-ink-soft">
                  <Badge tone="success" dot>Recorded</Badge> Physical: {inr(cbr.physicalTotal)} · Replenished: {inr(cbr.replenishTotal)} · Dispensed: {inr(cbr.dispensedTotal)} · Closing: {inr(cbr.closingTotal)}
                  {cbr.remarks ? ` · ${cbr.remarks}` : ''}
                </p>
              ) : (
                <p className="text-muted">Physical count of currency denominations for daily CBR verification. Optional.</p>
              )}
            </div>
          </Section>

          <Section title="Reason and acknowledgement">
            <div className="space-y-3 px-4 py-3">
              <Field label="Remark" hint={`${(f.remark ?? '').length}/500`}>
                <Textarea rows={2} maxLength={500} value={f.remark ?? ''} onChange={onSelect(set('remark'))} placeholder="Enter Remark (if any)" />
              </Field>
              <Field label="Why is CRM raising this EOD instead of the franchise?" required error={errors.exceptionalReason}>
                <Textarea rows={2} value={f.exceptionalReason ?? ''} onChange={onSelect(set('exceptionalReason'))} invalid={!!errors.exceptionalReason} />
              </Field>
              <AckBlock lang={ackLang} onLang={setAckLang} checked={ack} onChecked={(v) => (setAck(v), setErrors((p) => ({ ...p, ack: '' })))} error={errors.ack || undefined} />
            </div>
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <Section title="What happens next">
            <ol className="list-decimal space-y-1.5 py-3 pr-4 pl-8 text-[13px] text-ink-soft">
              <li>₹40,000 counter-slip check; a failure goes to exception review.</li>
              <li>Operations verification by another user (maker-checker).</li>
              <li>Docket number generated and emailed.</li>
              <li>OTC generated by the franchise’s authorised user via the link.</li>
              <li>Vault / bolt opening recorded; opening time is mandatory.</li>
              <li>Cash {funding === 'Self Funding' ? 'loading' : 'replacement'} acknowledged and written to the {funding ? ledgerOf(funding) : 'CBR or cash loading history'}.</li>
              <li>Admin approval locks the record.</li>
            </ol>
          </Section>
          <Alert tone="warning">{COUNTER_SLIP_RULE.pendingNote}</Alert>
        </div>
      </div>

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
          Slip {f.slipNo} · {inr(Number(f.slipAmount))} · declared {inr(Number(f.declaredCash))} · {site?.atmId}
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
