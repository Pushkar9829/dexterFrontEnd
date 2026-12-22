// /finance/payouts/plans/:code (?v=): one payout plan and its versions. Same rules as the current plan view:
// draft → edit / delete / submit; waiting → approve / reject (maker-checker); active → new version / deactivate /
// map to sites; inactive → new version / request re-activation. Version history, activity and the full plan summary.
import { useEffect, useMemo, useState } from 'react'
import { apiEnabled } from '@/lib/api'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { planMappingStore, totalInvestment, usePlans } from '@/data/payout'
import { approvalBlock, makerOf, planKey, planTotal, stepIssues, versionsOf, type PlanX } from './plans/model'
import { toast } from '@/lib/toast'
import { Timeline } from '@/ds/Timeline'
import {
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  LinkButton,
  Modal,
  PageHeader,
  Textarea,
} from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { decideReactivationOn, fetchPlanState, planActionOn, reactivationBlock, type PlanAction, type ServerReactivation } from './actions'
import { usePendingReactivations } from './pendingReactivation'
import { AreaTabs, PayoutDataNotice, Status, dateOnly, dateTime, inr, useFirstLoad, type InputEvent } from './shared'
import { fromRupees } from '@/lib/format'

type Dialog = 'reject' | 'deactivate' | 'delete' | 'approve' | 'reactivate' | 'rxApprove' | 'rxReject' | null
const rate = (rupees: number) => fromRupees(rupees, 'always')

export default function PlanRecord() {
  const { code = '' } = useParams()
  // Keyed on the plan code: an open dialog or typed reason never carries over to another plan.
  return <PlanRecordView key={code} code={code} />
}

function PlanRecordView({ code }: { code: string }) {
  useRole()
  const [sp, setSp] = useSearchParams()
  const navigate = useNavigate()
  const plans = usePlans()
  const mappings = planMappingStore.use()
  const loading = useFirstLoad()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [reason, setReason] = useState('')
  const [reasonErr, setReasonErr] = useState('')
  const [busy, setBusy] = useState<PlanAction | 'rxApprove' | 'rxReject' | null>(null)
  // API mode: the re-activation request lives on the server version (the current loader does not map it), so it is
  // read straight from GET /payout/plans/:code/v/:n whenever an inactive version is shown, and again after each action.
  const [rx, setRx] = useState<{ key: string; value: ServerReactivation | null; error?: string } | null>(null)
  const [rxTick, setRxTick] = useState(0)

  // a re-activation pending on ANY version of this code blocks another request (the server refuses it too)
  const rxReload = useMemo(() => ({ plans, rxTick }), [plans, rxTick])
  const codeRx = usePendingReactivations(rxReload).get(code)
  const versions = versionsOf(plans, code) as PlanX[]
  const wanted = Number(sp.get('v'))
  const plan = versions.find((p) => p.version === wanted) ?? versions[0]

  const rxWant = apiEnabled && plan?.status === 'Inactive' ? `${planKey(plan)}|${plan.status}|${rxTick}` : null
  useEffect(() => {
    if (!rxWant || !plan) return
    let live = true
    void fetchPlanState(plan).then((r) => {
      if (live) setRx(r.ok ? { key: rxWant, value: r.data.reactivation } : { key: rxWant, value: null, error: r.error })
    })
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rxWant])

  if (!plan) {
    return (
      <div className="flex flex-col">
        <AreaTabs current="/finance/payouts/plans" />
        <PayoutDataNotice />
        <PageHeader
          title={loading ? 'Loading plan…' : 'Plan not found'}
          breadcrumbs={[{ label: 'Payout plans', to: '/finance/payouts/plans' }]}
        />
        {loading ? null : (
          <Card>
            <EmptyState
              icon="search"
              title={`No plan with code ${code}`}
              action={
                <LinkButton icon="list" to="/finance/payouts/plans" variant="brand-outline" size="sm">
                  Back to payout plans
                </LinkButton>
              }
            />
          </Card>
        )}
      </div>
    )
  }

  const rxNow = rxWant && rx?.key === rxWant ? rx : null
  const pendingRx = rxNow?.value ?? null
  const rxBlock = pendingRx ? reactivationBlock(pendingRx) : null
  const latest = versions[0]
  const isLatest = plan.version === latest.version
  const block = approvalBlock(plan)
  const issues = stepIssues(plan, plans).flat()
  const usedBy = (v: number) => mappings.filter((m) => m.planCode === plan.code && m.planVersion === v)
  const liveMappings = usedBy(plan.version).filter((m) => m.status === 'Active' || m.status === 'Pending Approval')
  const t = totalInvestment(plan)
  // an unknown ?tab= falls back to the first tab instead of an empty page
  const tab = ['details', 'rates', 'versions'].includes(sp.get('tab') ?? '') ? sp.get('tab')! : 'details'

  const closeDialog = () => {
    setDialog(null)
    setReason('')
    setReasonErr('')
  }
  // Each action waits for the server (planActionOn): success toast only when it went through, the server's own
  // message otherwise; the plans and payout audit are reloaded either way.
  const run = async (action: PlanAction, done: string, tone?: 'info') => {
    if (busy) return false
    setBusy(action)
    const r = await planActionOn(plan, action, reason)
    setBusy(null)
    if (!r.ok) {
      if (dialog === 'reject' || dialog === 'deactivate' || dialog === 'reactivate') setReasonErr(r.error)
      else toast(r.error, 'error')
      return false
    }
    toast(done, tone)
    return true
  }
  const submit = () => void run('submit', `${plan.code} v${plan.version} submitted for approval`)
  const approve = async () => {
    if (await run('approve', `${plan.code} v${plan.version} approved and now active`)) closeDialog()
  }
  const reject = async () => {
    if (reason.trim().length < 5) return setReasonErr('Give a reason of at least 5 characters.')
    const back = plan.reactivation ? 'Inactive' : 'Draft'
    if (await run('reject', `${plan.code} v${plan.version} rejected and returned to ${back.toLowerCase()}`, 'info')) closeDialog()
  }
  const deactivate = async () => {
    if (reason.trim().length < 5) return setReasonErr('Give a reason of at least 5 characters.')
    if (await run('deactivate', `${plan.code} v${plan.version} deactivated`, 'info')) closeDialog()
  }
  // No API: the current behaviour (one click, the version goes to Pending Approval). API: a request with a reason.
  const requestActivation = async () => {
    if (apiEnabled && dialog !== 'reactivate') return setDialog('reactivate')
    if (apiEnabled && reason.trim().length < 3) return setReasonErr('Give a reason of at least 3 characters.')
    if (await run('reactivate', 'Re-activation sent for approval. A different user must approve it.')) {
      closeDialog()
      setRxTick((n) => n + 1)
    }
  }
  const decideRx = async (approve: boolean) => {
    if (!pendingRx || busy) return
    if (!approve && reason.trim().length < 5) return setReasonErr('Give a reason of at least 5 characters.')
    setBusy(approve ? 'rxApprove' : 'rxReject')
    const r = await decideReactivationOn(plan, pendingRx, approve, approve ? '' : reason)
    setBusy(null)
    setRxTick((n) => n + 1)
    if (!r.ok) {
      if (approve) toast(r.error, 'error')
      else setReasonErr(r.error)
      return
    }
    toast(
      approve ? `${plan.code} v${plan.version} re-activated` : `Re-activation of ${plan.code} v${plan.version} rejected`,
      approve ? undefined : 'info',
    )
    closeDialog()
  }
  const remove = async () => {
    if (!(await run('delete', `Draft ${plan.code} v${plan.version} deleted`))) return
    closeDialog()
    navigate(versions.length > 1 ? `/finance/payouts/plans/${plan.code}` : '/finance/payouts/plans')
  }
  const edit = () => navigate(`/finance/payouts/plans/${plan.code}/edit`)
  const timeline = versions
    .flatMap((v) => v.history.map((h, i) => ({ ...h, key: `${planKey(v)}-${i}` })))
    .sort((a, b) => b.at.localeCompare(a.at))

  return (
    <div data-crisp-page className={`flex flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/plans" />
      <PayoutDataNotice />
      <PageHeader
        title={plan.name || 'Untitled draft'}
        breadcrumbs={[{ label: 'Payout plans', to: '/finance/payouts/plans' }]}
        meta={
          <>
            <Status value={plan.status} />
            {plan.reactivation ? <Badge tone="warning">Re-activation request</Badge> : null}
            {pendingRx || codeRx?.version === plan.version ? <Badge tone="warning">Re-activation pending</Badge> : null}
          </>
        }
        actions={
          <>
            {plan.status === 'Draft' ? (
              <>
                <Button variant="danger-outline" size="sm" icon="trash" onClick={() => setDialog('delete')}>
                  Delete draft
                </Button>
                <Button variant="edit-outline" size="sm" icon="edit" onClick={edit}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  icon="send"
                  disabled={issues.length > 0}
                  title={issues.length ? 'Finish every step before submitting' : undefined}
                  loading={busy === 'submit'}
                  onClick={submit}
                >
                  Submit for approval
                </Button>
              </>
            ) : null}
            {plan.status === 'Pending Approval' ? (
              <>
                <Button
                  variant="danger-outline"
                  size="sm"
                  icon="x"
                  disabled={!!block}
                  title={block ?? undefined}
                  onClick={() => setDialog('reject')}
                >
                  Reject
                </Button>
                <Button
                  variant="success-outline"
                  size="sm"
                  icon="check"
                  disabled={!!block}
                  title={block ?? undefined}
                  onClick={() => setDialog('approve')}
                >
                  Approve
                </Button>
              </>
            ) : null}
            {plan.status === 'Active' ? (
              <>
                <Button variant="danger-outline" size="sm" icon="power" onClick={() => setDialog('deactivate')}>
                  Deactivate
                </Button>
                {isLatest ? (
                  <Button variant="edit-outline" size="sm" icon="edit" onClick={edit}>
                    New version
                  </Button>
                ) : null}
                <LinkButton to="/finance/plan-mapping" size="sm" icon="mapPin">
                  Map to sites
                </LinkButton>
              </>
            ) : null}
            {plan.status === 'Inactive' && isLatest ? (
              <>
                <Button variant="edit-outline" size="sm" icon="edit" onClick={edit}>
                  New version
                </Button>
                {pendingRx || codeRx?.version === plan.version ? null : codeRx ? (
                  <Badge tone="warning" title={`Requested by ${codeRx.requestedByName}: ${codeRx.reason}`}>
                    Re-activation of v{codeRx.version} pending
                  </Badge>
                ) : (
                  <Button
                    variant="success-outline"
                    size="sm"
                    icon="power"
                    loading={busy === 'reactivate'}
                    disabled={apiEnabled && !rxNow}
                    title={apiEnabled && !rxNow ? 'Checking the re-activation state…' : undefined}
                    onClick={() => void requestActivation()}
                  >
                    Activate
                  </Button>
                )}
              </>
            ) : null}
          </>
        }
      />

      {rxNow?.error ? (
        <Alert
          tone="warning"
          className="mb-3"
          title="Could not read the re-activation state"
          action={
            <Button icon="refresh" variant="secondary" size="sm" onClick={() => setRxTick((n) => n + 1)}>
              Retry
            </Button>
          }
        >
          {rxNow.error}
        </Alert>
      ) : null}
      {pendingRx ? (
        <Alert
          tone="warning"
          className="mb-3"
          title="Re-activation pending"
          action={
            <div className="flex gap-2">
              <Button
                variant="danger-outline"
                size="sm"
                icon="x"
                disabled={!!rxBlock || !!busy}
                title={rxBlock ?? undefined}
                onClick={() => setDialog('rxReject')}
              >
                Reject
              </Button>
              <Button
                variant="success-outline"
                size="sm"
                icon="check"
                disabled={!!rxBlock || !!busy}
                title={rxBlock ?? undefined}
                onClick={() => setDialog('rxApprove')}
              >
                Approve
              </Button>
            </div>
          }
        >
          Requested by {pendingRx.requestedByName || pendingRx.requestedBy} on {dateTime(pendingRx.requestedAt)}. Reason: {pendingRx.reason}
          {rxBlock ? <span className="mt-1 block text-xs">{rxBlock}</span> : null}
        </Alert>
      ) : null}
      {!isLatest ? (
        <Alert tone="info" className="mb-3">
          You are viewing v{plan.version}, an older version kept for past calculations. The latest is v{latest.version}.
        </Alert>
      ) : null}
      {plan.status === 'Pending Approval' && block ? (
        <Alert tone="warning" className="mb-3">
          {block}
        </Alert>
      ) : null}
      {plan.status === 'Draft' && issues.length > 0 ? (
        <Alert tone="warning" className="mb-3" title="Incomplete. Finish these before submitting">
          <ul className="list-disc pl-4">
            {issues.map((m, i) => (
              <li key={`${i}-${m}`}>{m}</li>
            ))}
          </ul>
        </Alert>
      ) : null}

      <Tabs
        chips
        value={tab}
        onChange={(next: string) =>
          setSp(
            (prev) => {
              const q = new URLSearchParams(prev)
              if (next === 'details') q.delete('tab')
              else q.set('tab', next)
              return q
            },
            { replace: true },
          )
        }
        tabs={[
          { value: 'details', label: 'Plan details' },
          { value: 'rates', label: 'Rates & slabs' },
          { value: 'versions', label: 'Versions & activity', count: versions.length },
        ]}
      />

      {tab === 'details' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Plan" icon="fileText" />
            <DetailList
              items={[
                { label: 'Plan name', value: plan.name },
                { label: 'Code and version', value: `${plan.code} · v${plan.version}` },
                { label: 'Business vertical', value: plan.vertical },
                { label: 'Site category', value: plan.siteCategory },
                { label: 'Plan type', value: plan.planType },
                { label: 'Model type', value: plan.modelType },
                { label: 'Applicable for', value: plan.applicableFor },
                {
                  label: 'Effective',
                  value: `${dateOnly(plan.effectiveFrom)} – ${plan.effectiveTo ? dateOnly(plan.effectiveTo) : 'open'}`,
                },
                { label: 'Eligibility', value: plan.eligibility },
                { label: 'Created by', value: plan.createdBy },
                ...(plan.submittedBy && plan.status === 'Pending Approval' ? [{ label: 'Submitted by', value: makerOf(plan) }] : []),
                ...(plan.approvedBy ? [{ label: 'Approved by', value: plan.approvedBy }] : []),
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Investment" icon="landmark" />
            <DetailList
              items={[
                { label: 'Initial investment', value: inr(plan.investment.initial) },
                { label: 'Refundable deposit', value: inr(plan.investment.refundableDeposit) },
                { label: 'Upfront fee', value: inr(plan.investment.upfrontFee) },
                { label: 'GST rate', value: `${plan.investment.gstRate}%` },
                { label: 'GST amount', value: inr(t.gst) },
                { label: 'Total investment', value: <span className="font-semibold">{inr(t.total)}</span> },
                { label: 'Fixed fee / CRA cost per month', value: inr(plan.fixedFee) },
                { label: 'TDS', value: `${plan.tdsPct}%` },
              ]}
            />
            {!t.consistent ? (
              <Alert tone="warning" className="m-3">
                Initial investment does not equal refundable deposit plus upfront fee.
              </Alert>
            ) : null}
          </Card>
          <Card className="lg:col-span-2">
            <CardHeader title="Incentive settings" icon="gift" />
            <DetailList
              items={[
                { label: 'GST applicable', value: plan.gstApplicable ? 'Yes' : 'No' },
                { label: 'Incentive eligibility', value: plan.incentiveEligibility },
                { label: 'Remarks', value: plan.incentiveRemarks },
                {
                  label: 'Guarantee type',
                  value: plan.noFixedMonthlyGuarantee ? 'No fixed monthly guarantee (UF model)' : plan.guaranteeType,
                },
              ]}
            />
          </Card>
        </div>
      ) : null}

      {tab === 'rates' ? (
        <div className="space-y-4">
          <SlabCard
            title={`Transaction slabs · ${plan.planCategory}`}
            empty="No transaction slabs."
            heads={['From', 'To', 'Txn count', 'Franchise cash', 'Franchise non cash', 'MF cash', 'MF non cash', 'TL cash', 'TL non cash']}
            rows={plan.txnSlabs.map((s) => [
              s.from,
              s.to ?? 'Above',
              s.to === null ? '—' : s.to - s.from + 1,
              rate(s.fr.cash),
              rate(s.fr.nonCash),
              rate(s.mf.cash),
              rate(s.mf.nonCash),
              rate(s.tl.cash),
              rate(s.tl.nonCash),
            ])}
          />
          <SlabCard
            title="Deposit commission (per cash txn)"
            empty="No deposit commission slabs."
            heads={['From', 'To', 'Franchise', 'Master franchise', 'Team leader']}
            rows={plan.depositSlabs.map((s) => [s.from, s.to === null ? `Above ${s.from - 1}` : s.to, rate(s.fr), rate(s.mf), rate(s.tl)])}
          />
          <SlabCard
            title="Incentives"
            empty="No incentives set up."
            heads={['Name', 'Type', 'Applicable to', 'Basis', 'Txn type', 'Threshold', 'Rate / amount', 'Frequency']}
            rows={plan.incentives.map((x) => [
              x.name,
              x.type,
              x.applicableTo,
              x.basis,
              x.txnType,
              x.threshold ?? '—',
              inr(x.amount),
              x.frequency,
            ])}
          />
          {plan.noFixedMonthlyGuarantee ? (
            <Alert tone="info">No fixed monthly guarantee (UF model). Rental / MG slabs do not apply.</Alert>
          ) : (
            <SlabCard
              title={`Rental / MG · ${plan.guaranteeType}`}
              empty="No rental / MG slabs."
              heads={['Type', 'Cash txn from', 'Cash txn to', 'Monthly amount', 'Applicable to']}
              rows={plan.rentalMg.map((r) => [
                r.kind,
                r.from,
                r.to ?? 'Above',
                r.amount === 0 ? '₹0 (nil)' : inr(r.amount),
                r.applicableTo,
              ])}
            />
          )}
        </div>
      ) : null}

      {tab === 'versions' ? (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <CardHeader
              title="Versions"
              icon="history"
              description="Older versions are never overwritten. Mappings keep the version they were made with."
            />
            <DataTable
              rows={versions}
              rowKey={(v: PlanX) => planKey(v)}
              onRowClick={(v: PlanX) => setSp({ v: String(v.version), tab: 'versions' })}
              minWidth={960}
              columns={[
                {
                  key: 'v',
                  header: 'Version',
                  cell: (v: PlanX) => (
                    <span className="font-medium">
                      v{v.version}
                      {v.version === plan.version ? <span className="ml-1.5 text-xs font-normal text-muted">(viewing)</span> : null}
                    </span>
                  ),
                },
                { key: 's', header: 'Status', cell: (v: PlanX) => <Status value={v.status} /> },
                { key: 'f', header: 'Effective from', cell: (v: PlanX) => dateOnly(v.effectiveFrom) },
                { key: 't', header: 'Effective to', cell: (v: PlanX) => (v.effectiveTo ? dateOnly(v.effectiveTo) : 'Open') },
                {
                  key: 'i',
                  header: 'Total investment',
                  align: 'right',
                  cell: (v: PlanX) => <span className="tabular-nums">{inr(planTotal(v))}</span>,
                },
                { key: 'c', header: 'Plan category', cell: (v: PlanX) => v.planCategory },
                { key: 'cb', header: 'Created by', cell: (v: PlanX) => v.createdBy },
                { key: 'ab', header: 'Approved by', cell: (v: PlanX) => v.approvedBy ?? '—' },
                { key: 'm', header: 'Site mappings', align: 'right', cell: (v: PlanX) => usedBy(v.version).length },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Activity" icon="clock" />
            {timeline.length ? (
              <Timeline
                className="px-4 py-3"
                items={timeline.map((h) => ({ at: h.at, by: h.by, text: h.note, badge: <Badge>v{h.version}</Badge> }))}
              />
            ) : (
              <EmptyState icon="clock" title="No activity yet" />
            )}
          </Card>
        </div>
      ) : null}

      <ConfirmDialog
        open={dialog === 'approve'}
        tone="primary"
        title={`Approve ${plan.code} v${plan.version}?`}
        description={
          plan.reactivation
            ? 'The plan becomes active again.'
            : `The version becomes active from ${dateOnly(plan.effectiveFrom)}. An older active version stops the day before and stays on record.`
        }
        confirmLabel="Approve plan"
        busy={busy === 'approve'}
        onConfirm={approve}
        onClose={closeDialog}
      />
      <ConfirmDialog
        open={dialog === 'rxApprove'}
        title={`Approve re-activation of ${plan.code} v${plan.version}?`}
        description="The version becomes active again from today. The gap since it was deactivated stays a gap."
        confirmLabel="Approve re-activation"
        tone="primary"
        busy={busy === 'rxApprove'}
        onConfirm={() => void decideRx(true)}
        onClose={closeDialog}
      />
      <ConfirmDialog
        open={dialog === 'delete'}
        title="Delete draft?"
        description={`${plan.code} v${plan.version}`}
        confirmLabel="Delete draft"
        busy={busy === 'delete'}
        onConfirm={remove}
        onClose={closeDialog}
      >
        <p>Only this draft version is removed. This cannot be undone.</p>
      </ConfirmDialog>
      <Modal
        open={dialog === 'reject' || dialog === 'deactivate' || dialog === 'reactivate' || dialog === 'rxReject'}
        onClose={busy ? () => undefined : closeDialog}
        title={
          dialog === 'reject'
            ? `Reject ${plan.code} v${plan.version}?`
            : dialog === 'reactivate'
              ? `Request re-activation of ${plan.code} v${plan.version}?`
              : dialog === 'rxReject'
                ? `Reject the re-activation of ${plan.code} v${plan.version}?`
                : `Deactivate ${plan.code} v${plan.version}?`
        }
        description={
          dialog === 'reactivate'
            ? 'A different user with the Approve right must approve it. The plan stays inactive until then.'
            : dialog === 'rxReject'
              ? 'The plan stays inactive.'
              : dialog === 'reject'
                ? plan.reactivation
                  ? 'The plan returns to inactive.'
                  : 'The version returns to draft for the maker to correct.'
                : 'The plan stops applying from today. It stays on record for past calculations.'
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={!!busy} onClick={closeDialog}>
              Cancel
            </Button>
            <Button
              variant={dialog === 'reactivate' ? 'primary' : 'danger'}
              loading={busy === 'reject' || busy === 'deactivate' || busy === 'reactivate' || busy === 'rxReject'}
              onClick={
                dialog === 'reject'
                  ? reject
                  : dialog === 'reactivate'
                    ? () => void requestActivation()
                    : dialog === 'rxReject'
                      ? () => void decideRx(false)
                      : deactivate
              }
            >
              {dialog === 'reject'
                ? 'Reject plan'
                : dialog === 'reactivate'
                  ? 'Send for approval'
                  : dialog === 'rxReject'
                    ? 'Reject re-activation'
                    : 'Deactivate plan'}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {dialog === 'deactivate' && liveMappings.length > 0 ? (
            <Alert tone="warning">
              {liveMappings.length} site mapping(s) use this version. They keep their history, but no new mappings can be made to an
              inactive plan.
            </Alert>
          ) : null}
          <Field
            label="Reason"
            required
            htmlFor="plan-reason"
            error={reasonErr || undefined}
            hint={dialog === 'reactivate' ? 'At least 3 characters.' : 'At least 5 characters.'}
          >
            <Textarea
              id="plan-reason"
              value={reason}
              maxLength={300}
              rows={3}
              invalid={!!reasonErr}
              onChange={(e: InputEvent) => (setReason(e.target.value), setReasonErr(''))}
            />
          </Field>
        </div>
      </Modal>
    </div>
  )
}

function SlabCard({ title, heads, rows, empty }: { title: string; heads: string[]; rows: (string | number)[][]; empty: string }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader title={title} tone="neutral" />
      <DataTable
        rows={rows.map((cells, i) => ({ i, cells }))}
        rowKey={(r: { i: number }) => r.i}
        minWidth={760}
        empty={<EmptyState icon="list" title={empty} />}
        columns={heads.map((h, k) => ({
          key: `c${k}`,
          header: h,
          cell: (r: { cells: (string | number)[] }) => <span className="tabular-nums">{r.cells[k]}</span>,
        }))}
      />
    </Card>
  )
}
