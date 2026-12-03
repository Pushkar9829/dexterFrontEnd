// Which franchise the TDS / WLA lists belong to. Franchisees see their own; Admin / Super Admin previewing the app
// get the demo franchise switch (same component as v1).
import { Building2 } from 'lucide-react'
import { MobileFrBar } from '@/pages/operations/eod2/MobileFrBar'
import { useMobileUser, useMyScope } from '@/pages/mobile/data/mobileSession'

export default function FranchiseBar() {
  const user = useMobileUser()
  const { frId, franchise, sites } = useMyScope()
  if (user?.isPreview) return <MobileFrBar />
  return (
    <div className="flex items-center gap-2.5 px-0.5 text-[12px] text-slate-500">
      <Building2 size={15} className="shrink-0 text-[#1e3f95]" />
      <span className="min-w-0 truncate">
        <b className="font-semibold text-slate-700">{franchise?.name ?? frId}</b> · {frId} · {sites.length} site{sites.length === 1 ? '' : 's'}
      </span>
    </div>
  )
}
