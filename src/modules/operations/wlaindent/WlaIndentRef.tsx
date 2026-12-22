// Read-only WLA Indent reference for the CBR / cash loading pages (client spec 14.11.2026): where the CBR shows
// "Issued Indent / Withdrawal Indent", the WLA indents of that ATM + date are listed as links to the WLA Indent page.
// CBR logic is unchanged; nothing renders without WLA Indent View rights or when the ATM has no indent that day.
import { useEffect, useState } from 'react'
import { apiEnabled, get } from '@/lib/api'
import { opsCan, opsMeIntelLoader } from '../intel/opsData'
import { fromPaise } from '@/lib/format'

type Ref = { indentId: string; status: string; indentAmountPaise: number; issuedAmountPaise?: number; withdrawnAmountPaise?: number }
const rs = (paise?: number | null) => fromPaise(paise)

/**
 * Read-only reference for CBR / cash loading pages ("Issued Indent / Withdrawal Indent"): the WLA indents of an ATM for
 * a date, each a link to the WLA Indent page. Renders nothing without WLA Indent View rights or when there is none.
 */
export function WlaIndentRef({ atmId, date }: { atmId?: string; date?: string }) {
  const [items, setItems] = useState<Ref[] | null>(null)
  opsMeIntelLoader.use()
  const allowed = opsCan('WLA Indent', 'View')
  useEffect(() => {
    if (!apiEnabled || !allowed || !atmId || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return setItems(null)
    let live = true
    get<{ items: Ref[] }>('/wla-indents/for-cbr', { atmId, date })
      .then((r) => live && setItems(r.items))
      .catch(() => live && setItems(null))
    return () => {
      live = false
    }
  }, [atmId, date, allowed])
  if (!items?.length) return null
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-muted">
      <span className="font-semibold text-ink-soft">Axis indent:</span>
      {items.map((x) => (
        <a
          key={x.indentId}
          href={`/operations/axis-indent?id=${encodeURIComponent(x.indentId)}`}
          target="_blank"
          rel="noreferrer"
          className="text-brand-700 hover:underline"
        >
          {x.indentId} · {x.status} · indent {rs(x.indentAmountPaise)}
          {x.issuedAmountPaise != null ? ` · issued ${rs(x.issuedAmountPaise)}` : ''}
          {x.withdrawnAmountPaise != null ? ` · withdrawn ${rs(x.withdrawnAmountPaise)}` : ''}
        </a>
      ))}
    </p>
  )
}
