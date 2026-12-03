// /finance/payouts/plans/new and /finance/payouts/plans/:code/edit — the payout plan wizard (v2). Same as the current
// wizard: 4 steps (Plan details + investment → Transaction slab + deposit commission + plan category → Incentives +
// incentive settings + Rental / MG + guarantee type / UF model → Preview & save with validity, fixed fee, TDS, every
// step's open issues with "Go to step" and the full summary); a step can be opened only when the earlier ones are clean;
// grids are edited one row at a time (save or cancel the open row before moving on); Save draft (needs a name) and
// Submit for approval (every step clean → opens the plan). Editing a draft edits it; editing an Active / Inactive plan
// prepares the next version as a draft (the old version stays for history); a plan waiting for approval cannot be
// edited. A new plan whose code was taken meanwhile gets the next free code. The plan list stays under the wizard.
// API mode: saving WAITS for the server (create / update / submit) and shows the server's message when it refuses.
import { useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { toast } from '@/components/ui/Toast'
import { logPayout, planStore, usePlans, VERTICALS, type PayoutPlan } from '@/data/payout'
import {
  PLAN_STATUSES, activeVersionOf, blankPlan, codeTaken, currentUser, latestByCode, nextPlanCode, nextVersionFrom, planKey, planTotal, stepIssues, validateDetails, validateValidity,
  versionsOf, withHistory, type PlanX,
} from '@/pages/payout/plans/model'
import { Alert, Button, Card, CardHeader, ConfirmDialog, DataTable, EmptyState, ErrorState, LinkButton, Loading, PageHeader, Pagination, SearchInput, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { apiEnabled, plansLoader } from '@/data/payoutApi'
import { AreaTabs, PayoutDataNotice, Status, inr, type SelectEvent } from './shared'
import { planActionOn, savePlanVersion } from './actions'
import { IssueList, PlanSummary, StepDetails, StepIncentives, StepSlabs, StepValidity } from './planWizardParts'

const BASE = '/finance/payouts/plans'
const LABELS = ['Plan details', 'Transaction slab', 'Incentive & rental / MG', 'Preview & save']
const NEXT = ['Next: Transaction slab', 'Next: Incentive configuration', 'Next: Preview & save']
const SUBS = [
  'Configure ATM payout plan, investment, transaction slabs and incentives.',
  'Configure ATM payout plan, investment, transaction slabs and incentives.',
  'Configure incentives, monthly rental and minimum guarantee.',
  'Review every step, set the validity and save as draft or submit for approval.',
]

type Init =
  | { kind: 'new'; plan: PlanX }
  | { kind: 'draft'; plan: PlanX }
  | { kind: 'version'; plan: PlanX; base: PayoutPlan }
  | { kind: 'blocked'; reason: string; code: string }

function initFor(code: string | undefined, plans: PayoutPlan[]): Init {
  if (!code) return { kind: 'new', plan: blankPlan(nextPlanCode(plans)) }
  const latest = versionsOf(plans, code)[0] as PlanX | undefined
  if (!latest) return { kind: 'blocked', code, reason: `Plan ${code} was not found.` }
  if (latest.status === 'Pending Approval') return { kind: 'blocked', code, reason: `${code} v${latest.version} is waiting for approval. The checker must approve or reject it before it can be edited.` }
  if (latest.status === 'Draft') return { kind: 'draft', plan: structuredClone(latest) }
  return { kind: 'version', plan: nextVersionFrom(latest, plans), base: latest }
}

export default function PlanWizard() {
  const { code } = useParams()
  const plansState = plansLoader.use()
  // API mode: wait until the plans are loaded before deciding new code / draft / next version. Keyed on the URL code,
  // so moving between /new and /:code/edit starts a fresh wizard.
  if (apiEnabled && !plansState.loaded)
    return (
      <div className="flex flex-col">
        <AreaTabs current="/finance/payouts/plans" />
        <PayoutDataNotice />
        <PageHeader title={code ? 'Edit plan' : 'Create plan'} breadcrumbs={[{ label: 'Payout plans', to: BASE }]} />
        {plansState.error ? (
          <ErrorState title="Could not load the payout plans" message={plansState.error} onRetry={() => void plansLoader.reload()} />
        ) : (
          <Loading label="Loading plans…" />
        )}
      </div>
    )
  return <Wizard key={code ?? 'new'} code={code} />
}

function Wizard({ code }: { code?: string }) {
  const navigate = useNavigate()
  const plans = usePlans()
  const top = useRef<HTMLDivElement>(null)
  const [init] = useState<Init>(() => initFor(code, planStore.get()))
  const [plan, setPlan] = useState<PlanX | null>(init.kind === 'blocked' ? null : init.plan)
  const [step, setStep] = useState(0)
  const [show, setShow] = useState([false, false, false, false])
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(init.kind === 'draft')
  const [busy, setBusy] = useState(false)
  const [serverErr, setServerErr] = useState('')

  if (init.kind === 'blocked' || !plan) {
    const reason = init.kind === 'blocked' ? init.reason : 'Plan not found.'
    return (
      <div className="flex flex-col gap-4">
        <div>
          <AreaTabs current="/finance/payouts/plans" />
          <PayoutDataNotice />
          <PageHeader title="Edit plan" breadcrumbs={[{ label: 'Payout plans', to: BASE }]} />
        </div>
        <Card>
          <EmptyState
            icon="lock"
            title="This plan cannot be edited now"
            description={reason}
            action={
              <span className="flex gap-2">
                <LinkButton to={BASE} variant="secondary" size="sm" icon="list">Plan list</LinkButton>
                {init.kind === 'blocked' && codeTaken(init.code, plans) ? <LinkButton to={`${BASE}/${init.code}`} size="sm" icon="eye">View plan</LinkButton> : null}
              </span>
            }
          />
        </Card>
        <PlanListCard />
      </div>
    )
  }

  const set = (patch: Partial<PlanX>) => setPlan((p) => (p ? { ...p, ...patch } : p))
  const issues = stepIssues(plan, plans)
  const detailErrors = validateDetails(plan, plans)
  if (init.kind === 'new' && !saved && codeTaken(plan.code, plans)) detailErrors.code = `${plan.code} is already used — a new code will be generated on save.`
  const validityErrors = validateValidity(plan, plans)
  const reachable = (i: number) => !editing && (i <= step || issues.slice(0, i).every((x) => x.length === 0))
  const reveal = (i: number) => setShow((s) => s.map((v, k) => (k === i ? true : v)))

  const guardEditing = () => {
    if (!editing) return false
    toast('Save (✓) or cancel (✕) the row being edited first', 'info')
    return true
  }
  const go = (i: number) => {
    if (guardEditing()) return
    setStep(i)
    top.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const next = () => {
    if (guardEditing()) return
    if (issues[step].length) {
      reveal(step)
      toast(`${issues[step].length} issue(s) on “${LABELS[step]}”`, 'error')
      return
    }
    go(step + 1)
  }

  /** Writes the record (API mode: waits for the server). A brand-new plan whose code was taken meanwhile gets the next free code. */
  const persist = async (status: 'Draft' | 'Pending Approval', note: string): Promise<PlanX | null> => {
    const all = planStore.get()
    let rec: PlanX = { ...plan, status, name: plan.name.trim(), submittedBy: status === 'Pending Approval' ? currentUser() : undefined }
    if (init.kind === 'new' && !saved && codeTaken(rec.code, all)) rec = { ...rec, code: nextPlanCode(all) }
    const first = !saved
    const firstNote = init.kind === 'version' ? `Version ${rec.version} created from v${init.base.version}` : 'Plan created'
    rec = withHistory(first ? withHistory(rec, firstNote) : rec, note)
    setBusy(true)
    setServerErr('')
    const r = await savePlanVersion(rec)
    setBusy(false)
    if (r.saved) {
      // the server's code / version (a create may have been given another code); later saves update this version
      const kept: PlanX = { ...rec, code: r.saved.code, version: r.saved.version, status: r.ok ? status : 'Draft', submittedBy: r.ok ? rec.submittedBy : undefined }
      setPlan(kept)
      setSaved(true)
      if (!r.ok) {
        setServerErr(`Saved as a draft (${kept.code} v${kept.version}) but not submitted: ${r.error}`)
        return null
      }
      logPayout({ by: rec.createdBy, area: 'Plan Mapping', ref: kept.code, action: `Plan v${kept.version} ${status === 'Draft' ? 'saved as draft' : 'submitted for approval'}` })
      return kept
    }
    if (!r.ok) {
      setServerErr(r.error)
      toast(r.error, 'error')
      return null
    }
    return null
  }
  const saveDraft = async () => {
    if (guardEditing() || busy) return
    if (!plan.name.trim()) {
      setStep(0)
      reveal(0)
      toast('Enter the plan name before saving a draft', 'error')
      return
    }
    const rec = await persist('Draft', 'Draft saved')
    if (rec) toast(`Draft saved — ${rec.code} v${rec.version}`)
  }
  const submit = async () => {
    if (guardEditing() || busy) return
    const bad = issues.findIndex((x) => x.length > 0)
    if (bad !== -1) {
      setShow([true, true, true, true])
      setStep(bad)
      toast(`Complete “${LABELS[bad]}” before submitting`, 'error')
      return
    }
    const rec = await persist('Pending Approval', 'Submitted for approval')
    if (!rec) return
    toast(`${rec.code} v${rec.version} submitted for approval`)
    navigate(`${BASE}/${rec.code}?v=${rec.version}`)
  }

  const isVersion = init.kind === 'version'
  return (
    <div className="flex flex-col gap-4">
      <div ref={top} className="scroll-mt-4">
        <AreaTabs current="/finance/payouts/plans" />
        <PayoutDataNotice />
        <PageHeader
          title={init.kind === 'new' ? 'Create plan' : `Edit plan · ${plan.code} v${plan.version}`}
          breadcrumbs={[{ label: 'Payout plans', to: BASE }]}
          meta={<Status value={plan.status} />}
          actions={
            <>
              <LinkButton to={`${BASE}/mapping`} variant="secondary" size="sm" icon="mapPin">Site mapping</LinkButton>
              <LinkButton to={BASE} variant="secondary" size="sm" icon="list">Plan list</LinkButton>
            </>
          }
        />
        <p className="-mt-2 text-xs text-muted">{SUBS[step]}</p>
      </div>

      {isVersion ? (
        <Alert tone="info">
          {plan.code} v{init.base.version} is {init.base.status}. Active plans are never edited in place — you are preparing <b>version {plan.version}</b> as a draft. Version {init.base.version} stays on record for historical calculations
          {init.base.status === 'Active' ? ' and remains in force until this version is approved' : ''} (§10.3).
        </Alert>
      ) : null}
      {serverErr ? (
        <Alert tone="error" title="Not saved on the server" onDismiss={() => setServerErr('')}>
          {serverErr}
        </Alert>
      ) : null}

      <Stepper step={step} reachable={reachable} onStep={go} issues={issues} />

      {step === 0 ? <StepDetails plan={plan} set={set} show={show[0]} errors={detailErrors} codeLocked={init.kind !== 'new'} /> : null}
      {step === 0 && show[0] ? <IssueList items={issues[0]} /> : null}
      {step === 1 ? <StepSlabs plan={plan} set={set} show={show[1]} onEditing={setEditing} /> : null}
      {step === 2 ? <StepIncentives plan={plan} set={set} show={show[2]} onEditing={setEditing} /> : null}
      {step === 3 ? (
        <>
          <StepValidity plan={plan} set={set} show={show[3]} errors={validityErrors} />
          {issues.some((x) => x.length) ? (
            <div className="space-y-2">
              {issues.map((list, i) =>
                list.length > 0 ? (
                  <div key={LABELS[i]} className="flex flex-wrap items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <IssueList items={list} title={`${LABELS[i]} — ${list.length} issue(s)`} />
                    </div>
                    {i < 3 ? (
                      <Button variant="secondary" size="sm" onClick={() => go(i)}>
                        Go to step {i + 1}
                      </Button>
                    ) : null}
                  </div>
                ) : null,
              )}
            </div>
          ) : null}
          <PlanSummary plan={plan} />
        </>
      ) : null}

      <Card className="sticky bottom-0 z-10 p-3">
        <div className="flex flex-wrap items-center justify-end gap-2">
          {saved ? (
            <span className="mr-auto text-xs text-muted">
              Saved as {plan.code} v{plan.version} · {plan.status}
            </span>
          ) : null}
          {step === 0 ? (
            <Button variant="secondary" disabled={busy} onClick={() => navigate(BASE)}>
              Cancel
            </Button>
          ) : (
            <Button variant="secondary" icon="chevronLeft" disabled={busy} onClick={() => go(step - 1)}>
              Back
            </Button>
          )}
          <Button variant="secondary" icon="file" loading={busy} onClick={saveDraft}>
            Save draft
          </Button>
          {step < 3 ? (
            <Button iconRight="chevronRight" disabled={busy} onClick={next}>
              {NEXT[step]}
            </Button>
          ) : (
            <Button icon="send" loading={busy} onClick={submit}>
              Submit for approval
            </Button>
          )}
        </div>
      </Card>

      <PlanListCard highlight={plan.code} />
    </div>
  )
}

function Stepper({ step, reachable, onStep, issues }: { step: number; reachable: (i: number) => boolean; onStep: (i: number) => void; issues: string[][] }) {
  return (
    <nav className="overflow-x-auto rounded-lg border border-line bg-paper p-1.5" aria-label="Plan steps">
      <ol className="flex min-w-max items-center gap-1">
        {LABELS.map((l, i) => {
          const active = i === step
          const done = i < step
          const ok = reachable(i)
          return (
            <li key={l} className="flex items-center gap-1">
              <button
                type="button"
                disabled={!ok}
                onClick={() => onStep(i)}
                aria-current={active ? 'step' : undefined}
                title={!ok ? 'Finish the earlier steps first' : undefined}
                className={`flex h-10 items-center gap-2 rounded-md px-3 text-[13px] font-medium transition-colors ${active ? 'bg-brand-600 text-white' : 'text-ink hover:bg-sunken'} ${ok ? '' : 'cursor-not-allowed opacity-50'}`}
              >
                <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border text-[11px] ${active ? 'border-white bg-white text-brand-700' : done ? 'border-success-600 bg-success-600 text-white' : 'border-line-strong text-ink-soft'}`}>
                  {done ? <Icon name="check" size={12} /> : i + 1}
                </span>
                <span className="whitespace-nowrap">{l}</span>
                {!active && issues[i].length && i < step ? <span className="h-2 w-2 rounded-full bg-danger-500" title={`${issues[i].length} issue(s)`} /> : null}
              </button>
              {i < LABELS.length - 1 ? <Icon name="chevronRight" size={16} className="shrink-0 text-subtle" /> : null}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

/** Plan list under the wizard (as in the current app): search, vertical, status, CSV, reset, view / edit / delete draft. */
function PlanListCard({ highlight }: { highlight?: string }) {
  const navigate = useNavigate()
  const plans = usePlans()
  const [q, setQ] = useState('')
  const [vertical, setVertical] = useState('')
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(10)
  const [toDelete, setToDelete] = useState<PayoutPlan | null>(null)
  const [deleting, setDeleting] = useState(false)
  const k = q.trim().toLowerCase()
  const rows = latestByCode(plans)
    .filter((p) => (!vertical || p.vertical === vertical) && (!status || p.status === status) && (!k || `${p.name} ${p.code}`.toLowerCase().includes(k)))
    .sort((a, b) => b.code.localeCompare(a.code))
  const pageRows = rows.slice((page - 1) * size, page * size)
  const exportCsv = () => {
    if (!rows.length) return toast('No plans to export', 'info')
    downloadCsv(
      `plan-list-${new Date().toISOString().slice(0, 10)}`,
      ['S.N.', 'Plan Name', 'Plan Code', 'Version', 'Business Vertical', 'Site Category', 'Plan Type', 'Model Type', 'Total Investment (INR)', 'Status'],
      rows.map((p, i) => [String(i + 1), p.name, p.code, `v${p.version}`, p.vertical, p.siteCategory, p.planType, p.modelType, (planTotal(p) / 100).toFixed(2), p.status]),
    )
    toast(`${rows.length} plan(s) exported`)
  }
  const editTitle = (p: PayoutPlan) =>
    p.status === 'Pending Approval' ? 'Waiting for approval — the checker must reject it before it can be edited' : p.status === 'Draft' ? 'Edit draft' : `Edit creates version ${Math.max(...versionsOf(plans, p.code).map((x) => x.version)) + 1}; v${p.version} is preserved`
  const reset = () => {
    setQ('')
    setVertical('')
    setStatus('')
    setPage(1)
  }
  return (
    <Card className="flex flex-col overflow-hidden">
      <CardHeader
        title="Plan list"
        icon="layers"
        description={`${rows.length} plan(s)`}
        action={
          <span className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" icon="download" onClick={exportCsv}>Download</Button>
            <Button variant="ghost" size="sm" icon="refresh" onClick={reset}>Reset</Button>
          </span>
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2">
        <SearchInput className="w-full sm:w-60" value={q} onChange={(v: string) => { setQ(v); setPage(1) }} placeholder="Plan name or code" aria-label="Search plans" />
        <Select className="!w-48" value={vertical} onChange={(e: SelectEvent) => { setVertical(e.target.value); setPage(1) }} aria-label="Business vertical">
          <option value="">All business verticals</option>
          {VERTICALS.map((v) => <option key={v}>{v}</option>)}
        </Select>
        <Select className="!w-44" value={status} onChange={(e: SelectEvent) => { setStatus(e.target.value); setPage(1) }} aria-label="Status">
          <option value="">All statuses</option>
          {PLAN_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </Select>
      </div>
      <DataTable
        rows={pageRows}
        rowKey={(p: PayoutPlan) => planKey(p)}
        minWidth={1100}
        empty={<EmptyState icon="search" title="No plans match the search / filter" />}
        columns={[
          {
            key: 'name',
            header: 'Plan',
            cell: (p: PayoutPlan) => (
              <span className={`block ${highlight === p.code ? 'font-semibold text-brand-700' : ''}`}>
                <span className="block">{p.name || <span className="text-muted">Untitled draft</span>}</span>
                <span className="block text-[11px] text-muted tabular-nums">{p.code} · v{p.version}</span>
              </span>
            ),
          },
          { key: 'vert', header: 'Business vertical', cell: (p: PayoutPlan) => p.vertical },
          { key: 'cat', header: 'Site category', cell: (p: PayoutPlan) => p.siteCategory || '—' },
          { key: 'type', header: 'Plan type', cell: (p: PayoutPlan) => <span className="whitespace-nowrap">{p.planType}</span> },
          { key: 'model', header: 'Model type', cell: (p: PayoutPlan) => p.modelType },
          { key: 'inv', header: 'Total investment', align: 'right', cell: (p: PayoutPlan) => <span className="tabular-nums">{inr(planTotal(p))}</span> },
          {
            key: 'status',
            header: 'Status',
            cell: (p: PayoutPlan) => {
              const active = p.status !== 'Active' ? activeVersionOf(plans, p.code) : undefined
              return (
                <span className="flex flex-col items-start gap-0.5">
                  <Status value={p.status} />
                  {active ? <span className="text-[11px] text-success-700">v{active.version} active</span> : null}
                </span>
              )
            },
          },
          {
            key: 'act',
            header: '',
            align: 'right',
            cell: (p: PayoutPlan) => (
              <span className="flex justify-end gap-1">
                <Button size="icon-sm" variant="ghost" onClick={() => navigate(`${BASE}/${p.code}?v=${p.version}`)} aria-label={`View ${p.code}`} title="View">
                  <Icon name="eye" size={14} />
                </Button>
                <Button size="icon-sm" variant="ghost" disabled={p.status === 'Pending Approval'} onClick={() => navigate(`${BASE}/${p.code}/edit`)} aria-label={`Edit ${p.code}`} title={editTitle(p)}>
                  <Icon name="edit" size={14} />
                </Button>
                <Button size="icon-sm" variant="ghost" disabled={p.status !== 'Draft'} onClick={() => setToDelete(p)} aria-label={`Delete ${p.code}`} title={p.status === 'Draft' ? 'Delete draft' : 'Only draft plans can be deleted'}>
                  <Icon name="trash" size={14} />
                </Button>
              </span>
            ),
          },
        ]}
      />
      {rows.length > 0 ? <Pagination page={page} limit={size} total={rows.length} onPage={setPage} onLimit={(n: number) => { setSize(n); setPage(1) }} /> : null}
      <ConfirmDialog
        open={!!toDelete}
        title="Delete draft plan?"
        description={toDelete ? `${toDelete.code} v${toDelete.version} · ${toDelete.name || 'Untitled draft'}` : undefined}
        confirmLabel="Delete draft"
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete || deleting) return
          setDeleting(true)
          const r = await planActionOn(toDelete as PlanX, 'delete')
          setDeleting(false)
          if (!r.ok) return toast(r.error, 'error')
          toast(`Draft ${toDelete.code} v${toDelete.version} deleted`)
          setToDelete(null)
        }}
      >
        {toDelete ? <p>Only this draft version is removed.{toDelete.version > 1 ? ` Earlier versions of ${toDelete.code} stay on record.` : ''} This cannot be undone.</p> : null}
      </ConfirmDialog>
    </Card>
  )
}
