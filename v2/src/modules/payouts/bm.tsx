// Frame shared by the v2 Business Model screens: area tabs, data notice, header with the BM screen strip.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBusiness } from '@/data/payout'
import { PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { AreaTabs, PayoutDataNotice } from './shared'

export const BM_SCREENS = [
  { value: 'sites', label: 'Sites', to: '/finance/payouts/business/sites' },
  { value: 'categories', label: 'Categories', to: '/finance/payouts/business/categories' },
  { value: 'payouts', label: 'Site payouts', to: '/finance/payouts/business/payouts' },
  { value: 'pnl', label: 'P&L', to: '/finance/payouts/business/pnl' },
  { value: 'expenses', label: 'Site expenses', to: '/operations/site-expenses' },
  { value: 'forecast', label: 'Cash forecast', to: '/operations/bm-cash-forecast' },
] as const

export function BmTabs({ current }: { current: (typeof BM_SCREENS)[number]['value'] }) {
  const navigate = useNavigate()
  const b = useBusiness()
  const count: Record<string, string | number | undefined> = { sites: b.bmSites.length, categories: b.bmCategories.length, payouts: b.bmPayouts.length }
  return <Tabs inline value={current} onChange={(v: string) => v !== current && navigate(BM_SCREENS.find((s) => s.value === v)!.to)} tabs={BM_SCREENS.map((s) => ({ value: s.value, label: s.label, count: count[s.value] }))} />
}

export function BmFrame({ current, title, sub, meta, actions, breadcrumbs, children }: { current?: (typeof BM_SCREENS)[number]['value']; title: ReactNode; sub?: ReactNode; meta?: ReactNode; actions?: ReactNode; breadcrumbs?: { label: string; to: string }[]; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <AreaTabs current="/finance/payouts/business" />
      <PayoutDataNotice />
      {current ? <div className="mb-3"><BmTabs current={current} /></div> : null}
      <PageHeader title={title} meta={meta} actions={actions} breadcrumbs={breadcrumbs} />
      {sub ? <p className="-mt-2 mb-3 text-[13px] text-muted">{sub}</p> : null}
      <div className="space-y-3">{children}</div>
    </div>
  )
}
