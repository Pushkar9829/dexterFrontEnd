// Shared pieces for the dispute pages (list, failed-transaction record, charge-back record and import).
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useReportMode } from '@/lib/useReportMode'
import { masterAccess, useRole } from '@/lib/rbac'
import { resolveSite } from '@/lib/siteRef'
import { useSites } from '@/data/network'
import { Badge, Field, Input, Textarea } from '@/ds/ui'
import { fmtDateTime } from '@/lib/dates'
import { fromRupees } from '@/lib/format'
import { errMsg } from '@/lib/helpers'

type TextEv = React.ChangeEvent<HTMLTextAreaElement>

export const FTD_BASE = '/operations/failed-txns-dispute'
export const CB_BASE = '/operations/charge-back-dispute'
export const rupees = (n: number | string) => fromRupees(n || 0)
export const fmtDt = (iso?: string) => (iso ? fmtDateTime(iso) : '—')

/** Keeps report mode (?source=report) on links out of these pages. */
export function useRep() {
  const { isReport } = useReportMode()
  return (to: string) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)
}

/** ATM ID linking to the site profile (v1 SiteRef), for roles that may open Master Data. */
export function SiteLink({ atmId, siteId }: { atmId: string; siteId?: string }) {
  const role = useRole()
  const rep = useRep()
  useSites() // re-render when the site master loads
  const s = resolveSite(atmId) ?? resolveSite(siteId)
  if (!s)
    return (
      <span className="block tabular-nums" title="Not found in Site Master">
        {atmId || '—'} {atmId ? <span className="text-caption text-danger-700">(not in Site Master)</span> : null}
      </span>
    )
  if (masterAccess(role) === 'none') return <span className="block tabular-nums">{atmId}</span>
  return (
    <Link
      to={rep(`/projects/site-master/${encodeURIComponent(s.siteId)}`)}
      onClick={(e) => e.stopPropagation()}
      className="block tabular-nums text-brand-700 hover:underline"
      title={`Open site ${s.siteId}`}
    >
      {atmId}
    </Link>
  )
}

/* ------------------------------------------------------------------------- record pieces */

/**
 * API mode: the record is shown only after this page has fetched it fresh from the server (the shared store can hold
 * mock seed rows until the list load finishes). Mock mode: ready at once.
 */
export function useFreshRecord(id: string, refresh: (id: string) => Promise<void>) {
  const [state, setState] = useState<{ id: string; done: boolean; error: string | null }>({ id, done: !apiEnabled, error: null })
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!apiEnabled) return
    let live = true
    setState({ id, done: false, error: null })
    refresh(id)
      .then(() => live && setState({ id, done: true, error: null }))
      .catch((e: unknown) => live && setState({ id, done: true, error: errMsg(e, 'Could not load this record') }))
    return () => {
      live = false
    }
  }, [id, n, refresh])
  const current = state.id === id ? state : { id, done: !apiEnabled, error: null }
  return { ...current, retry: () => setN((x) => x + 1) }
}

/** Mandatory-reason box used for every modification / return / rejection. */
export function ReasonBox({
  value,
  onChange,
  placeholder = 'Reason (mandatory)',
  label,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  label?: string
}) {
  return (
    <Textarea
      rows={2}
      value={value}
      aria-label={label ?? placeholder}
      placeholder={placeholder}
      onChange={(e: TextEv) => onChange(e.target.value)}
    />
  )
}

function fmtLeft(ms: number) {
  const s = Math.floor(Math.abs(ms) / 1000)
  const txt = `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`
  return ms < 0 ? `Overdue by ${txt}` : `${txt} left`
}

/** Live 24 h countdown chip; red when overdue, amber under 4 h; stopped once the response went out. */
export function Countdown({ dueAt, now, stoppedAt }: { dueAt: string; now: number; stoppedAt?: string }) {
  const due = new Date(dueAt).getTime()
  if (stoppedAt) {
    const late = new Date(stoppedAt).getTime() > due
    return <Badge tone={late ? 'danger' : 'success'}>{late ? 'Submitted late' : 'Within 24 h'}</Badge>
  }
  const left = due - now
  return (
    <Badge tone={left < 0 ? 'danger' : left < 4 * 3600_000 ? 'warning' : 'info'}>
      <span className="tabular-nums">{fmtLeft(left)}</span>
    </Badge>
  )
}

/** A source record match (CBR / cash loading / EOD) box. */
export function SourceBox({ found, children }: { found: boolean; children: ReactNode }) {
  return (
    <div
      className={`rounded-md border px-3 py-2 text-xs ${found ? 'border-success-600/20 bg-success-50' : 'border-warning-600/25 bg-warning-50'}`}
    >
      {children}
    </div>
  )
}

/** Turns a store helper's `{ ok, error }` answer into a throw (for dialogs). */
export async function must(p: Promise<{ ok: boolean; error?: string }> | { ok: boolean; error?: string }) {
  const r = await p
  if (!r.ok) throw new Error(r.error || 'Action failed')
}

/* ------------------------------------------------------------- charge-back communication & email (as v1 / Sumit) */

/** v1 "Communication & Remarks" values (free text, dates as typed, e.g. 03-10-2026). */
export type CbComms = { wlaoRemark: string; hitachiEmailDate: string; emailResponseDate: string; frRemark: string }
export const EMPTY_CB_COMMS: CbComms = { wlaoRemark: '', hitachiEmailDate: '', emailResponseDate: '', frRemark: '' }

/** The four v1 fields in v1 order: WLAO Remark, Email Received Date, Email Response Date, FR Remark. */
export function CbCommsFields({
  value,
  onChange,
  disabled,
  idPrefix = 'cb',
}: {
  value: CbComms
  onChange: (v: CbComms) => void
  disabled?: boolean
  idPrefix?: string
}) {
  const set = (k: keyof CbComms) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value })
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="WLAO Remark" htmlFor={`${idPrefix}-wlao`}>
        <Input
          id={`${idPrefix}-wlao`}
          maxLength={500}
          disabled={disabled}
          value={value.wlaoRemark}
          placeholder="Done"
          onChange={set('wlaoRemark')}
        />
      </Field>
      <Field label="Email Received Date" htmlFor={`${idPrefix}-hitachi`}>
        <Input
          id={`${idPrefix}-hitachi`}
          maxLength={20}
          disabled={disabled}
          value={value.hitachiEmailDate}
          placeholder="03-10-2026"
          onChange={set('hitachiEmailDate')}
        />
      </Field>
      <Field label="Email Response Date" htmlFor={`${idPrefix}-resp`}>
        <Input
          id={`${idPrefix}-resp`}
          maxLength={20}
          disabled={disabled}
          value={value.emailResponseDate}
          placeholder="05-10-2026"
          onChange={set('emailResponseDate')}
        />
      </Field>
      <Field label="FR Remark" htmlFor={`${idPrefix}-fr`}>
        <Input
          id={`${idPrefix}-fr`}
          maxLength={500}
          disabled={disabled}
          value={value.frRemark}
          placeholder="FR Confirm No Overage Found."
          onChange={set('frRemark')}
        />
      </Field>
    </div>
  )
}

export type CbEmailData = CbComms & {
  fundingModel: string
  atmId: string
  cardNumber: string
  rrn: string
  txnDate: string
  txnTime: string
  txnAmount: number | string
  disputeAmount: number | string
  natureOfIncident?: string
  errorDescription: string
}
const CB_EMAIL_RECIPIENTS = 'disputes@hitachi-payments.com, ops-reco@bankops.in'

/** Template, recipients and subject of the system-generated dispute email (Sumit 8d8afe2). */
export function cbEmailMeta(d: CbEmailData) {
  const ffm = d.fundingModel === 'Full Funding'
  return {
    template: ffm
      ? 'Hitachi Full Funding (FFM) Dispute Notification Template v2.4'
      : 'Self Funding (SF) WLAO Dispute Escalation Template v1.8',
    to: CB_EMAIL_RECIPIENTS,
    subject: `[${ffm ? 'FFM' : 'SF'} Chargeback Dispute] ATM: ${d.atmId} | RRN: ${d.rrn} | Amount: ₹${d.txnAmount} | Error: ${d.errorDescription}`,
  }
}

/** v1 "System-Generated Dispute Email": Email Template, Recipients (To / CC), Subject and Generated Body Preview. */
export function CbEmailPreview({ d }: { d: CbEmailData }) {
  const ffm = d.fundingModel === 'Full Funding'
  const tag = ffm ? 'FFM' : 'SF'
  const body = `Dear Team,

Please find the Charge Back Dispute details for your review:
• Funding Type: ${ffm ? 'Full Funding (FFM)' : 'Self Funding (SF)'}
• ATM ID: ${d.atmId}
• Card No: ${d.cardNumber}
• RRN: ${d.rrn}
• TXN Date & Time: ${d.txnDate} ${d.txnTime}
• Disputed Amount: ₹${d.disputeAmount} (TXN Amount: ₹${d.txnAmount})
• Nature of Incident: ${d.natureOfIncident ?? ''}
• Error Description: ${d.errorDescription}
• WLAO Remark: ${d.wlaoRemark}
• FR Remark: ${d.frRemark}
• Email Received Date: ${d.hitachiEmailDate}
• Email Response Date: ${d.emailResponseDate}

Kindly acknowledge and verify the settlement accordingly.

Regards,
Dexter India Operator Operations Team`
  const box = 'rounded-md border border-line px-3 py-2 text-body'
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-xs font-medium text-ink-soft">Email Template</div>
        <div className={`${box} bg-sunken text-ink`}>
          {ffm
            ? 'Hitachi Full Funding (FFM) Dispute Notification Template v2.4'
            : 'Self Funding (SF) WLAO Dispute Escalation Template v1.8'}
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-ink-soft">Recipients (To / CC)</div>
        <div className={`${box} font-mono text-label text-ink-soft`}>{CB_EMAIL_RECIPIENTS}</div>
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-ink-soft">Subject</div>
        <div className={`${box} text-ink`}>
          [{tag} Chargeback Dispute] ATM: {d.atmId} | RRN: {d.rrn} | Amount: ₹{d.txnAmount} | Error: {d.errorDescription}
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-ink-soft">Generated Body Preview</div>
        <div className={`${box} scrollbar-thin max-h-56 overflow-y-auto bg-sunken font-mono text-label whitespace-pre-line text-ink-soft`}>
          {body}
        </div>
      </div>
    </div>
  )
}

/**
 * client UAT 16.12.2026: Email Status of a failed-transaction dispute. The email to the bank / NPCI recipient is triggered only
 * after Admin approval (POST /failed-txn-disputes/:id/send-to-bank), so earlier stages read "After approval".
 */
export function ftdEmailStatus(r: { status: string; emailsSent?: { ok: boolean }[]; emailRefs?: string[] }): {
  label: string
  tone: string
} {
  const sent = r.emailsSent ?? []
  if (sent.some((m) => m.ok) || (r.emailRefs?.length ?? 0) > 0) return { label: 'Sent', tone: 'success' }
  if (sent.length) return { label: 'Failed', tone: 'danger' }
  if (['Sent to Bank', 'In Progress', 'Resolved', 'Closed'].includes(r.status)) return { label: 'Sent', tone: 'success' }
  if (r.status === 'Approved') return { label: 'Ready to send', tone: 'warning' }
  if (r.status === 'Rejected') return { label: 'Not applicable', tone: 'neutral' }
  if (r.status === 'Draft') return { label: 'Not submitted', tone: 'neutral' }
  return { label: 'After approval', tone: 'info' }
}

export { useNow } from '@/lib/useNow'
