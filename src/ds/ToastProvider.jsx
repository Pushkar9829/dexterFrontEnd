import { useCallback, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'
import { cx } from './cx'
import { ToastContext } from './toast-context'

const tones = {
  success: { icon: 'checkCircle', color: 'text-success-600' },
  error: { icon: 'alertCircle', color: 'text-danger-600' },
  info: { icon: 'info', color: 'text-info-600' },
  warning: { icon: 'alertTriangle', color: 'text-warning-600' },
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const counter = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const push = useCallback(
    (tone, title, description) => {
      counter.current += 1
      const id = counter.current
      setToasts((current) => [...current.slice(-3), { id, tone, title, description }])
      setTimeout(() => dismiss(id), tone === 'error' ? 6500 : 4000)
      return id
    },
    [dismiss],
  )

  const api = useMemo(
    () => ({
      success: (title, description) => push('success', title, description),
      error: (title, description) => push('error', title, description),
      info: (title, description) => push('info', title, description),
      warning: (title, description) => push('warning', title, description),
      dismiss,
    }),
    [push, dismiss],
  )

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div
          className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] flex flex-col items-center gap-2 p-4 sm:inset-x-auto sm:right-0 sm:items-end"
          aria-live="polite"
        >
          {toasts.map((toast) => {
            const tone = tones[toast.tone] || tones.info
            return (
              <div
                key={toast.id}
                className="pointer-events-auto flex w-full max-w-sm animate-slide-in items-start gap-3 rounded-lg border border-line bg-paper px-4 py-3 shadow-pop"
              >
                <Icon name={tone.icon} size={18} className={cx('mt-px', tone.color)} />
                <div className="min-w-0 flex-1">
                  <p className="text-body font-medium text-ink">{toast.title}</p>
                  {toast.description ? <p className="mt-0.5 text-body text-muted">{toast.description}</p> : null}
                </div>
                <button
                  type="button"
                  className="-m-1 rounded-md p-1 text-subtle hover:text-ink"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                >
                  <Icon name="x" size={14} />
                </button>
              </div>
            )
          })}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  )
}
