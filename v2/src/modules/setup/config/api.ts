// Server calls for the Setup screens (API mode). SLA rules, escalation contacts, organisation units and notification
// schedules live under /setup-config (GET any staff; writes Super Admin / Admin). Address master and installation
// checklists reuse the existing /courier/addresses and /installations/checklists endpoints.
import { accessCan } from '@/lib/access'
import { api, apiEnabled, del, get, patch, post, put } from '@/lib/api'
import type { Role } from '@/lib/rbac'

export { apiEnabled }

export const errMsg = (e: unknown, fallback = 'The server did not accept this change') => (e instanceof Error && e.message ? e.message : fallback)

/** Setup configuration is changed by Super Admin / Admin only (server: requireSecurityAdmin). */
/** SLA rules / escalation / org units / notification setup writes — catalogue system.setup-config · Edit (legacy: Super Admin / Admin). */
export const isConfigAdmin = (role: Role) => accessCan('system.setup-config', 'Edit', role === 'Super Admin' || role === 'Admin', role)

type Page<T> = { items: T[]; total: number; page: number; pages: number }
/** Every row of a paged list (the setup lists are small; filters run in the page so the counters stay complete). */
async function fetchAll<T>(path: string, query: Record<string, string> = {}): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= 50; page++) {
    const r = await get<Page<T>>(path, { ...query, page, limit: 200 })
    out.push(...r.items)
    if (page >= r.pages) break
  }
  return out
}

/** Authenticated server CSV download (GET …/export.csv with the screen's filters). */
export async function downloadServerCsv(path: string, query: Record<string, string | number | undefined>, name: string) {
  const res = (await api<Response>(path, { query, raw: true } as never)) as Response
  if (!res.ok) throw new Error(`Export failed (${res.status})`)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `${name.replace(/[^\w.-]+/g, '_')}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

const enc = encodeURIComponent
const C = '/setup-config'

// ── SLA rules ──
export type ApiSlaRule = {
  ruleCode: string; ruleName: string; category: string; severity: string; targetHours: number; warningHours?: number; escalationTier: string; breachAction: string
  description: string; module?: string; status: 'Active' | 'Inactive'; updatedBy?: string; updatedAt?: string
}
export type SlaBody = Omit<ApiSlaRule, 'updatedBy' | 'updatedAt' | 'module'> & { module: string | null }
export const slaApi = {
  list: () => fetchAll<ApiSlaRule>(`${C}/sla-rules`),
  create: (b: SlaBody) => post<ApiSlaRule>(`${C}/sla-rules`, b),
  update: (code: string, b: Partial<SlaBody>) => patch<ApiSlaRule>(`${C}/sla-rules/${enc(code)}`, b),
  remove: (code: string) => del(`${C}/sla-rules/${enc(code)}`),
  exportCsv: (q: Record<string, string | undefined>, name: string) => downloadServerCsv(`${C}/sla-rules/export.csv`, q, name),
}

// ── Escalation contacts ──
export type ApiContact = {
  contactId: string; level: number; category: string; role: string; contactName: string; email: string; phone: string; triggerTime: string; channels: string[]
  status: 'Active' | 'Under Review'; backupContact: string; modules: string[]; updatedAt?: string
}
export type ContactBody = Omit<ApiContact, 'contactId' | 'updatedAt'>
export const contactApi = {
  list: () => fetchAll<ApiContact>(`${C}/escalation-contacts`),
  create: (b: ContactBody) => post<ApiContact>(`${C}/escalation-contacts`, b),
  update: (id: string, b: Partial<ContactBody>) => patch<ApiContact>(`${C}/escalation-contacts/${enc(id)}`, b),
  remove: (id: string) => del(`${C}/escalation-contacts/${enc(id)}`),
  exportCsv: (q: Record<string, string | undefined>, name: string) => downloadServerCsv(`${C}/escalation-contacts/export.csv`, q, name),
}

// ── Organisation units ──
export type ApiUnit = {
  code: string; name: string; type: string; parentUnit: string; headOfUnit: string; location: string; staffCount: number; managedAtms: number
  status: 'Active' | 'Inactive'; contactEmail: string; contactPhone: string; updatedAt?: string
}
export type UnitBody = Omit<ApiUnit, 'updatedAt'>
export const unitApi = {
  list: () => fetchAll<ApiUnit>(`${C}/org-units`),
  create: (b: UnitBody) => post<ApiUnit>(`${C}/org-units`, b),
  update: (code: string, b: Partial<UnitBody>) => patch<ApiUnit>(`${C}/org-units/${enc(code)}`, b),
  remove: (code: string) => del(`${C}/org-units/${enc(code)}`),
  exportCsv: (q: Record<string, string | undefined>, name: string) => downloadServerCsv(`${C}/org-units/export.csv`, q, name),
}
export const ORG_ROOT = 'Dexter India Ltd'

// ── Notification schedules ──
export type ApiSchedule = { key: string; label: string; perDay: number; times: string[]; updatedAt?: string; updatedBy?: string }
export const scheduleApi = {
  list: async () => (await get<{ items: ApiSchedule[] }>(`${C}/notification-schedules`)).items,
  update: (key: string, b: { perDay: number; times: string[] }) => patch<ApiSchedule>(`${C}/notification-schedules/${enc(key)}`, b),
  exportCsv: (name: string) => downloadServerCsv(`${C}/notification-schedules/export.csv`, {}, name),
}

// ── Notification recipients (designated e-mail IDs of system mails; cbr_daily_recipients = daily approved-CBR digest) ──
export type ApiRecipients = { key: string; label: string; emails: string[]; updatedAt?: string; updatedBy?: string }
export const recipientsApi = {
  list: async () => (await get<{ items: ApiRecipients[] }>(`${C}/notification-recipients`)).items,
  update: (key: string, emails: string[]) => put<ApiRecipients>(`${C}/notification-recipients/${enc(key)}`, { emails }),
}

// ── Address master (existing Dak endpoint: edits keep history and need a reason; no delete, deactivate instead) ──
export type ApiAddress = {
  addressId: string; name: string; organization: string; line1: string; city: string; state: string; pin: string; phone: string; tags: string[]; active: boolean
  history: { at: string; by: string; snapshot: string; reason?: string }[]; updatedAt?: string; createdAt?: string
}
export type AddressBody = Pick<ApiAddress, 'name' | 'organization' | 'line1' | 'city' | 'state' | 'pin' | 'phone' | 'tags'>
export const addressApi = {
  list: () => fetchAll<ApiAddress>('/courier/addresses'),
  create: (b: AddressBody) => post<ApiAddress>('/courier/addresses', b),
  update: (id: string, b: Partial<AddressBody> & { active?: boolean; reason: string }) => patch<ApiAddress>(`/courier/addresses/${enc(id)}`, b),
}

// ── Installation checklists (existing endpoint; PUT needs the Setup › Edit right) ──
export type ApiChecklistItem = { key: string; label: string; statuses: string[]; photos: 'Multiple' | 'Optional' | 'None'; mandatory: boolean; active: boolean }
export type ApiChecklists = { readiness: ApiChecklistItem[]; equipment: ApiChecklistItem[]; version?: number; updatedBy?: string }
export const checklistApi = {
  get: () => get<ApiChecklists>('/installations/checklists'),
  save: (b: { readiness: ApiChecklistItem[]; equipment: ApiChecklistItem[] }) => put<ApiChecklists>('/installations/checklists', b),
}
