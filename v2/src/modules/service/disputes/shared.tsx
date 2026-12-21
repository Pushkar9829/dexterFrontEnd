// Shared pieces for the dispute pages (list, failed-transaction record, charge-back record and import).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { useReportMode } from '@/hooks/useReportMode'
import { masterAccess, useRole } from '@/lib/rbac'
import { resolveSite } from '~/lib/siteRef'
import { useSites } from '@/data/network'
import type { AuditTrail } from '@/data/workflow'
import { PERSONAS, actAs, useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { Badge, Button, Field, Input, Modal, Select, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { fmtDateTime } from '~/lib/dates'

type Change = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>

export const FTD_BASE = '/operations/failed-txns-dispute'
export const CB_BASE = '/operations/charge-back-dispute'
export const rupees = (n: number | string) => `₹${Number(n || 0).toLocaleString('en-IN')}`
export const fmtDt = (iso?: string) => (iso ? fmtDateTime(iso) : '—')
export const errText = (e: unknown, fallback = 'Action failed') => (e instanceof Error && e.message ? e.message : fallback)

/** Keeps report mode (?source=report) on links out of these pages. */
export function useRep() {
  const { isReport } = useReportMode()
  return (to: string) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)
}

/** "Signed in as" line (v1 ActingAs). Mock mode keeps v1's persona picker so one browser can play maker, checker and approver. */
export function SignedInAs({ hint }: { hint?: string }) {
  const u = useOpsUser()
  return (
    <div className="mb-2 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
      {apiEnabled ? (
        <>
          <span>
            Signed in as <b className="font-medium text-ink">{u.name}</b> · {u.role}
            {u.designation && u.designation !== u.role ? ` · ${u.designation}` : ''}
          </span>
          <span className="text-subtle">Maker-checker is enforced by the server</span>
        </>
      ) : (
        <>
          <span>Acting as</span>
          <Select
            className="w-60!"
            value={PERSONAS.some((p) => p.name === u.name) ? u.name : ''}
            onChange={(e: Change) => {
              const p = PERSONAS.find((x) => x.name === e.target.value)
              if (p) actAs(p)
            }}
            aria-label="Acting as"
          >
            <option value="">
              {u.name} · {u.role}
            </option>
            {PERSONAS.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} · {p.designation}
              </option>
            ))}
          </Select>
          <span className="text-subtle">{hint ?? 'Demo data: switch persona to act as maker, checker or approver'}</span>
        </>
      )}
    </div>
  )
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
    <Link to={rep(`/projects/site-master/${encodeURIComponent(s.siteId)}`)} onClick={(e) => e.stopPropagation()} className="block tabular-nums text-brand-700 hover:underline" title={`Open site ${s.siteId}`}>
      {atmId}
    </Link>
  )
}

/* ------------------------------------------------------------------------- record pieces */

/** Ticking clock for live countdowns. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms)
    return () => window.clearInterval(t)
  }, [ms])
  return now
}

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
      .catch((e: unknown) => live && setState({ id, done: true, error: errText(e, 'Could not load this record') }))
    return () => {
      live = false
    }
  }, [id, n, refresh])
  const current = state.id === id ? state : { id, done: !apiEnabled, error: null }
  return { ...current, retry: () => setN((x) => x + 1) }
}

export function Stepper({ steps, current, done }: { steps: readonly string[]; current: number; done?: boolean }) {
  return (
    <ol className="flex flex-wrap gap-y-2">
      {steps.map((s, i) => {
        const state = i < current || (done && i === current) ? 'done' : i === current ? 'now' : 'todo'
        return (
          <li key={s} className="flex items-center">
            <span
              className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-caption font-semibold ${
                state === 'done' ? 'bg-success-50 text-success-700' : state === 'now' ? 'bg-brand-600 text-white' : 'bg-sunken text-muted'
              }`}
            >
              {state === 'done' ? <Icon name="check" size={12} /> : <span className="grid h-4 w-4 place-items-center rounded-full bg-white/25 text-caption">{i + 1}</span>}
              {s}
            </span>
            {i < steps.length - 1 ? <span className="mx-1 h-px w-3 bg-line" /> : null}
          </li>
        )
      })}
    </ol>
  )
}

export type HistoryItem = { at: string; by: string; text: string }
export function Timeline({ items, empty = 'No history yet.' }: { items: HistoryItem[]; empty?: string }) {
  if (!items.length) return <p className="text-xs text-muted">{empty}</p>
  return (
    <ol className="relative space-y-3 border-l border-line pl-4">
      {items.map((h, i) => (
        <li key={`${h.at}-${i}`} className="relative">
          <span className="absolute top-1 -left-[21px] h-2.5 w-2.5 rounded-full border-2 border-paper bg-brand-600" />
          <div className="text-body text-ink">{h.text}</div>
          <div className="text-caption text-muted">
            {fmtDt(h.at)} · {h.by}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Operations §18 common audit fields: maker / checker / approver, field changes and document history. */
export function AuditPanel({ trail }: { trail: AuditTrail }) {
  const row = (k: string, v?: string, at?: string) => (
    <div key={k} className="flex justify-between gap-3 border-b border-line py-1.5 text-xs last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right text-ink">{v ? `${v}${at ? ` · ${fmtDt(at)}` : ''}` : '—'}</span>
    </div>
  )
  return (
    <div className="space-y-3">
      <div>
        {row('Created', trail.createdBy, trail.createdAt)}
        {row('Submitted', trail.submittedBy, trail.submittedAt)}
        {row('Verified', trail.verifiedBy, trail.verifiedAt)}
        {row('Approved', trail.approvedBy, trail.approvedAt)}
        {row('Returned / rejected', trail.returnedBy ? `${trail.returnedBy} — ${trail.returnReason ?? ''}` : undefined)}
      </div>
      {trail.modifications.length > 0 ? (
        <div>
          <div className="mb-1 text-caption font-semibold text-ink">Modifications (old → new, reason)</div>
          <div className="overflow-x-auto">
            <table className="w-full text-label">
              <thead className="text-left text-muted">
                <tr>
                  <th className="py-1 pr-2 font-medium">When / by</th>
                  <th className="py-1 pr-2 font-medium">Field</th>
                  <th className="py-1 pr-2 font-medium">Old</th>
                  <th className="py-1 pr-2 font-medium">New</th>
                  <th className="py-1 font-medium">Reason</th>
                </tr>
              </thead>
              <tbody>
                {trail.modifications.map((m, i) => (
                  <tr key={`${m.at}-${m.field}-${i}`} className="border-t border-line align-top">
                    <td className="py-1 pr-2 whitespace-nowrap">
                      {fmtDt(m.at)} · {m.by}
                    </td>
                    <td className="py-1 pr-2">{m.field}</td>
                    <td className="py-1 pr-2 text-danger-700 line-through">{m.oldValue || '—'}</td>
                    <td className="py-1 pr-2 text-success-700">{m.newValue || '—'}</td>
                    <td className="py-1">{m.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {trail.documents.length > 0 ? (
        <div>
          <div className="mb-1 text-caption font-semibold text-ink">Document upload / replacement history</div>
          <ul className="space-y-1 text-label">
            {trail.documents.map((d, i) => (
              <li key={`${d.at}-${d.name}-${i}`} className="flex items-center gap-1.5">
                <Icon name="file" size={12} className="text-muted" />
                <span className="font-medium">{d.action}</span> {d.name}{' '}
                <span className="text-muted">
                  · {fmtDt(d.at)} · {d.by}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** Label + value block for record facts. */
export function Info({ k, children, className = '' }: { k: string; children: ReactNode; className?: string }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="text-caption text-muted">{k}</div>
      <div className="mt-0.5 text-body break-words text-ink">{children || '—'}</div>
    </div>
  )
}

/** A picked file: name / size for display; `file` is kept so API mode can upload it. */
export type PickedFile = { name: string; size: number; file?: File }

/** Small "choose file" button. */
export function FilePick({ label, onPick, accept, disabled, multiple }: { label: string; onPick: (f: PickedFile[]) => void; accept?: string; disabled?: boolean; multiple?: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button size="sm" variant="secondary" icon="file" disabled={disabled} onClick={() => ref.current?.click()}>
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []).map((f) => ({ name: f.name, size: f.size, file: f }))
          e.target.value = ''
          if (files.length) onPick(files)
        }}
      />
    </>
  )
}

export function FileChip({ name, sub, onRemove }: { name: string; sub?: string; onRemove?: () => void }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-line bg-sunken px-2 py-1 text-label">
      <Icon name="fileText" size={13} className="shrink-0 text-brand-600" />
      <span className="truncate">{name}</span>
      {sub ? <span className="shrink-0 text-muted">· {sub}</span> : null}
      {onRemove ? (
        <button type="button" aria-label={`Remove ${name}`} onClick={onRemove} className="text-muted hover:text-danger-700">
          <Icon name="x" size={12} />
        </button>
      ) : null}
    </span>
  )
}

/** Mandatory-reason box used for every modification / return / rejection. */
export function ReasonBox({ value, onChange, placeholder = 'Reason (mandatory)', label }: { value: string; onChange: (v: string) => void; placeholder?: string; label?: string }) {
  return <Textarea rows={2} value={value} aria-label={label ?? placeholder} placeholder={placeholder} onChange={(e: TextEv) => onChange(e.target.value)} />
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
  return <div className={`rounded-md border px-3 py-2 text-xs ${found ? 'border-success-600/20 bg-success-50' : 'border-warning-600/25 bg-warning-50'}`}>{children}</div>
}

/** Confirm an action with a mandatory (or optional) reason. `onConfirm` throws to keep the dialog open with the error. */
export function ReasonDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  label = 'Reason',
  required = true,
  minLength = 1,
  onClose,
  onConfirm,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  tone?: 'primary' | 'danger'
  label?: string
  required?: boolean
  minLength?: number
  onClose: () => void
  onConfirm: (reason: string) => Promise<void>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    // fields reset each time the dialog opens
    setWasOpen(open)
    if (open) {
      setText('')
      setError(null)
    }
  }
  const close = () => !busy && onClose()
  const submit = async () => {
    const t = text.trim()
    if (required && t.length < minLength) return setError(minLength > 1 ? `Enter at least ${minLength} characters.` : `${label} is required.`)
    setBusy(true)
    setError(null)
    try {
      await onConfirm(t)
      onClose()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={close}
      dismissible={!busy}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button icon={tone === 'danger' ? 'x' : 'check'} variant={tone} loading={busy} onClick={() => void submit()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Field label={required ? label : `${label} (optional)`} required={required} error={error ?? undefined} htmlFor="reason-dialog-text">
        <Textarea id="reason-dialog-text" rows={3} value={text} onChange={(e: TextEv) => setText(e.target.value)} />
      </Field>
    </Modal>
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
export function CbCommsFields({ value, onChange, disabled, idPrefix = 'cb' }: { value: CbComms; onChange: (v: CbComms) => void; disabled?: boolean; idPrefix?: string }) {
  const set = (k: keyof CbComms) => (e: React.ChangeEvent<HTMLInputElement>) => onChange({ ...value, [k]: e.target.value })
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="WLAO Remark" htmlFor={`${idPrefix}-wlao`}>
        <Input id={`${idPrefix}-wlao`} maxLength={500} disabled={disabled} value={value.wlaoRemark} placeholder="Done" onChange={set('wlaoRemark')} />
      </Field>
      <Field label="Email Received Date" htmlFor={`${idPrefix}-hitachi`}>
        <Input id={`${idPrefix}-hitachi`} maxLength={20} disabled={disabled} value={value.hitachiEmailDate} placeholder="03-10-2026" onChange={set('hitachiEmailDate')} />
      </Field>
      <Field label="Email Response Date" htmlFor={`${idPrefix}-resp`}>
        <Input id={`${idPrefix}-resp`} maxLength={20} disabled={disabled} value={value.emailResponseDate} placeholder="05-10-2026" onChange={set('emailResponseDate')} />
      </Field>
      <Field label="FR Remark" htmlFor={`${idPrefix}-fr`}>
        <Input id={`${idPrefix}-fr`} maxLength={500} disabled={disabled} value={value.frRemark} placeholder="FR Confirm No Overage Found." onChange={set('frRemark')} />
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
    template: ffm ? 'Hitachi Full Funding (FFM) Dispute Notification Template v2.4' : 'Self Funding (SF) WLAO Dispute Escalation Template v1.8',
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
        <div className={`${box} bg-sunken text-ink`}>{ffm ? 'Hitachi Full Funding (FFM) Dispute Notification Template v2.4' : 'Self Funding (SF) WLAO Dispute Escalation Template v1.8'}</div>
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
        <div className={`${box} scrollbar-thin max-h-56 overflow-y-auto bg-sunken font-mono text-label whitespace-pre-line text-ink-soft`}>{body}</div>
      </div>
    </div>
  )
}

/**
 * client UAT 16.12.2026: Email Status of a failed-transaction dispute. The email to the bank / NPCI recipient is triggered only
 * after Admin approval (POST /failed-txn-disputes/:id/send-to-bank), so earlier stages read "After approval".
 */
export function ftdEmailStatus(r: { status: string; emailsSent?: { ok: boolean }[]; emailRefs?: string[] }): { label: string; tone: string } {
  const sent = r.emailsSent ?? []
  if (sent.some((m) => m.ok) || (r.emailRefs?.length ?? 0) > 0) return { label: 'Sent', tone: 'success' }
  if (sent.length) return { label: 'Failed', tone: 'danger' }
  if (['Sent to Bank', 'In Progress', 'Resolved', 'Closed'].includes(r.status)) return { label: 'Sent', tone: 'success' }
  if (r.status === 'Approved') return { label: 'Ready to send', tone: 'warning' }
  if (r.status === 'Rejected') return { label: 'Not applicable', tone: 'neutral' }
  if (r.status === 'Draft') return { label: 'Not submitted', tone: 'neutral' }
  return { label: 'After approval', tone: 'info' }
}
