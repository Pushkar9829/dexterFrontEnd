// Notifications: workflow notices + franchise events (legal, payout, complaints, CBR) from useMobileAlerts.
// Unread first. Tapping one marks it read and opens the screen it is about.
import { useMemo, useState } from 'react'
import { Bell, BellOff, CheckCheck, CheckCircle2, ChevronRight, Clock, Coins, Wrench } from 'lucide-react'
import { useMobileAlerts, type AlertType, type MobileAlert } from '@/pages/mobile/data/mobileFeeds'
import { fmtDateTime, relTime } from '@/pages/mobile/data/mobileSession'
import { isScreen, useMobileNav } from '../nav'
import { MButton, MEmpty, MList, MScreen, MSegment, TONE, cx, type Tone } from '../ui'

const KIND: Record<AlertType, { icon: typeof Bell; tone: Tone }> = {
  approved: { icon: CheckCircle2, tone: 'emerald' },
  updated: { icon: Wrench, tone: 'sky' },
  payout: { icon: Coins, tone: 'emerald' },
  reminder: { icon: Clock, tone: 'amber' },
}

type Filter = 'all' | 'unread' | 'read'

function AlertRow({ a, onOpen }: { a: MobileAlert; onOpen: () => void }) {
  const k = KIND[a.type] ?? { icon: Bell, tone: 'brand' as Tone }
  return (
    <button type="button" onClick={onOpen} className={cx('flex min-h-[68px] w-full items-start gap-3 px-3.5 py-3 text-left active:bg-slate-50', !a.read && 'bg-[#f5f8fe]')}>
      <span className={cx('mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl', TONE[k.tone].soft)}>
        <k.icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cx('min-w-0 flex-1 truncate text-[14px] text-slate-900', a.read ? 'font-medium' : 'font-bold')}>{a.title}</span>
          {!a.read ? <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" aria-label="Unread" /> : null}
        </span>
        <span className="mt-0.5 line-clamp-2 block text-[13px] text-slate-600">{a.subtitle}</span>
        <span className="mt-1 block text-[12px] text-slate-400" title={fmtDateTime(a.at)}>
          {relTime(a.at)}
        </span>
      </span>
      {a.targetRoute ? <ChevronRight size={18} className="mt-2.5 shrink-0 text-slate-300" /> : null}
    </button>
  )
}

export default function Alerts() {
  const { alerts, unread, markRead, markAllRead } = useMobileAlerts()
  const { go } = useMobileNav()
  const [filter, setFilter] = useState<Filter>(unread ? 'unread' : 'all')

  const shown = useMemo(() => {
    const list = alerts.filter((a) => (filter === 'unread' ? !a.read : filter === 'read' ? a.read : true))
    // Unread first; inside each group newest first (the hook already sorts by time).
    return [...list].sort((a, b) => Number(a.read) - Number(b.read))
  }, [alerts, filter])

  const open = (a: MobileAlert) => {
    markRead(a)
    if (a.targetRoute && isScreen(a.targetRoute)) go(a.targetRoute)
  }

  return (
    <MScreen>
      <section className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 shadow-[0_1px_2px_rgb(15_23_42/0.05)]">
        <span className={cx('grid h-11 w-11 shrink-0 place-items-center rounded-2xl', unread ? TONE.amber.tile : TONE.emerald.soft)}>{unread ? <Bell size={21} /> : <CheckCheck size={21} />}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold text-slate-900">{unread ? `${unread} new ${unread === 1 ? 'update' : 'updates'}` : 'You are all caught up'}</p>
          <p className="text-[12px] text-slate-500">{alerts.length} notifications in total</p>
        </div>
        {unread ? (
          <MButton size="md" variant="soft" icon={CheckCheck} onClick={markAllRead}>
            Mark all read
          </MButton>
        ) : null}
      </section>

      <MSegment
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: 'All', count: alerts.length },
          { value: 'unread', label: 'Unread', count: unread },
          { value: 'read', label: 'Read', count: alerts.length - unread },
        ]}
      />

      {shown.length ? (
        <MList>
          {shown.map((a) => (
            <AlertRow key={a.id} a={a} onOpen={() => open(a)} />
          ))}
        </MList>
      ) : (
        <MEmpty
          icon={filter === 'unread' ? CheckCheck : BellOff}
          title={filter === 'unread' ? 'No unread notifications' : filter === 'read' ? 'Nothing read yet' : 'No notifications yet'}
          text={filter === 'all' ? 'Approvals, payouts and reminders about your sites will show up here.' : 'Switch to All to see every notification.'}
        />
      )}
    </MScreen>
  )
}
