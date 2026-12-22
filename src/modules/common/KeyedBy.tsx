import { Fragment, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'

/** Remounts a record page when its URL id changes, so the previous record (its data, popups and typed text) is never shown. */
export function KeyedBy({ param, children }: { param: string; children: ReactNode }) {
  const p = useParams()
  return <Fragment key={p[param] ?? ''}>{children}</Fragment>
}
