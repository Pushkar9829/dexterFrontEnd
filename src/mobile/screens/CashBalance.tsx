// Cash balance confirmation (v1 MobileCashBalanceScreen): the daily CBR of the franchise's Full-Funding ATMs,
// system (expected) vs physical closing, plus "My submissions" (CBR / Cash Loading) with their workflow status.
import { useMemo, useState } from 'react'
import { CheckCircle2, FileSpreadsheet, RefreshCw, Wallet, AlertTriangle } from 'lucide-react'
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
  const [refreshKey, setRefreshKey] = useState(0)
  const cur = useMemo(() => {
    void refreshKey
    return site ? latestBalance(site.siteId) : undefined
  }, [site, refreshKey])
  const diff = cur?.diff ?? 0

  return (
    <MScreen>
      <FranchiseBar />
      <MField label="ATM">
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
            <MStat label="System / expected (CBR)" value={inr(cur.switchCash)} tone="sky" />
            <MStat label="Physical closing count" value={inr(cur.physicalCash)} tone="teal" />
          </div>
          <MBanner
            tone={diff === 0 ? 'success' : 'error'}
            title={diff === 0 ? 'Cash reconciled (100% match)' : `Discrepancy: ${signed(diff)}`}
          >
            Last checked: {cur.lastChecked}
          </MBanner>
          <MButton block variant="soft" icon={RefreshCw} onClick={() => setRefreshKey((k) => k + 1)}>
            Refresh switch ledger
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
