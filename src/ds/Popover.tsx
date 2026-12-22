// A button that opens a small panel under it; a click outside or Esc closes it (docs/ui-design-system.md, section 5a).
// For list filters use FiltersButton, for columns use ColumnsButton.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './ui'

export function Popover({
  label,
  icon,
  active = false,
  width = 240,
  align = 'left',
  children,
}: {
  label: ReactNode
  icon?: string
  active?: boolean
  width?: number
  align?: 'left' | 'right'
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative shrink-0">
      <Button
        variant="secondary"
        size="sm"
        icon={icon}
        iconRight="chevronDown"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={active ? 'border-brand-600 text-brand-700' : ''}
      >
        {label}
      </Button>
      {open ? (
        <div
          className={`absolute top-full z-40 mt-2 max-w-[calc(100vw-3rem)] rounded-xl border border-line bg-paper p-3 shadow-pop ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={{ width }}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  )
}
