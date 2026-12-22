// ATM operations tab: a "today" dashboard. What is due today (CBR, EOD, indents to confirm), the cash balance of
// the Full-Funding ATMs, then the four operations modules (v1 MobileOperationsScreen cards).
import { useMemo } from 'react'
import { AlertTriangle, CalendarDays, CheckCircle2, ClipboardCheck, Calculator, Cpu, Layers, Wallet } from 'lucide-react'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { SCREENS, useMobileNav, useScreenAccess, type ScreenId } from '../nav'
import { MHero, MList, MPill, MRow, MScreen, MSection, MStat, MTile, inr, type Tone } from '../ui'
import { FranchiseBar, signed } from './ops/parts'
import { latestBalance, useCashBalanceSites, useTodayDue } from './ops/data'

type Due = {
  key: string
  icon: typeof Layers
  tone: Tone
  title: string
  subtitle: string
  pill: string
  go: [ScreenId, Record<string, string>?]
}

export default function Operations() {
  const { go } = useMobileNav()
  const allowed = useScreenAccess()
  const d = useTodayDue()
  const { cbrSites } = useCashBalanceSites()
  const hasSf = useMyScope().sites.some((s) => s.siteType === 'SF')
  const bal = useMemo(() => {
    const all = cbrSites.map((s) => ({ s, b: latestBalance(s.siteId) }))
    const off = all.filter((x) => x.b.diff !== 0)
    return {
      count: all.length,
      off,
      expected: all.reduce((t, x) => t + x.b.switchCash, 0),
      physical: all.reduce((t, x) => t + x.b.physicalCash, 0),
    }
  }, [cbrSites])

  const due: Due[] = [
    d.cbrReturned.length && {
      key: 'cbr-ret',
      icon: AlertTriangle,
      tone: 'rose',
      title: `${d.cbrReturned.length} CBR entr${d.cbrReturned.length > 1 ? 'ies' : 'y'} returned`,
      subtitle: d.cbrReturned[0]?.trail.returnReason ?? 'Open to read the reason',
      pill: 'Returned',
      go: ['cbr'],
    },
    d.cashSites.length && {
      key: 'cbr',
      icon: Calculator,
      tone: d.cbrDue.length ? 'amber' : 'emerald',
      title: d.cbrDue.length
        ? `CBR / cash loading for ${d.cbrDue.length} ATM${d.cbrDue.length > 1 ? 's' : ''}`
        : 'CBR / cash loading reported',
      subtitle: d.cbrDue.length
        ? d.cbrDue
            .map((s) => s.atmId)
            .slice(0, 3)
            .join(', ') + (d.cbrDue.length > 3 ? ` +${d.cbrDue.length - 3}` : '')
        : `All ${d.cashSites.length} ATMs done for today`,
      pill: d.cbrDue.length ? 'Due' : 'Done',
      go: ['cbr'],
    },
    d.eodAction.length && {
      key: 'eod',
      icon: CalendarDays,
      tone: 'amber',
      title: `${d.eodAction.length} CRM EOD${d.eodAction.length > 1 ? 's' : ''} waiting on you`,
      subtitle: d.eodAction
        .map((r) => `${r.atmId} (${r.stage})`)
        .slice(0, 2)
        .join(', '),
      pill: 'Action',
      go: ['eod'],
    },
    d.ncrDue.length && {
      key: 'ncr',
      icon: Cpu,
      tone: 'amber',
      title: `Mark EOD done on ${d.ncrDue.length} NCR / Perto`,
      subtitle: d.ncrDue
        .map((s) => s.atmId)
        .slice(0, 3)
        .join(', '),
      pill: 'Due',
      go: ['eod', { tab: 'ncr' }],
    },
    d.indentDue.length && {
      key: 'indent',
      icon: ClipboardCheck,
      tone: 'amber',
      title: `${d.indentDue.length} indent${d.indentDue.length > 1 ? 's' : ''} to confirm`,
      subtitle: d.indentDue
        .map((r) => `${r.atmId} · ${fmtDate(r.date)}`)
        .slice(0, 2)
        .join(', '),
      pill: 'Confirm',
      go: ['indent-confirmation'],
    },
  ].filter((x) => x && allowed((x as Due).go[0])) as Due[]
  const open = due.filter((x) => x.pill !== 'Done').length

  const tiles: { id: ScreenId; badge?: number; hint: string }[] = [
    { id: 'cbr', badge: d.cbrDue.length + d.cbrReturned.length, hint: 'Daily loading' },
    { id: 'eod', badge: d.eodAction.length + d.ncrDue.length, hint: 'Day closing' },
    { id: 'cash-balance', badge: bal.off.length, hint: 'Switch vs cash' },
    { id: 'indent-confirmation', badge: d.indentDue.length, hint: 'CBR linked' },
    { id: 'alf', hint: 'ALF · indent' },
    // client UAT process sheet 14.12.2026: SF cash forecast (Self Funding ATMs only) and RP roll requests from the app
    ...(hasSf ? [{ id: 'sf-forecast' as const, hint: 'Self Funding' }] : []),
    { id: 'rp-rolls', hint: 'Receipt paper' },
    { id: 'dms', hint: 'Monthly DMS figures' },
  ]

  return (
    <MScreen>
      <MHero
        tone="teal"
        icon={Layers}
        eyebrow={`Today · ${fmtDate(d.today)}`}
        title={open ? `${open} thing${open > 1 ? 's' : ''} to do today` : 'You are all caught up'}
        subtitle="Cash loading, day closing and indent confirmation for your ATMs."
      />
      <FranchiseBar />

      <MSection title="Due today">
        {due.length ? (
          <MList>
            {due.map((x) => (
              <MRow
                key={x.key}
                icon={x.icon}
                tone={x.tone}
                title={x.title}
                subtitle={x.subtitle}
                right={<MPill tone={x.tone}>{x.pill}</MPill>}
                onClick={() => go(...x.go)}
              />
            ))}
          </MList>
        ) : (
          <MList>
            <MRow icon={CheckCircle2} tone="emerald" title="Nothing due" subtitle="No ATM of this franchise needs cash work today." />
          </MList>
        )}
      </MSection>

      {bal.count && allowed('cash-balance') ? (
        <MSection title="Cash balance">
          <div className="grid grid-cols-2 gap-2">
            <MStat
              label="System / expected"
              value={inr(bal.expected)}
              tone="sky"
              icon={Wallet}
              onClick={() => go('cash-balance')}
              sub={`${bal.count} Full-Funding ATM${bal.count > 1 ? 's' : ''}`}
            />
            <MStat
              label="Physical closing"
              value={inr(bal.physical)}
              tone={bal.off.length ? 'rose' : 'emerald'}
              icon={bal.off.length ? AlertTriangle : CheckCircle2}
              onClick={() => go('cash-balance')}
              sub={
                bal.off.length
                  ? `${bal.off.length} ATM${bal.off.length > 1 ? 's' : ''} off · ${signed(bal.physical - bal.expected)}`
                  : 'All matched'
              }
            />
          </div>
        </MSection>
      ) : null}

      <MSection title="Modules">
        <div className="grid grid-cols-2 gap-2.5">
          {tiles
            .filter((t) => allowed(t.id))
            .map((t) => {
              const m = SCREENS[t.id]
              return (
                <MTile
                  key={t.id}
                  icon={m.icon}
                  tone={m.tone}
                  label={m.title}
                  hint={t.hint}
                  badge={t.badge || undefined}
                  onClick={() => go(t.id)}
                />
              )
            })}
        </div>
      </MSection>
    </MScreen>
  )
}
