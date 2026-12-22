// The one step tracker (docs/ui-design-system.md, section 5a): numbered dots in one row that scrolls sideways when it
// does not fit. Give `current` for a simple flow, or a `state` on each step when the page works it out itself.
// With `onStep` the steps are buttons (wizards).
import { cx } from './cx'
import { Icon } from './icons'

export type StepState = 'done' | 'now' | 'warn' | 'failed' | 'todo'
export type Step = {
  label: string
  /** Second line under the label */
  note?: string
  state?: StepState
  /** Tooltip of a red dot after the label, for example "2 issue(s)" */
  issue?: string
  disabled?: boolean
  title?: string
}

const DOT: Record<StepState, string> = {
  done: 'bg-success-600 text-white',
  now: 'bg-brand-600 text-white',
  warn: 'bg-warning-100 text-warning-700',
  failed: 'bg-danger-600 text-white',
  todo: 'bg-sunken text-muted',
}
const LABEL: Record<StepState, string> = {
  done: 'text-ink-soft',
  now: 'font-semibold text-ink',
  warn: 'font-medium text-warning-700',
  failed: 'font-medium text-danger-600',
  todo: 'text-muted',
}

export function Stepper({
  steps,
  current = -1,
  done = false,
  failedAt,
  onStep,
  label = 'Steps',
  className = '',
}: {
  steps: readonly (string | Step)[]
  current?: number
  /** Every step is finished */
  done?: boolean
  failedAt?: number
  onStep?: (index: number) => void
  label?: string
  className?: string
}) {
  return (
    <ol aria-label={label} className={cx('scrollbar-thin flex flex-nowrap items-center gap-x-1 overflow-x-auto px-4 py-3', className)}>
      {steps.map((raw, i) => {
        const s: Step = typeof raw === 'string' ? { label: raw } : raw
        const state: StepState = s.state ?? (failedAt === i ? 'failed' : done || i < current ? 'done' : i === current ? 'now' : 'todo')
        const active = i === current && !done
        const body = (
          <>
            <span
              className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-full text-caption font-semibold tabular-nums', DOT[state])}
            >
              {state === 'failed' ? '!' : state === 'done' ? <Icon name="check" size={12} /> : i + 1}
            </span>
            <span className="min-w-0 text-left">
              <span className={cx('block text-label', LABEL[state])}>{s.label}</span>
              {s.note ? (
                <span className="block max-w-[11rem] truncate text-caption text-muted" title={s.note}>
                  {s.note}
                </span>
              ) : null}
            </span>
            {s.issue ? <span className="h-2 w-2 shrink-0 rounded-full bg-danger-500" title={s.issue} /> : null}
          </>
        )
        return (
          <li key={s.label} aria-current={active ? 'step' : undefined} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
            {onStep ? (
              <button
                type="button"
                disabled={s.disabled}
                title={s.title}
                onClick={() => onStep(i)}
                className={cx(
                  'flex items-center gap-1.5 rounded-md px-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                  active ? 'bg-brand-50 ring-1 ring-brand-600/25 ring-inset' : 'enabled:hover:bg-sunken',
                )}
              >
                {body}
              </button>
            ) : (
              <span className="flex items-center gap-1.5" title={s.title}>
                {body}
              </span>
            )}
            {i < steps.length - 1 ? <span aria-hidden className="mx-1 h-px w-5 shrink-0 bg-line" /> : null}
          </li>
        )
      })}
    </ol>
  )
}
