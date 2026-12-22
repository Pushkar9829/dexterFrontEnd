// Helpers for the complaint dashboards (same CSV columns and clock as the current app's dashboards).
import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { patch, post } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import {
  atmById,
  fmtDT,
  nowMs,
  sla,
  statusLabel,
  type CSpare,
  type CTask,
  type CVendor,
  type CVisit,
  type Complaint,
} from '@/data/complaints'
import { useApi } from '@/lib/useApi'
import { stateOf } from './filters'

/** Ticking clock (30 s), on the current app's clock (frozen demo period in mock mode). */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(nowMs)
  useEffect(() => {
    const t = setInterval(() => setNow(nowMs()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

/** The current app's complaint CSV (Management / Operations dashboards). */
export const complaintCsv = (name: string, rows: Complaint[], now: number) =>
  downloadCsv(
    name,
    [
      'Complaint ID',
      'Received',
      'ATM ID',
      'Site',
      'State',
      'Category',
      'Subcategory',
      'Priority',
      'Owner',
      'Department',
      'SLA',
      'Escalation',
      'Status',
      'Docket',
    ],
    rows.map((c) => {
      const a = atmById(c.atmId)
      return [
        c.id,
        fmtDT(c.receivedAt),
        c.atmId,
        a?.siteId ?? '',
        stateOf(c),
        c.category,
        c.subcategory,
        c.priority,
        c.owner,
        c.department,
        sla(c, now).label,
        `L${c.escalationLevel}`,
        statusLabel(c),
        c.docket,
      ]
    }),
  )

/* ---------------- Operations dashboard work items on the server (/ops-dash/items) ---------------- */
// Tasks, field visits, vendor and spare dependencies of a complaint. API mode: loaded from and saved to the server
// (Complaints View to read, Complaints Edit to change). Without a backend the dashboard keeps the current app's
// browser-only enrichments of the complaint store.

export type ApiOpsItem = {
  itemId: string
  kind: 'task' | 'visit' | 'vendor' | 'spare'
  complaintId: string
  title?: string
  owner?: string
  due?: string
  dependency?: string
  done?: boolean
  at?: string
  purpose?: string
  engineer?: string
  note?: string
  vendor?: string
  item?: string
  lastChased?: string
  expectedBy?: string
  log?: string[]
  part?: string
  model?: string
  depot?: string
  eta?: string
  cost?: number
  status?: string
}
export type OpsItemPatch = Partial<{ done: boolean; status: string; note: string; chase: true; logNote: string }>
/** POST /ops-dash/items body (dates as ISO date-times, cost in rupees). */
export type OpsItemCreate =
  | { kind: 'task'; complaintId: string; title: string; owner: string; due: string; dependency?: string }
  | { kind: 'visit'; complaintId: string; at: string; purpose: string; engineer: string; status?: string; note?: string }
  | { kind: 'vendor'; complaintId: string; vendor: string; item: string; expectedBy?: string }
  | { kind: 'spare'; complaintId: string; part: string; model: string; depot: string; eta?: string; cost?: number }
export type ComplaintWork = { tasks: CTask[]; visits: CVisit[]; vendors: CVendor[]; spares: CSpare[] }

const toWork = (items: ApiOpsItem[]) => {
  const by = new Map<string, ComplaintWork>()
  for (const x of items) {
    const w = by.get(x.complaintId) ?? { tasks: [], visits: [], vendors: [], spares: [] }
    if (x.kind === 'task')
      w.tasks.push({
        id: x.itemId,
        title: x.title ?? '',
        owner: x.owner ?? '',
        due: x.due ?? '',
        dependency: x.dependency ?? '',
        done: x.done,
      })
    else if (x.kind === 'visit')
      w.visits.push({
        id: x.itemId,
        at: x.at ?? '',
        purpose: x.purpose ?? '',
        engineer: x.engineer ?? '',
        status: (x.status ?? 'Scheduled') as CVisit['status'],
        note: x.note ?? '',
      })
    else if (x.kind === 'vendor')
      w.vendors.push({
        id: x.itemId,
        vendor: x.vendor ?? '',
        item: x.item ?? '',
        status: (x.status ?? 'Pending') as CVendor['status'],
        lastChased: x.lastChased,
        expectedBy: x.expectedBy,
        log: x.log ?? [],
      })
    else
      w.spares.push({
        id: x.itemId,
        part: x.part ?? '',
        model: x.model ?? '',
        depot: x.depot ?? '',
        status: (x.status ?? 'Awaiting approval') as CSpare['status'],
        eta: x.eta,
        cost: x.cost,
      })
    by.set(x.complaintId, w)
  }
  return by
}

/**
 * Server work items grouped by complaint (API mode only; `enabled` false → nothing is fetched). `complaintId`
 * narrows the load to one complaint (the complaint record). `create` / `update` await POST / PATCH and put the
 * saved item into the list; they throw on failure (the caller shows the server's error).
 */
export function useOpsItems(enabled: boolean, complaintId?: string) {
  const q = useApi(
    async () => (enabled ? fetchAll<ApiOpsItem>('/ops-dash/items', { sort: 'createdAt', complaintId: complaintId || undefined }) : []),
    [enabled, complaintId],
  )
  const byComplaint = useMemo(() => toWork(q.data ?? []), [q.data])
  const update = async (itemId: string, body: OpsItemPatch) => {
    const saved = await patch<ApiOpsItem>(`/ops-dash/items/${encodeURIComponent(itemId)}`, body)
    q.setData((xs) => (xs ?? []).map((x) => (x.itemId === saved.itemId ? saved : x)))
    return saved
  }
  const create = async (body: OpsItemCreate) => {
    const saved = await post<ApiOpsItem>('/ops-dash/items', body)
    q.setData((xs) => [...(xs ?? []), saved])
    return saved
  }
  return { byComplaint, loading: q.loading && !q.data, error: q.error, reload: q.reload, update, create }
}

export type OpsItems = ReturnType<typeof useOpsItems>
/** The complaint record's work items (provided by ComplaintRecord in API mode; null without a backend). */
export const RecordOpsContext = createContext<OpsItems | null>(null)
export const useRecordOps = () => useContext(RecordOpsContext)
export const EMPTY_WORK: ComplaintWork = { tasks: [], visits: [], vendors: [], spares: [] }
