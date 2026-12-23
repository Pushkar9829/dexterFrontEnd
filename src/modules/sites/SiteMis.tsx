import { useNavigate } from 'react-router-dom'
import { COMPLETION_STEPS, LEGAL_SEQUENCE, loadSites } from '@/data/network'
import { projectLoader, type SiteMasterRow } from '@/data/projects'
import { installLoader } from '@/data/siteInstallation'
import { can, usePerms } from '@/lib/rbac'
import { countOf, distinct } from '@/modules/reports/ReportAnalytics'
import { MisReport, addUp, at, count, money, onDay, percent, type MisColumn } from '@/modules/reports/MisReport'
import { Badge } from '@/ds/ui'
import { Progress, Status, enc, useSitesReady } from './lib'
import { useSiteMasterData } from './projects/metrics'

// MIS & Reports › Site master / projects (client 23.12.2026): every site with its project, franchise chain, each completion
// step, legal documents, installation, accounts and people. View only; a row opens the site's own record.

type Row = SiteMasterRow
/** Roles without Master Data access get only the site directory (IDs, franchise, model, place): everything else of the site
 *  is unknown to them and stays empty here, never "0" or "Pending". Project type and address are required on every site. */
const known = (r: Row) => !!(r.site.projectType || r.site.address)
/** A site without a project record gets default project details in the app; a report shows none of those. */
const hasProject = (r: Row) => !(r.p.createdBy === 'Master Data' && r.p.updatedBy === 'Master Data')
const created = (r: Row) => (hasProject(r) ? r.p.createdAt : ((r.site as { createdAt?: string }).createdAt ?? ''))
const pendingIn = (r: Row) => (known(r) ? r.pending.map((p) => p.cat) : [])
const late = (r: Row) => hasProject(r) && r.overdue
const stage = (r: Row) =>
  r.install?.activation.cashLive === 'Live'
    ? 'Cash live'
    : r.install?.activation.techLive === 'Live'
      ? 'Tech live · cash pending'
      : (r.install?.equipment.atm_installed?.status ?? 'Pending') !== 'Pending'
        ? 'Installation in progress'
        : 'Site preparation'
const short = (label: string) => label.split(' (')[0]!

/** The register's columns first, under their own names, then the rest of the site. */
const COLUMNS: MisColumn<Row>[] = [
  { header: 'Site ID', text: (r) => r.site.siteId },
  { header: 'Franchise', text: (r) => r.frName, wide: true },
  { header: 'Location', text: (r) => r.location, wide: true },
  { header: 'Model', text: (r) => r.model },
  { header: 'Executive', text: (r) => r.p.executive },
  { header: 'Status', text: (r) => r.lifecycle, cell: (r) => <Status s={r.lifecycle} dot /> },
  {
    header: 'Completion',
    text: (r) => (known(r) ? `${r.pct}%` : ''),
    cell: (r) =>
      !known(r) ? (
        '—'
      ) : (
        <span className="block w-28">
          <Progress pct={r.pct} />
        </span>
      ),
  },
  { header: 'Pending module', text: (r) => pendingIn(r).join(', '), wide: true },
  { header: 'Target', text: (r) => (hasProject(r) ? onDay(r.p.targetDate) : '') },
  {
    header: 'Overdue',
    text: (r) => (late(r) ? 'Yes' : hasProject(r) ? 'No' : ''),
    cell: (r) => (late(r) ? <Badge tone="danger">Overdue</Badge> : hasProject(r) ? 'No' : '—'),
  },
  { header: 'ATM ID', text: (r) => r.site.atmId },
  { header: 'Project ID', text: (r) => r.p.id },
  { header: 'LOI number', text: (r) => r.p.loiNumber },
  { header: 'Site name', text: (r) => r.p.siteName, wide: true },
  { header: 'Site category', text: (r) => r.p.siteCategory },
  { header: 'Site owner', text: (r) => r.p.siteOwner },
  { header: 'Project type', text: (r) => r.site.projectType },
  { header: 'Plan', text: (r) => r.site.plan },
  { header: 'Machine type', text: (r) => r.site.machineType },
  { header: 'Model no.', text: (r) => r.site.modelNo ?? '' },
  { header: 'Franchise ID', text: (r) => r.site.frId },
  { header: 'Master franchise', text: (r) => r.hier.mf, wide: true },
  { header: 'Super master franchise', text: (r) => r.hier.smf, wide: true },
  { header: 'Address', text: (r) => r.site.address, wide: true },
  { header: 'District', text: (r) => r.site.district },
  { header: 'State', text: (r) => r.site.state },
  { header: 'PIN', text: (r) => r.site.pin },
  { header: 'Investment', align: 'right', text: (r) => (r.site.investment ? money(r.site.investment) : '') },
  { header: 'Operational', text: (r) => (r.site.operational ? 'Yes' : 'No') },
  { header: 'Monthly TXNs', align: 'right', text: (r) => (known(r) ? count(r.site.monthlyTxns) : '') },
  { header: 'Created on', text: (r) => at(created(r)) },
  { header: 'Created by', text: (r) => (hasProject(r) ? r.p.createdBy : '') },
  { header: 'Start', text: (r) => onDay(r.p.startDate) },
  { header: 'Completed on', text: (r) => onDay(r.completedOn) },
  ...COMPLETION_STEPS.map((s): MisColumn<Row> => ({ header: short(s.label), text: (r) => r.site.steps[s.key]?.status ?? '' })),
  ...LEGAL_SEQUENCE.map((d): MisColumn<Row> => ({
    header: `${d} document`,
    text: (r) => {
      const l = r.site.legal?.[d]
      return !known(r) || !l
        ? ''
        : l.final === 'Complete'
          ? 'Complete'
          : `${l.upload === 'Uploaded' ? 'Uploaded' : 'Not uploaded'} · ${l.verification}`
    },
  })),
  { header: 'Installation no.', text: (r) => r.install?.id ?? '' },
  { header: 'Installation status', text: (r) => r.install?.status ?? 'Not started' },
  { header: 'Installation approval', text: (r) => r.install?.approval ?? '' },
  { header: 'CRM executive', text: (r) => r.install?.crmExecutive ?? '' },
  { header: 'Tech live on', text: (r) => onDay(r.install?.activation.techLiveDate) },
  { header: 'Cash live on', text: (r) => onDay(r.install?.activation.cashLiveDate) },
  { header: 'Settlement type', text: (r) => r.site.account?.type ?? '' },
  { header: 'Settlement bank', text: (r) => r.site.account?.bank ?? '', wide: true },
  { header: 'Settlement account', text: (r) => r.site.account?.accountNo ?? '' },
  { header: 'Settlement approval', text: (r) => r.site.account?.approval ?? '' },
  { header: 'Payout bank', text: (r) => r.site.payout?.bank ?? '', wide: true },
  { header: 'Payout account', text: (r) => r.site.payout?.accountNo ?? '' },
  { header: 'Engineer', text: (r) => r.site.engineer?.name ?? '' },
  { header: 'Engineer mobile', text: (r) => r.site.engineer?.mobile ?? '' },
  { header: 'Manager', text: (r) => r.site.manager?.name ?? '' },
  { header: 'Manager mobile', text: (r) => r.site.manager?.mobile ?? '' },
  { header: 'Close reason', text: (r) => r.p.closure?.reason ?? r.p.archiveReason ?? '', wide: true },
  { header: 'Closed on', text: (r) => at(r.p.closure?.at) },
  { header: 'Closed by', text: (r) => r.p.closure?.by ?? '' },
  { header: 'Updated by', text: (r) => (hasProject(r) ? r.p.updatedBy : '') },
  { header: 'Updated on', text: (r) => at(hasProject(r) ? r.p.updatedAt : known(r) ? r.site.updatedAt : '') },
]

export default function SiteMis() {
  usePerms()
  const navigate = useNavigate()
  const { rows } = useSiteMasterData()
  // projects and installations are separate lists: figures wait for all three
  const waiting = [useSitesReady(), projectLoader.use().loading, installLoader.use().loading]
  const loading = waiting.some(Boolean)
  return (
    <MisReport
      title="Site master / projects"
      info="Every site with its project, franchise chain, completion steps, legal documents, installation, accounts and people. View only."
      file="site-master"
      noun={['site', 'sites']}
      load={{
        data: loading ? null : rows,
        loading,
        reload: () => void Promise.all([loadSites(true), projectLoader.reload(), installLoader.reload()]),
      }}
      notice={
        !loading && rows.some((r) => !known(r))
          ? 'Your role sees only the basic details of these sites. Completion, legal documents, accounts and people stay empty; a role with Master Data access sees them.'
          : null
      }
      columns={COLUMNS}
      canExport={can('Export')}
      rowKey={(r) => r.site.siteId}
      onOpen={(r) => navigate(`/projects/${r.lifecycle === 'Archived' ? 'archived' : 'active'}/${enc(r.p.id || r.site.siteId)}`)}
      date={created}
      dateLabel="Created"
      search={(r) => [r.site.siteId, r.site.atmId, r.p.id, r.p.loiNumber, r.p.siteName, r.frName, r.location, r.site.address, r.site.pin]}
      searchHint="Search site, LOI, ATM, name"
      filters={[
        { key: 'status', label: 'Status', any: 'All projects', of: (r) => r.lifecycle, bar: true },
        { key: 'pending', label: 'Pending module', any: 'Any pending module', of: pendingIn },
        { key: 'stage', label: 'Stage', any: 'Any stage', of: stage },
        { key: 'fr', label: 'Franchise', any: 'Any franchise', of: (r) => r.frName },
        { key: 'mf', label: 'Master franchise', any: 'Any master franchise', of: (r) => r.hier.mf },
        { key: 'smf', label: 'Super master franchise', any: 'Any super master franchise', of: (r) => r.hier.smf },
        { key: 'state', label: 'State', any: 'Any state', of: (r) => r.site.state },
        { key: 'model', label: 'Model', any: 'Any model', of: (r) => r.model },
        { key: 'exec', label: 'Project executive', any: 'Anyone', of: (r) => r.p.executive },
        { key: 'late', label: 'Target date', any: 'All', of: (r) => (late(r) ? 'Overdue' : hasProject(r) ? 'Not overdue' : null) },
      ]}
      facts={(list) => {
        const full = list.filter(known)
        const live = list.filter((r) => stage(r) === 'Cash live').length
        return [
          { label: 'Sites', value: count(list.length), icon: 'building' },
          { label: 'Completed', value: countOf(list, (r) => r.lifecycle === 'Completed'), icon: 'checkCircle' },
          { label: 'Past target date', value: countOf(list, late), icon: 'alertTriangle', tone: 'warning' },
          { label: 'With pending items', value: full.length ? countOf(full, (r) => r.pending.length) : '—', icon: 'clock' },
          { label: 'Cash live', value: count(live), icon: 'atm', hint: `${percent(live, list.length)}% of the sites` },
          {
            label: 'Average completion',
            value: full.length ? `${Math.round(addUp(full, (r) => r.pct) / full.length)}%` : '—',
            icon: 'trendingUp',
          },
          { label: 'Monthly transactions', value: full.length ? count(addUp(full, (r) => r.site.monthlyTxns)) : '—', icon: 'receipt' },
          { label: 'States', value: distinct(list, (r) => r.site.state), icon: 'mapPin' },
          { label: 'Franchisees', value: distinct(list, (r) => r.frName), icon: 'users' },
        ]
      }}
      groups={[
        { title: 'By status', icon: 'listChecks', by: (r) => r.lifecycle, pick: 'status' },
        { title: 'By stage', icon: 'wrench', by: stage, pick: 'stage' },
        { title: 'Pending in module', icon: 'clock', by: pendingIn, pick: 'pending' },
        { title: 'By model', icon: 'layers', by: (r) => r.model, pick: 'model' },
        { title: 'By state', icon: 'mapPin', by: (r) => r.site.state, pick: 'state' },
        { title: 'By master franchise', icon: 'users', by: (r) => r.hier.mf, pick: 'mf' },
        { title: 'By project executive', icon: 'user', by: (r) => r.p.executive, pick: 'exec' },
        { title: 'Overdue, by executive', icon: 'alertTriangle', by: (r) => (late(r) ? r.p.executive : null), pick: 'exec' },
      ]}
    />
  )
}
