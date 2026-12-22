/**
 * True inside the installable Android / iOS app (Capacitor build with VITE_APP_SHELL=mobile).
 * The app runs full-screen on a real phone, so the web preview's simulated device frame and
 * fake status bar ("9:41", signal, battery) are hidden there.
 */
export const nativeApp = import.meta.env.VITE_APP_SHELL === 'mobile'

/** Platform reported at sign-in (device registry): the Capacitor runtime knows if it is Android / iOS. */
const capPlatform = (globalThis as { Capacitor?: { getPlatform?: () => string } }).Capacitor?.getPlatform?.()
export const appPlatform: 'Android' | 'iOS' | 'Web' = capPlatform === 'android' ? 'Android' : capPlatform === 'ios' ? 'iOS' : 'Web'

/** Human-readable device name for the Admin's device-approval list, e.g. "Dexter Franchise App · Android 15 (Pixel 7)". */
export function appDeviceName(): string {
  if (appPlatform === 'Web') return 'Dexter Franchise App (web preview)'
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const m = /Android ([\d.]+);\s*([^;)]+)/.exec(ua)
  const ios = /OS ([\d_]+) like Mac OS X/.exec(ua)
  const detail = m
    ? `Android ${m[1]}${m[2] && !/^wv$/i.test(m[2].trim()) ? ` (${m[2].trim()})` : ''}`
    : ios
      ? `iOS ${ios[1].replace(/_/g, '.')}`
      : appPlatform
  return `Dexter Franchise App · ${detail}`.slice(0, 120)
}
