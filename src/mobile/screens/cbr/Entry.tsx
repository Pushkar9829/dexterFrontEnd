// Guided CBR / Cash Loading entry: 1 ATM & date → 2 indent / account → 3 cash counts → 4 slips → 5 review & submit.
// Field names, order and options follow the CRM form (modules/operations/cash/CashForm).
import { useEffect, useState } from 'react'
import { ArrowRight, Save, Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { ACK_VERSION } from '@/data/workflow'
import type { CashRecord } from '@/data/cbr'
import {
  BOX_TYPES,
  CRA_OPTIONS,
  fetchCashExtras,
  particularsOf,
  rowTotalOrNull,
  timeLabelOf,
  type CashExtras,
} from '@/modules/operations/cash/extras'
import { fmtDate } from '@/mobile/data/mobileSession'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MField,
  MInput,
  MList,
  MRow,
  MScreen,
  MSection,
  MSegment,
  MSelect,
  MSheet,
  MSkeleton,
  inr,
} from '@/mobile/ui'
import { apiEnabled } from '@/lib/api'
import { todayIso } from '@/lib/format'
import { AckBox, Steps, SumRow, signed, type Lang } from '../ops/parts'
import { useCashSites, useStep } from '../ops/data'
import { DenomCard, MoneyField } from './Fields'
import { Remark, Slips } from './Slips'
import { loadKeyOf, useCbrForm, type CbrForm } from './form'
import { useActionAccess } from '@/mobile/nav'

const STEPS = ['ATM & date', 'Indent', 'Cash counts', 'Slips', 'Review']
const boxLabel = (wla: boolean) => BOX_TYPES[wla ? 1 : 0].label

/** Correct a Draft / Returned record: its stored form details are read first, then the same form opens filled in. */
export function CbrEdit({ rec }: { rec: CashRecord }) {
  const [x, setX] = useState<CashExtras | undefined | null>(null)
  const [tries, setTries] = useState(0)
  useEffect(() => {
    let live = true
    void fetchCashExtras(rec.kind, rec.id).then((v) => live && setX(v))
    return () => {
      live = false
    }
  }, [rec.kind, rec.id, tries])
  if (x === null)
    return (
      <MScreen>
        <MSkeleton />
      </MScreen>
    )
  // Never open the form without the stored details: saving it would clear them.
  if (!x && apiEnabled)
    return (
      <MScreen>
        <MEmpty
          title="Could not load the saved entry"
          text="Check your connection and try again."
          action={
            <MButton
              onClick={() => {
                setX(null)
                setTries((n) => n + 1)
              }}
            >
              Try again
            </MButton>
          }
        />
      </MScreen>
    )
  return <CbrEntry edit={{ rec, extras: x }} />
}

export function CbrEntry({ edit }: { edit?: { rec: CashRecord; extras?: CashExtras } }) {
  const f = useCbrForm(edit)
  const toast = useToast()
  const sites = useCashSites()
  const { step: asked, next, exit } = useStep(STEPS.length)
  // A step can only be shown when every step before it is complete (e.g. after a reload).
  let step = 0
  while (step < asked && !f.problem(step)) step++
  const block = f.problem(step)
  const [ackOpen, setAckOpen] = useState(false)
  const [lang, setLang] = useState<Lang>('English')
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null)
  // RBAC: the ATM's register decides the key (CBR / Cash Loading); Draft = Create, Submit = Submit. Legacy: always shown.
  const can = useActionAccess()
  const regKey =
    f.route.ok && f.route.kind === 'Cash Loading' ? 'ops.cash-loading' : f.route.ok ? 'ops.cbr' : ['ops.cbr', 'ops.cash-loading']
  const canDraft = can(regKey, 'Create', true)
  const canSubmit = can(regKey, 'Submit', true)

  const saveDraft = async () => {
    setBusy('draft')
    const r = await f.saveDraft()
    setBusy(null)
    if (r.ok) toast.info(f.returned ? `${r.id} saved. Submit it when it is ready.` : `Draft ${r.id} saved`)
    else toast.error('Could not save the draft', r.error)
  }
  const openAck = () => {
    const e = f.submitError()
    if (e) return toast.error('Not ready to submit', e)
    setAgree(false)
    setAckOpen(true)
  }
  const confirm = async () => {
    setBusy('submit')
    const r = await f.submit(lang)
    setBusy(null)
    if (!r.ok) return toast.error('Not submitted', r.error)
    setAckOpen(false)
    toast.success(
      `${r.kind} submitted`,
      `${r.id} for ${f.atmId} is now Pending Verification by the CRM Executive (acknowledged in ${lang}, ${ACK_VERSION}).`,
    )
    exit()
  }

  return (
    <MScreen>
      <Steps steps={STEPS.map((s, i) => (i === 1 && f.isWla ? 'Account' : s))} current={step} />

      {f.returned ? (
        <MBanner tone="error" title="Returned for correction">
          {f.returned}
        </MBanner>
      ) : null}

      {step === 0 ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <MField label={f.kind === 'CBR' ? 'CBR Date' : 'Loading Date'} required>
              <MInput type="date" max={todayIso()} value={f.f.date} onChange={(e) => f.set('date')(e.target.value)} />
            </MField>
            <MField label={timeLabelOf(f.kind)} required>
              <MInput type="time" value={f.f.time} onChange={(e) => f.set('time')(e.target.value)} />
            </MField>
          </div>
          <MField label="CRA / MF Name">
            <MSelect value={f.f.craName} onChange={(e) => f.set('craName')(e.target.value)}>
              <option value="">Select CRA / MF Name</option>
              {[...CRA_OPTIONS, ...(f.f.craName && !CRA_OPTIONS.includes(f.f.craName) ? [f.f.craName] : [])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </MSelect>
          </MField>
          <MField
            label="ATM ID"
            required
            hint={f.editing ? 'The ATM cannot change after the entry is created.' : 'Pick your ATM or type its ID.'}
          >
            <MInput
              value={f.atmId}
              list="v2-cbr-atms"
              disabled={f.editing}
              onChange={(e) => f.setAtmId(e.target.value)}
              placeholder="Search ATM ID"
              autoComplete="off"
            />
            <datalist id="v2-cbr-atms">
              {sites.map((s) => (
                <option key={s.siteId} value={s.atmId}>
                  {s.siteType === 'FFM' ? 'Full Funding' : 'Self Funding'} · {s.location}
                </option>
              ))}
            </datalist>
          </MField>
          {f.route.ok ? (
            <MBanner tone="success" title={`Saved as ${f.route.kind === 'CBR' ? 'CBR (Cash Replacement)' : 'Cash Loading'}`}>
              {f.route.snap.franchiseName} · {f.route.snap.atmLocation} · {f.route.snap.bank} — {f.route.snap.fundingModel}
            </MBanner>
          ) : (
            <MBanner tone="error">{f.route.error}</MBanner>
          )}
          {f.mappedMode ? (
            <MField label="Form" hint="Set by the site's funding category in Site Master">
              <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-semibold text-slate-900">
                {boxLabel(f.isWla)}
              </div>
            </MField>
          ) : (
            <>
              <MBanner tone="warning" title="Funding category not mapped">
                This site is not yet mapped to Axis Indent or WLA Account in Site Master. Pick the form for today and ask your CRM to map
                the site.
              </MBanner>
              <MField label="Form">
                <MSegment
                  value={f.mode}
                  onChange={f.setMode}
                  options={[
                    { value: 'axis', label: boxLabel(false) },
                    { value: 'wla', label: boxLabel(true) },
                  ]}
                />
              </MField>
            </>
          )}
          <div className="grid grid-cols-2 items-end gap-3">
            <MField label="Last Day TXN Count">
              <MInput
                inputMode="numeric"
                value={f.f.lastDayTxnCount}
                onChange={(e) => f.set('lastDayTxnCount')(e.target.value.replace(/\D/g, '').slice(0, 7))}
              />
            </MField>
            <MoneyField label="Last Day TXN Amount (₹)" value={f.f.lastDayTxnAmount} onChange={f.set('lastDayTxnAmount')} />
          </div>
        </>
      ) : null}

      {step === 1 ? (
        <MCard className="space-y-3 p-3.5">
          {f.isWla ? (
            <>
              <MoneyField
                label="Opening Balance (₹)"
                value={f.f.openingBalance}
                onChange={f.setOpeningBalance}
                hint={
                  f.openingFrom
                    ? `Previous closing balance (${fmtDate(f.openingFrom)})`
                    : 'Filled from the previous closing balance if there is one.'
                }
              />
              <MoneyField label="Given Settlement (₹)" value={f.f.givenSettlement} onChange={f.set('givenSettlement')} />
            </>
          ) : (
            <>
              <MoneyField label="Issued Indent (₹)" value={f.f.issuedIndent} onChange={f.set('issuedIndent')} />
              <MField label="Revised Indent" hint="From the day's transaction data (Transactions › Enter daily TXN)">
                <MInput readOnly disabled value={f.revisedIndent == null ? '—' : inr(f.revisedIndent)} />
              </MField>
            </>
          )}
          <MField label="Withdrawal Indent">
            <MInput maxLength={60} value={f.f.withdrawalIndent} onChange={(e) => f.set('withdrawalIndent')(e.target.value)} />
          </MField>
          <MoneyField label="Cash withdrawal (₹)" value={f.f.cashWithdrawal} onChange={f.set('cashWithdrawal')} />
          {f.isWla ? (
            <MoneyField
              label="Closing Balance (₹)"
              value={f.closingBalance}
              onChange={f.setClosingBalance}
              hint="Opening + given settlement − withdrawal; next day's opening balance. You can correct it."
            />
          ) : null}
        </MCard>
      ) : null}

      {step === 2 ? (
        <>
          <MoneyField
            label="Loaded Amount (₹)"
            required
            value={f.f.amount}
            onChange={f.set('amount')}
            hint={`Fills from ${f.kind === 'Cash Loading' ? 'Cash Loading' : 'Cash Replenishment'} below.`}
          />
          <MSection title="Cash & Transaction Details">
            <div className="space-y-2.5">
              {particularsOf(f.kind).map((p) => (
                <DenomCard
                  key={p.key}
                  k={p.key}
                  title={p.label}
                  hint={p.info}
                  required={p.key === loadKeyOf(f.kind)}
                  details={f.details}
                  onChange={f.setCount}
                />
              ))}
            </div>
          </MSection>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <Remark value={f.f.remark} onChange={f.set('remark')} />
          <MBanner tone="info">Attach the Counter 01 and Counter 02 slips (at least one is needed, up to 5 MB each).</MBanner>
          {f.docs.length ? (
            <MList>
              {f.docs.map((d) => (
                <MRow
                  key={d.id}
                  tone="emerald"
                  title={d.name}
                  subtitle="Already attached"
                  right={
                    <MButton size="md" variant="ghost" onClick={() => f.removeDoc(d.id)}>
                      Remove
                    </MButton>
                  }
                />
              ))}
            </MList>
          ) : null}
          <Slips c1={f.counter01Slip} c2={f.counter02Slip} onC1={f.setCounter01Slip} onC2={f.setCounter02Slip} />
        </>
      ) : null}

      {step === 4 ? <Review f={f} /> : null}

      {block && (step > 0 || f.route.ok) ? <MBanner tone="warning">{block}</MBanner> : null}

      <MActionBar>
        {canDraft ? (
          <MButton
            variant="secondary"
            icon={Save}
            loading={busy === 'draft'}
            disabled={!f.route.ok || busy === 'submit'}
            onClick={() => void saveDraft()}
          >
            Save
          </MButton>
        ) : null}
        {step < STEPS.length - 1 ? (
          <MButton block icon={ArrowRight} disabled={!!block} onClick={next}>
            Next: {STEPS[step + 1] === 'Indent' && f.isWla ? 'Account' : STEPS[step + 1]}
          </MButton>
        ) : canSubmit ? (
          <MButton block icon={Send} onClick={openAck}>
            Submit
          </MButton>
        ) : (
          <MBanner tone="info">Saving as a draft only: submitting is not in your permissions.</MBanner>
        )}
      </MActionBar>

      <MSheet
        open={ackOpen && f.route.ok && canSubmit}
        title="Acknowledgement / पावती"
        subtitle={f.route.ok ? `${f.route.kind} · ${f.atmId} · ${inr(Number(f.f.amount || 0))} · ${ACK_VERSION}` : undefined}
        onClose={() => busy !== 'submit' && setAckOpen(false)}
        footer={
          <>
            <MButton variant="secondary" block disabled={busy === 'submit'} onClick={() => setAckOpen(false)}>
              Cancel
            </MButton>
            <MButton block disabled={!agree} loading={busy === 'submit'} onClick={() => void confirm()}>
              Confirm & submit
            </MButton>
          </>
        }
      >
        <AckBox lang={lang} onLang={setLang} checked={agree} onChecked={setAgree} />
        <p className="text-[13px] text-slate-500">
          After submitting, the record goes to the CRM Executive for verification and can no longer be changed here.
        </p>
      </MSheet>
    </MScreen>
  )
}

/** Step 5: everything that will be saved, plus the cross-checks (colour = matches / differs). */
function Review({ f }: { f: CbrForm }) {
  const v = f.f
  const money = (x: string) => (x === '' ? '—' : inr(Number(x)))
  const slips = f.docs.length + (f.counter01Slip ? 1 : 0) + (f.counter02Slip ? 1 : 0)
  const amount = Number(v.amount || 0)
  const cassettes = rowTotalOrNull(f.details, 'cassettes')
  const checks = [
    ...(cassettes == null ? [] : [{ label: 'Cash in Cassettes − Loaded Amount', d: cassettes - amount }]),
    { label: 'Loaded Amount − Cash withdrawal', d: amount - Number(v.cashWithdrawal || 0) },
  ]
  const filled = particularsOf(f.kind).filter((p) => rowTotalOrNull(f.details, p.key) != null)
  return (
    <>
      <MSection title="Will be saved">
        <MCard className="px-3.5 py-1">
          <SumRow label="Register" value={f.route.ok ? f.route.kind : '—'} />
          <SumRow label={f.kind === 'CBR' ? 'CBR Date' : 'Loading Date'} value={fmtDate(v.date)} />
          <SumRow label={timeLabelOf(f.kind)} value={v.time} />
          <SumRow label="CRA / MF Name" value={v.craName || '—'} />
          <SumRow label="ATM ID" value={f.atmId} />
          <SumRow label="Form" value={boxLabel(f.isWla)} />
          <SumRow label="Last Day TXN Count" value={v.lastDayTxnCount || '—'} />
          <SumRow label="Last Day TXN Amount" value={money(v.lastDayTxnAmount)} />
          {f.isWla ? (
            <>
              <SumRow label="Opening Balance" value={money(v.openingBalance)} />
              <SumRow label="Given Settlement" value={money(v.givenSettlement)} />
            </>
          ) : (
            <SumRow label="Issued Indent" value={money(v.issuedIndent)} />
          )}
          <SumRow label="Withdrawal Indent" value={v.withdrawalIndent || '—'} />
          <SumRow label="Cash withdrawal" value={money(v.cashWithdrawal)} />
          {f.isWla ? <SumRow label="Closing Balance" value={money(f.closingBalance)} /> : null}
          <SumRow label="Counter slips" value={slips ? `${slips} attached` : 'None'} tone={slips ? 'emerald' : 'rose'} />
          <SumRow strong label="Loaded Amount" value={inr(amount)} />
        </MCard>
      </MSection>
      {filled.length ? (
        <MSection title="Cash & Transaction Details">
          <MCard className="px-3.5 py-1">
            {filled.map((p) => (
              <SumRow key={p.key} label={p.label} value={inr(f.totalOf(p.key))} />
            ))}
          </MCard>
        </MSection>
      ) : null}
      <MSection title="Differences to check">
        <MCard className="px-3.5 py-1">
          {checks.map((c) => (
            <SumRow key={c.label} label={c.label} value={c.d === 0 ? 'Matches' : signed(c.d)} tone={c.d === 0 ? 'emerald' : 'amber'} />
          ))}
        </MCard>
        <p className="mt-1.5 px-0.5 text-[12px] text-slate-500">
          For your check only; differences do not stop the submission. Go back a step to correct a count.
        </p>
      </MSection>
      {v.remark ? (
        <MSection title="Remarks">
          <MCard className="p-3.5 text-[14px] text-slate-700">{v.remark}</MCard>
        </MSection>
      ) : null}
    </>
  )
}
