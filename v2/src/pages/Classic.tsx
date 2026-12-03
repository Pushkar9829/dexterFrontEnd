import { Navigate, useLocation } from 'react-router-dom'

/** Old v2 links (/classic/<path>) now open the screen itself inside v2. */
export default function Classic() {
  const { pathname, search } = useLocation()
  return <Navigate to={`${pathname.replace(/^\/classic/, '') || '/'}${search}`} replace />
}
