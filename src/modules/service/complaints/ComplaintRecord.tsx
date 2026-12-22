import { withReport as rep } from '@/lib/helpers'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { getServerRights, masterAccess, useRole } from '@/lib/rbac'
import { useAccess } from '@/lib/access'
import { useReportMode } from '@/lib/useReportMode'
import { downloadCsv } from '@/lib/export'
import { Timeline as TimelineList } from '@/ds/Timeline'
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
import { Stat, Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { dueIn, fmtDate, fmtDateTime, timeAgo } from '@/lib/dates'
import type { WfTask } from '@/pages/MyWork'
import {
  BASE,
  PRIORITY_TONE,
  STATUS_TONE,
  chainFor,
  contactText,
  dur,
  errMsg,
  plural,
  slaOf,
  useComplaintMeta,
  useEmployees,
  type ApiComplaint,
} from '../lib'
import { setLastOpened, type Complaint, RESPONSE_MIN } from '@/data/complaints'
import {
  AddActionDialog,
  AssignDialog,
  CloseDialog,
  EditDetailsDialog,
  MaintenanceDialog,
  ReopenDialog,
  ResolveDialog,
  SubmitDialog,
} from './dialogs'
import { useComplaintRights } from './rights'
import { closeBlock, resolveBlock, safeDownload, syncLocal, useLocalComplaint } from './record-local'
import { ComposeEmailDialog, EscalateDialog, ScheduleVisitDialog } from './record-dialogs'
import {
  AiReviewCard,
  ComplainantCard,
  DependenciesCard,
  FieldVisitsCard,
  FollowUpTasksCard,
  LoggedEmailsCard,
  NotFound,
  WorkflowCard,
} from './record-panels'
import { EMPTY_WORK, RecordOpsContext, useOpsItems } from './dash-data'
import { RecordStateContext, overlayState, useRecordState } from './record-state'
import { Strip, StripItem } from '@/ds/Strip'

type Dialog =
  'assign' | 'action' | 'edit' | 'resolve' | 'close' | 'reopen' | 'submit' | 'maintenance' | 'escalate' | 'visit' | 'email' | null
type Asset = {
  asset: {
    siteId?: string
    atmId?: string
    frId?: string
    projectId?: string
    siteType?: string
    machineType?: string
    location?: string
    address?: string
    state?: string
    district?: string
    pin?: string
    operational?: string
    engineer?: unknown
    installation?: unknown
  }
  complaints: ApiComplaint[]
  maintenance: {
    maintenanceId: string
    title: string
    ownerName?: string
    owner: string
    due: string
    source?: string
    status: 'Open' | 'Done'
    complaintId?: string
    doneAt?: string
  }[]
  stats: { total: number; open: number; byCategory: Record<string, number>; repeatCategories: string[]; downtimeH: number }
}
type Advice = { provider?: string; summary?: string; nextAction?: string; suggestedPriority?: string; reason?: string }
type Email = { emailId: string; at: string; subject: string; to: string[]; status: string; event?: string; templateCode?: string }

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'work', label: 'Tasks & emails' },
  { value: 'workflow', label: 'Workflow & visits' },
  { value: 'asset', label: 'Asset history' },
  { value: 'ai', label: 'AI assist' },
]
const enc = encodeURIComponent
const minLabel = (m: number) => (m >= 60 ? `${m / 60}h` : `${m}m`)
const text = (v: unknown) =>
  v == null || v === ''
    ? undefined
    : typeof v === 'object'
      ? Object.values(v as Record<string, unknown>)
          .filter((x) => typeof x === 'string' && x)
          .join(' · ') || undefined
      : String(v)

export default function ComplaintRecord() {
  const { complaintId = '' } = useParams()
  const toast = useToast()
  const rights = useComplaintRights()
  const { canChain } = useAccess()
  const [params] = useSearchParams()
  const { isReport } = useReportMode()
  const tab = params.get('tab') || 'overview'
  const [dialog, setDialog] = useState<Dialog>(null)
  const [prefill, setPrefill] = useState('')
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(t)
  }, [])

  // Fresh record with its history, mirrored into the shared complaint store (as the current app's fetchComplaint does).
  const rec = useApi(() => get<ApiComplaint>(`/complaints/${enc(complaintId)}`).then((r) => (syncLocal(r), r)), [complaintId])
  // useApi keeps the previous record while the next one loads (or after it fails): only the record for this URL counts.
  const c = rec.data && rec.data.complaintId.toLowerCase() === complaintId.toLowerCase() ? rec.data : null
  const stored = useLocalComplaint(complaintId)
  // Tasks, field visits, vendor and spare dependencies: from /ops-dash/items in API mode (same items as the
  // Operations dashboard), the shared browser store otherwise.
  const ops = useOpsItems(apiEnabled, complaintId)
  // Notes, email log and AI review: /complaints/:id/record-state in API mode.
  const state = useRecordState(apiEnabled, complaintId)
  const local = apiEnabled && stored ? overlayState({ ...stored, ...(ops.byComplaint.get(stored.id) ?? EMPTY_WORK) }, state.data) : stored
  const asset = useApi(() => (c ? get<Asset>(`/complaints/assets/${enc(c.atmId)}`) : Promise.resolve(null)), [c?.atmId])
  // The current app's "Complaint 360" entry reopens the last complaint viewed.
  useEffect(() => {
    if (c?.complaintId) setLastOpened(c.complaintId)
  }, [c?.complaintId])

  if (rec.error && !c && !rec.loading) return <NotFound complaintId={complaintId} error={rec.error} onRetry={rec.reload} />
  if (!c) return <Loading />

  const open = c.status === 'Open'
  const s = slaOf(c, now)
  const resolveWhy = open && rights.edit ? resolveBlock(c) : null
  // RBAC phase 6: CRM verify / close = chain ops.complaints.crm-check · Verify (legacy / shadow → rights.close)
  const canCrmCheck = canChain('ops.complaints.crm-check', 'Verify', rights.close)
  const closeWhy = c.status === 'Resolved' && canCrmCheck ? closeBlock(c) : null
  const level = Math.max(c.escalationLevel, local?.escalationLevel ?? 1)
  const done = (next: ApiComplaint, msg: string) => {
    rec.setData({ ...next, repeatCount: c.repeatCount })
    setDialog(null)
    toast.success(msg)
    asset.reload()
  }
  const exportOne = () =>
    downloadCsv(
      `${c.complaintId}`,
      ['Section', 'Field', 'Value'],
      [
        ['Complaint', 'ID', c.complaintId],
        ['Complaint', 'Title', c.title],
        ['Complaint', 'Received', fmtDateTime(c.receivedAt)],
        ['Complaint', 'Status', `${c.status} · ${c.subStatus}`],
        ['Complaint', 'Priority', c.priority],
        ['Complaint', 'Category', `${c.category} / ${c.subcategory}`],
        ['Complaint', 'Owner', c.ownerName ?? 'Unassigned'],
        ['Complaint', 'Department', c.department],
        ['Complaint', 'Docket', c.docket],
        ['Complaint', 'Ticket no.', c.ticketNo ?? 'Awaited'],
        ['Complaint', 'FLM', c.flm ?? '—'],
        ['Site', 'ATM / site', `${c.atmId} · ${c.siteId}`],
        ['Site', 'Franchise', `${c.franchiseName} · ${c.frId}`],
        ['SLA', 'Resolution due', fmtDateTime(c.slaDueAt)],
        ['SLA', 'State', `${s.state} · ${s.text}`],
        ['Escalation', 'Level', `L${c.escalationLevel}`],
        ['Resolution', 'Outcome', c.resolution ? `${c.resolution.outcome} · ${c.resolution.note}` : 'Pending'],
        ...c.updates.map((u) => ['Update', fmtDateTime(u.at), `${u.kind} · ${u.by} · ${u.text}`]),
        ...(c.history ?? []).map((h) => ['History', fmtDateTime(h.at), `${h.by} · ${h.text}`]),
      ],
    )

  return (
    <RecordOpsContext.Provider value={apiEnabled ? ops : null}>
      <RecordStateContext.Provider value={apiEnabled ? state : null}>
        <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
          {apiEnabled && state.error ? (
            <Alert tone="danger" className="mb-3" title="Notes, emails and the AI review could not be loaded">
              {state.error}{' '}
              <button type="button" className="font-semibold underline" onClick={state.reload}>
                Retry
              </button>
            </Alert>
          ) : null}
          {apiEnabled && ops.error ? (
            <Alert tone="danger" className="mb-3" title="Tasks, field visits and dependencies could not be loaded">
              {ops.error}{' '}
              <button type="button" className="font-semibold underline" onClick={ops.reload}>
                Retry
              </button>
            </Alert>
          ) : null}
          <PageHeader
            title={c.complaintId}
            breadcrumbs={[{ label: 'Complaints', to: rep(BASE, isReport) }]}
            meta={
              <>
                <StatusBadge value={c.status} map={STATUS_TONE} label={c.status === 'Resolved' ? 'Awaiting closure' : c.status} />
                <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge>
                <StatusBadge value={s.state} label={open ? `SLA ${s.text}` : s.text} />
                {c.escalationLevel > 1 && open ? (
                  <Badge tone={c.escalationLevel >= 3 ? 'danger' : 'warning'}>Escalated L{c.escalationLevel}</Badge>
                ) : null}
              </>
            }
            actions={
              <>
                <Button variant="secondary" size="sm" icon="download" onClick={exportOne}>
                  Export
                </Button>
                {open && c.crmCheck === 'Pending' && rights.edit ? (
                  <Button size="sm" icon="send" onClick={() => setDialog('submit')}>
                    Check and submit
                  </Button>
                ) : null}
                {open && rights.edit ? (
                  <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setDialog('edit')}>
                    Edit details
                  </Button>
                ) : null}
                {open && rights.assign ? (
                  <Button variant="secondary" size="sm" icon="userPlus" onClick={() => setDialog('assign')}>
                    {c.owner ? 'Reassign' : 'Assign'}
                  </Button>
                ) : null}
                {open && rights.edit ? (
                  <Button variant="secondary" size="sm" icon="plus" onClick={() => (setPrefill(''), setDialog('action'))}>
                    Add action
                  </Button>
                ) : null}
                {open && rights.edit ? (
                  <Button
                    size="sm"
                    icon="checkCircle"
                    onClick={() => setDialog('resolve')}
                    title={resolveWhy ? `${resolveWhy} You can still save progress.` : undefined}
                  >
                    Update resolution
                  </Button>
                ) : null}
                {c.status === 'Resolved' && canCrmCheck ? (
                  <Button
                    variant="success-outline"
                    size="sm"
                    icon="check"
                    disabled={!!closeWhy}
                    title={closeWhy ?? undefined}
                    onClick={() => setDialog('close')}
                  >
                    Verify and close
                  </Button>
                ) : null}
                {!open && rights.close ? (
                  <Button variant="danger-soft" size="sm" icon="refresh" onClick={() => setDialog('reopen')}>
                    Re-Open
                  </Button>
                ) : null}
              </>
            }
          />

          <Card className="mb-3 px-4 py-3">
            <h2 className="text-title font-semibold text-ink">{c.title}</h2>
            <p className="mt-1 text-body text-muted">
              {c.atmId} · {c.franchiseName || c.frId} · {c.category} / {c.subcategory} · Received {fmtDateTime(c.receivedAt)} (
              {timeAgo(c.receivedAt)}) · Owner {c.ownerName ?? 'not assigned'} · {c.department} · Docket {c.docket}
              {c.flm ? ` · FLM ${c.flm}` : ''}
            </p>
            <TicketLine c={c} canEdit={!!apiEnabled && rights.edit} onSaved={rec.reload} />
            {c.evidenceGeo?.length ? (
              <p className="mt-1 text-label text-muted">
                Evidence GPS:{' '}
                {c.evidenceGeo.map((g, i) => (
                  <a
                    key={i}
                    className="mr-2 text-brand-700 hover:underline"
                    href={`https://maps.google.com/?q=${g.lat},${g.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    title={`Captured ${fmtDateTime(g.at)}`}
                  >
                    {g.kind} {g.lat.toFixed(5)}, {g.lng.toFixed(5)}
                    {g.accuracyM ? ` (±${g.accuracyM} m)` : ''}
                  </a>
                ))}
              </p>
            ) : null}
            {open && c.crmCheck === 'Pending' ? (
              <Alert tone="info" className="mt-2">
                Raised in the app{c.raisedByName ? ` by ${c.raisedByName}` : ''}. The CRM Executive checks it, modifies it if required and
                submits it; the level-1 e-mail goes out on submit.
              </Alert>
            ) : null}
            {!c.owner && open ? (
              <Alert tone="warning" className="mt-2">
                Not assigned yet. Assigning creates the owner's task (due at the SLA deadline) and sends the assignment email.
              </Alert>
            ) : null}
            {c.status === 'Resolved' ? (
              <Alert tone="info" className="mt-2">
                Resolved by {c.resolution?.by} on {fmtDateTime(c.resolution?.at ?? c.slaDueAt)}. Waiting for an authorised user to verify
                and close.
              </Alert>
            ) : null}
            {resolveWhy && c.owner ? (
              <Alert tone="warning" className="mt-2">
                {resolveWhy} You can still save progress from Update resolution.
              </Alert>
            ) : null}
            {closeWhy ? (
              <Alert tone="warning" className="mt-2">
                {closeWhy} Another authorised user must verify and close it.
              </Alert>
            ) : null}
          </Card>

          <Tabs chips className="!mb-3" tabs={TABS} param="tab" />
          <TabBody
            tab={tab}
            c={c}
            local={local}
            level={level}
            now={now}
            asset={asset}
            rights={rights}
            onDialog={setDialog}
            onPrefill={setPrefill}
          />

          {dialog === 'assign' ? (
            <AssignDialog c={c} onClose={() => setDialog(null)} onDone={(n) => done(n, `Assigned to ${n.ownerName ?? 'owner'}`)} />
          ) : null}
          {dialog === 'action' ? (
            <AddActionDialog c={c} prefill={prefill} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Action added')} />
          ) : null}
          {dialog === 'edit' ? (
            <EditDetailsDialog c={c} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Details updated')} />
          ) : null}
          {dialog === 'resolve' ? (
            <ResolveDialog c={c} onClose={() => setDialog(null)} onDone={(n) => done(n, 'Resolution recorded')} />
          ) : null}
          {dialog === 'close' ? (
            <CloseDialog c={c} onClose={() => setDialog(null)} onDone={(n) => done(n, `${c.complaintId} closed`)} />
          ) : null}
          {dialog === 'submit' ? (
            <SubmitDialog
              c={c}
              onClose={() => setDialog(null)}
              onDone={(n) => done(n, `${c.complaintId} submitted · level-1 e-mail sent`)}
            />
          ) : null}
          {dialog === 'reopen' ? (
            <ReopenDialog c={c} onClose={() => setDialog(null)} onDone={(n) => done(n, `${c.complaintId} reopened`)} />
          ) : null}
          {dialog === 'escalate' ? (
            <EscalateDialog
              c={c}
              level={level}
              onClose={() => setDialog(null)}
              onDone={(n) => {
                done(n, `${n.complaintId} escalated to L${n.escalationLevel}`)
                state.reload()
              }}
            />
          ) : null}
          {dialog === 'visit' ? <ScheduleVisitDialog c={c} onClose={() => setDialog(null)} /> : null}
          {dialog === 'email' ? <ComposeEmailDialog c={c} onClose={() => setDialog(null)} /> : null}
          {dialog === 'maintenance' ? (
            <MaintenanceDialog
              atmId={c.atmId}
              complaintId={c.complaintId}
              defaultTitle={`${c.subcategory} · preventive check`}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null)
                asset.reload()
              }}
            />
          ) : null}
        </div>
      </RecordStateContext.Provider>
    </RecordOpsContext.Provider>
  )
}

type Rights = ReturnType<typeof useComplaintRights>
type AssetState = { data: Asset | null; loading: boolean; error: string | null; reload: () => void }

type TabProps = {
  tab: string
  c: ApiComplaint
  local?: Complaint
  level: number
  now: number
  asset: AssetState
  rights: Rights
  onDialog: (d: Dialog) => void
  onPrefill: (t: string) => void
}

function TabBody({ tab, c, local, level, now, asset, rights, onDialog, onPrefill }: TabProps) {
  if (tab === 'timeline') return <Timeline c={c} />
  if (tab === 'work') return <Work c={c} local={local} rights={rights} now={now} onDialog={onDialog} />
  if (tab === 'workflow')
    return (
      <div className="grid gap-4 pb-4">
        <WorkflowCard c={c} rights={rights} />
        <FieldVisitsCard c={c} local={local} canEdit={rights.edit} onSchedule={() => onDialog('visit')} />
        <DependenciesCard c={c} local={local} canEdit={rights.edit} />
      </div>
    )
  if (tab === 'asset') return <AssetHistory c={c} asset={asset} rights={rights} onDialog={onDialog} />
  if (tab === 'ai')
    return (
      <AiAssist
        c={c}
        local={local}
        now={now}
        canEdit={rights.edit}
        canAct={rights.edit && c.status === 'Open'}
        onUse={(t) => (onPrefill(t), onDialog('action'))}
      />
    )
  return (
    <OverviewTab
      c={c}
      local={local}
      level={level}
      now={now}
      asset={asset.data}
      canEdit={rights.edit}
      canReopen={rights.close}
      onDialog={onDialog}
    />
  )
}

/* -------------------------------------------------------------------------------- overview */

function OverviewTab({
  c,
  local,
  level,
  now,
  asset,
  canEdit,
  canReopen,
  onDialog,
}: {
  c: ApiComplaint
  local?: Complaint
  level: number
  now: number
  asset: Asset | null
  canEdit: boolean
  canReopen: boolean
  onDialog: (d: Dialog) => void
}) {
  const meta = useComplaintMeta()
  const role = useRole()
  const { isReport } = useReportMode()
  const toast = useToast()
  const s = slaOf(c, now)
  const open = c.status === 'Open'
  const respMin = c.respondedAt ? Math.round((new Date(c.respondedAt).getTime() - new Date(c.receivedAt).getTime()) / 60_000) : null
  const chain = chainFor(meta, c.department)
  const due = new Date(c.slaDueAt).getTime()
  // Backend escalation job: L2 at the SLA deadline, L3 once half the SLA again has passed.
  const nextAt = c.escalationLevel < 2 ? due : c.escalationLevel < 3 ? due + (c.slaHours * 3_600_000) / 2 : null
  const a = asset?.asset
  const files = [...c.attachments, ...c.updates.flatMap((u) => u.fileIds ?? [])]
  const canEscalate = open && canEdit && level < chain.length
  // Manual escalations recorded in the shared store (Escalate now) that the server does not know about yet.
  const manual = (local?.escalations ?? []).filter((e) => e.note.startsWith('Manual') && !c.escalations.some((x) => x.at === e.at))
  const approvals =
    !c.frSignOff && !c.hdValidation
      ? 'FR sign-off and HD Team validation required'
      : !c.frSignOff
        ? 'HD Team validation recorded · FR sign-off required'
        : !c.hdValidation
          ? 'FR sign-off received · HD Team validation required'
          : 'FR sign-off and HD Team validation recorded'
  const day = (d?: string) => (d ? fmtDate(`${d}T12:00:00+05:30`) : 'Not yet recorded')

  return (
    <div className="grid gap-4 pb-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="Issue" icon="alertCircle" />
        <DetailList
          items={[
            { label: 'Email subject', value: <span className="tabular-nums">{c.title}</span> },
            { label: 'Issue category', value: `${c.category} / ${c.subcategory}` },
            { label: 'FLM status', value: c.flm ?? undefined },
            { label: 'Priority', value: <Badge tone={PRIORITY_TONE[c.priority]}>{c.priority}</Badge> },
            { label: 'Issue remark', value: c.details ? <span className="whitespace-pre-wrap">{c.details}</span> : undefined },
            c.component ? { label: 'Component', value: c.component } : null,
            c.crmCheck
              ? {
                  label: 'CRM check',
                  value:
                    c.crmCheck === 'Pending' ? (
                      <Badge tone="warning">Pending CRM check</Badge>
                    ) : (
                      `Submitted${c.submittedByName ? ` by ${c.submittedByName}` : ''}${c.submittedAt ? ` · ${fmtDateTime(c.submittedAt)}` : ''}`
                    ),
                }
              : null,
            { label: 'ATM impact', value: <StatusBadge value={c.impact} /> },
            { label: 'Sub-status', value: c.subStatus },
            {
              label: 'Last action',
              value:
                local?.lastAction ??
                (c.updates.at(-1) ? `${c.updates.at(-1)!.text} · ${timeAgo(c.updates.at(-1)!.at)}` : 'Complaint logged'),
            },
            { label: 'Proposed fix', value: c.proposedFix || undefined },
            { label: 'Reported by', value: `${c.reportingAuthority} · ${c.channel}` },
            {
              label: 'Logged by',
              value: c.raisedByName
                ? `${c.raisedByName}${c.raisedVia ? ` (${c.raisedVia === 'Franchise' ? 'franchise app' : 'staff'})` : ''}`
                : undefined,
            },
            {
              label: 'Complaint ageing',
              value: open ? dur(now - new Date(c.receivedAt).getTime()) : `Closed ${c.closedAt ? fmtDateTime(c.closedAt) : ''}`,
            },
            {
              label: 'Files',
              value: files.length ? (
                <span className="flex flex-wrap gap-2">
                  {files.map((id, i) => (
                    <button
                      key={`${id}-${i}`}
                      type="button"
                      className="text-brand-700 hover:underline"
                      onClick={() => void safeDownload(`/files/${enc(id)}/download`, id, toast.error)}
                    >
                      File {i + 1}
                    </button>
                  ))}
                </span>
              ) : (
                'None'
              ),
            },
            c.repeatCount
              ? {
                  label: 'Repeat issue',
                  value: (
                    <Badge tone="warning">
                      {plural(c.repeatCount, 'other complaint')} at this ATM in {c.category}
                    </Badge>
                  ),
                }
              : null,
          ]}
        />
      </Card>

      <div className="grid content-start gap-4">
        <Card>
          <CardHeader title="SLA" icon="clock" description={`Response ${minLabel(RESPONSE_MIN[c.priority])} · resolution ${c.slaHours}h`} />
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3">
            <Stat label="State" value={<StatusBadge value={s.state} />} hint={s.text} />
            <Stat label="Resolution due" value={fmtDateTime(c.slaDueAt)} hint={open ? dueIn(c.slaDueAt, now).text : undefined} />
            <Stat
              label="Response"
              value={respMin == null ? 'Not yet' : respMin <= RESPONSE_MIN[c.priority] ? 'Met' : 'Missed'}
              hint={
                c.respondedAt
                  ? `${fmtDateTime(c.respondedAt)} · ${dur(respMin! * 60_000)}`
                  : c.responseDueAt
                    ? `Due ${fmtDateTime(c.responseDueAt)}`
                    : undefined
              }
            />
          </div>
          <p className="border-t border-line px-4 py-2 text-xs text-muted">
            The clock runs continuously from receipt (restarts on reopen). It does not pause for vendors or spares.
          </p>
        </Card>

        <Card>
          <CardHeader
            title="Assignment and escalation"
            icon="users"
            action={
              canEscalate ? (
                <Button size="sm" variant="secondary" icon="trendingUp" onClick={() => onDialog('escalate')}>
                  Escalate now
                </Button>
              ) : null
            }
          />
          <DetailList
            items={[
              {
                label: 'Owner',
                value: c.ownerName ? (
                  `${c.ownerName}${c.assignedAt ? ` · since ${fmtDateTime(c.assignedAt)}` : ''}`
                ) : (
                  <span className="text-warning-700">Not assigned</span>
                ),
              },
              { label: 'Department', value: c.department },
              // UAT 15.12.2026: auto-selected at registration from the Site Master / franchise / employee database
              { label: 'RH', value: contactText(c.contacts?.rh) },
              { label: 'SSM', value: contactText(c.contacts?.ssm) },
              { label: 'RM', value: contactText(c.contacts?.rm) },
              { label: 'Engineer', value: contactText(c.contacts?.engineer) },
              {
                label: 'Escalation route',
                value: (
                  <ol className="flex flex-wrap items-center gap-1">
                    {chain.map((l, i) => (
                      <li key={l.level} className="flex items-center gap-1">
                        <Badge
                          tone={
                            l.level === c.escalationLevel ? (l.level === 1 ? 'brand' : l.level === 2 ? 'warning' : 'danger') : 'neutral'
                          }
                          dot={l.level === c.escalationLevel}
                        >
                          L{l.level} · {l.role}
                        </Badge>
                        {i < chain.length - 1 ? <span className="text-subtle">→</span> : null}
                      </li>
                    ))}
                  </ol>
                ),
              },
              {
                label: 'Next level',
                value: open
                  ? nextAt
                    ? `L${c.escalationLevel + 1} automatically at ${fmtDateTime(nextAt)}`
                    : 'Highest level reached'
                  : 'Not escalating (not open)',
              },
              {
                label: 'Escalations',
                value: c.escalations.length ? (
                  <ul className="space-y-0.5">
                    {c.escalations.map((e, i) => (
                      <li key={i}>
                        L{e.level} · {fmtDateTime(e.at)}
                        {e.to ? ` · ${e.to}` : ''}
                        {e.note ? <span className="text-muted"> · {e.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  'None'
                ),
              },
              manual.length
                ? {
                    label: 'Manual escalation',
                    value: (
                      <ul className="space-y-0.5">
                        {manual.map((e, i) => (
                          <li key={i}>
                            L{e.level} · {fmtDateTime(e.at)} <span className="text-muted">· {e.note}</span>
                          </li>
                        ))}
                      </ul>
                    ),
                  }
                : null,
              {
                label: 'Last reminder',
                value: local?.lastReminder
                  ? `${fmtDateTime(local.lastReminder.at)}${local.lastReminder.task ? ` · linked task ${local.lastReminder.task}` : ''}`
                  : 'No reminder sent',
              },
            ]}
          />
        </Card>
      </div>

      <ComplainantCard c={c} />

      <Card>
        <CardHeader
          title="Site and franchise"
          icon="atm"
          action={
            masterAccess(role) !== 'none' && c.siteId ? (
              <Link
                className="text-xs font-medium text-brand-700 hover:underline"
                to={rep(`/projects/site-master/${enc(c.siteId)}`, isReport)}
              >
                Open site
              </Link>
            ) : undefined
          }
        />
        <DetailList
          items={[
            { label: 'ATM ID', value: <span className="tabular-nums">{c.atmId}</span> },
            { label: 'Site ID', value: c.siteId },
            { label: 'Complainant / FR', value: `${c.franchiseName || '—'} · ${c.frId}` },
            { label: 'FR mobile', value: c.frMobile },
            { label: 'FR email', value: c.frEmail },
            { label: 'Location', value: a ? [a.location, a.address, a.district, a.state, a.pin].filter(Boolean).join(', ') : c.state },
            { label: 'Machine', value: a ? [a.machineType, a.siteType].filter(Boolean).join(' · ') || undefined : undefined },
            { label: 'Project', value: c.project ?? (a?.siteType ? (a.siteType === 'BM' ? 'HPY-BM' : 'HPY-WLA') : a?.projectId) },
            { label: 'Engineer', value: text(a?.engineer) },
            { label: 'Installation', value: text(a?.installation) },
            { label: 'Operational', value: text(a?.operational) },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title="Resolution and closure"
          icon="checkCircle"
          action={
            !open && canReopen ? (
              <Button size="sm" variant="danger-soft" icon="refresh" onClick={() => onDialog('reopen')}>
                Re-Open
              </Button>
            ) : null
          }
        />
        <DetailList
          items={[
            {
              label: 'Status of complaint',
              value: (
                <StatusBadge
                  value={c.status}
                  map={STATUS_TONE}
                  label={
                    c.status === 'Resolved'
                      ? 'Resolved · awaiting closure'
                      : c.status === 'Open' && c.reopens.length
                        ? 'Open · Reopened'
                        : c.status
                  }
                />
              ),
            },
            {
              label: 'Outcome',
              value: c.resolution ? (
                <Badge
                  tone={c.resolution.outcome === 'Resolved' ? 'success' : c.resolution.outcome === 'Not resolved' ? 'danger' : 'warning'}
                >
                  {c.resolution.outcome}
                </Badge>
              ) : (
                'Pending'
              ),
            },
            {
              label: 'Resolution',
              value: c.resolution ? `${c.resolution.note} · ${c.resolution.by}, ${fmtDateTime(c.resolution.at)}` : undefined,
            },
            { label: 'Component replaced', value: c.resolution?.replacement },
            { label: 'Downtime', value: c.resolution?.downtimeH != null ? `${c.resolution.downtimeH} h` : undefined },
            {
              label: 'Complaint closure date',
              value: local?.redressalDate ? day(local.redressalDate) : c.closedAt ? fmtDate(c.closedAt) : day(undefined),
            },
            { label: 'Evidence', value: local?.evidence ? 'Restoration evidence recorded' : 'Not recorded' },
            { label: 'HD validation', value: c.hdValidation ? 'Done' : 'Not yet' },
            { label: 'FR sign-off', value: c.frSignOff ? 'Received' : 'Not received' },
            { label: 'Approval', value: approvals },
            { label: 'Remark', value: local?.remark || undefined },
            {
              label: 'Closed',
              value: c.closedAt ? `${fmtDateTime(c.closedAt)} by ${c.closedBy ?? '—'} · SLA ${c.slaMet ? 'met' : 'missed'}` : undefined,
            },
            c.reopens.length
              ? {
                  label: 'Reopened',
                  value: (
                    <ul className="space-y-0.5">
                      {c.reopens.map((r, i) => (
                        <li key={i}>
                          {fmtDateTime(r.at)} · {r.by} · {r.reason}
                        </li>
                      ))}
                    </ul>
                  ),
                }
              : null,
          ]}
        />
      </Card>
    </div>
  )
}

/* -------------------------------------------------------------------------------- timeline */

const KIND_TONE: Record<string, string> = {
  Engineer: 'info',
  Field: 'teal',
  Note: 'neutral',
  Visit: 'violet',
  Spare: 'sky',
  Vendor: 'indigo',
}

function Timeline({ c }: { c: ApiComplaint }) {
  const toast = useToast()
  type Item = { at: string; by: string; title: string; body?: string; kind?: string; files?: string[] }
  const items: Item[] = [
    ...c.updates.map((u) => ({
      at: u.at,
      by: `${u.by}${u.byRole ? ` (${u.byRole})` : ''}`,
      title: `${u.kind} update${u.subStatus ? ` → ${u.subStatus}` : ''}`,
      body: u.text,
      kind: u.kind,
      files: u.fileIds,
    })),
    // history repeats each update as "<Kind> update"; keep the other events (assignment, edits, escalation, resolution…)
    ...(c.history ?? [])
      .filter((h) => !/^(Engineer|Field|Note|Visit|Spare|Vendor) update/.test(h.text))
      .map((h) => ({
        at: h.at,
        by: h.by,
        title: h.text,
        body: h.diff?.length ? h.diff.map((d) => `${d.field}: ${String(d.from ?? '—')} → ${String(d.to ?? '—')}`).join(' · ') : undefined,
      })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  if (!items.length)
    return (
      <EmptyState icon="history" title="No activity yet" description="Assignments, updates, escalations and the resolution appear here." />
    )
  return (
    <Card className="mb-4">
      <TimelineList
        className="px-4 py-3"
        items={items.map((it) => ({
          at: it.at,
          by: it.by,
          text: it.title,
          badge: it.kind ? <Badge tone={KIND_TONE[it.kind] ?? 'neutral'}>{it.kind}</Badge> : null,
          detail:
            it.body || it.files?.length ? (
              <>
                {it.body}
                {it.files?.length ? (
                  <span className="mt-0.5 flex flex-wrap gap-2 text-xs">
                    {it.files.map((f, j) => (
                      <button
                        key={f}
                        type="button"
                        className="text-brand-700 hover:underline"
                        onClick={() => void safeDownload(`/files/${enc(f)}/download`, f, toast.error)}
                      >
                        Evidence {j + 1}
                      </button>
                    ))}
                  </span>
                ) : null}
              </>
            ) : null,
        }))}
      />
    </Card>
  )
}

/* -------------------------------------------------------------------------- tasks and emails */

function Work({
  c,
  local,
  rights,
  now,
  onDialog,
}: {
  c: ApiComplaint
  local?: Complaint
  rights: Rights
  now: number
  onDialog: (d: Dialog) => void
}) {
  const toast = useToast()
  const people = useEmployees()
  const mods = getServerRights()?.modules ?? {}
  const canTasks = (mods.Tasks ?? []).includes('View')
  const canCloseTask = (mods.Tasks ?? []).includes('Close')
  const canEmail = (mods.Email ?? []).includes('View')
  const tasks = useApi(
    () =>
      canTasks
        ? get<{ items: WfTask[] }>('/workflow/tasks', { refId: c.complaintId, limit: 50, sort: '-createdAt' }).then((r) => r.items)
        : Promise.resolve([] as WfTask[]),
    [c.complaintId, c.status, c.owner],
  )
  const emails = useApi(
    () =>
      canEmail
        ? get<{ items: Email[] }>('/workflow/emails', { refId: c.complaintId, limit: 50 }).then((r) => r.items)
        : Promise.resolve([] as Email[]),
    [c.complaintId, c.status, c.owner],
  )
  const [busy, setBusy] = useState<string | null>(null)
  const nameOf = (id?: string) => people?.find((p) => p.employeeId === id)?.name ?? id ?? '—'
  const complete = async (t: WfTask) => {
    setBusy(t.taskId)
    try {
      await post(`/workflow/tasks/${enc(t.taskId)}/complete`, {})
      toast.success(`${t.taskId} marked done`)
      tasks.reload()
    } catch (e) {
      toast.error('Could not update the task', errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const exportTasks = () =>
    downloadCsv(
      `${c.complaintId}-tasks`,
      ['Task ID', 'Task', 'Owner', 'Due', 'Priority', 'Status', 'Level'],
      (tasks.data ?? []).map((t) => [
        t.taskId,
        t.title,
        nameOf(t.assignedTo),
        t.dueAt ? fmtDateTime(t.dueAt) : '',
        t.priority,
        t.status,
        `L${t.escalationLevel ?? 1}`,
      ]),
    )

  return (
    <div className="grid gap-4 pb-4">
      <Card className="flex flex-col overflow-hidden">
        <CardHeader
          title="Tasks"
          icon="listChecks"
          description="Created by the workflow on logging, assignment, resolution and reopening"
          action={
            canTasks && tasks.data?.length ? (
              <Button size="sm" variant="secondary" icon="download" onClick={exportTasks}>
                Export
              </Button>
            ) : null
          }
        />
        {!canTasks ? (
          <p className="px-4 py-4 text-body text-muted">Your role cannot view tasks.</p>
        ) : tasks.error ? (
          <ErrorState message={tasks.error} onRetry={tasks.reload} />
        ) : (
          <DataTable
            loading={tasks.loading && !tasks.data}
            rows={tasks.data ?? []}
            rowKey={(t: WfTask) => t.taskId}
            minWidth={760}
            skeletonRows={2}
            empty={<p className="px-4 py-6 text-center text-body text-muted">No tasks linked to this complaint.</p>}
            columns={[
              {
                key: 't',
                header: 'Task',
                cell: (t: WfTask) => (
                  <span className="block">
                    <span className="block max-w-[26rem] truncate font-medium text-ink" title={t.title}>
                      {t.title}
                    </span>
                    <Link
                      to={`/communication-hub/team-tasks/my/${enc(t.taskId)}`}
                      className="block text-caption text-brand-700 tabular-nums hover:underline"
                    >
                      {t.taskId}
                    </Link>
                  </span>
                ),
              },
              { key: 'o', header: 'Owner', cell: (t: WfTask) => nameOf(t.assignedTo) },
              {
                key: 'd',
                header: 'Due',
                cell: (t: WfTask) =>
                  t.dueAt ? (
                    <span
                      title={fmtDateTime(t.dueAt)}
                      className={
                        ['Completed', 'Cancelled'].includes(t.status)
                          ? 'text-muted'
                          : dueIn(t.dueAt).overdue
                            ? 'font-medium text-danger-700'
                            : 'text-ink-soft'
                      }
                    >
                      {['Completed', 'Cancelled'].includes(t.status) ? fmtDateTime(t.dueAt) : dueIn(t.dueAt).text}
                    </span>
                  ) : (
                    '—'
                  ),
              },
              {
                key: 's',
                header: 'Status',
                cell: (t: WfTask) => (
                  <span className="flex items-center gap-1">
                    <StatusBadge value={t.status} />
                    {t.escalationLevel && t.escalationLevel > 1 ? <Badge tone="danger">L{t.escalationLevel}</Badge> : null}
                  </span>
                ),
              },
              {
                key: 'a',
                header: '',
                align: 'right',
                cell: (t: WfTask) =>
                  canCloseTask && !['Completed', 'Cancelled'].includes(t.status) ? (
                    <Button size="sm" variant="secondary" icon="check" loading={busy === t.taskId} onClick={() => complete(t)}>
                      Mark done
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>

      <Card className="flex flex-col overflow-hidden">
        <CardHeader title="Emails" icon="mail" description="Sent by the workflow for this complaint" />
        {!canEmail ? (
          <p className="px-4 py-4 text-body text-muted">Your role cannot view the email log.</p>
        ) : emails.error ? (
          <ErrorState message={emails.error} onRetry={emails.reload} />
        ) : (
          <DataTable
            loading={emails.loading && !emails.data}
            rows={emails.data ?? []}
            rowKey={(e: Email) => e.emailId}
            minWidth={700}
            skeletonRows={2}
            empty={<p className="px-4 py-6 text-center text-body text-muted">No emails sent for this complaint yet.</p>}
            columns={[
              {
                key: 's',
                header: 'Subject',
                cell: (e: Email) => (
                  <span className="block max-w-[28rem] truncate text-ink" title={e.subject}>
                    {e.subject}
                  </span>
                ),
              },
              {
                key: 't',
                header: 'To',
                cell: (e: Email) => <span className="block max-w-[14rem] truncate text-ink-soft">{e.to.join(', ') || '—'}</span>,
              },
              { key: 'w', header: 'Sent', cell: (e: Email) => <span className="whitespace-nowrap text-muted">{fmtDateTime(e.at)}</span> },
              { key: 'st', header: 'Status', cell: (e: Email) => <StatusBadge value={e.status} /> },
            ]}
          />
        )}
      </Card>

      <FollowUpTasksCard c={c} local={local} canEdit={rights.edit} now={now} />
      <LoggedEmailsCard local={local} canEdit={rights.edit} onCompose={() => onDialog('email')} />
    </div>
  )
}

/* ---------------------------------------------------------------------------- asset history */

function AssetHistory({
  c,
  asset,
  rights,
  onDialog,
}: {
  c: ApiComplaint
  asset: AssetState
  rights: Rights
  onDialog: (d: Dialog) => void
}) {
  const toast = useToast()
  const { isReport } = useReportMode()
  const [busy, setBusy] = useState<string | null>(null)
  if (asset.error && !asset.data) return <ErrorState message={asset.error} onRetry={asset.reload} />
  if (!asset.data) return <Loading />
  const { stats, complaints, maintenance } = asset.data
  const others = complaints.filter((x) => x.complaintId !== c.complaintId)
  const markDone = async (id: string) => {
    setBusy(id)
    try {
      await post(`/complaints/maintenance/${enc(id)}/done`, { note: '' })
      toast.success(`${id} marked done`)
      asset.reload()
    } catch (e) {
      toast.error('Could not update the task', errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="grid gap-4 pb-4">
      <Strip>
        <StripItem label="Complaints at this ATM" value={stats.total} />
        <StripItem label="Open" value={stats.open} />
        <StripItem label="Downtime recorded" value={`${stats.downtimeH} h`} />
        <StripItem label="Repeat categories" value={stats.repeatCategories.length} title={stats.repeatCategories.join(', ') || 'None'} />
      </Strip>
      <Card className="flex flex-col overflow-hidden">
        <CardHeader
          title="Other complaints at this ATM"
          icon="history"
          action={
            <Link className="text-xs font-medium text-brand-700 hover:underline" to={rep(`${BASE}/assets?atm=${enc(c.atmId)}`, isReport)}>
              Open asset record
            </Link>
          }
        />
        <DataTable
          rows={others}
          rowKey={(x: ApiComplaint) => x.complaintId}
          minWidth={720}
          empty={<p className="px-4 py-6 text-center text-body text-muted">No other complaints for {c.atmId}.</p>}
          columns={[
            {
              key: 'id',
              header: 'Complaint',
              cell: (x: ApiComplaint) => (
                <Link to={rep(`${BASE}/${enc(x.complaintId)}`, isReport)} className="block hover:text-brand-700">
                  <span className="block max-w-[24rem] truncate font-medium text-ink">{x.title}</span>
                  <span className="block text-caption text-muted tabular-nums">
                    {x.complaintId} · {fmtDate(x.receivedAt)}
                  </span>
                </Link>
              ),
            },
            {
              key: 'cat',
              header: 'Category',
              cell: (x: ApiComplaint) => (
                <span className="flex items-center gap-1.5">
                  {x.category}
                  {x.category === c.category ? <Badge tone="warning">Same issue</Badge> : null}
                </span>
              ),
            },
            {
              key: 'res',
              header: 'Resolution',
              cell: (x: ApiComplaint) => (
                <span className="block max-w-[18rem] truncate text-ink-soft">
                  {x.resolution
                    ? `${x.resolution.outcome}${x.resolution.downtimeH != null ? ` · ${x.resolution.downtimeH}h down` : ''}`
                    : '—'}
                </span>
              ),
            },
            {
              key: 'st',
              header: 'Status',
              cell: (x: ApiComplaint) => (
                <StatusBadge value={x.status} map={STATUS_TONE} label={x.status === 'Resolved' ? 'Awaiting closure' : x.status} />
              ),
            },
          ]}
        />
      </Card>
      <Card className="flex flex-col overflow-hidden">
        <CardHeader
          title="Preventive maintenance"
          icon="wrench"
          action={
            rights.create ? (
              <Button size="sm" variant="secondary" icon="plus" onClick={() => onDialog('maintenance')}>
                Create task
              </Button>
            ) : null
          }
        />
        <DataTable
          rows={maintenance}
          rowKey={(m: Asset['maintenance'][number]) => m.maintenanceId}
          minWidth={700}
          empty={<p className="px-4 py-6 text-center text-body text-muted">No maintenance tasks for this ATM.</p>}
          columns={[
            {
              key: 't',
              header: 'Task',
              cell: (m: Asset['maintenance'][number]) => (
                <span className="block">
                  <span className="block font-medium text-ink">{m.title}</span>
                  <span className="block text-caption text-muted">
                    {m.maintenanceId}
                    {m.source ? ` · ${m.source}` : ''}
                  </span>
                </span>
              ),
            },
            { key: 'o', header: 'Owner', cell: (m: Asset['maintenance'][number]) => m.ownerName ?? m.owner },
            { key: 'd', header: 'Due', cell: (m: Asset['maintenance'][number]) => fmtDate(`${m.due}T12:00:00+05:30`) },
            { key: 's', header: 'Status', cell: (m: Asset['maintenance'][number]) => <StatusBadge value={m.status} /> },
            {
              key: 'a',
              header: '',
              align: 'right',
              cell: (m: Asset['maintenance'][number]) =>
                m.status === 'Open' && rights.edit ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon="check"
                    loading={busy === m.maintenanceId}
                    onClick={() => markDone(m.maintenanceId)}
                  >
                    Mark done
                  </Button>
                ) : null,
            },
          ]}
        />
      </Card>
    </div>
  )
}

/* -------------------------------------------------------------------------------------- AI */

function AiAssist({
  c,
  local,
  now,
  canEdit,
  canAct,
  onUse,
}: {
  c: ApiComplaint
  local?: Complaint
  now: number
  canEdit: boolean
  canAct: boolean
  onUse: (text: string) => void
}) {
  const ai = useApi(() => get<Advice>(`/complaints/${enc(c.complaintId)}/ai`), [c.complaintId, c.status, c.updates.length])
  if (ai.error && !ai.data) return <ErrorState message={ai.error} onRetry={ai.reload} />
  if (!ai.data) return <Loading label="Asking the assistant…" />
  const a = ai.data
  return (
    <>
      <Card className="mb-4">
        <CardHeader
          title="AI assist"
          icon="sparkles"
          description={`Read-only suggestion${a.provider ? ` · ${a.provider}` : ''}. It never changes the complaint.`}
          action={
            <Button size="sm" variant="secondary" icon="refresh" onClick={ai.reload}>
              Refresh
            </Button>
          }
        />
        <DetailList
          items={[
            { label: 'Summary', value: a.summary },
            { label: 'Recommended next step', value: a.nextAction },
            { label: 'Why', value: a.reason },
            a.suggestedPriority && a.suggestedPriority !== c.priority
              ? {
                  label: 'Suggested priority',
                  value: <Badge tone={PRIORITY_TONE[a.suggestedPriority] ?? 'neutral'}>{a.suggestedPriority}</Badge>,
                }
              : null,
          ]}
        />
        {canAct && a.nextAction ? (
          <div className="flex justify-end border-t border-line px-4 py-2.5">
            <Button size="sm" icon="plus" onClick={() => onUse(a.nextAction!)}>
              Use as an action
            </Button>
          </div>
        ) : null}
      </Card>
      <AiReviewCard c={c} local={local} advice={a} canEdit={canEdit} now={now} />
    </>
  )
}

/** External ticket number (UAT 04.12.2026): received by e-mail within 3–5 h; no site visit without it. */
function TicketLine({ c, canEdit, onSaved }: { c: ApiComplaint; canEdit: boolean; onSaved: () => void }) {
  const toast = useToast()
  const [v, setV] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (v.trim().length < 2) return
    setBusy(true)
    try {
      await post(`/complaints/${encodeURIComponent(c.complaintId)}/ticket`, { ticketNo: v.trim() })
      toast.success('Ticket number saved', `${v.trim()} · the franchise is notified.`)
      setV('')
      onSaved()
    } catch (e) {
      toast.error('Could not save the ticket number', errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-body">
      <span className="text-muted">Ticket no.</span>
      {c.ticketNo ? (
        <Badge tone="success">{c.ticketNo}</Badge>
      ) : (
        <Badge tone={c.ticketAlertAt ? 'danger' : 'warning'}>
          {c.ticketAlertAt ? 'Not received in 4 h — send a reminder' : 'Awaited (3–5 h)'}
        </Badge>
      )}
      {canEdit && c.status === 'Open' ? (
        <span className="flex items-center gap-1.5">
          <input
            value={v}
            onChange={(e) => setV(e.target.value)}
            placeholder={c.ticketNo ? 'Change ticket no.' : 'Enter ticket no.'}
            className="h-8 w-44 rounded-lg border border-line px-2.5 text-body"
            aria-label="Ticket number"
          />
          <Button icon="check" size="sm" variant="secondary" loading={busy} disabled={v.trim().length < 2} onClick={() => void save()}>
            Save
          </Button>
        </span>
      ) : null}
    </div>
  )
}
