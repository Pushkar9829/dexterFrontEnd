// One page per ATM site. Brings together the current Site Profile (Master Data, 11 tabs), the project record
// (Project Site Register) and its activity / task history. Reached from Sites (/master-data/sites/:siteId) and
// from Projects (/projects/active/:projectId, /projects/archived/:projectId); the path keeps the route rules of
// lib/rbac (Master Data stays hidden from roles without Master Data access: they see only the project tabs).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { getSiteById, loadSite, projectStatusOf, useNetwork, useSites } from '@/data/network'
import { refreshProject } from '@/data/projects'
import { apiEnabled } from '@/lib/api'
import { can, currentRole, masterAccess, usePerms, useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { canEditTab, hierarchyOf, visibleTabs } from '@/pages/masterdata/sites/siteData'
import { useSiteMasterData } from '@/pages/projects/metrics'
import { Badge, Button, Card, EmptyState, LinkButton, Loading, PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { Facts, Progress, Status, Val, enc, useSitesReady, withReport } from './lib'
import { DetailsTab } from './TabDetails'
import { ProjectTab } from './TabProject'
import { ProgressTab } from './TabProgress'
import { InstallationTab } from './TabInstallation'
import { AccountTab } from './TabAccount'
import { LegalTab } from './TabLegal'
import { TisTab } from './TabTis'
import { PeopleTab } from './TabPeople'
import { ActivityTab } from './TabActivity'

type TabKey = 'details' | 'project' | 'progress' | 'installation' | 'account' | 'legal' | 'tis' | 'people' | 'activity'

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
  const crumbs = entry === 'sites' ? [{ label: 'Site master', to: withReport('/master-data/sites', isReport) }] : [{ label: 'Projects', to: withReport('/projects/active', isReport) }]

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
            action={<LinkButton to={crumbs[0].to} variant="secondary" size="sm">Back to {crumbs[0].label.toLowerCase()}</LinkButton>}
          />
        </Card>
      </div>
    )
  }
  return <RecordView key={site.siteId} entry={entry} crumbs={crumbs} row={row} />
}

function RecordView({ entry, crumbs, row }: { entry: 'sites' | 'projects'; crumbs: { label: string; to: string }[]; row: NonNullable<ReturnType<typeof useSiteMasterData>['rows'][number]> }) {
  const role = useRole()
  const access = masterAccess(role)
  const { isReport } = useReportMode()
  const network = useNetwork()
  const [sp, setSp] = useSearchParams()
  const site = row.site
  const h = useMemo(() => hierarchyOf(network, site.frId), [network, site.frId])
  const node = network.nodes[site.frId]
  const master = access !== 'none'
  const vis = visibleTabs(access)
  const edit = (t: Parameters<typeof canEditTab>[1]) => !isReport && canEditTab(access, t)

  const tabs = useMemo(() => {
    const list: { value: TabKey; label: string }[] = []
    if (vis.includes('basic')) list.push({ value: 'details', label: 'Details' })
    list.push({ value: 'project', label: 'Project' })
    if (vis.includes('progress')) list.push({ value: 'progress', label: 'Progress' })
    list.push({ value: 'installation', label: 'Installation' })
    if (vis.includes('account') || vis.includes('payout')) list.push({ value: 'account', label: 'Account and payout' })
    if (vis.includes('legal')) list.push({ value: 'legal', label: 'Legal' })
    if (vis.includes('tis')) list.push({ value: 'tis', label: 'TIS' })
    if (vis.includes('engineer') || vis.includes('manager')) list.push({ value: 'people', label: 'Engineer and manager' })
    list.push({ value: 'activity', label: 'History' })
    return list
  }, [vis])
  const fallback: TabKey = entry === 'projects' || !master ? 'project' : 'details'
  const asked = sp.get('tab') as TabKey | null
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

  const canEditProject = can('Edit') && !isReport
  const canClose = !isReport && (can('Close') || currentRole() === 'Super Admin' || currentRole() === 'Admin')
  const status = projectStatusOf(site)

  return (
    <div className="pb-6">
      <PageHeader
        title={site.siteId}
        breadcrumbs={crumbs}
        meta={
          <>
            <Status s={row.lifecycle} dot />
            {master ? <Badge tone={status === 'Completed' ? 'success' : 'warning'}>{status}</Badge> : null}
          </>
        }
        actions={
          <>
            <Button variant="ghost" size="sm" icon="history" onClick={() => setParam({ tab: 'activity', view: null, edit: null })}>
              History
            </Button>
            {row.install ? (
              <LinkButton to={withReport(`/projects/installation/${enc(row.install.id)}`, isReport)} variant="secondary" size="sm" icon="wrench">
                Installation
              </LinkButton>
            ) : null}
          </>
        }
      />

      <Card className="mb-4">
        <Facts
          cols={6}
          items={[
            { label: 'Franchise', value: <Link to={withReport(`/franchise/network/${enc(site.frId)}`, isReport)} className="text-brand-700 hover:underline"><Val v={row.fr?.name} /></Link> },
            { label: 'FR ID', value: site.frId },
            { label: 'FR code', value: <Val v={node?.code} /> },
            { label: 'Parent group', value: <Val v={h.parentLabel} /> },
            master ? { label: 'Parent SMF', value: <Val v={h.smf} /> } : { label: 'Super master franchise', value: row.hier.smf || '—' },
            master ? { label: 'Parent MF', value: <Val v={h.mf} /> } : { label: 'Master franchise', value: row.hier.mf || '—' },
            master ? { label: 'Team leader', value: <Val v={h.tl} /> } : null,
            { label: 'ATM ID', value: <span className="tabular-nums">{site.atmId}</span> },
            { label: 'Project ID', value: <Val v={site.projectId || row.p.id} /> },
            { label: 'LOI number', value: row.p.loiNumber || 'LOI pending' },
            { label: 'Location', value: [site.location, site.district, site.state].filter(Boolean).join(', ') || '—' },
            !master ? { label: 'Address', value: [site.address, site.pin ? `PIN ${site.pin}` : ''].filter(Boolean).join(' · ') || '—' } : null,
            { label: 'Overall completion', value: <Progress pct={row.pct} className="max-w-40" /> },
          ]}
        />
      </Card>

      <Tabs tabs={tabs} value={tab} onChange={(v: string) => setParam({ tab: v === fallback ? null : v, view: null, edit: null })} />

      <div role="tabpanel">
        {tab === 'details' ? (
          <DetailsTab
            site={site}
            editBasic={edit('basic')}
            editInvestment={edit('investment')}
            editCustom={edit('custom')}
            showInvestment={vis.includes('investment')}
            showCustom={vis.includes('custom')}
          />
        ) : null}
        {tab === 'project' ? <ProjectTab row={row} canEdit={canEditProject} canClose={canClose} editOnOpen={sp.get('edit') === '1'} onEditHandled={clearEdit} /> : null}
        {tab === 'progress' ? <ProgressTab site={site} edit={edit('progress')} /> : null}
        {tab === 'installation' ? <InstallationTab row={row} isReport={isReport} /> : null}
        {tab === 'account' ? <AccountTab site={site} edit={edit('account')} /> : null}
        {tab === 'legal' ? <LegalTab site={site} edit={edit('legal')} /> : null}
        {tab === 'tis' ? <TisTab site={site} edit={edit('tis')} /> : null}
        {tab === 'people' ? <PeopleTab site={site} edit={edit('engineer')} /> : null}
        {tab === 'activity' ? <ActivityTab site={site} master={master} view={sp.get('view') ?? 'activity'} onView={(v) => setParam({ view: v === 'activity' ? null : v })} /> : null}
      </div>
    </div>
  )
}

/** Old project history links (/projects/{active|archived}/:id/audit[?tab=tasks]) open the History tab of the site page. */
export function ProjectAuditRedirect() {
  const { projectId = '' } = useParams()
  const { pathname, search } = useLocation()
  const tasks = new URLSearchParams(search).get('tab') === 'tasks'
  const base = pathname.replace(/\/audit\/?$/, '')
  return <Navigate to={`${base}?tab=activity${tasks ? '&view=tasks' : ''}`} replace state={{ projectId }} />
}
