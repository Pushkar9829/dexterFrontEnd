// No-backend (mock) mode only: follow-up flags and records linked after send, kept in this browser like the current app
// kept them in its local store. With a backend both live on the server (PATCH /mail/:id { followUp, followUpAt, link }).
// The compact-rows preference is always a per-browser setting.
import { useSyncExternalStore } from 'react'
import { apiEnabled } from '@/lib/api'

/** True when follow-ups and after-send links are kept in this browser (no backend). */
export const mailLocalMode = !apiEnabled

type LocalLink = { module: string; refId: string; label?: string }
type State = { followUps: string[]; links: Record<string, LocalLink> }
const KEY = 'dexter.v2.mail.local'
const COMPACT = 'dexter.v2.mail.compact'

let cache: State | null = null
const listeners = new Set<() => void>()
function read(): State {
  if (cache) return cache
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null') as State | null
    cache = v && Array.isArray(v.followUps) && v.links ? v : { followUps: [], links: {} }
  } catch {
    cache = { followUps: [], links: {} }
  }
  return cache
}
function write(next: State) {
  cache = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage blocked: keep for this visit */
  }
  listeners.forEach((l) => l())
}
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const useMailLocal = () => useSyncExternalStore(subscribe, read, read)
export const mailLocal = {
  isFollowUp: (id: string) => read().followUps.includes(id),
  toggleFollowUp(id: string) {
    const s = read()
    const on = !s.followUps.includes(id)
    write({ ...s, followUps: on ? [...s.followUps, id] : s.followUps.filter((x) => x !== id) })
    return on
  },
  link: (id: string): LocalLink | undefined => read().links[id],
  setLink(id: string, link: LocalLink | null) {
    const s = read()
    const links = { ...s.links }
    if (link) links[id] = link
    else delete links[id]
    write({ ...s, links })
  },
}

export function readCompact() {
  try {
    return localStorage.getItem(COMPACT) === '1'
  } catch {
    return false
  }
}
export function writeCompact(on: boolean) {
  try {
    localStorage.setItem(COMPACT, on ? '1' : '0')
  } catch {
    /* ignore */
  }
}
