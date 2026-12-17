// Real-time refresh (08.12.2026): one Server-Sent-Events stream per tab (GET /live/stream) announces every write any
// user makes. Screens never get data from it — they re-read through their own API (useApi, store loaders), so every
// panel shows the same, current record without a manual reload. Also refreshes when the tab becomes visible again.
import { api, apiEnabled, hasTokens } from './api'
import { getSession, isFranchiseSession } from './auth'

export type LiveChange = { id: number; at: string; method: string; area: string; path: string; by?: string; byName?: string }
type Listener = (changes: LiveChange[]) => void

const listeners = new Set<Listener>()
let pending: LiveChange[] = []
let flushTimer: ReturnType<typeof setTimeout> | null = null
let hiddenSince: number | null = null
let started = false
let connected = false
const statusListeners = new Set<(on: boolean) => void>()

/** Subscribe to (debounced, batched) changes. Returns the unsubscribe function. */
export function onLiveChange(fn: Listener): () => void {
  ensureStarted()
  listeners.add(fn)
  return () => void listeners.delete(fn)
}
export const liveConnected = () => connected
export function onLiveStatus(fn: (on: boolean) => void): () => void {
  statusListeners.add(fn)
  return () => void statusListeners.delete(fn)
}
const setConnected = (on: boolean) => {
  if (connected === on) return
  connected = on
  statusListeners.forEach((f) => f(on))
}

function queue(c: LiveChange) {
  pending.push(c)
  // a hidden tab catches up in one go when it is shown again
  if (document.visibilityState === 'hidden') return
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, 350)
}
function flush() {
  flushTimer = null
  if (!pending.length) return
  const batch = pending
  pending = []
  listeners.forEach((l) => {
    try {
      l(batch)
    } catch {
      /* a broken listener must not stop the others */
    }
  })
}
/** User the stream answered 403 for (own-franchise scope) — not asked again until someone else signs in. */
let refusedFor: string | null = null
const who = () => getSession()?.userId ?? getSession()?.email ?? ''
async function streamLoop() {
  let wait = 1000
  for (;;) {
    // the stream is staff-only (blockFranchisee): franchise users never open it
    if (!hasTokens() || isFranchiseSession() || (refusedFor !== null && refusedFor === who())) {
      setConnected(false)
      await sleep(3000)
      continue
    }
    try {
      const res = await api<Response>('/live/stream', { raw: true })
      if (res.status === 403) refusedFor = who()
      if (!res.ok || !res.body) throw new Error(`live stream ${res.status}`)
      setConnected(true)
      wait = 1000
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buf = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buf += value
        let i: number
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i)
          buf = buf.slice(i + 2)
          let event = 'message'
          let data = ''
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) event = line.slice(6).trim()
            else if (line.startsWith('data:')) data += line.slice(5).trim()
          }
          if (event === 'change' && data) {
            try {
              queue(JSON.parse(data) as LiveChange)
            } catch {
              /* ignore a malformed event */
            }
          }
        }
      }
    } catch {
      /* reconnect below */
    }
    setConnected(false)
    await sleep(wait)
    wait = Math.min(wait * 2, 30_000)
  }
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function ensureStarted() {
  if (started || !apiEnabled || typeof window === 'undefined') return
  started = true
  void streamLoop()
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenSince = Date.now()
      return
    }
    // back on the tab: replay what arrived meanwhile, or a generic refresh after a long absence (stream may have dropped)
    const away = hiddenSince ? Date.now() - hiddenSince : 0
    hiddenSince = null
    if (!pending.length && away > 60_000) pending.push({ id: 0, at: new Date().toISOString(), method: 'GET', area: '*', path: '*' })
    flush()
  })
}
