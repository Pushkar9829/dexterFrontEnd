// All services, grouped by what the franchisee is trying to do, with one search box over everything.
import { useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import { SCREENS, useMobileNav, type ScreenId } from '../nav'
import { MEmpty, MList, MRow, MScreen, MSearch, MSection, MTile } from '../ui'

const GROUPS: { title: string; ids: ScreenId[] }[] = [
  { title: 'Daily cash work', ids: ['cbr', 'eod', 'cash-balance', 'indent-confirmation'] },
  { title: 'Money', ids: ['payout', 'accounts', 'transactions', 'downloads'] },
  { title: 'Problems & disputes', ids: ['complaints', 'chargeback', 'failed-txns'] },
  { title: 'Documents', ids: ['legal', 'uploads'] },
  { title: 'Help & news', ids: ['contact', 'broadcasts', 'alerts'] },
  { title: 'About', ids: ['profile', 'terms', 'privacy'] },
]

export default function More() {
  const { go } = useMobileNav()
  const [q, setQ] = useState('')
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return null
    const all = [...new Set(GROUPS.flatMap((g) => g.ids))]
    return all.filter((id) => {
      const m = SCREENS[id]
      const hay = `${m.title} ${m.short ?? ''} ${m.keywords ?? ''}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [q])

  return (
    <MScreen>
      <MSearch value={q} onChange={setQ} placeholder="Search services, e.g. EOD, GST, agreement" />
      {hits ? (
        hits.length ? (
          <MList>
            {hits.map((id) => {
              const m = SCREENS[id]
              return <MRow key={id} icon={m.icon} tone={m.tone} title={m.title} onClick={() => go(id)} />
            })}
          </MList>
        ) : (
          <MEmpty icon={SearchX} title={`Nothing matches “${q.trim()}”`} text="Try another word, or call the help desk." />
        )
      ) : (
        GROUPS.map((g) => (
          <MSection key={g.title} title={g.title}>
            <div className="grid grid-cols-3 gap-2.5">
              {g.ids.map((id) => {
                const m = SCREENS[id]
                return <MTile key={id} icon={m.icon} tone={m.tone} label={m.short ?? m.title} onClick={() => go(id)} />
              })}
            </div>
          </MSection>
        ))
      )}
    </MScreen>
  )
}
