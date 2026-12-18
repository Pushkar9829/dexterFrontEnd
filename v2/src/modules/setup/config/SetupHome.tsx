// Setup hub (v2): /setup, /setup/escalation-matrix and /setup/business-settings. Same tiles as the current app
// (SLA rules, escalation matrix, business settings and the workflow engine screens), as link cards.
import { Link } from 'react-router-dom'
import { workflowTiles } from '@/pages/setup/workflow/routes'
import { Card, PageHeader } from '~/ds/ui'
import { Icon } from '~/ds/icons'

type Tile = { title: string; sub: string; to: string; icon: string; tag: string; action: string }

// 17.12.2026: Masters (dropdown lists) has its own System Configuration box; Business settings › Organization unit is
// read by no other module. Both tiles are off this hub (their pages still open at their own address).
// 17.12.2026: Escalation contacts and Hierarchy & escalation matrix are off Setup (client); the saved levels,
// contacts and module owners keep driving escalation. Pages still open at their own address.
const SETUP_TILES: Tile[] = [
  { title: 'SLA rules', sub: 'Define service level agreements, turnaround targets and penalty triggers.', to: '/setup/sla-rules', icon: 'clock', tag: 'Service targets · Turnaround', action: 'Manage SLAs' },
  { title: 'Complaint Type Master', sub: 'Complaint categories and types, FLM required, routing department and engineer type.', to: '/setup/complaint-types', icon: 'listChecks', tag: 'Complaints · Client master', action: 'Manage types' },
]

const WF_ICONS: Record<string, string> = {
  '/setup/email-templates': 'mail',
  '/setup/hierarchy': 'users',
  '/setup/email-log': 'inbox',
  '/setup/notifications': 'bell',
  '/system-configuration/address-master': 'mapPin',
  '/setup/checklists': 'listChecks',
  '/work-management/workflow-tasks': 'list',
  '/setup/workflow-audit': 'history',
}
const sentence = (s: string) => s.charAt(0) + s.slice(1).toLowerCase()
// Tile names match the titles of the pages they open.
const WF_TITLES: Record<string, string> = { '/setup/hierarchy': 'Hierarchy & escalation matrix', '/setup/checklists': 'Installation checklist setup' }
// Shown in Communications (Workflow tasks, Email templates, Email log), not here.
// Installation checklists are final (17.12.2026). Workflow audit: off until the module-wise audit log is built (17.12.2026).
const ELSEWHERE = new Set(['/work-management/workflow-tasks', '/setup/email-templates', '/setup/workflow-audit', '/setup/checklists', '/setup/email-log', '/setup/hierarchy', '/system-configuration/address-master'])

function TileGrid({ tiles, narrow = false }: { tiles: Tile[]; narrow?: boolean }) {
  return (
    <div className={`grid gap-3 sm:grid-cols-2 ${narrow ? 'max-w-[720px]' : 'lg:grid-cols-3'}`}>
      {tiles.map((t) => (
        <Link key={t.to} to={t.to} className="group block">
          <Card className="h-full p-4 transition group-hover:border-line-strong group-hover:shadow-md">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <Icon name={t.icon} size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-ink group-hover:text-brand-700">{t.title}</p>
                <p className="mt-0.5 text-[11px] text-muted">{t.tag}</p>
              </div>
            </div>
            <p className="mt-2.5 text-xs leading-5 text-ink-soft">{t.sub}</p>
            <p className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand-700">
              {t.action} <Icon name="arrowRight" size={13} />
            </p>
          </Card>
        </Link>
      ))}
    </div>
  )
}

export default function SetupHome() {
  const tiles: Tile[] = [
    ...SETUP_TILES,
    ...workflowTiles.filter((t) => !ELSEWHERE.has(t.to)).map((t) => ({ title: WF_TITLES[t.to] ?? sentence(t.title), sub: t.sub, to: t.to, icon: WF_ICONS[t.to] ?? 'settings', tag: 'Workflow engine · Ops §14', action: 'Open' })),
  ]
  return (
    <div className="space-y-4">
      <PageHeader title="Setup" breadcrumbs={[{ label: 'Onboarding', to: '/onboarding' }, { label: 'Setup' }]} />
      <p className="-mt-2 text-[13px] text-muted">SLA rules and complaint types (view only) and notifications.</p>
      <TileGrid tiles={tiles} />
    </div>
  )
}

export function EscalationMatrixHub() {
  return (
    <div className="space-y-4">
      <PageHeader title="Escalation matrix" breadcrumbs={[{ label: 'Setup', to: '/setup' }, { label: 'Escalation matrix' }]} />
      <p className="-mt-2 text-[13px] text-muted">Manage incident resolution tiers, reporting lines and organizational hierarchy.</p>
      <TileGrid
        narrow
        tiles={[{ title: 'Hierarchy', sub: 'Configure multi-level escalation hierarchy, incident routing and operational contacts.', to: '/setup/escalation-matrix/hierarchy', icon: 'layers', tag: 'Escalation tiers · Contacts', action: 'Edit hierarchy' }]}
      />
    </div>
  )
}

export function BusinessSettingsHub() {
  return (
    <div className="space-y-4">
      <PageHeader title="Business settings" breadcrumbs={[{ label: 'Setup', to: '/setup' }, { label: 'Business settings' }]} />
      <p className="-mt-2 text-[13px] text-muted">Manage corporate parameters, organization units and operational controls.</p>
      <TileGrid
        narrow
        tiles={[{ title: 'Organization unit', sub: 'Manage corporate departments, branch divisions and regional hierarchy.', to: '/setup/business-settings/org-unit', icon: 'building', tag: 'Corporate tree · Divisions', action: 'Manage units' }]}
      />
    </div>
  )
}
