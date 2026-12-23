// A charge-back the franchise has already answered: where it stands, what was sent, and its history.
import { cbStage, cbStatus, type ChargeBackDisputeRecord } from '@/data/chargeBackDisputes'
import { rupees } from '@/modules/operations/recon/util'
import { MBanner, MFacts, MPill, MScreen, toneOfStatus } from '@/mobile/ui'
import { MBlock, MTimeline } from '../complaints/parts'
import { fmtDate } from '@/mobile/data/mobileSession'
import { fmtDayTime } from '@/lib/format'

/** Mail dates: ISO from the date picker; older cases hold typed text, shown as it is. */
const mailDay = (v?: string) => (!v ? '—' : /^\d{4}-\d\d-\d\d$/.test(v) ? fmtDate(v) : v)

export function CaseStatus({ r, now }: { r: ChargeBackDisputeRecord; now: number }) {
  const status = cbStatus(r, now)
  return (
    <MScreen>
      <MBlock>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[18px] font-bold text-slate-900">{r.id}</p>
            <p className="mt-0.5 text-[13px] text-slate-500">
              {r.source} · stage {cbStage(r)}
            </p>
          </div>
          <MPill>{status}</MPill>
        </div>
        <div className="mt-3">
          <MFacts
            items={[
              { label: 'ATM ID', value: r.atmId },
              { label: 'Funding Type', value: r.fundingModel },
              r.caseRef ? { label: 'MSP reference No', value: r.caseRef } : null,
              r.natureOfIncident ? { label: 'Nature of Incident', value: r.natureOfIncident } : null,
              { label: 'Card No', value: r.cardNumber || '—' },
              { label: 'RRN Number', value: r.rrn },
              { label: 'TXN Date', value: fmtDate(r.txnDate) },
              { label: 'TXN Time', value: r.txnTime || '—' },
              { label: 'TXN Amt (₹)', value: rupees(r.txnAmount) },
              r.adjustedAmount !== undefined ? { label: 'Adjusted Amt (₹)', value: rupees(r.adjustedAmount) } : null,
              { label: 'Dispute Amt (₹)', value: rupees(r.disputeAmount) },
              { label: 'Error Description', value: r.reason },
            ]}
          />
        </div>
      </MBlock>

      {r.closure ? (
        <MBanner tone={/won|withdrawn/i.test(r.closure.outcome) ? 'success' : 'warning'} title={`Outcome: ${r.closure.outcome}`}>
          {r.closure.note || `Closed ${fmtDayTime(r.closure.at)}`}
        </MBanner>
      ) : r.report?.submittedAt ? (
        <MBanner tone="info">
          Response sent to {r.source} on {fmtDayTime(r.report.submittedAt)}.
        </MBanner>
      ) : (
        <MBanner tone="info">CRM Operations is checking your evidence. Nothing more is needed from you now.</MBanner>
      )}

      {r.evidence ? (
        <MBlock title="Your evidence">
          <MFacts
            items={[
              { label: 'Transaction confirmation', value: r.evidence.txnConfirmation },
              { label: 'Submitted', value: fmtDayTime(r.evidence.submittedAt) },
              { label: 'Files', value: r.evidence.files.length ? r.evidence.files.map((f) => f.name).join(', ') : 'None' },
              r.evidenceCheck ? { label: 'CRM check', value: `${r.evidenceCheck.result} vs ${r.evidenceCheck.against}` } : null,
            ]}
          />
          <p className="mt-3 text-[11px] font-medium text-slate-500">EOD details</p>
          <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-700">{r.evidence.eodDetails || '—'}</p>
          <p className="mt-3 text-[11px] font-medium text-slate-500">Remarks</p>
          <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-700">{r.evidence.remarks || '—'}</p>
        </MBlock>
      ) : null}

      {r.hitachiEmailDate || r.emailResponseDate || r.frRemark || r.wlaoRemark ? (
        <MBlock title="Communication & Remarks">
          <MFacts
            items={[
              { label: 'WLAO Remark', value: r.wlaoRemark || '—' },
              { label: 'Email Received Date', value: mailDay(r.hitachiEmailDate) },
              { label: 'Email Response Date', value: mailDay(r.emailResponseDate) },
              { label: 'FR Remark', value: r.frRemark || '—' },
            ]}
          />
        </MBlock>
      ) : null}

      <MBlock title="History">
        <MTimeline
          items={[...r.history].reverse().map((h, i) => ({
            key: `${h.at}-${i}`,
            title: h.text,
            meta: h.by,
            at: fmtDayTime(h.at),
            tone: toneOfStatus(h.text) === 'slate' ? 'brand' : toneOfStatus(h.text),
          }))}
        />
      </MBlock>
    </MScreen>
  )
}
