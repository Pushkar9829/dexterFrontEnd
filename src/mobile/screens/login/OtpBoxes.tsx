// Six one-digit boxes for a sign-in code: auto-advance, Backspace steps back, paste / SMS auto-fill spread the
// digits across the boxes, numeric keyboard on phones.
import { useEffect, useRef } from 'react'
import { cx } from '@/mobile/ui'

export const OTP_LEN = 6
export const emptyOtp = () => Array.from({ length: OTP_LEN }, () => '')

export function OtpBoxes({
  value,
  onChange,
  invalid,
  disabled,
  autoFocus = true,
}: {
  value: string[]
  onChange: (next: string[]) => void
  invalid?: boolean
  disabled?: boolean
  autoFocus?: boolean
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus()
  }, [autoFocus])

  const spread = (from: number, digits: string) => {
    const next = [...value]
    digits
      .slice(0, OTP_LEN - from)
      .split('')
      .forEach((d, i) => (next[from + i] = d))
    onChange(next)
    refs.current[Math.min(from + digits.length, OTP_LEN - 1)]?.focus()
  }

  const change = (i: number, raw: string) => {
    const digits = raw.replace(/\D/g, '')
    // Several digits at once (fast typing, SMS auto-fill, paste into one box): spread them from this box on.
    if (digits.length > 1) return spread(i, digits)
    const next = [...value]
    next[i] = digits.slice(-1)
    onChange(next)
    if (next[i] && i < OTP_LEN - 1) refs.current[i + 1]?.focus()
  }

  return (
    <div
      className="flex justify-between gap-2"
      onPaste={(e) => {
        const text = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, OTP_LEN)
        if (!text) return
        e.preventDefault()
        const arr = text.split('')
        while (arr.length < OTP_LEN) arr.push('')
        onChange(arr)
        refs.current[Math.min(text.length, OTP_LEN - 1)]?.focus()
      }}
    >
      {value.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={OTP_LEN}
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          aria-label={`Digit ${i + 1} of ${OTP_LEN}`}
          value={d}
          disabled={disabled}
          onFocus={(e) => e.target.select()}
          onChange={(e) => change(i, e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowLeft' && i > 0) refs.current[i - 1]?.focus()
            if (e.key === 'ArrowRight' && i < OTP_LEN - 1) refs.current[i + 1]?.focus()
          }}
          className={cx(
            'h-14 w-full min-w-0 rounded-xl border-2 bg-white text-center text-[22px] font-bold text-slate-900 tabular-nums outline-none transition focus:border-[#1453ca] focus:ring-4 focus:ring-[#1453ca]/10 disabled:bg-slate-50',
            invalid ? 'border-rose-300' : d ? 'border-[#bed7fa]' : 'border-slate-200',
          )}
        />
      ))}
    </div>
  )
}
