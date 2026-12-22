// Small "more" menu for a table row: a list of links, closed on outside click, Escape or after choosing.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/ds/ui'

export function Menu({ label, items, icon = 'externalLink' }: { label: string; items: { label: string; to: string }[]; icon?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  if (!items.length) return null
  return (
    <span ref={ref} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      <Button
        variant="ghost"
        size="icon-sm"
        icon={icon}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      />
      {open ? (
        <span
          role="menu"
          className="absolute top-full right-0 z-30 mt-1 w-56 rounded-md border border-line bg-paper p-1 text-left shadow-lg"
        >
          <span className="block px-2 pt-1 pb-1.5 text-caption font-medium text-muted">{label}</span>
          {items.map((m) => (
            <Link
              key={m.to + m.label}
              role="menuitem"
              to={m.to}
              onClick={() => setOpen(false)}
              className="block rounded px-2 py-1.5 text-body text-ink hover:bg-brand-50 hover:text-brand-700"
            >
              {m.label}
            </Link>
          ))}
        </span>
      ) : null}
    </span>
  )
}
