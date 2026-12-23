// Payout run actions for the v2 screens. API mode: each action calls the backend endpoint itself (the same endpoints
// as the current app's data layer, @/data/payoutApi) and AWAITS the answer, so success is reported only when the
// server accepted it and the server's own message is shown when it refused; the current app's store is then reloaded
// through its loaders so every other screen shows the server state. Without an API (local demo) the current app's
// local functions run unchanged.
import { accessCanChain, ownEntryOk } from '@/lib/access'
import { apiEnabled, del, get, isPendingApproval, patch, post } from '@/lib/api'
import { getSession, currentUserName, currentUserName as currentUser } from '@/lib/auth'
import { accountsLoader, auditLoader, monthlyLoader, planToApi, plansLoader, tlLoader } from '@/data/payoutApi'
import {
  accountStore,
  logPayout,
  planMappingStore,
  planStore,
  tlStore,
  type BeneficiaryAccount,
  type PayoutBatch,
  type PayoutLine,
  type TlRule,
  type TlShare,
} from '@/data/payout'
import { can } from '@/lib/rbac'
import {
  UTR_RE,
  approveAccount,
  approveRule,
  decideShare,
  duplicateOf,
  isBmSite,
  metaOf,
  rejectAccount,
  rejectRule,
  tlConflicts,
  tlMetaStore,
  tlShareMetaStore,
  updateSharePayment,
} from './accounts/model'
import {
  approvalBlock,
  approvePlan,
  decideMapping,
  deletePlanVersion,
  mappingApprovalBlock,
  overlapMessage,
  planKey,
  stepIssues,
  upsertPlan,
  withHistory,
  type MappingX,
  type PlanX,
} from './plans/model'
import { addAdjustment, decideAdjustment, holdBatch, setStatus, unholdBatch, type Adjustment } from './monthly/lib'
import { todayIso } from '@/lib/format'

/** `pending` (RBAC phase 6): a 202 — the sign-off is stored, the next approver must sign; `error` = that message. */
export type Outcome<T = unknown> = { ok: true; data: T } | { ok: false; error: string; code?: string; pending?: true }

const B = (id: string) => `/payout/batches/${encodeURIComponent(id)}`
const msg = (e: unknown) => (e instanceof Error && e.message ? e.message : 'The server did not accept this. Try again.')
const code = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : undefined)

/** Reload the payout runs (and payout audit) from the server; waits for a load already running, then loads again. */
export async function refreshRuns() {
  if (!apiEnabled) return
  await Promise.all(
    [monthlyLoader, auditLoader].map(async (l) => {
      if (l.getState().loading) await l.load()
      await l.reload()
    }),
  )
}

/** Call the server, then refresh the store whatever the answer (a refusal may still have changed state). */
async function call<T>(fn: () => Promise<T>): Promise<Outcome<T>> {
  let out: Outcome<T>
  try {
    out = { ok: true, data: await fn() }
  } catch (e) {
    out = isPendingApproval(e) ? { ok: false, error: e.message, code: e.code, pending: true } : { ok: false, error: msg(e), code: code(e) }
  }
  await refreshRuns()
  return out
}

export type RunAction = 'submit' | 'approve' | 'reject' | 'hold' | 'unhold'
/** Status action on a run: POST /payout/batches/:id/{submit|approve|reject|hold|unhold}. */
export function runAction(
  batch: PayoutBatch,
  action: RunAction,
  note?: string,
  extra: { lines?: number; checker?: string } = {},
): Promise<Outcome> {
  if (!apiEnabled) {
    if (action === 'submit') setStatus(batch, 'Pending Approval', 'Submitted for approval')
    else if (action === 'approve')
      setStatus(batch, 'Approved', 'Approved', `${extra.lines ?? batch.records} line(s)`, { checker: extra.checker })
    else if (action === 'reject') setStatus(batch, 'Rejected', 'Rejected', note, { checker: extra.checker })
    else if (action === 'hold') holdBatch(batch, note ?? '')
    else unholdBatch(batch)
    return Promise.resolve({ ok: true, data: null })
  }
  const body =
    action === 'reject' || action === 'hold'
      ? { reason: note?.trim() || action }
      : action === 'approve'
        ? note?.trim()
          ? { note: note.trim() }
          : {}
        : {}
  return call(() => post(`${B(batch.id)}/${action}`, body))
}

/** Adjustment request on a line (needs a second user's decision on the server). */
export function requestAdjustment(
  batch: PayoutBatch,
  line: PayoutLine,
  after: number,
  reason: string,
  kind: Adjustment['kind'],
): Promise<Outcome> {
  if (!apiEnabled) {
    addAdjustment(batch, line, after, reason, kind)
    return Promise.resolve({ ok: true, data: null })
  }
  return call(() => post(`${B(batch.id)}/lines/${encodeURIComponent(line.id)}/adjustments`, { after, reason, kind }))
}

/** Checker decision on a pending adjustment (never the requester: the server answers MAKER_CHECKER). */
export function decideAdjustmentOn(
  batch: PayoutBatch,
  a: Adjustment,
  decision: 'Approved' | 'Rejected',
  remark?: string,
): Promise<Outcome> {
  if (!apiEnabled)
    return decideAdjustment(batch, a, decision, remark).then((ok) =>
      ok ? { ok: true as const, data: null } : { ok: false as const, error: 'Not saved' },
    )
  return call(() =>
    post(`${B(batch.id)}/lines/${encodeURIComponent(a.lineId)}/adjustments/${encodeURIComponent(a.id)}/decision`, {
      decision,
      ...(remark?.trim() ? { remark: remark.trim() } : {}),
    }),
  )
}

/** Manual line hold (maker) / hold release (checker, not the user who held it), line by line. */
export async function lineHold(
  batch: PayoutBatch,
  lineIds: string[],
  mode: 'hold' | 'unhold',
  text?: string,
): Promise<{ done: number; errors: string[] }> {
  const errors: string[] = []
  let done = 0
  for (const id of lineIds) {
    try {
      await post(
        `${B(batch.id)}/lines/${encodeURIComponent(id)}/${mode}`,
        mode === 'hold' ? { reason: (text ?? '').trim() } : text?.trim() ? { note: text.trim() } : {},
      )
      done++
    } catch (e) {
      errors.push(msg(e))
    }
  }
  await refreshRuns()
  return { done, errors }
}

/** Second user confirms a manually entered failure; the line is then released again on the next release. */
export function confirmLineFailure(batch: PayoutBatch, line: PayoutLine, reason: string): Promise<Outcome> {
  return call(() => post(`${B(batch.id)}/lines/${encodeURIComponent(line.id)}/failure/confirm`, { reason: reason.trim() }))
}

export type ReleaseResult = { count: number; held: number; totalPaise: number; providerRef?: string }
/** Release every releasable line to the bank: POST /payout/batches/:id/release (server decides held lines). */
export function releaseRun(
  batch: PayoutBatch,
  input: { paymentMode: 'NEFT' | 'RTGS' | 'IMPS'; debitAccount: string; valueDate?: string },
): Promise<Outcome<ReleaseResult>> {
  return call(() => post<ReleaseResult>(`${B(batch.id)}/release`, input))
}

export type BankResult = { ref: string; status: 'Credited' | 'Failed' | 'Pending'; utr?: string; reason?: string }
/** Manual bank status for lines (UTR entry / reconcile = Credited with the UTR; failure = Failed with a reason). */
export function bankStatus(batch: PayoutBatch, results: BankResult[]): Promise<Outcome> {
  return call(() => post(`${B(batch.id)}/bank-status`, { results }))
}

// ── Maker-checker decisions outside the runs (accounts, Team Leader, plan mappings) ─────────────────────────────
// The current app's model functions (approveAccount, approveRule, decideShare, updateSharePayment, decideMapping…)
// change the local store first and send the request without waiting. In API mode these helpers instead run the same
// non-changing checks, call the same endpoint, AWAIT it, and reload the matching loader, so the screen shows the
// server's answer. Without an API the current local function runs unchanged.
type Loader = { getState(): { loading: boolean }; load(): Promise<void>; reload(): Promise<void> }
const enc = encodeURIComponent
const local = (e: string | null): Outcome => (e ? { ok: false, error: e } : { ok: true, data: null })

/** Reload the given loaders (and the payout audit); waits for a load already running, then loads again. */
async function reloadAll(loaders: Loader[]) {
  if (!apiEnabled) return
  await Promise.all(
    [...loaders, auditLoader].map(async (l) => {
      if (l.getState().loading) await l.load()
      await l.reload()
    }),
  )
}
async function callThen<T>(fn: () => Promise<T>, loaders: Loader[]): Promise<Outcome<T>> {
  let out: Outcome<T>
  try {
    out = { ok: true, data: await fn() }
  } catch (e) {
    out = { ok: false, error: msg(e), code: code(e) }
  }
  await reloadAll(loaders)
  return out
}

/** Checker decision on a beneficiary account: POST /payout/beneficiaries/:id/{approve|reject}. */
export function decideAccountOn(acc: BeneficiaryAccount, approve: boolean, kycVerified: boolean, note: string): Promise<Outcome> {
  if (!apiEnabled) return Promise.resolve(local(approve ? approveAccount(acc.id, kycVerified, note) : rejectAccount(acc.id, note)))
  const cur = accountStore.get().find((a) => a.id === acc.id) ?? acc
  if (cur.status !== 'Pending') return Promise.resolve(local(`Only pending accounts can be ${approve ? 'approved' : 'rejected'}.`))
  if (cur.maker === currentUserName() && !ownEntryOk())
    return Promise.resolve(local(`Maker-checker: you created this change, so another user must ${approve ? 'approve' : 'review'} it.`))
  if (approve) {
    const dup = duplicateOf(cur.accountNo, cur.ifsc, cur.beneficiaryId, cur.id)
    if (dup) return Promise.resolve(local(`Duplicate: this account no. + IFSC is already mapped to ${dup.name} (${dup.id}).`))
  } else if (!note.trim()) return Promise.resolve(local('Enter a rejection reason.'))
  return callThen(
    () =>
      post(
        `/payout/beneficiaries/${enc(acc.id)}/${approve ? 'approve' : 'reject'}`,
        approve ? { note: note.trim() || undefined, kycVerified } : { reason: note.trim() },
      ),
    [accountsLoader],
  )
}

/** Checker decision on a Team Leader sharing rule: POST /payout/tl/rules/:id/{approve|reject}. */
export function decideTlRuleOn(rule: TlRule, approve: boolean, note: string): Promise<Outcome> {
  if (!apiEnabled) return Promise.resolve(local(approve ? approveRule(rule.id, note) : rejectRule(rule.id, note)))
  const r = tlStore.get().rules.find((x) => x.id === rule.id) ?? rule
  const m = metaOf(tlMetaStore.get(), r.id)
  if (r.status !== 'Pending' || m.draft)
    return Promise.resolve(local(`Only submitted pending rules can be ${approve ? 'approved' : 'rejected'}.`))
  if (m.maker === currentUserName() && !ownEntryOk())
    return Promise.resolve(local(`Maker-checker: you created this rule, so another user must ${approve ? 'approve' : 'review'} it.`))
  if (approve) {
    if (r.siteAtmIds.some(isBmSite))
      return Promise.resolve(local('Rule contains Business Model sites — TL sharing applies to Franchise sites only.'))
    const clash = tlConflicts(r, m.replaces ? [m.replaces] : [])
    if (clash.length)
      return Promise.resolve(
        local(`Duplicate TL sharing: ${clash.map((c) => `${c.rule.id} (${c.rule.tlName}) on ${c.sites.join(', ')}`).join('; ')}.`),
      )
  } else if (!note.trim()) return Promise.resolve(local('Enter a rejection reason.'))
  return callThen(
    () =>
      post(
        `/payout/tl/rules/${enc(r.id)}/${approve ? 'approve' : 'reject'}`,
        approve ? { note: note.trim() || undefined } : { reason: note.trim() },
      ),
    [tlLoader],
  )
}

/** Checker decision on a calculated TL share: POST /payout/tl/shares/:id/{approve|reject}. */
export function decideTlShareOn(share: TlShare, approve: boolean, note: string): Promise<Outcome> {
  if (!apiEnabled) return Promise.resolve(local(decideShare(share.id, approve, note)))
  const s = tlStore.get().shares.find((x) => x.id === share.id) ?? share
  const m = tlShareMetaStore.get()[s.id]
  if (s.approval !== 'Pending') return Promise.resolve(local('This share is already decided.'))
  if (m?.maker === currentUserName() && !ownEntryOk())
    return Promise.resolve(local('Maker-checker: you calculated this share, so another user must approve it.'))
  if (!approve && !note.trim()) return Promise.resolve(local('Enter a rejection reason.'))
  return callThen(
    () =>
      post(
        `/payout/tl/shares/${enc(s.id)}/${approve ? 'approve' : 'reject'}`,
        approve ? { note: note.trim() || undefined } : { reason: note.trim() },
      ),
    [tlLoader],
  )
}

/** Payment status / UTR on an approved TL share: POST /payout/tl/shares/:id/payment. */
export function tlSharePayment(share: TlShare, payment: TlShare['payment'], utr: string, remarks: string): Promise<Outcome> {
  if (!apiEnabled) return Promise.resolve(local(updateSharePayment(share.id, payment, utr, remarks)))
  const s = tlStore.get().shares.find((x) => x.id === share.id) ?? share
  const u = utr.trim().toUpperCase()
  if (s.approval !== 'Approved') return Promise.resolve(local('Payment can be recorded only after the share is approved.'))
  if (payment === 'Paid' && !UTR_RE.test(u)) return Promise.resolve(local('UTR must be 10–22 letters/digits.'))
  if (payment === 'Hold' && !remarks.trim()) return Promise.resolve(local('Enter the hold reason.'))
  return callThen(
    () =>
      post(`/payout/tl/shares/${enc(s.id)}/payment`, {
        payment,
        utr: payment === 'Paid' ? u : undefined,
        remarks: remarks.trim() || undefined,
      }),
    [tlLoader],
  )
}

/** Checker decision on a site-wise plan mapping: POST /payout/plan-mappings/:id/{approve|reject}. No reload (see decideMappings). */
async function decideMappingCall(m: MappingX, approve: boolean, remarks?: string): Promise<Outcome> {
  if (approve) {
    const block = mappingApprovalBlock(m)
    if (block) return local(block)
    const plan = planStore.get().find((p) => p.code === m.planCode && p.version === m.planVersion)
    if (!plan || plan.status !== 'Active')
      return local(`${m.planCode} v${m.planVersion} is no longer Active — reject and re-map to the current version.`)
    const clash = overlapMessage(
      m,
      planMappingStore.get().filter((x) => x.status === 'Active'),
      m.id,
    )
    if (clash) return local(clash)
  } else if (!can('Reject')) return local('Your role does not have the Reject permission.')
  try {
    await post(
      `/payout/plan-mappings/${enc(m.id)}/${approve ? 'approve' : 'reject'}`,
      approve ? { remarks } : { reason: remarks || 'Rejected' },
    )
    return { ok: true, data: null }
  } catch (e) {
    return { ok: false, error: msg(e), code: code(e) }
  }
}
/** Approve / reject several mappings one by one, then reload the plans once. Returns the error per mapping. */
export async function decideMappings(
  list: MappingX[],
  approve: boolean,
  remarks?: string,
): Promise<{ done: number; failed: { m: MappingX; error: string }[] }> {
  const failed: { m: MappingX; error: string }[] = []
  let done = 0
  for (const m of list) {
    const r = apiEnabled ? await decideMappingCall(m, approve, remarks) : local(decideMapping(m, approve, remarks))
    if (r.ok) done++
    else failed.push({ m, error: r.error })
  }
  await reloadAll([plansLoader])
  return { done, failed }
}

// ── Plan wizard: save a draft / submit for approval ─────────────────────────────────────────────────────────
/**
 * Saves the wizard's plan version and WAITS for the server: a version not yet on the server is created
 * (POST /payout/plans, or /payout/plans/:code/versions for a new version of an existing code), a saved draft is
 * updated (PATCH /payout/plans/:code/v/:version); with status "Pending Approval" it is then submitted
 * (POST …/submit). Returns the code / version the server gave it (a new plan's code may differ if it was taken).
 * Without an API the current app's local upsert runs unchanged.
 */
export async function savePlanVersion(
  rec: PlanX,
): Promise<Outcome<{ code: string; version: number }> & { saved?: { code: string; version: number } }> {
  if (!apiEnabled) {
    upsertPlan(rec)
    const ids = { code: rec.code, version: rec.version }
    return { ok: true, data: ids, saved: ids }
  }
  const prev = planStore.get().find((x) => planKey(x) === planKey(rec))
  // The version the server holds once the create / update went through (kept even if the submit is then refused).
  let saved: { code: string; version: number } | undefined
  const out = await callThen(async () => {
    if (!prev) {
      const exists = planStore.get().some((x) => x.code === rec.code)
      const created = exists
        ? await post<{ code: string; version: number }>(`/payout/plans/${enc(rec.code)}/versions`, planToApi(rec))
        : await post<{ code: string; version: number }>('/payout/plans', {
            ...planToApi(rec),
            code: /^PLN\d{6}$/.test(rec.code) ? rec.code : undefined,
          })
      saved = { code: created.code, version: created.version }
    } else {
      if (prev.status !== 'Draft')
        throw new Error(`${rec.code} v${rec.version} is ${prev.status} on the server and can no longer be edited here.`)
      await patch(`/payout/plans/${enc(rec.code)}/v/${rec.version}`, planToApi(rec))
      saved = { code: rec.code, version: rec.version }
    }
    if (rec.status === 'Pending Approval') await post(`/payout/plans/${enc(saved.code)}/v/${saved.version}/submit`)
    return saved
  }, [plansLoader])
  return { ...out, saved }
}

export type PlanAction = 'submit' | 'approve' | 'reject' | 'deactivate' | 'reactivate' | 'delete'

/** The same checks the current plan view makes before acting; null when the action may go ahead. */
function planActionBlock(plan: PlanX, action: PlanAction, reason: string): string | null {
  const need = (s: PlanX['status']) =>
    plan.status === s ? null : `${plan.code} v${plan.version} is ${plan.status}; this needs a ${s.toLowerCase()} version.`
  if (action === 'submit')
    return (
      need('Draft') ??
      (stepIssues(plan, planStore.get()).flat().length ? 'This draft is incomplete. Open Edit and finish every step.' : null)
    )
  if (action === 'approve') return need('Pending Approval') ?? approvalBlock(plan)
  if (action === 'reject')
    return need('Pending Approval') ?? approvalBlock(plan) ?? (reason.trim().length < 5 ? 'Give a reason of at least 5 characters.' : null)
  if (action === 'deactivate') return need('Active') ?? (reason.trim().length < 5 ? 'Give a reason of at least 5 characters.' : null)
  if (action === 'reactivate') return need('Inactive')
  return need('Draft')
}

/** The current app's local behaviour for each plan action (used without an API). */
function planActionLocal(plan: PlanX, action: PlanAction, reason: string) {
  const by = currentUser()
  const why = reason.trim()
  if (action === 'submit') {
    upsertPlan(withHistory({ ...plan, status: 'Pending Approval', submittedBy: by }, 'Submitted for approval'))
    logPayout({ by, area: 'Plan Mapping', ref: plan.code, action: `Plan v${plan.version} submitted for approval` })
  } else if (action === 'approve') approvePlan(plan)
  else if (action === 'reject') {
    const back = plan.reactivation ? 'Inactive' : 'Draft'
    upsertPlan({ ...withHistory(plan, `Rejected: ${why}`), status: back, reactivation: false, submittedBy: undefined })
    logPayout({ by, area: 'Plan Mapping', ref: plan.code, action: `Plan v${plan.version} rejected`, after: why })
  } else if (action === 'deactivate') {
    upsertPlan({ ...withHistory(plan, `Deactivated: ${why}`), status: 'Inactive', effectiveTo: deactivateEnd(plan) })
    logPayout({
      by,
      area: 'Plan Mapping',
      ref: plan.code,
      action: `Plan v${plan.version} deactivated`,
      before: 'Active',
      after: 'Inactive',
    })
  } else if (action === 'reactivate') {
    upsertPlan({
      ...withHistory(plan, 'Re-activation requested'),
      status: 'Pending Approval',
      reactivation: true,
      submittedBy: by,
      effectiveTo: null,
    })
    logPayout({ by, area: 'Plan Mapping', ref: plan.code, action: `Plan v${plan.version} re-activation requested` })
  } else deletePlanVersion(plan)
}
const deactivateEnd = (plan: PlanX) => (plan.effectiveTo && plan.effectiveTo < todayIso() ? plan.effectiveTo : todayIso())

/**
 * Status action on one plan version, awaited. API: the same endpoints as the current app's data layer —
 * POST /payout/plans/:code/v/:n/{submit|approve|reject|deactivate}, DELETE /payout/plans/:code/v/:n — then the plans
 * and payout audit are reloaded. Re-activation (API) is a request with a reason: POST …/reactivate { reason }; the
 * checker side is decideReactivationOn. Without an API the current local behaviour runs.
 */
export async function planActionOn(plan: PlanX, action: PlanAction, reason = ''): Promise<Outcome> {
  const block = planActionBlock(plan, action, reason)
  if (block) return { ok: false, error: block }
  if (!apiEnabled) {
    planActionLocal(plan, action, reason)
    return { ok: true, data: null }
  }
  const v = `/payout/plans/${enc(plan.code)}/v/${plan.version}`
  const why = reason.trim()
  // backend: POST …/reactivate { reason: 3–500 chars } — a request only; the plan stays Inactive until a checker decides
  if (action === 'reactivate' && (why.length < 3 || why.length > 500))
    return { ok: false, error: 'Give a reason of 3 to 500 characters for the re-activation.' }
  return callThen(() => {
    if (action === 'submit') return post(`${v}/submit`)
    if (action === 'approve') return post(`${v}/approve`, {})
    if (action === 'reject') return post(`${v}/reject`, { reason: why })
    if (action === 'deactivate') return post(`${v}/deactivate`, { reason: why, effectiveTo: deactivateEnd(plan) })
    if (action === 'reactivate') return post(`${v}/reactivate`, { reason: why })
    return del(`${v}`)
  }, [plansLoader])
}

/** A re-activation request waiting on the server (GET /payout/plans/:code/v/:n → `reactivation`). */
export type ServerReactivation = { reason: string; requestedBy: string; requestedByName: string; requestedAt: string }
export type ServerPlanState = { status: string; reactivation: ServerReactivation | null; supersededBy: number | null }

/** Read one plan version straight from the server for its re-activation state (the current loader does not map it). */
export async function fetchPlanState(plan: Pick<PlanX, 'code' | 'version'>): Promise<Outcome<ServerPlanState>> {
  try {
    const r = await get<{ status: string; reactivation?: ServerReactivation | null; supersededBy?: number | null }>(
      `/payout/plans/${enc(plan.code)}/v/${plan.version}`,
    )
    return { ok: true, data: { status: r.status, reactivation: r.reactivation ?? null, supersededBy: r.supersededBy ?? null } }
  } catch (e) {
    return { ok: false, error: msg(e), code: code(e) }
  }
}

/** Why the signed-in user may not decide this re-activation (Approve right + maker-checker), or null. */
export function reactivationBlock(rx: ServerReactivation): string | null {
  if (!accessCanChain('finance.payouts.plan-reactivation', 'Approve', () => can('Approve')))
    return 'Your role does not have the Approve permission.'
  const s = getSession()
  if (!ownEntryOk('finance.payouts.plan-reactivation') && (s?.userId ? s.userId === rx.requestedBy : s?.name === rx.requestedByName))
    return `Maker-checker: ${rx.requestedByName} requested this re-activation and cannot decide it. Sign in as another approver.`
  return null
}

/**
 * Checker decision on a pending re-activation (API only): POST /payout/plans/:code/v/:n/reactivate/approve { note? }
 * or …/reactivate/reject { reason }. Then plans + payout audit reload.
 */
export function decideReactivationOn(plan: PlanX, rx: ServerReactivation, approve: boolean, note: string): Promise<Outcome> {
  if (!apiEnabled) return Promise.resolve({ ok: false, error: 'Re-activation requests on the server need the backend.' })
  if (plan.status !== 'Inactive')
    return Promise.resolve({
      ok: false,
      error: `${plan.code} v${plan.version} is ${plan.status}; only an inactive version can be re-activated.`,
    })
  const block = reactivationBlock(rx)
  if (block) return Promise.resolve({ ok: false, error: block })
  const why = note.trim()
  if (!approve && why.length < 5) return Promise.resolve({ ok: false, error: 'Give a reason of at least 5 characters.' })
  if (why.length > (approve ? 300 : 500))
    return Promise.resolve({ ok: false, error: `Keep the ${approve ? 'note' : 'reason'} under ${approve ? 300 : 500} characters.` })
  const v = `/payout/plans/${enc(plan.code)}/v/${plan.version}/reactivate`
  return callThen(() => (approve ? post(`${v}/approve`, why ? { note: why } : {}) : post(`${v}/reject`, { reason: why })), [plansLoader])
}
