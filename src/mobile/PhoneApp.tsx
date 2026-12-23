// Entry of the phone app build (VITE_APP_SHELL=mobile): only the franchise app. vite.config swaps it in for App, so the
// phone does not load the admin pages before its first screen. The website keeps using App.tsx.
import { Suspense, lazy, useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useToast } from '@/ds/useToast'
import { bindToast } from '@/lib/toast'
import { hasTokens } from '@/lib/api'
import { Splash } from './Splash'

const MobileApp = lazy(() => import('./MobileApp'))
// nobody signed in: fetch the sign-in screen together with the app, not after it
if (!hasTokens()) void import('./screens/Login')

export default function PhoneApp() {
  const t = useToast()
  useEffect(() => {
    bindToast((tone, text) => t[tone](text))
    return () => bindToast(null)
  }, [t])
  return (
    <div data-phone-app className="contents">
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/mobile/*" element={<MobileApp />} />
          <Route path="*" element={<Navigate to="/mobile" replace />} />
        </Routes>
      </Suspense>
    </div>
  )
}
