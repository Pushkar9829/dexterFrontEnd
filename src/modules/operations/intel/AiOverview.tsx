// Operations AI overview (`/operations/ai-overview`): live ERP figures plus rule-based AI observations, kept
// visibly apart. Same data and rules as the current page (sources adapter, aiRules, server overview
// GET /ops-intel/overview?ai=true in API mode), same "AI Overview › View" right. AI never approves anything.
import { accessCan } from '@/lib/access'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { apiEnabled, get, post } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { loadTasks, runEscalations } from '@/data/workflow'
import { useRole } from '@/lib/rbac'
import { AI_MODEL, logAiRun, opsCan, useAiLog } from './opsData'
import { CBR_SITES, CLOSED_MONTH, EOD_DATES, PENDING_CASH, isOverdueTask, uploadKey, useOpsSources, type OpsSources } from './sources'
import {
  alfForecast,
  businessForecast,
  cashLoadingTrend,
  cbrMismatch,
  disputeMatching,
  eodMonitoring,
  repeatedComplaints,
  repeatedEodExceptions,
  taskIntel,
  tasksByDept,
  txnTrend,
  type Analysis,
} from './aiRules'
import { Alert, Badge, Button, ConfirmDialog, Input, Select, StatCard } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { MiniTable, onSelect, when } from '../shared'
import { AccessDenied, IntelFrame, Panel, SEV_TONE, useOpsRights } from './common'

const EOD_OPEN = (stage: string) => stage !== 'Approved' && stage !== 'Rejected'

function liveFigures(s: OpsSources, now: number) {
  const cbrPending = s.cbr.filter((r) => PENDING_CASH.has(r.status)).length
  const uploadsMissing = CBR_SITES.reduce(
    (a, site) => a + EOD_DATES.filter((d) => !s.uploads[uploadKey(site.atmId, d)]?.uploaded).length,
    0,
  )
  const routine = s.eod.filter((r) => r.type === 'Routine' && EOD_OPEN(r.stage)).length
  const audit = s.eod.filter((r) => r.type === 'Cash Audit' && EOD_OPEN(r.stage)).length
  const monthly = s.monthly.filter((m) => CLOSED_MONTH(m.month) && m.status !== 'Approved').length
  const field = s.disputes.filter((d) => d.open).length
  const cb = s.chargebacks.filter((d) => d.open).length
  const overdue = s.wf.tasks.filter((t) => isOverdueTask(t, now)).length
  return { cbrPending, uploadsMissing, routine, audit, monthly, field, cb, overdue }
}

function Finding({ severity, children }: { severity: string; children: ReactNode }) {
  return (
    <li className="flex gap-2 text-body text-ink-soft">
      <Badge tone={SEV_TONE[severity] ?? 'neutral'} className="mt-0.5 shrink-0">
        {severity}
      </Badge>
      <span className="min-w-0">{children}</span>
    </li>
  )
}

// ── Server overview (API mode only) ──
type Sev = 'High' | 'Medium' | 'Low' | 'Info'
type Overview = {
  generatedAt: string
  counts: Record<string, number>
  sources: Record<string, boolean>
  facts: { id: string; area: string; severity: Sev; text: string }[]
  ai: { provider: string; readOnly: boolean; observations: { area: string; severity: Sev; refs: string[]; text: string }[] } | null
  note: string
}
function ServerOverview() {
  const [data, setData] = useState<Overview | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setBusy(true)
    setErr(null)
    try {
      setData(await get<Overview>('/ops-intel/overview', { ai: true }))
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => {
    if (apiEnabled) void load()
  }, [load])
  if (!apiEnabled) return null
  const c = data?.counts ?? {}
  return (
    <Panel
      kind="ai"
      title="Server overview (all operations records)"
      sub={
        data
          ? `Generated ${when(data.generatedAt)} · provider ${data.ai?.provider ?? 'facts only'} · ${data.note}`
          : 'Counts, rule facts and AI observations computed by the server'
      }
      action={
        <Button size="sm" variant="secondary" icon="refresh" loading={busy} onClick={() => void load()}>
          Refresh
        </Button>
      }
    >
      {err ? (
        <Alert tone="error" className="mb-3">
          Could not load the server overview: {err}
        </Alert>
      ) : null}
      {!data && busy ? <p className="text-body text-muted">Loading…</p> : null}
      {data ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard
              label="Pending CBR / cash loading"
              value={(c.pendingCbr ?? 0) + (c.pendingCashLoading ?? 0)}
              valueTone="warning"
              hint={`CBR ${c.pendingCbr ?? 0} · Cash loading ${c.pendingCashLoading ?? 0}`}
            />
            <StatCard label="Pending EOD" value={c.pendingEod ?? 0} valueTone="warning" />
            <StatCard
              label="Open disputes"
              value={(c.openFieldDisputes ?? 0) + (c.openChargebacks ?? 0)}
              valueTone="warning"
              hint={`Field ${c.openFieldDisputes ?? 0} · Chargeback ${c.openChargebacks ?? 0} (${c.escalatedChargebacks ?? 0} escalated)`}
            />
            <StatCard
              label="Open complaints"
              value={c.openComplaints ?? 0}
              valueTone={c.breachedComplaints ? 'danger' : 'success'}
              hint={`${c.breachedComplaints ?? 0} breached SLA · ${c.pendingWla ?? 0} WLA pending`}
            />
            <StatCard label="Overdue tasks" value={c.overdueTasks ?? 0} valueTone={c.overdueTasks ? 'danger' : 'success'} />
          </div>
          {data.ai?.observations.length ? (
            <ul className="mt-3 space-y-1.5">
              {data.ai.observations.map((o, i) => (
                <Finding key={i} severity={o.severity}>
                  {o.text}
                </Finding>
              ))}
            </ul>
          ) : null}
          <details className="mt-3 text-body">
            <summary className="cursor-pointer font-medium text-brand-700">{data.facts.length} rule facts</summary>
            <ul className="mt-2 space-y-1">
              {data.facts.map((f) => (
                <Finding key={`${f.area}-${f.id}-${f.text}`} severity={f.severity}>
                  <span className="text-muted">{f.area}</span> · {f.text}
                </Finding>
              ))}
            </ul>
          </details>
        </>
      ) : null}
    </Panel>
  )
}

// ── Email assistance: fills an approved template from a record (draft only, never sent) ──
function EmailAssist({ s }: { s: OpsSources }) {
  const active = s.templates.filter((t) => t.status === 'Active')
  const [code, setCode] = useState(active[0]?.code ?? '')
  const [ref, setRef] = useState('')
  const tpl = active.find((t) => t.code === code)
  const task = s.wf.tasks.find((t) => t.refId === ref || t.id === ref)
  const cmp = s.complaints.find((c) => c.id === ref)
  const vars: Record<string, string> = {
    Module_Name: tpl?.module ?? '—',
    Record_ID: ref || '{Record_ID}',
    Site_ID: task?.siteId ?? '—',
    ATM_ID: task?.atmId ?? cmp?.atmId ?? '—',
    Assigned_To: s.hierarchy.employees.find((e) => e.id === task?.assignedTo)?.name ?? '—',
    Current_Status: task?.status ?? cmp?.status ?? '—',
    Pending_Action: task?.title ?? cmp?.lastAction ?? '—',
    Due_Date: task ? when(task.dueAt) : '—',
    Task_ID: task?.id ?? '—',
    Portal_Link: `${location.origin}/`,
  }
  const fill = (t: string) => t.replace(/\{([A-Za-z_]+)\}/g, (m, k: string) => vars[k] ?? m)
  const refs = [...new Set([...s.wf.tasks.slice(0, 30).map((t) => t.refId), ...s.complaints.slice(0, 15).map((c) => c.id)])]
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Select className="w-48!" aria-label="Approved template" value={code} onChange={onSelect(setCode)}>
          {active.length === 0 ? <option value="">No active template</option> : null}
          {active.map((t) => (
            <option key={t.code} value={t.code}>
              {t.code} · v{t.version}
            </option>
          ))}
        </Select>
        <Input
          className="w-44!"
          aria-label="Record ID"
          list="ai-refs"
          placeholder="Record / task ID"
          value={ref}
          onChange={onSelect(setRef)}
        />
        <datalist id="ai-refs">
          {refs.map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
      </div>
      {tpl ? (
        <div className="rounded-md border border-violet-200 bg-paper p-2.5 text-label">
          <div className="font-semibold text-ink">{fill(tpl.subject)}</div>
          <pre className="mt-1 font-sans whitespace-pre-wrap text-ink-soft">{fill(tpl.body)}</pre>
          <p className="mt-2 text-violet-700">
            AI draft from approved template {tpl.code} v{tpl.version}. Not sent: a person must review and send it from Communications ›
            Email .
          </p>
        </div>
      ) : null}
    </div>
  )
}

// ── Postal search across inward / outward dak ──
function PostalSearch({ s }: { s: OpsSources }) {
  const [q, setQ] = useState('')
  const hits = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return []
    const inw = s.inward
      .filter((i) =>
        [
          i.id,
          i.docketNo,
          i.sender.name,
          i.sender.organization,
          i.documentType,
          i.description,
          i.department,
          i.rack,
          i.mapping.atmId,
          i.mapping.siteId,
          ...i.tags,
        ]
          .join(' ')
          .toLowerCase()
          .includes(t),
      )
      .map((i) => ({
        id: i.id,
        dir: 'Inward',
        text: `${i.receivedAt.slice(0, 10)} · ${i.documentType} from ${i.sender.name} (${i.sender.organization}) · ${i.department} · ${i.rack} · ${i.status}`,
      }))
    const out = s.outward
      .filter((o) =>
        [o.id, o.awb, o.recipientName, o.document.name, o.document.type, o.department, o.courierCompany]
          .join(' ')
          .toLowerCase()
          .includes(t),
      )
      .map((o) => ({
        id: o.id,
        dir: 'Outward',
        text: `${o.dispatchDate} · ${o.document.name} to ${o.recipientName} · AWB ${o.awb} · ${o.deliveryStatus}`,
      }))
    return [...inw, ...out].slice(0, 10)
  }, [q, s.inward, s.outward])
  return (
    <div>
      <Input aria-label="Search postal records" placeholder="Docket, AWB, sender, document, ATM…" value={q} onChange={onSelect(setQ)} />
      <ul className="mt-2 space-y-1">
        {hits.map((h) => (
          <li key={h.id} className="text-label text-ink-soft">
            <span className="font-medium text-ink">{h.id}</span> · {h.dir} · {h.text}
          </li>
        ))}
        {q.trim().length >= 2 && hits.length === 0 ? (
          <li className="text-label text-muted">No incoming / outgoing document matches.</li>
        ) : null}
      </ul>
    </div>
  )
}

export default function AiOverview() {
  useOpsRights()
  const s = useOpsSources()
  const log = useAiLog()
  const toast = useToast()
  const [now, setNow] = useState(() => Date.now())
  const [openKey, setOpenKey] = useState<string | null>(null)
  const live = useMemo(() => liveFigures(s, now), [s, now])
  const analyses = useMemo<Analysis[]>(
    () => [
      cbrMismatch(s),
      cashLoadingTrend(s),
      alfForecast(s),
      eodMonitoring(s, now),
      txnTrend(s),
      disputeMatching(s, now),
      repeatedComplaints(s),
      taskIntel(s, now),
      businessForecast(s),
    ],
    [s, now],
  )
  const byKey = (k: string) => analyses.find((a) => a.key === k)!
  const repeatEod = useMemo(() => repeatedEodExceptions(s), [s])
  const depts = useMemo(() => tasksByDept(s), [s])
  const period = `Live snapshot as of ${when(new Date(now).toISOString())}`
  const role = useRole()
  /** Server rule: POST /workflow/escalations/run is Super Admin / Admin only. */
  const canEscalate = !apiEnabled || accessCan('system.setup-config', 'Edit', role === 'Super Admin' || role === 'Admin', role) // escalation rules
  const [escConfirm, setEscConfirm] = useState(false)
  const [escBusy, setEscBusy] = useState(false)

  if (!opsCan('AI Overview', 'View'))
    return (
      <IntelFrame title="Operations MIS & AI" active="/operations/ai-overview">
        <AccessDenied what="Operations AI overview" />
      </IntelFrame>
    )

  const refresh = () => {
    const t = Date.now()
    setNow(t)
    const p = `Live snapshot as of ${when(new Date(t).toISOString())}`
    logAiRun([
      {
        capability: 'AI Overview',
        period: p,
        inputs: analyses.reduce((a, x) => a + x.inputs, 0),
        outputs: analyses.reduce((a, x) => a + x.findings.length, 0),
      },
      ...analyses.map((a) => ({
        capability: a.title,
        period: p,
        inputs: a.inputs,
        outputs: a.findings.length,
        findings: a.findings.map((f) => ({ severity: f.severity, text: f.text })),
      })),
    ])
    toast.success(apiEnabled ? 'AI analysis refreshed and logged on the server' : 'AI analysis refreshed and logged')
  }
  // Without a backend (as in the current app): runs the escalation rules over the workflow tasks held in this browser.
  // API mode: POST /workflow/escalations/run (server: Super Admin / Admin only) after a confirm — the server really
  // escalates overdue tasks and queues the escalation emails / notifications — then reloads the tasks.
  const escalateNow = () => {
    if (apiEnabled) {
      if (canEscalate) setEscConfirm(true)
      return
    }
    const changed = runEscalations()
    setNow(Date.now())
    if (changed) toast.success('Escalation rules executed for overdue tasks')
    else toast.info('No overdue task needed escalation')
  }
  const runServerEscalations = async () => {
    setEscBusy(true)
    try {
      const r = await post<{ scanned: number; escalated: number }>('/workflow/escalations/run')
      setEscConfirm(false)
      if (r.escalated)
        toast.success(
          `Escalation rules run: ${r.escalated} of ${r.scanned} overdue task(s) escalated`,
          'Escalation emails / notifications were queued for the next hierarchy level.',
        )
      else toast.info(`Escalation rules run: ${r.scanned} overdue task(s) checked, none needed escalation`)
      try {
        await loadTasks()
      } catch (e) {
        toast.error('Escalations ran, but the task list could not be reloaded', errMsg(e))
      }
      setNow(Date.now())
    } catch (e) {
      toast.error('Could not run the escalation rules', errMsg(e))
    } finally {
      setEscBusy(false)
    }
  }

  const summary = `Today: ${live.cbrPending} CBR records awaiting workflow action and ${live.uploadsMissing} franchise CBR uploads missing (last 7 days); ${live.routine + live.audit + live.monthly} EOD items pending; ${live.field + live.cb} disputes open; ${live.overdue} tasks overdue. ${byKey('cbr').findings.length + byKey('cl').findings.length} cash-difference observations need review.`
  const fromAnalysis = (k: string) => {
    const a = byKey(k)
    return {
      no: a.no,
      title: a.title,
      example: a.example,
      body: <p className="text-body text-ink-soft">{a.summary}</p>,
      count: a.findings.length,
      key: a.key,
    }
  }
  const caps: { no: number; title: string; example: string; body: ReactNode; count?: number; key?: string }[] = [
    { no: 1, title: 'AI overview', example: "Today's operations summary", body: <p className="text-body text-ink-soft">{summary}</p> },
    ...(['cbr', 'cl', 'alf', 'eod', 'txn', 'dispute', 'complaint', 'task'] as const).map(fromAnalysis),
    { no: 10, title: 'Email assistance', example: 'Draft email based on approved template', body: <EmailAssist s={s} /> },
    { no: 11, title: 'Postal search', example: 'Search incoming / outgoing document records', body: <PostalSearch s={s} /> },
    { ...fromAnalysis('biz'), no: 12 },
  ].sort((a, b) => a.no - b.no)

  return (
    <IntelFrame
      title="Operations MIS & AI"
      active="/operations/ai-overview"
      sub="Live ERP figures and rule-based AI observations for operations. Observations are suggestions only."
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={refresh}>
          Refresh analysis
        </Button>
      }
    >
      <Alert tone="info" action={<Badge tone="violet">{AI_MODEL}</Badge>}>
        <b>AI cannot approve.</b> The AI layer only reads authorised data and produces observations, drafts and suggestions. Every
        verification, approval, closure and email send stays with an authorised person. Refreshed {when(new Date(now).toISOString())}.
      </Alert>

      <ServerOverview />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Pending CBR"
          value={live.cbrPending}
          valueTone={live.cbrPending ? 'warning' : 'success'}
          hint={`CBR records awaiting submit / verify / approve · ${live.uploadsMissing} franchise daily uploads missing`}
        />
        <StatCard
          label="Pending EOD"
          value={live.routine + live.audit + live.monthly}
          valueTone="warning"
          hint={`Routine ${live.routine} · Cash audit ${live.audit} · Monthly ${live.monthly}`}
        />
        <StatCard
          label="Open disputes"
          value={live.field + live.cb}
          valueTone="warning"
          hint={`Field ${live.field} · Chargeback ${live.cb}`}
        />
        <StatCard
          label="Overdue tasks"
          value={live.overdue}
          valueTone={live.overdue ? 'danger' : 'success'}
          hint="Across operations (task management)"
          extra={
            canEscalate ? (
              <button type="button" onClick={escalateNow} className="text-caption font-medium text-brand-700 hover:underline">
                Run escalation rules
              </button>
            ) : (
              <span
                className="text-caption text-muted"
                title="Running escalation rules sends real escalation emails and is limited to Super Admin / Admin."
              >
                Escalation rules: Super Admin / Admin only
              </span>
            )
          }
        />
      </div>
      <ConfirmDialog
        open={escConfirm}
        title="Run escalation rules now?"
        description="This runs on the server for all overdue workflow tasks."
        confirmLabel="Run and send escalations"
        tone="danger"
        busy={escBusy}
        onClose={() => setEscConfirm(false)}
        onConfirm={() => void runServerEscalations()}
      >
        <p className="text-body text-ink-soft">
          Every overdue task that qualifies is marked <b>Overdue</b>, moved up the escalation ladder, and{' '}
          <b>real escalation emails and notifications are sent</b> to the next person in the hierarchy. This cannot be undone.
        </p>
      </ConfirmDialog>

      <div className="grid gap-3 lg:grid-cols-2">
        <Panel
          kind="ai"
          title="Unusual CBR / cash loading differences"
          sub="Full Funding (CBR) and Self Funding (cash loading) analysed separately, never mixed"
        >
          <ul className="space-y-1.5">
            {[...byKey('cbr').findings.slice(0, 3), ...byKey('cl').findings.slice(0, 3)].map((f) => (
              <Finding key={f.id} severity={f.severity}>
                {f.text}
              </Finding>
            ))}
            {byKey('cbr').findings.length + byKey('cl').findings.length === 0 ? (
              <li className="text-body text-muted">No unusual difference found.</li>
            ) : null}
          </ul>
        </Panel>
        <Panel
          kind="ai"
          title="EOD exceptions"
          sub="Sites with repeated EOD exceptions (rule failures, returns, audit differences, monthly mismatches)"
        >
          {repeatEod.length === 0 ? (
            <p className="text-body text-muted">No site has repeated EOD exceptions.</p>
          ) : (
            <ul className="space-y-1.5">
              {repeatEod.slice(0, 6).map(([atm, n]) => (
                <li key={atm} className="text-body text-ink-soft">
                  <b className="font-mono">{atm}</b> · {n} exceptions: review FR feeding / counter process
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel kind="ai" title="Dispute follow-up" sub="Overdue dispute responses and evidence gaps">
          <ul className="space-y-1.5">
            {byKey('dispute')
              .findings.filter((f) => f.severity !== 'Low')
              .slice(0, 5)
              .map((f) => (
                <Finding key={f.id} severity={f.severity}>
                  {f.text}
                </Finding>
              ))}
            {byKey('dispute').findings.length === 0 ? <li className="text-body text-muted">No open dispute needs follow-up.</li> : null}
          </ul>
        </Panel>
        <Panel kind="ai" title="Task intelligence" sub="Pending tasks by department and hierarchy level" flush>
          <MiniTable
            heads={['Department', 'Designation (hierarchy)', 'Open', 'Overdue']}
            empty="No open workflow tasks."
            rows={depts.map((d) => [
              d.dept,
              d.designation,
              <span className="tabular-nums">{d.open}</span>,
              <span className={`tabular-nums ${d.overdue ? 'font-semibold text-danger-700' : ''}`}>{d.overdue}</span>,
            ])}
          />
        </Panel>
      </div>

      <Panel
        kind="ai"
        title="Operations AI capabilities"
        sub={`12 functions · ${AI_MODEL} · rule-based until the Dexter India AI framework is connected (model-agnostic integration layer)`}
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {caps.map((c) => {
            const a = c.key ? byKey(c.key) : undefined
            const expanded = !!a && openKey === a.key
            return (
              <div key={c.no} className="rounded-lg border border-violet-200 bg-paper p-3">
                <div className="flex items-start gap-2">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-violet-50 text-caption font-bold text-violet-700">
                    {c.no}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-body font-semibold text-ink">{c.title}</div>
                    <div className="text-caption text-muted">{c.example}</div>
                  </div>
                  {c.count != null ? <Badge tone={c.count ? 'violet' : 'neutral'}>{c.count}</Badge> : null}
                </div>
                <div className="mt-2">{c.body}</div>
                {a && a.findings.length > 0 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setOpenKey(expanded ? null : a.key)}
                      className="mt-2 flex items-center gap-1 text-label font-medium text-brand-700 hover:underline"
                    >
                      <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={13} /> {expanded ? 'Hide' : 'Show'} observations
                    </button>
                    {expanded ? (
                      <ul className="mt-1.5 max-h-60 space-y-1 overflow-y-auto">
                        {a.findings.slice(0, 25).map((f) => (
                          <Finding key={f.id} severity={f.severity}>
                            {f.link ? (
                              <Link to={f.link} className="hover:text-brand-700 hover:underline">
                                {f.text}
                              </Link>
                            ) : (
                              f.text
                            )}
                          </Finding>
                        ))}
                      </ul>
                    ) : null}
                  </>
                ) : null}
              </div>
            )
          })}
        </div>
      </Panel>

      <Panel
        kind="live"
        title="AI output log"
        sub="Model / version, analysis period, inputs read and outputs produced, kept for audit"
        flush
      >
        <p className="px-4 pt-3 text-label text-muted">
          Current view: {period}. Use “Refresh analysis” to record a run. The log is kept in this browser only (not saved to the server), as
          in the current app.
        </p>
        <MiniTable
          heads={['Run at', 'By', 'Model / version', 'Capability', 'Period', 'Records read', 'Observations']}
          empty="No runs logged yet."
          rows={log
            .slice(0, 40)
            .map((l) => [
              <span className="whitespace-nowrap">{when(l.at)}</span>,
              l.by,
              l.model,
              l.capability,
              l.period,
              <span className="tabular-nums">{l.inputs}</span>,
              <span className="tabular-nums">{l.outputs}</span>,
            ])}
        />
      </Panel>
    </IntelFrame>
  )
}
