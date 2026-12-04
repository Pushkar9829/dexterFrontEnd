// One sidebar box, several pages: a switch at the top of each page moves between them (only the ones the role can
// open). Used where related pages share a box: TDS (compliance / letters), EOD (requests / history) and franchise
// registrations (applications / network / Apna app). Cash forecast keeps its own BM / FFM / ALF switch.
import { useNavigate } from 'react-router-dom'
import { routeBlock, useRole } from '@/lib/rbac'
import { Tabs } from '~/ds/kit'
import { opsAllows } from './opsGates'
import { serverBlock } from './serverGates'

export type SwitchItem = { to: string; label: string }

export const REGISTRATION_PAGES: SwitchItem[] = [
  { to: '/onboarding/applications', label: 'Applications' },
  { to: '/franchise/onboarding', label: 'Network registrations' },
  { to: '/franchise/apna-app', label: 'Apna app' },
]

export const EOD_PAGES: SwitchItem[] = [
  { to: '/operations/eod', label: 'EOD requests' },
  { to: '/operations/eod/overview', label: 'EOD history' },
]

export const TDS_PAGES: SwitchItem[] = [
  { to: '/finance/tds-compliance', label: 'TDS compliance' },
  { to: '/operations/tds', label: 'TDS letters' },
]

/** Items this role can open (the current page always stays). */
export function useSwitchItems(items: SwitchItem[], active: string) {
  const role = useRole()
  return items.filter((i) => i.to === active || (!routeBlock(i.to, role) && !serverBlock(i.to, role) && opsAllows(i.to, role)))
}

export function PageSwitch({ items, active, className = '' }: { items: SwitchItem[]; active: string; className?: string }) {
  const navigate = useNavigate()
  const shown = useSwitchItems(items, active)
  if (shown.length < 2) return null
  return (
    <div className={`mb-3 ${className}`}>
      <Tabs inline value={active} onChange={(v: string) => v !== active && navigate(v)} tabs={shown.map((i) => ({ value: i.to, label: i.label }))} />
    </div>
  )
}
