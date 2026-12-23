// Mobile design kit for the v2 franchise app. Every screen is built only from these pieces, so the app looks
// and behaves the same everywhere: 44 px+ touch targets, one primary action per screen, colour = meaning.
//
// Tones: brand (Dexter navy/blue), sky, violet, emerald (done/money in), amber (waiting/attention),
// rose (problem/overdue), teal (cash), indigo (people), orange (field work), slate (neutral).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Loader2,
  Search,
  X,
  Inbox,
  AlertTriangle,
  CheckCircle2,
  Info,
  XCircle,
  UploadCloud,
  FileText,
  Mic,
  MicOff,
} from 'lucide-react'
import { createPortal } from 'react-dom'
import { useVoiceTyping } from './voice'

/** The phone frame (MobileApp). Sheets are attached to it, so they stay at the bottom when the page behind is scrolled. */
export const FRAME_ID = 'm-frame'

export const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(' ')

export type Tone = 'brand' | 'sky' | 'violet' | 'emerald' | 'amber' | 'rose' | 'teal' | 'indigo' | 'orange' | 'slate'
type Ic = React.ComponentType<{ size?: number; className?: string; strokeWidth?: number }>

/** Tailwind classes per tone, written out in full so Tailwind keeps them. */
export const TONE: Record<Tone, { tile: string; soft: string; text: string; ring: string; dot: string; grad: string }> = {
  brand: {
    tile: 'bg-[#1453ca] text-white',
    soft: 'bg-[#e8f2fc] text-[#0c3e98]',
    text: 'text-[#1453ca]',
    ring: 'ring-[#bed7fa]',
    dot: 'bg-[#1453ca]',
    grad: 'from-[#0c3e98] to-[#1453ca]',
  },
  sky: {
    tile: 'bg-sky-500 text-white',
    soft: 'bg-sky-50 text-sky-700',
    text: 'text-sky-600',
    ring: 'ring-sky-200',
    dot: 'bg-sky-500',
    grad: 'from-sky-500 to-cyan-400',
  },
  violet: {
    tile: 'bg-violet-500 text-white',
    soft: 'bg-violet-50 text-violet-700',
    text: 'text-violet-600',
    ring: 'ring-violet-200',
    dot: 'bg-violet-500',
    grad: 'from-violet-600 to-fuchsia-500',
  },
  emerald: {
    tile: 'bg-emerald-500 text-white',
    soft: 'bg-emerald-50 text-emerald-700',
    text: 'text-emerald-600',
    ring: 'ring-emerald-200',
    dot: 'bg-emerald-500',
    grad: 'from-emerald-600 to-teal-400',
  },
  amber: {
    tile: 'bg-amber-500 text-white',
    soft: 'bg-amber-50 text-amber-800',
    text: 'text-amber-600',
    ring: 'ring-amber-200',
    dot: 'bg-amber-500',
    grad: 'from-amber-500 to-orange-400',
  },
  rose: {
    tile: 'bg-rose-500 text-white',
    soft: 'bg-rose-50 text-rose-700',
    text: 'text-rose-600',
    ring: 'ring-rose-200',
    dot: 'bg-rose-500',
    grad: 'from-rose-600 to-pink-500',
  },
  teal: {
    tile: 'bg-teal-500 text-white',
    soft: 'bg-teal-50 text-teal-700',
    text: 'text-teal-600',
    ring: 'ring-teal-200',
    dot: 'bg-teal-500',
    grad: 'from-teal-600 to-emerald-400',
  },
  indigo: {
    tile: 'bg-indigo-500 text-white',
    soft: 'bg-indigo-50 text-indigo-700',
    text: 'text-indigo-600',
    ring: 'ring-indigo-200',
    dot: 'bg-indigo-500',
    grad: 'from-indigo-600 to-blue-500',
  },
  orange: {
    tile: 'bg-orange-500 text-white',
    soft: 'bg-orange-50 text-orange-700',
    text: 'text-orange-600',
    ring: 'ring-orange-200',
    dot: 'bg-orange-500',
    grad: 'from-orange-500 to-amber-400',
  },
  slate: {
    tile: 'bg-slate-500 text-white',
    soft: 'bg-slate-100 text-slate-700',
    text: 'text-slate-600',
    ring: 'ring-slate-200',
    dot: 'bg-slate-400',
    grad: 'from-slate-700 to-slate-500',
  },
}

/** Status word → tone, so the same word is the same colour on every screen. */
export function toneOfStatus(s?: string): Tone {
  const v = (s ?? '').toLowerCase()
  if (/(reject|fail|overdue|breach|declin|cancel|expired|block|short|missing|re-upload|escalat)/.test(v)) return 'rose'
  if (/(approv|verified|complete|done|paid|credited|resolved|closed|success|active|matched|submitted ok)/.test(v)) return 'emerald'
  if (/(pending|waiting|review|progress|open|due|hold|draft|raised|submitted|new|awaiting)/.test(v)) return 'amber'
  return 'slate'
}

// ── Layout ────────────────────────────────────────────────────────────
/** Page body: padding, vertical rhythm, room above the bottom tabs. */
export function MScreen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('space-y-4 px-4 pt-3 pb-8', className)}>{children}</div>
}

/** Hero tones that only told sections apart: drawn in the app blue. The others (green, amber, red, grey) show a status. */
const PLAIN_HERO = new Set<Tone>(['sky', 'violet', 'teal', 'indigo'])

/** Coloured hero band at the top of a screen (title, one line of context, optional big number / action). */
export function MHero({
  tone = 'brand',
  icon: I,
  eyebrow,
  title,
  subtitle,
  children,
}: {
  tone?: Tone
  icon?: Ic
  eyebrow?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  children?: ReactNode
}) {
  return (
    <section
      className={cx(
        'relative overflow-hidden rounded-2xl bg-gradient-to-br p-4 text-white shadow-md',
        TONE[PLAIN_HERO.has(tone) ? 'brand' : tone].grad,
      )}
    >
      <span aria-hidden className="absolute -top-8 -right-8 h-28 w-28 rounded-full bg-white/10" />
      <span aria-hidden className="absolute -right-2 -bottom-10 h-24 w-24 rounded-full bg-white/10" />
      <div className="relative flex items-start gap-3">
        {I ? (
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/20">
            <I size={20} />
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          {eyebrow ? <p className="text-[11px] font-medium tracking-wide text-white/80 uppercase">{eyebrow}</p> : null}
          <h2 className="text-[18px] leading-tight font-bold">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-[13px] text-white/85">{subtitle}</p> : null}
        </div>
      </div>
      {children ? <div className="relative mt-3">{children}</div> : null}
    </section>
  )
}

export function MSection({
  title,
  action,
  children,
  className,
}: {
  title?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={className}>
      {title || action ? (
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          {title ? <h3 className="text-[13px] font-bold tracking-wide text-slate-500 uppercase">{title}</h3> : <span />}
          {action}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function MCard({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  const cls = cx(
    'rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_2px_rgb(15_23_42/0.05)]',
    onClick && 'w-full text-left transition active:scale-[0.99]',
    className,
  )
  return onClick ? (
    <button type="button" onClick={onClick} className={cls}>
      {children}
    </button>
  ) : (
    <div className={cls}>{children}</div>
  )
}

/** Divided list inside a card. */
export function MList({ children, className }: { children: ReactNode; className?: string }) {
  return <MCard className={cx('divide-y divide-slate-100 overflow-hidden', className)}>{children}</MCard>
}

/** At most two lines, then an ellipsis (works on inline spans in every WebView). */
const CLAMP2: React.CSSProperties = { display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }

/** One tappable row: coloured icon, title + subtitle, right side value/pill, chevron when tappable. */
export function MRow({
  icon: I,
  tone = 'brand',
  title,
  subtitle,
  right,
  onClick,
  chevron = !!onClick,
}: {
  icon?: Ic
  tone?: Tone
  title: ReactNode
  subtitle?: ReactNode
  right?: ReactNode
  onClick?: () => void
  chevron?: boolean
}) {
  const body = (
    <>
      {I ? (
        <span className={cx('grid h-10 w-10 shrink-0 place-items-center rounded-xl', TONE[tone].soft)}>
          <I size={19} />
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span style={CLAMP2} className="text-[14px] leading-snug font-semibold break-words text-slate-900">
          {title}
        </span>
        {subtitle ? (
          <span style={CLAMP2} className="mt-0.5 text-[12px] break-words text-slate-500">
            {subtitle}
          </span>
        ) : null}
      </span>
      {right ? <span className="shrink-0 text-right">{right}</span> : null}
      {chevron ? <ChevronRight size={18} className="shrink-0 text-slate-300" /> : null}
    </>
  )
  const cls = 'flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left'
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(cls, 'active:bg-slate-50')}>
      {body}
    </button>
  ) : (
    <div className={cls}>{body}</div>
  )
}

/** Big square shortcut (home / more grids). */
export function MTile({
  icon: I,
  label,
  tone = 'brand',
  badge,
  onClick,
  hint,
}: {
  icon: Ic
  label: string
  tone?: Tone
  badge?: number | string
  onClick: () => void
  hint?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="relative flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-2 py-3 text-center shadow-[0_1px_2px_rgb(15_23_42/0.05)] transition active:scale-95"
    >
      <span className={cx('grid h-11 w-11 place-items-center rounded-2xl shadow-sm', TONE[tone].tile)}>
        <I size={21} />
      </span>
      <span className="text-[12px] leading-tight font-semibold text-slate-800">{label}</span>
      {hint ? <span className="-mt-1.5 text-[10px] text-slate-400">{hint}</span> : null}
      {badge ? (
        <span className="absolute top-2 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
          {badge}
        </span>
      ) : null}
    </button>
  )
}

/** Small KPI box. */
export function MStat({
  label,
  value,
  tone = 'brand',
  icon: I,
  onClick,
  sub,
}: {
  label: string
  value: ReactNode
  tone?: Tone
  icon?: Ic
  onClick?: () => void
  sub?: ReactNode
}) {
  const inner = (
    <>
      <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
        {I ? (
          <span className={cx('grid h-6 w-6 place-items-center rounded-lg', TONE[tone].soft)}>
            <I size={13} />
          </span>
        ) : null}
        {label}
      </span>
      <span className="mt-1.5 block text-[20px] leading-none font-bold text-slate-900 tabular-nums">{value}</span>
      {sub ? <span className="mt-1 block text-[11px] text-slate-500">{sub}</span> : null}
    </>
  )
  const cls = 'rounded-2xl border border-slate-200/80 bg-white p-3 text-left shadow-[0_1px_2px_rgb(15_23_42/0.05)]'
  return onClick ? (
    <button type="button" onClick={onClick} className={cx(cls, 'transition active:scale-[0.98]')}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  )
}

export function MPill({ children, tone, dot = true }: { children: ReactNode; tone?: Tone; dot?: boolean }) {
  const t = tone ?? toneOfStatus(typeof children === 'string' ? children : '')
  return (
    <span
      className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', TONE[t].soft)}
    >
      {dot ? <span className={cx('h-1.5 w-1.5 rounded-full', TONE[t].dot)} /> : null}
      {children}
    </span>
  )
}

/** Label / value pairs (record details). */
export function MFacts({ items, cols = 2 }: { items: ({ label: string; value: ReactNode } | null | false)[]; cols?: 1 | 2 }) {
  return (
    <dl className={cx('grid gap-x-4 gap-y-3', cols === 2 ? 'grid-cols-2' : 'grid-cols-1')}>
      {items.filter(Boolean).map((f) => {
        const x = f as { label: string; value: ReactNode }
        return (
          <div key={x.label} className="min-w-0">
            <dt className="text-[11px] font-medium text-slate-500">{x.label}</dt>
            <dd className="mt-0.5 text-[13px] font-semibold break-words text-slate-900">
              {x.value === '' || x.value == null ? <span className="font-normal text-slate-400">—</span> : x.value}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

// ── Actions ───────────────────────────────────────────────────────────
const BTN: Record<string, string> = {
  primary: 'bg-[#1453ca] text-white shadow-sm active:bg-[#0c3e98]',
  secondary: 'border border-slate-200 bg-white text-slate-800 active:bg-slate-50',
  soft: 'bg-[#e8f2fc] text-[#0c3e98] active:bg-[#d2e4fb]',
  success: 'bg-emerald-600 text-white shadow-sm active:bg-emerald-700',
  danger: 'bg-rose-600 text-white shadow-sm active:bg-rose-700',
  'danger-soft': 'bg-rose-50 text-rose-700 active:bg-rose-100',
  ghost: 'text-[#1453ca] active:bg-slate-100',
}
export function MButton({
  children,
  variant = 'primary',
  icon: I,
  loading,
  disabled,
  onClick,
  block,
  size = 'lg',
  type = 'button',
  className,
}: {
  children?: ReactNode
  variant?: keyof typeof BTN
  icon?: Ic
  loading?: boolean
  disabled?: boolean
  onClick?: () => void
  block?: boolean
  size?: 'md' | 'lg'
  type?: 'button' | 'submit'
  className?: string
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition select-none disabled:opacity-45',
        size === 'lg' ? 'h-12 px-4 text-[14px]' : 'h-10 px-3 text-[13px]',
        block && 'w-full',
        BTN[variant],
        className,
      )}
    >
      {loading ? <Loader2 size={17} className="animate-spin" /> : I ? <I size={17} /> : null}
      {children}
    </button>
  )
}

/** Sticky footer holding a screen's main action, above the bottom tabs. */
export function MActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 mt-2 flex gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
      {children}
    </div>
  )
}

// ── Feedback ──────────────────────────────────────────────────────────
const BANNER = {
  info: { cls: 'border-sky-200 bg-sky-50 text-sky-800', I: Info },
  success: { cls: 'border-emerald-200 bg-emerald-50 text-emerald-800', I: CheckCircle2 },
  warning: { cls: 'border-amber-200 bg-amber-50 text-amber-900', I: AlertTriangle },
  error: { cls: 'border-rose-200 bg-rose-50 text-rose-800', I: XCircle },
}
export function MBanner({
  tone = 'info',
  title,
  children,
  action,
}: {
  tone?: keyof typeof BANNER
  title?: ReactNode
  children?: ReactNode
  action?: ReactNode
}) {
  const b = BANNER[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex gap-2.5 rounded-xl border px-3 py-2.5 text-[13px]', b.cls)}>
      <b.I size={18} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={title ? 'mt-0.5 opacity-90' : ''}>{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  )
}

export function MEmpty({ icon: I = Inbox, title, text, action }: { icon?: Ic; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
        <I size={26} />
      </span>
      <p className="mt-3 text-[15px] font-semibold text-slate-800">{title}</p>
      {text ? <p className="mt-1 text-[13px] text-slate-500">{text}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function MSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2" aria-busy>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-200/70" />
      ))}
    </div>
  )
}

// ── Inputs ────────────────────────────────────────────────────────────
export function MField({
  label,
  hint,
  error,
  required,
  children,
  htmlFor,
}: {
  label: string
  hint?: string
  error?: string
  required?: boolean
  children: ReactNode
  htmlFor?: string
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-slate-700">
        {label}
        {required ? <span className="text-rose-500"> *</span> : null}
      </label>
      {children}
      {error ? (
        <p className="mt-1 text-[12px] text-rose-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1 text-[12px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  )
}
const INPUT =
  'h-12 w-full rounded-xl border bg-white px-3.5 text-[15px] text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[#1453ca] focus:ring-4 focus:ring-[#1453ca]/10 disabled:bg-slate-50 disabled:text-slate-500'
export function MInput({ invalid, className, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return <input {...p} className={cx(INPUT, invalid ? 'border-rose-400' : 'border-slate-200', className)} />
}
export function MSelect({ invalid, className, children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <select
      {...p}
      className={cx(
        INPUT,
        'appearance-none bg-[url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2716%27 height=%2716%27 fill=%27none%27 stroke=%27%2364748b%27 stroke-width=%272%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E")] bg-[right_12px_center] bg-no-repeat pr-9',
        invalid ? 'border-rose-400' : 'border-slate-200',
        className,
      )}
    >
      {children}
    </select>
  )
}
/**
 * Search + select in one field (UAT 04.12.2026: bank name is chosen from a dropdown that can be searched).
 * Typing filters the list; tapping an option fills it. A name that is not in the list can still be typed.
 */
export function MSearchSelect({
  id,
  value,
  onChange,
  options,
  placeholder = 'Search or pick',
  invalid,
}: {
  id?: string
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
  invalid?: boolean
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const hits = useMemo(() => {
    const q = value.trim().toLowerCase()
    const exact = options.some((o) => o.toLowerCase() === q)
    return !q || exact ? options : options.filter((o) => o.toLowerCase().includes(q))
  }, [value, options])
  useEffect(() => {
    if (!open) return
    const off = (e: MouseEvent | TouchEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', off)
    document.addEventListener('touchstart', off)
    return () => {
      document.removeEventListener('mousedown', off)
      document.removeEventListener('touchstart', off)
    }
  }, [open])
  return (
    <div ref={box} className="relative">
      <Search size={17} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
      <input
        id={id}
        role="combobox"
        aria-expanded={open}
        autoComplete="off"
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        placeholder={placeholder}
        className={cx(INPUT, 'pr-10 pl-10', invalid ? 'border-rose-400' : 'border-slate-200')}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Show list"
        onClick={() => setOpen((o) => !o)}
        className="absolute top-1/2 right-1.5 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-500 active:bg-slate-100"
      >
        <ChevronDown size={18} />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute inset-x-0 top-[calc(100%+4px)] z-30 max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          {hits.length ? (
            hits.map((o) => (
              <li key={o}>
                <button
                  type="button"
                  role="option"
                  aria-selected={o === value}
                  onClick={() => {
                    onChange(o)
                    setOpen(false)
                  }}
                  className={cx(
                    'block min-h-11 w-full px-3.5 py-2.5 text-left text-[14px] active:bg-slate-50',
                    o === value ? 'font-bold text-[#1453ca]' : 'text-slate-800',
                  )}
                >
                  {o}
                </button>
              </li>
            ))
          ) : (
            <li className="px-3.5 py-2.5 text-[13px] text-slate-500">Not in the list — “{value.trim()}” will be used.</li>
          )}
        </ul>
      ) : null}
    </div>
  )
}
/**
 * Multi-line text (remarks, notes, reasons). UAT 05.12.2026 (app p3): every remark box grows with its text while
 * typing and has Google voice typing (mic, English / Hindi). `voice={false}` turns the mic off for non-remark text.
 */
export function MTextarea({
  invalid,
  className,
  voice = true,
  ...p
}: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean; voice?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [vErr, setVErr] = useState('')
  const grow = () => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight + 2}px`
  }
  useEffect(grow, [p.value])
  /** Append a spoken phrase through the native value setter + input event, so controlled and uncontrolled boxes both update. */
  const append = (t: string) => {
    const el = ref.current
    if (!el) return
    setVErr('')
    const cur = el.value.replace(/\s+$/, '')
    let next = cur ? `${cur} ${t}` : t
    if (el.maxLength > 0) next = next.slice(0, el.maxLength)
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(el, next)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    grow()
  }
  const v = useVoiceTyping(append, setVErr)
  const mic = voice && !p.disabled && !p.readOnly
  return (
    <div className="relative">
      <textarea
        rows={3}
        {...p}
        ref={ref}
        onInput={(e) => {
          grow()
          p.onInput?.(e)
        }}
        className={cx(
          INPUT,
          'h-auto max-h-[60vh] resize-none overflow-y-auto py-3 leading-relaxed',
          mic && 'min-h-[104px] pr-14',
          invalid ? 'border-rose-400' : 'border-slate-200',
          v.listening && 'border-rose-400 ring-4 ring-rose-100',
          className,
        )}
      />
      {mic ? (
        <>
          <button
            type="button"
            onClick={() => v.setLang(v.lang === 'hi-IN' ? 'en-IN' : 'hi-IN')}
            aria-label={v.lang === 'hi-IN' ? 'Voice language Hindi (tap for English)' : 'Voice language English (tap for Hindi)'}
            className="absolute top-2 right-2 h-7 min-w-10 rounded-full border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700"
          >
            {v.lang === 'hi-IN' ? 'हिं' : 'EN'}
          </button>
          <button
            type="button"
            onClick={v.toggle}
            aria-label={v.listening ? 'Stop voice typing' : 'Type with your voice'}
            aria-pressed={v.listening}
            className={cx(
              'absolute right-2 bottom-2 grid h-10 w-10 place-items-center rounded-full',
              v.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-[#e8f2fc] text-[#1453ca]',
            )}
          >
            {v.listening ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        </>
      ) : null}
      {mic && (v.listening || vErr) ? (
        <p className={cx('mt-1 text-[12px]', vErr && !v.listening ? 'text-rose-600' : 'text-slate-600')}>
          {v.listening ? (v.lang === 'hi-IN' ? 'Listening… बोलिए (Hindi)' : 'Listening… speak now') : vErr}
        </p>
      ) : null}
    </div>
  )
}

export function MSearch({
  value,
  onChange,
  placeholder = 'Search',
  autoFocus,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
}) {
  return (
    <div className="relative">
      <Search size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cx(INPUT, 'border-slate-200 pr-10 pl-10')}
      />
      {value ? (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 active:bg-slate-100"
        >
          <X size={16} />
        </button>
      ) : null}
    </div>
  )
}

/** Segmented switch (2–4 options) or scrollable chip filter (more). */
export function MSegment<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (v: T) => void
  options: { value: T; label: string; count?: number }[]
}) {
  if (options.length > 4)
    return (
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={cx(
              'h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition',
              o.value === value ? 'bg-[#1453ca] text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600',
            )}
          >
            {o.label}
            {o.count != null ? <span className="ml-1 opacity-70">{o.count}</span> : null}
          </button>
        ))}
      </div>
    )
  return (
    <div
      role="tablist"
      className="grid gap-1 rounded-xl bg-slate-200/60 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            'h-9 rounded-lg text-[13px] font-semibold transition',
            o.value === value ? 'bg-white text-[#1453ca] shadow-sm' : 'text-slate-600',
          )}
        >
          {o.label}
          {o.count != null ? <span className="ml-1 text-[11px] opacity-70">{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** Big file picker. `file` is what the screen already holds (name + size). */
export function MFilePick({
  file,
  onPick,
  onClear,
  accept = '.pdf,image/*',
  hint = 'PDF or photo, up to 5 MB',
  label = 'Choose a file or take a photo',
  capture,
  below,
}: {
  file?: { name: string; size?: number } | null
  onPick: (f: File) => void
  onClear?: () => void
  accept?: string
  hint?: string
  label?: string
  capture?: 'environment' | 'user'
  below?: ReactNode
}) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <div>
      <input
        ref={ref}
        type="file"
        accept={accept}
        capture={capture}
        className="hidden"
        onChange={(e) => (e.target.files?.[0] && onPick(e.target.files[0]), (e.target.value = ''))}
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600">
            <FileText size={19} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-slate-900">{file.name}</span>
            {file.size != null ? <span className="text-[11px] text-slate-500">{Math.max(1, Math.round(file.size / 1024))} KB</span> : null}
          </span>
          {onClear ? (
            <button
              type="button"
              aria-label="Remove file"
              onClick={onClear}
              className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 active:bg-slate-200"
            >
              <X size={17} />
            </button>
          ) : null}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => ref.current?.click()}
          className="flex w-full flex-col items-center gap-1.5 rounded-xl border-2 border-dashed border-slate-300 bg-white px-4 py-6 text-center active:bg-slate-50"
        >
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-sky-50 text-sky-600">
            <UploadCloud size={22} />
          </span>
          <span className="text-[14px] font-semibold text-slate-800">{label}</span>
          <span className="text-[12px] text-slate-500">{hint}</span>
        </button>
      )}
      {below}
    </div>
  )
}

// ── Bottom sheet ──────────────────────────────────────────────────────
/** Slides up from the bottom; used for forms, filters and confirmations instead of full pages. */
export function MSheet({
  open,
  title,
  subtitle,
  onClose,
  children,
  footer,
}: {
  open: boolean
  title: ReactNode
  subtitle?: ReactNode
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  }, [open, onClose])
  if (!open) return null
  const frame = document.getElementById(FRAME_ID)
  const sheet = (
    <div className="absolute inset-0 z-50 flex flex-col justify-end" role="dialog" aria-modal="true">
      <button type="button" aria-label="Close" className="absolute inset-0 bg-slate-900/50 animate-fade-in" onClick={onClose} />
      <div className="relative flex max-h-[88%] flex-col rounded-t-3xl bg-white shadow-2xl animate-sheet-up">
        <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-slate-300" />
        <div className="flex items-start gap-2 px-4 pt-2 pb-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-bold text-slate-900">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[13px] text-slate-500">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 active:bg-slate-200"
          >
            <X size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">{children}</div>
        {footer ? (
          <div className="flex gap-2 border-t border-slate-100 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>
        ) : null}
      </div>
    </div>
  )
  return frame ? createPortal(sheet, frame) : sheet
}

/** Confirmation sheet for anything that saves or can't be undone. */
export function MConfirm({
  open,
  title,
  text,
  confirmLabel = 'Confirm',
  tone = 'primary',
  busy,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  text?: ReactNode
  confirmLabel?: string
  tone?: 'primary' | 'danger' | 'success'
  busy?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <MSheet
      open={open}
      title={title}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <MButton variant="secondary" block onClick={onClose} disabled={busy}>
            Cancel
          </MButton>
          <MButton variant={tone} block loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </MButton>
        </>
      }
    >
      {text ? <div className="text-[14px] text-slate-600">{text}</div> : null}
    </MSheet>
  )
}

// ── Formatting ────────────────────────────────────────────────────────
/** ₹ with Indian grouping; `paise` = value in paise. */
export const inr = (rupees?: number | null) =>
  rupees == null || Number.isNaN(rupees) ? '—' : `₹${Math.round(rupees).toLocaleString('en-IN')}`
