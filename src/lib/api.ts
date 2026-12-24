// HTTP client for the Dexter ERP backend (C:\free\dexter\backend, /api/v1).
// Mode: VITE_API_URL set → live backend; unset → the app keeps running on the local demo stores (mock mode),
// so the static demo deployment keeps working. Use `apiEnabled` to branch.
// Tokens: short-lived access token in memory + localStorage, rotating refresh token in localStorage.

import { panelHeaders } from './panel'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? ''
export const apiEnabled = API_URL !== ''

const TK = 'dexter.api.tokens.v1'
type Tokens = { accessToken: string; refreshToken: string; expiresAt: number }
let tokens: Tokens | null = (() => {
  try {
    const raw = localStorage.getItem(TK)
    return raw ? (JSON.parse(raw) as Tokens) : null
  } catch {
    return null
  }
})()

export function setTokens(t: { accessToken: string; refreshToken: string; expiresIn: number } | null) {
  forgetReads()
  tokens = t ? { accessToken: t.accessToken, refreshToken: t.refreshToken, expiresAt: Date.now() + t.expiresIn * 1000 } : null
  try {
    if (tokens) localStorage.setItem(TK, JSON.stringify(tokens))
    else localStorage.removeItem(TK)
  } catch {
    /* ignore */
  }
}
export const hasTokens = () => tokens !== null

/** Stable per-browser device id (device binding on the backend). */
export function deviceId(): string {
  const k = 'dexter.deviceId'
  try {
    let id = localStorage.getItem(k)
    if (!id) {
      id = `web-${crypto.randomUUID()}`
      localStorage.setItem(k, id)
    }
    return id
  } catch {
    return 'web-anonymous'
  }
}

export class ApiError extends Error {
  status: number
  code: string
  details?: unknown
  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

/**
 * RBAC phase 6 — body of a 202 from a multi-sign approval-chain step (engine 'new' + an extra sign-off configured by
 * the Super Admin): the caller's signature is stored, the transition has NOT run, `next` must sign first.
 * `api()` throws it as a PendingApprovalError so a 202 body is never mistaken for the updated record.
 */
export type PendingApprovalBody = {
  pendingApproval: true
  chain: string
  signed: { label: string; name: string; at?: string }[]
  next: string
  /** Who may sign next (role names / permissions), when the server sends it. */
  nextWho?: string[]
  remaining: number
  message?: string
}
export const pendingApprovalMessage = (b: Pick<PendingApprovalBody, 'next' | 'nextWho' | 'message'>) =>
  b.message ?? `Your approval is recorded — waiting for "${b.next}"${b.nextWho?.length ? ` (${b.nextWho.join(', ')})` : ''}.`
export class PendingApprovalError extends ApiError {
  body: PendingApprovalBody
  constructor(body: PendingApprovalBody) {
    super(202, 'PENDING_APPROVAL', pendingApprovalMessage(body), body)
    this.body = body
  }
}
export const isPendingApproval = (e: unknown): e is PendingApprovalError => e instanceof PendingApprovalError

let refreshing: Promise<boolean> | null = null
const sessionOf = (t: Tokens | null) => t?.refreshToken.split('.')[0]
/**
 * Another tab of this browser may have renewed the same sign-in already: take its newer tokens. Presenting our old
 * refresh token again would look like token theft to the server, which then ends the session (REFRESH_REUSE).
 */
function adoptNewerTokens(): boolean {
  try {
    const saved = JSON.parse(localStorage.getItem(TK) ?? 'null') as Tokens | null
    if (!saved || !tokens || saved.refreshToken === tokens.refreshToken || sessionOf(saved) !== sessionOf(tokens)) return false
    tokens = saved
    return true
  } catch {
    return false
  }
}
/** One tab at a time (Web Locks: https and localhost); browsers without it just run. */
const oneTabAtATime = <T>(fn: () => Promise<T>): Promise<T> =>
  navigator.locks ? (navigator.locks.request('dexter.api.refresh', fn) as Promise<T>) : fn()
async function refreshTokens(): Promise<boolean> {
  if (!tokens) return false
  refreshing ??= oneTabAtATime(async () => {
    try {
      if (adoptNewerTokens() && tokens!.expiresAt - Date.now() > 30_000) return true
      if (!tokens) return false
      const r = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: tokens.refreshToken, deviceId: deviceId() }),
      })
      if (!r.ok) {
        if (adoptNewerTokens()) return true
        // server restarting or busy: keep the sign-in and try again with the next request
        if (r.status >= 500 || r.status === 429) return false
        setTokens(null)
        return false
      }
      setTokens(await r.json())
      return true
    } catch {
      return false
    } finally {
      setTimeout(() => (refreshing = null), 0)
    }
  })
  return refreshing
}

/** Listeners for "session ended" (401 after refresh failed, or LOGGED_IN_ELSEWHERE / IDLE_TIMEOUT). */
const sessionEnded = new Set<(code: string) => void>()
export const onSessionEnded = (fn: (code: string) => void) => (sessionEnded.add(fn), () => sessionEnded.delete(fn))

type Opts = {
  method?: string
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  form?: FormData
  auth?: boolean
  raw?: boolean
}

/**
 * Registration form opened by the applicant (/apply/<token>): every call goes to the public routes of that one link,
 * never with a sign-in that may be saved in this browser.
 */
let applicantToken = ''
export const setApplicantToken = (token: string) => void (applicantToken = token)

export async function api<T = unknown>(route: string, options: Opts = {}): Promise<T> {
  const path = applicantToken ? `/apply/${applicantToken}${route}` : route
  const opts = applicantToken ? { ...options, auth: false } : options
  if (!apiEnabled) throw new ApiError(0, 'API_DISABLED', 'Backend API is not configured (VITE_API_URL).')
  const q = opts.query
    ? '?' +
      new URLSearchParams(
        Object.entries(opts.query)
          .filter(([, v]) => v !== undefined && v !== null && v !== '')
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : ''
  const doFetch = () => {
    const headers: Record<string, string> = { 'X-Device-Id': deviceId(), ...panelHeaders(path) }
    if (!opts.form) headers['Content-Type'] = 'application/json'
    if (opts.auth !== false && tokens) headers.Authorization = `Bearer ${tokens.accessToken}`
    return fetch(`${API_URL}${path}${q === '?' ? '' : q}`, {
      method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    })
  }
  const saves = !!(opts.body || opts.form || (opts.method && opts.method !== 'GET'))
  if (opts.auth !== false && tokens && tokens.expiresAt - Date.now() < 30_000) await refreshTokens()
  let res = await doFetch().finally(() => saves && forgetReads())
  if (res.status === 401 && opts.auth !== false && tokens) {
    const body = await res
      .clone()
      .json()
      .catch(() => ({}))
    const code = body?.error?.code ?? ''
    if (code === 'LOGGED_IN_ELSEWHERE' || code === 'IDLE_TIMEOUT' || code === 'SESSION_IDLE' || code === 'SESSION_REVOKED') {
      setTokens(null)
      sessionEnded.forEach((f) => f(code))
    } else if (await refreshTokens()) res = await doFetch()
    else if (!tokens) sessionEnded.forEach((f) => f('UNAUTHORIZED')) // refused; a server that did not answer keeps the sign-in
  }
  if (opts.raw) return res as unknown as T
  const text = await res.text()
  const data = text
    ? (() => {
        try {
          return JSON.parse(text)
        } catch {
          return text
        }
      })()
    : undefined
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: unknown } })?.error
    throw new ApiError(res.status, e?.code ?? `HTTP_${res.status}`, e?.message ?? res.statusText, e?.details)
  }
  if (res.status === 202 && data && typeof data === 'object' && (data as { pendingApproval?: unknown }).pendingApproval === true)
    throw new PendingApprovalError(data as PendingApprovalBody)
  return data as T
}

/**
 * Reads still on their way. Two parts of a page that ask for the same thing at the same moment share one request.
 * Forgotten on every save, live change and sign-in, so a read that starts after a change always asks the server again.
 */
const reads = new Map<string, Promise<unknown>>()
export function forgetReads() {
  reads.clear()
}
export function get<T>(p: string, query?: Opts['query']): Promise<T> {
  const key = p + JSON.stringify(query ?? null)
  const running = reads.get(key) as Promise<T> | undefined
  if (running) return running.then((d) => structuredClone(d)) // its own copy: a page may sort or change what it got
  const read = api<T>(p, { query })
  reads.set(key, read)
  const done = () => void (reads.get(key) === read && reads.delete(key))
  read.then(done, done)
  return read
}
export const post = <T>(p: string, body?: unknown) => api<T>(p, { method: 'POST', body: body ?? {} })
export const patch = <T>(p: string, body?: unknown) => api<T>(p, { method: 'PATCH', body: body ?? {} })
export const put = <T>(p: string, body?: unknown) => api<T>(p, { method: 'PUT', body: body ?? {} })
/** DELETE; `body` for soft deletes that need a `{ reason }`. */
export const del = <T>(p: string, body?: unknown) => api<T>(p, { method: 'DELETE', body })

/**
 * Owner of an uploaded file (POST /files fields). Downloads are authorised by the module that owns the file:
 * `entity` first (backend files/access.ts BY_ENTITY, case-insensitive — e.g. FinanceRecord, LegalCheque, Complaint,
 * WorkTask), else `purpose` (BY_PURPOSE — e.g. legal, kyc, complaint-evidence, wla-statement). `purpose` also selects
 * the allowed types: wla-statement / txn-data / tds / payout-file add CSV + XLSX, complaint-evidence adds MP4.
 * A file without a known owner is readable only by its uploader and security admins.
 */
export type UploadMeta = { entity?: string; purpose?: string; ref?: string }

/** Upload one file to the backend files module; returns the stored file record (fileId etc.). */
export async function uploadFile(file: File, meta: UploadMeta = {}) {
  const form = new FormData()
  form.append('file', file)
  ;(['purpose', 'entity', 'ref'] as const).forEach((k) => {
    const v = meta[k]?.trim()
    if (v) form.append(k, v.slice(0, k === 'ref' ? 80 : 60))
  })
  const r = await api<{ fileId: string; originalName?: string; name?: string; size: number; mime?: string; mimeType?: string }>('/files', {
    method: 'POST',
    form,
  })
  return { ...r, name: r.originalName ?? r.name ?? file.name, mime: r.mime ?? r.mimeType ?? file.type }
}
