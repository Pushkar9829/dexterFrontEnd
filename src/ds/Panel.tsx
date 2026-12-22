// A card with a heading (docs/ui-design-system.md, section 5a). Content is padded; `flush` leaves the padding to a
// table, list or <Facts> that brings its own.
import type { ReactNode } from 'react'
import { Card, CardHeader } from './ui'

export function Panel({
  title,
  description,
  icon,
  tone,
  action,
  flush = false,
  className = '',
  children,
}: {
  title: ReactNode
  description?: ReactNode
  icon?: string
  tone?: string
  action?: ReactNode
  flush?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <Card className={className}>
      <CardHeader title={title} description={description} icon={icon} tone={tone} action={action} />
      {flush ? children : <div className="p-4">{children}</div>}
    </Card>
  )
}
