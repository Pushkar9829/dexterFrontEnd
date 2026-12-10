// Site report (09.12, Master Data › Site master › Full report): the whole story of one site and its ATM on one page —
// a journey strip (site created → handover) with dates, a section per module, and one status-history timeline across
// every module with a filter, search, CSV and print. Read-only. Data: GET /sites/:siteId/report.
// Franchise details (application, KYC, hierarchy) are not shown here: they belong to Franchise master data.
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { get } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useApi } from '~/lib/useApi'
import { Badge, Button, DataTable, EmptyState, ErrorState, Loading, SearchInput, Select } from '~/ds/ui'
import { CellBadge, type LifecycleRow } from './Lifecycle'
import { Facts, Panel, Status, Val, dDate, dTime, enc, inr, selectChange } from './lib'
import { HandoverStatus, handoverLabel } from './SiteView'

type Doc = Record<string, any>
type TimelineItem = { at: string; group: string; module: string; actor?: string; action: string; detail?: string; ref?: string }
type Report = {
  generatedAt: string
  site: Doc
  lifecycle: (LifecycleRow & Doc) | null
  project: Doc | null
  legal: Doc[]
  finance: Doc[]
  installation: Doc | null
  apnaApp: Doc | null
  cashRegister: Doc | null
  handover: Doc | null
  tasks: { taskId: string; module: string; title: string; assignedTo?: string; status: string; priority?: string; createdAt?: string; dueAt?: string; completedAt?: string }[]
  emails: { emailId: string; at?: string; templateCode?: string; module?: string; event?: string; to?: string | string[]; subject?: string; status?: string }[]
  files: { fileId: string; originalName: string; mimeType?: string; size?: number; purpose?: string; entity?: string; uploadedByName?: string; createdAt?: string }[]
  timelineGroups: string[]
  timeline: TimelineItem[]
}

const LEGAL_NAME: Record<string, string> = { LOI: 'LOI', AFF: 'Affidavit', AGR: 'Agreement', KYC: 'KYC', PVC: 'PVC' }
const REGISTER_NAME: Record<string, string> = {
  settlement_mappings: 'WLA / settlement account', payout_accounts: 'Payout account', security_deposits: 'Security deposit', clf: 'Cash loading fund (CLF)',
  gst_invoices: 'GST invoice',
}
const regName = (r: string) => REGISTER_NAME[r] ?? r.replace(/_/g, ' ')

/** Finance keeps amounts in paise. */
const rupees = (paise: number) => inr(paise / 100)
/** The one line that says what a finance record is (amount, bank, reference). Account numbers arrive masked. */
function financeKey(f: Doc): string {
  const d = f.data ?? {}
  switch (f.register) {
    case 'security_deposits': return [d.amount != null && rupees(d.amount), d.sdPlan && `Plan ${d.sdPlan}`, d.txnNumber && `Txn ${d.txnNumber}`, d.paymentDate && dDate(d.paymentDate)].filter(Boolean).join(' · ')
    case 'clf': return [d.clfStatus && `${d.clfStatus} CLF`, d.clfAmount != null && rupees(d.clfAmount), d.utr && `UTR ${d.utr}`, d.siteFundingType].filter(Boolean).join(' · ')
    case 'settlement_mappings': return [d.mappingType, d.bankName, d.accountNumber, d.ifscCode, d.effectiveDate && `from ${dDate(d.effectiveDate)}`].filter(Boolean).join(' · ')
    case 'payout_accounts': return [d.bankName, d.accNo, d.ifsc, d.payoutStatus].filter(Boolean).join(' · ')
    default: return [d.invoiceNo, d.amount != null && rupees(d.amount), d.month].filter(Boolean).join(' · ')
  }
}

const latest = (xs: (string | undefined | null)[]) => xs.filter(Boolean).sort().pop() as string | undefined

type Stage = { label: string; state: string; at?: string; note?: string }
function journey(r: Report): Stage[] {
  const l = r.lifecycle
  const legalDone = r.legal.filter((d) => d.status === 'Approved')
  const fin = (reg: string) => r.finance.find((f) => f.register === reg)
  const finDone = ['security_deposits', 'settlement_mappings', 'payout_accounts', 'clf'].map(fin)
  const inst = r.installation
  const act = inst?.activation ?? {}
  return [
    { label: 'Site & project', state: 'Created', at: r.site.createdAt, note: r.site.projectId },
    { label: 'LOI', state: l?.loi ?? '—', at: r.legal.find((d) => d.kind === 'LOI' && d.status === 'Approved')?.approvedAt, note: l?.loiStage },
    { label: 'Legal', state: l?.legal ?? '—', at: legalDone.length === r.legal.length && r.legal.length ? latest(legalDone.map((d) => d.approvedAt)) : undefined, note: `${legalDone.length}/${r.legal.length || 5} approved` },
    { label: 'Finance', state: finDone.every((f) => f?.status === 'Approved') ? 'Done' : finDone.some(Boolean) ? 'In Progress' : 'Pending', at: finDone.every((f) => f?.status === 'Approved') ? latest(finDone.map((f) => f?.approvedAt)) : undefined, note: `${finDone.filter((f) => f?.status === 'Approved').length}/4 approved` },
    { label: 'Installation', state: inst ? (inst.approval === 'Approved' ? 'Done' : inst.status) : 'Not started', at: inst?.approval === 'Approved' ? latest((r.timeline.filter((t) => t.group === 'Installation' && /approved/i.test(t.action)).map((t) => t.at))) : inst?.startedAt, note: inst?.installId },
    { label: 'Go-live', state: l?.firstTxn ?? '—', at: act.cashLiveDate, note: [act.techLive === 'Live' && `Tech live ${dDate(act.techLiveDate)}`, act.cashLive === 'Live' && `Cash live ${dDate(act.cashLiveDate)}`].filter(Boolean).join(' · ') || undefined },
    { label: 'Apna App', state: r.apnaApp ? 'Done' : 'Pending', at: r.apnaApp?.createdAt, note: r.apnaApp?.appId },
    { label: 'Handover', state: handoverLabel(r.handover), at: r.handover?.takenOverAt, note: r.handover?.operationsExecutive },
  ]
}

const STAGE_TONE: Record<string, string> = { Done: 'bg-success-600', Approved: 'bg-success-600', Created: 'bg-success-600', Completed: 'bg-success-600', 'In Progress': 'bg-info-600', Pending: 'bg-warning-600', Locked: 'bg-slate-300', 'Handed over': 'bg-success-600', 'Awaiting takeover': 'bg-info-600' }

function Journey({ stages }: { stages: Stage[] }) {
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <ol className="flex min-w-max items-stretch gap-0 px-4 py-4">
        {stages.map((s, i) => (
          <li key={s.label} className="relative flex w-36 flex-col items-center text-center">
            {i > 0 ? <span className="absolute top-2.5 right-1/2 h-0.5 w-full bg-line" aria-hidden="true" /> : null}
            <span className={`relative z-[1] mb-1.5 h-5 w-5 rounded-full border-2 border-white shadow ${STAGE_TONE[s.state] ?? 'bg-slate-300'}`} aria-hidden="true" />
            <span className="text-[12px] font-semibold text-ink">{s.label}</span>
            <span className="mt-0.5"><Status s={s.state} /></span>
            <span className="mt-0.5 text-[11px] text-muted tabular-nums">{s.at ? dDate(s.at) : '—'}</span>
            {s.note ? <span className="mt-0.5 line-clamp-2 px-1 text-[10.5px] text-muted" title={s.note}>{s.note}</span> : null}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** A collapsible report section (open by default), so the page prints as one document. */
function Section({ title, count, children, open = true }: { title: string; count?: number; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-xl border border-line bg-white shadow-xs print:break-inside-avoid">
      <summary className="flex cursor-pointer list-none items-center gap-2 border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink">
        <span className="text-muted transition-transform group-open:rotate-90" aria-hidden="true">›</span>
        {title}
        {count != null ? <Badge>{count}</Badge> : null}
      </summary>
      {children}
    </details>
  )
}

export function ReportTab({ siteId }: { siteId: string }) {
  const res = useApi(() => get<Report>(`/sites/${enc(siteId)}/report`), [siteId])
  const [group, setGroup] = useState('')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(50)
  const r = res.data
  const items = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (r?.timeline ?? []).filter((t) => (!group || t.group === group) && (!s || `${t.module} ${t.action} ${t.actor ?? ''} ${t.detail ?? ''} ${t.ref ?? ''}`.toLowerCase().includes(s)))
  }, [r, group, q])

  if (res.loading && !r) return <Loading label="Building the site report…" />
  if (res.error && !r) return <ErrorState message={res.error} onRetry={() => res.reload()} />
  if (!r) return null
  const s = r.site
  const l = r.lifecycle
  const inst = r.installation
  const act = inst?.activation ?? {}
  const countBy = (g: string) => r.timeline.filter((t) => t.group === g).length
  const exportTimeline = () =>
    downloadCsv(`site-report-${siteId}-history`, ['Date & time', 'Module', 'Detail module', 'Action', 'By', 'Details', 'Reference'], items.map((t) => [dTime(t.at), t.group, t.module, t.action, t.actor ?? '', t.detail ?? '', t.ref ?? '']))

  return (
    <div className="space-y-4">
      {/* Summary + journey */}
      <Panel
        title="Site report"
        icon="fileText"
        description={`Everything recorded for ${s.siteId}${s.atmId ? ` / ATM ${s.atmId}` : ''} across every module · generated ${dTime(r.generatedAt)}`}
        action={
          <span className="flex items-center gap-1.5 print:hidden">
            <Button size="sm" variant="ghost" icon="refresh" onClick={() => res.reload()}>Refresh</Button>
            <Button size="sm" variant="secondary" icon="download" onClick={exportTimeline}>History CSV</Button>
            <Button size="sm" variant="secondary" icon="printer" onClick={() => window.print()}>Print / PDF</Button>
          </span>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          {l ? <span className="text-[12px] text-muted">LOI: {l.loiStage} · CLF: {l.clfStage}</span> : null}
          <span className="text-[12px] text-muted">Tasks: {r.tasks.filter((t) => !['Completed', 'Closed', 'Cancelled'].includes(t.status)).length} open of {r.tasks.length}</span>
          <span className="ml-auto text-[12px] text-muted">{r.timeline.length} history entries</span>
        </div>
        <Journey stages={journey(r)} />
      </Panel>

      {/* Site record: only what the page header and the details tab don't already show */}
      <Section title="Site record">
        <Facts
          cols={4}
          items={[
            { label: 'Site created', value: <Val v={`${dTime(s.createdAt)}${s.createdBy ? ` · ${s.createdBy}` : ''}`} /> },
            { label: 'ATM ID mapped', value: <Val v={dTime(s.atmMappedAt)} /> },
            { label: 'TIS', value: <Status s={s.steps?.tis?.status ?? 'Not Started'} /> },
            { label: 'Project executive', value: <Val v={r.project?.executive} /> },
          ]}
        />
      </Section>

      {/* Legal */}
      <Section title="Legal documents" count={r.legal.length}>
        {r.legal.length ? (
          <DataTable
            rows={r.legal}
            rowKey={(d: Doc) => d.docId}
            minWidth={900}
            columns={[
              { key: 'kind', header: 'Document', cell: (d: Doc) => <span className="font-medium">{LEGAL_NAME[d.kind] ?? d.kind}</span> },
              { key: 'status', header: 'Status', cell: (d: Doc) => <Status s={d.status} /> },
              { key: 'version', header: 'Version', cell: (d: Doc) => <Val v={d.version} /> },
              { key: 'uploaded', header: 'Last upload', cell: (d: Doc) => { const u = d.uploads?.[d.uploads.length - 1]; return u ? <span className="whitespace-nowrap">{u.file} · {u.by} · {dDate(u.uploadedAt)}</span> : <span className="text-muted">—</span> } },
              { key: 'review', header: 'Review', cell: (d: Doc) => { const u = d.uploads?.[d.uploads.length - 1]; return u?.decision ? <span className="whitespace-nowrap"><Status s={u.decision} /> {u.reviewer} · {dDate(u.reviewedAt)}</span> : <span className="text-muted">—</span> } },
              { key: 'uploads', header: 'Uploads', cell: (d: Doc) => <span className="tabular-nums">{d.uploads?.length ?? 0}</span> },
              { key: 'couriers', header: 'Couriers', cell: (d: Doc) => <span className="tabular-nums">{d.couriers?.length ?? 0}</span> },
              { key: 'approved', header: 'Approved', cell: (d: Doc) => <span className="whitespace-nowrap text-muted">{d.approvedAt ? `${dDate(d.approvedAt)} · ${d.approvedBy ?? ''}` : '—'}</span> },
            ]}
          />
        ) : <EmptyState icon="scale" title="No legal documents yet" description="Legal documents appear once the Legal team uploads the LOI." />}
      </Section>

      {/* Finance */}
      <Section title="Finance & accounts" count={r.finance.length}>
        {r.finance.length ? (
          <DataTable
            rows={r.finance}
            rowKey={(f: Doc) => f.recordId}
            minWidth={1000}
            columns={[
              { key: 'register', header: 'Register', className: 'whitespace-nowrap', cell: (f: Doc) => <span className="font-medium">{regName(f.register)}</span> },
              { key: 'id', header: 'Record', className: 'whitespace-nowrap', cell: (f: Doc) => <span className="tabular-nums text-muted">{f.recordId}</span> },
              { key: 'status', header: 'Status', cell: (f: Doc) => <Status s={f.status} /> },
              { key: 'key', header: 'Details', cell: (f: Doc) => <span className="block max-w-96 truncate" title={financeKey(f)}>{financeKey(f) || '—'}</span> },
              { key: 'maker', header: 'Created by', cell: (f: Doc) => <span className="whitespace-nowrap">{f.createdByName ?? f.createdBy ?? '—'} · {dDate(f.createdAt)}</span> },
              { key: 'verified', header: 'Verified', cell: (f: Doc) => <span className="whitespace-nowrap text-muted">{f.verifiedAt ? `${f.verifiedByName ?? ''} · ${dDate(f.verifiedAt)}` : '—'}</span> },
              { key: 'approved', header: 'Approved', cell: (f: Doc) => <span className="whitespace-nowrap text-muted">{f.approvedAt ? `${f.approvedByName ?? ''} · ${dDate(f.approvedAt)}` : '—'}</span> },
            ]}
          />
        ) : <EmptyState icon="wallet" title="No finance records yet" description="SD, CLF, WLA and payout records appear here once Finance or MIS enters them." />}
        <p className="border-t border-line px-4 py-2 text-[11px] text-muted">Account numbers and PAN are masked here; the full values stay in Finance.</p>
      </Section>

      {/* Installation */}
      <Section title="Installation">
        {inst ? (
          <Facts
            cols={4}
            items={[
              { label: 'Installation', value: <Link className="text-brand-700 hover:underline" to={`/projects/installation/${enc(inst.installId)}?source=report`}>{inst.installId}</Link> },
              { label: inst.approval && inst.approval !== inst.status ? 'Status / approval' : 'Status', value: <span><Status s={inst.status} />{inst.approval && inst.approval !== inst.status ? <> <Status s={inst.approval} /></> : null}</span> },
              { label: 'Project / CRM executive', value: <Val v={[inst.executive, inst.crmExecutive].filter(Boolean).join(' · ')} /> },
              { label: 'Started / target', value: <Val v={`${dDate(inst.startedAt)}${inst.targetDate ? ` → ${dDate(inst.targetDate)}` : ''}`} /> },
              { label: 'Readiness', value: <span className="tabular-nums">{inst.readiness.done}/{inst.readiness.total} done</span> },
              { label: 'Equipment', value: <span className="tabular-nums">{inst.equipment.done}/{inst.equipment.total} done</span> },
              { label: 'Documentation', value: <span className="tabular-nums">{inst.documentation.done}/{inst.documentation.total} done</span> },
              { label: 'Photos', value: <span className="tabular-nums">{inst.photos.total} ({inst.photos.accepted} accepted{inst.photos.rejected ? `, ${inst.photos.rejected} rejected` : ''})</span> },
              { label: 'Tech live', value: <Val v={act.techLive === 'Live' ? `Live · ${dDate(act.techLiveDate)}` : act.techLive} /> },
              { label: 'Cash live', value: <Val v={act.cashLive === 'Live' ? `Live · ${dDate(act.cashLiveDate)}` : act.cashLive} /> },
              { label: 'Submitted to Admin', value: <Val v={inst.submittedAt ? `${dTime(inst.submittedAt)} · ${inst.submittedBy ?? ''}` : undefined} /> },
              { label: 'Activation remark', value: <Val v={act.remarks} /> },
            ]}
          />
        ) : <EmptyState icon="wrench" title="Installation not started" description="The installation opens once Legal verifies the signed LOI." />}
      </Section>

      {/* Go-live & handover */}
      <Section title="Go-live & handover to Operations">
        <Facts
          cols={4}
          items={[
            { label: 'First transaction', value: l ? <CellBadge c={l.firstTxn as never} /> : <Val v={undefined} /> },
            { label: 'Apna App', value: <Val v={r.apnaApp ? `${r.apnaApp.appId} · ${r.apnaApp.sharedStatus ?? ''} · ${dDate(r.apnaApp.createdAt)}` : undefined} /> },
            { label: 'Cash loading register', value: <Val v={r.cashRegister ? `Mapped · ${dDate(r.cashRegister.mappedAt ?? r.cashRegister.at)}${r.cashRegister.mappedBy ? ` · ${r.cashRegister.mappedBy}` : ''}` : undefined} /> },
            { label: 'Handover', value: <HandoverStatus ho={r.handover} /> },
            { label: 'Operations executive', value: <Val v={r.handover?.operationsExecutive} /> },
            { label: 'Assigned', value: <Val v={r.handover?.assignedAt ? `${dTime(r.handover.assignedAt)} · ${r.handover.assignedBy ?? ''}` : undefined} /> },
            { label: 'Taken over', value: <Val v={r.handover?.takenOverAt ? `${dTime(r.handover.takenOverAt)} · ${r.handover.takenOverBy ?? ''}` : undefined} /> },
            { label: 'Takeover checklist', value: <Val v={r.handover?.checklist ? `${Object.values(r.handover.checklist).filter(Boolean).length}/${Object.keys(r.handover.checklist).length} checked` : undefined} /> },
          ]}
        />
      </Section>

      {/* Full status history */}
      <Section title="Full status history" count={r.timeline.length}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 print:hidden">
          <Select className="w-52" aria-label="Module" value={group} onChange={selectChange((v) => (setGroup(v), setShown(50)))}>
            <option value="">All modules ({r.timeline.length})</option>
            {r.timelineGroups.filter((g) => countBy(g) > 0).map((g) => (
              <option key={g} value={g}>{g} ({countBy(g)})</option>
            ))}
          </Select>
          <SearchInput className="min-w-52 flex-1" value={q} onChange={(e: { target: { value: string } }) => (setQ(e.target.value), setShown(50))} placeholder="Search action, person, details, reference" aria-label="Search history" />
          <span className="text-xs text-muted">{items.length} shown</span>
        </div>
        <DataTable
          rows={items.slice(0, shown)}
          rowKey={(t: TimelineItem) => `${t.at}|${t.module}|${t.action}|${t.ref ?? ''}`}
          minWidth={980}
          empty={<EmptyState icon="search" title="No history matches" description="Pick another module or clear the search." />}
          columns={[
            { key: 'at', header: 'Date & time', className: 'whitespace-nowrap', cell: (t: TimelineItem) => <span className="tabular-nums text-muted">{dTime(t.at)}</span> },
            { key: 'group', header: 'Module', className: 'whitespace-nowrap', cell: (t: TimelineItem) => <Badge>{t.group}</Badge> },
            { key: 'action', header: 'What happened', cell: (t: TimelineItem) => <span className="block max-w-md">{t.action}{t.module !== t.group ? <span className="block text-[11px] text-muted">{t.module}</span> : null}</span> },
            { key: 'actor', header: 'By', className: 'whitespace-nowrap', cell: (t: TimelineItem) => <Val v={t.actor} /> },
            { key: 'detail', header: 'Details', cell: (t: TimelineItem) => <span className="block max-w-md text-muted">{t.detail ?? '—'}</span> },
            { key: 'ref', header: 'Reference', className: 'whitespace-nowrap', cell: (t: TimelineItem) => <span className="tabular-nums text-muted">{t.ref ?? '—'}</span> },
          ]}
        />
        {items.length > shown ? (
          <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-2 print:hidden">
            <span className="text-xs text-muted">Showing {shown} of {items.length}</span>
            <Button size="sm" variant="secondary" onClick={() => setShown((n) => n + 100)}>Show more</Button>
            <Button size="sm" variant="ghost" onClick={() => setShown(items.length)}>Show all</Button>
          </div>
        ) : null}
      </Section>

      {/* Tasks, emails, files */}
      <Section title="Tasks" count={r.tasks.length} open={false}>
        <DataTable
          rows={r.tasks}
          rowKey={(t: Doc) => t.taskId}
          minWidth={900}
          empty={<EmptyState icon="listChecks" title="No tasks for this site" />}
          columns={[
            { key: 'id', header: 'Task', className: 'whitespace-nowrap', cell: (t: Doc) => <span className="tabular-nums text-muted">{t.taskId}</span> },
            { key: 'title', header: 'Title', cell: (t: Doc) => t.title },
            { key: 'module', header: 'Module', cell: (t: Doc) => t.module },
            { key: 'status', header: 'Status', cell: (t: Doc) => <Status s={t.status} /> },
            { key: 'assigned', header: 'Assigned to', cell: (t: Doc) => <Val v={t.assignedTo} /> },
            { key: 'due', header: 'Due', className: 'whitespace-nowrap', cell: (t: Doc) => <span className="text-muted">{dDate(t.dueAt) || '—'}</span> },
            { key: 'done', header: 'Completed', className: 'whitespace-nowrap', cell: (t: Doc) => <span className="text-muted">{dTime(t.completedAt) || '—'}</span> },
          ]}
        />
      </Section>
      <Section title="Emails sent" count={r.emails.length} open={false}>
        <DataTable
          rows={r.emails}
          rowKey={(e: Doc) => e.emailId}
          minWidth={900}
          empty={<EmptyState icon="mail" title="No emails for this site" />}
          columns={[
            { key: 'at', header: 'Sent', className: 'whitespace-nowrap', cell: (e: Doc) => <span className="tabular-nums text-muted">{dTime(e.at)}</span> },
            { key: 'subject', header: 'Subject', cell: (e: Doc) => <span className="block max-w-lg truncate" title={e.subject}>{e.subject ?? e.templateCode}</span> },
            { key: 'to', header: 'To', cell: (e: Doc) => <span className="block max-w-56 truncate">{Array.isArray(e.to) ? e.to.join(', ') : e.to}</span> },
            { key: 'module', header: 'Module', cell: (e: Doc) => <Val v={e.module} /> },
            { key: 'status', header: 'Status', cell: (e: Doc) => <Status s={e.status} /> },
          ]}
        />
      </Section>
      <Section title="Files" count={r.files.length} open={false}>
        <DataTable
          rows={r.files}
          rowKey={(f: Doc) => f.fileId}
          minWidth={800}
          empty={<EmptyState icon="fileText" title="No files linked to this site" />}
          columns={[
            { key: 'name', header: 'File', cell: (f: Doc) => f.originalName },
            { key: 'purpose', header: 'Purpose', cell: (f: Doc) => <Val v={f.purpose ?? f.entity} /> },
            { key: 'size', header: 'Size', className: 'whitespace-nowrap', cell: (f: Doc) => <span className="tabular-nums text-muted">{f.size ? `${Math.max(1, Math.round(f.size / 1024))} KB` : '—'}</span> },
            { key: 'by', header: 'Uploaded by', cell: (f: Doc) => <Val v={f.uploadedByName} /> },
            { key: 'at', header: 'On', className: 'whitespace-nowrap', cell: (f: Doc) => <span className="text-muted">{dTime(f.createdAt)}</span> },
          ]}
        />
      </Section>
    </div>
  )
}
