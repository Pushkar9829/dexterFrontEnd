// One sidebar box, several pages: a switch at the top of each page moves between them (only the ones the role can
// open). Used where related pages share a box: TDS (compliance / letters), EOD (requests / history) and franchise
// registrations (applications / network / Apna app). Cash forecast keeps its own BM / FFM / ALF switch.
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { Tabs } from '~/ds/kit'
import { linkGate } from './access'

export type SwitchItem = { to: string; label: string }

export const REGISTRATION_PAGES: SwitchItem[] = [
  { to: '/franchise/registrations', label: 'Applications' },
  { to: '/franchise/network-registrations', label: 'Network registrations' },
  { to: '/projects/apna-app', label: 'Apna app' },
]

export const EOD_PAGES: SwitchItem[] = [
  { to: '/operations/crm-eod-request', label: 'EOD requests' },
  { to: '/operations/crm-eod-request/history', label: 'EOD history' },
]

export const TDS_PAGES: SwitchItem[] = [
  { to: '/finance/tds-compliance', label: 'TDS compliance' },
  { to: '/operations/tds-letters', label: 'TDS letters' },
]

/** Items this role can open (the current page always stays). */
export function useSwitchItems(items: SwitchItem[], active: string) {
  const role = useRole()
  return items.filter((i) => i.to === active || linkGate(i.to, role))
}

export function PageSwitch({ items, active, className = '' }: { items: SwitchItem[]; active: string; className?: string }) {
  const navigate = useNavigate()
  const shown = useSwitchItems(items, active)
  if (shown.length < 2) return null
  return (
    <div className={`mb-3 ${className}`}>
      {/* 19.12.2026 (design system): page switches use the grey chip tabs */}
      <Tabs chips className="!mb-0" value={active} onChange={(v: string) => v !== active && navigate(v)} tabs={shown.map((i) => ({ value: i.to, label: i.label }))} />
    </div>
  )
}
