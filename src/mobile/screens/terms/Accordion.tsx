// Collapsible section for long policy text (Terms, Privacy): tap the header to open / close.
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { MCard, TONE, cx } from '@/mobile/ui'

type Ic = React.ComponentType<{ size?: number; className?: string }>

export function Accordion({
  id,
  icon: I,
  tag,
  badge,
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string
  icon: Ic
  tag: string
  badge?: string
  title: string
  summary: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <MCard className="overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`${id}-body`}
        onClick={onToggle}
        className="flex w-full items-start gap-3 px-3.5 py-3.5 text-left active:bg-slate-50"
      >
        <span className={cx('mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-xl', TONE.brand.soft)}>
          <I size={19} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold tracking-wide text-[#1453ca] uppercase">{tag}</span>
            {badge ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">{badge}</span> : null}
          </span>
          <span className="mt-1 block text-[15px] leading-snug font-semibold text-slate-900">{title}</span>
          {!open ? <span className="mt-1 line-clamp-2 block text-[13px] leading-relaxed text-slate-500">{summary}</span> : null}
        </span>
        <ChevronDown size={20} className={cx('mt-2 shrink-0 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open ? (
        <div
          id={`${id}-body`}
          className="space-y-3 border-t border-slate-100 bg-slate-50/60 px-4 py-4 text-[14px] leading-relaxed text-slate-700"
        >
          <p className="text-[13px] text-slate-500 italic">{summary}</p>
          {children}
        </div>
      ) : null}
    </MCard>
  )
}
