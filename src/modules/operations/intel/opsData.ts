// Operations Intelligence data layer (Operations spec §12, §13, §15, §17).
// Own stores only — every other module's data is read, never written, except through the shared
// workflow engine (emitWorkflow / wfStore) and the complaint store helpers.
import { createStore } from '@/lib/store'
import { CATEGORIES, DEPARTMENT_FOR, PRIORITIES, SLA_HOURS, type Department, type Priority } from '@/data/complaints'
import { actorName, nowIso, wid } from '@/data/workflow'
import { get, post } from '@/lib/api'
import { apiEnabled, createLoader, toastError } from '@/data/opsApi'
import { useEffect, useSyncExternalStore } from 'react'

export * from './opsPerms'

// ── Complaint Master (§12 "Configured Complaint Master") ─────────────────
export type AssignTeam = 'CRM' | 'Field'
export type ComplaintCategory = {
  code: string
  category: string
  subcategory: string
  department: Department
  team: AssignTeam
  defaultAssignee: string // hierarchy employee id
  sla: Record<Priority, number> // resolution hours per priority
  defaultPriority: Priority
  active: boolean
  updatedAt: string
  updatedBy: string
}
const FIELD_CATS = new Set(['Cash dispenser', 'Card reader', 'Cooling & environment'])
function seedCategories(): ComplaintCategory[] {
  let n = 0
  return Object.entries(CATEGORIES).flatMap(([category, subs]) =>
    subs.map((subcategory) => {
      const team: AssignTeam = FIELD_CATS.has(category) ? 'Field' : 'CRM'
      n += 1
      return {
        code: `CC-${String(n).padStart(3, '0')}`,
        category,
        subcategory,
        department: DEPARTMENT_FOR[category] ?? 'HD Team',
        team,
        defaultAssignee: team === 'Field' ? 'EMP-006' : 'EMP-005',
        sla: { ...SLA_HOURS },
        defaultPriority: category === 'Cash dispenser' || category === 'Power & UPS' ? 'High' : 'Medium',
        active: true,
        updatedAt: '2026-11-01T10:00:00.000Z',
        updatedBy: 'System',
      }
    }),
  )
}
export const complaintMasterStore = createStore<ComplaintCategory[]>('dexter.ops.complaintMaster.v1', seedCategories)
export const useComplaintMaster = () => complaintMasterStore.use()
export const issueKey = (c: Pick<ComplaintCategory, 'category' | 'subcategory'>) => `${c.category} / ${c.subcategory}`
export const categoryFor = (category: string, subcategory: string) =>
  complaintMasterStore.get().find((c) => c.category === category && c.subcategory === subcategory)
export const slaHoursFor = (category: string, subcategory: string, p: Priority) =>
  categoryFor(category, subcategory)?.sla[p] ?? SLA_HOURS[p]

// ── Complaint ↔ workflow link (site master mapping, assignment, evidence, resolution, closure) ──
export type EvidenceKind = 'Photo' | 'Video' | 'PDF'
export type ComplaintLink = {
  complaintId: string
  siteId?: string // Site Master reference
  frId?: string
  fundingModel?: string
  categoryCode?: string
  slaHours: number
  team: AssignTeam
  assigneeId: string
  evidence: { name: string; kind: EvidenceKind; size: number }[]
  taskId?: string
  resolvedBy?: string
  resolvedAt?: string
  resolutionNote?: string
  closedBy?: string
  closedAt?: string
  closureNote?: string
  log: { at: string; by: string; text: string }[]
}
export const complaintLinkStore = createStore<Record<string, ComplaintLink>>('dexter.ops.complaintLinks.v1', () => ({}))
export const useComplaintLinks = () => complaintLinkStore.use()
export function saveLink(id: string, patch: Partial<ComplaintLink>, logText?: string) {
  complaintLinkStore.set((m) => {
    const prev = m[id] ?? { complaintId: id, slaHours: 72, team: 'CRM' as AssignTeam, assigneeId: 'EMP-005', evidence: [], log: [] }
    const log = logText ? [...prev.log, { at: nowIso(), by: actorName(), text: logText }] : prev.log
    return { ...m, [id]: { ...prev, ...patch, log } }
  })
}
export const evidenceKind = (name: string): EvidenceKind | null =>
  /\.(jpe?g|png|webp|heic)$/i.test(name) ? 'Photo' : /\.(mp4|mov|webm|3gp)$/i.test(name) ? 'Video' : /\.pdf$/i.test(name) ? 'PDF' : null

// ── AI output log (§15.3: model/version, rules, output logs) ─────────────
export const AI_MODEL = 'Dexter AI rules v1'
export type AiLog = {
  id: string
  at: string
  by: string
  model: string
  capability: string
  period: string
  inputs: number
  outputs: number
}
export const aiLogStore = createStore<AiLog[]>('dexter.ops.aiLog.v1', () => []) // demo mode only (no backend)
// API mode: the audit trail lives on the server (§15.3 — GET / POST /ops-intel/ai-runs); this browser keeps no copy.
type ServerAiRun = {
  runId: string
  at: string
  byName: string
  model: string
  ruleVersion?: string
  capability: string
  period?: string
  inputCount: number
  outputCount: number
  source: 'Server' | 'Browser'
}
let serverRuns: AiLog[] = []
const runListeners = new Set<() => void>()
const subscribeRuns = (l: () => void) => (runListeners.add(l), () => void runListeners.delete(l))
export const aiRunsLoader = createLoader('AI run log', async () => {
  const r = await get<{ items: ServerAiRun[] }>('/ops-intel/ai-runs', { limit: 100 })
  serverRuns = r.items.map((x) => ({
    id: x.runId,
    at: x.at,
    by: x.byName,
    model: x.ruleVersion ? `${x.model} · ${x.ruleVersion}` : x.model,
    capability: x.source === 'Server' ? `${x.capability} (server)` : x.capability,
    period: x.period ?? '',
    inputs: x.inputCount,
    outputs: x.outputCount,
  }))
  runListeners.forEach((l) => l())
})
export function useAiLog(): AiLog[] {
  const local = aiLogStore.use()
  const remote = useSyncExternalStore(subscribeRuns, () => serverRuns)
  useEffect(() => {
    if (apiEnabled) void aiRunsLoader.load()
  }, [])
  return apiEnabled ? remote : local
}
export type AiRunRow = Omit<AiLog, 'id' | 'at' | 'by' | 'model'> & { findings?: { severity?: string; text: string }[] }
export function logAiRun(rows: AiRunRow[]) {
  if (apiEnabled) {
    const runs = rows.slice(0, 20).map((r) => ({
      module: 'AI Overview',
      capability: r.capability,
      period: r.period.slice(0, 60),
      model: AI_MODEL,
      ruleVersion: AI_MODEL,
      inputsSummary: `${r.inputs} record(s) read in this browser`,
      inputCount: r.inputs,
      outputCount: r.outputs,
      outputs: (r.findings ?? []).slice(0, 200).map((f) => ({ severity: f.severity, text: f.text.slice(0, 1000) })),
    }))
    void post('/ops-intel/ai-runs', { runs }).then(
      () => aiRunsLoader.reload(),
      (e) => toastError(e, 'AI run not logged'),
    )
    return
  }
  const at = nowIso()
  aiLogStore.set((xs) =>
    [
      ...rows.map((r) => ({
        capability: r.capability,
        period: r.period,
        inputs: r.inputs,
        outputs: r.outputs,
        id: wid('AIL'),
        at,
        by: actorName(),
        model: AI_MODEL,
      })),
      ...xs,
    ].slice(0, 400),
  )
}

export { PRIORITIES }
