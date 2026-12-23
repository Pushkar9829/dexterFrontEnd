import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { ToastProvider } from '@/ds/ToastProvider'
import App from '@/App'
import './fonts.css'
import './index.css'

// Android app build (VITE_APP_SHELL=mobile): always open on the franchise app.
if (import.meta.env.VITE_APP_SHELL === 'mobile' && !window.location.pathname.startsWith('/mobile')) {
  window.history.replaceState(null, '', '/mobile')
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <App />
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
)
