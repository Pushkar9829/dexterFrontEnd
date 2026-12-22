import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { get, patch, post } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { useAccess } from '@/lib/access'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Badge, Button, Card, CardHeader, DataTable, DetailList, ErrorState, LinkButton, Loading, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime, fmtMonth } from '@/lib/dates'
import { downloadFileById, errMsg, fmtDay, inr } from '../lib'
import { ClaimDecision, isOwnClaim } from './Expenses'
import { SEGMENT_LABEL, SEGMENT_TONE, STAGES, claimStatusLabel, type Claim, type ClaimItem } from './expenseTypes'

export default function ExpenseRecord() {
  const { claimNo = '' } = useParams()
  // keyed on the claim: another claim never shows the previous one (or its open decision) while it loads
  return <ClaimView key={claimNo} claimNo={claimNo} />
}

function ClaimView({ claimNo }: { claimNo: string }) {
  const toast = useToast()
  const allow = useCanIn('HRMS')
  const { canChain } = useAccess()
  const claim = useApi(() => get<Claim>(`/hrms/expenses/${encodeURIComponent(claimNo)}`), [claimNo])
  const [decide, setDecide] = useState<{ claim: Claim; decision: 'Approved' | 'Rejected' } | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const c = claim.data

  if (claim.error && !c)
    return (
      <div>
        <PageHeader title={claimNo} breadcrumbs={[{ label: 'Expense claims', to: '/hrms/expenses' }]} />
        <Card>
          <ErrorState message={claim.error} onRetry={claim.reload} />
        </Card>
      </div>
    )
  if (!c) return <Loading />

  const own = isOwnClaim(c)
  const editable = own && (c.status === 'Draft' || c.status === 'Rejected') && allow('Create')
  // RBAC phase 6: the decision runs the claim's current stage of chain hr.expenses.claim (legacy / shadow → HRMS Approve)
  const canDecide =
    c.status === 'Pending' && canChain('hr.expenses.claim', c.stage || ['Senior', 'HR', 'Admin', 'Finance'], () => allow('Approve')) && !own
  const field = c.segment === 'Field'

  const submit = async () => {
    setSubmitting(true)
    try {
      await patch(`/hrms/expenses/${encodeURIComponent(c.claimNo)}`, { submit: true })
      toast.success(`${c.claimNo} sent for approval`)
      claim.reload()
    } catch (e) {
      toast.error('Could not submit the claim', errMsg(e))
    } finally {
      setSubmitting(false)
    }
  }
  const openReceipt = async (i: ClaimItem) => {
    if (!i.receiptFileId) return
    try {
      await downloadFileById(i.receiptFileId, i.receiptName || 'receipt')
    } catch (e) {
      toast.error('Could not open the receipt', errMsg(e))
    }
  }

  // Approval chain: each stage is signed, current, waiting or (after a rejection) not reached.
  const signed = new Map(c.approvals.map((a) => [a.stage, a]))
  const chain = STAGES.map((s) => {
    const a = signed.get(s)
    const state = a
      ? a.decision
      : c.status === 'Pending' && c.stage === s
        ? 'Current'
        : c.status === 'Rejected' || c.status === 'Draft'
          ? 'Not reached'
          : 'Waiting'
    return { stage: s, a, state }
  })

  return (
    // 19.12.2026 (design system): crisp cards and headers
    <div data-crisp-page className={`flex flex-col gap-4 [&>header]:mb-0! ${CRISP_SCOPE}`}>
      <PageHeader
        title={c.claimNo}
        breadcrumbs={[{ label: 'Expense claims', to: '/hrms/expenses' }]}
        meta={<StatusBadge value={c.status} label={claimStatusLabel(c)} />}
        actions={
          <>
            {editable ? (
              <LinkButton to={`/hrms/expenses/${encodeURIComponent(c.claimNo)}/edit`} variant="edit-outline" size="sm" icon="edit">
                Edit claim
              </LinkButton>
            ) : null}
            {editable ? (
              <Button size="sm" icon="send" loading={submitting} onClick={submit}>
                {c.status === 'Rejected' ? 'Resubmit' : 'Submit for approval'}
              </Button>
            ) : null}
            {canDecide && allow('Reject') ? (
              <Button size="sm" variant="danger-outline" icon="x" onClick={() => setDecide({ claim: c, decision: 'Rejected' })}>
                Reject
              </Button>
            ) : null}
            {canDecide ? (
              <Button variant="success-outline" size="sm" icon="check" onClick={() => setDecide({ claim: c, decision: 'Approved' })}>
                Approve {c.stage} stage
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader title="Claim" icon="receipt" />
            <DetailList
              items={[
                { label: 'Employee', value: `${c.empName} (${c.empCode}) · ${c.department}` },
                { label: 'Type', value: <Badge tone={SEGMENT_TONE[c.segment]}>{SEGMENT_LABEL[c.segment]}</Badge> },
                { label: 'Source', value: `${c.source}${c.refId ? ` · ${c.refId}` : ''}` },
                { label: 'Month', value: c.month ? fmtMonth(c.month) : '—' },
                { label: 'Amount', value: <span className="font-semibold tabular-nums">{inr(c.amountPaise)}</span> },
                { label: 'Submitted', value: c.submittedAt ? fmtDateTime(c.submittedAt) : 'Not submitted (draft)' },
                c.decidedBy ? { label: 'Decided', value: `${c.decidedBy} · ${c.decidedAt ? fmtDateTime(c.decidedAt) : ''}` } : null,
              ]}
            />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Expense lines" description={`${c.items.length} item${c.items.length === 1 ? '' : 's'}`} icon="list" />
            <DataTable
              rows={c.items}
              rowKey={(i: ClaimItem) => i.itemId ?? `${i.date}-${i.purpose}`}
              minWidth={780}
              columns={[
                {
                  key: 'date',
                  header: 'Date',
                  cell: (i: ClaimItem) => <span className="whitespace-nowrap tabular-nums">{fmtDay(i.date)}</span>,
                },
                {
                  key: 'cat',
                  header: field ? 'Travel mode / head' : 'Category',
                  cell: (i: ClaimItem) => (
                    <span className="block">
                      <span className="block text-ink">{i.travelMode || i.category}</span>
                      {field && i.route ? (
                        <span className="block text-caption text-muted">
                          {i.route}
                          {i.km != null ? ` · ${i.km} km` : ''}
                        </span>
                      ) : null}
                    </span>
                  ),
                },
                {
                  key: 'purpose',
                  header: 'Purpose',
                  cell: (i: ClaimItem) => (
                    <span className="block max-w-[7.5rem] truncate" title={i.purpose}>
                      {i.purpose}
                    </span>
                  ),
                },
                {
                  key: 'ref',
                  header: 'Vendor / reference',
                  cell: (i: ClaimItem) => <span className="text-ink-soft">{i.vendorRef || '—'}</span>,
                },
                { key: 'mode', header: 'Paid by', cell: (i: ClaimItem) => i.paymentMode },
                {
                  key: 'rcpt',
                  header: 'Receipt',
                  cell: (i: ClaimItem) =>
                    i.receiptFileId ? (
                      <Button size="sm" variant="secondary" icon="download" onClick={() => openReceipt(i)}>
                        <span className="block max-w-[6rem] truncate" title={i.receiptName}>
                          {i.receiptName || 'Receipt'}
                        </span>
                      </Button>
                    ) : (
                      <span className="text-muted">{i.receiptName || '—'}</span>
                    ),
                },
                {
                  key: 'amt',
                  header: 'Amount',
                  align: 'right',
                  cell: (i: ClaimItem) => <span className="font-medium tabular-nums">{inr(i.amountPaise)}</span>,
                },
              ]}
            />
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader title="Approval chain" icon="shield" />
          <ol className="divide-y divide-line">
            {chain.map(({ stage, a, state }) => (
              <li key={stage} className="flex items-start justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0">
                  <span className="block text-body font-medium text-ink">{stage}</span>
                  {a ? (
                    <span className="block text-caption text-muted">
                      {a.by} · {fmtDateTime(a.at)}
                      {a.remark ? ` · ${a.remark}` : ''}
                    </span>
                  ) : null}
                </span>
                <Badge
                  tone={state === 'Approved' ? 'success' : state === 'Rejected' ? 'danger' : state === 'Current' ? 'warning' : 'neutral'}
                  dot
                >
                  {state === 'Current' ? 'Waiting here' : state}
                </Badge>
              </li>
            ))}
          </ol>
          <p className="border-t border-line px-4 py-2 text-caption text-muted">
            The Admin stage needs an Admin; Finance needs Finance or Admin. One person cannot sign two stages.
            {c.status === 'Pending' && own ? ' This is your claim: approvers decide it, never the claimant.' : ''}
          </p>
        </Card>
      </div>

      <ClaimDecision
        decide={decide}
        onClose={() => setDecide(null)}
        onConfirm={async (remark) => {
          if (!decide) return
          await post(`/hrms/expenses/${encodeURIComponent(c.claimNo)}/decision`, {
            decision: decide.decision,
            ...(remark ? { remark } : {}),
          })
          toast.success(decide.decision === 'Approved' ? `${c.stage} stage approved` : `${c.claimNo} rejected`)
          claim.reload()
        }}
      />
    </div>
  )
}
