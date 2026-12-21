// Client 13.12.2026 (match Sumit's flow): Sumit's CBR page, two boxes (frontend-main pages/cbr/CbrHub.tsx).
import {
  Banknote,
  Landmark,
  type LucideIcon,
} from 'lucide-react'
import { SectionTrail } from '~/ds/SectionTrail'
import { HubTile, type HubTileTheme } from '@/components/ui/HubTile'

interface CbrTileConfig {
  title: string
  sub: string
  to: string
  Icon: LucideIcon
  theme: HubTileTheme
  tag: string
  badge: string
  actionText: string
  reportsCount?: string
}

const CBR_TILES: CbrTileConfig[] = [
  {
    title: 'CBR OVERVIEW',
    sub: 'Review consolidated datewise cash balance reports, site reconciliation, and daily denomination logs.',
    to: '/operations/cbr-overview',
    Icon: Landmark,
    theme: 'purple',
    tag: 'Cash Balancing',
    badge: 'Consolidated View',
    actionText: 'Open CBR Overview',
    reportsCount: '8 Reports',
  },
  {
    title: 'CASH REPLENISHMENT MANAGEMENT',
    sub: 'Track ATM cash replenishment cycles, indent requests, cash loading schedules, and verification records.',
    to: '/operations/cbr-register',
    Icon: Banknote,
    theme: 'emerald',
    tag: 'Replenishment Ops',
    badge: 'Active Operations',
    actionText: 'Manage Replenishment',
    reportsCount: '6 Reports',
  },
]

export default function CbrHub() {
  return (
    <div className="space-y-4 pb-12 max-w-[1080px]">
      <SectionTrail />

      <div className="mb-5 sm:mb-6 pt-1">
        <h1 className="text-stat sm:text-stat font-bold tracking-tight text-ink">CBR Module</h1>
        <p className="mt-1 text-body text-muted">
          Track cash balancing reports, site reconciliation, and cash replenishment operations in one place.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {CBR_TILES.map((tile) => (
          <HubTile key={tile.title} {...tile} />
        ))}
      </div>
    </div>
  )
}
