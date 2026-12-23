// Master Data › Overview (v2 of pages/masterdata/hub/MasterOverview), at /master-data and /master-data/overview: the
// mapping registers. The Site setup tracker that was here is removed (client 23.12.2026).
import { Link } from 'react-router-dom'
import { Icon } from '@/ds/icons'
import { useRole } from '@/lib/rbac'
import { routeGate } from '@/shell/access'
import { PageShell } from './kit'

const TILES = [
  {
    title: 'Engineer mapping',
    sub: 'Map engineers to sites by ATM ID; previous engineer kept in history.',
    to: '/projects/engineer-mapping',
    icon: 'wrench',
    tag: '§12',
  },
  {
    title: 'Manager / RM mapping',
    sub: 'Manager and Relationship Manager mapped to each site.',
    to: '/projects/manager-mapping',
    icon: 'user',
    tag: '§8.7',
  },
  {
    title: 'Staff / team mapping',
    sub: 'SMF / MF / Team Leader / Direct Company parent mapping with approval.',
    to: '/franchise/staff-mapping',
    icon: 'users',
    tag: '§8.6',
  },
  {
    title: 'Masters (dropdown lists)',
    sub: 'Project type, plan, site type, settlement, machine, engineer, TIS and every other dropdown list.',
    to: '/system-configuration/masters-dropdownlist',
    icon: 'layers',
    tag: '§8',
  },
  {
    title: 'TIS register',
    sub: 'Who created the TIS, photos, verification status and remarks.',
    to: '/projects/tis-register',
    icon: 'fileText',
    tag: '§16',
  },
]

export default function MasterOverview() {
  const role = useRole()
  const tiles = TILES.filter((t) => !routeGate(t.to, role))
  return (
    <PageShell back={false} title="Master data" sub="Mapping registers, category masters, TIS register and the master-data audit log.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <Link
            key={t.to}
            to={t.to}
            className="group flex items-start gap-3 rounded-lg border border-line bg-paper p-3.5 shadow-card transition hover:border-line-strong hover:shadow-md"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
              <Icon name={t.icon} size={16} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="text-body font-semibold text-ink group-hover:text-brand-700">{t.title}</span>
                <span className="text-caption text-subtle">{t.tag}</span>
              </span>
              <span className="mt-0.5 block text-xs text-muted">{t.sub}</span>
            </span>
            <Icon name="chevronRight" size={14} className="mt-1 text-subtle" />
          </Link>
        ))}
      </div>
    </PageShell>
  )
}
