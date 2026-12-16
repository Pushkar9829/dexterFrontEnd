// Shared frame for the operations intelligence screens (AI overview, MIS & reports, masters, complaint master):
// section tabs (same five links as the current app's IntelShell), "Live data" / "AI observation" tags,
// a panel card and a figure tile. Rights come from the current app's ops permission helpers (opsCan).
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { routeGate } from '~/shell/access'
import { opsMeStore, usePermState } from '@/pages/operations/intel/opsData'
import { Badge, Card, CardHeader, EmptyState, PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'

// Tabs stay inside one sidebar group: reports (Reports & Analytics) and masters (System Configuration).
// Permissions are edited in Identity & Access › Roles & permissions.
const REPORT_TABS = [
  { value: '/operations/ai-overview', label: 'AI overview' },
  { value: '/operations/mis', label: 'MIS & reports' },
]
const MASTER_TABS = [
  { value: '/operations/masters', label: 'Master data' },
  { value: '/operations/complaint-master', label: 'Complaint master' },
]

/** Re-render when the ops rights (local matrix or the server's /ops-permissions/me) change, as opsCan reads them. */
export function useOpsRights() {
  usePermState()
  opsMeStore.use()
}

/** `fill`: the page fits the screen and only its table body scrolls. */
export function IntelFrame({ title, active, sub, meta, actions, fill, children }: { title: string; active: string; sub?: ReactNode; meta?: ReactNode; actions?: ReactNode; fill?: boolean; children: ReactNode }) {
  const navigate = useNavigate()
  const role = useRole()
  const set = MASTER_TABS.some((t) => t.value === active) ? MASTER_TABS : REPORT_TABS.some((t) => t.value === active) ? REPORT_TABS : []
  const tabs = set.filter((t) => t.value === active || !routeGate(t.value, role))
  return (
    <div {...(fill ? { 'data-fill': true } : {})} className={fill ? 'flex min-h-0 flex-1 flex-col' : 'flex flex-col'}>
      {/* The page switch sits in the header (one tab row on the page: the page's own view tabs stay below). */}
      <PageHeader
        title={title}
        breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: title }]}
        meta={meta}
        actions={
          tabs.length > 1 || actions ? (
            <>
              {tabs.length > 1 ? <Tabs inline value={active} onChange={(v: string) => v !== active && navigate(v)} tabs={tabs} /> : null}
              {actions}
            </>
          ) : undefined
        }
      />
      {sub ? <p className="-mt-2 mb-3 shrink-0 text-[13px] text-muted">{sub}</p> : null}
      <div className={fill ? 'flex min-h-0 flex-1 flex-col gap-3' : 'space-y-3'}>{children}</div>
    </div>
  )
}

/** Keeps AI observations visibly apart from actual ERP figures. */
export function SourceTag({ kind }: { kind: 'ai' | 'live' }) {
  return kind === 'ai' ? (
    <Badge tone="violet">
      <Icon name="sparkles" size={11} /> AI observation
    </Badge>
  ) : (
    <Badge tone="success">
      <Icon name="database" size={11} /> Live data
    </Badge>
  )
}

export function Panel({ title, sub, action, kind, children, className = '', flush }: { title: string; sub?: ReactNode; action?: ReactNode; kind?: 'ai' | 'live'; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <Card className={`${kind === 'ai' ? 'border-violet-200' : ''} ${className}`}>
      <CardHeader
        title={title}
        tone={kind === 'ai' ? 'violet' : undefined}
        action={
          kind || action ? (
            <span className="flex items-center gap-2">
              {kind ? <SourceTag kind={kind} /> : null}
              {action}
            </span>
          ) : undefined
        }
      />
      {sub ? <p className="border-b border-line px-4 py-2 text-[12px] text-muted">{sub}</p> : null}
      <div className={flush ? '' : 'p-4'}>{children}</div>
    </Card>
  )
}

const FIG_TONE = { navy: 'text-brand-700', amber: 'text-warning-700', red: 'text-danger-700', green: 'text-success-700' }
/** A live figure tile; opens its list when `to` is set. */
export function Figure({ label, value, caption, to, tone = 'navy', extra }: { label: string; value: ReactNode; caption?: ReactNode; to?: string; tone?: keyof typeof FIG_TONE; extra?: ReactNode }) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">{label}</span>
        <SourceTag kind="live" />
      </div>
      <div className={`mt-1 text-[22px] leading-7 font-semibold tabular-nums ${FIG_TONE[tone]}`}>{value}</div>
      {caption ? <div className="mt-1 text-[11px] text-muted">{caption}</div> : null}
    </>
  )
  const cls = 'block h-full rounded-lg border border-line bg-paper p-3.5 shadow-card transition'
  return (
    <div className="relative h-full">
      {to ? (
        <Link to={to} className={`${cls} hover:border-line-strong hover:shadow-md`}>
          {body}
        </Link>
      ) : (
        <div className={cls}>{body}</div>
      )}
      {extra ? <div className="absolute right-3 bottom-2.5">{extra}</div> : null}
    </div>
  )
}

export function AccessDenied({ what, reason }: { what: string; reason?: string }) {
  return (
    <Card className="p-6">
      <EmptyState icon="lock" title={`No access · ${what}`} description={reason ?? 'Your role / user permissions do not include this. Ask an Admin to grant it in Operations › Permissions.'} />
    </Card>
  )
}

export const SEV_TONE: Record<string, string> = { High: 'danger', Medium: 'warning', Low: 'info', Info: 'neutral' }
