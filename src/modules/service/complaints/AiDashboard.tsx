// Complaints › AI insights (/operations/complaints/ai): predicted risk queue, preventive recommendations, recurring patterns.
// Current app: pages/complaints/AiDashboard.tsx. Same data and actions. There is no server-side risk model: predictions are
// scored in the browser and the recommendations / model figures are the current app's built-in sample set, so with a
// server the page says so plainly instead of presenting them as live results.
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { guardAct } from '@/lib/guard'
import { apiEnabled } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { useReportMode } from '@/lib/useReportMode'
import { actorName } from '@/data/workflow'
import {
  PERIOD_FROM,
  PERIOD_TO,
  RECURRING_ADVICE,
  RECURRING_LABEL,
  complaintStore,
  fmtDT,
  fmtDay,
  isOpen,
  istDay,
  nextTaskId,
  nowMs,
  repeatOf,
  sla,
  updateComplaint,
  type Complaint,
} from '@/data/complaints'
import { MODEL_INFO, recStore, reviewStore, type RecStatus, type Recommendation } from '@/data/complaintsAi'
import { daysBetween, rangeLabel } from './filters'
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  Field,
  Modal,
  Pagination,
  Select,
  StatCard,
  Textarea,
} from '@/ds/ui'
import { BarChart, BarList } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { BASE } from '../lib'
import { DashShell, Empty, KV, TextBtn, withReport } from './dash-ui'
import { useNow } from './dash-data'
import { Panel } from '@/ds/Panel'
import { SortHeader, nextSort, sortDir } from '@/ds/SortHeader'

type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>
type RecFilter = 'Highlighted' | RecStatus | 'All'
const REC_TONE: Record<RecStatus, string> = { Accepted: 'success', Rejected: 'danger', 'Needs review': 'info' }

export default function AiDashboard() {
  const all = complaintStore.use()
  const recs = recStore.use()
  const reviews = reviewStore.use()
  const now = useNow()
  const toast = useToast()
  const nav = useNavigate()
  const { isReport } = useReportMode()
  const rep = (to: string) => withReport(to, isReport)
  const [showAllQueue, setShowAllQueue] = useState(false)
  const [recFilter, setRecFilter] = useState<RecFilter>('Highlighted')
  const [reviewing, setReviewing] = useState<Complaint | null>(null)
  const [recModal, setRecModal] = useState<{ rec: Recommendation; mode: 'review' | 'reject' } | null>(null)
  const [sort, setSort] = useState('-score')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(25)

  const d = useMemo(() => {
    const open = all.filter((c) => isOpen(c) && c.ai)
    const breached = open.filter((c) => sla(c, now).breached)
    const escalated = open.filter((c) => c.escalationLevel >= 2)
    const highRisk = open.filter((c) => c.ai!.score >= 80)
    const predBreach = open.filter((c) => !sla(c, now).breached && c.ai!.prediction === 'SLA breach' && c.ai!.horizonH <= 24)
    const predEsc = open.filter((c) => /escalation/i.test(c.ai!.prediction) && c.ai!.horizonH <= 24)
    const drivers: Record<string, number> = {}
    predBreach.forEach((c) => (drivers[c.ai!.driver] = (drivers[c.ai!.driver] ?? 0) + 1))
    // Reporting period: the current app's fixed demo period in mock mode, the last 30 days with a server.
    const period = all.filter((c) => istDay(c.receivedAt) >= PERIOD_FROM && istDay(c.receivedAt) <= PERIOD_TO)
    const repeats = period.filter((c) => repeatOf(c, all))
    const pat: Record<string, Complaint[]> = {}
    repeats.forEach((c) => (pat[c.category] ??= []).push(c))
    const patterns = Object.entries(pat).sort((a, b) => b[1].length - a[1].length)
    return {
      open,
      breached,
      escalated,
      highRisk,
      predBreach,
      predEsc,
      drivers: Object.entries(drivers).sort((a, b) => b[1] - a[1]),
      repeats,
      patterns,
    }
  }, [all, now])

  const accepted = recs.filter((r) => r.status === 'Accepted')
  const pending = recs.filter((r) => r.status === 'Needs review')
  const rejected = recs.filter((r) => r.status === 'Rejected')
  const trend = daysBetween(PERIOD_FROM, istDay(now)).map((day) => {
    const end = Date.parse(`${day}T23:59:59+05:30`)
    const issued = recs.filter((r) => Date.parse(r.issuedAt) <= end).length
    const acc = recs.filter((r) => r.status === 'Accepted' && r.decidedAt && Date.parse(r.decidedAt) <= end).length
    return { label: fmtDay(`${day}T12:00:00+05:30`), value: issued ? Math.round((acc / issued) * 100) : 0 }
  })

  const accept = (r: Recommendation) => {
    if (!guardAct('Complaints', 'Create', 'create preventive tasks')) return false
    const id = nextTaskId(recs.flatMap((x) => (x.taskId ? [x.taskId] : [])))
    const at = new Date(now).toISOString()
    recStore.set((xs) =>
      xs.map((x) => (x.id === r.id ? { ...x, status: 'Accepted', decidedAt: at, decidedBy: actorName(), taskId: id } : x)),
    )
    if (r.complaintId)
      updateComplaint(
        r.complaintId,
        (c) => ({
          tasks: [
            ...c.tasks,
            { id, title: r.title, owner: r.owner, due: new Date(now + 24 * 3_600_000).toISOString(), dependency: 'AI recommendation' },
          ],
          lastAction: `AI recommendation accepted · ${id}`,
        }),
        { title: 'AI recommendation accepted', meta: `${actorName()} · ${r.id} · ${id} created for ${r.owner}` },
      )
    toast.success('Accepted', `${id} created for ${r.owner}`)
    return true
  }
  const reject = (r: Recommendation, reason: string) => {
    if (!guardAct('Complaints', 'Edit', 'reject recommendations')) return false
    recStore.set((xs) =>
      xs.map((x) =>
        x.id === r.id
          ? { ...x, status: 'Rejected', decidedAt: new Date(now).toISOString(), decidedBy: actorName(), rejectReason: reason }
          : x,
      ),
    )
    toast.info(`${r.id} rejected`)
    return true
  }
  const reconsider = (r: Recommendation) =>
    guardAct('Complaints', 'Edit', 'reconsider recommendations') &&
    recStore.set((xs) =>
      xs.map((x) =>
        x.id === r.id ? { ...x, status: 'Needs review', decidedAt: undefined, decidedBy: undefined, rejectReason: undefined } : x,
      ),
    )

  const shownRecs = recs.filter((r) => (recFilter === 'All' ? true : recFilter === 'Highlighted' ? r.highlighted : r.status === recFilter))

  const queue = useMemo(() => {
    const desc = sort.startsWith('-')
    const key = sort.replace(/^-/, '')
    const val = (c: Complaint): string | number => (key === 'conf' ? c.ai!.confidence : key === 'id' ? c.id : c.ai!.score)
    return [...d.open].sort((a, b) => {
      const x = val(a)
      const y = val(b)
      return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1)
    })
  }, [d.open, sort])
  const queueShown = showAllQueue ? queue.slice((page - 1) * limit, page * limit) : queue.slice(0, 6)
  const head = (label: string, field: string) => (
    <SortHeader label={label} dir={sortDir(sort, field)} onSort={() => (setSort(nextSort(sort, field)), setPage(1))} />
  )
  const cols = [
    {
      key: 'id',
      header: head('Complaint ID', 'id'),
      cell: (c: Complaint) => (
        <Link to={rep(`${BASE}/${encodeURIComponent(c.id)}`)} className="font-medium text-brand-700 hover:underline">
          {c.id}
        </Link>
      ),
    },
    {
      key: 'pred',
      header: 'Prediction / reason',
      cell: (c: Complaint) => <span className="line-clamp-2">{`${c.ai!.prediction} · ${c.ai!.reason}`}</span>,
    },
    { key: 'score', header: head('Risk score', 'score'), cell: (c: Complaint) => `${c.ai!.score} / 100` },
    { key: 'conf', header: head('Confidence', 'conf'), cell: (c: Complaint) => `${c.ai!.confidence}%` },
    { key: 'horizon', header: 'Horizon', cell: (c: Complaint) => c.ai!.horizon },
    {
      key: 'review',
      header: 'Review',
      cell: (c: Complaint) => (
        <TextBtn onClick={() => setReviewing(c)}>
          {reviews[c.id] ? (reviews[c.id].verdict === 'Agree' ? 'Agreed' : 'Disagreed') : 'Review'}
        </TextBtn>
      ),
    },
  ]

  const exportQueue = () =>
    downloadCsv(
      'ai-risk-queue',
      ['Complaint ID', 'Prediction', 'Reason', 'Risk score', 'Confidence', 'Horizon', 'Driver', 'Review'],
      queue.map((c) => [
        c.id,
        c.ai!.prediction,
        c.ai!.reason,
        String(c.ai!.score),
        `${c.ai!.confidence}%`,
        c.ai!.horizon,
        c.ai!.driver,
        reviews[c.id]?.verdict ?? 'Pending',
      ]),
    )

  return (
    <DashShell
      view="ai"
      title="AI insights"
      sub="Review predicted service risks and turn preventive recommendations into accountable actions."
      onExport={exportQueue}
    >
      {apiEnabled ? (
        <Alert tone="warning" title="Demo only" className="mb-3">
          There is no risk model on the server yet. Risk scores are worked out in this browser from complaint age, SLA and priority; the
          recommendations and the model figures are the current app's built-in sample set. Reviews and decisions are kept in this browser.
        </Alert>
      ) : null}
      <Alert tone="info" title="Decision support" className="mb-4">
        Predictions are not confirmed outcomes. Scores use complaint age, SLA, asset history and dependencies. Human approval is required
        for every action.
      </Alert>

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="High AI risk" value={d.highRisk.length} hint={`Of ${d.open.length} open · risk score ≥ 80`} icon="alertTriangle" />
        <StatCard
          label="Predicted SLA breaches"
          value={d.predBreach.length}
          tone="warning"
          hint={`Next 24h · excludes ${d.breached.length} already breached`}
          icon="clock"
        />
        <StatCard
          label="Predicted escalations"
          value={d.predEsc.length}
          hint={`Next 24h · excludes ${d.escalated.length} active escalations`}
          icon="trendingUp"
        />
        <StatCard
          label="Recurring patterns"
          value={d.patterns.length}
          hint={`${d.repeats.length} repeats · ${new Set(d.repeats.map((c) => c.atmId)).size} affected ATMs`}
          icon="refresh"
        />
        <StatCard
          label="Preventive recommendations"
          value={recs.length}
          hint={`${accepted.length} accepted · ${pending.length} pending · ${rejected.length} rejected`}
          icon="sparkles"
        />
        <StatCard
          label="AI acceptance rate"
          value={`${recs.length ? Math.round((accepted.length / recs.length) * 100) : 0}%`}
          hint={`${accepted.length} / ${recs.length} issued recommendations`}
          icon="checkCircle"
        />
      </div>

      <div className="mb-4 grid gap-4 lg:grid-cols-3">
        <Panel title="Acceptance trend" description="Cumulative accepted / issued recommendations" icon="chart">
          {trend.length ? <BarChart series={trend} height={150} format={(v: number) => `${v}%`} /> : <Empty>No days in range.</Empty>}
        </Panel>
        <Panel
          title="Predicted breach drivers"
          description={`${d.predBreach.length} predicted breaches · primary driver per case`}
          icon="alertTriangle"
        >
          {d.drivers.length === 0 ? (
            <Empty>No predicted breaches.</Empty>
          ) : (
            <BarList
              items={d.drivers.map(([k, n]) => ({ label: k || '—', value: n }))}
              format={(n: number) => `${n} ${n === 1 ? 'case' : 'cases'}`}
            />
          )}
        </Panel>
        <Panel title="Model and review status" icon="sparkles">
          <KV k="Model">
            {MODEL_INFO.name} · Updated {fmtDT(MODEL_INFO.updated)}
            {apiEnabled ? ' (sample)' : ''}
          </KV>
          <KV k="Prediction horizon">{MODEL_INFO.horizon}</KV>
          <KV k="Validation precision">
            {MODEL_INFO.precision}% · prior 30-day reviewed outcomes{apiEnabled ? ' (sample)' : ''}
          </KV>
          <KV k="Human review">
            {pending.length} recommendation{pending.length === 1 ? '' : 's'} awaiting review · {Object.keys(reviews).length} prediction
            {Object.keys(reviews).length === 1 ? '' : 's'} reviewed
          </KV>
          <p className="mt-3 text-caption text-muted">Confidence reflects model certainty, not guaranteed likelihood of an outcome.</p>
        </Panel>
      </div>

      <Card className="mb-4 flex flex-col">
        <CardHeader
          title="Predicted risk queue"
          description="AI predictions · review before action"
          icon="list"
          action={
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon="download"
                onClick={() => guardAct('Complaints', 'Export', 'export complaints') && exportQueue()}
              >
                CSV
              </Button>
              <Button icon="eye" variant="brand-outline" size="sm" onClick={() => (setShowAllQueue((x) => !x), setPage(1))}>
                {showAllQueue ? 'Show top 6' : 'View all'}
              </Button>
            </div>
          }
        />
        <DataTable
          numberFrom={(page - 1) * limit}
          columns={cols}
          rows={queueShown}
          rowKey={(c: Complaint) => c.id}
          minWidth={900}
          empty={<EmptyState icon="sparkles" title="No open complaints with a prediction." />}
        />
        {showAllQueue ? (
          <Pagination page={page} limit={limit} total={queue.length} onPage={setPage} onLimit={(n: number) => (setLimit(n), setPage(1))} />
        ) : null}
      </Card>

      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="mr-auto text-title font-semibold text-ink">Preventive recommendations</h2>
        <span className="text-xs text-muted">
          {pending.length} awaiting review · {recs.filter((r) => r.highlighted).length} highlighted
        </span>
        <Select
          className="w-48!"
          aria-label="Show recommendations"
          value={recFilter}
          onChange={(e: SelectEv) => setRecFilter(e.target.value as RecFilter)}
        >
          {(['Highlighted', 'Needs review', 'Accepted', 'Rejected', 'All'] as RecFilter[]).map((f) => (
            <option key={f} value={f}>
              {f}
              {f !== 'Highlighted' && f !== 'All' ? ` · ${recs.filter((r) => r.status === f).length}` : ''}
            </option>
          ))}
        </Select>
      </div>
      <div className="mb-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shownRecs.length === 0 ? <p className="text-body text-muted">No recommendations in this view.</p> : null}
        {shownRecs.map((r) => (
          <Card key={r.id} className="flex flex-col p-4">
            <div className="flex items-center justify-between gap-2">
              <Badge tone={REC_TONE[r.status]}>
                {r.status === 'Accepted' ? 'Accepted · task created' : `Recommendation · ${r.status}`}
              </Badge>
              <span className="text-caption text-muted">{r.confidence}% confidence</span>
            </div>
            <h3 className="mt-3 text-body font-semibold text-ink">{r.title}</h3>
            <p className="mt-2 text-xs text-brand-700">
              {r.complaintId && all.some((c) => c.id === r.complaintId) ? (
                <Link to={rep(`${BASE}/${encodeURIComponent(r.complaintId)}`)} className="hover:underline">
                  {r.context}
                </Link>
              ) : (
                r.context
              )}
            </p>
            <p className="mt-2 flex-1 text-xs leading-5 text-muted">{r.body}</p>
            {r.status === 'Rejected' && r.rejectReason ? (
              <p className="mt-2 text-xs text-danger-700">
                Rejected by {r.decidedBy}: {r.rejectReason}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {r.status === 'Needs review' ? (
                <>
                  <Button icon="eye" size="sm" variant="brand-outline" onClick={() => setRecModal({ rec: r, mode: 'review' })}>
                    Review
                  </Button>
                  <Button icon="check" variant="success-outline" size="sm" onClick={() => accept(r)}>
                    Accept and create task
                  </Button>
                </>
              ) : null}
              {r.status === 'Accepted' && r.taskId ? (
                <>
                  <Button
                    icon="eye"
                    size="sm"
                    variant="brand-outline"
                    onClick={() => nav(`/communication-hub/team-tasks/my/${encodeURIComponent(r.taskId!)}`)}
                  >
                    View task {r.taskId}
                  </Button>
                  {r.decidedBy ? (
                    <span className="text-caption text-muted">
                      {r.decidedBy} · {r.decidedAt ? fmtDT(r.decidedAt) : ''}
                    </span>
                  ) : null}
                </>
              ) : null}
              {r.status === 'Rejected' ? (
                <TextBtn icon="refresh" variant="edit-outline" onClick={() => reconsider(r)}>
                  Reconsider
                </TextBtn>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      <Panel
        title="Recurring patterns"
        description={`Observed patterns, not predictions · ${rangeLabel({ from: PERIOD_FROM, to: PERIOD_TO })}`}
        icon="refresh"
      >
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink">
          {d.patterns.map(([cat, cs]) => (
            <span key={cat} title={`ATMs: ${[...new Set(cs.map((c) => c.atmId))].join(', ')}`}>
              {RECURRING_LABEL[cat] ?? cat}: {cs.length} repeat{cs.length > 1 ? 's' : ''} · {RECURRING_ADVICE[cat] ?? ''}
            </span>
          ))}
          {d.patterns.length === 0 ? <Empty>No recurring patterns in {rangeLabel({ from: PERIOD_FROM, to: PERIOD_TO })}.</Empty> : null}
        </div>
      </Panel>

      <PredictionReviewModal key={reviewing?.id ?? 'review-none'} c={reviewing} onClose={() => setReviewing(null)} />
      <RecModal
        key={recModal ? `${recModal.rec.id}-${recModal.mode}` : 'rec-none'}
        state={recModal}
        onClose={() => setRecModal(null)}
        onAccept={() => recModal && accept(recModal.rec) && setRecModal(null)}
        onReject={(reason) => recModal && reject(recModal.rec, reason) && setRecModal(null)}
      />
    </DashShell>
  )
}

function PredictionReviewModal({ c, onClose }: { c: Complaint | null; onClose: () => void }) {
  const toast = useToast()
  const { isReport } = useReportMode()
  const existing = c ? reviewStore.get()[c.id] : undefined
  const [note, setNote] = useState(existing?.note ?? '')
  if (!c) return null
  const save = (verdict: 'Agree' | 'Disagree') => {
    if (!guardAct('Complaints', 'Edit', 'review predictions')) return
    reviewStore.set((r) => ({ ...r, [c.id]: { verdict, note, by: actorName(), at: new Date(nowMs()).toISOString() } }))
    updateComplaint(c.id, () => ({}), {
      title: 'AI prediction reviewed',
      meta: `${actorName()} · ${verdict} · ${c.ai!.prediction} (${c.ai!.score}/100)`,
    })
    toast.success(`Review recorded for ${c.id}`)
    onClose()
  }
  const s = sla(c)
  return (
    <Modal
      open
      size="xl"
      title={`Review prediction · ${c.id}`}
      description="Demo prediction · human review required before action"
      onClose={onClose}
      footer={
        <>
          <Button icon="x" variant="secondary" onClick={() => save('Disagree')}>
            Disagree
          </Button>
          <Button icon="check" onClick={() => save('Agree')}>
            Agree
          </Button>
        </>
      }
    >
      <div className="mb-3 rounded-lg bg-sunken p-3 text-body">
        <div className="font-semibold text-ink">{c.title}</div>
        <div className="mt-1 text-muted">
          {c.atmId} · {c.priority} · {c.owner} · {s.label}
        </div>
      </div>
      <KV k="Prediction">{c.ai!.prediction}</KV>
      <KV k="Reason">{c.ai!.reason}</KV>
      <KV k="Primary driver">{c.ai!.driver || '—'}</KV>
      <KV k="Risk score">
        {c.ai!.score} / 100 · confidence {c.ai!.confidence}% · {c.ai!.horizon}
      </KV>
      <KV k="Summary">{c.ai!.summary}</KV>
      <Field label="Review note (optional)" htmlFor="ai-review-note" className="mt-3">
        <Textarea
          id="ai-review-note"
          rows={3}
          value={note}
          placeholder="Why you agree or disagree"
          onChange={(e: TextEv) => setNote(e.target.value)}
        />
      </Field>
      <p className="mt-3 text-xs">
        <Link to={withReport(`${BASE}/${encodeURIComponent(c.id)}`, isReport)} className="font-medium text-brand-700 hover:underline">
          Open the complaint →
        </Link>
      </p>
    </Modal>
  )
}

function RecModal({
  state,
  onClose,
  onAccept,
  onReject,
}: {
  state: { rec: Recommendation; mode: 'review' | 'reject' } | null
  onClose: () => void
  onAccept: () => void
  onReject: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const [rejecting, setRejecting] = useState(state?.mode === 'reject')
  if (!state) return null
  const rec = state.rec
  return (
    <Modal
      open
      size="xl"
      title={rejecting ? `Reject ${rec.id}` : rec.rationaleTitle}
      description={`${rec.title} · ${rec.confidence}% confidence · demo prediction`}
      onClose={onClose}
      footer={
        rejecting ? (
          <>
            <Button variant="danger-outline" icon="x" onClick={onClose}>
              Cancel
            </Button>
            <Button
              icon="x"
              variant="danger"
              onClick={() => {
                setTried(true)
                if (reason.trim()) onReject(reason.trim())
              }}
            >
              Reject recommendation
            </Button>
          </>
        ) : (
          <>
            <Button icon="x" variant="danger-outline" onClick={() => setRejecting(true)}>
              Reject
            </Button>
            <Button icon="check" variant="success-outline" onClick={onAccept}>
              Accept and create task
            </Button>
          </>
        )
      }
    >
      <p className="text-body leading-relaxed text-ink-soft">{rec.rationale}</p>
      <div className="mt-3">
        <KV k="Context">{rec.context}</KV>
        <KV k="Recommended action">{rec.body}</KV>
        <KV k="Task owner on acceptance">{rec.owner}</KV>
        <KV k="Issued">{fmtDT(rec.issuedAt)}</KV>
      </div>
      {rejecting ? (
        <Field
          label="Reason for rejection"
          required
          error={tried && !reason.trim() ? 'Enter a reason' : undefined}
          htmlFor="rec-reject"
          className="mt-3"
        >
          <Textarea id="rec-reject" rows={3} value={reason} onChange={(e: TextEv) => setReason(e.target.value)} />
        </Field>
      ) : null}
    </Modal>
  )
}
