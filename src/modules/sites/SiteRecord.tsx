// One page per ATM site. Brings together the current Site Profile (Master Data, 11 tabs), the project record
// (Project Site Register) and its activity / task history. Reached from Sites (/projects/site-master/:siteId) and
// from Projects (/projects/active/:projectId, /projects/archived/:projectId); the path keeps the route rules of
// lib/rbac (Master Data stays hidden from roles without Master Data access: they see only the project tabs).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { getSiteById, loadSite, projectStatusOf, useSites } from '@/data/network'
import { refreshProject } from '@/data/projects'
import { apiEnabled } from '@/lib/api'
import { isNetworkCrm } from '@/lib/auth'
import { can, currentRole, masterAccess, usePerms, useRole } from '@/lib/rbac'
import { useReportMode } from '@/lib/useReportMode'
import { canEditTab, visibleTabs } from './masterdata/sites/siteData'
import { useSiteMasterData } from './projects/metrics'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Badge, Button, Card, EmptyState, LinkButton, Loading, PageHeader } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { Progress, Status, Val, enc, useSitesReady, withReport } from './lib'
import { DetailsTab } from './TabDetails'
import { ProjectTab } from './TabProject'
import { ProgressTab } from './TabProgress'
import { AssetsTable, InstallationTab } from './TabInstallation'
import { TisTab } from './TabTis'
import { PeopleTab } from './TabPeople'
import { ActivityTab } from './TabActivity'
import { ReportTab } from './TabReport'
import { HandoverStatus, SiteDetailsView, SiteSummary } from './SiteView'
import { LifecycleStatus } from './Lifecycle'
import { Facts } from '@/ds/Facts'

type TabKey = 'report' | 'details' | 'project' | 'progress' | 'installation' | 'tis' | 'people' | 'activity' | 'assets' | 'live' | 'history'

export default function SiteRecord({ entry }: { entry: 'sites' | 'projects' }) {
  const params = useParams()
  const key = params.siteId ?? params.projectId ?? ''
  const role = useRole()
  usePerms()
  const access = masterAccess(role)
  const toast = useToast()
  const state = useSites()
  const sitesLoading = useSitesReady()
  const { rows } = useSiteMasterData()
  const row = useMemo(() => rows.find((r) => r.site.siteId === key) ?? rows.find((r) => r.p.id === key), [rows, key])
  const site = row?.site ?? getSiteById(state, key)
  const siteId = site?.siteId

  // API mode: the full site record incl. histories (GET /sites/:siteId) for roles with Master Data access,
  // and the project overlay with ownership history and events (GET /projects/:siteId).
  // `fetchedKey` is the id whose load last finished, so a new id shows Loading (not "not found") until its load ends.
  const needFetch = apiEnabled && entry === 'sites' && access !== 'none' && !!key
  const [fetchedKey, setFetchedKey] = useState<string | null>(null)
  const fetching = needFetch && fetchedKey !== key
  useEffect(() => {
    if (!needFetch) return
    let alive = true
    loadSite(key)
      .catch((e: Error) => alive && toast.error(e.message || 'Could not load the site.'))
      .finally(() => alive && setFetchedKey(key))
    return () => {
      alive = false
    }
  }, [key, needFetch]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!siteId) return
    refreshProject(siteId).catch(() => undefined)
    if (apiEnabled && entry === 'projects' && access !== 'none') loadSite(siteId).catch(() => undefined)
  }, [siteId, entry, access])

  const { isReport } = useReportMode()
  const crumbs =
    entry === 'sites'
      ? [{ label: 'Site master', to: withReport('/projects/site-master', isReport) }]
      : [{ label: 'Projects', to: withReport('/projects/active', isReport) }]

  if (!site || !row) {
    if (fetching || (sitesLoading && !state.sites.length)) return <Loading label="Loading the site…" />
    return (
      <div>
        <PageHeader title={key} breadcrumbs={crumbs} />
        <Card>
          <EmptyState
            icon="search"
            title="Site not found"
            description={`No site or project matches ${key}.`}
            action={
              <LinkButton to={crumbs[0].to} variant="secondary" size="sm">
                Back to {crumbs[0].label.toLowerCase()}
              </LinkButton>
            }
          />
        </Card>
      </div>
    )
  }
  return <RecordView key={site.siteId} entry={entry} crumbs={crumbs} row={row} />
}

function RecordView({
  entry,
  crumbs,
  row,
}: {
  entry: 'sites' | 'projects'
  crumbs: { label: string; to: string }[]
  row: NonNullable<ReturnType<typeof useSiteMasterData>['rows'][number]>
}) {
  const role = useRole()
  const access = masterAccess(role)
  const { isReport } = useReportMode()
  const [sp, setSp] = useSearchParams()
  const site = row.site
  const master = access !== 'none'
  const vis = visibleTabs(access)
  const net = isNetworkCrm()
  // Master Data › Site master is view-only (status of every step, no edits); the same page opened from Projects keeps the actions.
  const readOnly = entry === 'sites'
  const edit = (t: Parameters<typeof canEditTab>[1]) => !readOnly && !isReport && canEditTab(access, t)

  const tabs = useMemo(() => {
    const list: { value: TabKey; label: string }[] = []
    // SMF / MF / franchise: the site's own data; the other tabs read Dexter's registers
    if (net) {
      list.push({ value: 'details', label: 'Site details' }, { value: 'tis', label: 'TIS' }, { value: 'people', label: 'Engineer details' })
      return list
    }
    // Client 10.12.2026, Master Data › Site master: Full Report | Site Details (site & ATM details + project) | TIS | Assets |
    // Installation | Live Status | Engineer Details | Audit History. Step status folds into the Full report.
    if (readOnly && apiEnabled) {
      list.push({ value: 'report', label: 'Full report' })
      if (vis.includes('basic')) list.push({ value: 'details', label: 'Site details' })
      if (vis.includes('tis')) list.push({ value: 'tis', label: 'TIS' })
      // client 11.12.2026: Assets and Installation merged; the installation workflow panel shows in the Full report
      list.push({ value: 'assets', label: 'Assets & installation' })
      list.push({ value: 'live', label: 'Live status' })
      if (vis.includes('engineer') || vis.includes('manager')) list.push({ value: 'people', label: 'Engineer details' })
      list.push({ value: 'history', label: 'Audit history' })
      return list
    }
    // 09.12: Master Data opens on the full report (every module and the whole status history, read-only).
    if (readOnly && apiEnabled) list.push({ value: 'report', label: 'Full report' })
    if (vis.includes('basic')) list.push({ value: 'details', label: 'Site & ATM details' })
    if (vis.includes('progress')) list.push({ value: 'progress', label: 'Step status' })
    list.push({ value: 'installation', label: 'Installation' })
    list.push({ value: 'project', label: 'Project' })
    // Client 07.12: the site record holds site data and step status only — settlement / payout accounts live in
    // Finance › Settlement account / Payout account, legal documents in Legal & Compliance.
    if (vis.includes('tis')) list.push({ value: 'tis', label: 'TIS' })
    if (vis.includes('engineer') || vis.includes('manager')) list.push({ value: 'people', label: 'Engineer and manager' })
    // The Full report's status history covers every module, so Master Data has no separate History tab.
    if (!(readOnly && apiEnabled)) list.push({ value: 'activity', label: 'History' })
    return list
  }, [vis, readOnly, net])
  const fallback: TabKey = net ? 'details' : entry === 'projects' || !master ? 'project' : readOnly && apiEnabled ? 'report' : 'details'
  // old Master Data links: Project and Step status now live in Site details and the Full report
  const rawAsked = sp.get('tab') as TabKey | null
  const asked: TabKey | null =
    readOnly && apiEnabled && rawAsked === 'installation'
      ? 'assets'
      : readOnly && apiEnabled && rawAsked === 'project'
        ? 'details'
        : readOnly && apiEnabled && (rawAsked === 'progress' || rawAsked === 'activity')
          ? rawAsked === 'activity'
            ? 'history'
            : 'report'
          : rawAsked
  const tab: TabKey = asked && tabs.some((t) => t.value === asked) ? asked : fallback
  const setParam = useCallback(
    (next: Record<string, string | null>) =>
      setSp(
        (prev) => {
          const n = new URLSearchParams(prev)
          Object.entries(next).forEach(([k, v]) => (v ? n.set(k, v) : n.delete(k)))
          return n
        },
        { replace: true },
      ),
    [setSp],
  )
  const clearEdit = useCallback(() => setParam({ edit: null }), [setParam])

  const canEditProject = !readOnly && can('Edit') && !isReport
  const canClose = !readOnly && !isReport && (can('Close') || currentRole() === 'Super Admin' || currentRole() === 'Admin')
  const status = projectStatusOf(site)

  return (
    <div data-crisp-page className={`pb-6 ${CRISP_SCOPE}`}>
      <PageHeader
        title={site.siteId}
        breadcrumbs={crumbs}
        meta={
          <>
            {readOnly ? (
              <>
                {/* The site's overall status (Completed = project done); the handover shows beside it until Operations takes over. */}
                <LifecycleStatus s={(site as typeof site & { lifecycleStatus?: string }).lifecycleStatus} />
                {(site as typeof site & { lifecycleStatus?: string }).lifecycleStatus === 'Completed' ? (
                  <HandoverStatus ho={(site as typeof site & { handover?: Record<string, unknown> }).handover} />
                ) : null}
                <Badge tone="info">View only</Badge>
              </>
            ) : (
              <Status s={row.lifecycle} dot />
            )}
            {!readOnly && master && status !== row.lifecycle ? <StatusBadge value={status} /> : null}
          </>
        }
        actions={
          net ? null : (
            <>
              <Button
                variant="brand-outline"
                size="sm"
                icon="history"
                onClick={() => setParam({ tab: readOnly && apiEnabled ? null : 'activity', view: null, edit: null })}
              >
                History
              </Button>
              {row.install ? (
                <LinkButton
                  to={withReport(`/projects/installation/${enc(row.install.id)}`, isReport || readOnly)}
                  variant="brand-outline"
                  size="sm"
                  icon="wrench"
                >
                  Installation
                </LinkButton>
              ) : null}
            </>
          )
        }
      />

      {readOnly ? (
        <SiteSummary row={row} />
      ) : (
        <>
          <Card className="mb-4">
            <Facts
              cols={6}
              items={[
                // Site master shows the site and its ATM only (client 07.12); the franchise is one link, its hierarchy lives in Franchise master data.
                { label: 'ATM ID', value: <span className="tabular-nums">{site.atmId || 'Pending (Tech live)'}</span> },
                { label: 'Machine type', value: <Val v={site.machineType} /> },
                { label: 'Project type / plan', value: <Val v={[site.projectType, site.plan].filter(Boolean).join(' · ')} /> },
                // funding model (FFM default until Finance changes it — the registration asks none) + registration shop format
                {
                  label: 'Funding model',
                  value: (
                    <Val
                      v={
                        site.siteType
                          ? `${site.siteType}${(site as { siteTypeDefaulted?: boolean }).siteTypeDefaulted ? ' (default)' : ''}`
                          : ''
                      }
                    />
                  ),
                },
                { label: 'Shop format', value: <Val v={(site as { shopFormat?: string }).shopFormat} /> },
                { label: 'Location', value: [site.location, site.district, site.state].filter(Boolean).join(', ') || '—' },
                { label: 'Address', value: [site.address, site.pin ? `PIN ${site.pin}` : ''].filter(Boolean).join(' · ') || '—' },
                { label: 'Installation', value: <Status s={site.installation} /> },
                { label: 'Project ID', value: <Val v={site.projectId || row.p.id} /> },
                {
                  label: 'Franchise',
                  value: (
                    <Link to={withReport(`/franchise/master-data/${enc(site.frId)}`, isReport)} className="text-brand-700 hover:underline">
                      <Val v={row.fr?.name || site.frId} />
                    </Link>
                  ),
                },
                { label: 'Overall completion', value: <Progress pct={row.pct} className="max-w-40" /> },
              ]}
            />
          </Card>
        </>
      )}

      <Tabs chips tabs={tabs} value={tab} onChange={(v: string) => setParam({ tab: v === fallback ? null : v, view: null, edit: null })} />

      <div role="tabpanel">
        {tab === 'details' && readOnly ? (
          <div className="space-y-4">
            <SiteDetailsView row={row} />
            {apiEnabled && !net ? (
              <ProjectTab
                siteView
                row={row}
                canEdit={canEditProject}
                canClose={canClose}
                editOnOpen={sp.get('edit') === '1'}
                onEditHandled={clearEdit}
              />
            ) : null}
          </div>
        ) : null}
        {tab === 'details' && !readOnly ? (
          <DetailsTab
            site={site}
            editBasic={edit('basic')}
            editCustom={edit('custom')}
            showCustom={vis.includes('custom')}
            readOnly={readOnly}
          />
        ) : null}
        {tab === 'report' ? (
          <div className="space-y-4">
            <ReportTab siteId={site.siteId} />
            {readOnly && apiEnabled ? <InstallationTab row={row} isReport /> : null}
          </div>
        ) : null}
        {tab === 'assets' ? (
          <div className="space-y-4">
            <ReportTab siteId={site.siteId} part="assets" />
            <AssetsTable install={row.install ?? undefined} />
          </div>
        ) : null}
        {tab === 'live' ? <ReportTab siteId={site.siteId} part="live" /> : null}
        {tab === 'history' ? <ReportTab siteId={site.siteId} part="history" /> : null}
        {tab === 'project' ? (
          <ProjectTab
            siteView={readOnly}
            row={row}
            canEdit={canEditProject}
            canClose={canClose}
            editOnOpen={sp.get('edit') === '1'}
            onEditHandled={clearEdit}
          />
        ) : null}
        {tab === 'progress' ? <ProgressTab site={site} edit={edit('progress')} readOnly={readOnly} /> : null}
        {tab === 'installation' ? <InstallationTab row={row} isReport={isReport || readOnly} /> : null}
        {tab === 'tis' ? <TisTab site={site} edit={edit('tis')} install={row.install ?? undefined} /> : null}
        {tab === 'people' ? <PeopleTab site={site} edit={edit('engineer')} /> : null}
        {tab === 'activity' ? (
          <ActivityTab
            site={site}
            master={master}
            view={sp.get('view') ?? 'activity'}
            onView={(v) => setParam({ view: v === 'activity' ? null : v })}
          />
        ) : null}
      </div>
    </div>
  )
}

/** Old project history links (/projects/{active|archived}/:id/audit) open the History tab of the site page. */
export function ProjectAuditRedirect() {
  const { projectId = '' } = useParams()
  const { pathname } = useLocation()
  const base = pathname.replace(/\/audit\/?$/, '')
  return <Navigate to={`${base}?tab=activity`} replace state={{ projectId }} />
}
