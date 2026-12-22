// Whole-network data for the network dashboards and the hierarchy tree. The current screens read the browser's copy
// of the network, sites and transfers (filled only when another screen happened to load them, else generated samples).
// v2 loads them fresh from the server first with the current app's own loaders (GET /franchises, /sites, /transfers,
// /exits, all pages) and then reads the same stores, so the maths (buildIndex, descendants) is the current app's.
import { useEffect, useState } from 'react'
import { loadNetwork, loadSites } from '@/data/network'
import { loadPortability } from './transfer/model'

export type NetLoad = { loading: boolean; error: string | null; sitesOk: boolean; reload: () => void }

export function useNetworkData(withPortability = true): NetLoad {
  const [state, setState] = useState<{ loading: boolean; error: string | null; sitesOk: boolean }>({
    loading: true,
    error: null,
    sitesOk: true,
  })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, error: null }))
    Promise.all([
      loadNetwork(true),
      loadSites(true).catch(() => false),
      withPortability ? loadPortability().then(() => true) : Promise.resolve(true),
    ])
      .then(([net, sites]) => {
        if (!alive) return
        if (net === false)
          setState({ loading: false, error: 'Your role cannot read the franchise network (Franchise › View).', sitesOk: !!sites })
        else setState({ loading: false, error: null, sitesOk: !!sites })
      })
      .catch((e: Error) => alive && setState({ loading: false, error: e.message || 'Could not load the network', sitesOk: false }))
    return () => {
      alive = false
    }
  }, [tick, withPortability])
  return { ...state, reload: () => setTick((t) => t + 1) }
}
