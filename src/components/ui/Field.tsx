import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { Check, CircleAlert, Eye, EyeOff } from 'lucide-react'
import { cn } from '@/lib/cn'

export function Label({ children, required, htmlFor }: { children: ReactNode; required?: boolean; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-semibold text-ink">
      {children}
      {required && <span className="ml-0.5 text-brand-red">*</span>}
    </label>
  )
}

export function FieldMessage({ error, hint }: { error?: string; hint?: string }) {
  if (error) return <p className="mt-1.5 text-[12px] text-brand-red">{error}</p>
  if (hint) return <p className="mt-1.5 text-[12px] text-muted">{hint}</p>
  return null
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string
  required?: boolean
  error?: string
  hint?: string
  leading?: ReactNode
  trailing?: ReactNode
}

export function Input({ label, required, error, hint, leading, trailing, className, id, ...rest }: InputProps) {
  const fieldId = id ?? rest.name
  return (
    <div className={className}>
      {label && (
        <Label htmlFor={fieldId} required={required}>
          {label}
        </Label>
      )}
      <div
        className={cn(
          'flex h-[45px] items-center gap-3 rounded-lg border bg-white px-3.5 transition-shadow focus-within:ring-3',
          error ? 'border-brand-red focus-within:ring-red-100' : 'border-line focus-within:border-primary focus-within:ring-primary/10',
        )}
      >
        {leading}
        <input
          id={fieldId}
          {...rest}
          className="h-full w-full bg-transparent text-[14px] text-ink outline-none placeholder:text-muted/70"
        />
        {trailing ?? (error ? <CircleAlert size={18} className="shrink-0 text-brand-red" aria-hidden /> : null)}
      </div>
      <FieldMessage error={error} hint={hint} />
    </div>
  )
}

export function PasswordInput(props: Omit<InputProps, 'type' | 'trailing'>) {
  const [show, setShow] = useState(false)
  return (
    <Input
      {...props}
      type={show ? 'text' : 'password'}
      trailing={
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          className="text-primary"
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      }
    />
  )
}

export function PhoneInput(props: Omit<InputProps, 'leading' | 'type'>) {
  return (
    <Input
      {...props}
      type="tel"
      inputMode="numeric"
      maxLength={11}
      leading={<span className="border-r border-line pr-2.5 text-[14px] font-medium text-ink">+91</span>}
    />
  )
}

/** Pill segmented control (Phone | Email, Password | OTP, Yearly | Monthly). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  className,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div
      className={cn('grid gap-1 rounded-lg border border-line bg-surface p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            'h-8 rounded-md text-[13px] transition-colors',
            value === o.value
              ? 'bg-white font-semibold text-primary shadow-[0_2px_8px_-2px_rgba(16,24,40,0.18)]'
              : 'text-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Checkbox({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label?: ReactNode
  className?: string
}) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2.5 text-[12.5px] text-muted select-none', className)}>
      <span
        className={cn(
          'grid h-4 w-4 place-items-center rounded border transition-colors',
          checked ? 'border-primary bg-primary text-white' : 'border-line bg-white',
        )}
      >
        {checked && <Check size={11} strokeWidth={3} />}
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
