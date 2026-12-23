// Accounts hub: status first (what needs you, what is with Finance), then the eight sections of v1.
import { Banknote, CheckCircle2, Clock, Coins, FileBarChart, FileText, Landmark, Percent, ShieldCheck, Sliders } from 'lucide-react'
import { myFinanceLoader } from '@/data/myFinanceApi'
import { MBanner, MButton, MHero, MList, MPill, MRow, MScreen, MSection, MSkeleton, MStat } from '@/mobile/ui'
import { gstNeedsMe, lastMonth, rs, type AccountsData, type AccountsNav, type AccountsView } from './shared'
import { periodLabel } from '@/data/wlaStatements'
import GstReadyPopup from './GstReadyPopup'
import { ACCOUNTS_ACCESS, useActionAccess } from '@/mobile/nav'

const MODULES = [
  ['gst-invoices', 'GST invoices'],
  ['clf', 'CLF payments'],
  ['security-deposits', 'Security deposits'],
  ['ac-change-requests', 'A/C change requests'],
] as const

export default function Hub({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  // RBAC: WLA statements / TDS letters rows and to-dos follow their Operations keys; legacy: always shown
  const can = useActionAccess()
  const viewOk = (v: AccountsView) => !(v in ACCOUNTS_ACCESS) || can(ACCOUNTS_ACCESS[v], ['View', 'View Own'], true)
  const wlaOk = viewOk('wla')
  const gstTodo = d.gstRecords.filter((r) => gstNeedsMe(r.status))
  const gstReview = d.gstRecords.filter((r) => r.status === 'Pending at Team').length
  const clfPending = d.clfRecords.filter((r) => /pending/i.test(r.status)).length
  const clfApproved = d.clfRecords.filter((r) => r.status === 'Approved').reduce((a, r) => a + r.depositAmount, 0)
  const wlaBad = wlaOk ? d.wlaStatements.filter((w) => w.status === 'Returned' || w.status === 'Rejected') : []
  const prev = lastMonth()
  const wlaMissing = !wlaOk
    ? []
    : d.wlaSites.filter(
        // any ATM can upload; the reminder is for the mapped or live ones
        (s) =>
          (s.account || s.operational) &&
          !d.wlaStatements.some((w) => w.atmId === s.atmId && w.period === prev && w.status !== 'Withdrawn' && w.status !== 'Rejected'),
      )
  const sdPending = d.sdMine.filter(
    (x) => /submitted|verified|pending/i.test(x.recordStatus ?? x.status) && !(!x.recordStatus && x.status === 'Verified'),
  ).length
  const bankPending = d.myRequests.length
  const limit = d.dynLimit
  // Count the rows shown under "Needs your action" (one per kind of task), so the header matches the list.
  const todo = [gstTodo.length, wlaBad.length, wlaMissing.length].filter(Boolean).length
  const inReview = gstReview + clfPending + sdPending + bankPending
  const go = (v: AccountsView) => () => nav.open(v)

  const sections: {
    title: string
    rows: {
      v: AccountsView
      title: string
      sub: string
      icon: typeof Landmark
      tone: 'brand' | 'sky' | 'teal' | 'violet' | 'emerald' | 'indigo' | 'orange'
      right?: React.ReactNode
    }[]
  }[] = [
    {
      title: 'Bank accounts',
      rows: [
        {
          v: 'settlement',
          title: 'Settlement account',
          sub: d.settlementSite?.account?.bank ?? 'Not mapped yet',
          icon: Landmark,
          tone: 'brand',
          right: d.pendingRequests.settlement ? (
            <MPill tone="amber">Change pending</MPill>
          ) : d.settlementSite?.account?.approval === 'Approved' ? (
            <MPill tone="emerald">Verified</MPill>
          ) : null,
        },
        {
          v: 'payout',
          title: 'Payout account',
          sub: d.payoutSite?.payout?.bank || 'Not mapped yet',
          icon: Coins,
          tone: 'emerald',
          right: d.pendingRequests.payout ? (
            <MPill tone="amber">Change pending</MPill>
          ) : d.payoutSite?.payout?.status === 'Mapped' ? (
            <MPill tone="emerald">Mapped</MPill>
          ) : null,
        },
      ],
    },
    {
      title: 'Deposits & limit',
      rows: [
        {
          v: 'clf',
          title: 'Cash loading fund (CLF)',
          sub: `${d.clfRecords.length} deposit${d.clfRecords.length === 1 ? '' : 's'} · ${rs(d.clfTotal)}`,
          icon: Banknote,
          tone: 'teal',
          right: clfPending ? <MPill tone="amber">{clfPending} in review</MPill> : null,
        },
        {
          v: 'sd',
          title: 'Security deposit',
          sub: 'Site-wise deposit and approval',
          icon: ShieldCheck,
          tone: 'violet',
          right: sdPending ? <MPill tone="amber">{sdPending} in review</MPill> : null,
        },
        {
          v: 'limit',
          title: 'Dynamic limit',
          sub: limit.sites ? `Available ${rs(limit.available)}` : 'For Self Funding ATMs',
          icon: Sliders,
          tone: 'sky',
        },
      ],
    },
    {
      title: 'Statements & tax',
      rows: [
        {
          v: 'gst',
          title: 'GST invoices',
          sub: d.live ? 'Monthly invoices and signed copies' : 'Monthly invoices and GSTR-2B proof',
          icon: Percent,
          tone: 'orange',
          right: gstTodo.length ? (
            <MPill tone="rose">{gstTodo.length} to do</MPill>
          ) : gstReview ? (
            <MPill tone="amber">{gstReview} in review</MPill>
          ) : null,
        },
        {
          v: 'wla',
          title: 'WLA statements',
          sub: 'Upload the monthly bank statement',
          icon: FileBarChart,
          tone: 'indigo',
          right: wlaBad.length ? (
            <MPill tone="rose">{wlaBad.length} returned</MPill>
          ) : wlaMissing.length ? (
            <MPill tone="amber">{periodLabel(prev)} due</MPill>
          ) : null,
        },
        {
          v: 'tds',
          title: 'TDS letters',
          sub: `${d.tdsMine.length} certificate${d.tdsMine.length === 1 ? '' : 's'} from Finance`,
          icon: FileText,
          tone: 'sky',
        },
      ],
    },
  ]

  return (
    <MScreen>
      <GstReadyPopup d={d} nav={nav} />
      <MHero
        icon={todo ? Clock : CheckCircle2}
        tone={todo ? 'brand' : 'emerald'}
        eyebrow="Accounts"
        title={todo ? `${todo} thing${todo === 1 ? '' : 's'} need${todo === 1 ? 's' : ''} you` : 'All up to date'}
        subtitle={
          inReview ? `${inReview} submission${inReview === 1 ? '' : 's'} with Dexter Finance for checking` : 'Nothing waiting with Finance'
        }
      >
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={go('limit')} className="rounded-xl bg-white/15 px-3 py-2 text-left active:bg-white/25">
            <span className="block text-[11px] text-white/80">Limit available</span>
            <span className="block text-[17px] font-bold tabular-nums">{limit.sites ? rs(limit.available) : '—'}</span>
          </button>
          <button type="button" onClick={go('clf')} className="rounded-xl bg-white/15 px-3 py-2 text-left active:bg-white/25">
            <span className="block text-[11px] text-white/80">CLF approved</span>
            <span className="block text-[17px] font-bold tabular-nums">{rs(clfApproved)}</span>
          </button>
        </div>
      </MHero>

      {d.apiFin && d.finLoad.error ? (
        <MBanner
          tone="error"
          title="Could not load your finance records"
          action={
            <MButton size="md" variant="secondary" onClick={() => void myFinanceLoader.reload()}>
              Try again
            </MButton>
          }
        >
          {d.finLoad.error}
        </MBanner>
      ) : null}

      {todo ? (
        <MSection title="Needs your action">
          <MList>
            {gstTodo.length ? (
              <MRow
                icon={Percent}
                tone="rose"
                title={`Sign ${gstTodo.length} GST invoice${gstTodo.length === 1 ? '' : 's'}`}
                subtitle={d.live ? 'Upload the signed copy' : 'Upload the signed copy and GSTR-2B proof'}
                onClick={go('gst')}
              />
            ) : null}
            {wlaBad.length ? (
              <MRow
                icon={FileBarChart}
                tone="rose"
                title={`${wlaBad.length} WLA statement${wlaBad.length === 1 ? ' was' : 's were'} returned`}
                subtitle="See the reason and upload again"
                onClick={go('wla')}
              />
            ) : null}
            {wlaMissing.length ? (
              <MRow
                icon={FileBarChart}
                tone="amber"
                title={`Upload ${periodLabel(prev)} WLA statement${wlaMissing.length > 1 ? ` for ${wlaMissing.length} ATMs` : ''}`}
                subtitle={wlaMissing.map((s) => s.atmId).join(', ')}
                onClick={go('wla')}
              />
            ) : null}
          </MList>
        </MSection>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5">
        <MStat label="GST in review" value={gstReview} tone="amber" icon={Percent} onClick={go('gst')} />
        <MStat label="CLF deposited" value={rs(d.clfTotal)} tone="teal" icon={Banknote} onClick={go('clf')} />
      </div>

      {d.apiFin ? (
        d.finSummary ? (
          <MSection title="Your finance submissions">
            <MList>
              {MODULES.map(([k, label]) => {
                const c: Record<string, number> = d.finSummary?.modules[k] ?? {}
                const waiting = (c.Submitted ?? 0) + (c.Verified ?? 0)
                return (
                  <MRow
                    key={k}
                    title={label}
                    subtitle={`${c.Approved ?? 0} approved`}
                    right={
                      <span className="flex flex-col items-end gap-1">
                        {waiting ? <MPill tone="amber">{waiting} in review</MPill> : null}
                        {c.Rejected ? <MPill tone="rose">{c.Rejected} rejected</MPill> : null}
                      </span>
                    }
                  />
                )
              })}
            </MList>
          </MSection>
        ) : d.finLoad.loading ? (
          <MSkeleton rows={2} />
        ) : null
      ) : null}

      {sections.map((s) => (
        <MSection key={s.title} title={s.title}>
          <MList>
            {s.rows
              .filter((r) => viewOk(r.v))
              .map((r) => (
                <MRow key={r.v} icon={r.icon} tone={r.tone} title={r.title} subtitle={r.sub} right={r.right} onClick={go(r.v)} />
              ))}
          </MList>
        </MSection>
      ))}
    </MScreen>
  )
}
