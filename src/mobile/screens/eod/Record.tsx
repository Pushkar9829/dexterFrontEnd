// One CRM EOD request: where it is in the flow, what Dexter recorded, and the franchise's next action
// (re-submit slip · generate OTC · record vault opening · acknowledge cash), exactly as v1 EodCard.
import { useState } from 'react'
import { KeyRound, Lock, Plus, RotateCcw, Wallet } from 'lucide-react'
import {
  EOD_DATA_COLS,
  acknowledgeCashAsync,
  completeness,
  frUser,
  generateOtcAsync,
  ledgerOf,
  purposeOf,
  resubmitEodAsync,
  useEod,
  type EodRecord,
} from '@/data/eodStore'
import { FLOW_STEPS, nextActionOf, stepOf } from '@/modules/operations/eod/flow'
import { inr } from '@/modules/operations/eod/fmt'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MFacts,
  MField,
  MFilePick,
  MInput,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSheet,
  MTextarea,
  cx,
} from '@/mobile/ui'
import { apiEnabled } from '@/lib/api'
import { openFile } from '../accounts/gstApi'
import { AckBox, SumRow, signed, type Lang } from '../ops/parts'
import { needsMe } from '../ops/data'
import { stageTone } from './Lists'
import { useActionAccess } from '@/mobile/nav'
import { fmtDayTime } from '@/lib/format'

type Sheet = 'resubmit' | 'otc' | 'ack' | null

export function EodRecordView({ id, onOpening }: { id: string | null; onOpening: (id: string) => void }) {
  const { records } = useEod()
  const r = records.find((x) => x.id === id)
  const [sheet, setSheet] = useState<Sheet>(null)
  const toast = useToast()
  const can = useActionAccess()
  if (!r)
    return (
      <MScreen>
        <MEmpty title="EOD not found" text="Go back to the list and pick it again." />
      </MScreen>
    )
  const { current, failedAt } = stepOf(r)
  const canOpen = r.stage === 'OTC Generated' || (r.stage === 'Vault Opened' && r.type === 'Cash Audit')
  return (
    <MScreen>
      <MCard className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-slate-500">
              {r.id} · {purposeOf(r)}
            </p>
            <p className="mt-0.5 text-[18px] font-bold text-slate-900">{r.atmId}</p>
            <p className="text-[12px] text-slate-500">
              {fmtDate(r.eodDate)} · {r.funding}
            </p>
          </div>
          <MPill tone={stageTone(r.stage)}>{r.stage}</MPill>
        </div>
        <p
          className={cx(
            'mt-3 rounded-xl px-3 py-2 text-[13px] font-semibold',
            needsMe(r) ? 'bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-700',
          )}
        >
          Next: {nextActionOf(r)}
        </p>
      </MCard>

      {r.trail.returnReason ? (
        <MBanner tone="error" title={r.stage === 'Rejected' ? 'Rejected' : 'Returned'}>
          {r.trail.returnReason}
        </MBanner>
      ) : null}

      <MSection title="Progress">
        <MCard className="p-4">
          <ol className="space-y-2">
            {FLOW_STEPS.map((s, i) => {
              const done = i < current
              const bad = failedAt === i
              return (
                <li key={s} className="flex items-center gap-3 text-[13px]">
                  <span
                    className={cx(
                      'grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-bold',
                      bad
                        ? 'bg-rose-500 text-white'
                        : done
                          ? 'bg-emerald-500 text-white'
                          : i === current
                            ? 'bg-[#1453ca] text-white'
                            : 'bg-slate-100 text-slate-400',
                    )}
                  >
                    {i + 1}
                  </span>
                  <span
                    className={cx(
                      bad
                        ? 'font-semibold text-rose-700'
                        : i === current
                          ? 'font-semibold text-slate-900'
                          : done
                            ? 'text-slate-600'
                            : 'text-slate-400',
                    )}
                  >
                    {s}
                  </span>
                </li>
              )
            })}
          </ol>
        </MCard>
      </MSection>

      <MCard className="p-4">
        <MFacts
          items={[
            { label: 'ATM ID', value: r.atmId },
            { label: 'Purpose', value: purposeOf(r) },
            { label: 'Docket Number', value: r.docket?.no ?? 'Generated on verification' },
            { label: 'Franchise', value: r.franchiseName },
            { label: 'Mobile No.', value: r.mobileNo },
            { label: 'EOD Date', value: fmtDate(r.eodDate) },
            { label: 'Site Type', value: `${r.funding === 'Full Funding' ? 'FFM' : 'SF'} (${r.funding})` },
            { label: 'EOD category', value: r.category ?? '' },
            r.type === 'Cash Audit' && {
              label: 'Cash audit reason',
              value: `${r.auditReason ?? ''}${r.auditReasonOther ? `: ${r.auditReasonOther}` : ''}`,
            },
            { label: 'History ledger', value: ledgerOf(r.funding) },
            { label: 'Channel', value: r.channel },
            { label: 'Remark', value: r.remark },
          ]}
        />
      </MCard>

      {r.rule.skipped ? null : (
        <MSection title="Counter slip and ₹40,000 rule">
          <MCard className="p-4">
            <MFacts
              items={[
                { label: 'Slip no.', value: r.counterSlip.slipNo },
                { label: 'Slip date', value: fmtDate(r.counterSlip.slipDate) },
                { label: 'Slip amount', value: inr(r.counterSlip.amount) },
                { label: 'Declared cash', value: inr(r.declaredCash) },
                { label: 'Rule', value: r.rule.passed ? 'Passed' : 'Failed' },
                !r.rule.passed && {
                  label: 'Exception decision',
                  value: r.rule.decision ? `${r.rule.decision}${r.rule.remark ? `: ${r.rule.remark}` : ''}` : 'Pending',
                },
              ]}
            />
          </MCard>
        </MSection>
      )}

      <MSection title="CBR - For Physical Cash Summary">
        <MCard className="p-4 text-[13px] text-slate-700">
          <p className="font-semibold text-slate-900">
            {r.cbrRecord
              ? `Available & Attached · ${r.cbrRecord.recordId} (${r.cbrRecord.status})`
              : `No ${r.funding === 'Self Funding' ? 'cash loading' : 'CBR'} entry attached`}
          </p>
          {r.cbrSummary ? (
            <p className="mt-1">
              Physical: {inr(r.cbrSummary.physicalTotal)} · Replenished: {inr(r.cbrSummary.replenishTotal)} · Dispensed:{' '}
              {inr(r.cbrSummary.dispensedTotal)} · Closing: {inr(r.cbrSummary.closingTotal)}
              {r.cbrSummary.remarks ? ` · ${r.cbrSummary.remarks}` : ''}
            </p>
          ) : null}
        </MCard>
      </MSection>

      {r.eodData ? (
        <MSection title="EOD Data">
          <MCard className="px-3.5 py-1">
            {r.eodData.at ? <SumRow label="EOD Date & Time" value={fmtDayTime(r.eodData.at)} /> : null}
            {EOD_DATA_COLS.map((c) => (
              <SumRow
                key={c.key}
                label={
                  <>
                    {c.label}
                    <span className="block text-[11px] text-slate-400">
                      {r
                        .eodData!.rows.filter((x) => x[c.key])
                        .map((x) => `₹${x.denom}: ${inr(x[c.key])}`)
                        .join(' · ')}
                    </span>
                  </>
                }
                value={inr(r.eodData!.totals[c.key])}
              />
            ))}
          </MCard>
        </MSection>
      ) : null}

      <MSection title="Files">
        <MList>
          {[
            { label: 'Counter Slip', name: r.counterSlip.file, fileId: r.counterSlip.fileId },
            r.counterFile && { label: 'Counter 1', name: r.counterFile.name, fileId: r.counterFile.fileId },
            r.counter2File && { label: 'Counter 2', name: r.counter2File.name, fileId: r.counter2File.fileId },
          ].map((x) =>
            x ? (
              <MRow
                key={x.label}
                tone="sky"
                title={x.label}
                subtitle={x.name || '—'}
                onClick={
                  apiEnabled && x.fileId
                    ? () => void openFile(x.fileId!).catch((e: Error) => toast.error('Could not open the file', e.message))
                    : undefined
                }
              />
            ) : null,
          )}
        </MList>
      </MSection>

      {r.cash ? (
        <MSection title="Cash acknowledgement">
          <MCard className="p-4">
            <MFacts
              items={[
                { label: 'Mode', value: r.cash.mode },
                { label: 'Amount', value: inr(r.cash.amount) },
                { label: 'Acknowledged by', value: `${r.cash.by} · ${fmtDayTime(r.cash.at)}` },
                { label: 'Remarks', value: r.cash.remarks },
              ]}
            />
          </MCard>
        </MSection>
      ) : null}

      {r.otc ? (
        <MCard className="flex items-center gap-3 p-4">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#e8f2fc] text-[#1453ca]">
            <Lock size={19} />
          </span>
          <div className="min-w-0">
            <p className="font-mono text-[20px] font-bold tracking-wider text-slate-900">{r.otc.code}</p>
            <p className="text-[12px] text-slate-500">
              OTC by {r.otc.generatedBy}
              {r.otc.designation ? ` (${r.otc.designation})` : ''}
              {r.otc.mobile ? ` · ${r.otc.mobile}` : ''} · {fmtDayTime(r.otc.generatedAt)}
            </p>
          </div>
        </MCard>
      ) : null}

      {r.events.length ? (
        <MSection title={`Vault / bolt openings (${r.events.length})`}>
          <div className="space-y-2">
            {r.events.map((e) => (
              <MCard key={e.id} className="p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[14px] font-bold text-slate-900">
                    #{e.seq} · {e.boltOpenedAt}
                    {e.boltClosedAt ? ` – ${e.boltClosedAt}` : ''}
                  </p>
                  <MPill tone={e.verifiedBy ? 'emerald' : 'amber'}>{e.verifiedBy ? 'Verified' : 'Verification pending'}</MPill>
                </div>
                <p className="mt-1 text-[13px] text-slate-600">
                  Actual {inr(e.actualCash)} vs expected {inr(e.expectedCash)} →{' '}
                  <b className={e.difference < 0 ? 'text-rose-700' : e.difference > 0 ? 'text-amber-700' : 'text-emerald-700'}>
                    {signed(e.difference)} {e.diffType}
                  </b>
                </p>
                <p className="text-[12px] text-slate-500">
                  {fmtDate(e.at.slice(0, 10))}
                  {e.verifiedBy ? ` · verified by ${e.verifiedBy}` : ''}
                </p>
                <p className="text-[12px] text-slate-500">
                  Authorised by {e.authorizedBy} · cash counted by {e.countedBy}
                </p>
                {e.remarks ? <p className="text-[12px] text-slate-600">{e.remarks}</p> : null}
              </MCard>
            ))}
          </div>
        </MSection>
      ) : null}

      {/* RBAC: every franchise step (re-submit, OTC, opening, cash acknowledgement) = Submit on the EOD's type; legacy: always */}
      {(r.stage === 'Returned for Correction' || r.stage === 'Docket Generated' || canOpen || r.stage === 'Vault Opened') &&
      can(r.type === 'Cash Audit' ? 'ops.cash-audit-eod' : 'ops.routine-eod', 'Submit', true) ? (
        <MActionBar>
          {r.stage === 'Returned for Correction' ? (
            <MButton block icon={RotateCcw} onClick={() => setSheet('resubmit')}>
              Re-submit counter slip
            </MButton>
          ) : null}
          {r.stage === 'Docket Generated' ? (
            <MButton block icon={KeyRound} onClick={() => setSheet('otc')}>
              Generate OTC
            </MButton>
          ) : null}
          {canOpen ? (
            <MButton block variant={r.stage === 'Vault Opened' ? 'secondary' : 'primary'} icon={Plus} onClick={() => onOpening(r.id)}>
              {r.stage === 'Vault Opened' ? `Opening #${r.events.length + 1}` : 'Record vault opening'}
            </MButton>
          ) : null}
          {r.stage === 'Vault Opened' ? (
            <MButton block variant="success" icon={Wallet} onClick={() => setSheet('ack')}>
              Acknowledge cash
            </MButton>
          ) : null}
        </MActionBar>
      ) : null}

      <ResubmitSheet r={r} open={sheet === 'resubmit'} onClose={() => setSheet(null)} />
      <OtcSheet r={r} open={sheet === 'otc'} onClose={() => setSheet(null)} />
      <AckCashSheet r={r} open={sheet === 'ack'} onClose={() => setSheet(null)} />
    </MScreen>
  )
}

function ResubmitSheet({ r, open, onClose }: { r: EodRecord; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [re, setRe] = useState({ file: '', slipNo: r.counterSlip.slipNo, amount: String(r.counterSlip.amount) })
  const [raw, setRaw] = useState<File | null>(null)
  const [lang, setLang] = useState<Lang>('Hindi')
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (!re.file) return toast.error('Attach the corrected counter slip')
    setBusy(true)
    const e = await resubmitEodAsync(
      r.id,
      {
        file: { name: re.file, size: raw?.size ?? 200_000 },
        slipNo: re.slipNo,
        slipAmount: Number(re.amount),
        ackLang: lang,
        ackChecked: ack,
      },
      raw,
    )
    setBusy(false)
    if (e) return toast.error('Not re-submitted', e)
    toast.success('Re-submitted for verification')
    onClose()
  }
  return (
    <MSheet
      open={open}
      title="Re-submit counter slip"
      subtitle={`${r.id} · ${r.atmId}`}
      onClose={() => !busy && onClose()}
      footer={
        <MButton block loading={busy} onClick={() => void go()}>
          Re-submit
        </MButton>
      }
    >
      <MFilePick
        file={raw ? { name: raw.name, size: raw.size } : null}
        onPick={(x) => {
          setRaw(x)
          setRe((p) => ({ ...p, file: x.name }))
        }}
        onClear={() => {
          setRaw(null)
          setRe((p) => ({ ...p, file: '' }))
        }}
        accept=".jpg,.jpeg,.png,.pdf"
        label="Corrected counter slip"
      />
      <div className="grid grid-cols-2 gap-3">
        <MField label="Slip no." required>
          <MInput value={re.slipNo} onChange={(e) => setRe((p) => ({ ...p, slipNo: e.target.value }))} />
        </MField>
        <MField label="Slip amount (₹)" required>
          <MInput type="number" inputMode="numeric" value={re.amount} onChange={(e) => setRe((p) => ({ ...p, amount: e.target.value }))} />
        </MField>
      </div>
      <AckBox lang={lang} onLang={setLang} checked={ack} onChecked={setAck} />
    </MSheet>
  )
}

function OtcSheet({ r, open, onClose }: { r: EodRecord; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [otc, setOtc] = useState({ name: '', designation: '', mobile: '', purpose: 'Vault opening for EOD' })
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const res = await generateOtcAsync(r.otcLinkToken ?? '', otc)
    setBusy(false)
    if (res.error) return toast.error('OTC not generated', res.error)
    toast.success(`OTC ${res.code} generated`, `Linked to ${r.id}`)
    onClose()
  }
  return (
    <MSheet
      open={open}
      title="Generate OTC"
      subtitle={`Docket ${r.docket?.no ?? '—'}`}
      onClose={() => !busy && onClose()}
      footer={
        <MButton block icon={KeyRound} loading={busy} onClick={() => void go()}>
          Generate OTC
        </MButton>
      }
    >
      <MBanner tone="info">Authorized user only. The OTC is generated once, linked to this EOD and shown view-only.</MBanner>
      <MField label="Authorised user name" required>
        <MInput value={otc.name} onChange={(e) => setOtc((p) => ({ ...p, name: e.target.value }))} />
      </MField>
      <MField label="Designation" required>
        <MInput value={otc.designation} onChange={(e) => setOtc((p) => ({ ...p, designation: e.target.value }))} />
      </MField>
      <MField label="Registered mobile (10 digits)" required>
        <MInput
          inputMode="numeric"
          maxLength={10}
          value={otc.mobile}
          onChange={(e) => setOtc((p) => ({ ...p, mobile: e.target.value.replace(/\D/g, '') }))}
        />
      </MField>
      <MField label="Purpose" required>
        <MInput maxLength={200} value={otc.purpose} onChange={(e) => setOtc((p) => ({ ...p, purpose: e.target.value }))} />
      </MField>
    </MSheet>
  )
}

function AckCashSheet({ r, open, onClose }: { r: EodRecord; open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [cash, setCash] = useState('')
  const [remarks, setRemarks] = useState('')
  const [lang, setLang] = useState<Lang>('Hindi')
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const miss = completeness(r)
  const ff = r.funding === 'Full Funding'
  const go = async () => {
    setBusy(true)
    const e = await acknowledgeCashAsync(r.id, { amount: Number(cash), remarks, ackLang: lang, ackChecked: ack }, frUser(r.frId))
    setBusy(false)
    if (e) return toast.error('Not acknowledged', e)
    toast.success('Acknowledged', `${ledgerOf(r.funding)} updated`)
    onClose()
  }
  return (
    <MSheet
      open={open}
      title={`Cash ${ff ? 'replacement' : 'loading'} acknowledgement`}
      subtitle={`${r.id} · ${r.atmId}`}
      onClose={() => !busy && onClose()}
      footer={
        <MButton block variant="success" disabled={miss.length > 0} loading={busy} onClick={() => void go()}>
          Submit acknowledgement
        </MButton>
      }
    >
      {miss.length ? (
        <MBanner tone="warning" title="Waiting for">
          {miss.join(', ')}
        </MBanner>
      ) : null}
      <MField label={`${ff ? 'Replaced' : 'Loaded'} amount (₹)`} required>
        <MInput type="number" inputMode="numeric" value={cash} onChange={(e) => setCash(e.target.value)} />
      </MField>
      <MField label="Remarks">
        <MTextarea rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </MField>
      <AckBox lang={lang} onLang={setLang} checked={ack} onChecked={setAck} />
    </MSheet>
  )
}
