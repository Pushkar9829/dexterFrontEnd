// Shared frame and small blocks for the complaint dashboards (Operations, Assets, AI insights) and the create page.
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCanIn, guardAct } from '@/lib/guard'
import { useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { complaintLoader } from '@/data/complaints'
import { apiEnabled } from '@/lib/api'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, LinkButton, PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { BASE } from '../lib'

export const withReport = (to: string, isReport: boolean) => (isReport ? `${to}${to.includes('?') ? '&' : '?'}source=report` : to)

/** v1 Badge tones → DS tones. */
export const TONE: Record<string, string> = { red: 'danger', amber: 'warning', green: 'success', blue: 'info', purple: 'violet', gray: 'neutral', navy: 'indigo' }

// Same views as the Complaints list page; these three open at their own paths.
const VIEWS = [
  { value: 'list', label: 'Complaints', to: BASE },
  { value: 'overview', label: 'Overview', to: `${BASE}?view=overview` },
  { value: 'operations', label: 'Operations', to: `${BASE}/operations` },
  { value: 'assets', label: 'Assets', to: `${BASE}/assets` },
  { value: 'ai', label: 'AI insights', to: `${BASE}/ai` },
]

/** Page frame: Complaints header (Export / Log complaint as in v1 ComplaintsShell), view tabs, view-only note, load state. */
export function DashShell({ view, title, sub, onExport, children }: { view: 'operations' | 'assets' | 'ai'; title: string; sub: string; onExport?: () => void; children: ReactNode }) {
  const navigate = useNavigate()
  const { isReport } = useReportMode()
  const allow = useCanIn('Complaints')
  const role = useRole()
  const load = complaintLoader.use()
  const viewOnly = !allow('Create') && !allow('Edit') && !allow('Approve')
  return (
    <div data-crisp-page className={`pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Complaints"
        info={sub}
        meta={<Badge>{title}</Badge>}
        singleLine
        actions={
          <>
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void complaintLoader.reload()}>
              Refresh
            </Button>
            {onExport && allow('Export') ? (
              <Button variant="secondary" size="sm" icon="download" onClick={() => guardAct('Complaints', 'Export', 'export complaints') && onExport()}>
                Export CSV
              </Button>
            ) : null}
            {!isReport && allow('Create') ? (
              <LinkButton to={`${BASE}/new`} size="sm" icon="plus">
                Log complaint
              </LinkButton>
            ) : null}
          </>
        }
      />
      <Tabs chips className="!mb-3" tabs={VIEWS} value={view} onChange={(v: string) => navigate(withReport(VIEWS.find((x) => x.value === v)?.to ?? BASE, isReport))} />
      {!isReport && viewOnly ? (
        <Alert tone="warning" className="mb-3">
          View only. Your role ({role}) cannot create, edit or approve complaints.
        </Alert>
      ) : null}
      {apiEnabled && load.error ? (
        <Alert
          className="mb-3"
          action={
            <Button variant="secondary" size="sm" icon="refresh" onClick={() => void complaintLoader.reload()}>
              Retry
            </Button>
          }
        >
          Could not load complaints from the server: {load.error}
        </Alert>
      ) : null}
      {apiEnabled && load.loading && !load.loaded ? (
        <Alert tone="info" className="mb-3">
          Loading complaints from the server…
        </Alert>
      ) : null}
      {children}
    </div>
  )
}

export function Panel({ title, description, icon, action, children, className = '' }: { title: string; description?: string; icon?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title={title} description={description} icon={icon} action={action} />
      <div className="p-4">{children}</div>
    </Card>
  )
}

/** One line in a panel list: title, status badge, meta line and an optional action. */
export function Entry({ title, status, tone = 'neutral', meta, action }: { title: ReactNode; status?: ReactNode; tone?: string; meta?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-b border-line py-2 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-body text-ink">{title}</div>
        {meta ? <div className="mt-0.5 text-label text-muted">{meta}</div> : null}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        {status ? <Badge tone={tone}>{status}</Badge> : null}
        {action}
      </div>
    </div>
  )
}

export function KV({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-line py-1.5 text-xs last:border-0">
      <span className="text-muted">{k}</span>
      <span className="text-right text-ink">{children}</span>
    </div>
  )
}

/** Text-like button used inside panels. */
export function TextBtn({ onClick, children, disabled, icon = 'eye', variant = 'brand-outline' }: { onClick: () => void; children: ReactNode; disabled?: boolean; icon?: string; variant?: string }) {
  return (
    <Button variant={variant} size="sm" icon={icon} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  )
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted">{children}</p>
