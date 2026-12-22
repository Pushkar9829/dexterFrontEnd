// Transfer & Portability + Exit Management (spec §3.2 note, §3.4, §6, §25, §27).
// Business logic for this folder only. Shared records (TransferRequest / ExitRequest) live in
// portabilityStore (src/data/network.ts); everything the shared model has no field for (drafts,
// snapshots, reject reasons, override remarks, hand-over results) lives in portExtraStore below.
import { createStore } from '@/lib/store'
import { apiEnabled, get } from '@/lib/api'
import { type Tier } from '@/data/franchises'
import type { FileValue } from '@/components/ui/Form'
import {
  portabilityStore,
  type ExitRequest,
  type ParentKind,
  type ParentRef,
  type TransferRequest,
  type TransferScope,
  type TransferType,
} from '@/data/network'

// ── Extra state ──────────────────────────────────────────────────────────
export type Ref = { id: string; name: string } | null
export type Moved = { frId: string; name: string; from: ParentRef; to: ParentRef }

export type TransferDraft = {
  type: TransferType | ''
  subjectId: string
  targetId: string
  scope: TransferScope | ''
  memberIds: string[]
  siteIds: string[]
  reason: string
  noc: FileValue
  letter: FileValue
  supporting: FileValue
  emailRef: string
  correspondence: string
  effectiveDate: string
}
export type TransferMeta = {
  subjectKind?: SubjectKind
  memberIds?: string[] // SMF + scope 'MF': which MFs of the SMF move
  snapshot?: { curSmf: Ref; curMf: Ref; newSmf: Ref; newMf: Ref }
  overrideRemark?: string
  rejectReason?: string
  acceptRemark?: string
  approvedAt?: string
  moved?: Moved[]
  appliedAt?: string
}
export type ExitDraft = {
  frId: string
  reason: string
  effectiveDate: string
  targetKind: ParentKind | ''
  targetId: string
  remark: string
}
export type ExitMeta = {
  effectiveDate?: string
  requestedBy?: string
  remark?: string
  rejectReason?: string
  approvedAt?: string
  exitedAt?: string
  moved?: Moved[]
}
type Extra = {
  transferDraft: TransferDraft | null
  exitDraft: ExitDraft | null
  transferMeta: Record<string, TransferMeta>
  exitMeta: Record<string, ExitMeta>
}
export const portExtraStore = createStore<Extra>('dexter.portabilityExtra.v1', () => ({
  transferDraft: null,
  exitDraft: null,
  transferMeta: {},
  exitMeta: {},
}))

export function saveTransferDraft(d: TransferDraft | null) {
  portExtraStore.set((s) => ({ ...s, transferDraft: d }))
}
export function saveExitDraft(d: ExitDraft | null) {
  portExtraStore.set((s) => ({ ...s, exitDraft: d }))
}
export function patchTransferMeta(id: string, patch: Partial<TransferMeta>) {
  portExtraStore.set((s) => ({ ...s, transferMeta: { ...s.transferMeta, [id]: { ...s.transferMeta[id], ...patch } } }))
}
export function patchExitMeta(id: string, patch: Partial<ExitMeta>) {
  portExtraStore.set((s) => ({ ...s, exitMeta: { ...s.exitMeta, [id]: { ...s.exitMeta[id], ...patch } } }))
}

// ── Lookups ──────────────────────────────────────────────────────────────

// ── Transfer type rules (§6.1) ───────────────────────────────────────────
export type SubjectKind = 'SMF' | 'MF' | 'FR' | 'Team Leader'
export type TargetKind = 'SMF' | 'MF' | 'Team Leader' | 'Company'
export const TYPE_RULES: Record<TransferType, { subject: SubjectKind; target: TargetKind; scopes: TransferScope[] }> = {
  'MF to MF': { subject: 'MF', target: 'SMF', scopes: ['MF'] },
  'SMF to SMF': { subject: 'SMF', target: 'SMF', scopes: ['Entire Network', 'MF'] },
  'SMF to Team Leader': { subject: 'SMF', target: 'Team Leader', scopes: ['Entire Network', 'MF'] },
  'SMF to Company': { subject: 'SMF', target: 'Company', scopes: ['Entire Network', 'MF'] },
  'MF to Company': { subject: 'MF', target: 'Company', scopes: ['Entire Network', 'MF'] },
  'FR to FR/MF': { subject: 'FR', target: 'MF', scopes: ['FR', 'Selected Sites'] },
  'Team Leader to Company': { subject: 'Team Leader', target: 'Company', scopes: ['Entire Network', 'Selected Sites'] },
}
export const ALL_SCOPES: TransferScope[] = ['SMF', 'MF', 'FR', 'Selected Sites', 'Entire Network']

/** What a scope means for a given transfer type (shown under the scope picker). */
export function scopeHelp(type: TransferType, scope: TransferScope): string {
  const sub = TYPE_RULES[type].subject
  if (scope === 'Entire Network') {
    if (sub === 'SMF') return 'Every MF mapped to this SMF moves to the new parent; FRs and their sites move with their MF.'
    if (sub === 'MF') return 'Every FR under this MF is mapped directly to the new parent; the MF keeps its own mapping.'
    return 'Every MF / FR mapped to this Team Leader moves to the new parent.'
  }
  if (scope === 'MF')
    return sub === 'SMF' ? 'Only the MFs you select below move to the new parent.' : 'The MF itself (with its FRs) moves to the new parent.'
  if (scope === 'FR') return 'The franchise moves to the new parent with all of its sites.'
  if (scope === 'Selected Sites')
    return 'Site-level parents are not kept separately — the FR(s) owning the selected sites are remapped; the site list is recorded on the request and in history.'
  return ''
}

// ── Transfer mutations ───────────────────────────────────────────────────

// ── Exit mutations ───────────────────────────────────────────────────────

/** Hand-over target options when the exiting party has a network (§27 rule 9). */
export const HANDOVER_KINDS = (tier: Tier): ParentKind[] =>
  tier === 'Master' ? ['MF', 'SMF', 'Team Leader', 'Company'] : ['SMF', 'Team Leader', 'Company']

// ── API mode (backend /transfers, /exits) ────────────────────────────────
type ApiTransfer = Omit<TransferRequest, 'id' | 'requestedOn' | 'adminApproval' | 'emailRef' | 'correspondence'> & {
  transferId: string
  requestedOn: string
  emailRef?: string
  correspondence?: string
  adminApproval?: { by: string; at: string; decision: 'Approved' | 'Rejected'; remark: string }
}
type ApiExit = Omit<ExitRequest, 'id' | 'tier'> & { exitId: string; tier: string }
const toTransfer = (t: ApiTransfer): TransferRequest => ({
  ...t,
  id: t.transferId,
  emailRef: t.emailRef ?? '',
  correspondence: t.correspondence ?? '',
  documents: { ...t.documents, supporting: t.documents?.supporting ?? [] },
  log: t.log ?? [],
})
const toExit = (e: ApiExit): ExitRequest => ({ ...e, id: e.exitId, tier: e.tier as Tier, log: e.log ?? [] })

export async function loadPortability() {
  if (!apiEnabled) return
  const [t, e] = await Promise.all([
    get<{ items: ApiTransfer[] }>('/transfers', { limit: 200, sort: '-requestedOn' }),
    get<{ items: ApiExit[] }>('/exits', { limit: 200, sort: '-requestedOn' }),
  ])
  portabilityStore.set({ transfers: t.items.map(toTransfer), exits: e.items.map(toExit) })
}
