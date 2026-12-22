import { useEffect, useState } from 'react'
import { post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { Field, Input } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { localInputToIso, toLocalInput, type InputEv } from '../lib'
import { RESCHEDULABLE, isOwnBroadcast, type Broadcast } from './broadcastTypes'

// Reschedule / cancel an approved or scheduled announcement before it goes out: POST /broadcasts/:id/reschedule
// { publishAt, reason } and POST /broadcasts/:id/cancel { reason }. Allowed for the author or Broadcast › Approve.
// A reschedule keeps the approval (only the time changes). Both need a reason and are audited by the server.

export type ScheduleAction = 'reschedule' | 'cancel'

/** Whether the current user may reschedule / cancel this announcement (the server checks the same rule). */
export function useCanChangeSchedule() {
  const allow = useCanIn('Broadcast')
  return (b: Pick<Broadcast, 'status' | 'createdBy' | 'createdByName'>) =>
    RESCHEDULABLE.includes(b.status) && (isOwnBroadcast(b) || allow('Approve'))
}

export function ScheduleDialog({
  broadcast: b,
  action,
  onClose,
  onDone,
}: {
  broadcast: Broadcast | null
  action: ScheduleAction | null
  onClose: () => void
  onDone: (updated: Broadcast) => void
}) {
  const toast = useToast()
  const [when, setWhen] = useState('')
  const open = !!b && !!action
  useEffect(() => {
    if (!open || !b) return
    const current = b.scheduledFor ? Date.parse(b.scheduledFor) : 0
    setWhen(toLocalInput(current > Date.now() ? current : Date.now() + 3600_000))
  }, [open, b?.broadcastId]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!b || !action) return null
  const id = encodeURIComponent(b.broadcastId)

  const confirm = async (reason: string) => {
    if (action === 'reschedule') {
      if (!when) throw new Error('Choose the new publish time.')
      const publishAt = localInputToIso(when)
      if (Date.parse(publishAt) <= Date.now()) throw new Error('The new publish time must be in the future.')
      const updated = await post<Broadcast>(`/broadcasts/${id}/reschedule`, { publishAt, reason })
      toast.success(
        `${b.broadcastId} rescheduled`,
        `It now goes out ${fmtDateTime(updated.scheduledFor ?? publishAt)}. The approval is kept.`,
      )
      onDone(updated)
    } else {
      const updated = await post<Broadcast>(`/broadcasts/${id}/cancel`, { reason })
      toast.success(`${b.broadcastId} cancelled`, 'Nothing was sent to recipients.')
      onDone(updated)
    }
  }

  return (
    <ReasonDialog
      open={open}
      title={action === 'reschedule' ? `Reschedule ${b.broadcastId}` : `Cancel ${b.broadcastId}`}
      description={
        action === 'reschedule'
          ? `Currently ${b.scheduledFor ? `scheduled for ${fmtDateTime(b.scheduledFor)}` : 'approved to go out now'}. Only the time changes, so the approval stays.`
          : 'The announcement will not be published. This cannot be undone: write a new one to send it later.'
      }
      confirmLabel={action === 'reschedule' ? 'Reschedule' : 'Cancel announcement'}
      tone={action === 'reschedule' ? 'primary' : 'danger'}
      label="Reason"
      minLength={3}
      onClose={onClose}
      onConfirm={confirm}
      closeOnSuccess
    >
      {action === 'reschedule' ? (
        <Field label="New publish time (IST)" required htmlFor="bs-when">
          <Input
            id="bs-when"
            type="datetime-local"
            min={toLocalInput(Date.now())}
            value={when}
            onChange={(e: InputEv) => setWhen(e.target.value)}
          />
        </Field>
      ) : null}
    </ReasonDialog>
  )
}
