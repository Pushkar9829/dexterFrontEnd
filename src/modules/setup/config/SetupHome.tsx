// Setup hub (v2): /setup, /setup/escalation-matrix and /setup/business-settings. Same tiles as the current app
// (SLA rules, escalation matrix, business settings and the workflow engine screens), as link cards.
import { Link } from 'react-router-dom'
import { CRISP_SCOPE, Card, PageHeader } from '@/ds/ui'
import { Icon } from '@/ds/icons'

type Tile = { title: string; sub: string; to: string; icon: string; tag: string; action: string }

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
                <p className="text-body font-semibold text-ink group-hover:text-brand-700">{t.title}</p>
                <p className="mt-0.5 text-caption text-muted">{t.tag}</p>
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

export function BusinessSettingsHub() {
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title="Business settings" info="Manage corporate parameters, organization units and operational controls." />
      <TileGrid
        narrow
        tiles={[
          {
            title: 'Organization unit',
            sub: 'Manage corporate departments, branch divisions and regional hierarchy.',
            to: '/system-configuration/organization-units',
            icon: 'building',
            tag: 'Corporate tree · Divisions',
            action: 'Manage units',
          },
        ]}
      />
    </div>
  )
}
