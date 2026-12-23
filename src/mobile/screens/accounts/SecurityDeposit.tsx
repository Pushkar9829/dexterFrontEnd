// Security deposits (Finance › Security Deposit register): status per ATM, history, and "Add a deposit".
import { useState } from 'react'
import { PlusCircle, ShieldCheck } from 'lucide-react'
import { MActionBar, MBanner, MButton, MCard, MEmpty, MFacts, MList, MPill, MRow, MScreen, MSection, MSheet } from '@/mobile/ui'
import { finLabel, finTone, maskNo, num, rs, showDate, type AccountsData, type AccountsNav } from './shared'

type Sd = AccountsData['sdMine'][number]
/** The record's own status (Pending at Finance / Pending at Admin / Approved / Rejected); demo records keep the SD status. */
const statusOf = (x: Sd) => (x.recordStatus ? finLabel(x.recordStatus) : x.status)

export default function SecurityDeposit({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const [sel, setSel] = useState<Sd | null>(null)
  const hist = [...d.sdMine].sort((a, b) => Number(/pending/i.test(statusOf(b))) - Number(/pending/i.test(statusOf(a))))
  return (
    <MScreen>
      <MSection title="Your ATMs">
        <MList>
          {d.sites.map((s) => {
            const rec = d.sdMine.find((x) => x.atmId === s.atmId)
            const st = rec && statusOf(rec)
            return (
              <MRow
                key={s.atmId}
                icon={ShieldCheck}
                tone="violet"
                title={s.atmId}
                subtitle={
                  s.sd?.required ? (
                    <>
                      {s.location}
                      <br />
                      {s.sd.plan ? `${s.sd.plan} plan · ` : ''}Required {rs(s.sd.required / 100)} · Received {rs(s.sd.received / 100)} ·
                      Pending {rs((s.sd.pending ?? 0) / 100)}
                    </>
                  ) : (
                    s.location
                  )
                }
                right={st ? <MPill tone={finTone(st)}>{st}</MPill> : <MPill tone="slate">No deposit</MPill>}
              />
            )
          })}
        </MList>
      </MSection>
      <MSection title={`Deposit history · ${hist.length}`}>
        {hist.length ? (
          <MList>
            {hist.map((x, i) => (
              <MRow
                key={`${x.id}-${i}`}
                title={`${x.atmId} · ${rs(num(x.amount))}`}
                subtitle={`TXN ${x.txnNumber || '—'} · ${showDate(x.transactionDate || x.paymentDate)}`}
                right={<MPill tone={finTone(statusOf(x))}>{statusOf(x)}</MPill>}
                onClick={() => setSel(x)}
              />
            ))}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={ShieldCheck}
              title="No security deposits recorded"
              text="After you pay the deposit, add it here with the TXN number so Finance can verify it."
            />
          </MCard>
        )}
      </MSection>
      <MActionBar>
        <MButton block icon={PlusCircle} disabled={!d.sites.length} onClick={() => nav.open('sd-new')}>
          Add a deposit
        </MButton>
      </MActionBar>
      <MSheet
        open={!!sel}
        title={sel ? `${sel.atmId} · ${rs(num(sel.amount))}` : ''}
        subtitle={sel?.id}
        onClose={() => setSel(null)}
        footer={
          <MButton block variant="secondary" onClick={() => setSel(null)}>
            Close
          </MButton>
        }
      >
        {sel && statusOf(sel) === 'Rejected' ? (
          <MBanner tone="error" title="Rejected">
            {sel.rejectReason || sel.verifierRemarks || 'No reason was given.'}
          </MBanner>
        ) : null}
        {sel ? (
          <MFacts
            items={[
              { label: 'Status', value: <MPill tone={finTone(statusOf(sel))}>{statusOf(sel)}</MPill> },
              { label: 'Receipt no.', value: sel.receiptNo },
              { label: 'Type', value: sel.depositCategory },
              { label: 'Amount (₹)', value: rs(num(sel.amount)) },
              { label: 'Payment Type', value: sel.paymentType },
              { label: 'TXN Number', value: <span className="font-mono">{sel.txnNumber || '—'}</span> },
              { label: 'Transaction Date', value: showDate(sel.transactionDate || sel.paymentDate) },
              { label: 'Payment Transfer Time', value: sel.transferTime.slice(0, 5) },
              sel.payeeCategory ? { label: 'Vendor category', value: sel.payeeCategory } : null,
              sel.payeeBank ? { label: 'Vendor bank', value: sel.payeeBank } : null,
              { label: 'FR Bank Name', value: sel.frBankName },
              { label: 'Account Holder Name', value: sel.accountHolder },
              { label: 'FR Account Number', value: <span className="font-mono">{maskNo(sel.frAccount)}</span> },
              { label: 'FR IFSC', value: <span className="font-mono">{sel.frIfsc || '—'}</span> },
              { label: 'FR Branch', value: sel.branchName },
            ]}
          />
        ) : null}
      </MSheet>
    </MScreen>
  )
}
