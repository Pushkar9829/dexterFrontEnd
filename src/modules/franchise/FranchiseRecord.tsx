import { accessCan } from '@/lib/access'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import { STATES } from '@/data/applications'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import {
  csvDate,
  message,
  parentText,
  STATUS_FLOW,
  TIER_LONG,
  sdListLink,
  useMyRole,
  useRights,
  type ApiFranchise,
  type NetworkStatus,
  type ParentRef,
  type Tier,
  MASTER_VIEW_ONLY,
} from './shared'
import { GstSummary } from './ApplicationDocs'
import { DossierCard, DossierModal } from './recordDossier'
import { AccountsTab, ApnaTab, ClfTab, LegalTab, ProjectActivities, ProjectTab, SdTab, TeamTab } from './FranchiseTabs'
import { FranchiseJourney, SiteCards, SitesSummary, StatusHistory, useFranchiseReport, type Report } from './FranchiseReport'
import { fromPaise } from '@/lib/format'
import { TIER_CODE } from '@/data/network'
import { isNetworkCrm } from '@/lib/auth'
import { useAccessMe } from '@/modules/admin/access/api'
import { OrgTeam } from '@/modules/organisation/OrgTeam'

// Franchise record: one place for a franchise (replaces opening the dossier, the network profile, SD, transfers and exits
// from separate hubs). Overview + edit + status change, network (children), sites, KYC, transfers, exits and history.

type Child = Pick<ApiFranchise, 'frId' | 'name' | 'tier' | 'code' | 'status' | 'city' | 'state' | 'atms'>
type Transfer = {
  transferId: string
  type: string
  requestedOn: string
  requestedBy?: string
  current?: ParentRef
  next?: ParentRef
  scope: string
  status: string
  effectiveDate?: string
  reason?: string
}
type Exit = {
  exitId: string
  requestedOn: string
  requestedBy?: string
  reason: string
  status: string
  networkTo?: ParentRef
  settlementCleared?: boolean
  documentsReturned?: boolean
  nocIssued?: boolean
}
type History = {
  mappingHistory?: {
    id: string
    from?: ParentRef
    to: ParentRef
    at: string
    by: string
    approvedBy?: string
    reason: string
    transferId?: string
  }[]
  entityHistory?: { at: string; from: string; to: string; by: string }[]
  statusHistory?: { at: string; from: string; to: string; by: string; reason?: string }[]
}

/** Tabs an SMF, MF or franchise can open: the others read boxes that are Dexter's own (their data is under Site master, CBR …) */
const NET_TABS = ['network', 'overview', 'history']
const CHILD_TIER: Partial<Record<Tier, string>> = { 'Super Master': 'Master franchises', Master: 'Franchises' }

export default function FranchiseRecord() {
  const { id = '' } = useParams()
  const frId = decodeURIComponent(id)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const allowFr = useRights('Franchise')
  // tabs follow the work order; old tab links (?tab=kyc, ?tab=sd …) still land on the tab that now holds them
  const picked = TAB_ALIAS[params.get('tab') ?? ''] ?? params.get('tab')
  const rep = useFranchiseReport(frId)
  const [editing, setEditing] = useState(false)
  const [statusOpen, setStatusOpen] = useState(false)
  const [dossierOpen, setDossierOpen] = useState(false)

  const fr = useApi(() => get<ApiFranchise>(`/franchises/${encodeURIComponent(frId)}`), [frId])
  // By rights, as the server checks them: PATCH /franchises/:id needs Franchise › Edit, POST …/status needs Franchise › Approve.
  // AND the current network profile's role rules, so v2 is never looser: "Edit profile" was off for Franchisee, Engineer
  // and MIS Team; the Status tab allowed only Admin, Super Admin and Project Head.
  const role = useMyRole()
  const canEdit =
    !MASTER_VIEW_ONLY &&
    accessCan('franchise.master', 'Edit', () => allowFr('Edit') && !['Franchisee', 'Engineer', 'MIS Team'].includes(role), role)
  // SMF / MF / franchise in the CRM: the tabs and buttons that read boxes open to the network
  const net = isNetworkCrm()
  const seesTeam = !net && accessCan('hr.employees', 'View', () => ['Super Admin', 'Admin'].includes(role), role)
  const managesTeam = !!useAccessMe()?.canManagePermissions
  const canChangeStatus =
    !MASTER_VIEW_ONLY &&
    accessCan('franchise.master', 'Approve', () => allowFr('Approve') && ['Admin', 'Super Admin', 'Project Head'].includes(role), role)

  if (fr.error && !fr.data) {
    return (
      <div>
        <PageHeader title={frId} breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]} />
        <ErrorState message={fr.error} onRetry={fr.reload} />
      </div>
    )
  }
  if (!fr.data) return <Loading />
  const f = fr.data
  const tab = picked || (f.tier !== 'Franchise' ? 'network' : 'overview') // the first tab, which is the one highlighted
  const locked = f.status === 'Exited'
  const enc = encodeURIComponent(f.frId)

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={f.name}
        breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]}
        meta={
          <>
            <Badge tone="indigo">{TIER_CODE[f.tier]}</Badge>
            <StatusBadge value={f.status} />
          </>
        }
        actions={
          <>
            {net ? null : (
              <>
                <Button variant="secondary" size="sm" icon="fileText" onClick={() => navigate(`/franchise/master-data/${enc}/dossier`)}>
                  Dossier
                </Button>
                <Button variant="secondary" size="sm" icon="shield" onClick={() => navigate(sdListLink(f.frId))}>
                  Security deposit
                </Button>
                <Button variant="secondary" size="sm" icon="layers" onClick={() => navigate(`/franchise/network/${enc}`)}>
                  Network profile
                </Button>
              </>
            )}
            {canChangeStatus && !locked ? (
              <Button variant="edit-outline" size="sm" icon="refresh" onClick={() => setStatusOpen(true)}>
                Change status
              </Button>
            ) : null}
            {canEdit && !locked ? (
              <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            ) : null}
          </>
        }
      />
      {locked ? (
        <Alert tone="info" className="mb-3">
          This franchise has exited. Its record and history are kept; it cannot be edited or remapped.
        </Alert>
      ) : null}
      {rep.data ? <FranchiseJourney r={rep.data} /> : null}

      <Tabs
        chips
        param="tab"
        tabs={[
          ...(f.tier !== 'Franchise' ? [{ value: 'network', label: 'Network' }] : []),
          // client 10.12.2026: "Onboarding Details", "Sites", and Installation + Go-live merged as "Project Activities"
          { value: 'overview', label: 'Overview' },
          { value: 'registration', label: 'Onboarding Details' },
          { value: 'sites', label: `Sites${rep.data ? ` (${rep.data.sites.length})` : ''}` },
          { value: 'legal', label: 'Legal' },
          { value: 'finance', label: 'Finance' },
          { value: 'project', label: 'Project Activities' },
          { value: 'team', label: 'Team' },
          ...(seesTeam ? [{ value: 'access', label: 'Team & access' }] : []),
          { value: 'changes', label: 'Transfers & exits' },
          { value: 'history', label: `Status history${rep.data ? ` (${rep.data.timeline.length})` : ''}` },
        ].filter((t) => !net || NET_TABS.includes(t.value))}
      />

      <div className="flex flex-col gap-4">
        {tab === 'overview' || (tab === 'network' && f.tier === 'Franchise') ? <FlowOverview f={f} rep={rep} /> : null}
        {tab === 'network' && f.tier !== 'Franchise' ? <NetworkTab f={f} /> : null}
        {tab === 'registration' ? (
          <>
            <OnboardingStrip f={f} r={rep.data} />
            <DossierCard f={f} onEdit={canEdit && !locked ? () => setDossierOpen(true) : undefined} />
          </>
        ) : null}
        {tab === 'sites' ? (
          <ReportPart rep={rep}>
            {(r) =>
              // client 11.12.2026: the summary only; each site's full detail opens in Site master
              r.sites.length ? (
                <SitesSummary r={r} onOpen={(siteId) => navigate(`/projects/site-master/${encodeURIComponent(siteId)}`)} />
              ) : (
                <SiteCards r={r} />
              )
            }
          </ReportPart>
        ) : null}
        {tab === 'legal' ? <LegalTab f={f} /> : null}
        {tab === 'finance' ? (
          <>
            <SdTab f={f} />
            <AccountsTab f={f} part="settlement" />
            <AccountsTab f={f} part="payout" />
            <ClfTab f={f} />
          </>
        ) : null}
        {tab === 'project' ? (
          <>
            <ReportPart rep={rep}>{(r) => <ProjectActivities f={f} r={r} />}</ReportPart>
            <ApnaTab f={f} />
            <ProjectTab f={f} />
          </>
        ) : null}
        {tab === 'team' ? <TeamTab f={f} r={rep.data} /> : null}
        {tab === 'access' && seesTeam ? <OrgTeam org={f.frId} canChange={managesTeam} /> : null}
        {tab === 'changes' ? (
          <>
            <TransfersTab f={f} />
            <ExitsTab f={f} />
          </>
        ) : null}
        {tab === 'history' ? (
          rep.error && !rep.data ? (
            <HistoryTab f={f} />
          ) : (
            <ReportPart rep={rep}>{(r) => <StatusHistory timeline={r.timeline} fileName={`${f.frId}-status-history`} />}</ReportPart>
          )
        ) : null}
      </div>

      {editing ? <EditModal f={f} onClose={() => setEditing(false)} onSaved={(next) => (fr.setData(next), setEditing(false))} /> : null}
      {dossierOpen ? (
        <DossierModal f={f} onClose={() => setDossierOpen(false)} onSaved={(next) => (fr.setData(next), setDossierOpen(false))} />
      ) : null}
      {statusOpen ? (
        <StatusModal f={f} onClose={() => setStatusOpen(false)} onSaved={(next) => (fr.setData(next), setStatusOpen(false))} />
      ) : null}
    </div>
  )
}

const TAB_ALIAS: Record<string, string> = {
  kyc: 'registration',
  accounts: 'finance',
  sd: 'finance',
  clf: 'finance',
  apna: 'project',
  golive: 'project',
  transfers: 'changes',
  exits: 'changes',
}

type ReportLoad = ReturnType<typeof useFranchiseReport>
function ReportPart({ rep, children }: { rep: ReportLoad; children: (r: Report) => React.ReactNode }) {
  if (rep.error && !rep.data) return <ErrorState message={rep.error} onRetry={rep.reload} />
  if (!rep.data) return <Loading />
  return <>{children(rep.data)}</>
}

/** Overview in work order: who the franchise is and where it stands, its sites with every step, then the latest changes. */
function FlowOverview({ f, rep }: { f: ApiFranchise; rep: ReportLoad }) {
  const app = rep.data?.application
  const mobile = f.contactMobile ? `+91 ${f.contactMobile.slice(0, 5)} ${f.contactMobile.slice(5)}` : undefined
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader title="Franchise" icon="building" />
          <DetailList
            items={[
              { label: 'Franchise ID', value: <span className="tabular-nums">{f.frId}</span> },
              { label: 'Code · partner', value: [f.code, f.partnerCode].filter(Boolean).join(' · ') || undefined },
              { label: 'Tier · entity', value: [TIER_LONG[f.tier], f.entity].filter(Boolean).join(' · ') },
              {
                label: 'Parent',
                value:
                  f.parent?.kind && f.parent.kind !== 'Company' && f.parent.id ? (
                    <Link className="text-brand-700 hover:underline" to={`/franchise/master-data/${encodeURIComponent(f.parent.id)}`}>
                      {parentText(f.parent)}
                    </Link>
                  ) : (
                    parentText(f.parent)
                  ),
              },
              { label: 'Location', value: [f.city, f.state].filter(Boolean).join(', ') },
              { label: 'ATMs', value: <span className="tabular-nums">{(f.atms ?? 0).toLocaleString('en-IN')}</span> },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Registration & status" icon="checkCircle" />
          <DetailList
            items={[
              { label: 'Network status', value: <StatusBadge value={f.status} /> },
              { label: 'KYC', value: <StatusBadge value={f.kyc} /> },
              ...(f.appGst ? [{ label: 'GST certificate', value: <GstSummary gst={f.appGst} /> }] : []),
              {
                label: 'Application',
                value: app ? (
                  <Link
                    className="text-brand-700 hover:underline tabular-nums"
                    to={`/franchise/registrations/${encodeURIComponent(app.appId)}`}
                  >
                    {app.appId}
                  </Link>
                ) : undefined,
              },
              { label: 'Approved', value: app?.decision ? `${fmtDateTime(app.decision.at)} by ${app.decision.by}` : undefined },
              {
                label: 'Created',
                value: f.createdAt
                  ? `${fmtDateTime(f.createdAt)}${f.createdByName || f.createdBy ? ` by ${f.createdByName || f.createdBy}` : ''}`
                  : undefined,
              },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Agreement & contacts" icon="fileText" />
          <DetailList
            items={[
              { label: 'Owner', value: f.owner },
              { label: 'Mobile', value: mobile },
              { label: 'Email', value: f.contactEmail },
              {
                label: 'Agreement',
                value: f.agreementNo
                  ? `${f.agreementNo}${f.agreementValidTill ? ` · till ${fmtDate(f.agreementValidTill)}` : ''}`
                  : undefined,
              },
              { label: 'Reporting manager', value: f.reportingManager },
              { label: 'Last updated', value: f.updatedAt ? fmtDateTime(f.updatedAt) : undefined },
            ]}
          />
        </Card>
      </div>
    </>
  )
}

export function Overview({ f, onEditDossier }: { f: ApiFranchise; onEditDossier?: () => void }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="Franchise" icon="building" />
          <DetailList
            items={[
              { label: 'Franchise ID', value: <span className="tabular-nums">{f.frId}</span> },
              { label: 'Code', value: f.code },
              { label: 'Partner code', value: f.partnerCode },
              { label: 'Name', value: f.name },
              { label: 'Tier', value: TIER_LONG[f.tier] },
              { label: 'Entity type', value: f.entity },
              {
                label: 'Parent',
                value:
                  f.parent?.kind && f.parent.kind !== 'Company' && f.parent.id ? (
                    <Link className="text-brand-700 hover:underline" to={`/franchise/master-data/${encodeURIComponent(f.parent.id)}`}>
                      {parentText(f.parent)}
                    </Link>
                  ) : (
                    parentText(f.parent)
                  ),
              },
              { label: 'State', value: f.state },
              { label: 'City / district', value: f.city },
              { label: 'ATMs', value: <span className="tabular-nums">{(f.atms ?? 0).toLocaleString('en-IN')}</span> },
              // client 09.12.2026: the Site ID from the registration form, shown until the site record is created
              ...(!f.atms && (f as { dossier?: { siteNumber?: string } }).dossier?.siteNumber
                ? [
                    {
                      label: 'Site ID',
                      value: (
                        <span className="tabular-nums">
                          {(f as { dossier?: { siteNumber?: string } }).dossier!.siteNumber}{' '}
                          <span className="text-label text-muted">· not created yet (Start site installation)</span>
                        </span>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        </Card>
        <SiteMasterCard frId={f.frId} proposed={settlementProposed(f)} />
      </div>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader title="Status" icon="checkCircle" />
          <DetailList
            items={[
              { label: 'Network status', value: <StatusBadge value={f.status} /> },
              { label: 'KYC', value: <StatusBadge value={f.kyc} /> },
              ...(f.appGst ? [{ label: 'GST certificate', value: <GstSummary gst={f.appGst} /> }] : []),
              { label: 'NOC pending', value: f.nocPending ? <Badge tone="warning">Yes</Badge> : 'No' },
              { label: 'Owner', value: f.owner },
              {
                label: 'Created',
                value: f.createdAt
                  ? `${fmtDateTime(f.createdAt)}${f.createdByName || f.createdBy ? ` by ${f.createdByName || f.createdBy}` : ''}`
                  : undefined,
              },
              { label: 'Last updated', value: f.updatedAt ? fmtDateTime(f.updatedAt) : undefined },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Agreement and contacts" icon="fileText" />
          <DetailList
            items={[
              { label: 'Agreement no.', value: f.agreementNo },
              { label: 'Agreement date', value: f.agreementDate ? fmtDate(f.agreementDate) : undefined },
              { label: 'Valid till', value: f.agreementValidTill ? fmtDate(f.agreementValidTill) : undefined },
              { label: 'Reporting manager', value: f.reportingManager },
              { label: 'Assigned team', value: f.assignedTeam },
              { label: 'Email', value: f.contactEmail },
              { label: 'Mobile', value: f.contactMobile ? `+91 ${f.contactMobile.slice(0, 5)} ${f.contactMobile.slice(5)}` : undefined },
            ]}
          />
        </Card>
      </div>
      <DossierCard f={f} onEdit={onEditDossier} />
    </div>
  )
}

type MasterAcc = { bank?: string; accountNo?: string; ifsc?: string; status?: string; source?: string }
type SiteMasterRow = {
  siteId: string
  atmId: string
  plan?: string
  saving?: MasterAcc
  settlement?: MasterAcc
  wla?: MasterAcc
  payout?: MasterAcc
  missing: string[]
  sd: { required: number; received: number; refunded: number; pending: number; waiting: number; entries: number }
  clf: { count: number; total: number; waiting: number }
}
/** Registration item 42: proposed WLA settlement bank + branch (kept on the dossier) — shown until Finance maps the account. */
const settlementProposed = (f: object) => {
  const d = (f as { dossier?: { wlaBankName?: string; proposedBranch?: string } }).dossier
  return [d?.wlaBankName, d?.proposedBranch].filter(Boolean).join(' · ') || undefined
}
const rs = (paise: number) => fromPaise(paise)
const accText = (a?: MasterAcc) =>
  a?.accountNo ? `${a.bank ?? ''} ${a.accountNo.length > 4 ? `••${a.accountNo.slice(-4)}` : a.accountNo}`.trim() : null

/**
 * Site-wise master record (UAT 07.12.2026 §8): every ATM site of the franchise has its own row — mapped accounts
 * (saving, settlement, WLA, payout), Security Deposit and CLF — so the sites' data is never mixed. Updated
 * automatically as SD / CLF / account mappings are approved. Needs Finance › View; hidden otherwise.
 */
function SiteMasterCard({ frId, proposed }: { frId: string; proposed?: string }) {
  const navigate = useNavigate()
  const r = useApi(() => get<{ sites: SiteMasterRow[] }>(`/finance/accounts/site-master/${encodeURIComponent(frId)}`), [frId])
  if (r.error && !r.data) return null
  const sites = r.data?.sites ?? []
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Site-wise master record" description="Accounts, security deposit and CLF per ATM site" icon="atm" />
      {!r.data ? (
        <p className="px-4 py-3 text-xs text-muted">Loading…</p>
      ) : !sites.length ? (
        <p className="px-4 py-3 text-xs text-muted">No sites mapped to this franchise yet.</p>
      ) : (
        <div className="divide-y divide-line">
          {sites.map((s) => (
            <div key={s.siteId} className="px-4 py-2.5 text-body">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="font-medium text-brand-700 tabular-nums hover:underline"
                  onClick={() => navigate(`/projects/site-master/${encodeURIComponent(s.siteId)}`)}
                >
                  Site {s.siteId} · ATM {s.atmId || 'not assigned yet'}
                </button>
                {s.plan ? <Badge>{s.plan}</Badge> : null}
                {s.missing.length ? (
                  <Badge tone="warning">Mapping missing: {s.missing.join(', ')}</Badge>
                ) : (
                  <Badge tone="success">Accounts mapped</Badge>
                )}
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-3">
                <span className="text-muted">
                  Saving: <span className="text-ink">{accText(s.saving) ?? '—'}</span>
                </span>
                <span className="text-muted">
                  Settlement:{' '}
                  <span className="text-ink">{accText(s.settlement) ?? (proposed ? `Proposed: ${proposed} (registration)` : '—')}</span>
                </span>
                <span className="text-muted">
                  WLA: <span className="text-ink">{accText(s.wla) ?? '—'}</span>
                </span>
                <span className="text-muted">
                  Payout: <span className="text-ink">{accText(s.payout) ?? '—'}</span>
                </span>
                <span className="text-muted">
                  SD:{' '}
                  <span className="text-ink tabular-nums">
                    {rs(s.sd.received - s.sd.refunded)} / {s.sd.required ? rs(s.sd.required) : '—'}
                  </span>
                  {s.sd.pending ? <span className="text-warning-700"> · due {rs(s.sd.pending)}</span> : null}
                  {s.sd.waiting ? <span> · {s.sd.waiting} waiting</span> : null}
                </span>
                <span className="text-muted">
                  CLF:{' '}
                  <span className="text-ink tabular-nums">
                    {s.clf.count} · {rs(s.clf.total)}
                  </span>
                  {s.clf.waiting ? <span> · {s.clf.waiting} waiting</span> : null}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  )
}

/** A card that loads its own list (tabs load only when opened). */
function ListCard<T>({
  title,
  icon,
  load,
  deps,
  rowKey,
  columns,
  onRowClick,
  empty,
  action,
  csv,
}: {
  title: string
  icon: string
  load: () => Promise<T[]>
  deps: unknown[]
  rowKey: (r: T) => string
  columns: { key: string; header: React.ReactNode; cell: (r: T) => React.ReactNode; align?: string }[]
  onRowClick?: (r: T) => void
  empty: { title: string; description?: string; action?: React.ReactNode }
  action?: React.ReactNode
  csv?: { name: string; headers: string[]; row: (r: T) => string[] }
}) {
  const data = useApi(load, deps)
  const rows = data.data ?? []
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title={title}
        icon={icon}
        description={data.data ? `${rows.length} ${rows.length === 1 ? 'record' : 'records'}` : undefined}
        action={
          <span className="flex items-center gap-1">
            {csv && rows.length ? (
              <Button
                size="sm"
                variant="secondary"
                icon="download"
                onClick={() => downloadCsv(`${csv.name}-${csvDate()}`, csv.headers, rows.map(csv.row))}
              >
                Export CSV
              </Button>
            ) : null}
            {action}
          </span>
        }
      />
      {data.error && !data.data ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : (
        <div className="flex max-h-[60vh] min-h-40 flex-col">
          <DataTable
            loading={data.loading && !data.data}
            rows={rows}
            rowKey={rowKey}
            columns={columns}
            onRowClick={onRowClick}
            minWidth={820}
            empty={<EmptyState icon="inbox" {...empty} />}
          />
        </div>
      )}
    </Card>
  )
}

function NetworkTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  return (
    <ListCard<Child>
      title={CHILD_TIER[f.tier] ?? 'Network'}
      icon="layers"
      load={() => get<{ items: Child[] }>(`/franchises/${encodeURIComponent(f.frId)}/children`).then((r) => r.items)}
      deps={[f.frId]}
      rowKey={(c) => c.frId}
      onRowClick={(c) => navigate(`/franchise/master-data/${encodeURIComponent(c.frId)}`)}
      empty={{ title: 'Nothing mapped under this franchise yet', description: 'Franchises mapped to it as their parent show up here.' }}
      action={
        isNetworkCrm() ? undefined : (
          <Button size="sm" variant="secondary" icon="layers" onClick={() => navigate('/franchise/master-data/hierarchy')}>
            Hierarchy
          </Button>
        )
      }
      csv={{
        name: `${f.frId}-network`,
        headers: ['Franchise ID', 'Name', 'Tier', 'Code', 'City', 'State', 'ATMs', 'Status'],
        row: (c) => [c.frId, c.name, c.tier, c.code, c.city, c.state, String(c.atms ?? 0), c.status],
      }}
      columns={[
        {
          key: 'name',
          header: 'Franchise',
          cell: (c) => (
            <span className="block">
              <span className="block font-medium text-ink">{c.name}</span>
              <span className="block text-caption text-muted tabular-nums">
                {c.frId} · {c.code}
              </span>
            </span>
          ),
        },
        { key: 'tier', header: 'Tier', cell: (c) => <Badge tone="indigo">{TIER_CODE[c.tier]}</Badge> },
        { key: 'loc', header: 'Location', cell: (c) => `${c.city}, ${c.state}` },
        { key: 'atms', header: 'ATMs', align: 'right', cell: (c) => <span className="tabular-nums">{c.atms ?? 0}</span> },
        { key: 'status', header: 'Status', cell: (c) => <StatusBadge value={c.status} /> },
      ]}
    />
  )
}

/**
 * Onboarding Details header (client 10.12.2026): KYC case · FR System Code · FR Name · Site ID · ATM ID · Site Sourced By ·
 * Site Sourcing Code — replaces the KYC case table (PAN, submitted and status are no longer shown here).
 */
function OnboardingStrip({ f, r }: { f: ApiFranchise; r?: Report | null }) {
  const d = (f as { dossier?: Record<string, string> }).dossier ?? {}
  const sites = r?.sites ?? []
  const siteIds = sites.length ? sites.map((s) => s.siteId).join(', ') : d.siteNumber
  const atmIds = sites
    .map((s) => s.atmId)
    .filter(Boolean)
    .join(', ')
  const items: { label: string; value: React.ReactNode }[] = [
    {
      label: 'KYC case',
      value: r?.kyc ? (
        <Link className="text-brand-700 tabular-nums hover:underline" to={`/franchise/kyc/${encodeURIComponent(r.kyc.caseId)}`}>
          {r.kyc.caseId}
        </Link>
      ) : undefined,
    },
    { label: 'FR System Code', value: f.code ? <span className="tabular-nums">{f.code}</span> : undefined },
    { label: 'FR Name', value: f.name },
    { label: 'Site ID', value: siteIds ? <span className="tabular-nums">{siteIds}</span> : undefined },
    {
      label: 'ATM ID',
      value: atmIds ? <span className="font-mono text-body">{atmIds}</span> : <span className="text-muted">Not assigned yet</span>,
    },
    { label: 'Site Sourced By', value: d.siteSourcedBy },
    { label: 'Site Sourcing Code', value: d.sourcingCode ? <span className="tabular-nums">{d.sourcingCode}</span> : undefined },
  ]
  return (
    <Card>
      <CardHeader title="Onboarding details" icon="checkCircle" />
      <dl className="grid gap-x-5 gap-y-2.5 px-4 pb-3 sm:grid-cols-3 lg:grid-cols-7">
        {items.map((x) => (
          <div key={x.label} className="min-w-0">
            <dt className="text-xs text-muted">{x.label}</dt>
            <dd className="text-body break-words text-ink">{x.value ?? <span className="text-subtle">—</span>}</dd>
          </div>
        ))}
      </dl>
    </Card>
  )
}

function TransfersTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  return (
    <ListCard<Transfer>
      title="Transfers"
      icon="arrowLeftRight"
      load={() => get<Page<Transfer>>('/transfers', { subjectId: f.frId, limit: 100 }).then((r) => r.items)}
      deps={[f.frId]}
      rowKey={(t) => t.transferId}
      onRowClick={(t) => navigate(`/franchise/mapping/${encodeURIComponent(t.transferId)}`)}
      empty={{ title: 'No transfers for this franchise', description: 'NOC-based transfers to a new parent show up here.' }}
      action={
        <span className="flex gap-1">
          <Button size="sm" variant="secondary" icon="history" onClick={() => navigate('/franchise/mapping/history')}>
            All history
          </Button>
          {!MASTER_VIEW_ONLY && f.status !== 'Exited' ? (
            <Button
              size="sm"
              variant="secondary"
              icon="plus"
              onClick={() => navigate(`/franchise/mapping/new?fr=${encodeURIComponent(f.frId)}`)}
            >
              New transfer
            </Button>
          ) : null}
        </span>
      }
      csv={{
        name: `${f.frId}-transfers`,
        headers: ['Transfer', 'Type', 'Scope', 'From', 'To', 'Requested on', 'Requested by', 'Effective', 'Status'],
        row: (t) => [
          t.transferId,
          t.type,
          t.scope,
          parentText(t.current),
          parentText(t.next),
          fmtDateTime(t.requestedOn),
          t.requestedBy ?? '',
          t.effectiveDate ?? '',
          t.status,
        ],
      }}
      columns={[
        {
          key: 'id',
          header: 'Transfer',
          cell: (t) => (
            <span className="block">
              <span className="block font-medium text-ink tabular-nums">{t.transferId}</span>
              <span className="block text-caption text-muted">
                {t.type} · {t.scope}
              </span>
            </span>
          ),
        },
        {
          key: 'from',
          header: 'From → to',
          cell: (t) => (
            <span className="block max-w-[22rem] truncate" title={`${parentText(t.current)} → ${parentText(t.next)}`}>
              {parentText(t.current)} → {parentText(t.next)}
            </span>
          ),
        },
        {
          key: 'on',
          header: 'Requested',
          cell: (t) => (
            <span className="block whitespace-nowrap">
              <span className="block">{fmtDate(t.requestedOn)}</span>
              <span className="block text-caption text-muted">{t.requestedBy}</span>
            </span>
          ),
        },
        { key: 'eff', header: 'Effective', cell: (t) => (t.effectiveDate ? fmtDate(t.effectiveDate) : '—') },
        { key: 'status', header: 'Status', cell: (t) => <StatusBadge value={t.status} /> },
      ]}
    />
  )
}

function ExitsTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  return (
    <ListCard<Exit>
      title="Exit requests"
      icon="logOut"
      load={() => get<Page<Exit>>('/exits', { frId: f.frId, limit: 100 }).then((r) => r.items)}
      deps={[f.frId]}
      rowKey={(e) => e.exitId}
      onRowClick={(e) => navigate(`/franchise/exits/${encodeURIComponent(e.exitId)}`)}
      empty={{ title: 'No exit requests', description: 'An exit hands the network over to a new parent and closes the franchise.' }}
      action={
        !MASTER_VIEW_ONLY && f.status !== 'Exited' ? (
          <Button
            size="sm"
            variant="secondary"
            icon="plus"
            onClick={() => navigate(`/franchise/exits/new?fr=${encodeURIComponent(f.frId)}`)}
          >
            New exit request
          </Button>
        ) : null
      }
      columns={[
        { key: 'id', header: 'Exit', cell: (e) => <span className="font-medium text-ink tabular-nums">{e.exitId}</span> },
        {
          key: 'reason',
          header: 'Reason',
          cell: (e) => (
            <span className="block max-w-[22rem] truncate" title={e.reason}>
              {e.reason}
            </span>
          ),
        },
        { key: 'to', header: 'Network to', cell: (e) => parentText(e.networkTo) },
        {
          key: 'chk',
          header: 'Checklist',
          cell: (e) => `${[e.settlementCleared, e.documentsReturned, e.nocIssued].filter(Boolean).length} of 3`,
        },
        { key: 'on', header: 'Requested', cell: (e) => <span className="whitespace-nowrap text-muted">{fmtDate(e.requestedOn)}</span> },
        { key: 'status', header: 'Status', cell: (e) => <StatusBadge value={e.status} /> },
      ]}
    />
  )
}

function HistoryTab({ f }: { f: ApiFranchise }) {
  const h = useApi(() => get<History>(`/franchises/${encodeURIComponent(f.frId)}/history`), [f.frId])
  if (h.error && !h.data) return <ErrorState message={h.error} onRetry={h.reload} />
  if (!h.data) return <Loading />
  const maps = h.data.mappingHistory ?? []
  const status = [...(h.data.statusHistory ?? [])].reverse()
  const entity = [...(h.data.entityHistory ?? [])].reverse()
  const csvBtn = (name: string, headers: string[], rows: string[][]) =>
    rows.length ? (
      <Button size="sm" variant="secondary" icon="download" onClick={() => downloadCsv(`${f.frId}-${name}-${csvDate()}`, headers, rows)}>
        Export CSV
      </Button>
    ) : null
  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden">
        <CardHeader
          title="Parent mapping"
          icon="layers"
          description="Old mappings are never deleted"
          action={csvBtn(
            'mapping-history',
            ['Date', 'Previous parent', 'New parent', 'Changed by', 'Approved by', 'Reason', 'Transfer'],
            maps.map((m) => [
              fmtDateTime(m.at),
              parentText(m.from),
              parentText(m.to),
              m.by,
              m.approvedBy ?? '',
              m.reason,
              m.transferId ?? '',
            ]),
          )}
        />
        <DataTable
          rows={maps}
          rowKey={(m: NonNullable<History['mappingHistory']>[number]) => m.id}
          minWidth={820}
          empty={
            <EmptyState icon="history" title="No mapping changes" description={`Mapped to ${parentText(f.parent)} since registration.`} />
          }
          columns={[
            {
              key: 'at',
              header: 'Date',
              cell: (m: NonNullable<History['mappingHistory']>[number]) => <span className="whitespace-nowrap">{fmtDateTime(m.at)}</span>,
            },
            { key: 'from', header: 'Previous parent', cell: (m: NonNullable<History['mappingHistory']>[number]) => parentText(m.from) },
            { key: 'to', header: 'New parent', cell: (m: NonNullable<History['mappingHistory']>[number]) => parentText(m.to) },
            {
              key: 'by',
              header: 'By',
              cell: (m: NonNullable<History['mappingHistory']>[number]) => (
                <span className="block">
                  <span className="block">{m.by}</span>
                  {m.approvedBy ? <span className="block text-caption text-muted">Approved by {m.approvedBy}</span> : null}
                </span>
              ),
            },
            {
              key: 'reason',
              header: 'Reason',
              cell: (m: NonNullable<History['mappingHistory']>[number]) => (
                <span className="block max-w-[20rem] whitespace-normal">
                  {m.reason}
                  {m.transferId ? (
                    <Link className="ml-1 text-brand-700 hover:underline" to={`/franchise/mapping/${encodeURIComponent(m.transferId)}`}>
                      {m.transferId}
                    </Link>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader
          title="Status changes"
          icon="refresh"
          action={csvBtn(
            'status-history',
            ['Date', 'From', 'To', 'Reason', 'By'],
            status.map((s) => [fmtDateTime(s.at), s.from, s.to, s.reason ?? '', s.by]),
          )}
        />
        <DataTable
          rows={status}
          rowKey={(s: NonNullable<History['statusHistory']>[number]) => `${s.at}-${s.to}`}
          minWidth={720}
          empty={<EmptyState icon="history" title="No status changes yet" />}
          columns={[
            {
              key: 'at',
              header: 'Date',
              cell: (s: NonNullable<History['statusHistory']>[number]) => <span className="whitespace-nowrap">{fmtDateTime(s.at)}</span>,
            },
            {
              key: 'ft',
              header: 'Change',
              cell: (s: NonNullable<History['statusHistory']>[number]) => (
                <span className="flex items-center gap-1">
                  <StatusBadge value={s.from} /> → <StatusBadge value={s.to} />
                </span>
              ),
            },
            {
              key: 'reason',
              header: 'Reason',
              cell: (s: NonNullable<History['statusHistory']>[number]) => (
                <span className="block max-w-[24rem] whitespace-normal">{s.reason ?? '—'}</span>
              ),
            },
            { key: 'by', header: 'By', cell: (s: NonNullable<History['statusHistory']>[number]) => s.by },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader
          title="Entity type changes"
          icon="building"
          action={csvBtn(
            'entity-history',
            ['Date', 'From', 'To', 'By'],
            entity.map((e) => [fmtDateTime(e.at), e.from, e.to, e.by]),
          )}
        />
        <DataTable
          rows={entity}
          rowKey={(e: NonNullable<History['entityHistory']>[number]) => `${e.at}-${e.to}`}
          minWidth={600}
          empty={
            <EmptyState
              icon="history"
              title="No entity type changes"
              description="Entity change requests and their approval are on the network profile."
            />
          }
          columns={[
            {
              key: 'at',
              header: 'Date',
              cell: (e: NonNullable<History['entityHistory']>[number]) => <span className="whitespace-nowrap">{fmtDateTime(e.at)}</span>,
            },
            { key: 'ft', header: 'Change', cell: (e: NonNullable<History['entityHistory']>[number]) => `${e.from} → ${e.to}` },
            { key: 'by', header: 'By', cell: (e: NonNullable<History['entityHistory']>[number]) => e.by },
          ]}
        />
      </Card>
      <p className="text-xs text-muted">
        Field-level audit (old and new values) is in Governance › Audit. Mapping requests, entity change requests and versioned documents
        are on the{' '}
        <Link className="text-brand-700 hover:underline" to={`/franchise/network/${encodeURIComponent(f.frId)}`}>
          network profile
        </Link>
        .
      </p>
    </div>
  )
}

// ── Edit details (PATCH /franchises/:id — same fields as the current profile edit) ──
type EditForm = {
  name: string
  state: string
  city: string
  agreementNo: string
  agreementDate: string
  agreementValidTill: string
  reportingManager: string
  assignedTeam: string
  contactEmail: string
  contactMobile: string
}

export function EditModal({ f, onClose, onSaved }: { f: ApiFranchise; onClose: () => void; onSaved: (f: ApiFranchise) => void }) {
  const toast = useToast()
  const [form, setForm] = useState<EditForm>({
    name: f.name,
    state: f.state,
    city: f.city,
    agreementNo: f.agreementNo ?? '',
    agreementDate: f.agreementDate ?? '',
    agreementValidTill: f.agreementValidTill ?? '',
    reportingManager: f.reportingManager ?? '',
    assignedTeam: f.assignedTeam ?? '',
    contactEmail: f.contactEmail ?? '',
    contactMobile: f.contactMobile ?? '',
  })
  const [errors, setErrors] = useState<Partial<Record<keyof EditForm, string>>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof EditForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm((x) => ({ ...x, [k]: e.target.value }))
    setErrors((x) => ({ ...x, [k]: undefined }))
  }
  const save = async () => {
    const e: typeof errors = {}
    if (form.name.trim().length < 2) e.name = 'Enter the franchise name'
    if (!form.state) e.state = 'Select the state'
    if (form.city.trim().length < 2) e.city = 'Enter the city or district'
    if (form.contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.contactEmail)) e.contactEmail = 'Enter a valid email address'
    if (form.contactMobile && !/^[6-9]\d{9}$/.test(form.contactMobile)) e.contactMobile = 'Enter a 10-digit mobile number starting with 6–9'
    if (form.agreementDate && form.agreementValidTill && form.agreementValidTill < form.agreementDate)
      e.agreementValidTill = 'Must be after the agreement date'
    setErrors(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      const opt = (v: string) => (v.trim() ? v.trim() : undefined)
      const next = await patch<ApiFranchise>(`/franchises/${encodeURIComponent(f.frId)}`, {
        name: form.name.trim(),
        state: form.state,
        city: form.city.trim(),
        agreementNo: opt(form.agreementNo),
        agreementDate: opt(form.agreementDate),
        agreementValidTill: opt(form.agreementValidTill),
        reportingManager: opt(form.reportingManager),
        assignedTeam: opt(form.assignedTeam),
        contactEmail: opt(form.contactEmail),
        contactMobile: opt(form.contactMobile),
      })
      toast.success('Franchise details saved', 'The change is recorded in Governance › Audit.')
      onSaved(next)
    } catch (err) {
      toast.error('Could not save', message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Edit franchise details"
      description={`${f.frId} · entity type changes go through an approval on the network profile`}
      onClose={busy ? undefined : onClose}
      size="lg"
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save}>
            Save details
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Franchise name" required error={errors.name} className="sm:col-span-2">
          <Input value={form.name} onChange={set('name')} invalid={!!errors.name} maxLength={150} />
        </Field>
        <Field label="State" required error={errors.state}>
          <Select value={form.state} onChange={set('state')} invalid={!!errors.state}>
            <option value="">Select state</option>
            {[...new Set([form.state, ...STATES])].filter(Boolean).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="City / district" required error={errors.city}>
          <Input value={form.city} onChange={set('city')} invalid={!!errors.city} maxLength={60} />
        </Field>
        <Field label="Agreement no.">
          <Input value={form.agreementNo} onChange={set('agreementNo')} maxLength={60} />
        </Field>
        <Field label="Agreement date">
          <Input type="date" value={form.agreementDate} onChange={set('agreementDate')} />
        </Field>
        <Field label="Agreement valid till" error={errors.agreementValidTill}>
          <Input
            type="date"
            value={form.agreementValidTill}
            min={form.agreementDate || undefined}
            onChange={set('agreementValidTill')}
            invalid={!!errors.agreementValidTill}
          />
        </Field>
        <Field label="Reporting manager">
          <Input value={form.reportingManager} onChange={set('reportingManager')} maxLength={100} />
        </Field>
        <Field label="Assigned team">
          <Input value={form.assignedTeam} onChange={set('assignedTeam')} maxLength={100} />
        </Field>
        <Field label="Contact email" error={errors.contactEmail}>
          <Input type="email" value={form.contactEmail} onChange={set('contactEmail')} invalid={!!errors.contactEmail} />
        </Field>
        <Field label="Contact mobile" error={errors.contactMobile} hint="10 digits, without +91">
          <Input
            inputMode="numeric"
            value={form.contactMobile}
            onChange={set('contactMobile')}
            invalid={!!errors.contactMobile}
            maxLength={10}
          />
        </Field>
      </div>
    </Modal>
  )
}

// ── Status change (POST /franchises/:id/status — transitions as the backend allows; Exited only via the exit workflow) ──
function StatusModal({ f, onClose, onSaved }: { f: ApiFranchise; onClose: () => void; onSaved: (f: ApiFranchise) => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const options = STATUS_FLOW[f.status] ?? []
  const [to, setTo] = useState<NetworkStatus | ''>('')
  const [reason, setReason] = useState('')
  const [errors, setErrors] = useState<{ to?: string; reason?: string }>({})
  const [busy, setBusy] = useState(false)
  const save = async () => {
    const e: typeof errors = {}
    if (!to) e.to = 'Select the new status'
    if (reason.trim().length < 5) e.reason = 'Enter a reason (at least 5 characters)'
    setErrors(e)
    if (Object.keys(e).length || !to) return
    setBusy(true)
    try {
      const next = await post<ApiFranchise>(`/franchises/${encodeURIComponent(f.frId)}/status`, { status: to, reason: reason.trim() })
      toast.success(`Status changed to ${to}`)
      onSaved(next)
    } catch (err) {
      toast.error('Could not change the status', message(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      title="Change status"
      description={`${f.name} is ${f.status}`}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={save} disabled={!options.length}>
            Save status
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="New status" required error={errors.to}>
          <Select
            value={to}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => (
              setTo(e.target.value as NetworkStatus),
              setErrors((x) => ({ ...x, to: undefined }))
            )}
            invalid={!!errors.to}
          >
            <option value="">Select status</option>
            {options.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reason" required error={errors.reason} hint="Recorded in the status history and the audit trail">
          <Textarea
            rows={3}
            value={reason}
            maxLength={300}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (
              setReason(e.target.value),
              setErrors((x) => ({ ...x, reason: undefined }))
            )}
            invalid={!!errors.reason}
          />
        </Field>
        <p className="text-xs text-muted">
          To close a franchise, use an{' '}
          <button
            type="button"
            className="text-brand-700 hover:underline"
            onClick={() => navigate(`/franchise/exits/new?fr=${encodeURIComponent(f.frId)}`)}
          >
            exit request
          </button>{' '}
          so its network is handed over first.
        </p>
      </div>
    </Modal>
  )
}
