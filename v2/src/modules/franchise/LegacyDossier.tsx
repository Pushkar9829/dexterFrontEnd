import { lazy, Suspense } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { mergeFranchise, type ApiFranchise } from '@/data/network'
import { franchiseStore } from '@/data/franchises'
import { Alert, EmptyState, ErrorState, Loading, PageHeader } from '~/ds/ui'
import { useApi } from '~/lib/useApi'
import { isForbidden, message } from './shared'

// The current app's dossier screen, unchanged, moved to /franchise/master-data/:id/dossier (the old path now opens
// the v2 franchise record). The dossier reads the franchise from the shared registry store. Instead of reloading the
// whole network on every open (useMasterLoad(['network']) forced GET /franchises, all pages), only this franchise is
// read (GET /franchises/:id) and merged into the store. A 403 / 404 shows a message instead of the dossier's silent
// redirect to the franchise list.
const Dossier = lazy(() => import('@/pages/franchise/Dossier'))

type Load = { ok: true } | { ok: false; forbidden: boolean; notFound: boolean; text: string }

export default function LegacyDossier() {
  const { id = '' } = useParams()
  const frId = decodeURIComponent(id)
  const state = useApi<Load>(async () => {
    if (!apiEnabled) return franchiseStore.get().some((f) => f.id === frId) ? { ok: true } : { ok: false, forbidden: false, notFound: true, text: '' }
    try {
      mergeFranchise(await get<ApiFranchise>(`/franchises/${encodeURIComponent(frId)}`))
      return { ok: true }
    } catch (e) {
      const status = (e as { status?: number }).status
      return { ok: false, forbidden: isForbidden(e), notFound: status === 404, text: message(e) }
    }
  }, [frId])

  const back = [{ label: 'Master data', to: '/franchise/master-data' }, { label: frId, to: `/franchise/master-data/${encodeURIComponent(frId)}` }]
  if (state.error) return <ErrorState message={state.error} onRetry={state.reload} />
  if (!state.data) return <Loading label="Loading dossier…" />
  if (!state.data.ok) {
    const d = state.data
    return (
      <div>
        <PageHeader title="Dossier" breadcrumbs={back} />
        {d.forbidden ? (
          <EmptyState icon="lock" title="You cannot open this franchise" description="Your role has no access to this franchise record (Franchise › View or data scope). Ask an admin if you need it." action={<Link to="/franchise/master-data" className="text-body text-brand-700 hover:underline">Back to franchises</Link>} />
        ) : d.notFound ? (
          <EmptyState icon="search" title={`Franchise ${frId} not found`} description="It may have been removed, or the link is wrong." action={<Link to="/franchise/master-data" className="text-body text-brand-700 hover:underline">Back to franchises</Link>} />
        ) : (
          <ErrorState message={d.text} onRetry={state.reload} />
        )}
      </div>
    )
  }
  return (
    <>
      <Alert tone="warning" className="mb-3" title="Dossier data is stored in this browser only and may contain sample values; it is not the server record">
        The dossier form (bank account, IFSC, phone numbers and the other sections) is filled with generated values the first time it opens and is saved only in this browser. Check the{' '}
        <Link className="font-medium underline" to={`/franchise/master-data/${encodeURIComponent(frId)}`}>
          franchise record
        </Link>{' '}
        and the application for the real details.
      </Alert>
      <Suspense fallback={<Loading />}>
        <Dossier />
      </Suspense>
    </>
  )
}
