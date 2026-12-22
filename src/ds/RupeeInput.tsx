// The ₹ amount box (docs/ui-design-system.md, section 5a). One look; pick the one that matches how the amount is kept:
//   MoneyInput      paise, or null when empty (the usual one)
//   GroupedMoney    paise, 0 when empty, shows 1,00,000 grouping when not being typed in (payout plans)
//   RupeeText       the typed text itself; the page checks it on Save with parseRupees
// `cell` is the tighter form for an amount typed inside a table row: right aligned, no ₹ (the heading says it).
import { useState } from 'react'
import { cx } from './cx'
import { fromPaise, toPaise } from './format'
import { Input } from './ui'

type Common = {
  id?: string
  invalid?: boolean
  disabled?: boolean
  placeholder?: string
  className?: string
  cell?: boolean
  'aria-label'?: string
}
type BoxProps = Common & { value: string; onText: (text: string) => void; onFocus?: () => void; onBlur?: () => void }

function RupeeBox({ value, onText, className, cell = false, placeholder = '0', ...rest }: BoxProps) {
  return (
    <div className={cx('relative', className)}>
      {cell ? null : <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-body text-muted">₹</span>}
      <Input
        inputMode="decimal"
        className={cx('tabular-nums', cell ? 'h-8! px-2! text-right text-label!' : 'pl-6')}
        value={value}
        placeholder={placeholder}
        onChange={(e: React.ChangeEvent<HTMLInputElement>) => onText(e.target.value)}
        {...rest}
      />
    </div>
  )
}

export function MoneyInput({
  value,
  onChange,
  ...rest
}: Common & { value: number | null | undefined; onChange: (paise: number | null) => void }) {
  const [text, setText] = useState(fromPaise(value))
  const [last, setLast] = useState(value)
  if (value !== last) {
    setLast(value)
    if (toPaise(text) !== value) setText(fromPaise(value))
  }
  return (
    <RupeeBox
      {...rest}
      value={text}
      onText={(typed) => {
        const next = typed.replace(/[^\d.]/g, '')
        setText(next)
        const paise = toPaise(next)
        onChange(Number.isNaN(paise) ? null : paise)
      }}
    />
  )
}

/** `format` writes the amount when the box is not being typed in. */
export function GroupedMoney({
  value,
  onChange,
  format,
  ...rest
}: Common & { value: number; onChange: (paise: number) => void; format: (paise: number) => string }) {
  const [text, setText] = useState<string | null>(null)
  return (
    <RupeeBox
      {...rest}
      value={text ?? (value ? format(value) : '')}
      onFocus={() => setText(value ? String(value / 100) : '')}
      onBlur={() => setText(null)}
      onText={(typed) => {
        const t = typed.replace(/[^\d.]/g, '')
        setText(t)
        const n = Number(t || 0)
        if (!Number.isNaN(n)) onChange(Math.round(n * 100))
      }}
    />
  )
}

export function RupeeText({ onChange, ...rest }: Common & { value: string; onChange: (text: string) => void }) {
  return <RupeeBox {...rest} onText={onChange} />
}
