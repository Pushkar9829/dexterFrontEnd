// Cash loading fund: totals, deposit records (Finance › CLF register of the franchise's ATMs) and one record.
import { useMemo, useState } from 'react'
import { Banknote, PlusCircle, SearchX } from 'lucide-react'
import { MActionBar, MBanner, MButton, MCard, MEmpty, MFacts, MList, MPill, MRow, MScreen, MSearch, MSection, MStat } from '@/mobile/ui'
import { finTone, maskNo, rs, showDate, type AccountsData, type AccountsNav, type ClfItem } from './shared'

const isPending = (r: ClfItem) => /pending/i.test(r.status)

export default function Clf({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const [q, setQ] = useState('')
  const recs = d.clfRecords
  const sum = (f: (r: ClfItem) => boolean) => recs.filter(f).reduce((a, r) => a + r.depositAmount, 0)
  const list = useMemo(() => {
    const w = q.trim().toLowerCase()
    const hit = w ? recs.filter((r) => `${r.clfReference} ${r.atmId} ${r.txnId}`.toLowerCase().includes(w)) : recs
    // Waiting with Dexter first
    return [...hit].sort((a, b) => Number(isPending(b)) - Number(isPending(a)))
  }, [recs, q])

  return (
    <MScreen>
      <div className="grid grid-cols-3 gap-2">
        <MStat label="Deposited" value={<span className="text-[15px]">{rs(d.clfTotal)}</span>} tone="brand" />
        <MStat
          label="Approved"
          value={<span className="text-[15px] text-emerald-600">{rs(sum((r) => r.status === 'Approved'))}</span>}
          tone="emerald"
        />
        <MStat label="Pending" value={<span className="text-[15px] text-amber-600">{rs(sum(isPending))}</span>} tone="amber" />
      </div>

      <MSection title={`CLF records · ${recs.length}`}>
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
                title={`${r.atmId} · ${rs(r.depositAmount)}`}
                subtitle={`${r.clfReference} · UTR ${r.txnId} · ${showDate(r.depositDate)}`}
                right={<MPill tone={finTone(r.status)}>{r.status}</MPill>}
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
      {r.status === 'Rejected' ? (
        <MBanner tone="error" title="Rejected">
          {r.rejectReason || 'No reason was given.'}
        </MBanner>
      ) : null}
      <MCard className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900">{r.clfReference}</h2>
            <p className="font-mono text-[12px] text-slate-500">UTR {r.txnId}</p>
          </div>
          <MPill tone={finTone(r.status)}>{r.status}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'ATM ID', value: r.atmId },
            { label: 'Transaction date', value: showDate(r.depositDate) },
            { label: 'CLF count', value: r.clfCount },
            { label: 'CLF amount', value: rs(r.depositAmount) },
            { label: 'Payment type', value: r.paymentType },
            { label: 'Transfer time', value: r.transferTime },
            { label: 'Settlement bank', value: r.settlementBank },
            { label: 'HPY code', value: r.hpyCode },
            { label: 'HPY account number', value: r.hpyAccount },
            { label: 'Sender name', value: r.senderName },
            { label: 'Sender contact', value: r.senderContact },
            { label: 'Sender account number', value: <span className="font-mono">{maskNo(r.senderAccountNumber)}</span> },
            { label: 'Sender IFSC', value: r.senderIfsc },
            !!r.returnDate && { label: 'Return date', value: showDate(r.returnDate) },
            !!r.returnUtr && { label: 'Return UTR', value: <span className="font-mono">{r.returnUtr}</span> },
          ]}
        />
      </MCard>
      <MButton block variant="secondary" onClick={nav.close}>
        Close
      </MButton>
    </MScreen>
  )
}
