// Site record › Installation: the site's installation workflow at a glance, with a link into the
// installation record (current screen) or a start button for CRM roles.
import { useMemo } from 'react'
import {
  STAGES,
  currentStage,
  installCompletion,
  canInstall,
  useInstallAccess,
  stageState,
  useSiteInstallations,
  type InstallRecord,
} from '@/data/siteInstallation'
import type { SiteMasterRow } from '@/data/projects'
import { DataTable, EmptyState, LinkButton } from '@/ds/ui'
import { Progress, Status, dDate, dTime, enc, withReport } from './lib'
import { pendingReviewCount, rejectedPhotoCount } from './projects/metrics'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'

/** Photos still on the record (not deleted / replaced) — "All reviewed" with none uploaded read as done. */
const liveCount = (r: InstallRecord) => r.photos.filter((p) => !p.deleted && !p.replacedById).length

/** Client 11.12.2026 asset list, in their order: [label, installation checklist stage, item key, brands named]. */
const ASSETS: [string, 'equipment' | 'readiness', string, string][] = [
  ['ATM machine', 'equipment', 'atm_installed', 'NCR / Perto / CRM'],
  ['V-SAT / Router', 'equipment', 'vsat', 'Tata / Hughes'],
  ['UPS', 'equipment', 'ups', 'Prostar / Servo'],
  ['Battery', 'equipment', 'battery', 'Exide'],
  ['Isolation transformer', 'equipment', 'it', ''],
  ['Stabilizer', 'equipment', 'stabilizer', ''],
  ['Battery cage', 'equipment', 'battery_cage', ''],
  ['Camera', 'equipment', 'camera', ''],
  ['DVR', 'equipment', 'dvr', ''],
  ['Signage board', 'readiness', 'signage_board', ''],
  ['Lollypop', 'readiness', 'lollypop', ''],
  ["Hitachi's branding", 'readiness', 'hitachi_branding', ''],
]

/** Assets: one row per asset — brand (vendor / company entered on the installation), status, delivery and installation dates. */
export function AssetsTable({ install }: { install?: InstallRecord }) {
  type Row = { name: string; brand: string; status: string; delivered?: string; installed?: string }
  const rows: Row[] = ASSETS.map(([name, stage, key, brands]) => {
    const e = install?.[stage]?.[key]
    const brand =
      key === 'vsat'
        ? install?.equipment?.vsat_company?.value
        : key === 'atm_installed'
          ? (install?.equipment?.atm_type?.value ?? e?.vendor)
          : e?.vendor
    return {
      name: brands ? `${name} (${brands})` : name,
      brand: brand && brand !== 'N/A' ? brand : '',
      status: e?.status ?? 'Pending',
      delivered: e?.deliveryDate,
      installed: e?.installDate,
    }
  })
  return (
    <Panel
      flush
      title="Assets"
      icon="truck"
      description={install ? `From installation ${install.id}` : 'Installation not started yet — every asset is pending'}
    >
      <DataTable
        rows={rows}
        rowKey={(r: Row) => r.name}
        minWidth={720}
        columns={[
          { key: 'n', header: '#', className: 'w-8 text-muted tabular-nums', cell: (r: Row) => rows.indexOf(r) + 1 },
          { key: 'name', header: 'Asset (brand)', cell: (r: Row) => <span className="font-medium">{r.name}</span> },
          { key: 'brand', header: 'Brand installed', cell: (r: Row) => r.brand || <span className="text-muted">—</span> },
          { key: 'status', header: 'Status', cell: (r: Row) => <Status s={r.status} /> },
          {
            key: 'del',
            header: 'Delivery date',
            className: 'whitespace-nowrap',
            cell: (r: Row) => (r.delivered ? dDate(r.delivered) : <span className="text-muted">—</span>),
          },
          {
            key: 'inst',
            header: 'Installation date',
            className: 'whitespace-nowrap',
            cell: (r: Row) => (r.installed ? dDate(r.installed) : <span className="text-muted">—</span>),
          },
        ]}
      />
    </Panel>
  )
}

export function InstallationTab({ row, isReport }: { row: SiteMasterRow; isReport: boolean }) {
  const inst = useSiteInstallations()
  useInstallAccess()
  const records = useMemo(
    () => inst.records.filter((r) => r.siteId === row.site.siteId).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    [inst.records, row.site.siteId],
  )
  const r = row.install
  const mayStart = !isReport && canInstall('Start')

  if (!r)
    return (
      <Panel flush title="Site installation" icon="wrench">
        <EmptyState
          icon="wrench"
          title="Installation not started"
          description={`Site setup step: ${row.site.steps.siteSetup?.status ?? 'Not Started'}. The seven-stage installation workflow starts here and is shared with the franchise mobile app.`}
          action={
            mayStart ? (
              <LinkButton to={`/projects/installation/new?site=${enc(row.site.siteId)}`} size="sm" icon="plus">
                Start installation
              </LinkButton>
            ) : null
          }
        />
      </Panel>
    )

  const c = installCompletion(r)
  const pr = pendingReviewCount(r)
  const rj = rejectedPhotoCount(r)
  return (
    <div className="space-y-4">
      <Panel
        flush
        title={`Installation ${r.id}`}
        icon="wrench"
        action={
          <LinkButton variant="brand-outline" to={withReport(`/projects/installation/${enc(r.id)}`, isReport)} size="sm" icon="eye">
            Open installation
          </LinkButton>
        }
      >
        <Facts
          items={[
            { label: 'Workflow status', value: <Status s={r.status} /> },
            { label: 'Admin approval', value: <Status s={r.approval} /> },
            { label: 'Current stage', value: `${currentStage(r).n}. ${currentStage(r).label}` },
            { label: 'Completion', value: <Progress pct={c.pct} className="w-36" /> },
            { label: 'Project executive', value: r.executive },
            { label: 'CRM executive', value: r.crmExecutive },
            { label: 'Started', value: dTime(r.startedAt) },
            { label: 'Target date', value: dDate(r.targetDate) },
            {
              label: 'Photos',
              value: pr || rj ? `${pr} to review · ${rj} rejected` : liveCount(r) ? `All ${liveCount(r)} reviewed` : 'No photos yet',
            },
            { label: 'Locked', value: r.locked ? 'Yes, approved data is locked' : 'No' },
            r.approvedAt ? { label: 'Approved', value: `${dTime(r.approvedAt)} by ${r.approvedBy ?? '—'}` } : null,
            r.adminRemarks ? { label: 'Admin remarks', value: r.adminRemarks, wide: true } : null,
          ]}
        />
        <div className="border-t border-line px-4 py-3">
          <ol className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {STAGES.map((s) => {
              const st = stageState(r, s.key)
              return (
                <li key={s.key} className="rounded-lg border border-line px-2.5 py-2">
                  <p className="text-caption text-muted">Stage {s.n}</p>
                  <p className="truncate text-body font-medium text-ink" title={s.label}>
                    {s.short}
                  </p>
                  <span className="mt-1 inline-block">
                    <Status s={st === 'Correction' ? 'Correction Requested' : st} />
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      </Panel>
      {records.length > 1 ? (
        <Panel flush title="All installation records for this site" icon="history">
          <DataTable
            rows={records}
            rowKey={(x: InstallRecord) => x.id}
            minWidth={720}
            columns={[
              {
                key: 'id',
                header: 'Installation',
                cell: (x: InstallRecord) => (
                  <LinkButton to={withReport(`/projects/installation/${enc(x.id)}`, isReport)} size="sm" variant="brand-outline" icon="eye">
                    {x.id}
                  </LinkButton>
                ),
              },
              { key: 'st', header: 'Status', cell: (x: InstallRecord) => <Status s={x.status} /> },
              { key: 'ap', header: 'Approval', cell: (x: InstallRecord) => <Status s={x.approval} /> },
              { key: 'start', header: 'Started', cell: (x: InstallRecord) => dDate(x.startedAt) },
              { key: 'upd', header: 'Updated', cell: (x: InstallRecord) => dDate(x.updatedAt) },
            ]}
          />
        </Panel>
      ) : null}
    </div>
  )
}
