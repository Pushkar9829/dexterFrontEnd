import { textOrNone as str } from '@/lib/helpers'
import { accessCan } from '@/lib/access'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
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
  Loading,
  PageHeader,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate, fmtDateTime, rupees } from '@/lib/dates'
import { canReadPayout } from '@/shell/serverGates'
import { NeedsBackend } from '@/modules/common/NeedsBackend'
import { EditModal, Overview } from './FranchiseRecord'
import {
  MASTER_VIEW_ONLY,
  csvDate,
  isForbidden,
  KYC_LABEL,
  maskTail,
  message,
  parentText,
  TIER_LONG,
  useMyRole,
  useRights,
  type ApiFranchise,
  type AppStatus,
  type KycCase,
  type ParentRef,
} from './shared'
import { Strip, StripItem } from '@/ds/Strip'
import { TIER_CODE } from '@/data/network'

// Franchise dossier (/franchise/master-data/:id/dossier) built from server records only. The current app's dossier
// form was stored in the browser and filled with generated sample values; here every section reads a real endpoint
// and a section the user's role cannot read (403) is left out:
//   Profile        GET /franchises/:id                          (Franchise › View)
//   Application    GET /onboarding/applications?frId=…, /:appId (Onboarding › View) — the form that created the franchise
//   KYC            GET /onboarding/kyc?franchiseId=… (+ the application's case)
//   Sites          GET /sites?frId=…
//   Legal          GET /legal/docs?frId=…                       (Legal › View)
//   Deposits       GET /finance/security-deposits?frId=…        (Finance › View)
//   Transfers      GET /transfers?subjectId=…, GET /exits?frId=…
//   Payouts        GET /payout/history?frId=…                   (payout view roles)
// The v1 sections with no server source (shop dimensions, CRA and nearby ATMs, site images / office use) are not shown.
// ?section= picks a section (its key, or its 1-based number as in the old links); ?edit=1 opens "Edit details"
// (PATCH /franchises/:id, same rights as the franchise record). Without a backend (mock mode) the current dossier is shown.

type Res<T> = { ok: true; data: T } | { ok: false; forbidden: boolean; notFound?: boolean; error: string }
async function attempt<T>(fn: () => Promise<T>): Promise<Res<T>> {
  try {
    return { ok: true, data: await fn() }
  } catch (e) {
    return { ok: false, forbidden: isForbidden(e), notFound: (e as { status?: number }).status === 404, error: message(e) }
  }
}

type App = {
  appId: string
  applicantName: string
  applicantEmail?: string
  type: string
  status: AppStatus
  form: Record<string, unknown>
  state?: string
  city?: string
  source?: string
  kycCaseId?: string
  decision?: { by: string; at: string; reason?: string }
  submittedAt?: string
}
type Site = {
  siteId: string
  atmId?: string
  location?: string
  state?: string
  district?: string
  siteType?: string
  installation?: string
  operational?: boolean
}
type LegalDoc = {
  docId: string
  siteId: string
  atmId?: string
  kind: string
  status: string
  version: string
  dueDate?: string
  updatedAt?: string
}
type Deposit = {
  recordId: string
  status: string
  siteId?: string
  atmId?: string
  data: {
    amount?: number
    paymentDate?: string
    paymentType?: string
    depositCategory?: string
    sdStatus?: string
    receiptNo?: string
    txnNumber?: string
  }
}
type Transfer = {
  transferId: string
  type: string
  scope: string
  status: string
  requestedOn: string
  current?: ParentRef
  next?: ParentRef
  effectiveDate?: string
}
type Exit = { exitId: string; status: string; requestedOn: string; reason: string; networkTo?: ParentRef; effectiveDate?: string }
type Payouts = {
  items: { month: string; atmId: string; net?: number; pay?: string; utrStatus?: string }[]
  totals: { lines: number; net: number; paid: number }
}

export default function DossierRoute() {
  return apiEnabled ? <FranchiseDossier /> : <NeedsBackend />
}

function FranchiseDossier() {
  const { id = '' } = useParams()
  const frId = decodeURIComponent(id)
  const enc = encodeURIComponent(frId)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const allowFr = useRights('Franchise')
  const role = useMyRole()
  // Same rule as the franchise record's "Edit details" (server: Franchise › Edit).
  const canEdit =
    !MASTER_VIEW_ONLY &&
    accessCan('franchise.master', 'Edit', () => allowFr('Edit') && !['Franchisee', 'Engineer', 'MIS Team'].includes(role), role)
  const [editing, setEditing] = useState(() => params.get('edit') === '1')

  const fr = useApi(() => attempt(() => get<ApiFranchise>(`/franchises/${enc}`)), [frId])
  const app = useApi(
    () =>
      attempt(async () => {
        const page = await get<Page<App>>('/onboarding/applications', { frId, limit: 1 })
        const first = page.items[0]
        return first ? get<App>(`/onboarding/applications/${encodeURIComponent(first.appId)}`) : null
      }),
    [frId],
  )
  const appCase = app.data?.ok ? app.data.data?.kycCaseId : undefined
  const kyc = useApi(
    () =>
      attempt(async () => {
        const own = (await get<Page<KycCase>>('/onboarding/kyc', { franchiseId: frId, limit: 50 })).items
        const extra =
          appCase && !own.some((k) => k.caseId === appCase) ? [await get<KycCase>(`/onboarding/kyc/${encodeURIComponent(appCase)}`)] : []
        return [...own, ...extra].sort((a, b) => (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))
      }),
    [frId, appCase],
  )
  const sites = useApi(() => attempt(() => get<Page<Site>>('/sites', { frId, limit: 25 })), [frId])
  const legal = useApi(() => attempt(() => get<Page<LegalDoc>>('/legal/docs', { frId, limit: 100, sort: 'siteId' })), [frId])
  const deposits = useApi(() => attempt(() => get<Page<Deposit>>('/finance/security-deposits', { frId, limit: 50 })), [frId])
  const moves = useApi(
    () =>
      attempt(async () => ({
        transfers: (await get<Page<Transfer>>('/transfers', { subjectId: frId, limit: 50 })).items,
        exits: (await get<Page<Exit>>('/exits', { frId, limit: 50 })).items,
      })),
    [frId],
  )
  // /payout/* answers only the payout readers; other roles skip the call and the section stays hidden (as on a 403).
  const payoutRole = canReadPayout(role)
  const payouts = useApi(
    (): Promise<Res<Payouts>> =>
      payoutRole ? attempt(() => get<Payouts>('/payout/history', { frId })) : Promise.resolve({ ok: false, forbidden: true, error: '' }),
    [frId, payoutRole],
  )

  const back = [
    { label: 'Master data', to: '/franchise/master-data' },
    { label: frId, to: `/franchise/master-data/${enc}` },
  ]
  if (fr.error) return <ErrorState message={fr.error} onRetry={fr.reload} />
  if (!fr.data) return <Loading label="Loading dossier…" />
  if (!fr.data.ok) {
    const d = fr.data
    const notFound = !!d.notFound
    return (
      <div>
        <PageHeader title="Dossier" breadcrumbs={back} />
        {d.forbidden ? (
          <EmptyState
            icon="lock"
            title="You cannot open this franchise"
            description="Your role has no access to this franchise record (Franchise › View or data scope). Ask an admin if you need it."
            action={
              <Link to="/franchise/master-data" className="text-body text-brand-700 hover:underline">
                Back to franchises
              </Link>
            }
          />
        ) : notFound ? (
          <EmptyState
            icon="search"
            title={`Franchise ${frId} not found`}
            description="It may have been removed, or the link is wrong."
            action={
              <Link to="/franchise/master-data" className="text-body text-brand-700 hover:underline">
                Back to franchises
              </Link>
            }
          />
        ) : (
          <ErrorState message={d.error} onRetry={fr.reload} />
        )}
      </div>
    )
  }
  const f = fr.data.data
  const isMaster = f.tier !== 'Franchise'

  // A section is listed unless its source answered 403 (no right / out of scope).
  const hidden = (r: { data: Res<unknown> | null }) => !!r.data && !r.data.ok && r.data.forbidden
  const sections = [
    { key: 'profile', label: 'Profile', show: true },
    { key: 'application', label: isMaster ? 'Application & territory' : 'Application & site', show: !hidden(app) },
    { key: 'kyc', label: 'KYC', show: !hidden(kyc) },
    { key: 'sites', label: 'Sites', show: !hidden(sites) },
    { key: 'legal', label: 'Legal documents', show: !hidden(legal) },
    { key: 'deposits', label: 'Security deposits', show: !hidden(deposits) },
    { key: 'transfers', label: 'Transfers & exits', show: !hidden(moves) },
    { key: 'payouts', label: 'Payouts', show: !hidden(payouts) },
  ].filter((s) => s.show)
  const raw = params.get('section') ?? ''
  const byNumber = /^\d+$/.test(raw) ? sections[Math.min(sections.length, Math.max(1, Number(raw))) - 1]?.key : undefined
  const section = sections.find((s) => s.key === raw)?.key ?? byNumber ?? 'profile'
  const goto = (key: string) => {
    const next = new URLSearchParams(params)
    next.set('section', key)
    setParams(next, { replace: true })
  }
  const closeEdit = () => {
    setEditing(false)
    if (params.has('edit')) {
      const next = new URLSearchParams(params)
      next.delete('edit')
      setParams(next, { replace: true })
    }
  }

  const exportCsv = () => {
    const a = app.data?.ok ? app.data.data : null
    const k = kyc.data?.ok ? kyc.data.data[0] : undefined
    const rows: string[][] = [
      ['Profile', 'Franchise ID', f.frId],
      ['Profile', 'Name', f.name],
      ['Profile', 'Tier', TIER_LONG[f.tier]],
      ['Profile', 'Code', f.code],
      ['Profile', 'Parent', parentText(f.parent)],
      ['Profile', 'State', f.state],
      ['Profile', 'City / district', f.city],
      ['Profile', 'Status', f.status],
      ['Profile', 'KYC', f.kyc],
      ['Profile', 'Agreement no.', f.agreementNo ?? ''],
      ['Profile', 'Contact email', f.contactEmail ?? ''],
      ['Profile', 'Contact mobile', f.contactMobile ?? ''],
      ...(a
        ? [
            ['Application', 'Application ID', a.appId],
            ['Application', 'Applicant', a.applicantName],
            ['Application', 'Status', a.status],
            ...applicationRows(a, isMaster).map(([label, v]) => ['Application', label, v ?? '']),
          ]
        : []),
      ...(k
        ? [
            ['KYC', 'Case', k.caseId],
            ['KYC', 'Status', k.status],
            ['KYC', 'PAN', k.fields?.pan ?? ''],
            ['KYC', 'Name on PAN', k.fields?.nameOnPan ?? ''],
            ['KYC', 'Entity type', k.fields?.entityType ?? ''],
            ['KYC', 'Aadhaar', k.fields?.aadhaarLast4 ? `XXXX XXXX ${k.fields.aadhaarLast4}` : ''],
          ]
        : []),
    ]
    downloadCsv(`${f.frId}-dossier-${csvDate()}`, ['Section', 'Field', 'Value'], rows)
  }

  return (
    <div data-crisp-page className={`print:p-0 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Dossier"
        breadcrumbs={back}
        meta={
          <>
            <Badge tone="indigo">{TIER_CODE[f.tier]}</Badge>
            <StatusBadge value={f.status} />
          </>
        }
        actions={
          <span className="flex flex-wrap gap-2 print:hidden">
            <Button variant="secondary" size="sm" icon="printer" onClick={() => window.print()}>
              Print
            </Button>
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
              Export CSV
            </Button>
            {canEdit && f.status !== 'Exited' ? (
              <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setEditing(true)}>
                Edit details
              </Button>
            ) : null}
          </span>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted tabular-nums">
        {f.name} · {f.frId} · {f.code} · {TIER_LONG[f.tier]} · {f.city}, {f.state} · {(f.atms ?? 0).toLocaleString('en-IN')} ATMs
      </p>

      <div className="mb-3 print:hidden">
        <Tabs inline value={section} onChange={goto} tabs={sections.map((s) => ({ value: s.key, label: s.label }))} />
      </div>

      {section === 'profile' ? <Overview f={f} /> : null}
      {section === 'application' ? <ApplicationSection res={app.data} reload={app.reload} isMaster={isMaster} /> : null}
      {section === 'kyc' ? <KycSection res={kyc.data} reload={kyc.reload} f={f} /> : null}
      {section === 'sites' ? (
        <Section res={sites.data} reload={sites.reload}>
          {(p) => (
            <Card className="overflow-hidden">
              <CardHeader
                title="Sites"
                icon="atm"
                description={`${p.total.toLocaleString('en-IN')} ${p.total === 1 ? 'site' : 'sites'}${p.total > p.items.length ? ` · first ${p.items.length} shown` : ''}`}
                action={
                  <Button
                    size="sm"
                    variant="ghost"
                    iconRight="arrowRight"
                    onClick={() => navigate(`/franchise/master-data/${enc}?tab=sites`)}
                  >
                    All sites
                  </Button>
                }
              />
              <DataTable
                rows={p.items}
                rowKey={(s: Site) => s.siteId}
                onRowClick={(s: Site) => navigate(`/projects/site-master/${encodeURIComponent(s.siteId)}`)}
                minWidth={760}
                empty={<EmptyState icon="inbox" title="No sites for this franchise" />}
                columns={[
                  {
                    key: 'site',
                    header: 'Site',
                    cell: (s: Site) => (
                      <span className="block">
                        <span className="block font-medium tabular-nums">{s.siteId}</span>
                        <span className="block text-caption text-muted tabular-nums">{s.atmId ?? '—'}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'loc',
                    header: 'Location',
                    cell: (s: Site) => (
                      <span className="block max-w-[20rem] truncate" title={s.location}>
                        {s.location ?? '—'}
                      </span>
                    ),
                  },
                  { key: 'area', header: 'District / state', cell: (s: Site) => [s.district, s.state].filter(Boolean).join(', ') || '—' },
                  { key: 'type', header: 'Type', cell: (s: Site) => s.siteType ?? '—' },
                  {
                    key: 'op',
                    header: 'Operational',
                    cell: (s: Site) =>
                      s.operational ? (
                        <Badge tone="success" dot>
                          Live
                        </Badge>
                      ) : (
                        <Badge>Not live</Badge>
                      ),
                  },
                ]}
              />
            </Card>
          )}
        </Section>
      ) : null}
      {section === 'legal' ? (
        <Section res={legal.data} reload={legal.reload}>
          {(p) => (
            <Card className="overflow-hidden">
              <CardHeader title="Legal documents" icon="fileText" description={`${p.total} ${p.total === 1 ? 'document' : 'documents'}`} />
              <DataTable
                rows={p.items}
                rowKey={(d: LegalDoc) => d.docId}
                minWidth={760}
                empty={<EmptyState icon="inbox" title="No legal documents for this franchise" />}
                columns={[
                  {
                    key: 'doc',
                    header: 'Document',
                    cell: (d: LegalDoc) => (
                      <span className="block">
                        <span className="block font-medium">{d.kind}</span>
                        <span className="block text-caption text-muted tabular-nums">{d.docId}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'site',
                    header: 'Site',
                    cell: (d: LegalDoc) => (
                      <span className="tabular-nums">
                        {d.siteId}
                        {d.atmId ? ` · ${d.atmId}` : ''}
                      </span>
                    ),
                  },
                  { key: 'ver', header: 'Version', cell: (d: LegalDoc) => d.version || '—' },
                  { key: 'due', header: 'Due', cell: (d: LegalDoc) => (d.dueDate ? fmtDate(d.dueDate) : '—') },
                  { key: 'status', header: 'Status', cell: (d: LegalDoc) => <StatusBadge value={d.status} /> },
                ]}
              />
            </Card>
          )}
        </Section>
      ) : null}
      {section === 'deposits' ? (
        <Section res={deposits.data} reload={deposits.reload}>
          {(p) => (
            <Card className="overflow-hidden">
              <CardHeader
                title="Security deposits"
                icon="shield"
                description={`${p.total} ${p.total === 1 ? 'record' : 'records'}`}
                action={
                  <Button size="sm" variant="ghost" iconRight="arrowRight" onClick={() => navigate(`/finance/sd?franchiseeNo=${enc}`)}>
                    SD register
                  </Button>
                }
              />
              <DataTable
                rows={p.items}
                rowKey={(d: Deposit) => d.recordId}
                minWidth={760}
                empty={<EmptyState icon="inbox" title="No security deposits recorded" />}
                columns={[
                  {
                    key: 'id',
                    header: 'Record',
                    cell: (d: Deposit) => (
                      <span className="block">
                        <span className="block font-medium tabular-nums">{d.recordId}</span>
                        <span className="block text-caption text-muted">{d.data.receiptNo ?? ''}</span>
                      </span>
                    ),
                  },
                  {
                    key: 'site',
                    header: 'Site',
                    cell: (d: Deposit) => (
                      <span className="tabular-nums">
                        {d.siteId ?? '—'}
                        {d.atmId ? ` · ${d.atmId}` : ''}
                      </span>
                    ),
                  },
                  { key: 'cat', header: 'Category', cell: (d: Deposit) => d.data.depositCategory ?? '—' },
                  {
                    key: 'paid',
                    header: 'Paid',
                    cell: (d: Deposit) => (
                      <span className="whitespace-nowrap">
                        {d.data.paymentDate ? fmtDate(d.data.paymentDate) : '—'}
                        {d.data.paymentType ? ` · ${d.data.paymentType}` : ''}
                      </span>
                    ),
                  },
                  {
                    key: 'amt',
                    header: 'Amount',
                    align: 'right',
                    cell: (d: Deposit) => <span className="tabular-nums">{rupees(d.data.amount)}</span>,
                  },
                  { key: 'sd', header: 'SD status', cell: (d: Deposit) => d.data.sdStatus ?? '—' },
                  { key: 'status', header: 'Record', cell: (d: Deposit) => <StatusBadge value={d.status} /> },
                ]}
              />
            </Card>
          )}
        </Section>
      ) : null}
      {section === 'transfers' ? (
        <Section res={moves.data} reload={moves.reload}>
          {(m) => (
            <div className="flex flex-col gap-4">
              <Card className="overflow-hidden">
                <CardHeader
                  title="Transfers"
                  icon="arrowLeftRight"
                  description={`${m.transfers.length} ${m.transfers.length === 1 ? 'transfer' : 'transfers'}`}
                />
                <DataTable
                  rows={m.transfers}
                  rowKey={(t: Transfer) => t.transferId}
                  onRowClick={(t: Transfer) => navigate(`/franchise/mapping/${encodeURIComponent(t.transferId)}`)}
                  minWidth={760}
                  empty={<EmptyState icon="inbox" title="No transfers for this franchise" />}
                  columns={[
                    {
                      key: 'id',
                      header: 'Transfer',
                      cell: (t: Transfer) => (
                        <span className="block">
                          <span className="block font-medium tabular-nums">{t.transferId}</span>
                          <span className="block text-caption text-muted">
                            {t.type} · {t.scope}
                          </span>
                        </span>
                      ),
                    },
                    {
                      key: 'ft',
                      header: 'From → to',
                      cell: (t: Transfer) => (
                        <span className="block max-w-[22rem] truncate">
                          {parentText(t.current)} → {parentText(t.next)}
                        </span>
                      ),
                    },
                    { key: 'on', header: 'Requested', cell: (t: Transfer) => fmtDate(t.requestedOn) },
                    { key: 'eff', header: 'Effective', cell: (t: Transfer) => (t.effectiveDate ? fmtDate(t.effectiveDate) : '—') },
                    { key: 'status', header: 'Status', cell: (t: Transfer) => <StatusBadge value={t.status} /> },
                  ]}
                />
              </Card>
              <Card className="overflow-hidden">
                <CardHeader
                  title="Exit requests"
                  icon="logOut"
                  description={`${m.exits.length} ${m.exits.length === 1 ? 'request' : 'requests'}`}
                />
                <DataTable
                  rows={m.exits}
                  rowKey={(e: Exit) => e.exitId}
                  onRowClick={(e: Exit) => navigate(`/franchise/exits/${encodeURIComponent(e.exitId)}`)}
                  minWidth={700}
                  empty={<EmptyState icon="inbox" title="No exit requests" />}
                  columns={[
                    { key: 'id', header: 'Exit', cell: (e: Exit) => <span className="font-medium tabular-nums">{e.exitId}</span> },
                    {
                      key: 'reason',
                      header: 'Reason',
                      cell: (e: Exit) => (
                        <span className="block max-w-[22rem] truncate" title={e.reason}>
                          {e.reason}
                        </span>
                      ),
                    },
                    { key: 'to', header: 'Network to', cell: (e: Exit) => parentText(e.networkTo) },
                    { key: 'on', header: 'Requested', cell: (e: Exit) => fmtDate(e.requestedOn) },
                    { key: 'status', header: 'Status', cell: (e: Exit) => <StatusBadge value={e.status} /> },
                  ]}
                />
              </Card>
            </div>
          )}
        </Section>
      ) : null}
      {section === 'payouts' ? (
        <Section res={payouts.data} reload={payouts.reload}>
          {(p) => (
            <div className="flex flex-col gap-4">
              <Strip>
                <StripItem label="Payout lines" value={p.totals.lines.toLocaleString('en-IN')} />
                <StripItem label="Net payout" value={rupees(p.totals.net)} />
                <StripItem label="Paid (UTR reconciled)" value={rupees(p.totals.paid)} />
              </Strip>
              <Card className="overflow-hidden">
                <CardHeader title="Recent payout lines" icon="wallet" description="Latest 500 lines of batches that were not rejected" />
                <DataTable
                  rows={p.items.slice(0, 50)}
                  rowKey={(l: Payouts['items'][number]) => `${l.month}-${l.atmId}`}
                  minWidth={600}
                  empty={<EmptyState icon="inbox" title="No payouts for this franchise yet" />}
                  columns={[
                    { key: 'm', header: 'Month', cell: (l: Payouts['items'][number]) => l.month },
                    { key: 'atm', header: 'ATM', cell: (l: Payouts['items'][number]) => <span className="tabular-nums">{l.atmId}</span> },
                    {
                      key: 'net',
                      header: 'Net',
                      align: 'right',
                      cell: (l: Payouts['items'][number]) => <span className="tabular-nums">{rupees(l.net)}</span>,
                    },
                    {
                      key: 'pay',
                      header: 'Payment',
                      cell: (l: Payouts['items'][number]) => [l.pay, l.utrStatus].filter(Boolean).join(' · ') || '—',
                    },
                  ]}
                />
              </Card>
            </div>
          )}
        </Section>
      ) : null}

      {editing && canEdit && f.status !== 'Exited' ? (
        <EditModal
          f={f}
          onClose={closeEdit}
          onSaved={(next) => {
            fr.setData({ ok: true, data: next })
            closeEdit()
          }}
        />
      ) : null}
    </div>
  )
}

/** Loading / error / content for one section's source. */
function Section<T>({ res, reload, children }: { res: Res<T> | null; reload: () => void; children: (data: T) => React.ReactNode }) {
  if (!res) return <Loading />
  if (!res.ok) return <ErrorState message={res.error} onRetry={reload} />
  return <>{children(res.data)}</>
}

function applicationRows(a: App, isMaster: boolean): [string, string | undefined][] {
  const f = a.form
  return isMaster
    ? [
        ['Franchise name', str(f.franchiseName) ?? a.applicantName],
        ['Category', str(f.franchiseCategory)],
        ['Legal business name', str(f.legalBusinessName)],
        ['Applicant type', str(f.applicantType) ?? str(f.businessType)],
        ['Contact number', str(f.contactNumber) ?? str(f.businessMobile)],
        ['Email', str(f.email) ?? str(f.businessEmail) ?? a.applicantEmail],
        ['Territory type', str(f.territoryType)],
        ['State', str(f.state) ?? a.state],
        ['Region / zone', str(f.regionZone)],
        ['District', str(f.district) ?? a.city],
        ['Operational territory', str(f.proposedOperationalTerritory)],
        ['Exclusivity', str(f.territoryExclusivity)],
      ]
    : [
        ['Franchise name', str(f.franchiseName) ?? a.applicantName],
        ['Shop owner', str(f.shopOwnerName)],
        ['Business type', str(f.businessType)],
        ['Contact number', str(f.contactNumber)],
        ['Email', str(f.email) ?? a.applicantEmail],
        ['Correspondence address', [f.corrAddress, f.corrDistrict, f.corrState, f.corrPin].filter(Boolean).join(', ') || undefined],
        ['Site name', str(f.siteName)],
        ['Site ID', str(f.siteNumber)],
        ['Existing ATM ID', str(f.existingAtmId)],
        ['Site address', str(f.siteAddress)],
        ['City / district', [f.city, f.district].filter(Boolean).join(' / ') || a.city],
        ['State · PIN', [f.state ?? a.state, f.pinCode].filter(Boolean).join(' · ') || undefined],
        ['Site type · TIS', [f.siteType, f.tisType].filter(Boolean).join(' · ') || undefined],
        ['Project · plan', [f.projectType, f.plan].filter(Boolean).join(' · ') || undefined],
      ]
}

function ApplicationSection({ res, reload, isMaster }: { res: Res<App | null> | null; reload: () => void; isMaster: boolean }) {
  return (
    <Section res={res} reload={reload}>
      {(a) =>
        !a ? (
          <Card>
            <EmptyState
              icon="fileText"
              title="No application on record"
              description="This franchise was not created from an onboarding application (for example, it was imported or registered directly), so there is no application form to show."
            />
          </Card>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Application"
                icon="fileText"
                action={
                  <Link className="text-body text-brand-700 hover:underline" to={`/franchise/registrations/${encodeURIComponent(a.appId)}`}>
                    Open the application
                  </Link>
                }
              />
              <DetailList
                items={[
                  { label: 'Application ID', value: <span className="tabular-nums">{a.appId}</span> },
                  { label: 'Applicant', value: a.applicantName },
                  { label: 'Type', value: a.type },
                  { label: 'Status', value: a.status },
                  { label: 'Submitted', value: a.submittedAt ? fmtDateTime(a.submittedAt) : undefined },
                  { label: 'Decision', value: a.decision ? `${a.decision.by}, ${fmtDateTime(a.decision.at)}` : undefined },
                  { label: 'Source', value: a.source ?? str(a.form.applicationSource) },
                  { label: 'Sourced by', value: str(a.form.sourcedBy) },
                ]}
              />
            </Card>
            <Card>
              <CardHeader title={isMaster ? 'Applicant & territory' : 'Applicant & site'} icon={isMaster ? 'mapPin' : 'atm'} />
              <DetailList items={applicationRows(a, isMaster).map(([label, value]) => ({ label, value }))} />
            </Card>
            <Card>
              <CardHeader title="Bank" icon="landmark" description="As given in the application (account number masked)" />
              <DetailList
                items={[
                  { label: 'Bank', value: str(a.form.bankName) },
                  { label: 'Branch', value: str(a.form.branchName) },
                  {
                    label: 'Account number',
                    value: str(a.form.accountNumber) ? (
                      <span className="tabular-nums">{maskTail(String(a.form.accountNumber))}</span>
                    ) : undefined,
                  },
                  { label: 'IFSC', value: str(a.form.ifsc) },
                  { label: 'Name on cheque', value: str(a.form.nameOnCheque) },
                ]}
              />
            </Card>
          </div>
        )
      }
    </Section>
  )
}

function KycSection({ res, reload, f }: { res: Res<KycCase[]> | null; reload: () => void; f: ApiFranchise }) {
  const navigate = useNavigate()
  return (
    <Section res={res} reload={reload}>
      {(cases) => {
        const k = cases[0]
        return (
          <div className="flex flex-col gap-4">
            {!k ? (
              <Card>
                <EmptyState
                  icon="checkCircle"
                  title="No KYC case for this franchise"
                  description={`KYC status on the franchise record: ${f.kyc}.`}
                />
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader
                    title="Latest KYC case"
                    icon="checkCircle"
                    action={
                      <Link className="text-body text-brand-700 hover:underline" to={`/franchise/kyc/${encodeURIComponent(k.caseId)}`}>
                        Open the case
                      </Link>
                    }
                  />
                  <DetailList
                    items={[
                      { label: 'Case', value: <span className="tabular-nums">{k.caseId}</span> },
                      { label: 'Status', value: <StatusBadge value={k.status} label={KYC_LABEL[k.status]} /> },
                      { label: 'Submitted', value: fmtDateTime(k.submittedAt) },
                      {
                        label: 'Documents',
                        value: `${(k.docs ?? []).filter((d) => d.versions?.length).length} uploaded · ${(k.docs ?? []).filter((d) => d.checked).length} checked`,
                      },
                      { label: 'PAN check', value: k.api ? `${k.api.panStatus ?? 'Done'} · name match ${k.api.nameMatch}%` : 'Not run' },
                      {
                        label: 'Decision',
                        value: k.decision
                          ? `${k.decision.by}, ${fmtDateTime(k.decision.at)}${k.decision.reason ? ` · ${k.decision.reason}` : ''}`
                          : undefined,
                      },
                    ]}
                  />
                </Card>
                <Card>
                  <CardHeader title="Identity details" icon="user" />
                  <DetailList
                    items={[
                      { label: 'PAN', value: <span className="tabular-nums">{k.fields?.pan}</span> },
                      { label: 'Entity type', value: k.fields?.entityType },
                      { label: 'Name on PAN', value: k.fields?.nameOnPan },
                      { label: "Father's name", value: k.fields?.fatherName },
                      { label: 'Date of birth', value: k.fields?.dob ? fmtDate(k.fields.dob) : undefined },
                      {
                        label: 'Aadhaar',
                        value: k.fields?.aadhaarLast4 ? <span className="tabular-nums">•••• •••• {k.fields.aadhaarLast4}</span> : undefined,
                      },
                      { label: 'Address', value: k.fields?.address },
                    ]}
                  />
                </Card>
              </div>
            )}
            {cases.length > 1 ? (
              <Card className="overflow-hidden">
                <CardHeader title="All KYC cases" icon="history" />
                <DataTable
                  rows={cases}
                  rowKey={(c: KycCase) => c.caseId}
                  onRowClick={(c: KycCase) => navigate(`/franchise/kyc/${encodeURIComponent(c.caseId)}`)}
                  minWidth={600}
                  columns={[
                    { key: 'case', header: 'Case', cell: (c: KycCase) => <span className="tabular-nums">{c.caseId}</span> },
                    { key: 'pan', header: 'PAN', cell: (c: KycCase) => <span className="tabular-nums">{c.fields?.pan ?? '—'}</span> },
                    { key: 'sub', header: 'Submitted', cell: (c: KycCase) => fmtDateTime(c.submittedAt) },
                    { key: 'status', header: 'Status', cell: (c: KycCase) => <StatusBadge value={c.status} label={KYC_LABEL[c.status]} /> },
                  ]}
                />
              </Card>
            ) : null}
            {f.kyc !== 'Verified' && !k ? (
              <Alert tone="info">KYC cases are opened from the franchise record (KYC tab) or the KYC queue.</Alert>
            ) : null}
          </div>
        )
      }}
    </Section>
  )
}
