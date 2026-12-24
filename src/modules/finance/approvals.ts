// Two-stage approval on the client (SD, CLF, GST invoices): Submitted = pending at Finance (verify),
// Verified = pending at Admin (final approval). Which roles act at each stage comes from the server's approval chain
// (/finance/approval-chain), so the buttons match what the server allows. With the new access engine the approval chain
// finance.approval.<register> (Access control › Approval chains, /access/me chains) answers instead (canChain).
import { useEffect, useState } from 'react'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { useRole, type Action } from '@/lib/rbac'
import { useAccess, ownEntryOk } from '@/lib/access'
import { isNetworkCrm } from '@/lib/auth'
import { isTwoStage, type FinRec } from './lib'

export type Chain = { verify: string[]; approve: string[] }
export const DEFAULT_CHAIN: Chain = { verify: ['Finance Team'], approve: ['Super Admin', 'Admin'] }

let cache: Promise<Record<string, Chain>> | null = null
export const invalidateChains = () => {
  cache = null
}
export function loadChains() {
  if (isNetworkCrm()) return Promise.resolve<Record<string, Chain>>({}) // who approves is Dexter's own setting
  cache ??= get<{ items: ({ key: string } & Chain)[] }>('/finance/approval-chain')
    .then((r) => Object.fromEntries(r.items.map((i) => [i.key, { verify: i.verify, approve: i.approve }])))
    .catch(() => ({}) as Record<string, Chain>)
  return cache
}
export function useChain(key: string): Chain {
  const [chain, setChain] = useState<Chain>(DEFAULT_CHAIN)
  useEffect(() => {
    if (!isTwoStage(key)) return
    let live = true
    void loadChains().then((c) => live && c[key] && setChain(c[key]))
    return () => {
      live = false
    }
  }, [key])
  return chain
}

export type Stage = 'verify' | 'approve' | null
/** The decision a record waits for. */
export const stageOf = (r: FinRec, key: string): Stage =>
  r.status === 'Submitted' ? (isTwoStage(key) ? 'verify' : 'approve') : r.status === 'Verified' && isTwoStage(key) ? 'approve' : null

/** Can the current user take the stage's decision? (rights + chain role + maker / verifier rule) */
export function useStageRights(key: string, allow: (a: Action) => boolean) {
  const role = useRole()
  const chain = useChain(key)
  const access = useAccess()
  const me = getSession()?.userId
  return (r: FinRec) => {
    const stage = stageOf(r, key)
    if (!stage) return { stage, can: false, reason: '' }
    if (!ownEntryOk() && ([r.createdBy, r.submittedBy, r.correctedBy].includes(me) || (stage === 'approve' && r.verifiedBy === me)))
      return { stage, can: false, reason: r.verifiedBy === me ? 'You verified it' : 'Your record' }
    const rights = stage === 'verify' ? allow('Approve') || allow('Reject') : allow('Approve')
    const inChain =
      !isTwoStage(key) ||
      access.canChain(`finance.approval.${key}`, stage === 'verify' ? 'Verify' : 'Approve', () => chain[stage].includes(role))
    return {
      stage,
      can: rights && inChain,
      reason: rights && !inChain ? (stage === 'verify' ? 'Waiting for Finance' : 'Waiting for Admin') : '',
    }
  }
}
