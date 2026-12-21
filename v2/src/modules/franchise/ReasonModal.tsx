import { useState } from 'react'
import { Button, Field, Modal, Textarea } from '~/ds/ui'

/** Mandatory-reason dialog (rejections, deleting drafts). */
export function ReasonModal({ title, description, confirm, label = 'Reason', busy = false, onClose, onConfirm }: { title: string; description?: string; confirm: string; label?: string; busy?: boolean; onClose: () => void; onConfirm: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  return (
    <Modal
      title={title}
      description={description}
      onClose={busy ? undefined : onClose}
      size="sm"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={() => (reason.trim().length < 3 ? setError('Enter a reason (at least 3 characters)') : onConfirm(reason.trim()))}>
            {confirm}
          </Button>
        </>
      }
    >
      <Field label={label} required error={error} hint="Recorded in the history and the audit trail">
        <Textarea rows={3} maxLength={300} value={reason} invalid={!!error} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setError(''))} />
      </Field>
    </Modal>
  )
}
