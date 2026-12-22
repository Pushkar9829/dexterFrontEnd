// The one audit panel for records that keep an audit trail (postal, failed transactions, charge-backs).
import type { AuditTrail } from '@/data/workflow'
import { Icon } from '@/ds/icons'
import { fmtDayTime } from '@/lib/format'
import { MiniTable } from '@/modules/operations/shared'

/** Who created, submitted, checked and approved a record, every changed value, and every file added or replaced. */
export function AuditPanel({ trail }: { trail: AuditTrail }) {
  const row = (k: string, v?: string, at?: string) => (
    <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5 text-body last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right text-ink">{v ? `${v}${at ? ` · ${fmtDayTime(at)}` : ''}` : '—'}</span>
    </div>
  )
  return (
    <div className="space-y-4">
      <div>
        {row('Created', trail.createdBy, trail.createdAt)}
        {row('Submitted', trail.submittedBy, trail.submittedAt)}
        {row('Verified', trail.verifiedBy, trail.verifiedAt)}
        {row('Approved', trail.approvedBy, trail.approvedAt)}
        {row('Returned / rejected', trail.returnedBy ? `${trail.returnedBy} — ${trail.returnReason ?? ''}` : undefined)}
      </div>
      {trail.modifications.length ? (
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="border-b border-line bg-sunken px-4 py-1.5 text-label font-semibold text-ink">
            Modifications (old → new, reason)
          </div>
          <MiniTable
            heads={['When / by', 'Field', 'Old', 'New', 'Reason']}
            empty=""
            rows={trail.modifications.map((m) => [
              <span className="whitespace-nowrap">
                {fmtDayTime(m.at)} · {m.by}
              </span>,
              m.field,
              <span className="text-danger-700 line-through">{m.oldValue || '—'}</span>,
              <span className="text-success-700">{m.newValue || '—'}</span>,
              m.reason,
            ])}
          />
        </div>
      ) : null}
      {trail.documents.length ? (
        <div>
          <div className="mb-1 text-label font-semibold text-ink">Document upload / replacement history</div>
          <ul className="space-y-1 text-label">
            {trail.documents.map((d, i) => (
              <li key={`${d.at}-${d.name}-${i}`} className="flex items-center gap-1.5">
                <Icon name="file" size={12} className="text-muted" />
                <span className="font-medium">{d.action}</span> {d.name}{' '}
                <span className="text-muted">
                  · {fmtDayTime(d.at)} · {d.by}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
