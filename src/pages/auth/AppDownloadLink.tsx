import { Smartphone } from 'lucide-react'

/** Where the franchisee Android app (APK) is served from — the web host by default (public/downloads on the deploy). */
export const APP_DOWNLOAD_URL: string = import.meta.env.VITE_APP_DOWNLOAD_URL || '/downloads/dexter-franchise.apk'

/** "Get the Android app" link for the web sign-in pages. Not shown inside the installed app itself. */
export function AppDownloadLink() {
  if (import.meta.env.VITE_APP_SHELL === 'mobile') return null
  return (
    <a
      href={APP_DOWNLOAD_URL}
      download
      className="mt-3 flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:border-brand-600 hover:text-brand-600"
    >
      <Smartphone size={15} className="text-brand-600" />
      <span>Franchisee? Download the Dexter Franchise Android app</span>
    </a>
  )
}
