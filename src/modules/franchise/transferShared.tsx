// Shared pieces for the v2 transfer / exit lists and records: server types, tones, a cached franchise lookup (names,
// parents and mapping history for the ids a transfer mentions, without loading the whole network), the workflow
// stepper and the activity log.
import { cx } from '@/ds/cx'
import { onLiveChange } from '@/lib/live'
import { useEffect, useState } from 'react'
import { get } from '@/lib/api'
import { COMPANY, TEAM_LEADERS, TRANSFER_TYPES, type TransferScope, type TransferType, TRANSFER_STAGES } from '@/data/network'
import { Timeline } from '@/ds/Timeline'
import { Badge } from '@/ds/ui'
import type { ApiFranchise, ParentRef } from './shared'

export type TransferStatus = 'Pending' | 'Under Review' | 'Approved' | 'Rejected' | 'Completed'
export const TRANSFER_STATUSES: TransferStatus[] = ['Pending', 'Under Review', 'Approved', 'Rejected', 'Completed']
export const TRANSFER_TYPE_LIST: TransferType[] = TRANSFER_TYPES.map((t) => t.type)

export type LogEntry = { at: string; by: string; text: string }
export type ApiTransfer = {
  transferId: string
  type: TransferType
  requestedOn: string
  requestedBy: string
  subjectIds: string[]
  siteIds: string[]
  memberIds?: string[]
  targetFrId?: string
  scope: TransferScope
  current: ParentRef
  next: ParentRef
  reason: string
  documents: { noc?: string; requestLetter?: string; supporting?: string[] }
  emailRef?: string
  correspondence?: string
  crmVerified: boolean
  crmVerifiedBy?: string
  newParentAccepted: boolean
  adminApproval?: { by: string; at: string; decision: 'Approved' | 'Rejected'; remark: string }
  nocOverride: boolean
  effectiveDate: string
  stage: number
  status: TransferStatus
  result?: { remapped?: string[]; sitesMoved?: string[] }
  log?: LogEntry[]
}

export type ExitStatus = 'Requested' | 'Under Review' | 'Approved' | 'Rejected' | 'Exited'
export const EXIT_STATUSES: ExitStatus[] = ['Requested', 'Under Review', 'Approved', 'Rejected', 'Exited']
export const HANDOVER = ['SMF', 'MF', 'Team Leader', 'Company', 'None'] as const
export type ApiExit = {
  exitId: string
  frId: string
  tier: string
  requestedOn: string
  requestedBy?: string
  reason: string
  effectiveDate?: string
  remark?: string
  networkTo?: ParentRef
  settlementCleared: boolean
  documentsReturned: boolean
  nocIssued: boolean
  status: ExitStatus
  approvedBy?: string
  decidedAt?: string
  result?: { remapped?: string[] }
  log?: LogEntry[]
}

export const refLabel = (r?: { id: string; name?: string } | null) => (r ? `${r.name || r.id} (${r.id})` : '—')
export const isFinal = (t: ApiTransfer) => t.status === 'Rejected' || t.status === 'Completed'
export const stageOf = (t: ApiTransfer) => Math.min(t.stage ?? 0, TRANSFER_STAGES.length - 1)
export const stageText = (t: ApiTransfer) => (t.status === 'Completed' ? 'History Preserved' : TRANSFER_STAGES[stageOf(t)])

// ── Franchise lookup (cached per session) ──
type FrFull = ApiFranchise & {
  mappingHistory?: {
    id: string
    from?: ParentRef
    to: ParentRef
    at: string
    by: string
    approvedBy?: string
    reason: string
    transferId?: string
  }[]
}
const cache = new Map<string, Promise<FrFull | null>>()
onLiveChange(() => cache.clear())
const special = (id: string) => id === COMPANY.id || TEAM_LEADERS.some((t) => t.id === id)
/** One franchise (cached); null for Team Leaders, the company and ids the role cannot read. */
export function lookupFranchise(id: string, fresh = false): Promise<FrFull | null> {
  if (!id || special(id)) return Promise.resolve(null)
  if (fresh || !cache.has(id))
    cache.set(
      id,
      get<FrFull>(`/franchises/${encodeURIComponent(id)}`).catch(() => null),
    )
  return cache.get(id)!
}
/** Forget cached franchises (after an approval remaps them). */
export const forgetFranchises = (ids: string[]) => ids.forEach((id) => cache.delete(id))

/** Load the franchises for these ids; returns a map (missing ids are absent until loaded). */
export function useFranchiseLookup(ids: string[]) {
  const key = [...new Set(ids.filter(Boolean))].sort().join('|')
  const [map, setMap] = useState<Record<string, FrFull | null>>({})
  useEffect(() => {
    let alive = true
    const list = key ? key.split('|') : []
    // Small batches so a long list does not fire hundreds of requests at once.
    ;(async () => {
      for (let i = 0; i < list.length; i += 8) {
        const part = list.slice(i, i + 8)
        const got = await Promise.all(part.map((id) => lookupFranchise(id).then((f) => [id, f] as const)))
        if (!alive) return
        setMap((m) => ({ ...m, ...Object.fromEntries(got) }))
      }
    })()
    return () => {
      alive = false
    }
  }, [key])
  return map
}
/** Name for an id: company, Team Leader, loaded franchise, else the id itself. */
export function nameFrom(map: Record<string, FrFull | null>, id: string) {
  if (id === COMPANY.id) return COMPANY.name
  const tl = TEAM_LEADERS.find((t) => t.id === id)
  if (tl) return tl.name
  return map[id]?.name ?? id
}

/** SMF above a parent (the SMF itself, or the SMF an MF reports to), as the current screens show it. */
function smfAbove(ref: ParentRef | undefined, map: Record<string, FrFull | null>) {
  if (!ref) return null
  if (ref.kind === 'SMF') return { id: ref.id, name: ref.name || nameFrom(map, ref.id) }
  if (ref.kind === 'MF') {
    const p = map[ref.id]?.parent
    if (p?.kind === 'SMF') return { id: p.id, name: p.name || p.id }
  }
  return null
}
export function mappingView(t: Pick<ApiTransfer, 'current' | 'next'>, map: Record<string, FrFull | null>) {
  return {
    curSmf: smfAbove(t.current, map),
    curMf: t.current?.kind === 'MF' ? { id: t.current.id, name: t.current.name } : null,
    newSmf: smfAbove(t.next, map),
    newMf: t.next?.kind === 'MF' ? { id: t.next.id, name: t.next.name } : null,
  }
}
/** Ids whose franchise record the mapping view needs (MF parents, to find their SMF). */
export const mappingIds = (t: Pick<ApiTransfer, 'current' | 'next'>) => [t.current, t.next].filter((r) => r?.kind === 'MF').map((r) => r.id)

// ── UI ──

/** Activity log, newest first. */
export function ActivityLog({ log }: { log?: LogEntry[] }) {
  return <Timeline className="px-4 py-3" oldestFirst empty="No activity recorded." items={log ?? []} />
}

/** Checkbox row used for checklists. */
export function CheckRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  disabled?: boolean
  onChange: (v: boolean) => void
}) {
  return (
    <label
      className={cx(
        'flex items-center gap-2 rounded-md border border-line px-3 py-2 text-body',
        disabled ? 'opacity-60' : 'cursor-pointer hover:bg-surface',
      )}
    >
      <input
        type="checkbox"
        className="h-4 w-4 accent-brand-600"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="text-ink">{label}</span>
    </label>
  )
}

export const OverrideBadge = () => <Badge tone="violet">NOC override</Badge>
