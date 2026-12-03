// Raise an EOD request on the web (CRM exceptional case, §5.1.1). Franchises normally raise EODs from the
// mobile app. The ₹40,000 counter-slip rule is shown before submit; a failure goes to exception review.
import { useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useSites } from '@/data/network'
import {
  AUDIT_REASONS, COUNTER_SLIP_RULE, EOD_CATEGORIES, categoryRequired, checkCounterSlip, createEodRequestAsync, crmEodSites, eodFundingOf, frNameOf, ledgerOf, validateEodRequest,
  type EodRequestInput, type EodType,
} from '@/data/eodStore'
import { Alert, Button, DetailList, Field, Input, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { MoneyInput, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { AckBlock, NoAccess, Section, fmtSize, inr, onSelect, todayIso } from '../shared'
import { useEodRights } from './common'

type Fields = Omit<EodRequestInput, 'type' | 'file' | 'ackLang' | 'ackChecked'>

export default function EodForm() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const rights = useEodRights()
  const { sites } = useSites()
  const crmSites = useMemo(() => crmEodSites(sites), [sites])
  const [q, setQ] = useState('')
  const [type, setType] = useState<EodType>(params.get('type') === 'Cash Audit' ? 'Cash Audit' : 'Routine')
  const [f, setF] = useState<Fields>({ siteId: '', eodDate: todayIso(), category: '', auditReason: '', auditReasonOther: '', slipNo: '', slipDate: todayIso(), slipAmount: '', declaredCash: '', exceptionalReason: '' })
  const [file, setFile] = useState<File | null>(null)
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
  const input: EodRequestInput = { ...f, type, file: file ? { name: file.name, size: file.size } : null, ackLang, ackChecked: ack }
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
    const res = await createEodRequestAsync(input, 'Web (CRM exceptional)', file)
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
              {f.slipAmount ? <Alert tone={rule.passed ? 'success' : 'warning'}>{rule.message}</Alert> : null}
            </div>
          </Section>

          <Section title="Reason and acknowledgement">
            <div className="space-y-3 px-4 py-3">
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
