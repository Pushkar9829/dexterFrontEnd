// Shared building blocks for the EOD / WLA / TDS / Transaction Data web screens.
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Lock } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useRole } from '@/lib/rbac'
import { personaOf, ROLE_TABLE, type OpsModule } from './access'

export const TH = 'px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 whitespace-nowrap'
export const TD = 'px-3 py-2.5 text-[12px] text-slate-700 whitespace-nowrap align-top'
export const TR = 'border-t border-slate-100 hover:bg-blue-50/30'

export function OpsPage({
  title,
  sub,
  back,
  actions,
  children,
}: {
  title: ReactNode
  sub?: ReactNode
  back?: { to: string; label: string }
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="max-w-[1280px] space-y-4">
      {back && (
        <Link to={back.to} className="inline-flex items-center gap-1.5 text-[12px] font-medium text-slate-500 hover:text-primary">
          <ArrowLeft size={14} /> {back.label}
        </Link>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[26px]">{title}</h1>
          {sub && <p className="mt-1 text-[13px] text-muted">{sub}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

export function Panel({
  title,
  sub,
  action,
  children,
  className,
  pad = true,
}: {
  title?: ReactNode
  sub?: ReactNode
  action?: ReactNode
  children: ReactNode
  className?: string
  pad?: boolean
}) {
  return (
    <section className={cn('rounded-xl border border-line bg-white shadow-xs', className)}>
      {(title || action) && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h3 className="text-[14px] font-semibold text-ink">{title}</h3>}
            {sub && <p className="text-[11.5px] text-muted">{sub}</p>}
          </div>
          {action && <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>}
        </div>
      )}
      <div className={pad ? 'p-4' : ''}>{children}</div>
    </section>
  )
}

export function TableWrap({ children, empty }: { children: ReactNode; empty?: boolean }) {
  return (
    <div className="scroll-thin overflow-x-auto">
      <table className="w-full border-collapse">{children}</table>
      {empty && <div className="px-4 py-10 text-center text-[12px] text-muted">No records match the filters.</div>}
    </div>
  )
}

export function KV({ items, cols = 3 }: { items: [string, ReactNode][]; cols?: 2 | 3 | 4 }) {
  return (
    <dl className={cn('grid gap-x-5 gap-y-3 sm:grid-cols-2', cols === 3 && 'lg:grid-cols-3', cols === 4 && 'lg:grid-cols-4')}>
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[10.5px] font-semibold tracking-wide text-slate-500 uppercase">{k}</dt>
          <dd className="mt-0.5 text-[12.5px] break-words text-ink">{v ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

/** §17 role table for one module, highlighting the signed-in persona. */
export function RoleTableCard({ modules }: { modules: OpsModule[] }) {
  const role = useRole()
  const me = personaOf(role)
  const cols = ['Franchise', 'CRM', 'Finance', 'Operations', 'Admin'] as const
  return (
    <details className="rounded-xl border border-line bg-white shadow-xs">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-2.5 text-[12px] font-semibold text-ink">
        <Lock size={13} className="text-primary" /> Role permissions (spec §17) · you are <span className="text-primary">{role}</span> →{' '}
        {me === 'None' ? 'no access' : me}
      </summary>
      <div className="scroll-thin overflow-x-auto border-t border-line">
        <table className="w-full">
          <thead className="bg-slate-50">
            <tr>
              <th className={TH}>Module</th>
              {cols.map((c) => (
                <th key={c} className={cn(TH, me === c && 'text-primary')}>
                  {c === 'CRM' ? 'CRM Executive' : c === 'Admin' ? 'Admin' : `${c}${c === 'Franchise' ? '' : ' Executive'}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((m) => (
              <tr key={m} className={TR}>
                <td className={cn(TD, 'font-medium')}>{m}</td>
                {cols.map((c) => (
                  <td key={c} className={cn(TD, me === c && 'bg-primary-soft font-semibold text-primary')}>
                    {ROLE_TABLE[m][c]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="px-4 py-2 text-[11px] text-muted">
          CRM and Operations executives share the "Operations Team" role in this build; action rights also follow Governance › Roles &
          Permissions.
        </p>
      </div>
    </details>
  )
}

export function NoAccess({ module }: { module: OpsModule }) {
  return (
    <div className="rounded-xl border border-line bg-white p-10 text-center">
      <Lock className="mx-auto text-slate-400" size={28} />
      <h2 className="mt-3 text-[16px] font-semibold text-ink">No access to {module}</h2>
      <p className="mx-auto mt-1 max-w-md text-[12.5px] text-muted">
        Your role has no default access to this module (spec §17). Ask an Admin to grant explicit permission.
      </p>
      <div className="mx-auto mt-5 max-w-3xl text-left">
        <RoleTableCard modules={[module]} />
      </div>
    </div>
  )
}

export function Note({ tone = 'blue', children }: { tone?: 'blue' | 'amber' | 'red' | 'green'; children: ReactNode }) {
  const c = {
    blue: 'border-blue-200 bg-blue-50/60 text-blue-900',
    amber: 'border-amber-200 bg-amber-50/70 text-amber-900',
    red: 'border-red-200 bg-red-50/70 text-red-900',
    green: 'border-emerald-200 bg-emerald-50/70 text-emerald-900',
  }[tone]
  return <div className={cn('rounded-lg border px-3 py-2 text-[12px] leading-relaxed', c)}>{children}</div>
}

export function Tabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T
  onChange: (v: T) => void
  tabs: { id: T; label: ReactNode }[]
}) {
  return (
    <div className="scroll-thin flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => onChange(t.id)}
          className={cn(
            '-mb-px border-b-2 px-3.5 py-2 text-[12.5px] font-semibold whitespace-nowrap',
            value === t.id ? 'border-primary text-primary' : 'border-transparent text-muted hover:text-ink',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
