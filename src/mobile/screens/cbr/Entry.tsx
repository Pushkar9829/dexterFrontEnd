// Guided CBR / Cash Loading entry: 1 ATM & date → 2 indent / account → 3 cash counts → 4 slips → 5 review & submit.
import { useState } from 'react'
import { ArrowRight, Box, HandCoins, Layers, Save, Send, Trash2 } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { ACK_VERSION } from '@/data/workflow'
import { fmtDate } from '@/mobile/data/mobileSession'
import { MActionBar, MBanner, MButton, MCard, MField, MInput, MScreen, MSection, MSegment, MSheet, inr } from '@/mobile/ui'
import { AckBox, Steps, SumRow, signed, type Lang } from '../ops/parts'
import { useCashSites, useStep } from '../ops/data'
import { DenomCard, MoneyField } from './Fields'
import { Remark, Slips } from './Slips'
import { useCbrForm, type CbrForm } from './form'
import { useActionAccess } from '@/mobile/nav'

const STEPS = ['ATM & date', 'Indent', 'Cash counts', 'Slips', 'Review']

/** Why a step can't be passed yet (same messages as v1's submit checks). */
function blockOf(f: CbrForm, step: number): string | null {
  if (step === 0 && !f.route.ok) return f.route.error
  if (step === 2 && f.totalLoading <= 0) return 'Enter the loading denominations before submitting.'
  if (step === 3 && !f.counter01Slip && !f.counter02Slip) return 'Attach at least one counter slip.'
  return null
}

export function CbrEntry() {
  const f = useCbrForm()
  const toast = useToast()
  const sites = useCashSites()
  const { step: asked, next, exit } = useStep(STEPS.length)
  // A step can only be shown when every step before it is complete (e.g. after a reload).
  let step = 0
  while (step < asked && !blockOf(f, step)) step++
  const block = blockOf(f, step)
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
    if (r.ok) toast.info(`Draft ${r.id} saved`)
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
      <Steps steps={STEPS.map((s, i) => (i === 1 && f.mode === 'wla' ? 'Account' : s))} current={step} />

      {step === 0 ? (
        <>
          <MField label="ATM ID" required hint="Pick your ATM or type its ID.">
            <MInput
              value={f.atmId}
              list="v2-cbr-atms"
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
          <MField label="Date" required>
            <MInput type="date" value={f.txnDate} onChange={(e) => f.setTxnDate(e.target.value)} />
          </MField>
          {f.mappedMode ? (
            <MField label="Form" hint="Set by the site's funding category in Site Master">
              <div className="flex h-12 items-center rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-[15px] font-semibold text-slate-900">
                {f.mappedMode === 'axis' ? 'Axis Indent form' : 'WLA Account form'}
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
                    { value: 'axis', label: 'Axis indent' },
                    { value: 'wla', label: 'WLA account' },
                  ]}
                />
              </MField>
            </>
          )}
          {f.route.ok ? (
            <MBanner tone="success" title={`Saved as ${f.route.kind === 'CBR' ? 'CBR (Cash Replacement)' : 'Cash Loading'}`}>
              {f.route.snap.franchiseName} · {f.route.snap.atmLocation} · {f.route.snap.bank} — {f.route.snap.fundingModel}
            </MBanner>
          ) : (
            <MBanner tone="error">{f.route.error}</MBanner>
          )}
        </>
      ) : null}

      {step === 1 && f.mode === 'axis' ? (
        <>
          <MSection title="ICICI SR / Axis indent status">
            <MCard className="space-y-3 p-3.5">
              <MoneyField label="HPY given indent" value={f.hpyGivenIndent} onChange={f.setHpyGivenIndent} />
              <MoneyField
                label="Revised indent"
                value={f.revisedIndent}
                onChange={f.setRevisedIndent}
                hint="Leave blank if the indent was not revised."
              />
              <MoneyField
                label="Withdrawal Axis indent fund"
                value={f.withdrawalFund}
                onChange={f.setWithdrawalFund}
                hint="Filled from the notes below; you can correct it."
              />
            </MCard>
          </MSection>
          <DenomCard
            title="Withdrawal by denomination"
            counts={f.axisDenomCounts}
            onChange={f.setAxisCount}
            totalLabel="Total"
            total={f.axisWithdrawalDenoms}
            tone="sky"
          />
        </>
      ) : null}

      {step === 1 && f.mode === 'wla' ? (
        <>
          <MSection title="White label account status">
            <MCard className="space-y-3 p-3.5">
              <MoneyField label="Last day account balance" value={f.lastDayBalance} onChange={f.setLastDayBalance} />
              <MoneyField label="HPY given fund" value={f.hpyGivenFund} onChange={f.setHpyGivenFund} />
            </MCard>
          </MSection>
          <DenomCard
            title="Today's withdrawal fund"
            counts={f.wlaWithdrawalCounts}
            onChange={f.setWlaCount}
            totalLabel="Total today withdrawal"
            total={f.totalWlaWithdrawal}
            tone="sky"
          />
          <MCard className="px-3.5 py-1">
            <SumRow label="Last day balance" value={inr(Number(f.lastDayBalance || 0))} />
            <SumRow label="+ HPY given fund" value={inr(Number(f.hpyGivenFund || 0))} />
            <SumRow label="− Today withdrawal" value={inr(f.totalWlaWithdrawal)} />
            <SumRow
              strong
              label="Today account closing balance"
              value={inr(f.todayClosingBalance)}
              tone={f.todayClosingBalance < 0 ? 'rose' : 'emerald'}
            />
          </MCard>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <DenomCard
            title="Reject bin"
            hint="Reconciliation"
            icon={Trash2}
            tone="rose"
            counts={f.rejectCounts}
            onChange={f.setRejectCount}
            totalLabel="Total reject bin"
            total={f.totalReject}
          />
          <DenomCard
            title="Cassette"
            hint="Dispenser load"
            icon={Box}
            tone="indigo"
            counts={f.cassetteCounts}
            onChange={f.setCassetteCount}
            totalLabel="Total cassette"
            total={f.totalCassette}
          />
          <DenomCard
            title="Total loading cash"
            hint="This is the amount saved on the record"
            icon={Layers}
            tone="teal"
            counts={f.loadingCounts}
            onChange={f.setLoadingCount}
            totalLabel="Total loading cash"
            total={f.totalLoading}
          />
          <DenomCard
            title="Cash in hand"
            hint="Physical custody"
            icon={HandCoins}
            tone="amber"
            counts={f.handCounts}
            onChange={f.setHandCount}
            totalLabel="Total cash in hand"
            total={f.totalHand}
          />
        </>
      ) : null}

      {step === 3 ? (
        <>
          <MBanner tone="info">Attach the Counter 01 and Counter 02 slips (at least one is needed).</MBanner>
          <Slips c1={f.counter01Slip} c2={f.counter02Slip} onC1={f.setCounter01Slip} onC2={f.setCounter02Slip} />
          <Remark value={f.remark} onChange={f.setRemark} />
        </>
      ) : null}

      {step === 4 ? <Review f={f} /> : null}

      {block && step > 0 ? <MBanner tone="warning">{block}</MBanner> : null}

      <MActionBar>
        {canDraft ? (
          <MButton
            variant="secondary"
            icon={Save}
            loading={busy === 'draft'}
            disabled={!f.route.ok || busy === 'submit'}
            onClick={() => void saveDraft()}
          >
            Draft
          </MButton>
        ) : null}
        {step < STEPS.length - 1 ? (
          <MButton block icon={ArrowRight} disabled={!!block} onClick={next}>
            Next: {STEPS[step + 1] === 'Indent' && f.mode === 'wla' ? 'Account' : STEPS[step + 1]}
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
        subtitle={f.route.ok ? `${f.route.kind} · ${f.atmId} · ${inr(f.totalLoading)} · ${ACK_VERSION}` : undefined}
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
  const slips =
    f.counter01Slip && f.counter02Slip
      ? 'Both attached (C01 + C02)'
      : f.counter01Slip
        ? 'Counter 01 attached'
        : f.counter02Slip
          ? 'Counter 02 attached'
          : 'None'
  const checks = [
    { label: 'Cassette − loading cash', d: f.totalCassette - f.totalLoading },
    { label: 'Loading cash − withdrawal', d: f.totalLoading - f.cashWithdrawal },
    ...(f.mode === 'axis' && f.cashWithdrawal !== f.axisWithdrawalDenoms
      ? [{ label: 'Withdrawal − its notes', d: f.cashWithdrawal - f.axisWithdrawalDenoms }]
      : []),
  ]
  return (
    <>
      <MSection title="Will be saved">
        <MCard className="px-3.5 py-1">
          <SumRow label="Register" value={f.route.ok ? f.route.kind : '—'} />
          <SumRow label="ATM · date" value={`${f.atmId} · ${fmtDate(f.txnDate)}`} />
          <SumRow label="Form" value={f.mode === 'axis' ? 'Axis indent' : 'WLA account'} />
          <SumRow label="Daily indent" value={inr(f.dailyIndent)} />
          <SumRow label="Cash withdrawal" value={inr(f.cashWithdrawal)} />
          {f.route.ok && f.route.kind === 'Cash Loading' && f.mode === 'wla' ? (
            <SumRow label="Opening balance" value={inr(Number(f.lastDayBalance || 0))} />
          ) : null}
          {f.mode === 'wla' ? (
            <SumRow
              label="Account closing balance"
              value={inr(f.todayClosingBalance)}
              tone={f.todayClosingBalance < 0 ? 'rose' : undefined}
            />
          ) : null}
          <SumRow label="Counter slips" value={slips} tone={slips === 'None' ? 'rose' : 'emerald'} />
          <SumRow strong label="Total loading cash" value={inr(f.totalLoading)} />
        </MCard>
      </MSection>
      <MSection title="Cash counts">
        <MCard className="px-3.5 py-1">
          <SumRow label="Reject bin" value={inr(f.totalReject)} />
          <SumRow label="Cassette" value={inr(f.totalCassette)} />
          <SumRow label="Loading cash" value={inr(f.totalLoading)} />
          <SumRow label="Cash in hand" value={inr(f.totalHand)} />
        </MCard>
      </MSection>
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
      {f.remark ? (
        <MSection title="Remark">
          <MCard className="p-3.5 text-[14px] text-slate-700">{f.remark}</MCard>
        </MSection>
      ) : null}
    </>
  )
}
