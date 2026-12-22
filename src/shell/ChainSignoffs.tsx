// Approval-chain sign-offs on a record page (RBAC phase 6). When the Super Admin adds extra sign-offs to a chain
// (engine 'new', Access control › Approval chains), an approval is only run by the LAST signer: earlier signers get a
// 202 "Your approval is recorded — waiting for …". This card lists the sign-offs collected so far and who signs next
// (GET /access/chains/:key/signoffs/:refId). It renders nothing when no sign-off is pending (the usual case, and
// always in legacy / shadow mode), so it can sit on every record page of a multi-sign workflow.
import { apiEnabled, get, isPendingApproval } from '@/lib/api'
import { Badge, Card, CardHeader } from '@/ds/ui'
import { fmtDateTime } from '@/lib/dates'
import { useApi } from '@/lib/useApi'

export type ChainSignoffItem = {
  binding: string
  label: string
  round: string
  signed: { stepId: string; label: string; name: string; at: string }[]
  waitingFor: { label: string; who: string[] } | null
  /** The requesting user already signed this transition (older backends: absent). */
  mySigned?: boolean
  /** The requesting user may sign the step it is waiting for (role / permission + maker-checker on the signatures). */
  canSignNext?: boolean
}
export type ChainSignoffsResponse = { chain: string; label: string; refId: string; items: ChainSignoffItem[] }

/** Sign-offs collected on a record (null when the backend is off or the user may not read them). */
export function useChainSignoffs(chain: string, refId: string | null | undefined, reloadKey: unknown = 0) {
  return useApi<ChainSignoffsResponse | null>(
    () =>
      apiEnabled && refId
        ? get<ChainSignoffsResponse>(`/access/chains/${encodeURIComponent(chain)}/signoffs/${encodeURIComponent(refId)}`).catch(() => null)
        : Promise.resolve(null),
    [chain, refId, reloadKey],
  )
}

const waitingText = (x: ChainSignoffItem) =>
  x.waitingFor ? `"${x.waitingFor.label}"${x.waitingFor.who.length ? ` (${x.waitingFor.who.join(', ')})` : ''}` : 'the next approver'

/**
 * Should this user's approve action for `binding` be hidden on the record? Only when a sign-off is pending on it
 * (an item with signatures and a step still waiting) and the user already signed it or may not sign the next step —
 * the server would answer 403. No item (nothing pending, always in legacy / shadow mode) → { hide: false }: the
 * screen's own button logic is unchanged.
 */
export function chainApproveState(
  data: ChainSignoffsResponse | null | undefined,
  binding = 'Approve',
): { hide: boolean; reason: string | null } {
  const x = data?.items.find((i) => i.binding === binding && i.signed.length && i.waitingFor)
  if (!x) return { hide: false, reason: null }
  if (x.mySigned) return { hide: true, reason: `You have signed — waiting for ${waitingText(x)}.` }
  if (x.canSignNext === false) return { hide: true, reason: `Waiting for ${waitingText(x)} — you are not an approver for this step.` }
  return { hide: false, reason: null }
}

/**
 * Sign-offs of the record + the approve-button state (chainApproveState) in one read. Pass `signoffs` to
 * <ChainSignoffs data={…}> on the same screen so the card does not read them again.
 */
export function useChainApproveState(chain: string, refId: string | null | undefined, binding = 'Approve', reloadKey: unknown = 0) {
  const r = useChainSignoffs(chain, refId, reloadKey)
  return { ...chainApproveState(r.data, binding), signoffs: r.data }
}

/** "Approval sign-offs" card: collected signatures + the step that must sign next. Hidden when nothing is pending. */
export function ChainSignoffs({
  chain,
  refId,
  reloadKey,
  className = '',
  data,
}: {
  chain: string
  refId: string | null | undefined
  reloadKey?: unknown
  className?: string
  /** Sign-offs already read by useChainApproveState (the card then does not read them itself). */
  data?: ChainSignoffsResponse | null
}) {
  const r = useChainSignoffs(chain, data === undefined ? refId : null, reloadKey)
  const items = ((data === undefined ? r.data : data)?.items ?? []).filter((x) => x.signed.length)
  if (!items.length) return null
  return (
    <Card className={className}>
      <CardHeader title="Approval sign-offs" description="Collected before the step runs — the last approver completes it." />
      <div className="space-y-3 px-4 py-3 text-body">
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
            {x.waitingFor && x.mySigned ? (
              <p className="mt-1 text-ink-soft">You have signed — waiting for {waitingText(x)}.</p>
            ) : x.waitingFor && x.canSignNext === false ? (
              <p className="mt-1 text-ink-soft">You are not an approver for "{x.waitingFor.label}".</p>
            ) : null}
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
