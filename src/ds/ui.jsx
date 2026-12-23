import { cloneElement, createContext, isValidElement, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useHref, useLocation } from 'react-router-dom'
import { cx } from './cx'
import { COUNTRY_CODE } from './format'
import { Icon } from './icons'
import { HeaderExtraContext } from '@/lib/headerExtra'
import { PageTrailContext, trailFor } from '@/lib/pageTrail'
import { NO_LINK } from '@/lib/reportView'
import { toneOf } from '@/shell/sectionTone'

/* ---------- Form controls ---------- */

/* `min-w-0`: a control in a flex row shrinks with the row instead of pushing it wider than the card. */
const controlBase =
  'w-full min-w-0 rounded-lg border bg-paper text-body text-ink shadow-[0_1px_0_rgb(15_23_42/0.02)] outline-none transition placeholder:text-subtle disabled:cursor-not-allowed disabled:bg-sunken disabled:text-muted'
const controlTone = (invalid) =>
  invalid
    ? 'border-danger-600/60 focus:border-danger-600 focus:ring-2 focus:ring-danger-600/15'
    : 'border-line hover:border-line-strong focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20'

export function Input({ invalid = false, className = '', ...props }) {
  return <input className={cx(controlBase, controlTone(invalid), 'h-8 px-2.5', className)} aria-invalid={invalid || undefined} {...props} />
}

export function Textarea({ invalid = false, className = '', ...props }) {
  return (
    <textarea
      className={cx(controlBase, controlTone(invalid), 'min-h-20 px-2.5 py-1.5 leading-5', className)}
      aria-invalid={invalid || undefined}
      {...props}
    />
  )
}

export function Select({ invalid = false, className = '', children, ...props }) {
  return (
    <div className={cx('relative min-w-0', className)}>
      <select
        className={cx(controlBase, controlTone(invalid), 'h-8 appearance-none pr-7 pl-2.5')}
        aria-invalid={invalid || undefined}
        {...props}
      >
        {children}
      </select>
      <Icon name="chevronsUpDown" size={14} className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-subtle" />
    </div>
  )
}

export function Field({ label, hint, error, required = false, htmlFor, className = '', children }) {
  const fallbackId = useId()
  const messageId = `${htmlFor || fallbackId}-message`
  const hasMessage = Boolean(error || hint)
  // Links the error/hint to the control so screen readers announce it.
  const control = hasMessage && isValidElement(children) ? cloneElement(children, { 'aria-describedby': messageId }) : children
  return (
    <div className={className}>
      {label ? (
        <label htmlFor={htmlFor} className="mb-1 block text-xs font-medium text-ink-soft">
          {label}
          {required ? <span className="ml-0.5 text-danger-600">*</span> : null}
        </label>
      ) : null}
      {control}
      {error ? (
        <p id={messageId} className="mt-1 flex items-center gap-1 text-caption text-danger-700" role="alert">
          <Icon name="alertCircle" size={12} />
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="mt-1 text-caption text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function PhoneInput({ value, onChange, invalid = false, id, autoFocus, disabled }) {
  return (
    <div
      className={cx(
        'flex h-8 overflow-hidden rounded-lg border bg-paper transition',
        invalid
          ? 'border-danger-600/60 focus-within:border-danger-600 focus-within:ring-2 focus-within:ring-danger-600/15'
          : 'border-line hover:border-line-strong focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/20',
        disabled && 'bg-sunken',
      )}
    >
      <span className="flex items-center gap-1.5 border-r border-line bg-sunken px-2.5 text-body text-muted">{COUNTRY_CODE}</span>
      <input
        id={id}
        className="w-full bg-transparent px-2.5 text-body tracking-wide text-ink tabular-nums outline-none placeholder:text-subtle disabled:text-muted"
        inputMode="numeric"
        autoComplete="tel-national"
        maxLength={10}
        placeholder="98765 43210"
        value={value}
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 10))}
      />
    </div>
  )
}

export function Switch({ checked, onChange, disabled = false, label, id, ...props }) {
  return (
    <button
      id={id}
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-success-600' : 'bg-line-strong',
      )}
    >
      <span
        className={cx('inline-block h-4 w-4 rounded-full bg-white shadow transition', checked ? 'translate-x-4.5' : 'translate-x-0.5')}
      />
    </button>
  )
}

/* ---------- Buttons ---------- */

const buttonVariants = {
  primary: 'bg-brand-600 text-white shadow-sm hover:bg-brand-700 active:bg-brand-800 border border-brand-700/20',
  secondary: 'border border-line bg-paper text-ink shadow-[0_1px_0_rgb(15_23_42/0.03)] hover:border-line-strong hover:bg-sunken',
  danger: 'border border-danger-700/20 bg-danger-600 text-white shadow-sm hover:bg-danger-700',
  'danger-soft': 'border border-danger-600/20 bg-danger-50 text-danger-700 hover:bg-danger-600/15',
  // 18.12.2026 button standard: risky actions (Deactivate, Reject, Block) — white with a red outline.
  'danger-outline': 'border border-danger-600/35 bg-paper text-danger-700 shadow-[0_1px_0_rgb(15_23_42/0.03)] hover:bg-danger-50',
  // 19.12.2026 row-action colour code (client): Open / View = blue outline, Edit = amber outline, Verify / Approve /
  // Mark paid = green outline, Delete / Reject / Return = red outline (danger-outline); Print / Download stay grey.
  'success-outline': 'border border-success-600/35 bg-paper text-success-700 shadow-[0_1px_0_rgb(15_23_42/0.03)] hover:bg-success-50',
  'brand-outline': 'border border-brand-600/30 bg-paper text-brand-700 shadow-[0_1px_0_rgb(15_23_42/0.03)] hover:bg-brand-50',
  'edit-outline': 'border border-warning-600/40 bg-paper text-warning-700 shadow-[0_1px_0_rgb(15_23_42/0.03)] hover:bg-warning-50',
  success: 'border border-success-700/20 bg-success-600 text-white shadow-sm hover:bg-success-700',
  ghost: 'border border-transparent text-ink-soft hover:bg-sunken hover:text-ink',
}

const buttonSizes = {
  sm: 'h-7 gap-1 rounded-md px-2 text-xs',
  md: 'h-8 gap-1.5 rounded-lg px-3 text-body',
  lg: 'h-9 gap-2 rounded-lg px-4 text-body',
  icon: 'h-8 w-8 rounded-lg',
  'icon-sm': 'h-7 w-7 rounded-md',
}

function buttonClass({ variant = 'primary', size = 'md', className = '' } = {}) {
  return cx(
    'inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap transition select-none disabled:pointer-events-none disabled:opacity-50',
    buttonVariants[variant],
    buttonSizes[size],
    className,
  )
}

// Buttons in a popup's footer are all 32px and all carry an icon, whatever the caller passed.
const PopupFooterContext = createContext(false)
const footerIcon = (variant, label) =>
  /^(cancel|close)$/i.test(typeof label === 'string' ? label.trim() : '')
    ? 'x'
    : actionIcon(label) || { primary: 'check', success: 'check', danger: 'alertTriangle', 'danger-outline': 'x' }[variant]

export function Button({
  variant = 'primary',
  size: askedSize = 'md',
  loading = false,
  icon: askedIcon,
  iconRight,
  className = '',
  children,
  disabled,
  type = 'button',
  ...props
}) {
  const inFooter = useContext(PopupFooterContext)
  const size = inFooter && (askedSize === 'sm' || askedSize === 'lg') ? 'md' : askedSize
  const icon = askedIcon || (inFooter && !iconRight ? footerIcon(variant, children) : undefined)
  return (
    <button
      type={type}
      data-variant={variant}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner size={size === 'sm' ? 12 : 14} /> : icon ? <Icon name={icon} size={size === 'sm' ? 13 : 15} /> : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} size={size === 'sm' ? 13 : 15} /> : null}
    </button>
  )
}

export function LinkButton({ to, variant = 'primary', size = 'md', icon, iconRight, className = '', children, ...props }) {
  // a report has no way into other modules (lib/reportAddress)
  if (useHref(to) === NO_LINK) return null
  return (
    <Link to={to} data-variant={variant} className={buttonClass({ variant, size, className })} {...props}>
      {icon ? <Icon name={icon} size={size === 'sm' ? 13 : 15} /> : null}
      {children}
      {iconRight ? <Icon name={iconRight} size={size === 'sm' ? 13 : 15} /> : null}
    </Link>
  )
}

/* ---------- Feedback ---------- */

export function Spinner({ size = 16, className = '' }) {
  return (
    <svg className={cx('animate-spin', className)} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

export function Skeleton({ className = '' }) {
  return <span className={cx('block animate-pulse rounded-md bg-line/70', className)} />
}

const alertTones = {
  error: { box: 'border-danger-600/20 bg-danger-50 text-danger-700', icon: 'alertCircle' },
  success: { box: 'border-success-600/20 bg-success-50 text-success-700', icon: 'checkCircle' },
  warning: { box: 'border-warning-600/25 bg-warning-50 text-warning-700', icon: 'alertTriangle' },
  info: { box: 'border-info-600/20 bg-info-50 text-info-700', icon: 'info' },
}

export function Alert({ tone = 'error', title, children, action, onDismiss, className = '' }) {
  const style = alertTones[tone] || alertTones.error
  return (
    /* Below `sm` an action that does not fit beside the text drops under it instead of squeezing the text. */
    <div
      className={cx('flex flex-wrap items-start gap-2 rounded-lg border px-3 py-2 text-body sm:flex-nowrap', style.box, className)}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      <Icon name={style.icon} size={15} className="mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 break-words max-sm:basis-48">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cx('leading-5', title && 'mt-0.5 opacity-90')}>{children}</div> : null}
      </div>
      {action}
      {onDismiss ? (
        <button type="button" className="-m-1 rounded-md p-1 opacity-70 hover:opacity-100" onClick={onDismiss} aria-label="Dismiss">
          <Icon name="x" size={16} />
        </button>
      ) : null}
    </div>
  )
}

const badgeTones = {
  success: 'bg-success-50 text-success-700 ring-success-600/20',
  danger: 'bg-danger-50 text-danger-700 ring-danger-600/20',
  warning: 'bg-warning-50 text-warning-700 ring-warning-600/25',
  info: 'bg-info-50 text-info-700 ring-info-600/20',
  brand: 'bg-brand-50 text-brand-700 ring-brand-600/20',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/20',
  sky: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-600/20',
  neutral: 'bg-sunken text-ink-soft ring-line-strong/60',
}

const dotTones = {
  success: 'bg-success-600',
  danger: 'bg-danger-600',
  warning: 'bg-warning-600',
  info: 'bg-info-600',
  brand: 'bg-brand-600',
  violet: 'bg-violet-600',
  teal: 'bg-teal-600',
  sky: 'bg-sky-600',
  indigo: 'bg-indigo-600',
  neutral: 'bg-subtle',
}

export function Badge({ tone = 'neutral', dot = false, className = '', children }) {
  return (
    <span
      data-tone={badgeTones[tone] ? tone : 'neutral'}
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-1.5 py-px text-caption font-medium whitespace-nowrap ring-1 ring-inset',
        badgeTones[tone] || badgeTones.neutral,
        className,
      )}
    >
      {dot ? <span className={cx('h-1.5 w-1.5 rounded-full', dotTones[tone] || dotTones.neutral)} /> : null}
      {children}
    </span>
  )
}

const avatarTones = [
  'bg-brand-100 text-brand-800',
  'bg-info-50 text-info-700',
  'bg-success-50 text-success-700',
  'bg-warning-50 text-warning-700',
  'bg-[#f3e8ff] text-[#7e22ce]',
  'bg-[#fce7f3] text-[#be185d]',
]

export function Avatar({ name = '', size = 32, className = '' }) {
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || '?'
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return (
    <span
      className={cx(
        'inline-grid shrink-0 place-items-center rounded-full font-semibold',
        avatarTones[hash % avatarTones.length],
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.max(12, Math.round(size * 0.38)) }}
      aria-hidden="true"
    >
      {initials}
    </span>
  )
}

/* ---------- Layout ---------- */

export function Card({ className = '', children, ...props }) {
  return (
    <section className={cx('min-w-0 max-w-full rounded-lg border border-line bg-paper shadow-card', className)} {...props}>
      {children}
    </section>
  )
}

/*
 * Card header accents. A header without a `tone` gets the logo blue. `tone="neutral"` turns the accent off.
 */
const headerTones = {
  brand: { bar: 'border-brand-100 bg-brand-50/70', tile: 'bg-brand-500 text-white' },
  sky: { bar: 'border-brand-100 bg-brand-50/70', tile: 'bg-brand-500 text-white' },
  violet: { bar: 'border-brand-100 bg-brand-50/70', tile: 'bg-brand-500 text-white' },
  teal: { bar: 'border-brand-100 bg-brand-50/70', tile: 'bg-brand-500 text-white' },
  indigo: { bar: 'border-brand-100 bg-brand-50/70', tile: 'bg-brand-500 text-white' },
  neutral: { bar: 'border-line', tile: 'bg-sunken text-ink-soft' },
}
// 22.12.2026 (client, logo colours): every titled card gets the logo blue.
const toneFor = (title) => (typeof title === 'string' && title ? 'brand' : 'neutral')

/* 18.12.2026 "crisp cards" (settings pages): wrap a section's Card in <CrispSection tone icon> to get the crisp card
   (coloured 3px top edge, soft shadow) and a large icon header. Nothing else about the card or its header changes. */
/** 18.12.2026: an Actions column kept in view at the right edge (same as Address master). Spread into a DataTable column. */
export const PIN_ACTIONS = {
  className: 'sticky right-0 z-[5] bg-white shadow-[inset_1px_0_0_#dfe5ee] group-hover/row:bg-brand-50',
  headerClassName: 'right-0 z-30 shadow-[inset_1px_0_0_#dfe5ee]',
}
/** 18.12.2026: crisp look for everything inside a page area — cards, white card headers, grey table headers, no horizontal scrollbar. */
export const CRISP_SCOPE =
  '[&_section]:!rounded-[14px] [&_section]:!border-[#cdd5e1] [&_section]:!shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)] [&_section>div:first-child]:!bg-white [&_section>div:first-child]:!border-[#e5e9f0] [&_section>div:first-child]:rounded-t-[14px] [&_thead_th]:!border-[#dfe5ee] [&_thead_th]:!bg-[#f4f6fa] [&_thead_th]:!text-caption [&_thead_th]:!font-semibold [&_thead_th]:!text-ink-soft [&_.scrollbar-thin]:no-hscrollbar'
// 19.12.2026 (client): one form format — Back / Cancel on the left, save actions on the right, pinned to the bottom
// while the form scrolls. Put it on the row that holds the form's buttons.
export const FORM_BAR =
  'sticky bottom-0 z-10 flex shrink-0 flex-wrap items-center gap-2 rounded-[14px] border border-[#cdd5e1] bg-paper p-3 shadow-[0_-6px_18px_-12px_rgb(15_23_42/0.35)] [&>*:first-child]:mr-auto'
export const CRISP_CARD = 'rounded-[14px]! border-[#cdd5e1]! shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)]!'
const CrispSectionContext = createContext(null)
export function CrispSection({ tone, icon, badge, children }) {
  return (
    <CrispSectionContext.Provider value={{ tone, icon, badge }}>
      <div
        className="contents [&>section]:shrink-0 [&>section]:rounded-[14px] [&>section]:border-t-[3px] [&>section]:border-[#cdd5e1] [&>section]:border-t-[var(--c)] [&>section]:shadow-[0_1px_2px_rgb(15_23_42/0.06),0_8px_22px_-14px_rgb(15_23_42/0.35)]"
        style={{ '--c': tone }}
      >
        {children}
      </div>
    </CrispSectionContext.Provider>
  )
}

export function CardHeader({ title, description, action, icon, tone, className = '' }) {
  const crisp = useContext(CrispSectionContext)
  if (crisp)
    return (
      <div className={cx('flex flex-wrap items-center gap-x-3 gap-y-2 px-4 pt-4 pb-1 sm:px-5', className)}>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white shadow-sm" style={{ background: crisp.tone }}>
          <Icon name={crisp.icon || icon || 'layers'} size={17} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-title font-bold break-words text-ink">{title}</h2>
          {description ? <p className="text-label text-muted">{description}</p> : null}
        </div>
        {crisp.badge || null}
        {action ? (
          <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:shrink-0 [&>div]:flex-wrap [&>span]:flex-wrap">
            {action}
          </div>
        ) : null}
      </div>
    )
  // 22.12.2026 (client): numbered form sections ("1. Site") all use the same blue icon.
  const accent = headerTones[tone || (/^\d+\. /.test(title) ? 'brand' : toneFor(title))] || headerTones.neutral
  return (
    <div
      className={cx(
        'flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-t-[7px] border-b px-4 py-2.5',
        accent.bar,
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon ? (
          <span className={cx('grid h-6 w-6 shrink-0 place-items-center rounded-md shadow-sm', accent.tile)}>
            <Icon name={icon} size={13} />
          </span>
        ) : null}
        <div className="flex min-w-0 items-baseline gap-2">
          <h2 data-card-title className="min-w-0 text-body font-semibold break-words text-ink sm:shrink-0">
            {title}
          </h2>
          {description ? <p className="truncate text-xs text-muted">{description}</p> : null}
        </div>
      </div>
      {/* A group passed as one <div>/<span> wraps too, so its buttons never push the card wider. */}
      {action ? (
        <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2 sm:shrink-0 [&>div]:flex-wrap [&>span]:flex-wrap">
          {action}
        </div>
      ) : null}
    </div>
  )
}

/** `singleLine` keeps the title and actions on one row from `lg` up; actions shrink instead of wrapping. */
// Header links / quiet actions (ghost buttons) read as outlined pills, same as the "Go to" strip, on every page.
const HEADER_GHOST_PILLS =
  '[&_[data-variant=ghost]]:rounded-full [&_[data-variant=ghost]]:border-line [&_[data-variant=ghost]]:bg-white [&_[data-variant=ghost]]:px-2.5 [&_[data-variant=ghost]:hover]:border-brand-300 [&_[data-variant=ghost]:hover]:bg-brand-50 [&_[data-variant=ghost]:hover]:text-brand-700'

// `singleLine` is accepted but no longer forces one line: actions that do not fit next to the title wrap below it
// instead of sliding under the title's badges.
/**
 * 18.12.2026 header: one arrow-step trail ending in the page name (the page heading); the "i" after it opens what the
 * page is for (the box's line, plus any `info` the page passes).
 */
// eslint-disable-next-line no-unused-vars
export function PageHeader({ title, breadcrumbs, actions, meta, info, singleLine = false, solid = false }) {
  // One format everywhere: Group › [parent page of the same group] › Page (see ds/pageTrail).
  const section = useContext(PageTrailContext)
  const extra = useContext(HeaderExtraContext)
  const own = (breadcrumbs || []).filter((crumb) => crumb.to)
  const { pathname } = useLocation()
  // 18.12.2026: a page a section box opens is headed with that box's name, and the box's line on what it does.
  const box = section?.box || null
  const shown = box ? box.label : title
  const trail = section ? trailFor(section, own, shown, pathname) : own
  // 18.12.2026: a section page (`solid`) takes its colour from its own title and shows it as the solid first step.
  const tone = toneOf(section?.label || trail[0]?.label || (solid ? shown : '') || '')
  const details =
    box?.desc || info ? (
      <>
        {box?.desc ? <p className="font-medium text-ink">{box.desc}</p> : null}
        {info ? <div className={cx('text-ink-soft', box?.desc && 'mt-1.5')}>{info}</div> : null}
      </>
    ) : null
  return (
    // 19.12.2026 (client): the breadcrumb header stays pinned at the top while the page scrolls (page-coloured backing
    // from data-page-header in index.css; pulled up over the shell's top padding so nothing shows above it).
    <header
      data-page-header
      className="sticky -top-4 z-20 -mt-4 mb-2 flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 pt-4 pb-2 lg:-top-5 lg:-mt-5 lg:pt-5"
    >
      <div className="max-w-full min-w-0">
        {/* 18.12.2026 (client pick, arrow steps): the section in its solid colour, each level an arrow step, then the
            page itself (the page heading) tinted, its "i" and any status badges right after it. */}
        <nav
          aria-label="Breadcrumb"
          style={{ '--c': tone }}
          className="flex max-w-full min-w-0 flex-wrap items-center gap-y-1.5 text-body font-semibold"
        >
          {trail.map((crumb, i) => (
            <Link
              key={crumb.label}
              to={crumb.to}
              className={cx(
                '-mr-1 inline-flex h-8 shrink-0 items-center whitespace-nowrap transition',
                i === 0
                  ? 'rounded-l-lg bg-[var(--c)] pr-5 pl-3.5 text-white [clip-path:polygon(0_0,calc(100%-11px)_0,100%_50%,calc(100%-11px)_100%,0_100%)] hover:brightness-110'
                  : 'bg-paper pr-5 pl-6 text-ink-soft [clip-path:polygon(0_0,calc(100%-11px)_0,100%_50%,calc(100%-11px)_100%,0_100%,11px_50%)] hover:bg-sunken hover:text-ink',
              )}
            >
              {crumb.label}
            </Link>
          ))}
          <h1
            aria-current="page"
            className={cx(
              'inline-flex h-8 max-w-[32rem] min-w-0 items-center bg-[color-mix(in_srgb,var(--c)_14%,white)] pr-5 text-body font-semibold text-[color-mix(in_srgb,var(--c)_80%,black)] [clip-path:polygon(0_0,calc(100%-11px)_0,100%_50%,calc(100%-11px)_100%,0_100%,11px_50%)]',
              trail.length ? 'pl-6' : 'rounded-l-lg pl-3.5 [clip-path:polygon(0_0,calc(100%-11px)_0,100%_50%,calc(100%-11px)_100%,0_100%)]',
              solid && !trail.length && '!bg-[var(--c)] !text-white',
            )}
          >
            <span className="truncate">{shown}</span>
          </h1>
          {/* 18.12.2026: the "i" and the count pill take the section colour, like the breadcrumb. */}
          {details ? (
            <span className="ml-1.5 [&>span>button]:border-[color-mix(in_srgb,var(--c)_35%,white)] [&>span>button]:text-[var(--c)] [&>span>button:hover]:bg-[color-mix(in_srgb,var(--c)_10%,white)] [&>span>button[aria-expanded=true]]:!border-[var(--c)] [&>span>button[aria-expanded=true]]:!bg-[var(--c)] [&>span>button[aria-expanded=true]]:!text-white">
              <PageInfo title={shown}>{details}</PageInfo>
            </span>
          ) : null}
          {meta ? (
            <div className="ml-2 flex shrink-0 flex-wrap items-center gap-1.5 [&_[data-tone=neutral]]:bg-[color-mix(in_srgb,var(--c)_12%,white)] [&_[data-tone=neutral]]:text-[color-mix(in_srgb,var(--c)_80%,black)] [&_[data-tone=neutral]]:ring-[color-mix(in_srgb,var(--c)_25%,white)]">
              {meta}
            </div>
          ) : null}
        </nav>
      </div>
      {actions || extra ? (
        <div
          className={cx(
            HEADER_GHOST_PILLS,
            'flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:justify-end [&>div]:flex-wrap [&>span]:flex-wrap',
          )}
        >
          {extra}
          {actions}
        </div>
      ) : null}
    </header>
  )
}

/**
 * 18.12.2026 (crisp cards): a few mutually exclusive filter buttons on a visible track; the chosen one is a white,
 * raised pill in brand colour. options: [{ value, label, count? }].
 */
// 18.12.2026: the selected chip takes the page's section colour (the same colour as the first breadcrumb tab).
export function Segmented({ value, onChange, options, label, className = '', neutral = false }) {
  const section = useContext(PageTrailContext)
  // neutral: same chip style as the list pages (white chip, blue text), whatever the section colour.
  const tone = !neutral && section?.label ? toneOf(section.label) : null
  return (
    <div
      role="group"
      aria-label={label}
      style={tone ? { '--c': tone } : undefined}
      className={cx(
        'inline-flex shrink-0 gap-0.5 self-start rounded-[10px] border p-[3px] text-body font-semibold',
        tone ? 'border-[color-mix(in_srgb,var(--c)_22%,white)] bg-[color-mix(in_srgb,var(--c)_8%,white)]' : 'border-line bg-[#e6ebf2]',
        className,
      )}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-[7px] px-2.5 py-1 whitespace-nowrap transition',
            value === o.value
              ? tone
                ? 'bg-[var(--c)] text-white shadow-[0_1px_3px_rgb(15_23_42/0.22)]'
                : 'bg-paper text-brand-700 shadow-[0_1px_3px_rgb(15_23_42/0.18)]'
              : tone
                ? 'text-[color-mix(in_srgb,var(--c)_55%,#334155)] hover:bg-[color-mix(in_srgb,var(--c)_12%,white)]'
                : 'text-ink-soft hover:text-ink',
          )}
        >
          {o.label}
          {o.count !== undefined ? <span className="ml-1 tabular-nums opacity-75">{o.count}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** The "i" after a page name: click (or Enter) opens the page's details; click outside or Esc closes them. */
// 18.12.2026: also used on section boxes (heading "About this box", popover opening to the left near the right edge).
export function PageInfo({ title, children, heading = 'About this page', align = 'left', className = '' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  const id = useId()
  useEffect(() => {
    if (!open) return undefined
    const away = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false)
    const esc = (e) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])
  return (
    <span ref={ref} className={cx('relative shrink-0', className)}>
      <button
        type="button"
        aria-label={`About ${title}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'grid h-6 w-6 place-items-center rounded-full border transition',
          open
            ? 'border-brand-600 bg-brand-600 text-white'
            : 'border-line bg-paper text-muted hover:border-brand-600/40 hover:text-brand-700',
        )}
      >
        <Icon name="info" size={13} strokeWidth={2.2} />
      </button>
      {open ? (
        <div
          id={id}
          role="dialog"
          aria-label={`About ${title}`}
          className={cx(
            'absolute top-full z-30 mt-2 w-[min(420px,80vw)] rounded-xl border border-line bg-paper p-3.5 text-left text-body leading-relaxed font-normal text-ink shadow-pop',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <div className="mb-1.5 flex items-center gap-2 text-caption font-bold tracking-wider text-muted uppercase">
            <Icon name="info" size={12} /> {heading}
          </div>
          {children}
        </div>
      ) : null}
    </span>
  )
}

/** `tone` colours the icon; `valueTone` ("danger", "warning", "success") colours the number; `extra` sits under the hint. */
export function StatCard({ label, value, hint, icon, to, onClick, tone, valueTone, extra, loading = false }) {
  const toneClass = {
    neutral: 'bg-sunken text-ink-soft',
    violet: 'bg-brand-50 text-brand-700',
    sky: 'bg-brand-50 text-brand-700',
    teal: 'bg-brand-50 text-brand-700',
    indigo: 'bg-brand-50 text-brand-700',
    brand: 'bg-brand-50 text-brand-700',
    success: 'bg-success-50 text-success-700',
    info: 'bg-info-50 text-info-700',
    warning: 'bg-warning-50 text-warning-700',
  }[tone || 'brand']
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 text-xs font-medium break-words text-muted">{label}</p>
        {icon ? (
          <span className={cx('grid h-7 w-7 place-items-center rounded-md', toneClass)}>
            <Icon name={icon} size={14} />
          </span>
        ) : null}
      </div>
      {loading ? (
        <Skeleton className="mt-1 h-7 w-14" />
      ) : (
        <p
          className={cx(
            'mt-0.5 text-stat leading-7 font-semibold tracking-tight [overflow-wrap:anywhere] tabular-nums',
            { danger: 'text-danger-700', warning: 'text-warning-700', success: 'text-success-700' }[valueTone] || 'text-ink',
          )}
        >
          {value ?? '—'}
        </p>
      )}
      {hint ? <div className="mt-1 text-caption break-words text-muted">{loading ? <Skeleton className="h-3.5 w-28" /> : hint}</div> : null}
      {extra ? <div className="mt-1">{extra}</div> : null}
    </>
  )
  const className = 'group block min-w-0 rounded-lg border border-line bg-paper p-3.5 shadow-card transition'
  if (to)
    return (
      <Link to={to} className={cx(className, 'hover:border-line-strong hover:shadow-md')}>
        {body}
      </Link>
    )
  if (onClick)
    return (
      <button type="button" onClick={onClick} className={cx(className, 'w-full text-left hover:border-line-strong hover:shadow-md')}>
        {body}
      </button>
    )
  return <div className={className}>{body}</div>
}

// A load failure (not "no data"): message plus a retry button.
export function ErrorState({ title = 'Could not load this', message, onRetry, className = '' }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 py-10 text-center', className)} role="alert">
      <span className="grid h-10 w-10 place-items-center rounded-full bg-danger-50 text-danger-600">
        <Icon name="alertTriangle" size={20} />
      </span>
      <p className="mt-3 text-body font-semibold text-ink">{title}</p>
      {message ? <p className="mt-1 max-w-sm text-body break-words text-muted">{message}</p> : null}
      {onRetry ? (
        <Button className="mt-4" size="sm" variant="secondary" icon="refresh" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

export function EmptyState({ icon = 'inbox', title, description, action, className = '' }) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-5 py-10 text-center', className)}>
      <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-50 text-brand-600 ring-4 ring-brand-50/50">
        <Icon name={icon} size={18} />
      </span>
      <p className="mt-3 text-body font-semibold text-ink">{title}</p>
      {description ? <p className="mt-1 max-w-sm text-xs break-words text-muted">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function DetailList({ items, className = '' }) {
  return (
    <dl className={cx('divide-y divide-line', className)}>
      {items.filter(Boolean).map((item) => (
        <div key={item.label} className="grid grid-cols-1 gap-0.5 px-4 py-2 sm:grid-cols-[150px_1fr] sm:gap-3">
          <dt className="text-xs text-muted">{item.label}</dt>
          <dd className="min-w-0 text-body break-words text-ink">
            {(item.value === '' ? null : item.value) ?? <span className="text-subtle">—</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/* ---------- Overlays ---------- */

/* 22.12.2026 (client): one format for every popup — the "Add user" look: coloured top edge, soft grey header with an icon
   tile, 15px bold title, 13px description, grey footer with 32px buttons that all carry an icon. The icon comes from the
   first word of the title / button unless the caller passes one. */
const ACTION_ICONS = [
  [/^(delete|remove|discard)\b/i, 'trash'],
  [/^(reject|revoke|block|deactivate|disable)\b/i, 'ban'],
  [/^(add|new|create|record|raise)\b/i, 'plus'],
  [/^(edit|change|correct|adjust|update|rename)\b/i, 'edit'],
  [/^(approve|verify|confirm|accept|resolve|complete|activate|acknowledge)\b/i, 'checkCircle'],
  [/^(send|forward|reply)\b/i, 'send'],
  [/^(import|upload|export|download)\b/i, 'download'],
  [/^(assign|reassign)\b/i, 'userPlus'],
  [/^(schedule|reschedule)/i, 'calendar'],
  [/^copy\b/i, 'copy'],
  [/^print\b/i, 'printer'],
  [/^filters?\b/i, 'filter'],
  [/^(reset|clear)\b/i, 'refresh'],
  [/^back\b/i, 'arrowLeft'],
]
const actionIcon = (text) => (typeof text === 'string' ? ACTION_ICONS.find(([re]) => re.test(text.trim()))?.[1] : undefined)
const titleIcon = (title) =>
  actionIcon(title) ||
  (typeof title !== 'string'
    ? 'fileText'
    : /password/i.test(title)
      ? 'key'
      : /history|audit/i.test(title)
        ? 'history'
        : /\?$/.test(title.trim())
          ? 'alertCircle'
          : 'fileText')

/** Form grid: two columns in popups, three on desktop in full-page forms (`page`). Full-width fields: `className="col-span-full"`. */
export function FormGrid({ page = false, className = '', children }) {
  return <div className={cx('grid gap-3 sm:grid-cols-2', page && 'p-4 lg:grid-cols-3', className)}>{children}</div>
}

/** One tick-box choice (role, panel, level, action): a bordered chip that turns blue when ticked. */
export function Choice({ checked, onChange, disabled = false, className = '', children, ...props }) {
  return (
    <label
      className={cx(
        'inline-flex min-h-8 min-w-0 items-center gap-2 rounded-lg border px-2.5 py-1 text-body font-medium transition-colors',
        checked ? 'border-brand-300 bg-brand-50 text-brand-800' : 'border-line bg-paper text-ink',
        disabled ? 'opacity-80' : 'cursor-pointer hover:border-brand-300',
        className,
      )}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} {...props} />
      <span className="min-w-0 truncate">{children}</span>
    </label>
  )
}

/** `tone="danger"`: red edge and tile, for popups that delete, block or reject. */
export function Modal({ open = true, title, description, onClose, children, footer, size = 'md', dismissible = true, icon, tone }) {
  const titleId = useId()
  const panelRef = useRef(null)
  const closeRef = useRef(onClose)
  const dismissibleRef = useRef(dismissible)
  useEffect(() => {
    closeRef.current = onClose
    dismissibleRef.current = dismissible
  })

  useEffect(() => {
    if (!open) return undefined
    const previous = document.activeElement
    const panel = panelRef.current
    // An explicit data-autofocus wins; otherwise the first form field, then the first button.
    const focusable =
      panel?.querySelector('[data-autofocus]:not([disabled])') ||
      panel?.querySelector('input:not([disabled]), select:not([disabled]), textarea:not([disabled])') ||
      panel?.querySelector('button:not([data-close]):not([disabled])')
    ;(focusable || panel)?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKey(event) {
      if (event.key === 'Escape' && dismissibleRef.current) closeRef.current?.()
      if (event.key !== 'Tab' || !panel) return
      const nodes = [...panel.querySelectorAll("a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex='-1'])")]
      if (!nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      if (previous && document.contains(previous)) previous.focus?.()
    }
  }, [open])

  if (!open) return null
  const headIcon = icon || titleIcon(title)
  const danger = tone === 'danger' || (!tone && ['trash', 'ban'].includes(headIcon))
  const width = { sm: 'max-w-md', md: 'max-w-md', lg: 'max-w-lg', xl: 'max-w-2xl', '2xl': 'max-w-4xl' }[size]

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center">
      <div
        className="absolute inset-0 animate-fade-in bg-ink/40 backdrop-blur-[2px]"
        onClick={() => dismissible && onClose?.()}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx(
          'relative flex max-h-[calc(100dvh-2rem)] w-full animate-pop-in flex-col overflow-hidden rounded-2xl border border-t-4 border-line bg-paper shadow-pop outline-none',
          danger ? 'border-t-danger-600' : 'border-t-[#475569]',
          width,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 bg-[linear-gradient(180deg,#f1f4f8,#ffffff)] px-6 pt-4 pb-3">
          <div className={cx('flex min-w-0 gap-3', description ? 'items-start' : 'items-center')}>
            <span
              className={cx(
                'grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-white shadow-sm',
                danger ? 'bg-danger-600' : 'bg-[linear-gradient(160deg,#64748b,#334155)]',
              )}
            >
              <Icon name={headIcon} size={17} />
            </span>
            <div className="min-w-0">
              <h2 id={titleId} className="text-title font-bold break-words text-ink">
                {title}
              </h2>
              {description ? <p className="mt-0.5 text-body leading-5 text-muted">{description}</p> : null}
            </div>
          </div>
          {dismissible ? (
            <button
              type="button"
              data-close
              className="-mt-1 -mr-2 rounded-lg p-1.5 text-muted hover:bg-sunken hover:text-ink"
              onClick={onClose}
              aria-label="Close"
            >
              <Icon name="x" size={18} />
            </button>
          ) : null}
        </div>
        {/* Tall content scrolls inside the dialog; the title and the buttons stay on screen. */}
        {children ? (
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6 pt-3 pb-1 text-body text-ink-soft">{children}</div>
        ) : null}
        {footer ? (
          <div className="mt-4 flex shrink-0 flex-col-reverse gap-2 border-t border-[#e5e9f0] bg-[#f6f8fb] px-6 py-3 sm:flex-row sm:justify-end">
            <PopupFooterContext.Provider value={true}>{footer}</PopupFooterContext.Provider>
          </div>
        ) : (
          <div className="h-6 shrink-0" />
        )}
      </div>
    </div>,
    document.body,
  )
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  tone = 'danger',
  busy = false,
  onConfirm,
  onClose,
  children,
}) {
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      tone={tone === 'danger' ? 'danger' : 'neutral'}
      footer={
        <>
          {/* Destructive dialogs focus Cancel so Enter cannot confirm by accident. */}
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy} data-autofocus={tone === 'danger' ? true : undefined}>
            Cancel
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            loading={busy}
            onClick={onConfirm}
            data-autofocus={tone === 'danger' ? undefined : true}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  )
}

/* ---------- Data display ---------- */

export function SearchInput({ value, onChange, placeholder = 'Search', className = '', ...props }) {
  return (
    <div className={cx('relative min-w-0', className)}>
      <Icon name="search" size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-subtle" />
      <input
        type="search"
        className={cx(controlBase, controlTone(false), 'h-8 pr-7 pl-8 [&::-webkit-search-cancel-button]:hidden')}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        {...props}
      />
      {value ? (
        <button
          type="button"
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-subtle hover:text-ink"
          onClick={() => onChange('')}
          aria-label="Clear search"
        >
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </div>
  )
}

/*
 * `minWidth`: the table scrolls sideways inside its own wrapper below this width (the card and page do not). Without
 * one it is about 110px per column, at most 720px, so a short table fits a phone and a wide one keeps readable columns.
 */
/* 22.12.2026: `numberFrom` (rows before this page, usually `(page - 1) * limit`) puts the S.N. column in front, after a tick-box
   column. A list that already has its own S.N. column keeps it. */
const NUMBERED = /^(s\.? ?n\.?|s\. ?no\.?|sr\.? no\.?|#)$/i
function withNumbers(columns, rows, from) {
  if (
    from == null ||
    columns.some(
      (column) => column.key === 'sn' || column.key === 'sr' || (typeof column.header === 'string' && NUMBERED.test(column.header.trim())),
    )
  )
    return columns
  // a first column without a text heading is a tick box
  const at = columns[0] && (typeof columns[0].header !== 'string' || !columns[0].header.trim()) ? 1 : 0
  const number = {
    key: 'sn',
    header: 'S.N.',
    sticky: Boolean(columns[at]?.sticky && (at === 0 || columns[0].sticky)),
    width: 64,
    cell: (row) => <span className="text-muted tabular-nums">{from + rows.indexOf(row) + 1}</span>,
  }
  return [...columns.slice(0, at), number, ...columns.slice(at)]
}

/* 23.12.2026 (client): the column that says whose row it is stays in view while the rest scrolls sideways, after the S.N.
   `id: true` names it. Without that it is the first of the leading columns headed as an ID or number, else the first
   column that is not a date. A table with its own `sticky` columns keeps those; `id: false` on a column rules it out. */
const ID_HEAD = /\b(id|ids|no|number|code|ref|reference|utr)\b/i
const NOT_ID_HEAD = /mobile|phone|contact|account|acc\b|ifsc|pan\b|gst|cheque|no\. of|status|payments/i
const DATE_HEAD = /\b(date|month|day|time|period|created|on)\b/i
const headText = (column) => (typeof column.header === 'string' ? column.header : (column.header?.props?.label ?? '')).trim()
const isNumber = (column) => column.key === 'sn' || column.key === 'sr' || NUMBERED.test(headText(column))
function idColumn(columns) {
  if (columns.some((column) => column.sticky)) return -1
  const named = columns.findIndex((column) => column.id === true)
  if (named >= 0) return named
  const lead = columns
    .map((column, index) => ({ column, index, text: headText(column) }))
    .filter(({ column, text }) => text && !isNumber(column) && column.id !== false && !/sticky/.test(column.className || ''))
    .slice(0, 4)
  return (
    lead.find(({ text }) => ID_HEAD.test(text) && !NOT_ID_HEAD.test(text)) ??
    lead.find(({ text }) => !DATE_HEAD.test(text)) ?? { index: -1 }
  ).index
}

export function DataTable({ columns: given, rows, rowKey, loading = false, empty, onRowClick, skeletonRows = 6, minWidth, numberFrom }) {
  const columns = withNumbers(given, rows ?? [], numberFrom)
  const tableMin = minWidth ?? Math.min(720, Math.max(320, columns.length * 110))
  if (!loading && !rows?.length) {
    return empty || <EmptyState title="Nothing here yet" />
  }
  // Optional frozen columns: `sticky: true` + `width` (px) keep a leading column in place while the rest scrolls sideways.
  // Optional header bands: columns with the same `group` next to each other get one band above their headers.
  const lefts = []
  let acc = 0
  for (const column of columns) {
    lefts.push(column.sticky ? acc : undefined)
    if (column.sticky) acc += column.width ?? 120
  }
  const lastSticky = columns.reduce((last, column, index) => (column.sticky ? index : last), -1)
  const stickyStyle = (index) =>
    columns[index].sticky
      ? {
          position: 'sticky',
          left: lefts[index],
          width: columns[index].width,
          minWidth: columns[index].width,
          maxWidth: columns[index].width,
        }
      : undefined
  // 1px past the edge: with fractional screen scaling the scrolled text would show through a hairline otherwise.
  // The frozen S.N. and identifier (idColumn). On a phone only the identifier stays, so the data keeps its room.
  const idAt = idColumn(columns)
  const snAt = idAt < 0 ? -1 : columns.findIndex((column, index) => index < idAt && isNumber(column))
  const frozen = (index) =>
    index === idAt
      ? cx('-left-px', snAt >= 0 && 'sm:left-[55px]')
      : index === snAt
        ? 'w-14 min-w-14 max-w-14 sm:-left-px max-sm:static'
        : false
  const edge = (index) => (index === lastSticky || index === idAt) && 'shadow-[inset_-1px_0_0_var(--color-line,#e5e7eb)]'
  const hasGroups = columns.some((column) => column.group)
  const bands = []
  if (hasGroups) {
    columns.forEach((column, index) => {
      const prev = bands[bands.length - 1]
      if (column.group && prev && prev.group === column.group) prev.span += 1
      else bands.push({ group: column.group, span: 1, index })
    })
  }
  const headClass = (column, index, top) =>
    cx(
      'sticky z-10 border-b border-[#dfe5ee] bg-[#f4f6fa] px-3 py-2 text-caption font-semibold whitespace-nowrap text-ink-soft',
      top,
      (column.sticky || frozen(index)) && 'z-30',
      index === snAt ? 'w-14 min-w-14 max-w-14 sm:-left-px' : frozen(index),
      edge(index),
      column.align === 'right' && 'text-right',
      column.headerClassName,
    )

  return (
    <div className="scrollbar-thin min-h-0 w-full max-w-full min-w-0 flex-1 overflow-auto">
      <table className="w-full border-separate border-spacing-0 text-left text-body" style={{ minWidth: tableMin }}>
        <thead>
          {hasGroups ? (
            <>
              <tr>
                {bands.map((band) =>
                  band.group ? (
                    <th
                      key={`g-${band.index}`}
                      scope="colgroup"
                      colSpan={band.span}
                      className="sticky top-0 z-10 h-7 border-b border-l border-brand-100 bg-brand-100/80 px-3 py-1 text-center text-caption font-semibold whitespace-nowrap text-brand-800 backdrop-blur"
                    >
                      {band.group}
                    </th>
                  ) : (
                    <th
                      key={columns[band.index].key}
                      scope="col"
                      rowSpan={2}
                      style={stickyStyle(band.index)}
                      className={headClass(columns[band.index], band.index, 'top-0 align-bottom')}
                    >
                      {columns[band.index].header}
                    </th>
                  ),
                )}
              </tr>
              <tr>
                {columns.map((column, index) =>
                  column.group ? (
                    <th key={column.key} scope="col" className={headClass(column, index, 'top-7')}>
                      {column.header}
                    </th>
                  ) : null,
                )}
              </tr>
            </>
          ) : (
            <tr>
              {columns.map((column, index) => (
                <th key={column.key} scope="col" style={stickyStyle(index)} className={headClass(column, index, 'top-0')}>
                  {column.header}
                </th>
              ))}
            </tr>
          )}
        </thead>
        <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-line">
          {loading
            ? Array.from({ length: skeletonRows }, (_, index) => (
                <tr key={`skeleton-${index}`}>
                  {columns.map((column, columnIndex) => (
                    <td
                      key={column.key}
                      style={stickyStyle(columnIndex)}
                      className={cx(
                        'px-3 py-2.5',
                        column.sticky && 'z-[5] bg-white',
                        frozen(columnIndex) && cx('sticky z-[5] bg-white', frozen(columnIndex)),
                        edge(columnIndex),
                      )}
                    >
                      <Skeleton className={cx('h-4', columnIndex === 0 ? 'w-40' : 'w-20', column.align === 'right' && 'ml-auto')} />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  className={cx('group/row transition-colors', onRowClick ? 'cursor-pointer hover:bg-brand-50/50' : 'hover:bg-brand-50/30')}
                  onClick={
                    onRowClick
                      ? (event) => {
                          if (event.target.closest("a, button, input, select, [role='switch']")) return
                          onRowClick(row)
                        }
                      : undefined
                  }
                >
                  {columns.map((column, index) => (
                    <td
                      key={column.key}
                      style={stickyStyle(index)}
                      className={cx(
                        'px-3 py-2 align-middle',
                        column.sticky && 'z-[5] overflow-hidden text-ellipsis bg-white group-hover/row:bg-brand-50',
                        frozen(index) && cx('sticky z-[5] bg-white group-hover/row:bg-brand-50', frozen(index)),
                        edge(index),
                        column.align === 'right' && 'text-right',
                        column.className,
                      )}
                    >
                      {column.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  )
}

/** Page numbers to show: first, last and two either side of the current page, with gaps as "…". */
function pageWindow(current, pages) {
  const wanted = new Set([1, pages, current - 2, current - 1, current, current + 1, current + 2])
  const list = [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b)
  return list.flatMap((n, index) => (index && n - list[index - 1] > 1 ? [`gap-${n}`, n] : [n]))
}

/** `onLimit` adds a rows-per-page picker with the `limits` choices. */
export function Pagination({ page, limit, total, onPage, onLimit, limits = [10, 25, 50, 100] }) {
  const safeLimit = limit || 10
  const pages = Math.max(1, Math.ceil((total || 0) / safeLimit))
  const current = Math.min(page, pages)
  const from = total ? (current - 1) * safeLimit + 1 : 0
  const to = total ? Math.min(current * safeLimit, total) : 0

  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line bg-paper px-4 py-2 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <p>
          {total ? (
            <>
              Showing{' '}
              <span className="font-medium text-ink tabular-nums">
                {from}–{to}
              </span>{' '}
              of <span className="font-medium text-ink tabular-nums">{total}</span>
            </>
          ) : (
            'No results'
          )}
        </p>
        {onLimit ? (
          <label className="flex items-center gap-1.5">
            Rows per page
            <select
              className="h-7 rounded-md border border-line bg-paper px-1.5 text-xs text-ink focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100"
              value={safeLimit}
              onChange={(event) => onLimit(Number(event.target.value))}
            >
              {[...new Set([...limits, safeLimit])]
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
      </div>
      <nav className="flex flex-wrap items-center gap-1" aria-label="Pages">
        <Button variant="secondary" size="icon-sm" disabled={current <= 1} onClick={() => onPage(current - 1)} aria-label="Previous page">
          <Icon name="chevronLeft" size={14} />
        </Button>
        {pages > 1 ? (
          pageWindow(current, pages).map((n) =>
            typeof n === 'string' ? (
              <span key={n} className="px-1 text-subtle">
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => onPage(n)}
                aria-current={n === current ? 'page' : undefined}
                className={cx(
                  'h-7 min-w-7 rounded-md px-1.5 text-xs tabular-nums transition',
                  n === current ? 'bg-brand-600 font-medium text-white' : 'text-ink-soft hover:bg-sunken',
                )}
              >
                {n}
              </button>
            ),
          )
        ) : (
          <span className="px-1 tabular-nums">Page 1 of 1</span>
        )}
        <Button variant="secondary" size="icon-sm" disabled={current >= pages} onClick={() => onPage(current + 1)} aria-label="Next page">
          <Icon name="chevronRight" size={14} />
        </Button>
      </nav>
    </div>
  )
}

export function PersonCell({ name, secondary, to }) {
  const content = (
    <span className="flex min-w-0 items-center gap-2">
      <Avatar name={name} size={26} />
      <span className="min-w-0">
        <span className={cx('block truncate font-medium text-ink', to && 'group-hover:text-brand-700')}>{name}</span>
        {secondary ? <span className="block truncate text-xs text-muted">{secondary}</span> : null}
      </span>
    </span>
  )
  return to ? (
    <Link to={to} className="group block">
      {content}
    </Link>
  ) : (
    content
  )
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-body text-muted">
      <Spinner />
      {label}
    </div>
  )
}
