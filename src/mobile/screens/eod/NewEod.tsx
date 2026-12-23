// Guided CRM EOD request: 1 request → 2 EOD data → 3 counter slip (live ₹40,000 rule) → 4 review & acknowledge.
// Fields, names and options follow the CRM form (modules/operations/eod/EodForm); the slip details, declared cash,
// category and acknowledgement are asked in the app only.
import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Calculator, CheckCircle2, ChevronDown, Send } from 'lucide-react'
import { useSites } from '@/data/network'
import {
  AUDIT_REASONS,
  CBR_PARTICULARS,
  EOD_DATA_COLS,
  EOD_DATA_DENOMS,
  EOD_CATEGORIES,
  EOD_PURPOSES,
  cbrSummaryOf,
  categoryRequired,
  frNameOf,
  checkCounterSlip,
  createEodRequestAsync,
  crmEodSites,
  eodDataOf,
  eodFundingOf,
  purposeType,
  validateEodRequest,
  type EodDataCol,
  type EodDataRow,
  type EodPurpose,
  type EodRequestInput,
  type EodType,
} from '@/data/eodStore'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { rowTotal, type CashDetails } from '@/modules/operations/cash/extras'
import { fmtDate, useMobileUser } from '@/mobile/data/mobileSession'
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
  MSection,
  MSelect,
  MSheet,
  inr,
  MTextarea,
  cx,
} from '@/mobile/ui'
import { DenomCard } from '../cbr/Fields'
import { AckBox, Steps, SumRow, signed, type Lang } from '../ops/parts'
import { useStep } from '../ops/data'
import { useActionAccess } from '@/mobile/nav'
import { todayIso } from '@/lib/format'

const STEPS = ['Request', 'EOD data', 'Counter slip', 'Review']
const MAX_FILE_BYTES = 5 * 1024 * 1024
type DataGrid = Record<number, Partial<Record<EodDataCol, string>>>
const KEYS: string[][] = [
  ['siteId', 'eodDate', 'category', 'auditReason', 'auditReasonOther'],
  [],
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
  const user = useMobileUser()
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
    mobileNo: user?.isPreview ? '' : (user?.phone ?? ''),
    remark: '',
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
  // CBR - For Physical Cash Summary: `cbr` is what is attached, `cbrDraft` what is being typed in the sheet
  const [cbr, setCbr] = useState<{ matrix: CashDetails; remarks: string } | null>(null)
  const [cbrDraft, setCbrDraft] = useState<{ matrix: CashDetails; remarks: string }>({ matrix: {}, remarks: '' })
  const [dataAt, setDataAt] = useState('')
  const [grid, setGrid] = useState<DataGrid>({})
  const [counter1, setCounter1] = useState<File | null>(null)
  const [counter2, setCounter2] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const { step: asked, next, exit } = useStep(STEPS.length)
  const site = mySites.find((s) => s.siteId === f.siteId)
  const cbrSummary = cbr
    ? cbrSummaryOf(
        Object.fromEntries(CBR_PARTICULARS.map((p) => [p.key, [0, 1, 2, 3].map((i) => cbr.matrix[p.key]?.[i] ?? 0)])),
        cbr.remarks,
      )
    : undefined
  // The CBR / cash loading entry of this ATM for the EOD date is attached automatically (as on the CRM form).
  const cbrList = cbrMaster.store.use()
  const clList = clMaster.store.use()
  const funding = site ? eodFundingOf(site) : null
  const cashEntry =
    site && funding
      ? (funding === 'Full Funding' ? cbrList : clList).find(
          (r) => r.atmId === site.atmId && r.date === f.eodDate && r.status !== 'Rejected',
        )
      : undefined
  const eodData = eodDataOf(
    EOD_DATA_DENOMS.map(
      (denom) => ({ denom, ...Object.fromEntries(EOD_DATA_COLS.map((c) => [c.key, Number(grid[denom]?.[c.key]) || 0])) }) as EodDataRow,
    ),
    dataAt,
  )
  const hasData = !!dataAt || EOD_DATA_DENOMS.some((d) => EOD_DATA_COLS.some((c) => !!grid[d]?.[c.key]))
  const req: EodRequestInput = {
    ...f,
    type,
    purpose,
    category: f.category as EodRequestInput['category'],
    file,
    ackLang: lang,
    ackChecked: ack,
    cbrSummary,
    counterFile: counter1 ? { name: counter1.name, size: counter1.size } : null,
    counter2File: counter2 ? { name: counter2.name, size: counter2.size } : null,
    eodData: hasData ? eodData : null,
    cbrRecord: cashEntry
      ? {
          recordId: cashEntry.id,
          ledger: funding === 'Full Funding' ? 'CBR' : 'Cash Loading',
          date: cashEntry.date,
          status: cashEntry.status,
        }
      : null,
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
    const { rec, error } = await createEodRequestAsync(req, 'Mobile App', rawSlip, counter1, counter2)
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
  const physicalTotal = rowTotal(cbrDraft.matrix, 'physical')
  const applyCbr = () => {
    setCbr(cbrDraft)
    if (physicalTotal > 0) set('declaredCash')(String(physicalTotal))
    setCbrOpen(false)
  }
  /** Same limit as the CRM form: 5 MB a file. */
  const sizeOk = (x: File) => {
    if (x.size <= MAX_FILE_BYTES) return true
    toast.error('File is too large', `${x.name} is over the 5 MB limit.`)
    return false
  }

  return (
    <MScreen>
      <Steps steps={STEPS} current={step} />
      {step === 0 ? (
        <>
          <MField label="ATM ID" required error={err('siteId')}>
            <MSelect value={f.siteId} onChange={(e) => set('siteId')(e.target.value)} invalid={!!err('siteId')}>
              {mySites.map((s) => (
                <option key={s.siteId} value={s.siteId}>
                  {s.atmId} · {eodFundingOf(s)}
                </option>
              ))}
            </MSelect>
          </MField>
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
          {type === 'Cash Audit' && mode !== 'Random' ? (
            <>
              <MField label="Cash audit reason" required error={err('auditReason')}>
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
                <MField label="Describe the requirement or dispute" required error={err('auditReasonOther')}>
                  <MTextarea
                    rows={2}
                    maxLength={500}
                    value={f.auditReasonOther}
                    onChange={(e) => set('auditReasonOther')(e.target.value)}
                    invalid={!!err('auditReasonOther')}
                  />
                </MField>
              ) : null}
            </>
          ) : null}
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
              <MInput id="eod-st" value={site ? `${site.siteType} · ${funding ?? ''}` : '—'} readOnly disabled />
            </MField>
          </div>
          <MField label="Mobile No.">
            <MInput type="tel" inputMode="tel" maxLength={20} value={f.mobileNo} onChange={(e) => set('mobileNo')(e.target.value)} />
          </MField>
          <MField label="EOD Date" required error={err('eodDate')}>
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
          <MField label="Remark">
            <MTextarea
              rows={2}
              maxLength={500}
              value={f.remark}
              onChange={(e) => set('remark')(e.target.value)}
              placeholder="Enter Remark (if any)"
            />
          </MField>
        </>
      ) : null}

      {step === 1 ? (
        <>
          <MSection title="CBR - For Physical Cash Summary">
            <MCard className="space-y-3 p-3.5">
              <div>
                <p className="text-[14px] font-semibold text-slate-900">{cashEntry ? 'Available & Attached' : 'Not available'}</p>
                <p className="text-[12px] text-slate-500">
                  {cashEntry
                    ? `${cashEntry.id} · ${cashEntry.status}`
                    : `No ${funding === 'Self Funding' ? 'cash loading' : 'CBR'} entry for this ATM on ${fmtDate(f.eodDate)}.`}
                </p>
                {cbrSummary ? (
                  <p className="mt-1 text-[12px] text-slate-600">
                    Physical: {inr(cbrSummary.physicalTotal)} · Replenished: {inr(cbrSummary.replenishTotal)} · Closing:{' '}
                    {inr(cbrSummary.closingTotal)}
                  </p>
                ) : null}
              </div>
              <MButton
                variant="soft"
                block
                icon={Calculator}
                onClick={() => {
                  setCbrDraft(cbr ?? { matrix: {}, remarks: '' })
                  setCbrOpen(true)
                }}
              >
                {cbr ? 'Edit CBR' : 'Fill CBR'}
              </MButton>
            </MCard>
          </MSection>
          <MSection title="EOD Data">
            <div className="space-y-2.5">
              <MField label="EOD Date & Time">
                <MInput type="datetime-local" value={dataAt} onChange={(e) => setDataAt(e.target.value)} />
              </MField>
              {EOD_DATA_DENOMS.map((d) => (
                <DataCard
                  key={d}
                  denom={d}
                  row={grid[d] ?? {}}
                  onChange={(k, v) => setGrid((g) => ({ ...g, [d]: { ...g[d], [k]: v.replace(/[^0-9.]/g, '') } }))}
                />
              ))}
              {hasData ? (
                <MCard className="px-3.5 py-1">
                  {EOD_DATA_COLS.map((c) => (
                    <SumRow key={c.key} label={`Total ${c.label}`} value={inr(eodData.totals[c.key])} />
                  ))}
                </MCard>
              ) : null}
            </div>
          </MSection>
          {(
            [
              ['Counter 1', counter1, setCounter1],
              ['Counter 2', counter2, setCounter2],
            ] as const
          ).map(([label, x, setX]) => (
            <MField key={label} label={label}>
              <MFilePick
                file={x}
                onPick={(p) => sizeOk(p) && setX(p)}
                onClear={() => setX(null)}
                accept=".jpg,.jpeg,.png,.pdf"
                hint="JPG, PNG or PDF, up to 5 MB"
              />
            </MField>
          ))}
        </>
      ) : null}

      {step === 2 ? (
        <>
          <MField label="Counter Slip" required error={err('file')}>
            <MFilePick
              file={file}
              onPick={(x) => {
                if (!sizeOk(x)) return
                setFile({ name: x.name, size: x.size })
                setRawSlip(x)
              }}
              onClear={() => {
                setFile(null)
                setRawSlip(null)
              }}
              accept=".jpg,.jpeg,.png,.pdf"
              label="Take a photo or choose the slip"
              hint="JPG, PNG or PDF, up to 5 MB"
            />
          </MField>
          <MField label="Slip no." required error={err('slipNo')}>
            <MInput value={f.slipNo} onChange={(e) => set('slipNo')(e.target.value)} invalid={!!err('slipNo')} />
          </MField>
          <MField label="Slip date" required error={err('slipDate')}>
            <MInput type="date" value={f.slipDate} onChange={(e) => set('slipDate')(e.target.value)} invalid={!!err('slipDate')} />
          </MField>
          <div className="grid grid-cols-2 gap-3">
            <MField label="Slip amount (₹)" required error={err('slipAmount')}>
              <MInput
                type="number"
                inputMode="numeric"
                value={f.slipAmount}
                onChange={(e) => set('slipAmount')(e.target.value)}
                invalid={!!err('slipAmount')}
              />
            </MField>
            <MField label="Declared cash (₹)" required error={err('declaredCash')}>
              <MInput
                type="number"
                inputMode="numeric"
                value={f.declaredCash}
                onChange={(e) => set('declaredCash')(e.target.value)}
                invalid={!!err('declaredCash')}
              />
            </MField>
          </div>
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

      {step === 3 ? (
        <>
          <MCard className="px-3.5 py-1">
            <SumRow label="ATM ID" value={site ? `${site.atmId} · ${funding}` : '—'} />
            <SumRow label="Purpose" value={mode === 'Random' ? 'Random EOD (Cash Audit)' : purpose} />
            <SumRow label="EOD Date" value={fmtDate(f.eodDate)} />
            {f.category ? <SumRow label="EOD category" value={f.category} /> : null}
            {type === 'Cash Audit' ? (
              <SumRow label="Cash audit reason" value={f.auditReason.startsWith('Other') ? f.auditReasonOther : f.auditReason} />
            ) : null}
            <SumRow label="Mobile No." value={f.mobileNo || '—'} />
            <SumRow label="CBR entry" value={cashEntry?.id ?? '—'} />
            {hasData ? <SumRow label="EOD Data closing balance" value={inr(eodData.totals.closing)} /> : null}
            <SumRow label="Counter 1 / 2" value={[counter1 && 'Counter 1', counter2 && 'Counter 2'].filter(Boolean).join(', ') || '—'} />
            {f.remark ? <SumRow label="Remark" value={f.remark} /> : null}
            <SumRow label="Counter Slip" value={`${f.slipNo} · ${fmtDate(f.slipDate)}`} />
            <SumRow label="Slip amount" value={inr(Number(f.slipAmount))} tone={rule.passed ? 'emerald' : 'amber'} />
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
        title="CBR - For Physical Cash Summary"
        subtitle={site ? `ATM: ${site.atmId} • ${fmtDate(f.eodDate)}` : undefined}
        onClose={() => setCbrOpen(false)}
        footer={
          <MButton block icon={CheckCircle2} onClick={applyCbr}>
            Submit CBR Summary
          </MButton>
        }
      >
        <p className="text-[12px] text-slate-500">
          Type the number of notes. Tap a line to open it. The physical cash total also fills Declared cash.
        </p>
        {CBR_PARTICULARS.map((p) => (
          <DenomCard
            key={p.key}
            k={p.key}
            title={p.label}
            hint={p.info}
            details={cbrDraft.matrix}
            onChange={(k, i, v) => {
              const n = v === '' ? null : Math.max(0, Math.trunc(Number(v)) || 0)
              setCbrDraft((d) => ({
                ...d,
                matrix: { ...d.matrix, [k]: [0, 1, 2, 3].map((j) => (j === i ? n : (d.matrix[k]?.[j] ?? null))) },
              }))
            }}
          />
        ))}
        <MField label="Remarks">
          <MTextarea
            rows={2}
            maxLength={500}
            value={cbrDraft.remarks}
            onChange={(e) => {
              const remarks = e.target.value
              setCbrDraft((d) => ({ ...d, remarks }))
            }}
          />
        </MField>
        <MCard className="px-3.5 py-1">
          <SumRow strong label="Physical Cash" value={inr(physicalTotal)} />
          <SumRow label="Replenished" value={inr(rowTotal(cbrDraft.matrix, 'replenishment'))} />
          <SumRow label="Closing" value={inr(rowTotal(cbrDraft.matrix, 'closing'))} />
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
      </MSheet>
    </MScreen>
  )
}

/** One denomination of the "EOD Data" table: the seven amounts in ₹. */
function DataCard({
  denom,
  row,
  onChange,
}: {
  denom: number
  row: Partial<Record<EodDataCol, string>>
  onChange: (k: EodDataCol, v: string) => void
}) {
  const filled = EOD_DATA_COLS.filter((c) => !!row[c.key]).length
  const [open, setOpen] = useState(filled > 0)
  return (
    <MCard className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex min-h-13 w-full items-center gap-2.5 px-3.5 py-2.5 text-left active:bg-slate-50"
      >
        <span className="flex-1 text-[15px] font-bold text-slate-900">₹{denom}</span>
        <span className="text-[12px] text-slate-500">{filled ? `${filled} of ${EOD_DATA_COLS.length} filled` : 'Not filled'}</span>
        <ChevronDown size={18} className={cx('shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div className="grid grid-cols-2 items-end gap-3 border-t border-slate-100 p-3.5">
          {EOD_DATA_COLS.map((c) => (
            <MField key={c.key} label={`${c.label} (₹)`} htmlFor={`eod-${denom}-${c.key}`}>
              <MInput
                id={`eod-${denom}-${c.key}`}
                inputMode="decimal"
                placeholder="0"
                value={row[c.key] ?? ''}
                onChange={(e) => onChange(c.key, e.target.value)}
              />
            </MField>
          ))}
        </div>
      ) : null}
    </MCard>
  )
}
