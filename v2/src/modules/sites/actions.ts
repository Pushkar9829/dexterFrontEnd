// Site, project and installation workflow actions for the v2 Sites module.
// API mode: each action calls the backend endpoint itself (the same endpoints and bodies as the current app's data layer:
// @/data/network pushSiteChange / createSiteOnServer, @/data/projects, @/data/siteInstallation) and AWAITS the answer,
// so the screen reports success only when the server accepted the change and shows the server's own message when it
// refused. The current app's store is then reloaded from the server (loadSite / refreshProject / refreshInstall /
// loadCategories) so every other screen shows the server state. The pre-checks the current functions ran before calling
// the server are kept. Without an API (local demo) the current app's local functions run unchanged.
import { api, apiEnabled, patch as apiPatch, post, put, uploadFile } from '@/lib/api'
import { currentRole } from '@/lib/rbac'
import {
  LEGAL_SEQUENCE, addCategoryItem, addSite, loadCategories, loadSite, loadSites, siteStore, toggleCategoryItem, updateSite,
  type CategoryItem, type CategoryKey, type Site,
} from '@/data/network'
import {
  changeOwnership, closeProject, defaultProject, isLoiUnique, projectStore, refreshProject, restoreProject, saveProject,
  type EditableFields, type OwnershipField,
} from '@/data/projects'
import {
  addPhoto, adminDecision, canReopen, deletePhoto, getInstall, isAdminRole, isCrmRole, isEditable, mockGps, reassign, refreshInstall, reopenRecord, requestCorrection, reviewEntry,
  reviewPhoto, setFinalDetails, setFinalRemarks, submitForApproval, updateActivation, updateEntry, validateForSubmission,
  type Activation, type ActorRole, type ChecklistEntry, type EntryStage, type InstallEngineers, type PhotoStage,
} from '@/data/siteInstallation'

export type Outcome = { ok: true } | { ok: false; error: string }
const OK: Outcome = { ok: true }
const fail = (error: string): Outcome => ({ ok: false, error })
const msg = (e: unknown, fallback = 'The server did not accept this. Try again.') => (e instanceof Error && e.message ? e.message : fallback)
const enc = encodeURIComponent
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Wrap a v1 local result ({ ok } | { ok:false, error }) as an Outcome. */
const local = (r: { ok: boolean; error?: string }): Outcome => (r.ok ? OK : fail(r.error ?? 'Action failed'))

// ── Site Master ──────────────────────────────────────────────────────────

/** Re-read one site from the server (GET /sites/:siteId, merged into the store); falls back to the whole list. */
export async function reloadSite(siteId: string) {
  if (!apiEnabled) return
  try {
    await loadSite(siteId)
  } catch {
    await loadSites(true).catch(() => undefined)
  }
}

const BASE_FIELDS = ['atmId', 'projectId', 'projectType', 'plan', 'siteType', 'machineType', 'modelNo', 'location', 'address', 'state', 'district', 'pin', 'investment', 'operational', 'monthlyTxns'] as const

/** Same endpoint selection as the current app's pushSiteChange (network.ts), called in the same order, awaited. */
async function pushSiteChange(before: Site, after: Site, remark?: string) {
  const id = enc(before.siteId)
  const base: Record<string, unknown> = {}
  for (const k of BASE_FIELDS) if (!same(before[k], after[k])) base[k] = after[k]
  if (Object.keys(base).length) await apiPatch(`/sites/${id}`, base)
  if (!same(before.account, after.account) && after.account) {
    const a = after.account
    const b = before.account
    const onlyDecision = b && same({ ...b, approval: undefined, settlement: undefined, decidedBy: undefined }, { ...a, approval: undefined, settlement: undefined, decidedBy: undefined })
    if (onlyDecision && a.approval !== b.approval && (a.approval === 'Approved' || a.approval === 'Rejected')) await post(`/sites/${id}/account/decision`, { decision: a.approval, remark: remark?.trim().slice(0, 300) || undefined })
    else if (onlyDecision && a.settlement !== b.settlement) throw new Error('Settlement status changes go through a settlement change request (maker-checker).')
    else if (!onlyDecision) await put(`/sites/${id}/account`, { type: a.type, bank: a.bank, holder: a.holder, accountNo: a.accountNo, ifsc: a.ifsc, branch: a.branch })
  }
  if (!same(before.payout, after.payout) && after.payout) await put(`/sites/${id}/payout`, { bank: after.payout.bank, accountNo: after.payout.accountNo, ifsc: after.payout.ifsc })
  if (!same(before.engineer, after.engineer) && after.engineer) {
    const e = after.engineer
    await put(`/sites/${id}/engineer`, { engineerId: e.engineerId, name: e.name, mobile: e.mobile, type: e.type })
  }
  if (!same(before.manager, after.manager) && after.manager) {
    const m = after.manager
    await put(`/sites/${id}/manager`, { managerId: m.managerId, name: m.name, empCode: m.empCode, mobile: m.mobile, email: m.email, department: m.department, reportingManager: m.reportingManager })
  }
  if (!same(before.tis, after.tis) && after.tis) {
    const t = after.tis
    await put(`/sites/${id}/tis`, { createdBy: t.createdBy, otherName: t.otherName || undefined, responsible: t.responsible, createdOn: t.createdOn.slice(0, 10), photos: t.photos, verification: t.verification, verifiedBy: t.verifiedBy || undefined, remarks: t.remarks || undefined })
  }
  for (const k of Object.keys(after.steps ?? {})) {
    const a = after.steps[k]
    const b = before.steps?.[k]
    if (same(a, b)) continue
    const body: Record<string, string> = {}
    if (a.status !== b?.status) body.status = a.status
    if (a.assignedTo !== b?.assignedTo) body.assignedTo = a.assignedTo
    if (a.remark !== b?.remark && a.remark !== undefined) body.remark = a.remark
    if (Object.keys(body).length) await apiPatch(`/sites/${id}/steps/${enc(k)}`, body)
  }
  for (const d of LEGAL_SEQUENCE) {
    const a = after.legal[d]
    const b = before.legal[d]
    if (same(a, b)) continue
    const body: Record<string, string> = {}
    if (a.upload !== b.upload) body.upload = a.upload
    if (a.verification !== b.verification) body.verification = a.verification
    if (a.final !== b.final) body.final = a.final
    // the stored file (POST /files) for an upload; the server keeps its id and original name on the track
    const fileId = (a as { fileId?: string }).fileId
    if (fileId && fileId !== (b as { fileId?: string }).fileId) body.fileId = fileId
    if (Object.keys(body).length) await apiPatch(`/sites/${id}/legal/${d}`, body)
  }
}

type SitePatch = Partial<Site> | ((s: Site) => Partial<Site>)
/** `remark` goes to the server with an account-mapping decision (POST /sites/:id/account/decision { remark }). */
type Audit = { action: string; before?: string; after?: string; remark?: string }

/**
 * Change a site (base fields, account, payout, engineer, manager, TIS, steps, legal). API mode: works out the endpoints
 * from the change, awaits them, then re-reads the site; nothing is written to the store before the server answers.
 * Mock mode: the current app's updateSite (local store + master audit).
 */
export async function saveSite(siteId: string, patch: SitePatch, audit?: Audit): Promise<Outcome> {
  if (!apiEnabled) {
    updateSite(siteId, patch, audit)
    return OK
  }
  const before = siteStore.get().sites.find((s) => s.siteId === siteId)
  if (!before) return fail('Site not found. Reload the page and try again.')
  const after: Site = { ...before, ...(typeof patch === 'function' ? patch(before) : patch) }
  try {
    await pushSiteChange(before, after, audit?.remark)
  } catch (e) {
    await reloadSite(siteId) // an earlier call in the sequence may have been saved
    return fail(msg(e, 'The server rejected the change.'))
  }
  await reloadSite(siteId)
  return OK
}

/** New site: POST /sites (unique Site ID / ATM ID enforced by the server), then the site is read back. */
export async function createSite(site: Site, extra: { loiNumber?: string; city?: string } = {}): Promise<Outcome> {
  if (!apiEnabled) {
    addSite(site)
    return OK
  }
  try {
    await post('/sites', {
      siteId: site.siteId, atmId: site.atmId, frId: site.frId, projectId: site.projectId || undefined, projectType: site.projectType, plan: site.plan, siteType: site.siteType,
      machineType: site.machineType, modelNo: site.modelNo || undefined, location: site.location, address: site.address, state: site.state, district: site.district, pin: site.pin, investment: Math.round(site.investment) || undefined,
      loiNumber: extra.loiNumber || undefined, city: extra.city || undefined,
    })
  } catch (e) {
    return fail(msg(e, 'The server rejected the new site.'))
  }
  await reloadSite(site.siteId)
  return OK
}

// ── Category masters ─────────────────────────────────────────────────────

/** POST /categories/:key, then GET /categories. */
export async function addCategory(key: CategoryKey, item: Omit<CategoryItem, 'active' | 'code'> & { code?: string }): Promise<Outcome> {
  if (!apiEnabled) {
    await addCategoryItem(key, item)
    return OK
  }
  try {
    await post(`/categories/${key}`, { ...item, code: item.code || undefined })
  } catch (e) {
    return fail(msg(e, 'Could not add the category item.'))
  }
  await loadCategories().catch(() => undefined)
  return OK
}

/** PATCH /categories/:key/:code (e.g. a plan's SD amount in paise), then GET /categories. API mode only. */
export async function updateCategory(key: CategoryKey, code: string, changes: Partial<Omit<CategoryItem, 'code' | 'active'>>): Promise<Outcome> {
  if (!apiEnabled) return fail('Editing master items needs the server.')
  try {
    await apiPatch(`/categories/${key}/${enc(code)}`, changes)
  } catch (e) {
    return fail(msg(e, 'Could not change the category item.'))
  }
  await loadCategories().catch(() => undefined)
  return OK
}

/** POST /categories/:key/:code/toggle, then GET /categories. */
export async function toggleCategory(key: CategoryKey, code: string): Promise<Outcome> {
  if (!apiEnabled) {
    toggleCategoryItem(key, code)
    return OK
  }
  try {
    await post(`/categories/${key}/${enc(code)}/toggle`)
  } catch (e) {
    await loadCategories().catch(() => undefined)
    return fail(msg(e, 'Could not change the category item.'))
  }
  await loadCategories().catch(() => undefined)
  return OK
}

// ── Project overlay (LOI, dates, ownership, lifecycle) ───────────────────

const projectOf = (siteId: string) => {
  const p = projectStore.get().projects.find((x) => x.siteId === siteId)
  if (p) return p
  const site = siteStore.get().sites.find((s) => s.siteId === siteId)
  return site ? defaultProject(site) : undefined
}
/** Call the server, then re-read the project (row + ownership + events) whatever the answer. */
async function projectCall(siteId: string, fn: () => Promise<unknown>): Promise<Outcome> {
  let out: Outcome = OK
  try {
    await fn()
  } catch (e) {
    out = fail(msg(e))
  }
  await refreshProject(siteId).catch(() => undefined)
  return out
}

/** PATCH /projects/:siteId with the changed fields (LOI required and unique, as in the current app). */
export async function saveProjectFields(siteId: string, next: EditableFields): Promise<Outcome> {
  if (!apiEnabled) return local(saveProject(siteId, next))
  const p = projectOf(siteId)
  if (!p) return fail('Site not found in Master Data')
  if (next.loiNumber !== undefined) {
    if (!next.loiNumber.trim()) return fail('LOI Number is required')
    if (!isLoiUnique(next.loiNumber, siteId)) return fail(`LOI Number ${next.loiNumber} is already used by another site`)
  }
  const changed = (Object.keys(next) as (keyof EditableFields)[]).filter((k) => (p[k] ?? '') !== (next[k] ?? ''))
  if (!changed.length) return OK
  return projectCall(siteId, () => apiPatch(`/projects/${enc(siteId)}`, Object.fromEntries(changed.map((k) => [k, next[k] ?? '']))))
}

/** POST /projects/:siteId/ownership (Project Executive / Site Owner; old mapping kept in history). */
export async function changeProjectOwnership(siteId: string, field: OwnershipField, to: string, reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(changeOwnership(siteId, field, to, reason))
  const p = projectOf(siteId)
  if (!p) return fail('Site not found')
  if (!to.trim() || !reason.trim()) return fail('New value and reason are required')
  const from = field === 'Project Executive' ? p.executive : p.siteOwner
  if (from === to) return fail('No change')
  return projectCall(siteId, () => post(`/projects/${enc(siteId)}/ownership`, { field, to, reason }))
}

/** POST /projects/:siteId/close (Closed / Archived, reason required). */
export async function closeProjectAs(siteId: string, status: 'Closed' | 'Archived', reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(closeProject(siteId, status, reason))
  if (!projectOf(siteId)) return fail('Site not found')
  if (!reason.trim()) return fail('A reason is required')
  return projectCall(siteId, () => post(`/projects/${enc(siteId)}/close`, { status, reason }))
}

/** POST /projects/:siteId/restore (reason required). */
export async function restoreProjectFrom(siteId: string, reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(restoreProject(siteId, reason))
  if (!projectOf(siteId)?.closure) return fail('Project is not closed / archived')
  if (!reason.trim()) return fail('A reason is required')
  return projectCall(siteId, () => post(`/projects/${enc(siteId)}/restore`, { reason }))
}

// ── Site installation ────────────────────────────────────────────────────

/** A franchisee works on /my/installations; staff on /installations (same rule as the current app). */
const instBase = (role?: ActorRole) => (role === 'Franchise' || currentRole() === 'Franchisee' ? '/my/installations' : '/installations')

/** Call the server, then re-read the record (full detail) whatever the answer. */
async function installCall(id: string, fn: () => Promise<unknown>): Promise<Outcome> {
  let out: Outcome = OK
  try {
    await fn()
  } catch (e) {
    out = fail(msg(e))
  }
  await refreshInstall(id).catch(() => undefined)
  return out
}
const lockedMsg = (locked: boolean) => (locked ? 'Approved data is locked. An authorized Admin must reopen it.' : 'Record is with Admin for approval — editing is blocked.')

/** Checklist entry: PATCH /installations/:id/entries/:stage/:key. */
export async function saveEntry(id: string, stage: EntryStage, key: string, next: Partial<Pick<ChecklistEntry, 'status' | 'value' | 'franchiseRemark'>>, role: ActorRole): Promise<Outcome> {
  if (!apiEnabled) return local(updateEntry(id, stage, key, next, role))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!isEditable(r)) return fail(lockedMsg(r.locked))
  return installCall(id, () => apiPatch(`${instBase(role)}/${id}/entries/${stage}/${key}`, role === 'Franchise' ? next : { status: next.status, value: next.value }))
}

/** Operational activation: PATCH /installations/:id/activation. */
export async function saveActivation(id: string, next: Partial<Omit<Activation, 'crmReview' | 'crmRemark'>>, role: ActorRole): Promise<Outcome> {
  if (!apiEnabled) return local(updateActivation(id, next, role))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!isEditable(r)) return fail('Record is locked or with Admin.')
  return installCall(id, () => apiPatch(`${instBase(role)}/${id}/activation`, next))
}

/** Team-only final remarks: PUT /installations/:id/final-remarks. */
export async function saveFinalRemarks(id: string, text: string): Promise<Outcome> {
  if (!apiEnabled) return local(setFinalRemarks(id, text))
  const r = getInstall(id)
  if (!r || !isEditable(r)) return fail('Record is locked.')
  return installCall(id, () => put(`/installations/${id}/final-remarks`, { text }))
}

/** Sumit 8d8afe2 "Status Date" + "6. Engineers Contact Details": PATCH /installations/:id/final-details. */
export async function saveFinalDetails(id: string, next: { statusDate?: string; engineers?: Partial<InstallEngineers> }): Promise<Outcome> {
  if (!apiEnabled) return local(setFinalDetails(id, next))
  const r = getInstall(id)
  if (!r || !isEditable(r)) return fail('Record is locked.')
  return installCall(id, () => apiPatch(`/installations/${id}/final-details`, next))
}

/** CRM item review (verify / request correction): POST /installations/:id/entries/:stage/:key/review. */
export async function reviewInstallEntry(id: string, stage: EntryStage | 'activation', key: string, decision: 'Verified' | 'Correction Requested', remark = ''): Promise<Outcome> {
  if (!apiEnabled) return local(reviewEntry(id, stage, key, decision, remark))
  const r = getInstall(id)
  if (!r || !isEditable(r)) return fail('Record is locked.')
  if (decision === 'Correction Requested' && !remark.trim()) return fail('Enter the correction remark for the franchise.')
  return installCall(id, () => post(`/installations/${id}/entries/${stage}/${key}/review`, { decision, remark: remark || undefined }))
}

/** CRM sends the record back to the franchise: POST /installations/:id/request-correction. */
export async function requestInstallCorrection(id: string, remark: string): Promise<Outcome> {
  if (!apiEnabled) return local(requestCorrection(id, remark))
  const r = getInstall(id)
  if (!r || !isEditable(r)) return fail('Record is locked.')
  if (!remark.trim()) return fail('Enter the correction remark.')
  return installCall(id, () => post(`/installations/${id}/request-correction`, { remark }))
}

/** CRM submits the verified record to Admin: POST /installations/:id/submit (final checklist validation first). */
export async function submitInstallForApproval(id: string): Promise<Outcome> {
  if (!apiEnabled) return local(submitForApproval(id))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!isCrmRole()) return fail('Only CRM / Project Executive or Admin can submit a verified stage.')
  if (!isEditable(r)) return fail('Record is locked or already with Admin.')
  const issues = validateForSubmission(r)
  if (issues.length) return fail(`Final checklist validation failed: ${issues[0]}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ''}`)
  return installCall(id, () => post(`/installations/${id}/submit`))
}

/** Admin approve (lock + version + Site Master sync on the server) / reject: POST /installations/:id/decision. */
export async function decideInstall(id: string, decision: 'Approved' | 'Rejected', remarks: string): Promise<Outcome> {
  if (!apiEnabled) return local(adminDecision(id, decision, remarks))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!isAdminRole()) return fail('Only Admin can give the final approval.')
  if (r.status !== 'Pending Admin Approval') return fail('Record is not pending Admin approval.')
  if (decision === 'Rejected' && !remarks.trim()) return fail('Rejection remarks are required.')
  const out = await installCall(id, () => post(`/installations/${id}/decision`, { decision, remarks }))
  // approval updates the Site Master on the server (installation / steps / operational)
  if (out.ok && decision === 'Approved') await reloadSite(r.siteId)
  return out
}

/** Controlled reopen (Admin, reason required): POST /installations/:id/reopen. */
export async function reopenInstall(id: string, reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(reopenRecord(id, reason))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!canReopen()) return fail('Only an authorized Admin can reopen an approved record.')
  if (!r.locked) return fail('Record is not locked.')
  if (!reason.trim()) return fail('A reopen reason is required.')
  return installCall(id, () => post(`/installations/${id}/reopen`, { reason }))
}

/** Change the Project / CRM Executive: POST /installations/:id/reassign. */
export async function reassignInstall(id: string, field: 'executive' | 'crmExecutive', to: string, reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(reassign(id, field, to, reason))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!reason.trim()) return fail('A reason is required.')
  if (r.locked) return fail('Record is locked.')
  return installCall(id, () => post(`/installations/${id}/reassign`, { field, to, reason }))
}


// ── Installation photos (CRM / Admin desk) ───────────────────────────────

/**
 * Upload one photo for a checklist item: POST /files (purpose installation-photo), then POST /installations/:id/photos
 * with the fileId (replacesId keeps the original in the audit). Awaited; the record is re-read afterwards. Desk uploads
 * carry no GPS in API mode (never invented). Local demo: the current app's addPhoto with the down-scaled preview.
 */
export async function addInstallPhoto(id: string, input: { stage: PhotoStage; itemKey: string; file: File; dataUrl: string; replacesId?: string }): Promise<Outcome & { fileId?: string }> {
  if (!apiEnabled) return local(addPhoto(id, { stage: input.stage, itemKey: input.itemKey, name: input.file.name, dataUrl: input.dataUrl, source: 'CRM Upload', gps: mockGps(), role: 'CRM', replacesId: input.replacesId, file: input.file }))
  const r = getInstall(id)
  if (!r) return fail('Record not found')
  if (!isEditable(r)) return fail('Record is locked or with Admin — uploads are blocked.')
  let fileId: string | undefined
  const out = await installCall(id, async () => {
    fileId = (await uploadFile(input.file, { purpose: 'installation-photo', entity: 'SiteInstallation', ref: id })).fileId
    await post(`/installations/${enc(id)}/photos`, { stage: input.stage, itemKey: input.itemKey, name: input.file.name.slice(0, 200), fileId, source: 'CRM Upload', replacesId: input.replacesId })
  })
  return out.ok ? { ok: true, fileId } : out
}

/** Accept / reject (reason required) a photo: POST /installations/:id/photos/:photoId/review. */
export async function reviewInstallPhoto(id: string, photoId: string, decision: 'Accepted' | 'Rejected', reason = ''): Promise<Outcome> {
  if (!apiEnabled) return local(reviewPhoto(id, photoId, decision, reason))
  const r = getInstall(id)
  if (!r?.photos.some((p) => p.id === photoId)) return fail('Photo not found')
  if (!isEditable(r)) return fail('Record is locked.')
  if (decision === 'Rejected' && !reason.trim()) return fail('A rejection reason is required.')
  return installCall(id, () => post(`/installations/${enc(id)}/photos/${enc(photoId)}/review`, { decision, reason: reason.trim() || undefined }))
}

/** Soft delete with a reason (3-300 characters; the original stays in the audit): DELETE /installations/:id/photos/:photoId. */
export async function removeInstallPhoto(id: string, photoId: string, reason: string): Promise<Outcome> {
  if (!apiEnabled) return local(deletePhoto(id, photoId, reason))
  const r = getInstall(id)
  if (!r?.photos.some((p) => p.id === photoId)) return fail('Photo not found')
  if (!isEditable(r)) return fail('Record is locked.')
  if (reason.trim().length < 3) return fail('Give a reason (at least 3 characters).')
  return installCall(id, () => api(`/installations/${enc(id)}/photos/${enc(photoId)}`, { method: 'DELETE', body: { reason: reason.trim() } }))
}
