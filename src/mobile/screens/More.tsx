// All services, grouped by what the franchisee is trying to do, with one search box over everything.
import { useMemo, useState } from 'react'
import { SearchX } from 'lucide-react'
import { SCREENS, useMobileNav, useScreenAccess, type ScreenId } from '../nav'
import { MEmpty, MList, MRow, MScreen, MSearch, MSection, MTile } from '../ui'

const GROUPS: { title: string; ids: ScreenId[] }[] = [
  { title: 'My organisation', ids: ['network', 'team'] },
  {
    title: 'ATM operations',
    ids: ['journey', 'operations', 'cbr', 'eod', 'alf', 'cash-balance', 'indent-confirmation', 'sf-forecast', 'rp-rolls'],
  },
  { title: 'Money', ids: ['payout', 'accounts', 'transactions', 'downloads'] },
  { title: 'Problems & disputes', ids: ['complaints', 'chargeback', 'failed-txns'] },
  { title: 'Documents', ids: ['legal', 'uploads'] },
  { title: 'Help & news', ids: ['contact', 'broadcasts', 'alerts'] },
  { title: 'About', ids: ['profile', 'terms', 'privacy'] },
]

export default function More() {
  const { go, params } = useMobileNav()
  const allowed = useScreenAccess()
  const [q, setQ] = useState('')
  const focus = params.get('search') === '1'
  const hits = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return null
    const all = [...new Set(GROUPS.flatMap((g) => g.ids))].filter(allowed)
    return all.filter((id) => {
      const m = SCREENS[id]
      const hay = `${m.title} ${m.short ?? ''} ${m.keywords ?? ''}`.toLowerCase()
      return words.every((w) => hay.includes(w))
    })
  }, [q, allowed])

  return (
    <MScreen>
      <MSearch value={q} onChange={setQ} autoFocus={focus} placeholder="Search modules, pages, features, e.g. EOD, GST, PVC" />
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
        GROUPS.map((g) => ({ ...g, ids: g.ids.filter(allowed) }))
          .filter((g) => g.ids.length)
          .map((g) => (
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
