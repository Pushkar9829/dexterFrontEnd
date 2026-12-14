// Client 14.12.2026 (match Sumit's flow): Sumit's Cash Loading page, two boxes (frontend-main pages/operations/CashLoadingHub.tsx).
// Old links of the form /operations/cash-loading?record=ID still open the register with that record.
import { Link, useSearchParams } from 'react-router-dom'
import { Banknote, ChevronRight, FileSpreadsheet, Home, type LucideIcon } from 'lucide-react'
import { HubTile, type HubTileTheme } from '@/components/ui/HubTile'
import type { ReactNode } from 'react'

interface CashLoadingTileConfig {
  title: string
  sub: string
  to: string
  Icon: LucideIcon
  theme: HubTileTheme
  tag: string
  badge: string
  actionText: string
}

const CASH_LOADING_TILES: CashLoadingTileConfig[] = [
  {
    title: 'OVERVIEW',
    sub: 'Review consolidated cash replenishment metrics, terminal vault balances, dispense totals, and register overview.',
    to: '/operations/cash-loading/overview',
    Icon: FileSpreadsheet,
    theme: 'blue',
    tag: 'Register Analytics',
    badge: 'Register Overview',
    actionText: 'View Register Overview',
  },
  {
    title: 'CASH LOADING REGISTER',
    sub: 'Access the consolidated cash loading register, verify machine balances, and create new cash loading entries.',
    to: '/operations/cash-loading/register',
    Icon: Banknote,
    theme: 'amber',
    tag: 'Cash Ops & Vault',
    badge: 'Loading Register',
    actionText: 'Open Cash Register',
  },
]

export default function CashLoadingHub({ register }: { register: ReactNode }) {
  const [params] = useSearchParams()
  if (params.get('record')) return <>{register}</>
  return (
    <div className="space-y-4 pb-12 max-w-[1080px]">
      <div className="flex items-center gap-1.5 text-[12px] text-slate-500">
        <Home size={14} className="text-slate-400 shrink-0" />
        <Link to="/dashboard" className="hover:text-[#0066FF] transition-colors">
          Workspace
        </Link>
        <ChevronRight size={12} className="text-slate-400" />
        <Link to="/operations" className="hover:text-[#0066FF] transition-colors">
          Operations
        </Link>
        <ChevronRight size={12} className="text-slate-400" />
        <span className="font-semibold text-slate-800">Cash Loading Register</span>
      </div>

      <div className="mb-5 sm:mb-6 pt-1">
        <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-ink">Cash Loading Module</h1>
        <p className="mt-1 text-[13px] text-muted">
          Choose between the Self Funding (SF) system overview report and the consolidated cash loading register.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        {CASH_LOADING_TILES.map((tile) => (
          <HubTile key={tile.title} {...tile} />
        ))}
      </div>
    </div>
  )
}
