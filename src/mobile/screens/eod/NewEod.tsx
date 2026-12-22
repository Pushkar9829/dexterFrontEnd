// Guided CRM EOD request (v1 NewEod): 1 request → 2 counter slip (live ₹40,000 rule) → 3 review & acknowledge.
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Calculator, CheckCircle2, Send } from 'lucide-react'
import { useSites } from '@/data/network'
import {
  AUDIT_REASONS,
  CBR_DENOMS,
  COUNTER_SLIP_RULE,
  EOD_CATEGORIES,
  EOD_PURPOSES,
  cbrSummaryOf,
  categoryRequired,
  frNameOf,
  checkCounterSlip,
  createEodRequestAsync,
  crmEodSites,
  eodFundingOf,
  purposeType,
  validateEodRequest,
  type EodPurpose,
  type EodRequestInput,
  type EodType,
} from '@/data/eodStore'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useMasterOptions } from '@/lib/masters'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MField,
  MFilePick,
  MInput,
  MScreen,
  MSelect,
  MSheet,
  inr,
  MTextarea,
} from '@/mobile/ui'
import { AckBox, Steps, SumRow, signed, type Lang } from '../ops/parts'
import { useStep } from '../ops/data'
import { useActionAccess } from '@/mobile/nav'
import { todayIso } from '@/lib/format'

const STEPS = ['Request', 'Counter slip', 'Review']
// v1 (Sumit) CBR popup: Note (₹) × Physical Count = Amount (₹); the total is applied to "Declared cash ₹".
const NOTES = [100, 200, 500] as const
const KEYS: string[][] = [
  ['siteId', 'eodDate', 'category', 'auditReason', 'auditReasonOther'],
  ['file', 'slipNo', 'slipDate', 'slipAmount', 'declaredCash'],
  ['ack'],
]
/**
 * client UAT 16.12.2026: the purpose list is the CRM form's (EOD_PURPOSES; the type follows from the purpose).
 * Client UAT process sheet 14.12.2026 lists "Random EOD" (Mobile App + CRM Executive). On the server it is a Cash Audit
 * EOD with the audit reason "Random audit" (eod/model AUDIT_REASONS), so "Random EOD" (kept last in the app) saves exactly that.
 */
type Mode = EodPurpose | 'Random'
const RANDOM_REASON = 'Random audit'

export function NewEod({ frId, onNcr }: { frId: string; onNcr: () => void }) {
  const { sites } = useSites()
  const toast = useToast()
  const mySites = useMemo(() => crmEodSites(sites).filter((s) => s.frId === frId), [sites, frId])
  // RBAC: each purpose files a Routine or a Cash Audit EOD (Submit on that key); legacy: every purpose, as today
  const can = useActionAccess()
  const routineOk = can('ops.routine-eod', 'Submit', true)
  const auditOk = can('ops.cash-audit-eod', 'Submit', true)
  const purposes = EOD_PURPOSES.filter((p) => (purposeType(p) === 'Cash Audit' ? auditOk : routineOk))
  const [mode, setModeRaw] = useState<Mode>(routineOk ? 'Routine EOD' : 'Cash Audit')
  const type: EodType = mode === 'Random' ? 'Cash Audit' : purposeType(mode)
  const purpose: EodPurpose = mode === 'Random' ? 'Cash Audit' : mode
  const setMode = (m: Mode) => {
    setModeRaw(m)
    // Random EOD fixes the audit reason; leaving it clears the fixed reason again
    setF((p) => ({
      ...p,
      auditReason: m === 'Random' ? RANDOM_REASON : p.auditReason === RANDOM_REASON ? '' : p.auditReason,
      auditReasonOther: m === 'Random' ? '' : p.auditReasonOther,
    }))
  }
  const [f, setF] = useState({
    siteId: mySites[0]?.siteId ?? '',
    eodDate: todayIso(),
    category: '',
    auditReason: '',
    auditReasonOther: '',
    slipNo: '',
    slipDate: todayIso(),
    slipAmount: '',
    declaredCash: '',
  })
  // admin-editable masters (eodCategories / eodAuditReasons); the store consts are the offline fallback
  const categories = useMasterOptions('eodCategories', { fallback: EOD_CATEGORIES }).options
  const auditReasons = useMasterOptions('eodAuditReasons', { fallback: AUDIT_REASONS }).options
  const [file, setFile] = useState<{ name: string; size: number } | null>(null)
  const [rawSlip, setRawSlip] = useState<File | null>(null)
  const [lang, setLang] = useState<Lang>('Hindi')
  const [ack, setAck] = useState(false)
  const [shown, setShown] = useState<Record<string, string>>({})
  const [popup, setPopup] = useState(false)
  const [cbrOpen, setCbrOpen] = useState(false)
  const [counts, setCounts] = useState<Record<number, string>>({ 100: '', 200: '', 500: '' })
  const [physical, setPhysical] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const { step: asked, next, exit } = useStep(STEPS.length)
  const site = mySites.find((s) => s.siteId === f.siteId)
  // Store the CBR popup note counts with the request (Sumit: CBR - For Physical Cash Summary).
  const cbrSummary =
    physical != null ? cbrSummaryOf({ physical: CBR_DENOMS.map((d) => Math.max(0, Math.trunc(Number(counts[d]) || 0))) }) : undefined
  const req: EodRequestInput = {
    ...f,
    type,
    purpose,
    category: f.category as EodRequestInput['category'],
    file,
    ackLang: lang,
    ackChecked: ack,
    cbrSummary,
  }
  const errors = validateEodRequest(req, 'Mobile App')
  const errsOf = (i: number) => KEYS[i].filter((k) => errors[k])
  // Only show a step when every step before it is complete.
  let step = 0
  while (step < asked && !errsOf(step).length) step++
  const rule = checkCounterSlip(Number(f.slipAmount))
  const set = (k: keyof typeof f) => (v: string) => setF((p) => ({ ...p, [k]: v }))
  const err = (k: string) => shown[k]

  if (!mySites.length)
    return (
      <MScreen>
        <MEmpty
          title="No CRM machine on a CBR / Cash Loading site"
          text="NCR and Perto machines don't need a request; mark their EOD done instead."
          action={<MButton onClick={onNcr}>Go to NCR / Perto</MButton>}
        />
      </MScreen>
    )

  const tryNext = () => {
    const bad = errsOf(step)
    setShown(Object.fromEntries(bad.map((k) => [k, errors[k]])))
    if (!bad.length) next()
  }
  const review = () => {
    setShown(errors)
    if (!Object.keys(errors).length) setPopup(true)
  }
  const submit = async () => {
    setBusy(true)
    const { rec, error } = await createEodRequestAsync(req, 'Mobile App', rawSlip)
    setBusy(false)
    setPopup(false)
    if (!rec) return toast.error('Could not submit the EOD', error ?? undefined)
    toast.success(
      `${rec.id} submitted`,
      rec.stage === 'Exception Review'
        ? 'Counter-slip rule not met, sent to the Operations exception review.'
        : 'Operations will verify your counter slip.',
    )
    exit()
  }
  const diff = Number(f.declaredCash || 0) - Number(f.slipAmount || 0)
  const physicalTotal = NOTES.reduce<number>((t, n) => t + n * (Number(counts[n]) || 0), 0)
  const applyCbr = () => {
    set('declaredCash')(String(physicalTotal))
    setPhysical(physicalTotal)
    setCbrOpen(false)
  }

  return (
    <MScreen>
      <Steps steps={STEPS} current={step} />
      {step === 0 ? (
        <>
          <MField label="Purpose" required>
            <MSelect value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              {purposes.map((p) => (
                <option key={p}>{p}</option>
              ))}
              {auditOk ? <option value="Random">Random EOD</option> : null}
            </MSelect>
          </MField>
          {mode === 'Random' ? (
            <MBanner tone="info">
              Random EOD is a surprise cash audit of the machine. It is sent as a Cash Audit EOD with the reason “Random audit”.
            </MBanner>
          ) : null}
          <MField label="CRM ATM" required error={err('siteId')}>
            <MSelect value={f.siteId} onChange={(e) => set('siteId')(e.target.value)} invalid={!!err('siteId')}>
              {mySites.map((s) => (
                <option key={s.siteId} value={s.siteId}>
                  {s.atmId} · {eodFundingOf(s)}
                </option>
              ))}
            </MSelect>
          </MField>
          {/* v1 (Sumit) read-only site facts, from the Site Master */}
          <div className="grid grid-cols-2 gap-3">
            <MField label="Franchise" htmlFor="eod-fr">
              <MInput id="eod-fr" value={site ? frNameOf(site.frId) : '—'} readOnly disabled />
            </MField>
            <MField label="Machine Type" htmlFor="eod-mt">
              <MInput id="eod-mt" value={site?.machineType || '—'} readOnly disabled />
            </MField>
            <MField label="Model No." htmlFor="eod-model">
              <MInput id="eod-model" className="font-mono" value={site?.modelNo || '—'} readOnly disabled />
            </MField>
            <MField label="Site Type" htmlFor="eod-st">
              <MInput id="eod-st" value={site ? `${site.siteType} · ${eodFundingOf(site) ?? ''}` : '—'} readOnly disabled />
            </MField>
          </div>
          <MField label="EOD date" required error={err('eodDate')}>
            <MInput
              type="date"
              max={todayIso()}
              value={f.eodDate}
              onChange={(e) => set('eodDate')(e.target.value)}
              invalid={!!err('eodDate')}
            />
          </MField>
          <MField
            label="EOD category"
            required={!!site && categoryRequired(site)}
            hint={site && categoryRequired(site) ? undefined : 'Optional for self-funding sites.'}
            error={err('category')}
          >
            <MSelect value={f.category} onChange={(e) => set('category')(e.target.value)} invalid={!!err('category')}>
              <option value="">{site && categoryRequired(site) ? 'Select' : 'Optional (SF)'}</option>
              {categories.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </MSelect>
          </MField>
          {type === 'Cash Audit' && mode !== 'Random' ? (
            <>
              <MField label="Why the cash audit?" required error={err('auditReason')}>
                <MSelect value={f.auditReason} onChange={(e) => set('auditReason')(e.target.value)} invalid={!!err('auditReason')}>
                  <option value="">Select</option>
                  {auditReasons.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </MSelect>
              </MField>
              {f.auditReason.startsWith('Other') ? (
                <MField label="Describe" required error={err('auditReasonOther')}>
                  <MTextarea
                    rows={2}
                    value={f.auditReasonOther}
                    onChange={(e) => set('auditReasonOther')(e.target.value)}
                    invalid={!!err('auditReasonOther')}
                  />
                </MField>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <MField label="Counter slip photo" required error={err('file')}>
            <MFilePick
              file={file}
              onPick={(x) => {
                setFile({ name: x.name, size: x.size })
                setRawSlip(x)
              }}
              onClear={() => {
                setFile(null)
                setRawSlip(null)
              }}
              accept="image/*,.pdf"
              label="Take a photo or choose the slip"
              hint="Photo or PDF of the counter slip"
            />
          </MField>
          <MField label="Slip number" required error={err('slipNo')}>
            <MInput value={f.slipNo} onChange={(e) => set('slipNo')(e.target.value)} invalid={!!err('slipNo')} />
          </MField>
          <MField label="Slip date" required error={err('slipDate')}>
            <MInput type="date" value={f.slipDate} onChange={(e) => set('slipDate')(e.target.value)} invalid={!!err('slipDate')} />
          </MField>
          <div className="grid grid-cols-2 gap-3">
            <MField label="Amount on slip ₹" required error={err('slipAmount')}>
              <MInput
                type="number"
                inputMode="numeric"
                value={f.slipAmount}
                onChange={(e) => set('slipAmount')(e.target.value)}
                invalid={!!err('slipAmount')}
              />
            </MField>
            <MField label="Declared cash ₹" required error={err('declaredCash')}>
              <MInput
                type="number"
                inputMode="numeric"
                value={f.declaredCash}
                onChange={(e) => set('declaredCash')(e.target.value)}
                invalid={!!err('declaredCash')}
              />
            </MField>
          </div>
          <MField
            label="CBR – For Physical Cash Summary"
            hint={
              physical != null
                ? `Physical: ₹${physical.toLocaleString('en-IN')} applied to Declared cash`
                : 'Count the notes; the total fills Declared cash ₹.'
            }
          >
            <MButton variant="soft" block icon={Calculator} onClick={() => setCbrOpen(true)}>
              CBR / CVR
            </MButton>
          </MField>
          {Number(f.slipAmount) > 0 ? (
            <MBanner tone={rule.passed ? 'success' : 'warning'} title="₹40,000 counter-slip rule">
              {rule.message}
            </MBanner>
          ) : null}
          {Number(f.slipAmount) > 0 && Number(f.declaredCash) > 0 ? (
            <MCard className="px-3.5 py-1">
              <SumRow
                label="Declared cash − slip amount"
                value={diff === 0 ? 'Matches' : signed(diff)}
                tone={diff === 0 ? 'emerald' : 'amber'}
              />
            </MCard>
          ) : null}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <MCard className="px-3.5 py-1">
            <SumRow label="Purpose" value={mode === 'Random' ? 'Random EOD (Cash Audit)' : purpose} />
            <SumRow label="ATM" value={site ? `${site.atmId} · ${eodFundingOf(site)}` : '—'} />
            <SumRow label="EOD date" value={fmtDate(f.eodDate)} />
            {f.category ? <SumRow label="Category" value={f.category} /> : null}
            {type === 'Cash Audit' ? (
              <SumRow label="Audit reason" value={f.auditReason.startsWith('Other') ? f.auditReasonOther : f.auditReason} />
            ) : null}
            <SumRow label="Counter slip" value={`${f.slipNo} · ${fmtDate(f.slipDate)}`} />
            <SumRow label="Amount on slip" value={inr(Number(f.slipAmount))} tone={rule.passed ? 'emerald' : 'amber'} />
            <SumRow strong label="Declared cash" value={inr(Number(f.declaredCash))} />
          </MCard>
          <AckBox lang={lang} onLang={setLang} checked={ack} onChecked={setAck} error={err('ack')} />
          {Object.keys(shown).length > 0 ? (
            <MBanner tone="error">Please complete {Object.keys(shown).length} required field(s).</MBanner>
          ) : null}
        </>
      ) : null}

      <MActionBar>
        {step < STEPS.length - 1 ? (
          <MButton block icon={ArrowRight} onClick={tryNext}>
            Next: {STEPS[step + 1]}
          </MButton>
        ) : (
          <MButton block icon={Send} onClick={review}>
            Submit EOD request
          </MButton>
        )}
      </MActionBar>

      <MSheet
        open={cbrOpen}
        title="CVR Cash Verification"
        subtitle={site ? `ATM: ${site.atmId} • ${frNameOf(site.frId)}` : undefined}
        onClose={() => setCbrOpen(false)}
        footer={
          <MButton block icon={CheckCircle2} onClick={applyCbr}>
            Confirm & Apply to EOD
          </MButton>
        }
      >
        <table className="w-full text-center text-[13px]">
          <thead className="bg-slate-50 text-[12px] text-slate-600">
            <tr>
              <th className="py-1.5">Note (₹)</th>
              <th className="py-1.5">Physical Count</th>
              <th className="py-1.5">Amount (₹)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {NOTES.map((n) => (
              <tr key={n}>
                <td className="py-2 font-bold text-slate-900">₹{n}</td>
                <td className="py-2">
                  <MInput
                    aria-label={`Physical Count ₹${n}`}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    className="mx-auto w-24 text-center"
                    value={counts[n]}
                    onChange={(e) => setCounts((c) => ({ ...c, [n]: e.target.value }))}
                  />
                </td>
                <td className="py-2 font-semibold text-slate-900">₹{(n * (Number(counts[n]) || 0)).toLocaleString('en-IN')}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <MCard className="px-3.5 py-1">
          <SumRow strong label="Physical Cash Total" value={inr(physicalTotal)} />
          {Number(f.slipAmount) > 0 ? (
            <SumRow
              label="Physical − slip amount"
              value={physicalTotal - Number(f.slipAmount) === 0 ? '₹0 (Exact Match)' : signed(physicalTotal - Number(f.slipAmount))}
              tone={physicalTotal === Number(f.slipAmount) ? 'emerald' : 'rose'}
            />
          ) : null}
        </MCard>
      </MSheet>

      <MSheet
        open={popup}
        title="₹40,000 counter-slip rule"
        onClose={() => !busy && setPopup(false)}
        footer={
          <>
            <MButton variant="secondary" block disabled={busy} onClick={() => setPopup(false)}>
              Edit
            </MButton>
            <MButton block loading={busy} onClick={() => void submit()} className={rule.passed ? undefined : '!bg-amber-600'}>
              {rule.passed ? 'Confirm & submit' : 'Submit for review'}
            </MButton>
          </>
        }
      >
        <div className="flex items-start gap-3">
          {rule.passed ? <CheckCircle2 className="shrink-0 text-emerald-600" /> : <AlertTriangle className="shrink-0 text-amber-600" />}
          <p className="text-[14px] text-slate-700">{rule.message}</p>
        </div>
        <p className="text-[12px] text-slate-500">{COUNTER_SLIP_RULE.pendingNote}</p>
      </MSheet>
    </MScreen>
  )
}
