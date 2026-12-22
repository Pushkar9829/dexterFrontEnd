// Cash loading fund: totals, deposit records (Finance › CLF register of the franchise's ATMs) and one record.
import { useMemo, useState } from 'react'
import { Banknote, PlusCircle, SearchX } from 'lucide-react'
import {
  MActionBar,
  MButton,
  MCard,
  MEmpty,
  MFacts,
  MList,
  MPill,
  MRow,
  MScreen,
  MSearch,
  MSection,
  MStat,
  toneOfStatus,
} from '@/mobile/ui'
import { rs, showDate, type AccountsData, type AccountsNav } from './shared'

export default function Clf({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const [q, setQ] = useState('')
  const recs = d.clfRecords
  const totalDeposited = recs.reduce((a, r) => a + r.depositAmount, 0)
  const totalRefunded = recs.reduce((a, r) => a + r.refundAmount, 0)
  const totalOutstanding = recs.reduce((a, r) => a + r.outstandingAmount, 0)
  const list = useMemo(() => {
    const w = q.trim().toLowerCase()
    const hit = w ? recs.filter((r) => `${r.clfReference} ${r.siteId} ${r.txnId}`.toLowerCase().includes(w)) : recs
    // Waiting for verification first
    return [...hit].sort((a, b) => Number(b.status === 'Pending Verification') - Number(a.status === 'Pending Verification'))
  }, [recs, q])

  return (
    <MScreen>
      <div className="grid grid-cols-3 gap-2">
        <MStat label="Deposited" value={<span className="text-[15px]">{rs(totalDeposited)}</span>} tone="brand" />
        <MStat label="Refunded" value={<span className="text-[15px] text-emerald-600">{rs(totalRefunded)}</span>} tone="emerald" />
        <MStat label="Outstanding" value={<span className="text-[15px] text-amber-600">{rs(totalOutstanding)}</span>} tone="amber" />
      </div>

      <MSection title={`CLF refund records · ${recs.length}`}>
        {recs.length > 10 ? (
          <div className="mb-2">
            <MSearch value={q} onChange={setQ} placeholder="Search CLF no., ATM or UTR" />
          </div>
        ) : null}
        {recs.length === 0 ? (
          <MCard>
            <MEmpty
              icon={Banknote}
              title="No CLF deposits yet"
              text="Deposits you make for your ATMs show here. Tap “Deposit CLF” after you transfer the money."
            />
          </MCard>
        ) : list.length === 0 ? (
          <MEmpty icon={SearchX} title={`Nothing matches “${q.trim()}”`} text="Try the CLF number, ATM ID or UTR." />
        ) : (
          <MList>
            {list.map((r) => (
              <MRow
                key={r.clfReference}
                icon={Banknote}
                tone="teal"
                title={`${r.siteId} · ${rs(r.depositAmount)}`}
                subtitle={`${r.clfReference} · UTR ${r.txnId} · ${showDate(r.depositDate)}`}
                right={<MPill>{r.status === 'Pending Verification' ? 'Pending' : 'Recorded'}</MPill>}
                onClick={() => nav.open('clf-item', r.clfReference)}
              />
            ))}
          </MList>
        )}
      </MSection>

      <MActionBar>
        <MButton block icon={PlusCircle} onClick={() => nav.open('clf-new')}>
          Deposit CLF
        </MButton>
      </MActionBar>
    </MScreen>
  )
}

export function ClfItemView({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const r = d.clfRecords.find((x) => x.clfReference === nav.id)
  if (!r)
    return (
      <MScreen>
        <MEmpty
          icon={SearchX}
          title="Record not found"
          text="It may have been removed. Go back to the CLF list."
          action={
            <MButton variant="secondary" onClick={nav.close}>
              Back to CLF
            </MButton>
          }
        />
      </MScreen>
    )
  return (
    <MScreen>
      <MCard className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900">{r.clfReference}</h2>
            <p className="font-mono text-[12px] text-slate-500">UTR / docket {r.txnId}</p>
          </div>
          <MPill tone={toneOfStatus(r.status)}>{r.status}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'ATM ID', value: r.siteId },
            { label: 'Deposit amount', value: rs(r.depositAmount) },
            { label: 'Refund amount', value: <span className="text-emerald-600">{rs(r.refundAmount)}</span> },
            { label: 'Outstanding', value: <span className="text-amber-600">{rs(r.outstandingAmount)}</span> },
            { label: 'Deposit date', value: r.depositDate },
            { label: 'Expected refund', value: r.expectedRefundDate || '—' },
          ]}
        />
      </MCard>
      <MButton block variant="secondary" onClick={nav.close}>
        Close
      </MButton>
    </MScreen>
  )
}
