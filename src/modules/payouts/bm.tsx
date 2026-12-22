// Frame shared by the v2 Business Model screens: area tabs, data notice, header with the BM screen strip.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useBusiness } from '@/data/payout'
import { CRISP_SCOPE, PageHeader } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { AreaTabs, PayoutDataNotice } from './shared'

export const BM_SCREENS = [
  { value: 'sites', label: 'Sites', to: '/finance/business-model/sites' },
  { value: 'categories', label: 'Categories', to: '/finance/business-model/categories' },
  { value: 'payouts', label: 'Site payouts', to: '/finance/business-model/payouts' },
  { value: 'pnl', label: 'P&L', to: '/finance/business-model/pnl' },
  { value: 'expenses', label: 'Site expenses', to: '/finance/site-expenses' },
  { value: 'forecast', label: 'Cash forecast', to: '/operations/bm-cash-forecast' },
] as const

export function BmTabs({ current }: { current: (typeof BM_SCREENS)[number]['value'] }) {
  const navigate = useNavigate()
  const b = useBusiness()
  const count: Record<string, string | number | undefined> = {
    sites: b.bmSites.length,
    categories: b.bmCategories.length,
    payouts: b.bmPayouts.length,
  }
  return (
    <Tabs
      chips
      className="!mb-0"
      value={current}
      onChange={(v: string) => v !== current && navigate(BM_SCREENS.find((s) => s.value === v)!.to)}
      tabs={BM_SCREENS.map((s) => ({ value: s.value, label: s.label, count: count[s.value] }))}
    />
  )
}

/** `fill`: list screens — the page stays put, the sub line is cut to one line and only the table rows scroll. */
export function BmFrame({
  current,
  title,
  sub,
  meta,
  actions,
  breadcrumbs,
  fill = false,
  children,
}: {
  current?: (typeof BM_SCREENS)[number]['value']
  title: ReactNode
  sub?: string
  meta?: ReactNode
  actions?: ReactNode
  breadcrumbs?: { label: string; to: string }[]
  fill?: boolean
  children: ReactNode
}) {
  return (
    <div
      data-fill={fill || undefined}
      data-crisp-page
      className={`${fill ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'} ${CRISP_SCOPE}`}
    >
      <AreaTabs current="/finance/business-model" />
      <PayoutDataNotice />
      <PageHeader
        title={title}
        info={sub}
        meta={meta}
        actions={actions}
        breadcrumbs={breadcrumbs ?? [{ label: 'Business Model', to: '/finance/business-model' }]}
        singleLine={fill}
      />
      {current ? (
        <div className="mb-3 shrink-0">
          <BmTabs current={current} />
        </div>
      ) : null}
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-2' : 'space-y-3'}>{children}</div>
    </div>
  )
}
