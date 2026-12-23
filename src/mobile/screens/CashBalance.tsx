// Cash balance confirmation (v1 MobileCashBalanceScreen): the daily CBR of the franchise's Full-Funding ATMs,
// system (expected) vs physical closing, plus "My submissions" (CBR / Cash Loading) with their workflow status.
import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, RefreshCw, Wallet, AlertTriangle } from 'lucide-react'
import { dailyLoader, dailyStore } from '@/data/cbr'
import { apiEnabled } from '@/lib/api'
import { fmtDate } from '../data/mobileSession'
import { useMobileNav } from '../nav'
import {
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MField,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  MSegment,
  MSelect,
  MStat,
  inr,
  toneOfStatus,
} from '../ui'
import { FranchiseBar, signed } from './ops/parts'
import { cashStatus, latestBalance, useCashBalanceSites, useMyCashRecords } from './ops/data'

export default function CashBalance() {
  const { cbrSites, mappedCount } = useCashBalanceSites()
  const [selected, setSelected] = useState('')
  const site = cbrSites.find((x) => x.siteId === selected) ?? cbrSites[0]
  // re-read whenever the daily CBR store changes (Refresh loads it again from the server)
  const daily = dailyStore.use()
  const { loading } = dailyLoader.use()
  // a CBR entry sent from this phone fills the day on the server, so read it again each time the screen opens
  useEffect(() => {
    if (apiEnabled) void dailyLoader.reload()
  }, [])
  const cur = useMemo(() => {
    void daily
    return site ? latestBalance(site.siteId) : undefined
  }, [site, daily])
  const diff = cur?.diff ?? 0

  return (
    <MScreen>
      <FranchiseBar />
      <MField label="ATM ID">
        <MSelect value={site?.siteId ?? ''} onChange={(e) => setSelected(e.target.value)} disabled={!cbrSites.length}>
          {cbrSites.length === 0 ? <option value="">No Full-Funding CBR ATM ({mappedCount} site(s) mapped)</option> : null}
          {cbrSites.map((x) => (
            <option key={x.siteId} value={x.siteId}>
              {x.atmId} ({x.location})
            </option>
          ))}
        </MSelect>
      </MField>
      {site && cur ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <MStat label="Expected closing" value={inr(cur.switchCash)} tone="sky" />
            <MStat label="Closing Balance" value={inr(cur.physicalCash)} tone="teal" />
            <MStat label="Switch Counter" value={inr(cur.switchCounter)} tone="indigo" />
          </div>
          <MBanner
            tone={diff === 0 ? 'success' : 'error'}
            title={diff === 0 ? 'Cash reconciled (100% match)' : `Discrepancy: ${signed(diff)}`}
          >
            Last checked: {cur.lastChecked}
          </MBanner>
          <MButton block variant="soft" icon={RefreshCw} loading={loading} onClick={() => void dailyLoader.reload()}>
            Refresh
          </MButton>
        </>
      ) : (
        <MEmpty icon={Wallet} title="No Full-Funding ATM" text="Cash balance is shown for Full-Funding (CBR) ATMs of your franchise." />
      )}
      <MySubmissions />
    </MScreen>
  )
}

/** Franchise "View own" (Operations §17): last 8 app submissions with their workflow status, per funding model. */
function MySubmissions() {
  const all = useMyCashRecords()
  const { go } = useMobileNav()
  const [tab, setTab] = useState<'CBR' | 'Cash Loading'>('CBR')
  const rows = all.filter((r) => r.kind === tab).slice(0, 8)
  return (
    <MSection
      title="My submissions"
      action={
        <MButton size="md" variant="ghost" onClick={() => go('cbr')}>
          See all
        </MButton>
      }
    >
      <div className="space-y-2.5">
        <MSegment
          value={tab}
          onChange={setTab}
          options={[
            { value: 'CBR', label: 'CBR (FFM)' },
            { value: 'Cash Loading', label: 'Cash loading (SF)' },
          ]}
        />
        {rows.length ? (
          <MList>
            {rows.map((r) => (
              <MRow
                key={r.id}
                icon={
                  r.locked
                    ? CheckCircle2
                    : r.status === 'Rejected' || r.status === 'Returned for Correction'
                      ? AlertTriangle
                      : FileSpreadsheet
                }
                tone={toneOfStatus(cashStatus(r))}
                title={r.id}
                subtitle={
                  r.status === 'Returned for Correction' && r.trail.returnReason
                    ? r.trail.returnReason
                    : `${r.atmId} · ${fmtDate(r.date)} · ${inr(r.amount)}`
                }
                right={<MPill>{cashStatus(r)}</MPill>}
                onClick={() => go('cbr', { view: 'record', id: r.id })}
              />
            ))}
          </MList>
        ) : (
          <MCard className="p-4 text-[14px] text-slate-500">No submissions yet.</MCard>
        )}
      </div>
    </MSection>
  )
}
