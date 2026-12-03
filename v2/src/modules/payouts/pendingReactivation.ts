// Re-activation requests waiting for a checker, per plan code. API mode only: read from
// GET /payout/plans?reactivationPending=true (rows carry `pendingReactivation`), because the shared plans loader does
// not map the server's `reactivation` field. Used by the plan list (badge) and the plan page (no second request).
import { useEffect, useState } from 'react'
import { apiEnabled, get } from '@/lib/api'

export type PendingRx = { version: number; reason: string; requestedBy?: string; requestedByName: string; requestedAt: string }
type Row = { code: string; version: number; pendingReactivation?: PendingRx | null; reactivation?: Omit<PendingRx, 'version'> | null }

/** Map plan code → pending re-activation. Reloads when `reloadKey` changes (pass the plans array: it changes after every action). */
export function usePendingReactivations(reloadKey: unknown) {
  const [map, setMap] = useState<Map<string, PendingRx>>(() => new Map())
  useEffect(() => {
    if (!apiEnabled) return
    let live = true
    get<{ items: Row[] }>('/payout/plans', { reactivationPending: 'true', limit: 200 })
      .then((r) => {
        if (!live) return
        const m = new Map<string, PendingRx>()
        for (const p of r.items) {
          const rx = p.pendingReactivation ?? (p.reactivation ? { ...p.reactivation, version: p.version } : null)
          if (rx) m.set(p.code, rx)
        }
        setMap(m)
      })
      .catch(() => undefined) // advisory only: the plan page re-checks and the server refuses a second request
    return () => {
      live = false
    }
  }, [reloadKey])
  return map
}
