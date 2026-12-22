import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { COMPLETION_STEPS } from '@/data/network'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Badge, Button, Card, CardHeader, DetailList, EmptyState, ErrorState, Loading } from '@/ds/ui'
import { useApi, type Page } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { MASTER_VIEW_ONLY, csvDate, isForbidden, message, type ApiFranchise } from './shared'
import type { Report } from './FranchiseReport'
import { fromPaise } from '@/lib/format'
import { Table } from '@/ds/Table'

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
type Person = {
  name?: string
  mobile?: string
  type?: string
  empCode?: string
  email?: string
  department?: string
  reportingManager?: string
  assignedOn?: string
  mappedOn?: string
}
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
type MasterRow = {
  siteId: string
  atmId: string
  plan?: string
  saving?: Acc
  settlement?: Acc
  wla?: Acc
  payout?: Acc
  missing: string[]
}
type SdData = {
  amount?: number
  transactionDate?: string
  paymentDate?: string
  paymentType?: string
  txnNumber?: string
  depositCategory?: string
  sdStatus?: string
  sdPlan?: string
  hpyAccount?: string
  frBankName?: string
  accountHolder?: string
  receiptNo?: string
  transferTime?: string
}
type ClfData = {
  clfStatus?: string
  clfAmount?: number
  hpyAccount?: string
  hpyCode?: string
  transactionDate?: string
  paymentDate?: string
  transferTime?: string
  bankName?: string
  beneficiaryName?: string
  senderName?: string
  nameAsPerPan?: string
  utr?: string
  settlementBank?: string
  paymentType?: string
  returnDate?: string
  returnUtr?: string
}
type Apna = {
  appId?: string
  sn?: string
  atmId?: string
  siteLoiNumber?: string
  userId?: string
  sharedStatus?: string
  hasPassword?: boolean
  pvcStatus?: string
  remark?: string
  createdAt?: string
}

const rs = (paise?: number) => fromPaise(paise)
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

function Gate<T>({
  src,
  reload,
  children,
  what,
}: {
  src: { ok: true; data: T } | { ok: false; forbidden: boolean; error: string } | null
  reload: () => void
  children: (d: T) => React.ReactNode
  what: string
}) {
  if (!src) return <Loading />
  if (!src.ok) {
    if (src.forbidden)
      return (
        <Card>
          <EmptyState
            icon="lock"
            title={`No access to ${what}`}
            description="Your role cannot read this part of the record. Ask an admin if you need it."
          />
        </Card>
      )
    return <ErrorState message={src.error} onRetry={reload} />
  }
  return <>{children(src.data)}</>
}

const NoSites = ({ f }: { f: ApiFranchise }) => (
  <Card>
    <EmptyState
      icon="atm"
      title="No ATM sites under this franchise yet"
      description={
        f.tier === 'Franchise'
          ? 'Start the site installation from the application, then the site shows up here.'
          : 'Sites sit under the franchises in this network.'
      }
    />
  </Card>
)

/** A plain bordered grid: the client's sheets are compact tables with one header row. */
function Grid({ head, rows, minWidth = 720 }: { head: React.ReactNode[]; rows: React.ReactNode[][]; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <Table minWidth={minWidth}>
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} className="text-left">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="align-top">
                  {c ?? '—'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  )
}

const SiteTitle = ({ s }: { s: { siteId: string; atmId?: string; location?: string } }) => (
  <Link to={`/projects/site-master/${encodeURIComponent(s.siteId)}`} className="text-brand-700 tabular-nums hover:underline">
    Site {s.siteId} · ATM {s.atmId || 'not assigned yet'}
  </Link>
)

const SiteLink = ({ s }: { s: { siteId: string } }) => (
  <Link
    to={`/projects/site-master/${encodeURIComponent(s.siteId)}`}
    className="whitespace-nowrap text-brand-700 tabular-nums hover:underline"
  >
    {s.siteId}
  </Link>
)
const AtmId = ({ s }: { s: { atmId?: string } }) =>
  s.atmId ? <span className="font-mono text-body whitespace-nowrap">{s.atmId}</span> : <span className="text-muted">Not assigned yet</span>

// ── Legal ────────────────────────────────────────────────────────────────────────────────────────────────────────
const LEGAL_COLS = [
  { key: 'LOI', kind: 'LOI', label: 'LOI' },
  { key: 'Affidavit', kind: 'AFF', label: 'Affidavit' },
  { key: 'Agreement', kind: 'AGR', label: 'Agreement' },
  { key: 'PVC', kind: 'PVC', label: 'PVC' },
] as const

/** Done / Link Shared / Under Review / Re-upload / Pending, from the site's legal track and the issued legal documents. */
function legalStatus(track: LegalTrack | undefined, docs: LegalDoc[], kind: string) {
  if (track?.final === 'Complete') return 'Done'
  const d = docs.filter((x) => x.kind === kind).sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
  if (d?.status === 'Approved') return 'Done'
  if (d?.status === 'Action Required') return kind === 'AGR' ? 'Link Shared' : 'Shared'
  if (d?.status === 'Under Review' || track?.upload === 'Uploaded') return 'Under Review'
  if (d?.status === 'Resubmission Required' || track?.verification === 'Rejected' || track?.verification === 'Re-upload Required')
    return 'Re-upload'
  return 'Pending'
}
function chequeStatus(list: Cheque[]) {
  if (!list.length) return 'Pending'
  if (list.some((c) => c.acknowledgement === 'Acknowledged' || c.acknowledgement === 'Received')) return 'Done'
  if (list.every((c) => c.acknowledgement === 'Rejected')) return 'Rejected'
  return 'Pending'
}

/** client 10.12.2026: KYC verification per site — the site's legal KYC track, else the franchise KYC. */
const kycCell = (s: SiteRow, f: ApiFranchise) => (s.legal?.KYC?.final === 'Complete' || f.kyc === 'Verified' ? 'Done' : 'Pending')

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
                return { s, st: [...st, chequeStatus(allCheques.filter((c) => c.siteId === s.siteId)), kycCell(s, f)] }
              })
              const head = [...LEGAL_COLS.map((c) => c.label), 'Cheques', 'KYC Verification']
              return (
                <Card className="overflow-hidden">
                  <CardHeader
                    title="Legal"
                    icon="scale"
                    action={
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="download"
                        onClick={() =>
                          downloadCsv(
                            `${f.frId}-legal-${csvDate()}`,
                            ['Site ID', 'ATM ID', ...head],
                            rows.map((r) => [r.s.siteId, r.s.atmId ?? '', ...r.st]),
                          )
                        }
                      >
                        Export CSV
                      </Button>
                    }
                  />
                  <Grid
                    head={['Site ID', 'ATM ID', ...head]}
                    rows={rows.map((r) => [<SiteLink s={r.s} />, <AtmId s={r.s} />, ...r.st.map((v) => <StatusBadge value={v} />)])}
                  />
                  {!cheques.data?.ok && cheques.data ? (
                    <p className="px-4 py-2 text-caption text-muted">
                      Cheque records could not be read for your role; Cheques shows Pending.
                    </p>
                  ) : null}
                  <p className="border-t border-line px-4 py-2 text-caption text-muted">
                    Done = verified and complete · Link Shared = agreement link sent to the franchise · Under Review = uploaded, waiting for
                    Legal · Pending = nothing received yet. Update these from Legal &amp; Compliance or the site record’s Legal tab.
                  </p>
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
/**
 * client 10.12.2026: Finance tab in four numbered parts — 1 Security Deposit, 2 Settlement Account (saving, settlement,
 * WLA), 3 Payout Account, 4 Cash Loading Funds (CLF). `part` picks the account half.
 */
export function AccountsTab({ f, part }: { f: ApiFranchise; part: 'settlement' | 'payout' }) {
  const navigate = useNavigate()
  const r = useSource(
    () => get<{ sites: MasterRow[] }>(`/finance/accounts/site-master/${encodeURIComponent(f.frId)}`).then((x) => x.sites),
    [f.frId],
  )
  const cell = (a?: Acc) =>
    a?.accountNo ? (
      <span className="block">
        <span className="block tabular-nums">{accText(a)}</span>
        <span className="block text-caption text-muted">{[a.ifsc, a.status].filter(Boolean).join(' · ')}</span>
      </span>
    ) : (
      <span className="text-muted">Not mapped</span>
    )
  const settlement = part === 'settlement'
  const state = (s: MasterRow) => {
    const miss = s.missing.filter((m) => (settlement ? m !== 'Payout account' : m === 'Payout account'))
    return miss.length ? <Badge tone="warning">Missing: {miss.join(', ')}</Badge> : <Badge tone="success">Mapped</Badge>
  }
  return (
    <Gate src={r.data} reload={r.reload} what="account mappings">
      {(list) =>
        !list.length ? (
          <NoSites f={f} />
        ) : (
          <Card className="overflow-hidden">
            <CardHeader
              title={settlement ? '2. Settlement Account' : '3. Payout Account'}
              icon={settlement ? 'landmark' : 'wallet'}
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  iconRight="arrowRight"
                  onClick={() => navigate(settlement ? '/finance/settlement-account' : '/finance/payout-account')}
                >
                  {settlement ? 'Settlement account' : 'Payout account'}
                </Button>
              }
            />
            <Grid
              minWidth={settlement ? 900 : 640}
              head={
                settlement
                  ? ['Site ID', 'ATM ID', 'Saving account', 'Settlement account', 'WLA account', 'Mapping']
                  : ['Site ID', 'ATM ID', 'Payout account', 'Mapping']
              }
              rows={list.map((s) =>
                settlement
                  ? [<SiteLink s={s} />, <AtmId s={s} />, cell(s.saving), cell(s.settlement), cell(s.wla), state(s)]
                  : [<SiteLink s={s} />, <AtmId s={s} />, cell(s.payout), state(s)],
              )}
            />
          </Card>
        )
      }
    </Gate>
  )
}

// ── SD ───────────────────────────────────────────────────────────────────────────────────────────────────────────

export function SdTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const r = useSource(
    () => get<Page<FinRec<SdData>>>('/finance/security-deposits', { frId: f.frId, limit: 200 }).then((p) => p.items),
    [f.frId],
  )
  return (
    <Gate src={r.data} reload={r.reload} what="security deposits">
      {(list) => {
        const approved = list.filter((x) => x.status === 'Approved').reduce((n, x) => n + (x.data.amount ?? 0), 0)
        return (
          <Card className="overflow-hidden">
            <CardHeader
              title="1. Security Deposit"
              icon="shield"
              description={`${list.length} ${list.length === 1 ? 'record' : 'records'} · approved ${rs(approved)}`}
              action={
                <span className="flex gap-1">
                  {list.length ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="download"
                      onClick={() =>
                        downloadCsv(
                          `${f.frId}-sd-${csvDate()}`,
                          [
                            'Record',
                            'Site ID',
                            'ATM ID',
                            'Plan',
                            'Category',
                            'Amount',
                            'Transaction date',
                            'Payment type',
                            'Txn no.',
                            'HPY account',
                            'FR bank',
                            'Account holder',
                            'SD status',
                            'Record status',
                          ],
                          list.map((x) => [
                            x.recordId,
                            x.siteId ?? '',
                            x.atmId ?? '',
                            x.data.sdPlan ?? '',
                            x.data.depositCategory ?? '',
                            String((x.data.amount ?? 0) / 100),
                            x.data.transactionDate ?? x.data.paymentDate ?? '',
                            x.data.paymentType ?? '',
                            x.data.txnNumber ?? '',
                            x.data.hpyAccount ?? '',
                            x.data.frBankName ?? '',
                            x.data.accountHolder ?? '',
                            x.data.sdStatus ?? '',
                            x.status,
                          ]),
                        )
                      }
                    >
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
              <EmptyState
                icon="shield"
                title="No security deposit recorded"
                description="An SD entry goes to approval once the site's WLA and payout accounts are mapped (parts 2 and 3 below)."
              />
            ) : (
              <Grid
                minWidth={1100}
                head={[
                  'Record',
                  'Site',
                  'Plan · category',
                  'Amount',
                  'Transaction date',
                  'Payment',
                  'HPY account',
                  'FR bank · holder',
                  'SD status',
                  'Status',
                ]}
                rows={list.map((x) => [
                  <Link
                    to={`/finance/sd/${encodeURIComponent(x.recordId)}`}
                    className="whitespace-nowrap text-brand-700 tabular-nums hover:underline"
                  >
                    {x.recordId}
                  </Link>,
                  <span className="tabular-nums whitespace-nowrap">
                    Site {x.siteId ?? '—'} · ATM {x.atmId || 'not assigned yet'}
                  </span>,
                  [x.data.sdPlan, x.data.depositCategory].filter(Boolean).join(' · ') || '—',
                  <span className="tabular-nums">{rs(x.data.amount)}</span>,
                  x.data.transactionDate || x.data.paymentDate ? fmtDate(x.data.transactionDate ?? x.data.paymentDate!) : '—',
                  [x.data.paymentType, x.data.txnNumber].filter(Boolean).join(' · ') || '—',
                  <span className="tabular-nums">{x.data.hpyAccount || '—'}</span>,
                  [x.data.frBankName, x.data.accountHolder].filter(Boolean).join(' · ') || '—',
                  x.data.sdStatus ?? '—',
                  <StatusBadge value={x.status} />,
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

/**
 * 4. Cash Loading Funds (client 10.12.2026): per ATM site, CLF Status · HPY Account · Amount · Payment Date · TXN Number ·
 * Return Date · Return UTR · Set Limit. The 1st row always shows; 2nd–10th show only once that CLF is recorded.
 * Set Limit: an approved CLF sets the site's cash-loading limit (finance/clfLimit).
 */
export function ClfTab({ f }: { f: ApiFranchise }) {
  const navigate = useNavigate()
  const sites = useSites(f.frId)
  const r = useSource(() => get<Page<FinRec<ClfData>>>('/finance/clf', { frId: f.frId, limit: 200 }).then((p) => p.items), [f.frId])
  const head = ['CLF Status', 'HPY Account', 'Amount', 'Payment Date', 'TXN Number', 'Return Date', 'Return UTR', 'Set Limit', 'Record']
  return (
    <Gate src={r.data} reload={r.reload} what="CLF payments">
      {(list) => {
        // Sites from the site list (or, without Master Data access, from the CLF records themselves).
        const known = sites.data?.ok ? sites.data.data.map((s) => ({ siteId: s.siteId, atmId: s.atmId })) : []
        for (const x of list) if (x.siteId && !known.some((k) => k.siteId === x.siteId)) known.push({ siteId: x.siteId, atmId: x.atmId })
        const csvRows: string[][] = []
        return (
          <Card className="overflow-hidden">
            <CardHeader
              title="4. Cash Loading Funds (CLF)"
              icon="banknote"
              action={
                <span className="flex gap-1">
                  {list.length ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="download"
                      onClick={() => downloadCsv(`${f.frId}-clf-${csvDate()}`, ['Site ID', 'ATM ID', ...head], csvRows)}
                    >
                      Export CSV
                    </Button>
                  ) : null}
                  {MASTER_VIEW_ONLY ? null : (
                    <Button size="sm" variant="secondary" icon="plus" onClick={() => navigate('/finance/clf/new')}>
                      New CLF entry
                    </Button>
                  )}
                </span>
              }
            />
            {!known.length ? (
              <EmptyState icon="atm" title="No ATM sites under this franchise yet" />
            ) : (
              <div className="divide-y divide-line">
                {known.map((s) => {
                  const mine = list.filter((x) => x.siteId === s.siteId && x.status !== 'Rejected')
                  const rows = CLF_COUNTS.flatMap((c, i) => {
                    const x = mine
                      .filter((m) => m.data.clfStatus === c)
                      .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))[0]
                    if (!x && i > 0) return []
                    const d = x?.data
                    const day = d?.transactionDate ?? d?.paymentDate
                    const limit = x ? (x.status === 'Approved' ? 'Set' : 'Pending') : ''
                    csvRows.push([
                      s.siteId,
                      s.atmId ?? '',
                      c,
                      d?.hpyAccount ?? '',
                      d?.clfAmount != null ? String(d.clfAmount / 100) : '',
                      day ?? '',
                      d?.utr ?? '',
                      d?.returnDate ?? '',
                      d?.returnUtr ?? '',
                      limit,
                      x ? `${x.recordId} (${x.status})` : '',
                    ])
                    return [
                      [
                        <span className="font-medium">{c}</span>,
                        <span className="tabular-nums">{d?.hpyAccount || ''}</span>,
                        d ? <span className="tabular-nums">{rs(d.clfAmount)}</span> : '',
                        day ? fmtDate(day) : '',
                        <span className="tabular-nums">{d?.utr ?? ''}</span>,
                        d?.returnDate ? fmtDate(d.returnDate) : '',
                        <span className="tabular-nums">{d?.returnUtr ?? ''}</span>,
                        limit ? <Badge tone={limit === 'Set' ? 'success' : 'warning'}>{limit}</Badge> : '',
                        x ? (
                          <Link
                            to={`/finance/clf/${encodeURIComponent(x.recordId)}`}
                            className="whitespace-nowrap text-brand-700 hover:underline"
                          >
                            {x.recordId} <StatusBadge value={x.status} />
                          </Link>
                        ) : (
                          <span className="text-muted">Not recorded yet</span>
                        ),
                      ],
                    ]
                  })
                  return (
                    <div key={s.siteId}>
                      <p className="px-4 pt-3 pb-1 text-body font-medium">
                        <SiteTitle s={s} /> <span className="ml-1 text-caption font-normal text-muted">{mine.length} CLF recorded</span>
                      </p>
                      <Grid minWidth={1050} head={head} rows={rows} />
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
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
                    <Button size="sm" variant="secondary" iconRight="arrowRight" onClick={() => navigate('/projects/apna-app')}>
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
                      a ? a.hasPassword ? 'Set' : <span className="text-muted">Not set</span> : '',
                      a?.sharedStatus ? (
                        <Badge tone={/shared|done|yes/i.test(a.sharedStatus) ? 'success' : 'warning'}>{a.sharedStatus}</Badge>
                      ) : (
                        ''
                      ),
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
                    action={
                      s.operational ? (
                        <Badge tone="success" dot>
                          Live
                        </Badge>
                      ) : (
                        <Badge>Not live</Badge>
                      )
                    }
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
                        <StatusBadge value={st?.status ?? 'Not Started'} />,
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

// ── Project activities ───────────────────────────────────────────────────────────────────────────────────────────
const Act = ({ v }: { v: string }) => <StatusBadge value={v} />

/**
 * client 10.12.2026: Installation and Go-live merged into "Project Activities" — per site: Project (Done / Pending / Held),
 * GST Mapping (Done / Pending / Not Applicable), Engineer Mapping (Done / Pending), Cash Live Date (shown only) and
 * Apna App Registration (Done / Pending). The step-by-step pipeline and the Apna App logins follow below.
 */
export function ProjectActivities({ f, r }: { f: ApiFranchise; r: Report }) {
  const gst = useSource(
    () => get<Page<FinRec<Record<string, unknown>>>>('/finance/gst-mappings', { frId: f.frId, limit: 50 }).then((p) => p.items),
    [f.frId],
  )
  const gstRecs = gst.data?.ok ? gst.data.data : []
  const gstCell = gstRecs.some((x) => x.status === 'Approved')
    ? 'Done'
    : gstRecs.some((x) => x.status !== 'Rejected') || !!f.appGst
      ? 'Pending'
      : 'Not Applicable'
  const rows = r.sites.map((s) => {
    const steps = Object.values(s.steps ?? {})
    const project =
      s.lifecycle?.project === 'Done' || s.steps?.final?.status === 'Completed'
        ? 'Done'
        : steps.some((x) => x.status === 'On Hold')
          ? 'Held'
          : 'Pending'
    const engineer = s.steps?.engineerMapping?.status === 'Completed' || s.engineer ? 'Done' : 'Pending'
    const live =
      s.installs.map((i) => i.activation?.cashLiveDate).find(Boolean) ?? f.sites?.find((x) => x.siteId === s.siteId)?.cashLiveDate
    const apna = s.lifecycle?.apna === 'Done' || s.apna.length ? 'Done' : 'Pending'
    return { s, project, engineer, live, apna }
  })
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Project Activities"
        icon="listChecks"
        action={
          <Button
            size="sm"
            variant="secondary"
            icon="download"
            onClick={() =>
              downloadCsv(
                `${f.frId}-project-activities-${csvDate()}`,
                ['Site ID', 'ATM ID', 'Project', 'GST Mapping', 'Engineer Mapping', 'Cash Live Date', 'Apna App Registration'],
                rows.map((x) => [x.s.siteId, x.s.atmId ?? '', x.project, gstCell, x.engineer, x.live ?? '', x.apna]),
              )
            }
          >
            Export CSV
          </Button>
        }
      />
      {!rows.length ? (
        <EmptyState
          icon="atm"
          title="No ATM sites under this franchise yet"
          description="Start the site installation from the application, then the site shows up here."
        />
      ) : (
        <Grid
          minWidth={900}
          head={['Site ID', 'ATM ID', 'Project', 'GST Mapping', 'Engineer Mapping', 'Cash Live Date', 'Apna App Registration']}
          rows={rows.map((x) => [
            <SiteLink s={x.s} />,
            <AtmId s={x.s} />,
            <Act v={x.project} />,
            <Act v={gstCell} />,
            <Act v={x.engineer} />,
            x.live ? <span className="tabular-nums">{fmtDate(x.live)}</span> : <span className="text-muted">Not live yet</span>,
            <Act v={x.apna} />,
          ])}
        />
      )}
    </Card>
  )
}

// ── Team ─────────────────────────────────────────────────────────────────────────────────────────────────────────
type ParentLite = {
  frId: string
  name: string
  tier?: string
  contactMobile?: string
  parent?: { kind?: string; id?: string; name?: string }
}
const fetchFr = (id?: string) => (id ? get<ParentLite>(`/franchises/${encodeURIComponent(id)}`).catch(() => null) : Promise.resolve(null))

/** MF and SMF above the franchise: its parent (MF or SMF) and, for an MF parent, that MF's SMF. */
function useUpline(f: ApiFranchise) {
  return useApi(async () => {
    const p = f.parent
    if (!p?.id || (p.kind !== 'MF' && p.kind !== 'SMF')) return { mf: null, smf: null }
    const parent = await fetchFr(p.id)
    if (p.kind === 'SMF') return { mf: null, smf: parent ?? { frId: p.id, name: p.name ?? p.id } }
    const up = parent?.parent?.kind === 'SMF' ? await fetchFr(parent.parent.id) : null
    return { mf: parent ?? { frId: p.id, name: p.name ?? p.id }, smf: up }
  }, [f.frId, f.parent?.id])
}

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="rounded-lg border border-line">
    <p className="border-b border-line bg-surface-2 px-3 py-1.5 text-caption font-semibold tracking-wide text-muted uppercase">{title}</p>
    {children}
  </div>
)
const phone = (m?: string) => (m ? <span className="tabular-nums">{m}</span> : undefined)

/**
 * Team (client 10.12.2026): Box 1 MF / SMF with mobile numbers · Box 2 RH, SSM, RM with mobile numbers · project and
 * operations people per site (Project Executive, Handover Date, Operation Executive, Takeover Date, Field Officer) ·
 * Box 3 the site team from the engineer database only.
 * Sources: parent franchises; the site's relationship manager (RM) and his reporting manager (RH); the registration
 * form's SSE / SSM details; installation executive; the operations handover. No field-officer mapping exists yet.
 */
export function TeamTab({ f, r }: { f: ApiFranchise; r?: Report | null }) {
  const sites = useSites(f.frId)
  const up = useUpline(f)
  const company = f.parent?.kind === 'Company'
  const mf = up.data?.mf
  const smf = up.data?.smf
  const list = sites.data?.ok ? sites.data.data : []
  const mgr = list.find((s) => s.manager?.name)?.manager
  const ssm = (f as { dossier?: Record<string, string> }).dossier?.sseSsmDetails
  return (
    <div data-crisp-page className={`flex flex-col gap-4 ${CRISP_SCOPE}`}>
      <Card>
        <CardHeader title="Franchise team" icon="users" />
        <div className="grid gap-3 p-3 lg:grid-cols-3">
          <Box title="MF / SMF">
            <DetailList
              items={[
                { label: 'MF name', value: mf?.name ?? (company ? 'Dexter India (direct)' : undefined) },
                { label: 'MF mobile', value: phone(mf?.contactMobile) },
                { label: 'SMF name', value: smf?.name },
                { label: 'SMF mobile', value: phone(smf?.contactMobile) },
              ]}
            />
          </Box>
          <Box title="RH / SSM / RM">
            <DetailList
              items={[
                { label: 'RH name', value: mgr?.reportingManager },
                { label: 'RH mobile', value: undefined },
                { label: 'SSM name', value: ssm },
                { label: 'SSM mobile', value: undefined },
                { label: 'RM name', value: mgr?.name },
                { label: 'RM mobile', value: phone(mgr?.mobile) },
              ]}
            />
          </Box>
          <Box title="Project & operations">
            {!r?.sites.length ? (
              <p className="px-3 py-2 text-body text-muted">No ATM site yet.</p>
            ) : (
              r.sites.map((s) => {
                const ex = s.installs.map((i) => i.executive).find(Boolean)
                return (
                  <div key={s.siteId} className="border-b border-line last:border-0">
                    {r.sites.length > 1 ? (
                      <p className="px-3 pt-2 text-caption text-muted tabular-nums">
                        Site {s.siteId} · ATM {s.atmId || 'not assigned yet'}
                      </p>
                    ) : null}
                    <DetailList
                      items={[
                        { label: 'Project Executive', value: ex },
                        {
                          label: 'Handover date',
                          value: s.handover?.assignedAt ? fmtDate(s.handover.assignedAt) : s.handover?.status ? 'Pending' : undefined,
                        },
                        { label: 'Operation Executive', value: s.handover?.operationsExecutive },
                        { label: 'Operation Executive mobile', value: undefined },
                        { label: 'Takeover date', value: s.handover?.takenOverAt ? fmtDate(s.handover.takenOverAt) : undefined },
                        { label: 'Field Officer', value: undefined },
                        { label: 'Field Officer mobile', value: undefined },
                      ]}
                    />
                  </div>
                )
              })
            )}
          </Box>
        </div>
      </Card>
      <Gate src={sites.data} reload={sites.reload} what="the sites">
        {(all) => {
          if (!all.length) return <NoSites f={f} />
          // Engineer database: the Master Data assignment, else the ATM / UPS / Network engineers entered at installation
          const rows = all.flatMap((s) => {
            const eng = r?.sites
              .find((x) => x.siteId === s.siteId)
              ?.installs.map((i) => i.engineers)
              .find((e) => e && Object.values(e).some((v) => v?.trim()))
            const list: { type: string; name?: string; mobile?: string }[] = []
            if (s.engineer?.name) list.push({ type: s.engineer.type || 'Engineer', name: s.engineer.name, mobile: s.engineer.mobile })
            for (const [t, k] of [
              ['ATM', 'atmEngineer'],
              ['UPS', 'upsEngineer'],
              ['Network', 'networkEngineer'],
            ] as const)
              if (eng?.[`${k}Name`]?.trim()) list.push({ type: `${t} engineer`, name: eng[`${k}Name`], mobile: eng[`${k}Number`] })
            if (!list.length) list.push({ type: '' })
            return list.map((e) => [
              <SiteLink s={s} />,
              <AtmId s={s} />,
              e.type,
              e.name ? e.name : <Badge tone="warning">Not mapped</Badge>,
              <span className="tabular-nums">{e.mobile ?? ''}</span>,
            ])
          })
          return (
            <Card className="overflow-hidden">
              <CardHeader title="Site team" icon="users" description="From the engineer database" />
              <Grid minWidth={680} head={['Site ID', 'ATM ID', 'Engineer type', 'Engineer', 'Engineer mobile']} rows={rows} />
            </Card>
          )
        }}
      </Gate>
    </div>
  )
}
