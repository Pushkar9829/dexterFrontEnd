// Franchise › Master data › record (09.12.2026): read-only report pieces — journey stages, one card per site / ATM with
// the status of each step up to the handover to Operations, and the merged status history.
// Data: GET /franchises/:frId/report (one call, nothing is written).
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { COMPLETION_STEPS } from '@/data/network'
import { Badge, Button, Card, CardHeader, DetailList, EmptyState, ErrorState, Loading, SearchInput } from '~/ds/ui'
import { useApi } from '~/lib/useApi'
import { fmtDate, fmtDateTime } from '~/lib/dates'
import { CellBadge, LifecycleStatus, type LifecycleRow } from '../sites/Lifecycle'
import { Status } from '../sites/lib'
import { APP_TONE, KYC_LABEL, KYC_TONE, csvDate, ToneBadge, type AppStatus } from './shared'

type Cell = 'Done' | 'In Progress' | 'Pending' | 'Locked'
type FinRow = { kind: string; label: string; recordId: string; status: string; createdByName?: string; createdAt?: string; verifiedByName?: string; verifiedAt?: string; approvedByName?: string; approvedAt?: string; rejectReason?: string }
type LegalTrack = { upload?: string; verification?: string; final?: string; fileName?: string; verifiedBy?: string; updatedAt?: string; updatedBy?: string; remark?: string }
export type SiteReport = {
  siteId: string; atmId?: string; location?: string; district?: string; state?: string; address?: string; siteType?: string; siteTypeDefaulted?: boolean; shopFormat?: string; machineType?: string; projectType?: string; plan?: string
  installation?: string; operational?: boolean; engineer?: string; manager?: string; createdAt?: string; updatedAt?: string
  steps: Record<string, { status: string; updatedAt?: string; updatedBy?: string }>
  legal: Record<string, LegalTrack>
  account: { type?: string; bank?: string; holder?: string; accountNo?: string; ifsc?: string; approval?: string; mappedOn?: string } | null
  payout: { bank?: string; accountNo?: string; ifsc?: string; status?: string } | null
  handover: { status: string; operationsExecutive?: string; assignedAt?: string; assignedBy?: string; takenOverAt?: string; takenOverBy?: string; checklist?: Record<string, boolean>; remark?: string } | null
  lifecycle: LifecycleRow | null
  installs: { installId: string; status: string; approval?: string; locked?: boolean; targetDate?: string; executive?: string; crmExecutive?: string; engineers?: Record<string, string>; startedAt?: string; approvedAt?: string; activation?: { techLive?: string; techLiveDate?: string; cashLive?: string; cashLiveDate?: string; projectionDate?: string } }[]
  legalDocs: { docId: string; kind: string; status: string; dueDate?: string; createdAt?: string; updatedAt?: string; esign?: { status?: string; signedAt?: string } }[]
  finance: FinRow[]
  apna: { appId: string; sharedStatus?: string; createdAt?: string }[]
}
type Timeline = { at: string; dept: string; ref: string; action: string; detail?: string; by?: string; role?: string; source: string }
export type Report = {
  generatedAt: string
  application: null | { appId: string; applicantName: string; applicantEmail?: string; type: string; status: AppStatus; state?: string; city?: string; source?: string; createdBy?: string; submittedAt?: string; createdAt?: string; decision?: { by: string; at: string; reason?: string }; adminApproval?: { by: string; at: string; note?: string }; form: Record<string, unknown> }
  kyc: { caseId: string; status: keyof typeof KYC_LABEL; docs: { type: string; review?: { status?: string; reason?: string; by?: string; at?: string }; versions: number; lastAt?: string }[] } | null
  franchise: { frId: string; name: string; code?: string; tier?: string; status?: string; kyc?: string; parent?: { kind?: string; id?: string; name?: string }; state?: string; city?: string; contactMobile?: string; contactEmail?: string; agreementNo?: string; agreementValidTill?: string; reportingManager?: string; owner?: string; atms?: number; createdAt?: string; updatedAt?: string } | null
  sites: SiteReport[]
  timeline: Timeline[]
}

const d = (v?: string) => (v ? fmtDate(v) : undefined)
const dt = (v?: string) => (v ? fmtDateTime(v) : undefined)
const str = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : String(v))
const DEPTS = ['Application', 'KYC', 'Franchise', 'Site', 'Legal', 'Finance', 'Installation', 'Go-live', 'Handover', 'Other']
const DEPT_TONE: Record<string, string> = { Application: 'indigo', KYC: 'violet', Franchise: 'info', Site: 'neutral', Legal: 'warning', Finance: 'success', Installation: 'info', 'Go-live': 'success', Handover: 'violet', Other: 'neutral' }
const FIN_TONE: Record<string, string> = { Approved: 'success', Verified: 'info', 'Pending Verification': 'warning', Submitted: 'warning', Draft: 'neutral', Rejected: 'danger', 'Correction Requested': 'danger' }
const HANDOVER_CHECKS: Record<string, string> = { siteDetails: 'Site details', projectCompletion: 'Project completion', firstTxn: 'First transaction', clfLimit: 'CLF / dynamic limit', cashRegister: 'Cash register', documentsAccounts: 'Documents & accounts' }

/** Journey stage cell: Done / In Progress / Pending / Locked, or "—" when the step has not been reached. */
/** Legal completion from all five legal documents (LOI, Affidavit, Agreement, KYC, PVC): Done only when every one is Done. */
export const legalDocsCell = (l: LifecycleRow): Cell => {
  const docs = (['LOI', 'Affidavit', 'Agreement', 'KYC', 'PVC'] as const).map((k) => l.docs?.[k])
  if (!docs.some(Boolean)) return l.legal
  if (docs.every((c) => c === 'Done')) return 'Done'
  if (docs.every((c) => !c || c === 'Pending' || c === 'Locked')) return 'Pending'
  return 'In Progress'
}

export function Stage({ label, value, sub }: { label: string; value?: ReactNode; sub?: string }) {
  return (
    <div className="min-w-[8.5rem] flex-1 rounded-lg border border-line bg-white px-3 py-2">
      <p className="text-[10.5px] font-semibold tracking-wide text-muted uppercase">{label}</p>
      <div className="mt-1">{value ?? <span className="text-[12px] text-subtle">Not started</span>}</div>
      {sub ? <p className="mt-0.5 truncate text-[11px] text-muted" title={sub}>{sub}</p> : null}
    </div>
  )
}

/** A small table inside a site card. */
function Mini({ head, rows, empty }: { head: string[]; rows: ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="px-4 py-3 text-[12.5px] text-muted">{empty}</p>
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[12.5px]">
        <thead>
          <tr className="border-b border-line bg-surface-2/60">
            {head.map((h) => (
              <th key={h} className="px-3 py-1.5 text-[10.5px] font-semibold whitespace-nowrap text-muted uppercase">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-1.5 align-top whitespace-nowrap">{c ?? <span className="text-subtle">—</span>}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const legalCell = (t?: LegalTrack): Cell => (t?.final === 'Complete' ? 'Done' : t?.upload === 'Uploaded' || (t?.verification && t.verification !== 'Pending') ? 'In Progress' : 'Pending')

export function SiteCard({ s, index, total }: { s: SiteReport; index: number; total: number }) {
  const l = s.lifecycle
  const ins = s.installs[0]
  // Legal completion follows the five legal documents (same rule as the lifecycle and the master table), never a stale stored step.
  const LEGAL_STEP: Record<string, string> = { Done: 'Completed', 'In Progress': 'In Progress', Pending: 'Pending', Locked: 'Pending' }
  const stepStatus = (key: string) => (key === 'legal' && s.lifecycle ? LEGAL_STEP[legalDocsCell(s.lifecycle)] : s.steps[key]?.status) ?? 'Not Started'
  const stepBy = (key: string) => (key === 'legal' && s.lifecycle ? 'From the legal documents' : [d(s.steps[key]?.updatedAt), s.steps[key]?.updatedBy].filter(Boolean).join(' · ') || undefined)
  const pct = Math.round((COMPLETION_STEPS.filter((st) => stepStatus(st.key) === 'Completed').length / COMPLETION_STEPS.length) * 100)
  return (
    <Card className="mb-4 overflow-hidden break-inside-avoid">
      <CardHeader
        icon="atm"
        title={`Site ${index + 1} of ${total} · ${s.siteId}`}
        description={[s.atmId ? `ATM ${s.atmId}` : 'ATM not assigned yet', [s.location, s.district, s.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}
        action={
          <span className="flex items-center gap-2">
            {l ? <LifecycleStatus s={l.status} /> : null}
            <Badge tone="neutral">{pct}% complete</Badge>
            <Link to={`/master-data/sites/${encodeURIComponent(s.siteId)}`} className="text-[12px] font-medium text-brand-700 hover:underline print:hidden">
              Site page
            </Link>
          </span>
        }
      />
      {/* Journey of this site */}
      <div className="flex flex-wrap gap-2 border-b border-line bg-surface-2/40 p-3">
        <Stage label="LOI" value={l ? <CellBadge c={l.docs?.LOI ?? l.loi} /> : undefined} sub={l?.loiStage} />
        <Stage label="Legal" value={l ? <CellBadge c={legalDocsCell(l)} /> : undefined} sub={`${Object.values(s.legal).filter((t) => t?.final === 'Complete').length} of 5 documents`} />
        <Stage label="Finance" value={l ? <CellBadge c={l.sd === 'Done' && l.settlement === 'Done' && l.payout === 'Done' ? 'Done' : l.sd === 'Pending' && l.settlement === 'Pending' && l.payout === 'Pending' ? 'Pending' : 'In Progress'} /> : undefined} sub={l ? `SD ${l.sd} · WLA ${l.settlement} · Payout ${l.payout}` : undefined} />
        <Stage label="CLF" value={l ? <CellBadge c={l.clf} /> : undefined} sub={l?.clfStage} />
        <Stage label="Installation" value={ins ? <Status s={ins.locked || ins.approval === 'Approved' ? 'Approved' : ins.status} /> : l ? <CellBadge c={l.project} /> : undefined} sub={ins?.installId} />
        <Stage label="Go-live" value={l ? <CellBadge c={l.firstTxn === 'Done' && l.apna === 'Done' ? 'Done' : l.firstTxn === 'Pending' && l.apna === 'Pending' ? 'Pending' : 'In Progress'} /> : undefined} sub={l ? `1st txn ${l.firstTxn} · Apna ${l.apna}` : undefined} />
        <Stage label="Handover" value={l ? <CellBadge c={l.handover} /> : undefined} sub={s.handover?.operationsExecutive ? `To ${s.handover.operationsExecutive}` : undefined} />
      </div>

      <div className="grid gap-0 lg:grid-cols-2 [&>section]:border-line lg:[&>section:nth-child(odd)]:border-r [&>section]:border-b">
        <section>
          <p className="px-4 pt-3 text-[12px] font-semibold text-ink">Site & ATM</p>
          <DetailList
            items={[
              { label: 'Site ID · ATM ID', value: `${s.siteId} · ${s.atmId || 'Pending'}` },
              { label: 'Address', value: str(s.address) },
              { label: 'Funding · shop · machine', value: [s.siteType && `${s.siteType}${s.siteTypeDefaulted ? ' (default)' : ''}`, s.shopFormat, s.machineType].filter(Boolean).join(' · ') || undefined },
              { label: 'Project · plan', value: [s.projectType, s.plan].filter(Boolean).join(' · ') || undefined },
              { label: 'Engineer · manager', value: [s.engineer, s.manager].filter(Boolean).join(' · ') || undefined },
              { label: 'Operational', value: s.operational ? 'Yes' : 'No' },
              { label: 'Created · updated', value: [d(s.createdAt), dt(s.updatedAt)].filter(Boolean).join(' · ') || undefined },
            ]}
          />
        </section>
        <section>
          <p className="px-4 pt-3 pb-1 text-[12px] font-semibold text-ink">Completion steps</p>
          <Mini
            head={['Step', 'Status', 'Updated']}
            empty="No steps recorded."
            rows={COMPLETION_STEPS.map((st) => [st.label.split(' (')[0], <Status key="s" s={stepStatus(st.key)} />, stepBy(st.key)])}
          />
        </section>
        <section>
          <p className="px-4 pt-3 pb-1 text-[12px] font-semibold text-ink">Legal documents</p>
          <Mini
            head={['Document', 'Status', 'Upload · verification', 'Record', 'Last change']}
            empty="No legal documents yet."
            rows={['LOI', 'Affidavit', 'Agreement', 'KYC', 'PVC'].map((k) => {
              const t = s.legal[k]
              const doc = s.legalDocs.filter((x) => x.kind.toUpperCase().startsWith(k.slice(0, 3).toUpperCase())).pop()
              return [k, <CellBadge key="c" c={legalCell(t)} />, [t?.upload, t?.verification].filter(Boolean).join(' · ') || undefined, doc ? `${doc.docId} · ${doc.status}` : undefined, [d(t?.updatedAt), t?.updatedBy ?? t?.verifiedBy].filter(Boolean).join(' · ') || undefined]
            })}
          />
        </section>
        <section>
          <p className="px-4 pt-3 pb-1 text-[12px] font-semibold text-ink">Finance records</p>
          <Mini
            head={['Record', 'ID', 'Status', 'Maker', 'Verified', 'Approved']}
            empty="No finance records yet."
            rows={s.finance.map((r) => [r.label, r.recordId, <Badge key="b" tone={FIN_TONE[r.status] ?? 'neutral'}>{r.status}</Badge>, [r.createdByName, d(r.createdAt)].filter(Boolean).join(' · '), [r.verifiedByName, d(r.verifiedAt)].filter(Boolean).join(' · ') || undefined, r.status === 'Rejected' ? r.rejectReason : [r.approvedByName, d(r.approvedAt)].filter(Boolean).join(' · ') || undefined])}
          />
          <DetailList
            className="border-t border-line"
            items={[
              { label: 'WLA / settlement a/c', value: s.account ? `${s.account.type ?? ''} ${s.account.bank ?? ''} ${s.account.accountNo ?? ''} · ${s.account.approval ?? ''}`.trim() : undefined },
              { label: 'Payout a/c', value: s.payout ? `${s.payout.bank ?? ''} ${s.payout.accountNo ?? ''} · ${s.payout.status ?? ''}`.trim() : undefined },
              { label: 'CLF stage', value: l?.clfStage },
            ]}
          />
        </section>
        <section>
          <p className="px-4 pt-3 pb-1 text-[12px] font-semibold text-ink">Installation</p>
          {ins ? (
            <DetailList
              items={[
                { label: 'Installation', value: <Link to={`/projects/installation/${encodeURIComponent(ins.installId)}`} className="text-brand-700 hover:underline">{ins.installId}</Link> },
                { label: 'Status', value: <Status s={ins.locked || ins.approval === 'Approved' ? 'Approved' : ins.status} /> },
                { label: 'Executive · CRM', value: [ins.executive, ins.crmExecutive].filter(Boolean).join(' · ') || undefined },
                { label: 'Started · target', value: [d(ins.startedAt), ins.targetDate ? `target ${d(ins.targetDate)}` : ''].filter(Boolean).join(' · ') || undefined },
                { label: 'Tech live', value: ins.activation?.techLive ? `${ins.activation.techLive}${ins.activation.techLiveDate ? ` · ${d(ins.activation.techLiveDate)}` : ''}` : undefined },
                { label: 'Cash live', value: ins.activation?.cashLive ? `${ins.activation.cashLive}${ins.activation.cashLiveDate ? ` · ${d(ins.activation.cashLiveDate)}` : ''}` : undefined },
                { label: 'Approved', value: d(ins.approvedAt) },
              ]}
            />
          ) : (
            <p className="px-4 pb-3 text-[12.5px] text-muted">{l?.project === 'Locked' ? 'Locked until Legal verifies the signed LOI.' : 'No installation record yet.'}</p>
          )}
        </section>
        <section>
          <p className="px-4 pt-3 pb-1 text-[12px] font-semibold text-ink">Go-live & handover to Operations</p>
          <DetailList
            items={[
              { label: '1st transaction', value: l ? <CellBadge c={l.firstTxn} /> : undefined },
              { label: 'Apna App', value: s.apna[0] ? `${s.apna[0].appId} · ${s.apna[0].sharedStatus ?? ''} · ${d(s.apna[0].createdAt) ?? ''}` : l ? <CellBadge c={l.apna ?? 'Pending'} /> : undefined },
              { label: 'Handover', value: l ? <CellBadge c={l.handover} /> : undefined },
              { label: 'Assigned to', value: s.handover?.operationsExecutive ? `${s.handover.operationsExecutive}${s.handover.assignedAt ? ` · ${dt(s.handover.assignedAt)}` : ''}${s.handover.assignedBy ? ` by ${s.handover.assignedBy}` : ''}` : undefined },
              { label: 'Taken over', value: s.handover?.takenOverAt ? `${dt(s.handover.takenOverAt)}${s.handover.takenOverBy ? ` by ${s.handover.takenOverBy}` : ''}` : undefined },
              { label: 'Checklist', value: s.handover?.checklist ? Object.entries(s.handover.checklist).map(([k, v]) => `${v ? '✓' : '✗'} ${HANDOVER_CHECKS[k] ?? k}`).join(' · ') : undefined },
              { label: 'Open tasks', value: l ? `${l.tasks.open}${l.tasks.overdue ? ` (${l.tasks.overdue} overdue)` : ''}` : undefined },
            ]}
          />
        </section>
      </div>
    </Card>
  )
}

/** Merged status history: every change of the application, KYC, franchise, sites and their records, newest first. */
export function StatusHistory({ timeline: all, fileName, limit }: { timeline: Timeline[]; fileName: string; limit?: number }) {
  const [dept, setDept] = useState('')
  const [q, setQ] = useState('')
  const timeline = useMemo(() => {
    const qq = q.trim().toLowerCase()
    return all.filter((t) => (!dept || t.dept === dept) && (!qq || `${t.action} ${t.detail ?? ''} ${t.ref} ${t.by ?? ''}`.toLowerCase().includes(qq)))
  }, [all, dept, q])
  const counts = all.reduce<Record<string, number>>((m, t) => ((m[t.dept] = (m[t.dept] ?? 0) + 1), m), {})
  const shown = limit ? timeline.slice(0, limit) : timeline
  const exportCsv = () => downloadCsv(`${fileName}-${csvDate()}`, ['When', 'Department', 'Record', 'Action', 'Detail', 'By', 'Role'], timeline.map((t) => [fmtDateTime(t.at), t.dept, t.ref, t.action, t.detail ?? '', t.by ?? '', t.role ?? '']))
  const r = { timeline: all }
  return (
      <Card className="overflow-hidden">
        <CardHeader title="Status history" icon="history" description={`${r.timeline.length} entries from the application, KYC, franchise, sites, legal, finance, installation and handover records`} action={<Button variant="ghost" size="sm" icon="download" onClick={exportCsv} className="print:hidden">Export CSV</Button>} />
        <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-3 py-2 print:hidden">
          <button type="button" onClick={() => setDept('')} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${!dept ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-line text-ink-soft'}`}>
            All ({r.timeline.length})
          </button>
          {DEPTS.filter((x) => counts[x]).map((x) => (
            <button key={x} type="button" onClick={() => setDept(x === dept ? '' : x)} className={`rounded-full border px-2.5 py-0.5 text-[12px] ${dept === x ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-line text-ink-soft'}`}>
              {x} ({counts[x]})
            </button>
          ))}
          <SearchInput className="ml-auto w-60" value={q} onChange={(e: { target: { value: string } }) => setQ(e.target.value)} placeholder="Search history" aria-label="Search history" />
        </div>
        {shown.length ? (
          <ol className="divide-y divide-line">
            {shown.map((t, i) => (
              <li key={`${t.at}-${i}`} className="grid grid-cols-[9.5rem_6.5rem_1fr] gap-3 px-4 py-2 text-[12.5px] max-md:grid-cols-1">
                <span className="text-muted tabular-nums">{fmtDateTime(t.at)}</span>
                <span><Badge tone={DEPT_TONE[t.dept] ?? 'neutral'}>{t.dept}</Badge></span>
                <span className="min-w-0">
                  <span className="font-medium text-ink">{t.action}</span>
                  {t.detail ? <span className="text-ink-soft"> — {t.detail}</span> : null}
                  <span className="block text-[11px] text-muted">
                    {t.ref}
                    {t.by ? ` · ${t.by}${t.role ? ` (${t.role})` : ''}` : ''}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="px-4 py-6 text-center text-[12.5px] text-muted">No history matches.</p>
        )}
      </Card>
  )
}

/** GET /franchises/:frId/report — one call for the whole record page. */
export const useFranchiseReport = (frId: string) => useApi(() => get<Report>(`/franchises/${encodeURIComponent(frId)}/report`), [frId])

/** Done when every site is done, Pending when none has started, otherwise In Progress. */
const agg = (cells: (Cell | undefined)[]): Cell | undefined => {
  const xs = cells.filter(Boolean) as Cell[]
  if (!xs.length) return undefined
  if (xs.every((c) => c === 'Done')) return 'Done'
  if (xs.every((c) => c === 'Pending' || c === 'Locked')) return xs.every((c) => c === 'Locked') ? 'Locked' : 'Pending'
  return 'In Progress'
}
const finCell = (l: LifecycleRow): Cell => (l.sd === 'Done' && l.settlement === 'Done' && l.payout === 'Done' ? 'Done' : l.sd === 'Pending' && l.settlement === 'Pending' && l.payout === 'Pending' ? 'Pending' : 'In Progress')
const goLiveCell = (l: LifecycleRow): Cell => (l.firstTxn === 'Done' && l.apna === 'Done' ? 'Done' : l.firstTxn === 'Pending' && (l.apna ?? 'Pending') === 'Pending' ? 'Pending' : 'In Progress')
const installCell = (l: LifecycleRow): Cell => (l.installStatus === 'Approved' ? 'Done' : l.installStatus ? 'In Progress' : l.project === 'Locked' ? 'Locked' : 'Pending')
const FLOW: { key: string; label: string; cell: (l: LifecycleRow) => Cell | undefined }[] = [
  { key: 'loi', label: 'LOI', cell: (l) => l.docs?.LOI ?? l.loi },
  { key: 'legal', label: 'Legal', cell: legalDocsCell },
  { key: 'finance', label: 'Finance', cell: finCell },
  { key: 'clf', label: 'CLF', cell: (l) => l.clf },
  { key: 'install', label: 'Installation', cell: installCell },
  { key: 'golive', label: 'Go-live', cell: goLiveCell },
  { key: 'handover', label: 'Handover', cell: (l) => l.handover },
]

/** Franchise journey across all its sites: KYC → each step → handover, with "x of n sites" under each stage. */
export function FranchiseJourney({ r, kyc }: { r: Report; kyc?: ReactNode }) {
  const lcs = r.sites.map((s) => s.lifecycle).filter(Boolean) as LifecycleRow[]
  const n = r.sites.length
  return (
    <Card className="mb-4 p-3">
      <div className="grid grid-cols-3 gap-2 md:grid-cols-5 xl:grid-cols-9 [&>div]:min-w-0">
        <Stage label="Registration & KYC" value={kyc ?? (r.kyc ? <ToneBadge map={KYC_TONE} value={r.kyc.status} label={KYC_LABEL[r.kyc.status]} /> : undefined)} sub={r.application ? `${r.application.appId}${r.kyc ? ` · ${r.kyc.caseId}` : ''}` : undefined} />
        <Stage label="Sites / ATMs" value={n ? <Badge tone="info">{n} site{n > 1 ? 's' : ''}</Badge> : undefined} sub={n ? r.sites.map((s) => s.atmId || s.siteId).join(', ') : 'No site yet'} />
        {FLOW.map((st) => {
          const cells = lcs.map(st.cell)
          const c = agg(cells)
          return <Stage key={st.key} label={st.label} value={c ? <CellBadge c={c} /> : undefined} sub={n ? `${cells.filter((x) => x === 'Done').length} of ${n} done` : undefined} />
        })}
      </div>
    </Card>
  )
}

/** One row per site with the status of each stage; the row opens the site's full card on the Sites tab. */
export function SitesSummary({ r, onOpen }: { r: Report; onOpen: (siteId: string) => void }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Sites" icon="atm" description={`${r.sites.length} site${r.sites.length === 1 ? '' : 's'} · status of every step up to the handover to Operations`} />
      {!r.sites.length ? (
        <EmptyState icon="atm" title="No site yet" description="The site is created with Start site installation in Projects › Site installation." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-line bg-surface-2/60">
                {['Site / ATM', 'Location', 'Overall status', ...FLOW.map((x) => x.label), 'Open tasks'].map((h) => (
                  <th key={h} className="px-3 py-2 text-[10.5px] font-semibold whitespace-nowrap text-muted uppercase">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.sites.map((s) => {
                const l = s.lifecycle
                return (
                  <tr key={s.siteId} className="cursor-pointer border-b border-line last:border-0 hover:bg-brand-50/40" onClick={() => onOpen(s.siteId)}>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <span className="block font-medium text-brand-700">{s.siteId}</span>
                      <span className="block text-[11px] text-muted tabular-nums">ATM {s.atmId || 'not assigned yet'}</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-ink-soft">{[s.location, s.state].filter(Boolean).join(', ') || '—'}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{l ? <LifecycleStatus s={l.status} /> : '—'}</td>
                    {FLOW.map((st) => {
                      const c = l ? st.cell(l) : undefined
                      return <td key={st.key} className="px-3 py-2 whitespace-nowrap">{c ? <CellBadge c={c} /> : <span className="text-subtle">—</span>}</td>
                    })}
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">{l ? <>{l.tasks.open}{l.tasks.overdue ? <span className="ml-1 text-danger-700">({l.tasks.overdue} overdue)</span> : null}</> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}

/** Sites tab: one full card per site / ATM (opened at the site picked on the overview). */
export function SiteCards({ r, focus }: { r: Report; focus?: string }) {
  if (!r.sites.length) return <Card><EmptyState icon="atm" title="No site yet" description="The site is created with Start site installation in Projects › Site installation." /></Card>
  const sites = focus ? [...r.sites].sort((a, b) => (a.siteId === focus ? -1 : b.siteId === focus ? 1 : 0)) : r.sites
  return <>{sites.map((s, i) => <SiteCard key={s.siteId} s={s} index={i} total={sites.length} />)}</>
}
