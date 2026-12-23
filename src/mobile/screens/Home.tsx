// Home: who is signed in, this month's business at a glance, what needs doing now, shortcuts and the latest news.
// Same figures and data as v1's MobileHomeScreen (see home/useHomeData.ts).
import {
  AlertTriangle,
  ArrowLeftRight,
  Banknote,
  Bell,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  CreditCard,
  FileSpreadsheet,
  Search,
  TrendingDown,
  TrendingUp,
  UploadCloud,
  Wrench,
} from 'lucide-react'
import { inrP } from '@/data/payout'
import { MobileFrBar } from '@/modules/operations/eod/MobileFrBar'
import type { MobileAlert } from '../data/mobileFeeds'
import { fmtDateTime, greeting, relTime, useMobileUser } from '../data/mobileSession'
import { SCREENS, isScreen, useMobileNav, useScreenAccess } from '../nav'
import { MBanner, MButton, MList, MPill, MRow, MScreen, MSection, MStat, MTile, cx, type Tone } from '../ui'
import { NetworkCard } from '../Showing'
import { PromoBanner } from './home/PromoBanner'
import { useHomeData } from './home/useHomeData'

const n = (v: number) => v.toLocaleString('en-IN')
/** v1's compact rupee figure (lakh above ₹1,00,000). */
const lakh = (v: number) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)} L` : `₹${n(Math.round(v))}`)
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })

const ALERT_ICON: Record<MobileAlert['type'], { icon: typeof Check; tone: Tone }> = {
  approved: { icon: CheckCircle2, tone: 'emerald' },
  updated: { icon: Wrench, tone: 'sky' },
  payout: { icon: Coins, tone: 'emerald' },
  reminder: { icon: Clock, tone: 'amber' },
}

export default function Home() {
  const user = useMobileUser()
  const { go } = useMobileNav()
  const allowed = useScreenAccess()
  const { k, sites, overview, growth, recent, attention } = useHomeData()
  // RBAC: items / figures of a screen the user cannot open are left out (legacy mode: every screen is allowed)
  const todo = attention.filter((a) => allowed(a.to))
  const txnOk = allowed('transactions')
  if (!user) return null
  const frName = user.isPreview ? user.roleTitle : (user.showing?.name ?? user.franchise?.name ?? user.roleTitle)

  return (
    <MScreen>
      {/* Who is signed in */}
      <div className="flex items-start justify-between gap-3 px-0.5">
        <div className="min-w-0">
          <p className="text-[13px] text-slate-500">{greeting()},</p>
          <h2 className="truncate text-[20px] leading-tight font-bold text-slate-900">{user.name}</h2>
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-[12px] font-semibold text-[#1453ca]">
            <Building2 size={14} className="shrink-0" />
            <span className="truncate">
              {frName}
              {user.frId ? ` · ${user.frId}` : ''}
            </span>
          </p>
        </div>
        <span className="shrink-0 text-right text-[11px] leading-tight text-slate-500" title={fmtDateTime(user.prevLoginAt)}>
          Last sign-in
          <br />
          <span className="font-semibold text-slate-700">{user.prevLoginAt ? relTime(user.prevLoginAt) : 'First time'}</span>
        </span>
      </div>
      {user.isPreview ? <MobileFrBar /> : null}

      <PromoBanner />
      <NetworkCard />

      {/* Search shortcut (all services) */}
      <button
        type="button"
        onClick={() => go('more')}
        className="flex h-12 w-full items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3.5 text-left text-[15px] text-slate-400 active:bg-slate-50"
      >
        <Search size={18} />
        Search services, e.g. EOD, payout
      </button>

      {/* My Business Overview (UAT 05.12.2026): last month's payout, transactions and average transactions per day */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0c3e98] to-[#1453ca] p-4 text-white shadow-md">
        <span aria-hidden className="absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/10" />
        <p className="relative text-[11px] font-medium tracking-wide text-white/80 uppercase">
          My business overview · {monthLabel(overview.month)}
        </p>
        <div className="relative mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => go('payout')}
            disabled={!allowed('payout')}
            className="rounded-xl bg-white/12 p-2.5 text-left active:bg-white/20"
          >
            <span className="block text-[11px] leading-tight text-white/90">Last month payout</span>
            <span className="mt-1 block text-[16px] font-bold tabular-nums">
              {overview.payout !== null ? inrP(overview.payout, 0) : '—'}
            </span>
            <span className="block text-[10px] text-white/90">
              {overview.payout === null ? 'Not processed yet' : overview.credited ? 'Credited' : 'Processing'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => go('transactions')}
            disabled={!txnOk}
            className="rounded-xl bg-white/12 p-2.5 text-left active:bg-white/20"
          >
            <span className="block text-[11px] leading-tight text-white/90">Last month TXNs</span>
            <span className="mt-1 block text-[16px] font-bold tabular-nums">{txnOk ? n(overview.txns) : '—'}</span>
            {txnOk && growth !== null && k.latestMonth === overview.month ? (
              <span
                className={cx(
                  'inline-flex items-center gap-0.5 text-[10px] font-semibold',
                  growth >= 0 ? 'text-emerald-100' : 'text-rose-100',
                )}
              >
                {growth >= 0 ? <TrendingUp size={11} /> : <TrendingDown size={11} />}
                {growth >= 0 ? '+' : ''}
                {growth.toFixed(0)}%
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => go('transactions')}
            disabled={!txnOk}
            className="rounded-xl bg-white/12 p-2.5 text-left active:bg-white/20"
          >
            <span className="block text-[11px] leading-tight text-white/90">Average TXN per day</span>
            <span className="mt-1 block text-[16px] font-bold tabular-nums">
              {txnOk && overview.txns ? n(Math.round(overview.avgPerDay)) : '—'}
            </span>
          </button>
        </div>
      </section>

      {/* What to do now */}
      <MSection title="Needs your attention">
        {todo.length ? (
          <MList>
            {todo.map((a) => (
              <MRow key={a.key} icon={SCREENS[a.to].icon} tone={a.tone} title={a.title} subtitle={a.subtitle} onClick={() => go(a.to)} />
            ))}
          </MList>
        ) : (
          <MBanner tone="success" title="You are all caught up">
            Nothing is waiting for you right now.
          </MBanner>
        )}
      </MSection>

      {/* KPIs (v1's two metric sets, shown together) */}
      {txnOk ? (
        <MSection title="Last 30 days">
          <div className="grid grid-cols-3 gap-2">
            <MStat label="All txns" value={n(k.total)} icon={ArrowLeftRight} tone="indigo" onClick={() => go('transactions')} />
            <MStat label="Cash" value={n(k.cash)} icon={Banknote} tone="emerald" onClick={() => go('transactions')} />
            <MStat label="Non-cash" value={n(k.nonCash)} icon={CreditCard} tone="orange" onClick={() => go('transactions')} />
          </div>
        </MSection>
      ) : null}
      <MSection title="My ATMs now">
        <div className="grid grid-cols-3 gap-2">
          {allowed('cash-balance') ? (
            <MStat
              label="ATM cash"
              value={k.atmCashKnown ? lakh(k.atmCash) : '—'}
              icon={Banknote}
              tone="teal"
              onClick={() => go('cash-balance')}
            />
          ) : null}
          <MStat label="Live ATMs" value={`${k.live}/${sites.length}`} icon={Check} tone="violet" onClick={() => go('sites')} />
          {allowed('complaints') ? (
            <MStat
              label="Open faults"
              value={k.openFaults}
              icon={AlertTriangle}
              tone={k.openFaults ? 'rose' : 'slate'}
              onClick={() => go('complaints')}
            />
          ) : null}
        </div>
      </MSection>

      {/* Shortcuts (v1 quick actions) */}
      <MSection title="Quick actions">
        <div className="grid grid-cols-4 gap-2">
          {allowed('cbr') ? <MTile icon={FileSpreadsheet} tone="teal" label="Submit CBR" onClick={() => go('cbr')} /> : null}
          {allowed('complaints') ? (
            <MTile icon={AlertTriangle} tone="rose" label="Raise complaint" onClick={() => go('complaints')} />
          ) : null}
          {allowed('uploads') ? <MTile icon={UploadCloud} tone="sky" label="Upload docs" onClick={() => go('uploads')} /> : null}
          {allowed('eod') ? <MTile icon={CalendarClock} tone="indigo" label="EOD" onClick={() => go('eod')} /> : null}
        </div>
      </MSection>

      {/* Latest notifications */}
      <MSection
        title="Recent updates"
        action={
          <MButton variant="ghost" size="md" onClick={() => go('alerts')}>
            See all
          </MButton>
        }
      >
        {recent.length ? (
          <MList>
            {recent.map((a) => {
              const s = ALERT_ICON[a.type]
              const to = a.targetRoute && isScreen(a.targetRoute) && allowed(a.targetRoute) ? a.targetRoute : null
              return (
                <MRow
                  key={a.id}
                  icon={s.icon}
                  tone={s.tone}
                  title={a.title}
                  subtitle={`${relTime(a.at)} · ${a.subtitle}`}
                  right={a.read ? null : <MPill tone="sky">New</MPill>}
                  onClick={to ? () => go(to) : undefined}
                />
              )
            })}
          </MList>
        ) : (
          <MList>
            <MRow icon={Bell} tone="slate" title="No updates yet" subtitle="Approvals, payouts and replies will show here." />
          </MList>
        )}
      </MSection>
    </MScreen>
  )
}
