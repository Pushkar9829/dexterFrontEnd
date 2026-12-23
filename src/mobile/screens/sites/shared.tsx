// Pieces shared by the My sites list, site record and stage views (same wording and rules as v1 MobileSitesScreen).
import { useState } from 'react'
import { Check, Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { franchiseSubmit, installCompletion, isEditable, type InstallRecord, type StageState } from '@/data/siteInstallation'
import { MBanner, MButton, MConfirm, MField, MTextarea, TONE, cx, type Tone } from '@/mobile/ui'
import { fmtDay } from '@/lib/format'

/** Franchise-facing wording of the shared workflow status (v1 wording), with its colour. */
export function frStatus(r: InstallRecord): { text: string; tone: Tone } {
  switch (r.status) {
    case 'Approved':
      return { text: 'Approved', tone: 'emerald' }
    case 'Pending Admin Approval':
      return { text: 'Admin approval pending', tone: 'violet' }
    case 'Submitted by Franchise':
      return { text: 'Submitted · CRM review', tone: 'sky' }
    case 'Correction Requested':
    case 'Rejected by Admin':
      return { text: 'Correction needed', tone: 'rose' }
    case 'Reopened':
      return { text: 'Reopened · update needed', tone: 'amber' }
    default:
      return { text: 'Active', tone: 'amber' }
  }
}
/** Sort weight: problems first, approved last. */
export const urgency = (r: InstallRecord) =>
  r.status === 'Approved' ? 3 : frStatus(r).tone === 'rose' || r.status === 'Reopened' ? 0 : r.status === 'In Progress' ? 1 : 2

const STEP_CLS: Record<StageState, string> = {
  Complete: 'bg-emerald-500 text-white',
  'In Progress': 'border-2 border-[#1453ca] bg-white text-[#1453ca]',
  Correction: 'bg-rose-500 text-white',
  'Not Started': 'bg-slate-200 text-slate-500',
}
export function StepDot({ state, n, size = 'md' }: { state: StageState; n: number; size?: 'sm' | 'md' }) {
  return (
    <span
      className={cx(
        'grid shrink-0 place-items-center rounded-full font-bold',
        size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-9 w-9 text-[13px]',
        STEP_CLS[state],
      )}
    >
      {state === 'Complete' ? <Check size={size === 'sm' ? 12 : 16} strokeWidth={3} /> : state === 'Correction' ? '!' : n}
    </span>
  )
}

/** Completion bar coloured by the record's status. */
export function Progress({ r, onDark }: { r: InstallRecord; onDark?: boolean }) {
  const { pct, done, total } = installCompletion(r)
  const tone = frStatus(r).tone
  return (
    <div>
      <div className={cx('mb-1 flex justify-between text-[11px] font-semibold', onDark ? 'text-white/85' : 'text-slate-500')}>
        <span>
          {done} of {total} items done
        </span>
        <span>{pct}%</span>
      </div>
      <div className={cx('h-2 overflow-hidden rounded-full', onDark ? 'bg-white/25' : 'bg-slate-100')}>
        <div className={cx('h-full rounded-full transition-all', onDark ? 'bg-white' : TONE[tone].dot)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

export function ReviewPill({ review }: { review: string }) {
  const tone: Tone = review === 'Verified' ? 'emerald' : review === 'Correction Requested' ? 'rose' : 'slate'
  return (
    <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', TONE[tone].soft)}>
      {review === 'Not Reviewed' ? 'Awaiting CRM' : review}
    </span>
  )
}

/** Admin's reason for sending a site back; the server does not send it to the franchise yet. */
export const adminRemarkText = (r: InstallRecord) =>
  r.adminRemarks?.trim() || 'Admin sent this site back for correction. Your CRM executive will tell you what to change.'

/** Status banner of a record (v1 "Alerts"). */
export function RecordBanner({ r }: { r: InstallRecord }) {
  if (r.locked)
    return (
      <MBanner tone="success" title="Approved">
        Final approval received on {fmtDay(r.approvedAt)}. Approved details are locked.
      </MBanner>
    )
  if (r.status === 'Pending Admin Approval')
    return <MBanner tone="info">Verified by CRM and sent for Admin approval on {fmtDay(r.submittedAt)}. Updates are paused.</MBanner>
  if (r.status === 'Rejected by Admin')
    return (
      <MBanner tone="error" title="Correction needed">
        {adminRemarkText(r)}
      </MBanner>
    )
  if (r.status === 'Correction Requested')
    return (
      <MBanner tone="error" title="Correction needed">
        CRM asked for corrections. Open the stages marked “!” to see the remarks.
      </MBanner>
    )
  if (r.status === 'Submitted by Franchise')
    return <MBanner tone="info">Submitted on {fmtDay(r.franchiseSubmittedAt)}. CRM verification in progress.</MBanner>
  return null
}

/** Submit / resubmit to CRM (v1 SubmitBar), with a confirmation step. */
export function SubmitBox({ r }: { r: InstallRecord }) {
  const toast = useToast()
  const [remark, setRemark] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [err, setErr] = useState('')
  if (!isEditable(r) || r.status === 'Submitted by Franchise') return null
  const resub = r.status === 'Correction Requested' || r.status === 'Rejected by Admin' || r.status === 'Reopened'
  const submit = () => {
    const res = franchiseSubmit(r.id, remark)
    setConfirm(false)
    if (res.ok) {
      setRemark('')
      setErr('')
      toast.success('Submitted to CRM', `${r.siteId} is now with CRM for verification.`)
    } else setErr(res.error)
  }
  return (
    <div className="space-y-3 rounded-2xl border border-[#bed7fa] bg-white p-3.5">
      <MField label="Remarks for CRM" hint="Optional">
        <MTextarea
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          rows={2}
          maxLength={500}
          placeholder="Anything CRM should know"
        />
      </MField>
      {err ? <MBanner tone="error">{err}</MBanner> : null}
      <MButton block icon={Send} onClick={() => setConfirm(true)}>
        {resub ? 'Resubmit corrections' : 'Submit for CRM verification'}
      </MButton>
      <MConfirm
        open={confirm}
        title={resub ? 'Resubmit corrections?' : 'Submit for CRM verification?'}
        text={`CRM will check ${r.siteId} and either verify it or send it back with remarks.`}
        confirmLabel={resub ? 'Resubmit' : 'Submit'}
        onConfirm={submit}
        onClose={() => setConfirm(false)}
      />
    </div>
  )
}
