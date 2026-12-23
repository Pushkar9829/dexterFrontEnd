import { useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRoleLabel } from './ShowingSwitch'
import { getSession, sessionSnapshot, signOut, subscribeSession } from '@/lib/auth'

/** The signed-in user (from the shared session store, re-read whenever it changes) and a sign-out that ends the server session. */
export function useAccount() {
  const navigate = useNavigate()
  // Re-render on sign-in / user switch so the avatar and account menu never show the previous user.
  useSyncExternalStore(subscribeSession, sessionSnapshot)
  const s = getSession()
  const role = useRoleLabel(s?.role ?? '')
  return {
    user: { name: s?.name ?? '', role, email: s?.email ?? '', mobile: s?.mobile ?? '' },
    logout: async () => {
      await Promise.resolve(signOut())
      navigate('/login', { replace: true })
    },
  }
}
