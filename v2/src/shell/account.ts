import { useNavigate } from 'react-router-dom'
import { getSession, signOut } from '@/lib/auth'

/** The signed-in user (from the shared session store) and a sign-out that ends the server session. */
export function useAccount() {
  const navigate = useNavigate()
  const s = getSession()
  return {
    user: { name: s?.name ?? '', role: s?.role ?? '', email: s?.email ?? '', mobile: s?.mobile ?? '' },
    logout: async () => {
      await Promise.resolve(signOut())
      navigate('/login', { replace: true })
    },
  }
}
