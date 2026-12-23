// Franchise response to one charge-back: transaction confirmation, EOD details and evidence files, with the 24 h clock.
import { useRef, useState } from 'react'
import { Bell, Clock, FileText, Film, Receipt, Send, X } from 'lucide-react'
import { apiEnabled, uploadFile } from '@/lib/api'
import {
  EVIDENCE_KINDS,
  NATURES_OF_INCIDENT,
  SF_NATURE_OF_INCIDENT,
  TXN_CONFIRMATIONS,
  submitCbEvidence,
  submitCbEvidenceAsync,
  type CbCommunication,
  type ChargeBackDisputeRecord,
  type EvidenceKind,
} from '@/data/chargeBackDisputes'
import { fmtLeft, rupees } from '@/modules/operations/recon/util'
import { MActionBar, MBanner, MButton, MConfirm, MFacts, MField, MInput, MScreen, MSelect, MTextarea, cx } from '@/mobile/ui'
import { MBlock } from '../complaints/parts'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useMasterOptions } from '@/lib/masters'
import { fmtDayTime, todayIso } from '@/lib/format'

type Picked = { key: string; name: string; size: number; kind: EvidenceKind; file?: File }
const KIND_ICON: Record<EvidenceKind, typeof FileText> = {
  'Transaction confirmation': Receipt,
  'EOD details': FileText,
  'Video evidence': Film,
  Document: FileText,
}
const KIND_ACCEPT: Record<EvidenceKind, string> = {
  'Transaction confirmation': 'image/*,.pdf',
  'EOD details': 'image/*,.pdf,.xlsx,.csv',
  'Video evidence': 'video/*',
  Document: 'image/*,.pdf',
}

/** One tile per evidence kind; each can take several files. */
function KindPick({ kind, count, onAdd }: { kind: EvidenceKind; count: number; onAdd: (fs: File[]) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const I = KIND_ICON[kind]
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={KIND_ACCEPT[kind]}
        className="hidden"
        onChange={(e) => (onAdd(Array.from(e.target.files ?? [])), (e.target.value = ''))}
      />
      <button
        type="button"
        onClick={() => ref.current?.click()}
        className={cx(
          'flex min-h-[84px] flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed px-2 py-3 text-center text-[12px] font-semibold',
          count ? 'border-emerald-400 bg-emerald-50 text-emerald-700' : 'border-slate-300 bg-white text-slate-700 active:bg-slate-50',
        )}
      >
        <I size={20} />
        {kind}
        {count ? (
          <span className="text-[11px]">{count} added</span>
        ) : (
          <span className="text-[11px] font-normal text-slate-500">Tap to add</span>
        )}
      </button>
    </>
  )
}

/** Mail dates typed as dd-mm-yyyy before the date picker existed. */
const isoDay = (v?: string) => (v ?? '').trim().replace(/^(\d\d)[-/.](\d\d)[-/.](\d{4})$/, '$3-$2-$1')

export function EvidenceForm({ r, now, onDone }: { r: ChargeBackDisputeRecord; now: number; onDone: () => void }) {
  const [confirmTxn, setConfirmTxn] = useState('')
  const [eod, setEod] = useState('')
  const [remarks, setRemarks] = useState('')
  const ffm = r.fundingModel === 'Full Funding'
  // v1 extras: Nature of Incident (FFM only), Adjusted Amt (₹) and "Communication & Remarks"
  const [nature, setNature] = useState(r.natureOfIncident && r.natureOfIncident !== SF_NATURE_OF_INCIDENT ? r.natureOfIncident : '')
  // admin-editable masters (cbNatureOfIncident without the SF-only value, cbTxnConfirmations); consts = offline fallback
  const natures = useMasterOptions('cbNatureOfIncident', { current: nature || undefined, fallback: NATURES_OF_INCIDENT }).options.filter(
    (o) => o.value !== SF_NATURE_OF_INCIDENT,
  )
  const txnConfirmations = useMasterOptions('cbTxnConfirmations', { fallback: TXN_CONFIRMATIONS }).options
  const [adjusted, setAdjusted] = useState(r.adjustedAmount !== undefined ? String(r.adjustedAmount) : '0')
  const [hitachiEmailDate, setHitachiEmailDate] = useState(isoDay(r.hitachiEmailDate))
  const [emailResponseDate, setEmailResponseDate] = useState(isoDay(r.emailResponseDate))
  const [frRemark, setFrRemark] = useState(r.frRemark ?? '')
  const [wlaoRemark, setWlaoRemark] = useState(r.wlaoRemark ?? '')
  const comms = (): CbCommunication => ({
    natureOfIncident: ffm ? nature : SF_NATURE_OF_INCIDENT,
    adjustedAmount: Number(adjusted) || 0,
    hitachiEmailDate: hitachiEmailDate.trim(),
    emailResponseDate: emailResponseDate.trim(),
    frRemark: frRemark.trim(),
    wlaoRemark: wlaoRemark.trim(),
  })
  const [files, setFiles] = useState<Picked[]>([])
  const [error, setError] = useState('')
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const left = new Date(r.dueAt).getTime() - now
  const reminders = r.reminders.filter((x) => x.audience === 'Franchise')

  // Same rules as the data layer, checked before any file is uploaded.
  const precheck = () => {
    if (ffm && !nature) return 'Select the Nature of Incident'
    if (!/^\d*(\.\d{0,2})?$/.test(adjusted.trim())) return 'Adjusted Amt must be a number'
    if ((Number(adjusted) || 0) > r.txnAmount) return 'Adjusted Amt cannot exceed the TXN Amt'
    if (!confirmTxn) return 'Confirm the transaction status'
    if (eod.trim().length < 2) return 'EOD details are required'
    if (!files.some((f) => f.kind === 'Transaction confirmation' || f.kind === 'EOD details'))
      return 'Upload at least the transaction confirmation or EOD proof'
    return ''
  }
  const submit = async () => {
    setError('')
    if (apiEnabled) {
      // API mode: upload each file (POST /files), then send the file ids with the evidence.
      setBusy(true)
      try {
        const up = await Promise.all(
          files.map(async (f) => ({
            name: f.name,
            size: f.size,
            kind: f.kind,
            fileId: f.file
              ? (await uploadFile(f.file, { purpose: 'chargeback-evidence', entity: 'ChargeBack', ref: r.id })).fileId
              : undefined,
          })),
        )
        const res = await submitCbEvidenceAsync(
          r.id,
          { txnConfirmation: confirmTxn, eodDetails: eod, remarks, files: up, comms: comms() },
          r.franchiseName,
        )
        if (!res.ok) setError(res.error)
        else onDone()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Upload failed')
      } finally {
        setBusy(false)
        setAsk(false)
      }
      return
    }
    const res = submitCbEvidence(r.id, { txnConfirmation: confirmTxn, eodDetails: eod, remarks, files, comms: comms() }, r.franchiseName)
    setAsk(false)
    if (!res.ok) return setError(res.error)
    onDone()
  }

  return (
    <MScreen>
      <section
        className={cx(
          'rounded-2xl p-4 text-white shadow-md',
          left < 0 ? 'bg-rose-600' : left < 4 * 3600_000 ? 'bg-amber-500' : 'bg-[#1453ca]',
        )}
      >
        <p className="flex items-center gap-2 text-[16px] font-bold tabular-nums">
          <Clock size={18} /> {fmtLeft(left)}
        </p>
        <p className="mt-1 text-[13px] text-white/90">
          Respond within 24 h of the {r.source} notice ({fmtDayTime(r.receivedAt)}).
        </p>
      </section>

      <MBlock title={r.id}>
        <MFacts
          items={[
            { label: 'ATM ID', value: r.atmId },
            { label: 'Funding Type', value: r.fundingModel },
            r.caseRef ? { label: 'MSP reference No', value: r.caseRef } : null,
            { label: 'Card No', value: r.cardNumber || '—' },
            { label: 'RRN Number', value: r.rrn },
            { label: 'TXN Date', value: fmtDate(r.txnDate) },
            { label: 'TXN Time', value: r.txnTime || '—' },
            { label: 'TXN Amt (₹)', value: rupees(r.txnAmount) },
            { label: 'Dispute Amt (₹)', value: rupees(r.disputeAmount) },
          ]}
        />
        <p className="mt-3 text-[13px] text-slate-700">
          <span className="text-slate-500">Error Description: </span>
          {r.reason}
        </p>
        <p className="mt-2 flex items-center gap-1.5 text-[12px] text-slate-500">
          <Bell size={13} /> {reminders.length} reminder{reminders.length === 1 ? '' : 's'} received
          {reminders.length ? ` · last ${fmtDayTime(reminders[reminders.length - 1].loggedAt)}` : ''}
        </p>
      </MBlock>

      {r.priorEvidence.length > 0 ? (
        <MBanner tone="warning" title="CRM asked for more evidence">
          {r.priorEvidence[r.priorEvidence.length - 1].returnedReason}
        </MBanner>
      ) : null}

      <MBlock title="Your response">
        <div className="space-y-4">
          {ffm ? (
            <MField label="Nature of Incident" required htmlFor="cb-nature">
              <MSelect id="cb-nature" value={nature} onChange={(e) => setNature(e.target.value)}>
                <option value="">Select</option>
                {natures.map((n) => (
                  <option key={n.value} value={n.value}>
                    {n.label}
                  </option>
                ))}
              </MSelect>
            </MField>
          ) : null}
          <MField label="Adjusted Amt (₹)" htmlFor="cb-adjusted">
            <MInput
              id="cb-adjusted"
              inputMode="decimal"
              value={adjusted}
              onChange={(e) => setAdjusted(e.target.value.replace(/[^\d.]/g, ''))}
            />
          </MField>
          <MField label="Transaction confirmation" required htmlFor="cb-confirm">
            <MSelect id="cb-confirm" value={confirmTxn} onChange={(e) => setConfirmTxn(e.target.value)}>
              <option value="">Select</option>
              {txnConfirmations.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </MSelect>
          </MField>
          <MField label="EOD details" required htmlFor="cb-eod">
            <MTextarea
              id="cb-eod"
              rows={3}
              maxLength={2000}
              value={eod}
              onChange={(e) => setEod(e.target.value)}
              placeholder="EOD counters, cash in cassettes, overage / shortage on the txn date…"
            />
          </MField>
          <MField label="Evidence files" required hint="At least the transaction confirmation or EOD proof.">
            <div className="grid grid-cols-2 gap-2">
              {EVIDENCE_KINDS.map((k) => (
                <KindPick
                  key={k}
                  kind={k}
                  count={files.filter((f) => f.kind === k).length}
                  onAdd={(fs) =>
                    setFiles((xs) => [
                      ...xs,
                      ...fs.map((x, i) => ({ key: `${k}-${x.name}-${Date.now()}-${i}`, name: x.name, size: x.size, kind: k, file: x })),
                    ])
                  }
                />
              ))}
            </div>
          </MField>
          {files.length ? (
            <ul className="space-y-1.5">
              {files.map((f) => (
                <li key={f.key} className="flex items-center gap-2 rounded-xl bg-slate-50 py-1 pr-1 pl-3 text-[13px]">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-800">{f.name}</span>
                    <span className="text-[11px] text-slate-500">{f.kind}</span>
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setFiles((xs) => xs.filter((x) => x.key !== f.key))}
                    className="grid h-10 w-10 place-items-center rounded-lg text-slate-500 active:bg-slate-200"
                  >
                    <X size={17} />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </MBlock>

      <MBlock title="Communication & Remarks">
        <div className="space-y-4">
          <MField label="WLAO Remark" htmlFor="cb-wlao-remark">
            <MInput id="cb-wlao-remark" maxLength={500} value={wlaoRemark} onChange={(e) => setWlaoRemark(e.target.value)} />
          </MField>
          <div className="grid grid-cols-2 gap-3">
            <MField label="Email Received Date" htmlFor="cb-hitachi">
              <MInput
                id="cb-hitachi"
                type="date"
                max={todayIso()}
                value={hitachiEmailDate}
                onChange={(e) => setHitachiEmailDate(e.target.value)}
              />
            </MField>
            <MField label="Email Response Date" htmlFor="cb-email-resp">
              <MInput
                id="cb-email-resp"
                type="date"
                max={todayIso()}
                value={emailResponseDate}
                onChange={(e) => setEmailResponseDate(e.target.value)}
              />
            </MField>
          </div>
          <MField label="FR Remark" htmlFor="cb-fr-remark">
            <MInput id="cb-fr-remark" maxLength={500} value={frRemark} onChange={(e) => setFrRemark(e.target.value)} />
          </MField>
          <MField label="Remarks" htmlFor="cb-remarks" hint={`${remarks.length} / 500`}>
            <MTextarea id="cb-remarks" rows={2} maxLength={500} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
          </MField>
        </div>
      </MBlock>

      {error ? <MBanner tone="error">{error}</MBanner> : null}

      <MActionBar>
        <MButton
          block
          icon={Send}
          loading={busy}
          onClick={() => {
            const e = precheck()
            setError(e)
            if (!e) setAsk(true)
          }}
        >
          Submit response & evidence
        </MButton>
      </MActionBar>
      <MConfirm
        open={ask}
        title="Send your response?"
        text={`${files.length} file${files.length === 1 ? '' : 's'} and your EOD details go to CRM Operations for ${r.id}. You can't change them after sending.`}
        confirmLabel="Send response"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}
