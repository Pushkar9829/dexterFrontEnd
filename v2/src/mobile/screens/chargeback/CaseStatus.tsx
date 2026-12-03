// A charge-back the franchise has already answered: where it stands, what was sent, and its history.
import { cbStage, cbStatus, type ChargeBackDisputeRecord } from '@/data/chargeBackDisputes'
import { fmtDt, rupees } from '@/pages/operations/recon2/util'
import { MBanner, MFacts, MPill, MScreen, toneOfStatus } from '../../ui'
import { MBlock, MTimeline } from '../complaints/parts'
import { fmtDate } from '@/pages/mobile/data/mobileSession'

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
              { label: 'ATM', value: r.atmId },
              { label: 'RRN', value: r.rrn },
              { label: 'Transaction', value: `${fmtDate(r.txnDate)} ${r.txnTime}` },
              { label: 'Disputed amount', value: rupees(r.disputeAmount) },
              { label: 'Reason', value: r.reason },
              { label: 'Card', value: r.cardNumber || '—' },
            ]}
          />
        </div>
      </MBlock>

      {r.closure ? (
        <MBanner tone={/won|withdrawn/i.test(r.closure.outcome) ? 'success' : 'warning'} title={`Outcome: ${r.closure.outcome}`}>
          {r.closure.note || `Closed ${fmtDt(r.closure.at)}`}
        </MBanner>
      ) : r.report?.submittedAt ? (
        <MBanner tone="info">
          Response sent to {r.source} on {fmtDt(r.report.submittedAt)}.
        </MBanner>
      ) : (
        <MBanner tone="info">CRM Operations is checking your evidence. Nothing more is needed from you now.</MBanner>
      )}

      {r.evidence ? (
        <MBlock title="Your evidence">
          <MFacts
            items={[
              { label: 'Transaction', value: r.evidence.txnConfirmation },
              { label: 'Sent on', value: fmtDt(r.evidence.submittedAt) },
              { label: 'Files', value: r.evidence.files.length ? r.evidence.files.map((f) => f.name).join(', ') : 'None' },
              r.evidenceCheck ? { label: 'CRM check', value: `${r.evidenceCheck.result} vs ${r.evidenceCheck.against}` } : null,
            ]}
          />
          {r.evidence.eodDetails ? <p className="mt-3 text-[13px] whitespace-pre-line text-slate-700">{r.evidence.eodDetails}</p> : null}
        </MBlock>
      ) : null}

      <MBlock title="History">
        <MTimeline items={[...r.history].reverse().map((h, i) => ({ key: `${h.at}-${i}`, title: h.text, meta: h.by, at: fmtDt(h.at), tone: toneOfStatus(h.text) === 'slate' ? 'brand' : toneOfStatus(h.text) }))} />
      </MBlock>
    </MScreen>
  )
}
