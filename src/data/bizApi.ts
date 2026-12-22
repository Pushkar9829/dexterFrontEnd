// Extras for the business data modules (Legal, Projects, Onboarding, HRMS, Tasks, Mail, Reports …) on top of ./opsApi.
import { apiEnabled, toastError } from './opsApi'

export * from './opsApi'

/** Fire-and-forget mutation for sync store functions: store is already updated optimistically; on failure toast + optional resync. */
export function background(fn: () => Promise<unknown>, prefix?: string, onError?: () => void) {
  if (!apiEnabled) return
  fn().catch((e) => {
    toastError(e, prefix)
    onError?.()
  })
}

/** ISO → 'DD Mon YYYY' (e.g. 20 Nov 2026). */
export const isoToPretty = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** ISO → 'DD Mon YYYY, HH:MM'. */
export const isoToPrettyTime = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? iso : `${isoToPretty(iso)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`
}
