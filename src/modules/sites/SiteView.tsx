// Master Data › Site master (view-only, 09.12): the compact site summary under the page header and the grouped
// "Site & ATM details" tab. One way to show each kind of value: IDs copyable, statuses as badges, empty values as a
// muted "Not set". Franchise details are not shown on a site: they live in Franchise master data. Edits live in their own modules (Projects, Site installation, Legal, Finance); nothing here saves.
import type { ReactNode } from 'react'
import type { SiteMasterRow } from '@/data/projects'
import { useSiteMaster } from './masterdata/sites/siteData'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge, Card } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { LifecycleStatus } from './Lifecycle'
import { Progress, Status, dDate, dTime } from './lib'
import { Panel } from '@/ds/Panel'

type Doc = Record<string, any>

/** The one handover wording used on every tab: Not started → Pending → Awaiting takeover → Handed over. */
export function handoverLabel(ho?: Doc | null): string {
  if (!ho) return 'Not started'
  if (ho.status === 'Completed') return 'Handed over'
  return ho.operationsExecutive ? 'Awaiting takeover' : 'Pending'
}
export function HandoverStatus({ ho }: { ho?: Doc | null }) {
  const l = handoverLabel(ho)
  return <StatusBadge value={l} />
}

/** The one "no value yet" look on this page. */
export const NotSet = () => <span className="text-muted italic">Not set</span>
const v = (x?: string | number | null) => (x === undefined || x === null || x === '' ? <NotSet /> : <>{x}</>)

function CopyId({ value, label }: { value?: string; label: string }) {
  const toast = useToast()
  if (!value) return <NotSet />
  return (
    <span className="inline-flex items-start gap-1.5">
      <span className="font-medium tabular-nums text-ink">{value}</span>
      <button
        type="button"
        className="rounded p-0.5 text-muted hover:bg-brand-50 hover:text-brand-700 print:hidden"
        aria-label={`Copy ${label}`}
        title={`Copy ${label}`}
        onClick={() => void navigator.clipboard?.writeText(value).then(() => toast.success(`${label} copied`))}
      >
        <Icon name="copy" size={13} />
      </button>
    </span>
  )
}

/** Label / value rows inside a card: two columns on wide screens, one on narrow. */
function Rows({ items }: { items: ({ label: string; value: ReactNode; wide?: boolean } | false | null)[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 p-4 sm:grid-cols-2">
      {items.filter(Boolean).map((it) => {
        const x = it as { label: string; value: ReactNode; wide?: boolean }
        return (
          <div key={x.label} className={x.wide ? 'sm:col-span-2' : undefined}>
            <dt className="text-caption font-medium tracking-wide text-muted uppercase">{x.label}</dt>
            <dd className="mt-0.5 text-body text-ink">{x.value}</dd>
          </div>
        )
      })}
    </dl>
  )
}

const live = (state?: string, date?: string) =>
  state === 'Live' ? (
    <span>
      <Badge tone="success">Live</Badge> <span className="text-muted tabular-nums">{dDate(date)}</span>
    </span>
  ) : state ? (
    <Status s={state} />
  ) : (
    <NotSet />
  )

/** Compact summary under the page header (replaces the facts card + banner on the view-only page). */
export function SiteSummary({ row }: { row: SiteMasterRow }) {
  const s = row.site as SiteMasterRow['site'] & Doc
  const place = [s.district, s.state].filter(Boolean).join(', ')
  const model = [s.projectType, s.plan, s.siteType, s.machineType].filter(Boolean).join(' · ')
  return (
    <Card className="mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3">
        <div className="min-w-40">
          <div className="text-caption font-medium tracking-wide text-muted uppercase">ATM ID</div>
          <CopyId value={s.atmId} label="ATM ID" />
          {!s.atmId ? <div className="text-caption text-muted">Entered at Tech live</div> : null}
        </div>
        <div className="min-w-48">
          <div className="text-caption font-medium tracking-wide text-muted uppercase">Project ID</div>
          <CopyId value={s.projectId || row.p.id} label="Project ID" />
        </div>
        <div className="min-w-40">
          <div className="text-caption font-medium tracking-wide text-muted uppercase">Location</div>
          <div className="text-body text-ink">{place || <NotSet />}</div>
        </div>
        <div className="min-w-56 flex-1">
          <div className="text-caption font-medium tracking-wide text-muted uppercase">Model</div>
          <div className="truncate text-body text-ink" title={model}>
            {model || <NotSet />}
          </div>
        </div>
        <div className="w-48">
          <div className="text-caption font-medium tracking-wide text-muted uppercase">Project completion</div>
          <Progress pct={row.pct} className="mt-1" />
        </div>
      </div>
    </Card>
  )
}

function Person({ role, name, lines }: { role: string; name?: string; lines: (string | undefined | false)[] }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-line p-3">
      <span
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-label font-semibold text-brand-700"
        aria-hidden="true"
      >
        {name
          ? name
              .split(/\s+/)
              .map((w) => w[0])
              .slice(0, 2)
              .join('')
              .toUpperCase()
          : '—'}
      </span>
      <div className="min-w-0">
        <div className="text-caption font-medium tracking-wide text-muted uppercase">{role}</div>
        <div className="text-body font-medium text-ink">{name || <NotSet />}</div>
        {lines.filter(Boolean).map((l) => (
          <div key={l as string} className="truncate text-label text-muted">
            {l}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Site & ATM details, view-only: Identity · Business model · Location · Operations · People · custom fields. */
export function SiteDetailsView({ row }: { row: SiteMasterRow }) {
  const s = row.site as SiteMasterRow['site'] & Doc
  const sm = useSiteMaster()
  const act = (row.install?.activation ?? {}) as Doc
  const ho = (s.handover ?? null) as Doc | null
  const cr = (s.cashRegister ?? null) as Doc | null
  const address = [s.address, s.district, s.state, s.pin].filter(Boolean).join(', ')
  const custom = sm.custom.map((c) => ({ label: c.label, value: sm.values[s.siteId]?.[c.key] })).filter((c) => c.value)

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel flush title="Identity" icon="tag">
          <Rows
            items={[
              { label: 'Site ID', value: <CopyId value={s.siteId} label="Site ID" /> },
              { label: 'ATM ID', value: <CopyId value={s.atmId} label="ATM ID" /> },
              {
                label: 'ATM mapped',
                value: s.atmMappedAt ? `${dTime(s.atmMappedAt)}${s.atmMappedBy ? ` · ${s.atmMappedBy}` : ''}` : <NotSet />,
              },
              { label: 'Project ID', value: <CopyId value={s.projectId || row.p.id} label="Project ID" /> },
              { label: 'LOI number', value: v(row.p.loiNumber) },
              { label: 'Model No.', value: v(s.modelNo) },
            ]}
          />
        </Panel>

        <Panel flush title="Business model" icon="briefcase">
          <Rows
            items={[
              { label: 'Project type', value: v(s.projectType) },
              { label: 'Plan', value: v(s.plan) },
              // the registration form asks no funding model: FFM is a default until Finance changes it (funding change)
              {
                label: 'Funding model',
                value: s.siteTypeDefaulted ? (
                  <span>
                    {String(s.siteType)} <span className="text-caption text-muted">(default — not chosen at registration)</span>
                  </span>
                ) : (
                  v(s.siteType)
                ),
              },
              { label: 'Shop format', value: v(s.shopFormat) },
              { label: 'Machine type', value: v(s.machineType) },
              { label: 'Site category', value: v(row.p.siteCategory) },
              {
                label: 'Project start → target',
                value: row.p.targetDate ? `${dDate(row.p.startDate) || '—'} → ${dDate(row.p.targetDate)}` : <NotSet />,
              },
            ]}
          />
        </Panel>

        <Panel
          flush
          title="Location"
          icon="mapPin"
          action={
            address ? (
              <a
                className="inline-flex items-center gap-1 text-label font-medium text-brand-700 hover:underline print:hidden"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                Open in Maps <Icon name="externalLink" size={12} />
              </a>
            ) : undefined
          }
        >
          <Rows
            items={[
              { label: 'Site name', value: v(s.location), wide: true },
              { label: 'Address', value: v(s.address), wide: true },
              { label: 'District', value: v(s.district) },
              { label: 'State', value: v(s.state) },
              { label: 'PIN code', value: v(s.pin) },
            ]}
          />
        </Panel>

        <Panel flush title="Operations" icon="atm">
          <Rows
            items={[
              { label: 'Overall status', value: <LifecycleStatus s={s.lifecycleStatus} /> },
              { label: 'Operational', value: s.operational ? <Badge tone="success">Yes</Badge> : <Badge>Not yet</Badge> },
              { label: 'Installation', value: <Status s={s.installation} /> },
              {
                label: 'Monthly transactions',
                value: <span className="tabular-nums">{(s.monthlyTxns ?? 0).toLocaleString('en-IN')}</span>,
              },
              { label: 'Tech live', value: live(act.techLive, act.techLiveDate) },
              { label: 'Cash live', value: live(act.cashLive, act.cashLiveDate) },
              {
                label: 'Cash loading register',
                value: cr ? (
                  <span>
                    <Badge tone="success">Mapped</Badge> <span className="text-muted tabular-nums">{dDate(cr.mappedAt ?? cr.at)}</span>
                  </span>
                ) : (
                  <NotSet />
                ),
              },
              { label: 'Handover to Operations', value: <HandoverStatus ho={ho} /> },
            ]}
          />
        </Panel>
      </div>

      <Panel flush title="People on this site" icon="users">
        <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <Person role="Project executive" name={row.p.executive} lines={[row.p.executiveId]} />
          <Person
            role="Engineer"
            name={s.engineer?.name}
            lines={[s.engineer?.type, s.engineer?.mobile, s.engineer?.assignedOn && `Since ${dDate(s.engineer.assignedOn)}`]}
          />
          <Person role="Manager / RM" name={s.manager?.name} lines={[s.manager?.empCode, s.manager?.mobile, s.manager?.email]} />
          <Person
            role="Operations executive"
            name={ho?.operationsExecutive}
            lines={[ho?.operationsExecutiveId, ho?.takenOverAt && `Took over ${dDate(ho.takenOverAt)}`]}
          />
        </div>
      </Panel>

      {custom.length ? (
        <Panel flush title="Additional fields" icon="list">
          <Rows items={custom.map((c) => ({ label: c.label, value: c.value }))} />
        </Panel>
      ) : null}

      <p className="px-1 text-label text-muted">
        View only. Site details change in Projects, installation in Site installation, documents in Legal &amp; Compliance and accounts in
        Finance; every change shows in the Full report history.
      </p>
    </div>
  )
}
