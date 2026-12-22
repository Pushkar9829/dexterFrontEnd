// Charge-back dispute alert (client UAT process sheet 14.12.2026): while a charge-back waits for the franchise's
// evidence, the franchisee gets a pop-up + phone vibration when the app opens / after sign-in, and again every
// 3 hours of the 24-hour response window (the backend sends its e-mail / SMS / push reminder on the same slots:
// CHARGEBACK_REMINDERS_FRANCHISE = 7 → +3 h, +6 h … +21 h).
//
// No native notification plugin is bundled in the app shell, so while the app is open this polls: the case list
// is re-read every 15 minutes and the pop-up comes back as soon as a case reaches a new 3-hour slot (or a new case
// arrives). Dismissing it ("Remind me later") hides it until then; the next app open shows it again.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, BellRing, Clock } from 'lucide-react'
import { apiEnabled } from '@/data/bizApi'
import { cbLoader, useCbLoad, useChargebacks, type ChargeBackDisputeRecord } from '@/data/chargeBackDisputes'
import { useMobileUser, useMyScope } from './data/mobileSession'
import { rupees } from '@/modules/operations/recon/util'
import { useMobileNav } from './nav'
import { MButton, MList, MPill, MRow, cx } from './ui'

const HOUR = 3_600_000
/** Alert cadence inside the 24 h response window (matches the backend franchise reminder slots). */
export const CB_ALERT_EVERY_MS = 3 * HOUR
const WINDOW_MS = 24 * HOUR
const POLL_MS = 15 * 60_000
/** Coming back to the app after this long in the background counts as opening it again. */
const REOPEN_AFTER_MS = 5 * 60_000

/** Awaiting the franchise's evidence (API: backend status; offline demo data: no evidence / report / closure yet). */
const awaitingFranchise = (r: ChargeBackDisputeRecord) =>
  r.apiStatus ? r.apiStatus === 'Awaiting Franchise Response' : !r.evidence && !r.closure && !r.report?.submittedAt

/** 3-hour slot of the response window the case is in (0 = first 3 h after the notice … 7 = last 3 h). */
export function cbAlertSlot(dueAt: string, now: number) {
  const start = new Date(dueAt).getTime() - WINDOW_MS
  return Math.max(0, Math.min(7, Math.floor((now - start) / CB_ALERT_EVERY_MS)))
}

function leftText(dueAt: string, now: number) {
  const ms = new Date(dueAt).getTime() - now
  if (ms <= 0) return 'Deadline passed'
  const h = Math.floor(ms / HOUR)
  const m = Math.floor((ms % HOUR) / 60_000)
  return `${h} h ${String(m).padStart(2, '0')} min left`
}

/** Phone vibration. The app shell has no haptics plugin, so this is the WebView's Vibration API when it has one. */
function buzz() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([400, 200, 400, 200, 600])
  } catch {
    /* not supported — the pop-up still shows */
  }
}

export function ChargebackAlert() {
  const user = useMobileUser()
  const scope = useMyScope()
  const { screen, go } = useMobileNav()
  const all = useChargebacks()
  useCbLoad() // GET /disputes/chargebacks (the server scopes it to this franchise)
  const [now, setNow] = useState(() => Date.now())
  /** Case slots ("CB-1:3") already shown and dismissed in this app session. */
  const [dismissed, setDismissed] = useState<Set<string> | null>(null)
  const buzzed = useRef('')

  // Poll while open: re-read the cases and the clock every 15 min; on return from the background, refresh at once
  // and treat a long absence as a new app open (the pop-up shows again).
  useEffect(() => {
    if (!user || user.isPreview) return
    let hiddenAt = 0
    const tick = () => {
      setNow(Date.now())
      if (apiEnabled) void cbLoader.reload()
    }
    const t = window.setInterval(tick, POLL_MS)
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now()
      else {
        if (hiddenAt && Date.now() - hiddenAt >= REOPEN_AFTER_MS) setDismissed(null)
        tick()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.clearInterval(t)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [user])

  const franchise = scope.franchise?.name ?? scope.frId
  const cases = useMemo(
    () =>
      all
        .filter((r) => awaitingFranchise(r) && new Date(r.dueAt).getTime() > now)
        // API data is already this franchise's; the offline demo store holds every franchise's cases
        .filter((r) => !!r.apiStatus || r.franchiseName === franchise || scope.atmIds.has(r.atmId))
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt)),
    [all, now, franchise, scope.atmIds],
  )
  const slots = cases.map((r) => `${r.id}:${cbAlertSlot(r.dueAt, now)}`)
  const signature = slots.join('|')
  const fresh = slots.some((s) => !dismissed?.has(s))
  // Not over the charge-back screen itself (the franchisee is already answering there).
  const open = !!user && !user.isPreview && cases.length > 0 && fresh && screen !== 'chargeback'

  useEffect(() => {
    if (open && buzzed.current !== signature) {
      buzzed.current = signature
      buzz()
    }
  }, [open, signature])

  if (!open) return null
  const dismiss = () => setDismissed(new Set(slots))
  const respond = (id: string) => {
    dismiss()
    go('chargeback', { view: 'case', id })
  }
  const first = cases[0]!
  const urgent = new Date(first.dueAt).getTime() - now < 6 * HOUR
  return (
    <div
      className="absolute inset-0 z-50 flex items-end bg-slate-900/60 p-3 sm:items-center"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="cb-alert-title"
      aria-describedby="cb-alert-text"
    >
      <div className="w-full animate-sheet-up rounded-3xl bg-white p-5 shadow-2xl">
        <span
          className={cx(
            'grid h-12 w-12 place-items-center rounded-2xl',
            urgent ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600',
          )}
        >
          <BellRing size={24} />
        </span>
        <p className="mt-3 text-[11px] font-bold tracking-wide text-slate-500 uppercase">Charge-back dispute · action required</p>
        <h2 id="cb-alert-title" className="mt-1 text-[18px] leading-snug font-bold text-slate-900">
          {cases.length === 1 ? 'A charge-back needs your evidence' : `${cases.length} charge-backs need your evidence`}
        </h2>
        <p id="cb-alert-text" className="mt-1 text-[14px] leading-relaxed text-slate-600">
          Send the transaction confirmation and EOD details within 24 hours of the notice. Without your response the case is escalated and
          may be decided without your evidence.
        </p>
        <MList className="mt-3 max-h-56 overflow-y-auto">
          {cases.map((r) => {
            const hot = new Date(r.dueAt).getTime() - now < 6 * HOUR
            return (
              <MRow
                key={r.id}
                icon={hot ? AlertTriangle : Clock}
                tone={hot ? 'rose' : 'amber'}
                title={
                  <>
                    {r.id} <span className="font-normal text-slate-500">· {rupees(r.disputeAmount)}</span>
                  </>
                }
                subtitle={
                  <>
                    {r.atmId} · RRN {r.rrn}
                    <br />
                    <span className={hot ? 'font-semibold text-rose-600' : 'font-semibold text-amber-700'}>{leftText(r.dueAt, now)}</span>
                  </>
                }
                right={<MPill tone={hot ? 'rose' : 'amber'}>Respond</MPill>}
                onClick={() => respond(r.id)}
              />
            )
          })}
        </MList>
        <MButton block className="mt-4" onClick={() => respond(first.id)}>
          Respond now{cases.length > 1 ? ` (${first.id})` : ''}
        </MButton>
        <MButton block variant="secondary" className="mt-2" onClick={dismiss}>
          Remind me later
        </MButton>
        <p className="mt-2 text-center text-[12px] text-slate-500">You will be reminded every 3 hours until you respond.</p>
      </div>
    </div>
  )
}
