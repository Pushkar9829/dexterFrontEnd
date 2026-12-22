// Small pieces the kit doesn't have, shared by the complaint / charge-back / failed-txn screens:
// a vertical timeline and a step header for guided forms.
import type { ReactNode } from 'react'
import { cx, TONE, type Tone } from '@/mobile/ui'

export type TimelineItem = { key: string; title: ReactNode; meta?: ReactNode; at?: ReactNode; tone?: Tone }

/** Newest-first history (status changes, notes). */
export function MTimeline({ items, empty = 'No history yet.' }: { items: TimelineItem[]; empty?: string }) {
  if (!items.length) return <p className="px-1 py-3 text-[13px] text-slate-500">{empty}</p>
  return (
    <ol className="relative space-y-4 pl-6">
      <span aria-hidden className="absolute top-1.5 bottom-1.5 left-[7px] w-0.5 rounded bg-slate-200" />
      {items.map((x, i) => (
        <li key={x.key} className="relative">
          <span
            aria-hidden
            className={cx(
              'absolute top-1 -left-6 h-4 w-4 rounded-full ring-4 ring-white',
              i === 0 ? TONE[x.tone ?? 'brand'].dot : 'bg-slate-300',
            )}
          />
          <p className="text-[14px] font-semibold text-slate-900">{x.title}</p>
          {x.meta ? <p className="mt-0.5 text-[12px] break-words text-slate-500">{x.meta}</p> : null}
          {x.at ? <p className="mt-0.5 text-[11px] text-slate-400">{x.at}</p> : null}
        </li>
      ))}
    </ol>
  )
}

/** "Step 2 of 4 · Problem" with a progress bar. */
export function MSteps({ steps, index }: { steps: string[]; index: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[12px] font-semibold">
        <span className="text-[#1e3f95]">
          Step {index + 1} of {steps.length}
        </span>
        <span className="text-slate-500">{steps[index]}</span>
      </div>
      <div className="mt-1.5 grid gap-1" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <span key={s} className={cx('h-1.5 rounded-full', i <= index ? 'bg-[#1e3f95]' : 'bg-slate-200')} />
        ))}
      </div>
    </div>
  )
}

/** Card with a small heading, for record pages and review steps. */
export function MBlock({ title, children, action }: { title?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_2px_rgb(15_23_42/0.05)]">
      {title || action ? (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title ? <h3 className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">{title}</h3> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}
