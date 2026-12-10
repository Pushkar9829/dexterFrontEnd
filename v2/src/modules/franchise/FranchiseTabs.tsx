import { Fragment } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { COMPLETION_STEPS } from '@/data/network'
import { downloadCsv } from '@/lib/export'
import { Badge, Button, Card, CardHeader, DetailList, EmptyState, ErrorState, Loading } from '~/ds/ui'
import { useApi, type Page } from '~/lib/useApi'
import { fmtDate, fmtDateTime } from '~/lib/dates'
import { MASTER_VIEW_ONLY, csvDate, isForbidden, message, type ApiFranchise } from './shared'

// Franchise record tabs added for the client's layout (Legal, Accounts, SD, CLF, Apna App, Project, Team).
// Every tab is site-wise (one block per ATM site of the franchise) and reads existing endpoints only:
//   Legal     GET /sites?frId (site.legal tracks) + /legal/docs?frId (issued / shared links) + /legal/cheques?frId
//   Accounts  GET /finance/accounts/site-master/:frId
//   SD / CLF  GET /finance/sd?frId, /finance/clf?frId
//   Apna App  GET /apna-app?atmId=…
//   Project   GET /sites?frId (11-step completion pipeline)
//   Team      franchise record + GET /sites?frId (engineer, manager)
// A source the role cannot read (403) shows a "no access" note instead of the tab content.

type LegalTrack = { upload?: string; verification?: string; final?: string; updatedAt?: string }
type StepState = { status?: string; assignedTo?: string; updatedAt?: string; remark?: string }
type Person = { name?: string; mobile?: string; type?: string; empCode?: string; email?: string; department?: string; reportingManager?: string; assignedOn?: string; mappedOn?: string }
type SiteRow = {
  siteId: string
  atmId?: string
  location?: string
  district?: string
  state?: string
  plan?: string
  siteType?: string
  operational?: boolean
  legal?: Record<string, LegalTrack>
  steps?: Record<string, StepState>
  engineer?: Person
  manager?: Person
  projectStatus?: string
}
type LegalDoc = { docId: string; siteId: string; kind: string; status: string; updatedAt?: string }
type Cheque = { chequeId: string; siteId?: string; acknowledgement?: string; chequeEntries?: unknown[] }
type FinRec<D> = { recordId: string; siteId?: string; atmId?: string; status: string; data: D; updatedAt?: string }
type Acc = { bank?: string; accountNo?: string; ifsc?: string; status?: string; source?: string }
type MasterRow = { siteId: string; atmId: string; plan?: string; saving?: Acc; settlement?: Acc; wla?: Acc; payout?: Acc; missing: string[] }
type SdData = { amount?: number; transactionDate?: string; paymentDate?: string; paymentType?: string; txnNumber?: string; depositCategory?: string; sdStatus?: string; sdPlan?: string; hpyAccount?: string; frBankName?: string; accountHolder?: string; receiptNo?: string; transferTime?: string }
type ClfData = { clfStatus?: string; clfAmount?: number; hpyAccount?: string; hpyCode?: string; transactionDate?: string; paymentDate?: string; transferTime?: string; bankName?: string; beneficiaryName?: string; senderName?: string; nameAsPerPan?: string; utr?: string; settlementBank?: string; paymentType?: string }
type Apna = { appId?: string; sn?: string; atmId?: string; siteLoiNumber?: string; userId?: string; sharedStatus?: string; hasPassword?: boolean; pvcStatus?: string; remark?: string; createdAt?: string }

const rs = (p?: number) => (p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN')}`)
const mask = (a?: string) => (a ? (a.length > 4 ? `••${a.slice(-4)}` : a) : '')
const accText = (a?: Acc) => (a?.accountNo ? [a.bank, mask(a.accountNo)].filter(Boolean).join(' ') : '')

/** Loads a source; a 403 becomes `forbidden` so the tab can say so instead of an error. */
function useSource<T>(load: () => Promise<T>, deps: unknown[]) {
  return useApi(async () => {
    try {
      return { ok: true as const, data: await load() }
    } catch (e) {
      if (isForbidden(e)) return { ok: false as const, forbidden: true, error: '' }
      return { ok: false as const, forbidden: false, error: message(e) }
    }
  }, deps)
}
const useSites = (frId: string) => useSource(() => get<Page<SiteRow>>('/sites', { frId, limit: 200 }).then((p) => p.items), [frId])

function Gate<T>({ src, reload, children, what }: { src: { ok: true; data: T } | { ok: false; forbidden: boolean; error: string } | null; reload: () => void; children: (d: T) => React.ReactNode; what: string }) {
  if (!src) return <Loading />
  if (!src.ok) {
    if (src.forbidden)
      return (
        <Card>
          <EmptyState icon="lock" title={`No access to ${what}`} description="Your role cannot read this part of the record. Ask an admin if you need it." />
        </Card>
      )
    return <ErrorState message={src.error} onRetry={reload} />
  }
  return <>{children(src.data)}</>
}

const NoSites = ({ f }: { f: ApiFranchise }) => (
  <Card>
    <EmptyState icon="atm" title="No ATM sites under this franchise yet" description={f.tier === 'Franchise' ? 'Start the site installation from the application, then the site shows up here.' : 'Sites sit under the franchises in this network.'} />
  </Card>
)

/** A plain bordered grid: the client's sheets are compact tables with one header row. */
function Grid({ head, rows, minWidth = 720 }: { head: React.ReactNode[]; rows: React.ReactNode[][]; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[13px]" style={{ minWidth }}>
        <thead>
          <tr className="bg-surface-2">
            {head.map((h, i) => (
              <th key={i} className="border-b border-line px-3 py-2 text-left text-xs font-semibold whitespace-nowrap text-ink-soft">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2 align-top">
                  {c ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const SiteTitle = ({ s }: { s: { siteId: string; atmId?: string; location?: string } }) => (
  <Link to={`/master-data/sites/${encodeURIComponent(s.siteId)}`} className="text-brand-700 tabular-nums hover:underline">
    ATM {s.atmId || 'pending (Tech live)'} · Site {s.siteId}
  </Link>
)

// ── Legal ────────────────────────────────────────────────────────────────────────────────────────────────────────
const LEGAL_COLS = [
  { key: 'LOI', kind: 'LOI', label: 'LOI' },
  { key: 'Affidavit', kind: 'AFF', label: 'Affidavit' },
  { key: 'Agreement', kind: 'AGR', label: 'Agreement' },
  { key: 'PVC', kind: 'PVC', label: 'PVC' },
] as const
const LEGAL_TONE: Record<string, string> = { Done: 'success', Pending: 'warning', 'Link Shared': 'info', Shared: 'info', 'Under Review': 'info', 'Re-upload': 'danger', Rejected: 'danger', 'Not Applicable': 'neutral' }

/** Done / Link Shared / Under Review / Re-upload / Pending, from the site's legal track and the issued legal documents. */
function legalStatus(track: LegalTrack | undefined, docs: LegalDoc[], kind: string) {
  if (track?.final === 'Complete') return 'Done'
  const d = docs.filter((x) => x.kind === kind).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
  if (d?.status === 'Approved') return 'Done'
  if (d?.status === 'Action Required') return kind === 'AGR' ? 'Link Shared' : 'Shared'
  if (d?.status === 'Under Review' || track?.upload === 'Uploaded') return 'Under Review'
  if (d?.status === 'Resubmission Required' || track?.verification === 'Rejected' || track?.verification === 'Re-upload Required') return 'Re-upload'
  return 'Pending'
}
function chequeStatus(list: Cheque[]) {
  if (!list.length) return 'Pending'
  if (list.some((c) => c.acknowledgement === 'Acknowledged' || c.acknowledgement === 'Received')) return 'Done'
  if (list.every((c) => c.acknowledgement === 'Rejected')) return 'Rejected'
  return 'Pending'
}

export function LegalTab({ f }: { f: ApiFranchise }) {
  const sites = useSites(f.frId)
  const docs = useSource(() => get<Page<LegalDoc>>('/legal/docs', { frId: f.frId, limit: 200 }).then((p) => p.items), [f.frId])
  const cheques = useSource(() => get<Page<Cheque>>('/legal/cheques', { frId: f.frId, limit: 200 }).then((p) => p.items), [f.frId])
  return (
    <Gate src={sites.data} reload={sites.reload} what="the sites">
      {(list) =>
        !list.length ? (
          <NoSites f={f} />
        ) : (
          <Gate src={docs.data} reload={docs.reload} what="legal documents">
            {(allDocs) => {
              const allCheques = cheques.data?.ok ? cheques.data.data : []
              const rows = list.map((s) => {
                const d = allDocs.filter((x) => x.siteId === s.siteId)
                const st = LEGAL_COLS.map((c) => legalStatus(s.legal?.[c.key], d, c.kind))
                return { s, st: [...st, chequeStatus(allCheques.filter((c) => c.siteId === s.siteId))] }
              })
              const head = [...LEGAL_COLS.map((c) => c.label), 'Cheques']
              return (
                <Card className="overflow-hidden">
                  <CardHeader
                    title="Legal"
                    icon="scale"
                    description="Site-wise status of LOI, Affidavit, Agreement, PVC and Cheques"
                    action={
                      <Button size="sm" variant="ghost" icon="download" onClick={() => downloadCsv(`${f.frId}-legal-${csvDate()}`, ['Site ID', 'ATM ID', ...head], rows.map((r) => [r.s.siteId, r.s.atmId ?? '', ...r.st]))}>
                        Export CSV
                      </Button>
                    }
                  />
                  <Grid head={['Site', ...head]} rows={rows.map((r) => [<SiteTitle s={r.s} />, ...r.st.map((v) => <Badge tone={LEGAL_TONE[v] ?? 'neutral'}>{v}</Badge>)])} />
                  {!cheques.data?.ok && cheques.data ? <p className="px-4 py-2 text-[11px] text-muted">Cheque records could not be read for your role; Cheques shows Pending.</p> : null}
                  <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Done = verified and complete · Link Shared = agreement link sent to the franchise · Under Review = uploaded, waiting for Legal · Pending = nothing received yet. Update these from Legal &amp; Compliance or the site record’s Legal tab.</p>
                </Card>
              )
            }}
          </Gate>
        )
      }
    </Gate>
  )
}

// ── Accounts ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function AccountsTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const r = useSource(() => get<{ sites: MasterRow[] }>(`/finance/accounts/site-master/${encodeURIComponent(f.frId)}`).then((x) => x.sites), [f.frId])
  const cell = (a?: Acc) =>
    a?.accountNo ? (
      <span className="block">
        <span className="block tabular-nums">{accText(a)}</span>
        <span className="block text-[11px] text-muted">{[a.ifsc, a.status].filter(Boolean).join(' · ')}</span>
      </span>
    ) : (
      <span className="text-muted">Not mapped</span>
    )
  return (
    <Gate src={r.data} reload={r.reload} what="account mappings">
      {(list) =>
        !list.length ? (
          <NoSites f={f} />
        ) : (
          <Card className="overflow-hidden">
            <CardHeader
              title="Accounts"
              icon="landmark"
              description="Saving, settlement, WLA and payout account of every ATM site"
              action={
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => navigate('/finance/settlement-account')}>
                    Settlement account
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => navigate('/finance/payout-account')}>
                    Payout account
                  </Button>
                </span>
              }
            />
            <Grid
              minWidth={900}
              head={['Site', 'Saving account', 'Settlement account', 'WLA account', 'Payout account', 'Mapping']}
              rows={list.map((s) => [<SiteTitle s={s} />, cell(s.saving), cell(s.settlement), cell(s.wla), cell(s.payout), s.missing.length ? <Badge tone="warning">Missing: {s.missing.join(', ')}</Badge> : <Badge tone="success">Mapped</Badge>])}
            />
          </Card>
        )
      }
    </Gate>
  )
}

// ── SD ───────────────────────────────────────────────────────────────────────────────────────────────────────────
const FIN_TONE: Record<string, string> = { Draft: 'neutral', Submitted: 'info', Verified: 'indigo', Approved: 'success', Rejected: 'danger' }

export function SdTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const r = useSource(() => get<Page<FinRec<SdData>>>('/finance/security-deposits', { frId: f.frId, limit: 200 }).then((p) => p.items), [f.frId])
  return (
    <Gate src={r.data} reload={r.reload} what="security deposits">
      {(list) => {
        const approved = list.filter((x) => x.status === 'Approved').reduce((n, x) => n + (x.data.amount ?? 0), 0)
        return (
          <Card className="overflow-hidden">
            <CardHeader
              title="Security deposit"
              icon="shield"
              description={`${list.length} ${list.length === 1 ? 'record' : 'records'} · approved ${rs(approved)}`}
              action={
                <span className="flex gap-1">
                  {list.length ? (
                    <Button size="sm" variant="ghost" icon="download" onClick={() => downloadCsv(`${f.frId}-sd-${csvDate()}`, ['Record', 'Site ID', 'ATM ID', 'Plan', 'Category', 'Amount', 'Transaction date', 'Payment type', 'Txn no.', 'HPY account', 'FR bank', 'Account holder', 'SD status', 'Record status'], list.map((x) => [x.recordId, x.siteId ?? '', x.atmId ?? '', x.data.sdPlan ?? '', x.data.depositCategory ?? '', String((x.data.amount ?? 0) / 100), x.data.transactionDate ?? x.data.paymentDate ?? '', x.data.paymentType ?? '', x.data.txnNumber ?? '', x.data.hpyAccount ?? '', x.data.frBankName ?? '', x.data.accountHolder ?? '', x.data.sdStatus ?? '', x.status]))}>
                      Export CSV
                    </Button>
                  ) : null}
                  {MASTER_VIEW_ONLY ? null : (
                    <Button size="sm" variant="secondary" icon="plus" onClick={() => navigate('/finance/sd/new')}>
                      New SD entry
                    </Button>
                  )}
                </span>
              }
            />
            {!list.length ? (
              <EmptyState icon="shield" title="No security deposit recorded" description="SD entries need the site's WLA and payout accounts mapped first (Accounts tab)." />
            ) : (
              <Grid
                minWidth={1100}
                head={['Record', 'Site', 'Plan · category', 'Amount', 'Transaction date', 'Payment', 'HPY account', 'FR bank · holder', 'SD status', 'Status']}
                rows={list.map((x) => [
                  <Link to={`/finance/sd/${encodeURIComponent(x.recordId)}`} className="whitespace-nowrap text-brand-700 tabular-nums hover:underline">{x.recordId}</Link>,
                  <span className="tabular-nums whitespace-nowrap">{x.atmId ?? '—'} · {x.siteId ?? '—'}</span>,
                  [x.data.sdPlan, x.data.depositCategory].filter(Boolean).join(' · ') || '—',
                  <span className="tabular-nums">{rs(x.data.amount)}</span>,
                  x.data.transactionDate || x.data.paymentDate ? fmtDate(x.data.transactionDate ?? x.data.paymentDate!) : '—',
                  [x.data.paymentType, x.data.txnNumber].filter(Boolean).join(' · ') || '—',
                  <span className="tabular-nums">{x.data.hpyAccount || '—'}</span>,
                  [x.data.frBankName, x.data.accountHolder].filter(Boolean).join(' · ') || '—',
                  x.data.sdStatus ?? '—',
                  <Badge tone={FIN_TONE[x.status] ?? 'neutral'}>{x.status}</Badge>,
                ])}
              />
            )}
          </Card>
        )
      }}
    </Gate>
  )
}

// ── CLF ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const CLF_COUNTS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'] as const

/** CLF sheet as the client keeps it: one row per CLF count (1st–10th) for every ATM site. */
export function ClfTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const sites = useSites(f.frId)
  const r = useSource(() => get<Page<FinRec<ClfData>>>('/finance/clf', { frId: f.frId, limit: 200 }).then((p) => p.items), [f.frId])
  const head = ['CLF status', 'HPY account number', 'CLF amount', 'Payment date', 'Payment transfer time', 'FR bank name', 'Account holder name', 'NEFT / UTR / IMPS number', 'Settlement bank name', 'Record']
  return (
    <Gate src={r.data} reload={r.reload} what="CLF payments">
      {(list) => {
        // Sites from the site list (or, without Master Data access, from the CLF records themselves).
        const known = sites.data?.ok ? sites.data.data.map((s) => ({ siteId: s.siteId, atmId: s.atmId })) : []
        for (const x of list) if (x.siteId && !known.some((k) => k.siteId === x.siteId)) known.push({ siteId: x.siteId, atmId: x.atmId })
        if (!known.length) return <NoSites f={f} />
        const csvRows: string[][] = []
        return (
          <div className="flex flex-col gap-4">
            {known.map((s) => {
              const mine = list.filter((x) => x.siteId === s.siteId && x.status !== 'Rejected')
              const rows = CLF_COUNTS.map((c) => {
                const x = mine.filter((m) => m.data.clfStatus === c).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
                const d = x?.data
                const holder = d?.beneficiaryName || d?.nameAsPerPan || d?.senderName
                const day = d?.transactionDate ?? d?.paymentDate
                csvRows.push([s.siteId, s.atmId ?? '', c, d?.hpyAccount ?? '', d?.clfAmount != null ? String(d.clfAmount / 100) : '', day ?? '', d?.transferTime ?? '', d?.bankName ?? '', holder ?? '', d?.utr ?? '', d?.settlementBank ?? '', x ? `${x.recordId} (${x.status})` : ''])
                return [
                  <span className="font-medium">{c}</span>,
                  <span className="tabular-nums">{d?.hpyAccount || ''}</span>,
                  d ? <span className="tabular-nums">{rs(d.clfAmount)}</span> : '',
                  day ? fmtDate(day) : '',
                  d?.transferTime ?? '',
                  d?.bankName ?? '',
                  holder ?? '',
                  <span className="tabular-nums">{d?.utr ?? ''}</span>,
                  d?.settlementBank ?? '',
                  x ? (
                    <Link to={`/finance/clf/${encodeURIComponent(x.recordId)}`} className="whitespace-nowrap text-brand-700 hover:underline">
                      {x.recordId} <Badge tone={FIN_TONE[x.status] ?? 'neutral'}>{x.status}</Badge>
                    </Link>
                  ) : (
                    ''
                  ),
                ]
              })
              return (
                <Card key={s.siteId} className="overflow-hidden">
                  <CardHeader title={<SiteTitle s={s} />} icon="banknote" description={`${mine.length} of 10 CLF entries recorded`} />
                  <Grid minWidth={1250} head={head} rows={rows} />
                </Card>
              )
            })}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" icon="download" onClick={() => downloadCsv(`${f.frId}-clf-${csvDate()}`, ['Site ID', 'ATM ID', ...head], csvRows)}>
                Export CSV
              </Button>
              {MASTER_VIEW_ONLY ? null : (
                <Button size="sm" variant="secondary" icon="plus" onClick={() => navigate('/finance/clf/new')}>
                  New CLF entry
                </Button>
              )}
            </div>
          </div>
        )
      }}
    </Gate>
  )
}

// ── Apna App ─────────────────────────────────────────────────────────────────────────────────────────────────────
export function ApnaTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const sites = useSites(f.frId)
  const atms = sites.data?.ok ? sites.data.data.map((s) => s.atmId).filter((a): a is string => !!a) : []
  const apps = useSource(
    () => Promise.all(atms.map((atmId) => get<Page<Apna>>('/apna-app', { atmId, limit: 20 }).then((p) => p.items))).then((x) => x.flat()),
    [atms.join(',')],
  )
  return (
    <Gate src={sites.data} reload={sites.reload} what="the sites">
      {(list) =>
        !list.length ? (
          <NoSites f={f} />
        ) : (
          <Gate src={apps.data} reload={apps.reload} what="Apna app registrations">
            {(regs) => (
              <Card className="overflow-hidden">
                <CardHeader
                  title="Apna App"
                  icon="smartphone"
                  description="Apna app login of every ATM site"
                  action={
                    <Button size="sm" variant="ghost" iconRight="arrowRight" onClick={() => navigate('/franchise/apna-app')}>
                      Apna app register
                    </Button>
                  }
                />
                <Grid
                  minWidth={900}
                  head={['Site', 'Registration', 'User ID', 'Password', 'Shared status', 'PVC', 'Remark']}
                  rows={list.map((s) => {
                    const a = regs.find((x) => (x.atmId ?? '').toUpperCase() === (s.atmId ?? '').toUpperCase())
                    return [
                      <SiteTitle s={s} />,
                      a ? <span className="tabular-nums">{a.sn ?? a.appId}</span> : <Badge tone="warning">Not registered</Badge>,
                      a?.userId ?? '',
                      a ? (a.hasPassword ? 'Set' : <span className="text-muted">Not set</span>) : '',
                      a?.sharedStatus ? <Badge tone={/shared|done|yes/i.test(a.sharedStatus) ? 'success' : 'warning'}>{a.sharedStatus}</Badge> : '',
                      a?.pvcStatus ?? '',
                      a?.remark ?? '',
                    ]
                  })}
                />
              </Card>
            )}
          </Gate>
        )
      }
    </Gate>
  )
}

// ── Project ──────────────────────────────────────────────────────────────────────────────────────────────────────
const STEP_TONE: Record<string, string> = { Completed: 'success', 'In Progress': 'info', 'Email Submitted': 'info', Pending: 'warning', 'On Hold': 'danger', 'Not Started': 'neutral' }
const shortStep = (label: string) => label.split(' (')[0]

export function ProjectTab({ f }: { f: ApiFranchise }) {
  const sites = useSites(f.frId)
  return (
    <Gate src={sites.data} reload={sites.reload} what="the sites">
      {(list) =>
        !list.length ? (
          <NoSites f={f} />
        ) : (
          <div className="flex flex-col gap-4">
            {list.map((s) => {
              const done = COMPLETION_STEPS.filter((c) => s.steps?.[c.key]?.status === 'Completed').length
              return (
                <Card key={s.siteId} className="overflow-hidden">
                  <CardHeader
                    title={<SiteTitle s={s} />}
                    icon="listChecks"
                    description={`${done} of ${COMPLETION_STEPS.length} steps completed${s.plan ? ` · plan ${s.plan}` : ''}`}
                    action={s.operational ? <Badge tone="success" dot>Live</Badge> : <Badge>Not live</Badge>}
                  />
                  <Grid
                    minWidth={760}
                    head={['#', 'Step', 'Department', 'Status', 'Assigned to', 'Updated']}
                    rows={COMPLETION_STEPS.map((c, i) => {
                      const st = s.steps?.[c.key]
                      return [
                        <span className="tabular-nums text-muted">{i + 1}</span>,
                        <span title={c.label}>{shortStep(c.label)}</span>,
                        c.dept,
                        <Badge tone={STEP_TONE[st?.status ?? 'Not Started'] ?? 'neutral'}>{st?.status ?? 'Not Started'}</Badge>,
                        st?.assignedTo || 'Unassigned',
                        st?.updatedAt ? fmtDateTime(st.updatedAt) : '',
                      ]
                    })}
                  />
                </Card>
              )
            })}
          </div>
        )
      }
    </Gate>
  )
}

// ── Team ─────────────────────────────────────────────────────────────────────────────────────────────────────────
export function TeamTab({ f }: { f: ApiFranchise }) {
  const sites = useSites(f.frId)
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader title="Franchise team" icon="users" />
        <DetailList
          items={[
            { label: 'Owner', value: f.owner },
            { label: 'Reporting manager', value: f.reportingManager },
            { label: 'Assigned team', value: f.assignedTeam },
            { label: 'Created by', value: f.createdByName || f.createdBy },
            // client 09.12.2026: who sourced the franchise (from the registration form)
            { label: 'Sourced by', value: [(f as { dossier?: Record<string, string> }).dossier?.siteSourcedBy, (f as { dossier?: Record<string, string> }).dossier?.sourcingCode].filter(Boolean).join(' · ') || undefined },
          ]}
        />
      </Card>
      <Gate src={sites.data} reload={sites.reload} what="the sites">
        {(list) =>
          !list.length ? (
            <NoSites f={f} />
          ) : (
            <Card className="overflow-hidden">
              <CardHeader title="Site team" icon="users" description="Engineer and relationship manager mapped to every ATM site" />
              <Grid
                minWidth={900}
                head={['Site', 'Engineer', 'Engineer mobile', 'Manager', 'Manager contact', 'Department', 'Reporting to']}
                rows={list.map((s) => [
                  <SiteTitle s={s} />,
                  s.engineer?.name ? (
                    <span className="block">
                      <span className="block">{s.engineer.name}</span>
                      {s.engineer.type ? <span className="block text-[11px] text-muted">{s.engineer.type}</span> : null}
                    </span>
                  ) : (
                    <Badge tone="warning">Not mapped</Badge>
                  ),
                  <span className="tabular-nums">{s.engineer?.mobile ?? ''}</span>,
                  s.manager?.name ? (
                    <span className="block">
                      <span className="block">{s.manager.name}</span>
                      {s.manager.empCode ? <span className="block text-[11px] text-muted">{s.manager.empCode}</span> : null}
                    </span>
                  ) : (
                    <Badge tone="warning">Not mapped</Badge>
                  ),
                  <Fragment>
                    <span className="block tabular-nums">{s.manager?.mobile ?? ''}</span>
                    <span className="block text-[11px] text-muted">{s.manager?.email ?? ''}</span>
                  </Fragment>,
                  s.manager?.department ?? '',
                  s.manager?.reportingManager ?? '',
                ])}
              />
            </Card>
          )
        }
      </Gate>
    </div>
  )
}
