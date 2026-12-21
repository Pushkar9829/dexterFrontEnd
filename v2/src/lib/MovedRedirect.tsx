// 21.12.2026: old Projects addresses (/master-data/sites/…, /franchise/apna-app/…) redirect to /projects/…, keeping the
// rest of the path, the query (?tab=, ?source=report) and the hash.
import { Navigate, useLocation } from 'react-router-dom'
import { toNewPath } from '@/lib/pathAlias'

export function MovedRedirect() {
  const { pathname, search, hash } = useLocation()
  return <Navigate to={`${toNewPath(pathname)}${search}${hash}`} replace />
}
