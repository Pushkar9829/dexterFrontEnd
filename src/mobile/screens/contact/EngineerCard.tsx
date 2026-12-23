// One engineer / escalation contact with Call and WhatsApp buttons (same tel: / wa.me links as v1).
import { Cpu, Mail, MessageSquare, Phone, UserRound, Wifi, Zap } from 'lucide-react'
import { MCard, MPill, TONE, cx } from '@/mobile/ui'

export type EngineerItem = {
  category: 'ATM' | 'Network' | 'UPS' | 'Manager'
  title: string
  subRole: string
  name: string
  mobile: string
  email?: string
}

const ICON = { ATM: Cpu, Network: Wifi, UPS: Zap, Manager: UserRound }
const LINK = 'inline-flex h-11 items-center justify-center gap-2 rounded-xl text-[14px] font-semibold transition active:scale-[0.98]'

export function EngineerCard({ eng, level }: { eng: EngineerItem; level: number }) {
  const I = ICON[eng.category]
  return (
    <MCard className="p-3.5">
      <div className="flex items-start gap-3">
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', TONE.sky.soft)}>
          <I size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-semibold text-slate-900">{eng.title}</p>
          <p className="mt-0.5 text-[12px] text-slate-500">{eng.subRole}</p>
        </div>
        <MPill tone={eng.name ? 'emerald' : 'slate'}>{eng.name ? 'On duty' : 'Not assigned'}</MPill>
      </div>

      {eng.name || eng.mobile ? (
        <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5">
          <p className="text-[15px] font-semibold text-slate-900">{eng.name || '—'}</p>
          <p className="text-[13px] text-slate-600 tabular-nums">{eng.mobile || 'No number yet'}</p>
          {eng.email ? (
            <a
              href={`mailto:${eng.email}`}
              className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-semibold break-all text-[#1453ca]"
            >
              <Mail size={14} className="shrink-0" /> {eng.email}
            </a>
          ) : null}
        </div>
      ) : null}

      {eng.mobile ? (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <a href={`tel:${eng.mobile.replace(/[^0-9+]/g, '')}`} className={cx(LINK, 'bg-[#1453ca] text-white shadow-sm')}>
            <Phone size={17} /> Call
          </a>
          <a
            href={`https://wa.me/${eng.mobile.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noreferrer"
            className={cx(LINK, 'bg-emerald-600 text-white shadow-sm')}
          >
            <MessageSquare size={17} /> WhatsApp
          </a>
        </div>
      ) : (
        <p className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-center text-[12px] text-slate-500">
          Level {level} contact is being assigned. Use the central help desk for now.
        </p>
      )}
    </MCard>
  )
}
