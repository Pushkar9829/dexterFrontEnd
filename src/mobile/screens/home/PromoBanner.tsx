// Home banner from the client's first app design: ATM picture, blue wave, three slides. Swipe or tap a dot.
import { useRef, useState } from 'react'
import { useMobileNav, useScreenAccess, type ScreenId } from '../../nav'
import { cx } from '../../ui'

const SLIDES: { title: string; highlight: string; text: string; to: ScreenId }[] = [
  { title: 'Grow your ATM business', highlight: 'with Dexter', text: 'Sites, operations and payouts together', to: 'sites' },
  { title: 'CBR and cash loading', highlight: 'from your phone', text: 'Submit each loading with its slips', to: 'cbr' },
  { title: 'Charge-back disputes', highlight: 'handled in the app', text: 'Send your evidence and follow each case', to: 'chargeback' },
]

export function PromoBanner() {
  const { go } = useMobileNav()
  const allowed = useScreenAccess()
  const slides = SLIDES.filter((s) => allowed(s.to))
  const track = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState(0)
  return (
    <section aria-label="Dexter highlights" className="relative overflow-hidden rounded-2xl border border-[#bed7fa] bg-white shadow-sm">
      <svg aria-hidden className="absolute inset-x-0 bottom-0 h-9 w-full" viewBox="0 0 360 40" preserveAspectRatio="none">
        <path d="M0,18 C70,8 140,26 220,14 C280,5 320,17 360,20 L360,40 L0,40 Z" fill="#38bdf8" opacity="0.7" />
        <path d="M0,24 C60,14 130,30 210,18 C270,10 320,22 360,22 L360,40 L0,40 Z" fill="#1453ca" />
      </svg>
      <div
        ref={track}
        onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        className="relative flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
      >
        {slides.map((s) => (
          <button
            key={s.to}
            type="button"
            onClick={() => go(s.to)}
            className="flex w-full shrink-0 snap-start items-start gap-3 p-3.5 pb-10 text-left"
          >
            <span className="min-w-0 flex-1 pt-1">
              <span className="block text-[17px] leading-tight font-bold text-[#0a2665]">{s.title}</span>
              <span className="block text-[17px] leading-tight font-bold text-[#1453ca]">{s.highlight}</span>
              <span className="mt-1.5 block text-[12px] leading-snug text-slate-600">{s.text}</span>
            </span>
            <img src="/mobile-atm-booth-promo.png" alt="" className="h-[88px] w-[96px] shrink-0 rounded-xl object-cover" />
          </button>
        ))}
      </div>
      {slides.length > 1 ? (
        <div className="absolute inset-x-0 bottom-0 flex justify-center">
          {slides.map((s, i) => (
            <button
              key={s.to}
              type="button"
              aria-label={`Show slide ${i + 1}: ${s.title}`}
              aria-current={i === at}
              onClick={() => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: 'smooth' })}
              className="grid h-7 w-8 place-items-center"
            >
              <span className={cx('h-1.5 rounded-full transition-all', i === at ? 'w-5 bg-white' : 'w-1.5 bg-white/60')} />
            </button>
          ))}
        </div>
      ) : null}
    </section>
  )
}
