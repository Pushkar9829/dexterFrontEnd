// User hierarchy: the same login of an SMF / MF / franchise is used in the phone app and in the CRM. Every request says
// which of the two it comes from (header X-Panel), and in the CRM whose data is on screen (header X-Showing).
// No imports: lib/api and lib/auth both use this file.

/** The phone app: its own build, or its browser copy at /mobile and /franchise-app. */
export const onPhoneApp = (): boolean =>
  import.meta.env.VITE_APP_SHELL === 'mobile' ||
  (typeof window !== 'undefined' && /^\/(mobile|franchise-app)(\/|$)/.test(window.location.pathname))

export type Showing = { user: string; id: string; name: string }
const KEY = 'dexter.showing'
/** The member picked in "Showing" (this tab only), or null for everything the login may see. */
export function getShowing(user?: string): Showing | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Showing | null
    return s && (!user || s.user === user) ? s : null // never one user's choice for the next
  } catch {
    return null
  }
}
export function clearShowing() {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}
/** Changes whose data is on screen. The page is read again from the start, so no list keeps rows of the last choice. */
export function setShowing(s: Showing | null) {
  if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
  else clearShowing()
  window.location.reload()
}

export function panelHeaders(path = ''): Record<string, string> {
  const s = getShowing()
  if (onPhoneApp()) {
    // My team and My network are the CRM's own endpoints; everything else on the phone is one franchise's records:
    // the login's own, or those of the member picked in "Showing"
    if (/^\/organisation(\/|$)/.test(path)) return { 'X-Panel': 'crm' }
    return s ? { 'X-Showing': s.id } : {}
  }
  return { 'X-Panel': 'crm', ...(s ? { 'X-Showing': s.id } : {}) }
}
