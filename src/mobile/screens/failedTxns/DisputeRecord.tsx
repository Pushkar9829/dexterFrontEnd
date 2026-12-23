// One failed-transaction dispute: status, what was raised, and its history through CRM / Admin / bank.
import type { FailedTxnDisputeRecord } from '@/data/failedTxnDisputes'
import { rupees } from '@/modules/operations/recon/util'
import { fmtDate } from '@/mobile/data/mobileSession'
import { MBanner, MFacts, MPill, MScreen, type Tone } from '@/mobile/ui'
import { MBlock, MTimeline } from '../complaints/parts'
import { fmtDayTime } from '@/lib/format'

/** Same colours as v1: done = emerald, rejected = rose, returned = amber, anything else in progress = sky. */
export const ftdTone = (s: string): Tone =>
  s === 'Closed' || s === 'Resolved' ? 'emerald' : s === 'Rejected' ? 'rose' : s === 'Returned for Correction' ? 'amber' : 'sky'

export function DisputeRecord({ r }: { r: FailedTxnDisputeRecord }) {
  return (
    <MScreen>
      <MBlock>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[18px] font-bold text-slate-900">{r.id}</p>
            <p className="mt-0.5 text-[13px] text-slate-500">Raised {fmtDayTime(r.createdAt)}</p>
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
          {r.resolution.note || `Resolved ${fmtDayTime(r.resolution.at)}`}
        </MBanner>
      ) : null}

      <MBlock title="Transaction">
        <MFacts
          items={[
            { label: 'TXN Date & Time', value: `${fmtDate(r.txnDate)}${r.txnTime ? ` ${r.txnTime}` : ''}` },
            { label: 'TXN ID', value: r.txnId },
            { label: 'UTR', value: r.utr },
            { label: 'Site ID', value: r.siteId },
            { label: 'Funding Type', value: r.fundingModel },
            { label: 'Machine Type', value: r.machineType },
            { label: 'TXN Type', value: r.txnType },
          ]}
        />
      </MBlock>
      <MBlock title="Customer">
        <MFacts
          items={[
            { label: 'Name', value: r.customerName },
            { label: 'Mobile', value: r.customerMobile },
            { label: 'Account No', value: r.accountNo },
            { label: 'Bank Name', value: r.bankName },
            { label: 'IFSC Code', value: r.ifscCode },
            { label: 'Card Details', value: r.cardDetails },
            { label: 'Branch', value: r.branch },
            { label: 'RRN', value: r.rrn },
            { label: 'Amount (₹)', value: rupees(r.amount) },
            { label: 'TXN Slip', value: r.txnSlipName ?? 'None' },
          ]}
        />
        <p className="mt-3 text-[11px] font-medium text-slate-500">Remarks</p>
        <p className="mt-0.5 text-[13px] whitespace-pre-line text-slate-700">{r.remarks || '—'}</p>
      </MBlock>

      <MBlock title="Communication & Remark">
        <MFacts
          items={[
            { label: 'Ticket Number', value: r.id },
            { label: 'Status', value: r.status },
          ]}
        />
      </MBlock>

      <MBlock title="History">
        <MTimeline
          items={[...r.history]
            .reverse()
            .map((h, i) => ({ key: `${h.at}-${i}`, title: h.text, meta: h.by, at: fmtDayTime(h.at), tone: ftdTone(r.status) }))}
        />
      </MBlock>
    </MScreen>
  )
}
