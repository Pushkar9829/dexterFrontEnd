// 18.12.2026: the "Section ›" path for pages that draw their own big title instead of using PageHeader
// (CBR / Cash Loading / EOD module pages). Same look and link as every PageHeader trail.
import { useContext } from 'react'
import { Link } from 'react-router-dom'
import { PageTrailContext } from '@/lib/pageTrail'
import { Icon } from './icons'

export function SectionTrail() {
  const section = useContext(PageTrailContext)
  if (!section) return null
  return (
    <div className="flex items-center gap-1.5 text-body text-muted">
      <Link to={section.to} className="hover:text-brand-700">
        {section.label}
      </Link>
      <Icon name="chevronRight" size={12} className="text-subtle" />
    </div>
  )
}
