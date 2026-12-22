// GST invoices of the franchise's sites (Finance › GST): what to sign first, then the rest; "Raise a GST invoice"
// in API mode (franchisee session), exactly as v1.
import { useMemo, useState } from 'react'
import { Percent, PlusCircle } from 'lucide-react'
import { MActionBar, MButton, MCard, MEmpty, MList, MPill, MRow, MScreen, MSearch, MSection, MSegment, MStat } from '@/mobile/ui'
import { rs, type AccountsData, type AccountsNav, type GstStatus } from './shared'
import GstReadyPopup from './GstReadyPopup'

type F = 'all' | GstStatus
const RANK: Record<GstStatus, number> = { 'Action Required': 0, Submitted: 1, 'Verified & Approved': 2 }
export const gstTone = (s: GstStatus) => (s === 'Action Required' ? 'rose' : s === 'Submitted' ? 'amber' : 'emerald')

export default function Gst({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const recs = d.gstRecords
  const [f, setF] = useState<F>('all')
  const [q, setQ] = useState('')
  const n = (s: GstStatus) => recs.filter((r) => r.status === s).length
  const list = useMemo(() => {
    const w = q.trim().toLowerCase()
    return recs
      .filter((r) => (f === 'all' || r.status === f) && (!w || `${r.month} ${r.invoiceNo}`.toLowerCase().includes(w)))
      .sort((a, b) => RANK[a.status] - RANK[b.status])
  }, [recs, f, q])

  return (
    <MScreen>
      <GstReadyPopup d={d} nav={nav} />
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-[15px] font-bold text-slate-900">GST invoices & filing</h2>
        <MPill tone="brand" dot={false}>
          FY {recs[0]?.fYear ?? '2026-27'}
        </MPill>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <MStat
          label="To do"
          value={<span className="text-rose-600">{n('Action Required')}</span>}
          tone="rose"
          onClick={() => setF('Action Required')}
        />
        <MStat
          label="In review"
          value={<span className="text-amber-600">{n('Submitted')}</span>}
          tone="amber"
          onClick={() => setF('Submitted')}
        />
        <MStat
          label="Filed"
          value={<span className="text-emerald-600">{n('Verified & Approved')}</span>}
          tone="emerald"
          onClick={() => setF('Verified & Approved')}
        />
      </div>

      <MSection title={`Monthly invoices · ${recs.length}`}>
        <div className="mb-2 space-y-2">
          <MSegment<F>
            value={f}
            onChange={setF}
            options={[
              { value: 'all', label: 'All' },
              { value: 'Action Required', label: 'To do' },
              { value: 'Submitted', label: 'Review' },
              { value: 'Verified & Approved', label: 'Done' },
            ]}
          />
          {recs.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Search month, ATM or invoice no." /> : null}
        </div>
        {list.length === 0 ? (
          <MCard>
            <MEmpty
              icon={Percent}
              title={recs.length ? 'Nothing in this filter' : 'No GST invoices yet'}
              text={recs.length ? 'Pick “All” to see every invoice.' : 'Invoices raised for your sites show here every month.'}
            />
          </MCard>
        ) : (
          <MList>
            {list.map((m) => (
              <MRow
                key={m.id}
                icon={Percent}
                tone={gstTone(m.status)}
                title={m.month}
                subtitle={
                  m.status === 'Action Required'
                    ? `Upload signed copy & GSTR-2B · due ${m.dueDate}`
                    : m.status === 'Submitted'
                      ? `Under verification${m.submissionDate ? ` · ${m.submissionDate}` : ''}`
                      : `Inv ${m.invoiceNo} · verified & ITC mapped`
                }
                right={
                  <span className="flex flex-col items-end gap-1">
                    <span className="text-[13px] font-bold text-slate-900 tabular-nums">{rs(m.totalAmount)}</span>
                    <MPill tone={gstTone(m.status)}>
                      {m.status === 'Action Required' ? 'To do' : m.status === 'Submitted' ? 'In review' : 'Approved'}
                    </MPill>
                  </span>
                }
                onClick={() => nav.open('gst-month', m.id)}
              />
            ))}
          </MList>
        )}
      </MSection>

      {d.apiFin ? (
        <MActionBar>
          <MButton block icon={PlusCircle} onClick={() => nav.open('gst-new')}>
            Raise a GST invoice
          </MButton>
        </MActionBar>
      ) : null}
    </MScreen>
  )
}
