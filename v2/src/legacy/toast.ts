// Stand-in for the current app's `@/components/ui/Toast` (the shared data layer calls `toast(text, tone)`).
// Messages are forwarded to the MealJi toast stack once the app has mounted <ToastBridge />.
type Tone = 'success' | 'error' | 'info' | 'warning'
type Push = (tone: Tone, text: string) => void

let push: Push | null = null
const queued: [Tone, string][] = []

export function bindToast(p: Push | null) {
  push = p
  if (p) queued.splice(0).forEach(([t, x]) => p(t, x))
}

export function toast(text: string, tone: string = 'success') {
  const t: Tone = tone === 'error' || tone === 'info' || tone === 'warning' ? tone : 'success'
  if (push) push(t, text)
  else queued.push([t, text])
}

export function Toaster() {
  return null
}
