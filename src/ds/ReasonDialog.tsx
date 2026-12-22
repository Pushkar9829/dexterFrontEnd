// The one pop-up that asks "why?" (docs/ui-design-system.md, section 5): reject, return, cancel, delete, reopen, or
// approve with a note. The text is trimmed, checked, and handed to `onConfirm`; what happens next is the page's job.
import { useId, useState, type ChangeEvent, type ReactNode } from 'react'
import { errMsg } from '@/data/bizApi'
import { Alert, Button, Field, Input, Modal, Textarea } from './ui'

export type ReasonDialogProps = {
  /** Leave out when the page only mounts the dialog while it is open */
  open?: boolean
  title: string
  description?: string
  confirmLabel: string
  tone?: 'primary' | 'success' | 'danger'
  /** Only when the button's own icon (picked from its label) is not the right one */
  icon?: string
  /** Name of the text box; null = no text box, only a confirmation */
  label?: string | null
  /** false = the text may be left empty; "(optional)" is added to the label */
  required?: boolean
  minLength?: number
  maxLength?: number
  hint?: string
  placeholder?: string
  /** Text already in the box when it opens */
  initial?: string
  /** Ready-made reasons shown as chips above the text box */
  choices?: readonly string[]
  /** A word the user must type to go on, for example ROLLBACK */
  requireText?: string
  /** The page's own saving state. Not needed when `onConfirm` returns a promise. */
  busy?: boolean
  /** Blocks the confirm button for a reason of the page's own */
  disabled?: boolean
  /** Extra text or fields above the text box */
  children?: ReactNode
  /** May return a promise: the button waits for it, and a thrown error is shown in the dialog, which stays open. */
  onConfirm: (text: string) => unknown
  /** Close by itself once `onConfirm` succeeds. Without it the page closes the dialog. */
  closeOnSuccess?: boolean
  onClose: () => void
}

export function ReasonDialog({
  open = true,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  icon,
  label = 'Reason',
  required = true,
  minLength = 1,
  maxLength,
  hint,
  placeholder,
  initial = '',
  choices,
  requireText,
  busy = false,
  disabled,
  children,
  onConfirm,
  closeOnSuccess,
  onClose,
}: ReasonDialogProps) {
  const id = useId()
  const [text, setText] = useState(initial)
  const [typed, setTyped] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<{ text?: string; typed?: string; save?: string }>({})
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    // Start clean each time: nothing carries over from another record.
    setWasOpen(open)
    if (open) {
      setText(initial)
      setTyped('')
      setError({})
    }
  }
  const waiting = busy || saving
  const name = (label ?? '').replace(/\s*\(optional\)$/i, '')

  const submit = async () => {
    if (waiting) return
    const value = text.trim()
    const found: typeof error = {}
    if (label !== null && required && value.length < Math.max(1, minLength))
      found.text = minLength > 1 ? `Enter at least ${minLength} characters` : 'This is required'
    if (requireText && typed.trim() !== requireText) found.typed = `Type ${requireText} exactly to continue`
    setError(found)
    if (found.text || found.typed) return
    const result = onConfirm(value)
    if (!(result instanceof Promise)) {
      if (closeOnSuccess) onClose()
      return
    }
    setSaving(true)
    try {
      await result
      if (closeOnSuccess) onClose()
    } catch (e) {
      setError({ save: errMsg(e) || 'Could not save this' })
    } finally {
      setSaving(false)
    }
  }

  const danger = tone === 'danger'
  return (
    <Modal
      open={open}
      onClose={waiting ? undefined : onClose}
      dismissible={!waiting}
      title={title}
      description={description}
      tone={danger ? 'danger' : 'neutral'}
      footer={
        <>
          {/* With nothing to type, a destructive dialog starts on Cancel so Enter cannot confirm by accident. */}
          <Button
            variant="danger-outline"
            icon="x"
            onClick={onClose}
            disabled={waiting}
            data-autofocus={danger && label === null && !requireText ? true : undefined}
          >
            Cancel
          </Button>
          <Button variant={tone} icon={icon} loading={waiting} disabled={disabled} onClick={() => void submit()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children || label !== null || requireText || error.save ? (
        <div className="space-y-3">
          {error.save ? <Alert>{error.save}</Alert> : null}
          {children}
          {label !== null ? (
            <div>
              {choices?.length ? (
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {choices.map((choice) => (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={text === choice}
                      onClick={() => (setText(choice), setError({}))}
                      className={`rounded-full border px-2.5 py-1 text-caption ${text === choice ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-line text-ink'}`}
                    >
                      {choice}
                    </button>
                  ))}
                </div>
              ) : null}
              <Field
                label={required ? name : `${name} (optional)`}
                required={required}
                hint={hint}
                error={error.text}
                htmlFor={`${id}-text`}
              >
                <Textarea
                  id={`${id}-text`}
                  rows={3}
                  value={text}
                  maxLength={maxLength}
                  placeholder={placeholder}
                  invalid={!!error.text}
                  onChange={(e: ChangeEvent<HTMLTextAreaElement>) => (
                    setText(e.target.value),
                    setError((x) => ({ ...x, text: undefined }))
                  )}
                />
              </Field>
            </div>
          ) : null}
          {requireText ? (
            <Field label={`Type ${requireText} to confirm`} required error={error.typed} htmlFor={`${id}-typed`}>
              <Input
                id={`${id}-typed`}
                value={typed}
                invalid={!!error.typed}
                onChange={(e: ChangeEvent<HTMLInputElement>) => (setTyped(e.target.value), setError((x) => ({ ...x, typed: undefined })))}
              />
            </Field>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}
