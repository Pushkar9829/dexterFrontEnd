// One failed-transaction dispute: status, what was raised, and its history through CRM / Admin / bank.
import type { FailedTxnDisputeRecord } from '@/data/failedTxnDisputes'
import { fmtDt, rupees } from '@/pages/operations/recon2/util'
import { fmtDate } from '@/pages/mobile/data/mobileSession'
import { MBanner, MFacts, MPill, MScreen, type Tone } from '../../ui'
import { MBlock, MTimeline } from '../complaints/parts'

/** Same colours as v1: done = emerald, rejected = rose, returned = amber, anything else in progress = sky. */
export const ftdTone = (s: string): Tone => (s === 'Closed' || s === 'Resolved' ? 'emerald' : s === 'Rejected' ? 'rose' : s === 'Returned for Correction' ? 'amber' : 'sky')

export function DisputeRecord({ r }: { r: FailedTxnDisputeRecord }) {
  return (
    <MScreen>
      <MBlock>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[18px] font-bold text-slate-900">{r.id}</p>
            <p className="mt-0.5 text-[13px] text-slate-500">Raised {fmtDt(r.createdAt)}</p>
          </div>
          <MPill tone={ftdTone(r.status)}>{r.status}</MPill>
        </div>
        <p className="mt-3 text-[22px] font-bold text-slate-900 tabular-nums">{rupees(r.amount)}</p>
        <p className="text-[13px] text-slate-500">
          {r.txnType} · {r.atmId}
        </p>
      </MBlock>

      {r.trail.returnReason && r.status === 'Returned for Correction' ? (
        <MBanner tone="warning" title="Returned for correction">
          {r.trail.returnReason}. CRM will correct it with you.
        </MBanner>
      ) : null}
      {r.resolution ? (
        <MBanner tone="success" title={r.resolution.outcome}>
          {r.resolution.note || `Resolved ${fmtDt(r.resolution.at)}`}
        </MBanner>
      ) : null}

      <MBlock title="Transaction">
        <MFacts
          items={[
            { label: 'Date', value: `${fmtDate(r.txnDate)}${r.txnTime ? ` ${r.txnTime}` : ''}` },
            { label: 'RRN', value: r.rrn },
            { label: 'Txn ID', value: r.txnId },
            { label: 'UTR', value: r.utr },
            { label: 'Site', value: r.siteId },
            { label: 'Funding', value: r.fundingModel },
          ]}
        />
      </MBlock>
      <MBlock title="Customer">
        <MFacts
          items={[
            { label: 'Name', value: r.customerName },
            { label: 'Mobile', value: r.customerMobile },
            { label: 'Bank', value: r.bankName },
            { label: 'Card / UPI', value: r.cardDetails },
            { label: 'Slip', value: r.txnSlipName ?? 'None' },
          ]}
        />
        {r.remarks ? <p className="mt-3 text-[13px] whitespace-pre-line text-slate-700">{r.remarks}</p> : null}
      </MBlock>

      <MBlock title="History">
        <MTimeline items={[...r.history].reverse().map((h, i) => ({ key: `${h.at}-${i}`, title: h.text, meta: h.by, at: fmtDt(h.at), tone: ftdTone(r.status) }))} />
      </MBlock>
    </MScreen>
  )
}
