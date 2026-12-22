// Expense master (heads, per-line limit, monthly cap, receipt rule, active).
//  - API mode: the server master (GET / POST / PATCH / DELETE /hrms/expense-heads, POST /hrms/expense-heads/restore-standard).
//    Every HRMS user reads it; HRMS Edit writes it. The server seeds the 24 standard heads on first read and enforces
//    "active head", "receipt mandatory" and the per-line limit on every claim line (the monthly cap is guidance only).
//  - No-backend (mock) mode: kept in this browser (localStorage), as before.
import { useEffect, useSyncExternalStore } from 'react'
import { apiEnabled, del, get, patch, post } from '@/lib/api'
import { EXPENSE_HEADS } from './expenseTypes'

export type HeadCategory = 'Travel & field' | 'Office administration' | 'Staff welfare' | 'Other'
export const HEAD_CATEGORIES: HeadCategory[] = ['Travel & field', 'Office administration', 'Staff welfare', 'Other']
export const APPLICABLE_TO = ['All employees', 'Office staff', 'Field staff', 'Other staff'] as const
export type MasterHead = {
  id: string
  name: string
  category: HeadCategory
  /** Per-line limit in paise; null = no limit set. */
  singleLimitPaise: number | null
  /** Monthly cap per employee in paise; null = no cap set. */
  monthlyCapPaise: number | null
  receiptMandatory: boolean
  active: boolean
  applicableTo: (typeof APPLICABLE_TO)[number]
  notes?: string
  /** Server: one of the 24 standard heads. */
  standard?: boolean
}
type ServerHead = Omit<MasterHead, 'id'> & { headId: string }
const fromServer = (h: ServerHead): MasterHead => ({
  id: h.headId,
  name: h.name,
  category: h.category,
  singleLimitPaise: h.singleLimitPaise ?? null,
  monthlyCapPaise: h.monthlyCapPaise ?? null,
  receiptMandatory: h.receiptMandatory,
  active: h.active,
  applicableTo: h.applicableTo,
  notes: h.notes || undefined,
  standard: h.standard,
})
const toServer = (h: MasterHead) => ({
  name: h.name,
  category: h.category,
  singleLimitPaise: h.singleLimitPaise,
  monthlyCapPaise: h.monthlyCapPaise,
  receiptMandatory: h.receiptMandatory,
  active: h.active,
  applicableTo: h.applicableTo,
  notes: h.notes ?? '',
})

/** True when the master lives on the server (and the server enforces its rules). */
export const masterOnServer = apiEnabled

// ── store ──
type State = { heads: MasterHead[]; loading: boolean; error: string | null; loaded: boolean }
const KEY = 'dexter.v2.hrms.expenseMaster'
const seed = (): MasterHead[] =>
  EXPENSE_HEADS.map((name, i) => ({
    id: `head-${i + 1}`,
    name,
    category: 'Other',
    singleLimitPaise: null,
    monthlyCapPaise: null,
    receiptMandatory: false,
    active: true,
    applicableTo: 'All employees',
  }))

let state: State | null = null
const listeners = new Set<() => void>()
function readLocal(): MasterHead[] {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as MasterHead[]) : null
    return Array.isArray(parsed) ? parsed : seed()
  } catch {
    return seed()
  }
}
function snapshot(): State {
  state ??= apiEnabled
    ? { heads: [], loading: false, error: null, loaded: false }
    : { heads: readLocal(), loading: false, error: null, loaded: true }
  return state
}
function setState(p: Partial<State>) {
  state = { ...snapshot(), ...p }
  listeners.forEach((l) => l())
}
function writeLocal(next: MasterHead[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage blocked: keep the in-memory copy for this visit */
  }
  setState({ heads: next })
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

let inflight: Promise<void> | null = null
/** (Re)load the server master; no-op in mock mode. */
export function loadExpenseMaster(force = false): Promise<void> {
  if (!apiEnabled) return Promise.resolve()
  if (inflight) return inflight
  if (!force && snapshot().loaded) return Promise.resolve()
  setState({ loading: true, error: null })
  inflight = get<{ items: ServerHead[] }>('/hrms/expense-heads')
    .then((r) => setState({ heads: r.items.map(fromServer), loading: false, loaded: true }))
    .catch((e: unknown) => setState({ loading: false, error: e instanceof Error ? e.message : 'Could not load the expense heads' }))
    .finally(() => (inflight = null))
  return inflight
}

/** Heads plus loading / error state (loads the server master on first use). */
export function useExpenseMasterState() {
  const s = useSyncExternalStore(subscribe, snapshot, snapshot)
  useEffect(() => {
    void loadExpenseMaster()
  }, [])
  return s
}
export const useExpenseMaster = () => useExpenseMasterState().heads

/** Mutations: server calls in API mode (errors are thrown for the caller to show), localStorage otherwise. */
export const expenseMaster = {
  all: () => snapshot().heads,
  async save(h: MasterHead, isNew: boolean) {
    if (!apiEnabled) {
      const all = snapshot().heads
      writeLocal(all.some((x) => x.id === h.id) ? all.map((x) => (x.id === h.id ? h : x)) : [h, ...all])
      return
    }
    if (isNew) await post('/hrms/expense-heads', toServer(h))
    else await patch(`/hrms/expense-heads/${encodeURIComponent(h.id)}`, toServer(h))
    await loadExpenseMaster(true)
  },
  async setActive(h: MasterHead, active: boolean) {
    if (!apiEnabled) return expenseMaster.save({ ...h, active }, false)
    // optimistic toggle, reverted by the reload if the server refuses
    setState({ heads: snapshot().heads.map((x) => (x.id === h.id ? { ...x, active } : x)) })
    try {
      await patch(`/hrms/expense-heads/${encodeURIComponent(h.id)}`, { active })
    } finally {
      await loadExpenseMaster(true)
    }
  },
  async remove(id: string) {
    if (!apiEnabled) return writeLocal(snapshot().heads.filter((x) => x.id !== id))
    await del(`/hrms/expense-heads/${encodeURIComponent(id)}`)
    await loadExpenseMaster(true)
  },
  /** Mock: reset to the standard list. Server: add the missing standard heads and reactivate them (custom heads kept). */
  async reset() {
    if (!apiEnabled) return writeLocal(seed())
    await post('/hrms/expense-heads/restore-standard')
    await loadExpenseMaster(true)
  },
}
export const headByName = (heads: MasterHead[], name: string) =>
  heads.find((h) => h.name.toLowerCase() === name.trim().replace(/\s+/g, ' ').toLowerCase())
