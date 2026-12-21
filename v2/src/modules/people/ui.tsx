import { useState, type ReactNode } from 'react'
import { Button, Field, Modal, Textarea } from '~/ds/ui'
import { errMsg, type TextEv } from './lib'

/** Approve / reject (or any decision) with a remark; `remarkRequired` makes the remark mandatory. */
export function DecisionDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  remarkLabel = 'Remark',
  remarkRequired = false,
  minLength = 1,
  onClose,
  onConfirm,
  children,
}: {
  open: boolean
  title: string
  description?: string
  confirmLabel: string
  tone?: 'primary' | 'danger' | 'success'
  remarkLabel?: string
  remarkRequired?: boolean
  minLength?: number
  onClose: () => void
  onConfirm: (remark: string) => Promise<unknown> | unknown
  children?: ReactNode
}) {
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    if (busy) return
    setRemark('')
    setError(null)
    onClose()
  }
  const submit = async () => {
    const r = remark.trim()
    if (remarkRequired && r.length < minLength) return setError(minLength > 1 ? `Enter at least ${minLength} characters.` : `${remarkLabel} is required.`)
    setBusy(true)
    setError(null)
    try {
      await onConfirm(r)
      setRemark('')
      onClose()
    } catch (e) {
      setError(errMsg(e, 'Could not save this'))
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
          <Button variant={tone} icon={tone === 'danger' ? 'x' : 'check'} loading={busy} onClick={submit}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      <Field label={remarkRequired ? remarkLabel : `${remarkLabel} (optional)`} required={remarkRequired} error={error ?? undefined} htmlFor="decision-remark" className={children ? 'mt-3' : ''}>
        <Textarea id="decision-remark" rows={3} value={remark} onChange={(e: TextEv) => setRemark(e.target.value)} />
      </Field>
    </Modal>
  )
}

/** The brand band shown above a table while rows are selected. */
export function SelectionBar({ count, onClear, children }: { count: number; onClear: () => void; children: ReactNode }) {
  if (!count) return null
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-brand-100 bg-brand-50 px-4 py-1.5 text-body">
      <span className="font-medium text-brand-800">{count} selected</span>
      {children}
      <Button size="sm" variant="secondary" icon="x" onClick={onClear}>
        Clear selection
      </Button>
    </div>
  )
}

/** Card toolbar row (tabs, search, filters) inside a list card. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line px-3 py-2">{children}</div>
}

/** A checkbox column for DataTable. */
export function selectColumn<T>(ids: string[], selected: string[], setSelected: (f: (s: string[]) => string[]) => void, idOf: (r: T) => string, disabled?: (r: T) => boolean) {
  const all = ids.length > 0 && ids.every((id) => selected.includes(id))
  return {
    key: 'sel',
    header: (
      <input
        type="checkbox"
        aria-label="Select all on this page"
        checked={all}
        onChange={() => setSelected((s) => (all ? s.filter((id) => !ids.includes(id)) : [...new Set([...s, ...ids])]))}
      />
    ),
    className: 'w-8',
    cell: (r: T) => (
      <input
        type="checkbox"
        aria-label="Select"
        disabled={disabled?.(r)}
        checked={selected.includes(idOf(r))}
        onChange={() => setSelected((s) => (s.includes(idOf(r)) ? s.filter((x) => x !== idOf(r)) : [...s, idOf(r)]))}
      />
    ),
  }
}
