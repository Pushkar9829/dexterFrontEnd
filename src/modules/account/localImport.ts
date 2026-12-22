// One-time import of browser-only items (/user/import-local).
// Before the server stored them, several screens kept data only in this browser's localStorage (the current app's
// createStore stores). In API mode those old items are invisible, so this module finds them and posts each one through
// the EXISTING create endpoints, one awaited call at a time. Anything the server already has is skipped (matched by a
// stable key where one exists, otherwise by content). Imported / already-on-server items are only MARKED here
// (localStorage `dexter.v2.localImport.v1`); removing them from the browser is a separate, explicit step (clear()).
// The only new endpoint is POST /complaints/:id/emails/import: POST …/emails would send the email again.
import { ApiError, get, patch, post, put } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import {
  complaintStore,
  type AiInfo,
  type CEmail,
  type Complaint,
  type CSpare,
  type CTask,
  type CVendor,
  type CVisit,
} from '@/data/complaints'
import { siteMasterStore, type CustomColumn } from '@/modules/sites/masterdata/sites/siteData'
import { hubStore, type Reminder } from '@/modules/sites/masterdata/hub/hubStore'
import { dlrDetailStores, type DlrKind } from '@/data/reportsDlr'
import { modStore, type Registration } from '@/modules/franchise/network/model'
import { apnaAppStore, SEED_APNA_APP_REGISTRATIONS, type ApnaAppRegistration } from '@/data/apnaAppStore'
import { formToBody } from '@/modules/franchise/networkReg'
import { aiResult } from '@/modules/service/complaints/record-state'

// ── types ──────────────────────────────────────────────────────────────
export type LocalItem = { key: string; label: string; detail?: string }
export type Outcome = 'imported' | 'skipped' | 'failed'
export type ItemResult = { key: string; label: string; outcome: Outcome; reason: string }
export type Progress = (done: number, total: number) => void
export type Kind = {
  id: string
  title: string
  description: string
  /** localStorage keys the items come from (shown on the page). */
  sources: string[]
  scan: () => LocalItem[]
  /** Import the given items in order, awaiting every server call. Never throws: failures come back per item. */
  run: (items: LocalItem[], progress: Progress) => Promise<ItemResult[]>
  /** Remove these items from the browser store (only called for items marked imported / already on the server). */
  clear: (keys: string[]) => void
}

// ── marks (what has been imported from this browser) ───────────────────
const MARKS_KEY = 'dexter.v2.localImport.v1'
export type Mark = { outcome: 'imported' | 'skipped'; at: string; reason: string }
type Marks = Record<string, Record<string, Mark>>
export function readMarks(): Marks {
  try {
    return (JSON.parse(localStorage.getItem(MARKS_KEY) || '{}') as Marks) ?? {}
  } catch {
    return {}
  }
}
function writeMarks(m: Marks) {
  try {
    localStorage.setItem(MARKS_KEY, JSON.stringify(m))
  } catch {
    /* storage full / blocked: the page still shows this run's results */
  }
}
/** Mark imported and already-on-server items; failed ones stay unmarked so they can be retried. */
export function markResults(kind: string, results: ItemResult[]) {
  const m = readMarks()
  const k = { ...(m[kind] ?? {}) }
  const at = new Date().toISOString()
  for (const r of results) if (r.outcome !== 'failed') k[r.key] = { outcome: r.outcome, at, reason: r.reason }
  writeMarks({ ...m, [kind]: k })
}
export function unmark(kind: string, keys: string[]) {
  const m = readMarks()
  const k = { ...(m[kind] ?? {}) }
  keys.forEach((x) => delete k[x])
  writeMarks({ ...m, [kind]: k })
}

// ── helpers ────────────────────────────────────────────────────────────
const enc = encodeURIComponent
/** The server's reason, with refusals (permissions) called out. */
export function reasonOf(e: unknown): string {
  if (e instanceof ApiError) {
    const where =
      e.status === 403
        ? 'Refused by the server (no permission)'
        : e.status === 404
          ? 'Not found on the server'
          : `Server answered ${e.status}`
    const rows = (e.details as { errors?: { row: number; message: string }[] } | undefined)?.errors
    return `${where}: ${e.message}${
      rows?.length
        ? ` (${rows
            .slice(0, 3)
            .map((r) => `row ${r.row}: ${r.message}`)
            .join('; ')})`
        : ''
    }`
  }
  return e instanceof Error && e.message ? e.message : 'Unknown error'
}
const is409 = (e: unknown, ...codes: string[]) => e instanceof ApiError && e.status === 409 && (!codes.length || codes.includes(e.code))
const lc = (s: unknown) =>
  String(s ?? '')
    .trim()
    .toLowerCase()
const isoOf = (v: unknown) => {
  const t = Date.parse(String(v ?? ''))
  return Number.isNaN(t) ? '' : new Date(t).toISOString()
}
const minute = (v: unknown) => isoOf(v).slice(0, 16)
const ok = (it: LocalItem, reason: string): ItemResult => ({ key: it.key, label: it.label, outcome: 'imported', reason })
const skip = (it: LocalItem, reason: string): ItemResult => ({ key: it.key, label: it.label, outcome: 'skipped', reason })
const fail = (it: LocalItem, reason: string): ItemResult => ({ key: it.key, label: it.label, outcome: 'failed', reason })

/** Run items one by one (awaited), turning unexpected throws into a failed result. */
async function each<T extends LocalItem>(items: T[], progress: Progress, fn: (it: T) => Promise<ItemResult>): Promise<ItemResult[]> {
  const out: ItemResult[] = []
  for (const it of items) {
    try {
      out.push(await fn(it))
    } catch (e) {
      out.push(fail(it, reasonOf(e)))
    }
    progress(out.length, items.length)
  }
  return out
}
/** Memoise one server read per run (e.g. the existing items of one complaint). */
function cache<T>(load: (k: string) => Promise<T>) {
  const m = new Map<string, Promise<T>>()
  return (k: string) => {
    if (!m.has(k)) m.set(k, load(k))
    return m.get(k)!
  }
}

// ── 1. Complaints › operations work items (tasks, visits, vendors, spares) ─
type OpsKindName = 'task' | 'visit' | 'vendor' | 'spare'
type OpsLocal = LocalItem & { complaintId: string; kind: OpsKindName; data: CTask | CVisit | CVendor | CSpare }
type ServerOps = {
  itemId: string
  kind: OpsKindName
  title?: string
  owner?: string
  at?: string
  engineer?: string
  vendor?: string
  item?: string
  part?: string
  model?: string
  status?: string
}
const SERVER_OPS_ID = /^(CFT|FV|VD|SP)-/
const OPS_LIST: { field: 'tasks' | 'visits' | 'vendors' | 'spares'; kind: OpsKindName; noun: string }[] = [
  { field: 'tasks', kind: 'task', noun: 'Follow-up task' },
  { field: 'visits', kind: 'visit', noun: 'Field visit' },
  { field: 'vendors', kind: 'vendor', noun: 'Vendor follow-up' },
  { field: 'spares', kind: 'spare', noun: 'Spare part' },
]
const SPARE_ORDER = ['Awaiting approval', 'Approved', 'In transit', 'Delivered']
const complaints = (): Complaint[] => complaintStore.get() ?? []

function scanOps(): OpsLocal[] {
  const out: OpsLocal[] = []
  for (const c of complaints())
    for (const { field, kind, noun } of OPS_LIST)
      for (const x of (c[field] ?? []) as (CTask | CVisit | CVendor | CSpare)[]) {
        if (!x?.id || SERVER_OPS_ID.test(x.id)) continue
        const what =
          'title' in x
            ? x.title
            : 'purpose' in x
              ? `${x.purpose} · ${x.engineer}`
              : 'vendor' in x
                ? `${x.vendor} · ${x.item}`
                : `${x.part} · ${x.model}`
        out.push({ key: `${c.id}|${kind}|${x.id}`, label: `${c.id} · ${noun}`, detail: what, complaintId: c.id, kind, data: x })
      }
  return out
}
/** Content match against the server's items of the same complaint (the browser ids were never sent to the server). */
function sameOps(it: OpsLocal, s: ServerOps): boolean {
  if (s.kind !== it.kind) return false
  const d = it.data as unknown as Record<string, unknown>
  if (it.kind === 'task') return lc(s.title) === lc(d.title) && lc(s.owner) === lc(d.owner)
  if (it.kind === 'visit') return minute(s.at) === minute(d.at) && lc(s.engineer) === lc(d.engineer)
  if (it.kind === 'vendor') return lc(s.vendor) === lc(d.vendor) && lc(s.item) === lc(d.item)
  return lc(s.part) === lc(d.part) && lc(s.model) === lc(d.model)
}
function opsBody(it: OpsLocal): Record<string, unknown> {
  const base = { kind: it.kind, complaintId: it.complaintId }
  if (it.kind === 'task') {
    const t = it.data as CTask
    return { ...base, title: t.title, owner: t.owner, due: isoOf(t.due), dependency: t.dependency ?? '' }
  }
  if (it.kind === 'visit') {
    const v = it.data as CVisit
    return { ...base, at: isoOf(v.at), purpose: v.purpose, engineer: v.engineer, status: v.status, note: v.note ?? '' }
  }
  if (it.kind === 'vendor') {
    const v = it.data as CVendor
    return { ...base, vendor: v.vendor, item: v.item, ...(isoOf(v.expectedBy) ? { expectedBy: isoOf(v.expectedBy) } : {}) }
  }
  const s = it.data as CSpare
  return {
    ...base,
    part: s.part,
    model: s.model,
    depot: s.depot,
    ...(isoOf(s.eta) ? { eta: isoOf(s.eta) } : {}),
    ...(typeof s.cost === 'number' ? { cost: s.cost } : {}),
  }
}
/** After create: carry the browser status (task done, vendor received, spare steps one at a time). */
async function opsFollowUp(it: OpsLocal, id: string): Promise<string> {
  const url = `/ops-dash/items/${enc(id)}`
  if (it.kind === 'task' && (it.data as CTask).done) await patch(url, { done: true })
  if (it.kind === 'vendor' && (it.data as CVendor).status === 'Received') await patch(url, { status: 'Received' })
  if (it.kind === 'spare') {
    const target = SPARE_ORDER.indexOf((it.data as CSpare).status)
    for (let i = 1; i <= target; i++) await patch(url, { status: SPARE_ORDER[i] })
  }
  return ''
}
const opsKind: Kind = {
  id: 'complaint-work',
  title: 'Complaint follow-up tasks, visits, vendors and spares',
  description:
    'Operations dashboard / complaint record work items added in the browser. Each is created with POST /ops-dash/items and its status is carried over (task done, vendor received, spare steps).',
  sources: ['dexter.api.complaints.v1'],
  scan: scanOps,
  run: (items, progress) => {
    const existing = cache((cid) => fetchAll<ServerOps>('/ops-dash/items', { complaintId: cid }))
    return each(items as OpsLocal[], progress, async (it) => {
      const have = (await existing(it.complaintId)).find((s) => sameOps(it, s))
      if (have) return skip(it, `Already on the server as ${have.itemId}`)
      const body = opsBody(it)
      if ((it.kind === 'task' && !body.due) || (it.kind === 'visit' && !body.at))
        return fail(it, `The browser copy has no valid ${it.kind === 'task' ? 'due date' : 'visit time'}`)
      const made = await post<{ itemId: string }>('/ops-dash/items', body)
      try {
        await opsFollowUp(it, made.itemId)
      } catch (e) {
        return ok(it, `Created ${made.itemId}, but its status could not be carried over: ${reasonOf(e)}`)
      }
      return ok(it, `Created ${made.itemId}`)
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    complaintStore.set((xs) =>
      xs.map((c) => {
        const next = { ...c }
        for (const { field, kind } of OPS_LIST)
          (next as Record<string, unknown>)[field] = ((c[field] ?? []) as { id: string }[]).filter(
            (x) => !drop.has(`${c.id}|${kind}|${x.id}`),
          )
        return next
      }),
    )
  },
}

// ── 2-4. Complaint record notes, email log, AI review ─────────────────
type RecordState = {
  remark: string
  lastReminder: { at: string; task: string } | null
  reminderDate: string | null
  ai: { reviewedAt?: string; acceptedAt?: string; acceptedTask?: string } | null
}
const recordState = () => cache((cid) => get<RecordState>(`/complaints/${enc(cid)}/record-state`))

type NotesLocal = LocalItem & { complaintId: string; remark: string; reminderDate?: string; reminderTask?: string }
const notesKind: Kind = {
  id: 'complaint-notes',
  title: 'Complaint record notes (remark and reminder)',
  description:
    'The remark and the last reminder typed on a complaint record. Sent with PATCH /complaints/:id/notes; a value the server already has is kept (never overwritten).',
  sources: ['dexter.api.complaints.v1'],
  scan: () =>
    complaints()
      .filter((c) => (c.remark ?? '').trim() || c.lastReminder || c.reminderDate)
      .map((c): NotesLocal => ({
        key: `${c.id}|notes`,
        label: `${c.id} · notes`,
        detail: [
          c.remark?.trim() && `Remark: ${c.remark.trim().slice(0, 80)}`,
          (c.lastReminder || c.reminderDate) && `Reminder ${c.reminderDate ?? ''} ${c.lastReminder?.task ?? ''}`.trim(),
        ]
          .filter(Boolean)
          .join(' · '),
        complaintId: c.id,
        remark: (c.remark ?? '').trim(),
        reminderDate: c.reminderDate,
        reminderTask: c.lastReminder?.task,
      })),
  run: (items, progress) => {
    const state = recordState()
    return each(items as NotesLocal[], progress, async (it) => {
      const s = await state(it.complaintId)
      const body: Record<string, unknown> = {}
      const kept: string[] = []
      if (it.remark) {
        if (!s.remark.trim()) body.remark = it.remark
        else if (s.remark.trim() !== it.remark) kept.push('the server already has a different remark (kept)')
      }
      if (it.reminderDate || it.reminderTask) {
        if (!s.lastReminder && !s.reminderDate)
          body.reminder = {
            ...(/^\d{4}-\d{2}-\d{2}/.test(it.reminderDate ?? '') ? { date: it.reminderDate!.slice(0, 10) } : {}),
            task: (it.reminderTask ?? '').slice(0, 40),
          }
        else kept.push('the server already has a reminder (kept)')
      }
      if (!Object.keys(body).length) return skip(it, kept.length ? `Nothing to add: ${kept.join('; ')}` : 'Already on the server')
      await patch(`/complaints/${enc(it.complaintId)}/notes`, body)
      return ok(it, `Saved ${Object.keys(body).join(' and ')}${kept.length ? `; ${kept.join('; ')}` : ''}`)
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    complaintStore.set((xs) =>
      xs.map((c) => (drop.has(`${c.id}|notes`) ? { ...c, remark: '', reminderDate: undefined, lastReminder: undefined } : c)),
    )
  },
}

type EmailLocal = LocalItem & { complaintId: string; email: CEmail }
const emailKind: Kind = {
  id: 'complaint-emails',
  title: 'Complaint email log',
  description:
    'Email lines logged on a complaint record in the browser. They are logged on the server as "Not sent" with their original time (POST /complaints/:id/emails/import); nothing is emailed.',
  sources: ['dexter.api.complaints.v1'],
  scan: () =>
    complaints().flatMap((c) =>
      (c.emails ?? [])
        .filter((e) => e?.id && !/^CEM-/.test(e.id))
        .map((e): EmailLocal => ({
          key: `${c.id}|email|${e.id}`,
          label: `${c.id} · email`,
          detail: e.subject,
          complaintId: c.id,
          email: e,
        })),
    ),
  run: (items, progress) =>
    each(items as EmailLocal[], progress, async (it) => {
      const e = it.email
      if (!e.subject?.trim()) return fail(it, 'The browser copy has no subject')
      const r = await post<{ imported: boolean; reason?: string; email?: { emailId: string } }>(
        `/complaints/${enc(it.complaintId)}/emails/import`,
        {
          importKey: e.id.slice(0, 80),
          subject: e.subject.trim().slice(0, 300),
          at: isoOf(e.at) || new Date().toISOString(),
          status: (e.status ?? '').slice(0, 40),
          route: (e.route ?? '').slice(0, 200),
          meta: (e.meta ?? '').slice(0, 500),
        },
      )
      return r.imported
        ? ok(it, `Logged as ${r.email?.emailId ?? 'an email line'} (not sent)`)
        : skip(it, r.reason ?? 'Already on the server')
    }),
  clear: (keys) => {
    const drop = new Set(keys)
    complaintStore.set((xs) => xs.map((c) => ({ ...c, emails: (c.emails ?? []).filter((e) => !drop.has(`${c.id}|email|${e.id}`)) })))
  },
}

type AiLocal = LocalItem & { complaintId: string; ai: AiInfo }
const aiKind: Kind = {
  id: 'complaint-ai',
  title: 'Complaint AI review',
  description:
    'AI summaries marked reviewed or accepted on a complaint record. Sent with POST /complaints/:id/ai-review; the original reviewer and time are kept in the stored result (the server records you as the importer).',
  sources: ['dexter.api.complaints.v1'],
  scan: () =>
    complaints()
      .filter((c) => c.ai && (c.ai.reviewed || c.ai.acceptedTask))
      .map((c): AiLocal => ({
        key: `${c.id}|ai`,
        label: `${c.id} · AI review`,
        detail: c.ai!.acceptedTask ? `Accepted · ${c.ai!.acceptedTask}` : `Reviewed by ${c.ai!.reviewed?.by ?? '—'}`,
        complaintId: c.id,
        ai: c.ai!,
      })),
  run: (items, progress) => {
    const state = recordState()
    return each(items as AiLocal[], progress, async (it) => {
      const s = (await state(it.complaintId)).ai
      const accepted = !!it.ai.acceptedTask
      if (accepted ? s?.acceptedAt : s?.reviewedAt)
        return skip(
          it,
          accepted ? `Already accepted on the server${s?.acceptedTask ? ` (${s.acceptedTask})` : ''}` : 'Already reviewed on the server',
        )
      const result = {
        ...aiResult(it.ai),
        importedFrom: 'browser',
        originalReviewedBy: it.ai.reviewed?.by ?? null,
        originalReviewedAt: it.ai.reviewed?.at ?? null,
      }
      await post(`/complaints/${enc(it.complaintId)}/ai-review`, {
        decision: accepted ? 'Accepted' : 'Reviewed',
        result,
        ...(accepted ? { acceptedTask: it.ai.acceptedTask!.slice(0, 40) } : {}),
      })
      return ok(it, accepted ? 'Recorded as accepted' : 'Recorded as reviewed')
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    complaintStore.set((xs) =>
      xs.map((c) => (drop.has(`${c.id}|ai`) && c.ai ? { ...c, ai: { ...c.ai, reviewed: undefined, acceptedTask: undefined } } : c)),
    )
  },
}

// ── 5-6. Site Master custom fields, hidden columns and values ─────────
type ApiColumn = { key: string; label: string }
type SiteMeta = { custom: ApiColumn[]; hidden: string[]; values: Record<string, Record<string, string>> }
const site = () => siteMasterStore.get()
type ColLocal = LocalItem & { column?: CustomColumn; hidden?: string[] }
const columnsKind: Kind = {
  id: 'site-columns',
  title: 'Site Master custom fields and hidden columns',
  description:
    'Custom site fields and the hidden-column list from the Admin column manager. Added with PUT /site-meta/columns (Super Admin / Admin): the server list is kept and the browser ones are added; a field whose name already exists is skipped.',
  sources: ['dexter.siteMaster.v1'],
  scan: () => [
    ...(site().custom ?? []).map((c): ColLocal => ({ key: `col|${c.key}`, label: `Custom field · ${c.label}`, detail: c.key, column: c })),
    ...((site().hidden ?? []).length
      ? [{ key: 'hidden', label: 'Hidden columns', detail: site().hidden.join(', '), hidden: site().hidden } as ColLocal]
      : []),
  ],
  run: async (items, progress) => {
    let server: SiteMeta | null = null
    return each(items as ColLocal[], progress, async (it) => {
      server ??= await get<SiteMeta>('/site-meta')
      if (it.column) {
        const c = it.column
        const same = server.custom.find((x) => x.key === c.key || lc(x.label) === lc(c.label))
        if (same) return skip(it, `Already on the server as "${same.label}"`)
        const out = await put<{ custom: ApiColumn[]; hidden: string[] }>('/site-meta/columns', {
          custom: [...server.custom.map(({ key, label }) => ({ key, label })), { key: c.key, label: c.label.trim().slice(0, 60) }],
        })
        server = { ...server, custom: out.custom, hidden: out.hidden }
        return ok(it, 'Added')
      }
      const add = (it.hidden ?? []).filter((h) => !server!.hidden.includes(h))
      if (!add.length) return skip(it, 'The server already hides these columns')
      const out = await put<{ custom: ApiColumn[]; hidden: string[] }>('/site-meta/columns', { hidden: [...server.hidden, ...add] })
      server = { ...server, custom: out.custom, hidden: out.hidden }
      return ok(it, `Hidden on the server: ${add.join(', ')}`)
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    siteMasterStore.set((s) => ({
      ...s,
      custom: s.custom.filter((c) => !drop.has(`col|${c.key}`)),
      hidden: drop.has('hidden') ? [] : s.hidden,
    }))
  },
}

type ValLocal = LocalItem & { siteId: string; values: Record<string, string> }
const valuesKind: Kind = {
  id: 'site-values',
  title: 'Site Master custom field values',
  description:
    'Values of the custom fields per site. Saved with PUT /site-meta/values/:siteId (project part + Edit). Only fields that are empty on the server are filled; the field must exist on the server (import the custom fields first).',
  sources: ['dexter.siteMaster.v1'],
  scan: () =>
    Object.entries(site().values ?? {})
      .map(([siteId, v]) => [siteId, Object.fromEntries(Object.entries(v ?? {}).filter(([, x]) => String(x ?? '').trim()))] as const)
      .filter(([, v]) => Object.keys(v).length)
      .map(([siteId, values]): ValLocal => ({
        key: `values|${siteId}`,
        label: `Site ${siteId}`,
        detail: `${Object.keys(values).length} value(s)`,
        siteId,
        values,
      })),
  run: async (items, progress) => {
    let server: SiteMeta | null = null
    const localLabel = new Map((site().custom ?? []).map((c) => [c.key, c.label]))
    return each(items as ValLocal[], progress, async (it) => {
      server ??= await get<SiteMeta>('/site-meta')
      const have = server.values?.[it.siteId] ?? {}
      const send: Record<string, string> = {}
      const unknown: string[] = []
      let present = 0
      for (const [k, v] of Object.entries(it.values)) {
        // same key, or the server field with the same name
        const col = server.custom.find((c) => c.key === k) ?? server.custom.find((c) => lc(c.label) === lc(localLabel.get(k)))
        if (!col) unknown.push(localLabel.get(k) ?? k)
        else if ((have[col.key] ?? '').trim()) present++
        else send[col.key] = String(v).trim().slice(0, 500)
      }
      const note = [present && `${present} already set on the server (kept)`, unknown.length && `not a server field: ${unknown.join(', ')}`]
        .filter(Boolean)
        .join('; ')
      if (!Object.keys(send).length)
        return unknown.length && !present ? fail(it, `Nothing could be saved: ${note}`) : skip(it, note || 'Already on the server')
      const out = await put<{ values: Record<string, string> }>(`/site-meta/values/${enc(it.siteId)}`, { values: send })
      server = { ...server, values: { ...server.values, [it.siteId]: out.values } }
      return unknown.length
        ? fail(it, `Saved ${Object.keys(send).length} value(s), but ${note}`)
        : ok(it, `Saved ${Object.keys(send).length} value(s)${note ? `; ${note}` : ''}`)
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    siteMasterStore.set((s) => ({ ...s, values: Object.fromEntries(Object.entries(s.values).filter(([id]) => !drop.has(`values|${id}`))) }))
  },
}

// ── 7-8. Master Data reminders and drafts ──────────────────────────────
const DEPTS = ['Project', 'Legal', 'Finance', 'Operations', 'Technical']
type RemLocal = LocalItem & { r: Reminder }
const remindersKind: Kind = {
  id: 'master-reminders',
  title: 'Master Data reminders',
  description:
    'Task-department reminders sent from Overview › Pending alerts while they were kept in the browser. Recorded with POST /site-meta/reminders (importKey = the browser id) with their original time; nobody is notified again.',
  sources: ['dexter.masterHub.v1'],
  // rows loaded from the server carry `notified`; browser-only rows never had it
  scan: () =>
    (hubStore.get().reminders ?? [])
      .filter((r) => r?.id && !('notified' in r))
      .map((r): RemLocal => ({ key: r.id, label: `${r.siteId} · ${r.work}`, detail: `to ${r.to} · ${r.dept} · ${r.at.slice(0, 10)}`, r })),
  run: async (items, progress) => {
    let known: Set<string> | null = null
    return each(items as RemLocal[], progress, async (it) => {
      known ??= new Set(
        (await get<{ items: { reminderId: string; importKey?: string }[] }>('/site-meta/reminders')).items
          .flatMap((x) => [x.reminderId, x.importKey ?? ''])
          .filter(Boolean),
      )
      if (known.has(it.r.id)) return skip(it, 'Already on the server')
      if (!DEPTS.includes(it.r.dept)) return fail(it, `Unknown department "${it.r.dept}"`)
      const r = await post<{ count: number; skipped?: string[] }>('/site-meta/reminders', {
        items: [
          {
            to: it.r.to.trim().slice(0, 100) || 'Unknown',
            siteId: it.r.siteId,
            dept: it.r.dept,
            work: it.r.work.trim().slice(0, 200),
            pendingDays: Math.max(0, Math.round(it.r.pendingDays || 0)),
            importKey: it.r.id.slice(0, 80),
            ...(isoOf(it.r.at) ? { at: isoOf(it.r.at) } : {}),
          },
        ],
      })
      known.add(it.r.id)
      return r.count ? ok(it, 'Recorded (not notified)') : skip(it, 'Already on the server')
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    hubStore.set((s) => ({ ...s, reminders: s.reminders.filter((r) => !drop.has(r.id)) }))
  },
}

const SECRET = /^(accountNo|confirmNo|accountNumber|password)$/i
type DraftLocal = LocalItem & { draftKey: string; data: Record<string, string> }
const draftsKind: Kind = {
  id: 'master-drafts',
  title: 'Master Data form drafts',
  description:
    'Unsent drafts of Add site, the mapping forms and categories. Saved as your drafts with PUT /site-meta/drafts/:key; a form you already have a server draft for is skipped. Account numbers are never copied.',
  sources: ['dexter.masterHub.v1', 'dexter.siteMaster.v1'],
  scan: () => {
    const clean = (d: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(d ?? {})
          .filter(([k, v]) => !SECRET.test(k) && typeof v === 'string' && v.trim())
          .map(([k, v]) => [k, String(v)]),
      )
    const out: DraftLocal[] = Object.entries(hubStore.get().drafts ?? {})
      .map(([k, d]) => ({ key: `draft|${k}`, label: `Draft · ${k}`, draftKey: k, data: clean(d) }))
      .filter((d) => Object.keys(d.data).length)
    const siteDraft = site().draft ? clean(site().draft as unknown as Record<string, unknown>) : {}
    if (Object.keys(siteDraft).length)
      out.push({ key: 'draft|site-create', label: 'Draft · Add site', draftKey: 'site-create', data: siteDraft })
    return out.map((d) => ({ ...d, detail: `${Object.keys(d.data).length} field(s)` }))
  },
  run: async (items, progress) => {
    let mine: Set<string> | null = null
    return each(items as DraftLocal[], progress, async (it) => {
      mine ??= new Set((await get<{ items: { key: string }[] }>('/site-meta/drafts')).items.map((d) => d.key))
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(it.draftKey))
        return fail(it, `The draft name "${it.draftKey}" cannot be stored on the server`)
      if (mine.has(it.draftKey)) return skip(it, 'You already have a server draft for this form (kept)')
      const data = Object.fromEntries(
        Object.entries(it.data)
          .slice(0, 100)
          .map(([k, v]) => [k.slice(0, 60), v.slice(0, 2000)]),
      )
      await put(`/site-meta/drafts/${enc(it.draftKey)}`, { data })
      mine.add(it.draftKey)
      return ok(it, 'Saved as your draft')
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    hubStore.set((s) => ({ ...s, drafts: Object.fromEntries(Object.entries(s.drafts).filter(([k]) => !drop.has(`draft|${k}`))) }))
    if (drop.has('draft|site-create')) siteMasterStore.set((s) => ({ ...s, draft: null }))
  },
}

// ── 9. DLR2 / DLR3 sheet rows ──────────────────────────────────────────
type Cells = Record<string, string>
type DlrLocal = LocalItem & { kind: DlrKind; atmId: string; rows: Cells[] }
const DLR_DATE: Record<DlrKind, string> = { dlr2: 'fundsDate', dlr3: 'date' }
const rowKey = (kind: DlrKind, r: Cells) =>
  kind === 'dlr3'
    ? `${r.date}|${r.deno}`
    : r.fundsDate
      ? `d|${r.fundsDate}`
      : `j|${JSON.stringify(
          Object.entries(r)
            .filter(([k]) => !['id', 'rowId', 'atmId', 'group'].includes(k))
            .sort(),
        )}`
const stripRow = (r: Record<string, unknown>): Cells =>
  Object.fromEntries(
    Object.entries(r)
      .filter(([k]) => !['id', 'rowId', '_id', 'isTotal', 'atmId', 'group'].includes(k))
      .map(([k, v]) => [k, v == null ? '' : String(v)]),
  )
const dlrKind: Kind = {
  id: 'dlr-rows',
  title: 'DLR2 / DLR3 sheet rows',
  description:
    'Rows typed into a DLR2 / DLR3 sheet in the browser. The server sheet of that ATM is re-saved with PUT /reports/dlr/:kind/:atmId as its current rows plus the browser rows it does not have yet (matched by date, and denomination for DLR3).',
  sources: ['dexter.reports.dlr2-detail.v1', 'dexter.reports.dlr3-detail.v1'],
  scan: () =>
    (['dlr2', 'dlr3'] as DlrKind[]).flatMap((kind) =>
      Object.entries(dlrDetailStores[kind].get() ?? {})
        .map(([atmId, rows]) => ({ atmId, rows: (rows ?? []).filter((r) => !r.isTotal).map(stripRow) }))
        .filter((x) => x.rows.length)
        .map((x): DlrLocal => ({
          key: `${kind}|${x.atmId}`,
          label: `${kind.toUpperCase()} · ${x.atmId}`,
          detail: `${x.rows.length} row(s)`,
          kind,
          atmId: x.atmId,
          rows: x.rows,
        })),
    ),
  run: (items, progress) =>
    each(items as DlrLocal[], progress, async (it) => {
      const sheet = await get<{ rows: { data: Record<string, unknown> }[] }>(`/reports/dlr/${it.kind}/${enc(it.atmId)}`)
      const serverRows = sheet.rows.map((r) => stripRow(r.data ?? {}))
      const have = new Set(serverRows.map((r) => rowKey(it.kind, r)))
      const add = it.rows.filter((r) => !have.has(rowKey(it.kind, r)))
      if (!add.length) return skip(it, `All ${it.rows.length} row(s) are already on the server`)
      if (it.kind === 'dlr3' && add.some((r) => !r[DLR_DATE.dlr3]))
        return fail(it, 'Some browser rows have no date (DLR3 needs a date and a denomination)')
      await put(`/reports/dlr/${it.kind}/${enc(it.atmId)}`, { rows: [...serverRows, ...add] })
      return ok(
        it,
        `Added ${add.length} row(s)${add.length < it.rows.length ? `; ${it.rows.length - add.length} already on the server` : ''}${serverRows.length ? `; the ${serverRows.length} server row(s) were kept` : ''}`,
      )
    }),
  clear: (keys) => {
    const drop = new Set(keys)
    for (const kind of ['dlr2', 'dlr3'] as DlrKind[])
      dlrDetailStores[kind].set((m) => Object.fromEntries(Object.entries(m).filter(([atm]) => !drop.has(`${kind}|${atm}`))))
  },
}

// ── 10. Network registrations ──────────────────────────────────────────
const SEED_REGS = new Set(['REG-2611-001', 'REG-2611-002'])
type RegLocal = LocalItem & { reg: Registration }
type ServerReg = { regId: string; tier: string; stage: string; form?: { mobile?: string; email?: string; companyName?: string } }
const netregKind: Kind = {
  id: 'netreg',
  title: 'Network registrations',
  description:
    'Franchise / Master / Super Master registrations started in the browser. Created as a Draft with POST /netreg (form + document names; the files themselves were never uploaded). Activation links have to be generated and sent again.',
  sources: ['dexter.networkMgmt.v1'],
  scan: () =>
    (modStore.get().registrations ?? [])
      .filter((r) => r?.id && !SEED_REGS.has(r.id))
      .map((r): RegLocal => ({
        key: r.id,
        label: `${r.id} · ${r.tier}`,
        detail: `${r.form.companyName || r.form.contactName || '—'} · ${r.stage}`,
        reg: r,
      })),
  run: (items, progress) =>
    each(items as RegLocal[], progress, async (it) => {
      const f = it.reg.form
      if (it.reg.stage === 'Approved' || it.reg.stage === 'Rejected')
        return fail(it, `It was ${it.reg.stage.toLowerCase()} in this browser only. Register it again if it is still needed.`)
      const q = f.mobile || f.email || f.companyName
      if (q) {
        const found = await fetchAll<ServerReg>('/netreg', { q }, 2)
        const same = found.find(
          (s) =>
            s.tier === it.reg.tier &&
            ((f.mobile && s.form?.mobile === f.mobile) ||
              (f.email && lc(s.form?.email) === lc(f.email)) ||
              (!f.mobile && !f.email && lc(s.form?.companyName) === lc(f.companyName))),
        )
        if (same) return skip(it, `Already on the server as ${same.regId} (${same.stage})`)
      }
      const { form, docs } = formToBody(f)
      const made = await post<{ regId: string }>('/netreg', { tier: it.reg.tier, method: it.reg.method, form, docs })
      return ok(it, `Created ${made.regId} as Draft${it.reg.stage !== 'Draft' ? ` (it was "${it.reg.stage}" in this browser)` : ''}`)
    }),
  clear: (keys) => {
    const drop = new Set(keys)
    modStore.set((s) => ({ ...s, registrations: s.registrations.filter((r) => !drop.has(r.id)) }))
  },
}

// ── 11. Franchise change requests (mapping, entity type, staff remap) ──
type ReqLocal = LocalItem & { source: 'mapping' | 'entity' | 'staff'; frId: string; status: string; body: Record<string, unknown> }
const parentBody = (p: { kind: string; id: string }) => ({ kind: p.kind, ...(p.kind === 'Company' ? {} : { id: p.id }) })
const requestsKind: Kind = {
  id: 'franchise-requests',
  title: 'Franchise change requests',
  description:
    'Mapping, entity-type and staff / team remap requests raised in the browser. Pending ones are raised again with POST /franchises/:frId/requests (the approver decides them there); decided ones need nothing more.',
  sources: ['dexter.networkMgmt.v1', 'dexter.masterHub.v1'],
  scan: () => {
    const m = modStore.get()
    return [
      ...(m.mappingRequests ?? []).map((r): ReqLocal => ({
        key: `mapping|${r.id}`,
        label: `${r.frId} · mapping change`,
        detail: `→ ${r.to.kind} ${r.to.name} · ${r.status}`,
        source: 'mapping',
        frId: r.frId,
        status: r.status,
        body: { type: 'mapping', reason: r.reason, parent: parentBody(r.to) },
      })),
      ...(m.entityRequests ?? []).map((r): ReqLocal => ({
        key: `entity|${r.id}`,
        label: `${r.frId} · entity type change`,
        detail: `${r.from} → ${r.to} · ${r.status}`,
        source: 'entity',
        frId: r.frId,
        status: r.status,
        body: { type: 'entity', reason: r.reason, entity: r.to },
      })),
      ...(hubStore.get().staffRequests ?? []).map((r): ReqLocal => ({
        key: `staff|${r.id}`,
        label: `${r.frId} · staff / team remap`,
        detail: `→ ${r.to.kind} ${r.to.name} · ${r.status}`,
        source: 'staff',
        frId: r.frId,
        status: r.status === 'Pending Approval' ? 'Pending' : r.status,
        body: {
          type: 'staff-remap',
          reason: r.reason,
          parent: parentBody(r.to),
          ...(/^\d{4}-\d{2}-\d{2}$/.test(r.effectiveDate ?? '') ? { effectiveDate: r.effectiveDate } : {}),
        },
      })),
    ]
  },
  run: (items, progress) =>
    each(items as ReqLocal[], progress, async (it) => {
      if (it.status !== 'Pending') return skip(it, `Already ${it.status.toLowerCase()} — nothing to import`)
      if (String(it.body.reason ?? '').trim().length < 5) return fail(it, 'The reason is shorter than the 5 characters the server needs')
      try {
        const made = await post<{ requestId: string }>(`/franchises/${enc(it.frId)}/requests`, it.body)
        return ok(it, `Raised ${made.requestId} (waiting for approval)`)
      } catch (e) {
        if (is409(e, 'REQUEST_PENDING', 'NO_CHANGE')) return skip(it, (e as ApiError).message)
        throw e
      }
    }),
  clear: (keys) => {
    const drop = new Set(keys)
    modStore.set((s) => ({
      ...s,
      mappingRequests: s.mappingRequests.filter((r) => !drop.has(`mapping|${r.id}`)),
      entityRequests: s.entityRequests.filter((r) => !drop.has(`entity|${r.id}`)),
    }))
    hubStore.set((s) => ({ ...s, staffRequests: s.staffRequests.filter((r) => !drop.has(`staff|${r.id}`)) }))
  },
}

// ── 12. Apna app registrations ─────────────────────────────────────────
const SEED_APNA = new Set(SEED_APNA_APP_REGISTRATIONS.map((r) => r.id))
type ApnaLocal = LocalItem & { r: ApnaAppRegistration }
type ServerApna = { appId: string; sn: string; atmId: string; userId: string }
const apnaKind: Kind = {
  id: 'apna-app',
  title: 'Apna app registrations',
  description:
    'Apna app user registrations added in the browser. Created with POST /apna-app (the password is stored hashed). One whose S.N., or ATM ID + user ID, is already on the server is skipped.',
  sources: ['dexter.apna_app.registrations.v1'],
  scan: () =>
    (apnaAppStore.get() ?? [])
      .filter((r) => r?.id && !SEED_APNA.has(r.id))
      .map((r): ApnaLocal => ({ key: r.id, label: `${r.id} · S.N. ${r.sn}`, detail: `${r.atmId} · ${r.franchiseName}`, r })),
  run: async (items, progress) => {
    let server: ServerApna[] | null = null
    return each(items as ApnaLocal[], progress, async (it) => {
      server ??= await fetchAll<ServerApna>('/apna-app')
      const r = it.r
      const same = server.find((s) => lc(s.atmId) === lc(r.atmId) && lc(s.userId) === lc(r.userId))
      if (same) return skip(it, `Already on the server as ${same.appId}`)
      if (server.some((s) => s.sn === r.sn))
        return fail(it, `S.N. ${r.sn} is already used by another registration on the server; edit the S.N. and import again`)
      if ((r.password ?? '').length < 4) return fail(it, 'The browser copy has no password of at least 4 characters')
      const body = {
        sn: r.sn,
        siteLoiNumber: r.siteLoiNumber,
        atmId: r.atmId,
        location: r.location,
        franchiseName: r.franchiseName,
        franchiseContact: r.franchiseContact,
        franchiseEmail: r.franchiseEmail ?? '',
        masterFranchise: r.masterFranchise ?? '',
        masterContact: r.masterContact ?? '',
        masterEmail: r.masterEmail ?? '',
        userId: r.userId,
        password: r.password,
      }
      const made = await post<ServerApna>('/apna-app', body)
      server.push(made)
      return ok(it, `Created ${made.appId}`)
    })
  },
  clear: (keys) => {
    const drop = new Set(keys)
    apnaAppStore.set((xs) => xs.filter((r) => !drop.has(r.id)))
  },
}

export const KINDS: Kind[] = [
  opsKind,
  notesKind,
  emailKind,
  aiKind,
  columnsKind,
  valuesKind,
  remindersKind,
  draftsKind,
  dlrKind,
  netregKind,
  requestsKind,
  apnaKind,
]

/** Checked and found nothing to import (kept on the page so the answer is visible). */
export const NOTHING_STORED = [
  {
    title: 'Support tickets',
    reason: 'The earlier tickets screen kept tickets only while the page was open (no browser store), so there is nothing to import.',
  },
  {
    title: 'Complaint AI dashboard reviews and recommendations',
    reason:
      'The AI dashboard (dexter.complaints.aireview.v1 / dexter.complaints.ai.v2) is still a labelled demo with no server storage; its browser data stays where it is.',
  },
]
