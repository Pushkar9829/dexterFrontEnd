// Complaint record state on the server (API mode): last-action / remark / reminder notes, the email log written from
// the record, and the AI review (computed result + who reviewed / accepted it). Backend: complaints/extras.ts
// (GET /complaints/:id/record-state, PATCH …/notes, POST …/emails, POST …/ai-review; manual escalation is
// POST …/escalate and lands in the complaint's own escalations). Without a backend the record keeps the current app's
// browser-only store; `overlayState` is only applied in API mode.
import { createContext, useContext } from 'react'
import { get, patch, post } from '@/lib/api'
import type { AiInfo, CEmail, Complaint } from '@/data/complaints'
import { useApi } from '@/lib/useApi'

export type ApiEmailLog = {
  emailId: string
  to: string[]
  cc: string[]
  subject: string
  body: string
  at: string
  byName: string
  status: 'Sent' | 'Not sent'
  provider: string
  message: string
}
export type ApiRecordState = {
  lastAction: { text: string; at: string; by: string } | null
  remark: string
  reminderDate: string | null
  lastReminder: { at: string; task: string; by: string } | null
  redressalDate: string | null
  outcomeDate: string | null
  evidence: boolean
  emails: ApiEmailLog[]
  ai: {
    result: Record<string, unknown>
    reviewedBy?: string
    reviewedAt?: string
    acceptedBy?: string
    acceptedAt?: string
    acceptedTask?: string
  } | null
}
export type NotesBody = {
  lastAction?: string
  remark?: string
  reminder?: { date?: string; task?: string }
  redressalDate?: string | null
  outcomeDate?: string | null
  evidence?: boolean
}
export type EmailBody = { to: string[]; cc?: string[]; subject: string; body: string }
export type AiReviewBody = {
  decision: 'Reviewed' | 'Accepted'
  result: Record<string, string | number | boolean | null>
  acceptedTask?: string
}

const enc = encodeURIComponent

/** Loads and changes one complaint's record state; every write throws on failure (the caller shows the error). */
export function useRecordState(enabled: boolean, complaintId: string) {
  const base = `/complaints/${enc(complaintId)}`
  const q = useApi(async () => (enabled ? get<ApiRecordState>(`${base}/record-state`) : null), [enabled, complaintId])
  const notes = async (body: NotesBody) => {
    const s = await patch<ApiRecordState>(`${base}/notes`, body)
    q.setData(s)
    return s
  }
  const email = async (body: EmailBody) => {
    const r = await post<{ sent: boolean; message: string; email: ApiEmailLog; state: ApiRecordState }>(`${base}/emails`, body)
    q.setData(r.state)
    return r
  }
  const aiReview = async (body: AiReviewBody) => {
    const s = await post<ApiRecordState>(`${base}/ai-review`, body)
    q.setData(s)
    return s
  }
  return { data: q.data, error: q.error, reload: q.reload, notes, email, aiReview }
}
export type RecordState = ReturnType<typeof useRecordState>
export const RecordStateContext = createContext<RecordState | null>(null)
export const useRecordStateCtx = () => useContext(RecordStateContext)

/** The AI result as stored on review / accept (plain values only). */
export function aiResult(ai: AiInfo): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {}
  for (const [k, v] of Object.entries(ai))
    if (v === null || ['string', 'number', 'boolean'].includes(typeof v)) out[k] = v as string | number | boolean | null
  return out
}

/** Server state over the shared-store copy of the complaint (API mode). */
export function overlayState(local: Complaint, s: ApiRecordState | null | undefined): Complaint {
  if (!s) return local
  const emails: CEmail[] = s.emails.map((e) => ({
    id: e.emailId,
    subject: e.subject,
    status: e.status,
    route: `${e.byName.split(' ')[0]} → ${e.to[0] ?? ''}`,
    at: e.at,
    meta: e.message,
  }))
  const rev = s.ai
  const ai = rev
    ? ({
        // the live computed advice stays on screen; the stored result is the copy that was reviewed / accepted
        ...((local.ai ?? rev.result) as Partial<AiInfo>),
        reviewed: rev.reviewedAt ? { by: rev.reviewedBy ?? '', at: rev.reviewedAt } : undefined,
        acceptedTask: rev.acceptedAt ? rev.acceptedTask || 'accepted' : undefined,
      } as AiInfo)
    : local.ai
  return {
    ...local,
    lastAction: s.lastAction?.text ?? local.lastAction,
    remark: s.remark,
    reminderDate: s.reminderDate ?? undefined,
    lastReminder: s.lastReminder ? { at: s.lastReminder.at, task: s.lastReminder.task } : undefined,
    redressalDate: s.redressalDate ?? undefined,
    outcomeDate: s.outcomeDate ?? undefined,
    evidence: s.evidence,
    emails,
    ai,
  }
}
