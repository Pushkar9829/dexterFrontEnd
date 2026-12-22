// /franchisee-app (the franchisee mobile-app preview) is still the current screen, unchanged. That screen reads the
// first legal site straight away and crashes when the legal records have not loaded yet (e.g. opened directly), so
// this waits for them and shows a note instead of a blank page.
import { lazy } from 'react'
import { legalLoader, useLegal, useLegalLoad } from '@/data/legal'
import { Card, EmptyState, ErrorState, Loading } from '@/ds/ui'

const FranchiseeApp = lazy(() => import('./franchiseeApp/FranchiseeApp'))

export default function FranchiseeAppGate() {
  const load = useLegalLoad()
  const state = useLegal()
  if (state.sites.length) return <FranchiseeApp />
  if (load.error)
    return <ErrorState message={`Could not load the legal records: ${load.error}`} onRetry={() => void legalLoader.reload()} />
  if (!load.loaded || load.loading) return <Loading label="Loading the franchisee app…" />
  return (
    <Card>
      <EmptyState icon="inbox" title="No legal sites yet" description="The franchisee app preview needs at least one legal site." />
    </Card>
  )
}
