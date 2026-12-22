// Security deposits (Finance › Security Deposit register): status per ATM, history, and "Add a deposit".
import { PlusCircle, ShieldCheck } from 'lucide-react'
import { fmtDate } from '@/mobile/data/mobileSession'
import { MActionBar, MButton, MCard, MEmpty, MList, MPill, MRow, MScreen, MSection } from '@/mobile/ui'
import { num, rs, type AccountsData, type AccountsNav } from './shared'

export default function SecurityDeposit({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const hist = [...d.sdMine].sort((a, b) => Number(/pending/i.test(b.status)) - Number(/pending/i.test(a.status)))
  return (
    <MScreen>
      <MSection title="Your ATMs">
        <MList>
          {d.sites.map((s) => {
            const st = d.sdMine.find((x) => x.atmId === s.atmId)?.status
            return (
              <MRow
                key={s.atmId}
                icon={ShieldCheck}
                tone="violet"
                title={s.atmId}
                subtitle={s.location}
                right={st ? <MPill>{st}</MPill> : <MPill tone="slate">No deposit</MPill>}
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
                subtitle={`UTR ${x.txnNumber || '—'} · ${fmtDate(x.paymentDate)}`}
                right={<MPill>{x.status}</MPill>}
              />
            ))}
          </MList>
        ) : (
          <MCard>
            <MEmpty
              icon={ShieldCheck}
              title="No security deposits recorded"
              text="After you pay the deposit, add it here with the UTR so Finance can verify it."
            />
          </MCard>
        )}
      </MSection>
      <MActionBar>
        <MButton block icon={PlusCircle} disabled={!d.sites.length} onClick={() => nav.open('sd-new')}>
          Add a deposit
        </MButton>
      </MActionBar>
    </MScreen>
  )
}
