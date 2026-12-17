// Approval-chain sign-offs on a record page (RBAC phase 6). When the Super Admin adds extra sign-offs to a chain
// (engine 'new', Access control › Approval chains), an approval is only run by the LAST signer: earlier signers get a
// 202 "Your approval is recorded — waiting for …". This card lists the sign-offs collected so far and who signs next
// (GET /access/chains/:key/signoffs/:refId). It renders nothing when no sign-off is pending (the usual case, and
// always in legacy / shadow mode), so it can sit on every record page of a multi-sign workflow.
import { apiEnabled, get, isPendingApproval } from '@/lib/api'
import { Badge, Card, CardHeader } from '~/ds/ui'
import { fmtDateTime } from '~/lib/dates'
import { useApi } from '~/lib/useApi'

export type ChainSignoffItem = {
  binding: string
  label: string
  round: string
  signed: { stepId: string; label: string; name: string; at: string }[]
  waitingFor: { label: string; who: string[] } | null
}
export type ChainSignoffsResponse = { chain: string; label: string; refId: string; items: ChainSignoffItem[] }

/** Sign-offs collected on a record (null when the backend is off or the user may not read them). */
export function useChainSignoffs(chain: string, refId: string | null | undefined, reloadKey: unknown = 0) {
  return useApi<ChainSignoffsResponse | null>(
    () => (apiEnabled && refId ? get<ChainSignoffsResponse>(`/access/chains/${encodeURIComponent(chain)}/signoffs/${encodeURIComponent(refId)}`).catch(() => null) : Promise.resolve(null)),
    [chain, refId, reloadKey],
  )
}

/** "Approval sign-offs" card: collected signatures + the step that must sign next. Hidden when nothing is pending. */
export function ChainSignoffs({ chain, refId, reloadKey, className = '' }: { chain: string; refId: string | null | undefined; reloadKey?: unknown; className?: string }) {
  const r = useChainSignoffs(chain, refId, reloadKey)
  const items = (r.data?.items ?? []).filter((x) => x.signed.length)
  if (!items.length) return null
  return (
    <Card className={className}>
      <CardHeader title="Approval sign-offs" description="Collected before the step runs — the last approver completes it." />
      <div className="space-y-3 px-4 py-3 text-[13px]">
        {items.map((x) => (
          <div key={x.binding}>
            <p className="font-medium text-ink">{x.label}</p>
            <ul className="mt-1 space-y-0.5">
              {x.signed.map((g) => (
                <li key={`${g.stepId}-${g.at}`} className="flex flex-wrap items-center gap-2">
                  <Badge tone="success" dot>
                    Signed
                  </Badge>
                  <span>
                    {g.label} — <span className="font-medium">{g.name}</span>
                  </span>
                  <span className="text-ink-soft">{fmtDateTime(g.at)}</span>
                </li>
              ))}
              {x.waitingFor ? (
                <li className="flex flex-wrap items-center gap-2">
                  <Badge tone="warning" dot>
                    Waiting
                  </Badge>
                  <span>
                    {x.waitingFor.label}
                    {x.waitingFor.who.length ? <span className="text-ink-soft"> — {x.waitingFor.who.join(', ')}</span> : null}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>
        ))}
      </div>
    </Card>
  )
}

/**
 * For a screen's catch block after an approve call: a 202 "recorded, waiting for the next approver" is not a failure.
 * Shows the message (unless `toasted`: opsApi / bizApi apiCall already showed it as an info toast), calls `refresh`
 * (re-read the record + sign-offs) and returns true; any other error → false (the caller handles it as before).
 */
export function handlePendingApproval(e: unknown, refresh?: () => void, notify?: (text: string) => void): boolean {
  if (!isPendingApproval(e)) return false
  notify?.(e.message)
  refresh?.()
  return true
}
