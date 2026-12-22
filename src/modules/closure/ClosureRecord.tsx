// Closure History (`/projects/site-closure/:closureId`): one page per closed site — when it closed, cheques received
// earlier, which were returned, who sent the dak and when, consignment no., when the FR received it, SD to return,
// deductions, FNF paid (date + UTR) and whether every formality is complete — plus the actions of each stage:
// formalities, cheque return (creates ONE linked outward dak in Postal), FNF calculation, payment, Final Approval.
import { useMasterOptions, type SelectOption } from '@/lib/masters'
import { accessCan, useAccess } from '@/lib/access'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiEnabled, get, post, uploadFile } from '@/lib/api'
import { apiCall } from '@/data/opsApi'
import { useRole } from '@/lib/rbac'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { Timeline } from '@/ds/Timeline'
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
  ErrorState,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  Select,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { fmtDateTime } from '@/lib/dates'
import { useApi } from '@/lib/useApi'
import { ChainSignoffs, handlePendingApproval, useChainApproveState } from '@/shell/ChainSignoffs'
import { openFile, useRights } from '@/modules/franchise/shared'
import { NoAccess, onSelect, todayIso } from '@/modules/operations/shared'
import { BASE, ddmmyyyy, inr, toPaise, type Closure, type Meta } from './lib'

type History = {
  closure: Closure
  site: { siteId: string; atmId: string; location: string; address: string; state: string; district: string; operational: boolean } | null
  summary: {
    closedOn: string | null
    closureDate: string
    status: string
    chequesReceived: number
    chequesReturned: number
    chequesInTransit: number
    sdToReturnPaise: number | null
    deductedPaise: number | null
    fnfPaidPaise: number | null
    fnfDirection: string | null
    paymentDate: string | null
    utr: string | null
    formalitiesComplete: boolean
    pending: string[]
  }
  daks: {
    dakId: string
    dispatchDate: string
    courierCompany: string
    awb: string
    handledBy?: string
    handledByCode?: string
    dispatchedByName: string
    deliveryStatus: string
    deliveredAt?: string
    returnReason?: string
    addressSnapshot: string
  }[]
  audit: { at: string; actor: { name: string; role: string }; action: string; detail?: string }[]
}
type ChequeRow = {
  chequeRecordId: string
  sn: number
  siteId: string
  atmId: string
  thisSite: boolean
  type: string
  chequeNumber: string
  bankName: string
  accountNumber: string
  allottedTo: string
  receivedOn: string
  acknowledgement: string
  returnStatus: string
  returnDakId?: string
  returnAwb?: string
  deliveredOn?: string
  returnable: boolean
}
type FnfPreview = {
  sd: { receivedPaise: number; refundedPaise: number; netPaise: number; records: string[] }
  outstanding: { head: string; ref?: string; amountPaise: number }[]
}

export default function ClosureRecordPage() {
  const fr = useRights('Franchise')
  const fin = useRights('Finance')
  if (!(fr('View') || fin('View'))) return <NoAccess what="Site Closure & FNF" />
  if (!apiEnabled)
    return <Alert tone="info">Site closures are kept on the server. Connect the backend (VITE_API_URL) to use this module.</Alert>
  return <ClosureRecord canProject={fr('Edit')} canFinance={fin('Edit')} />
}

function ClosureRecord({ canProject, canFinance }: { canProject: boolean; canFinance: boolean }) {
  const { closureId = '' } = useParams()
  const toast = useToast()
  const role = useRole()
  // RBAC phase 6: final approval = chain projects.site-closure.fnf · Approve (legacy / shadow → today's check, unchanged)
  const { canChain } = useAccess()
  const isApprover = canChain(
    'projects.site-closure.fnf',
    'Approve',
    () => accessCan('projects.site-closure', 'Approve', role === 'Super Admin' || role === 'Admin', role),
    role,
  )
  const [signKey, setSignKey] = useState(0)
  const h = useApi(() => get<History>(`/site-closures/history/${encodeURIComponent(closureId)}`), [closureId])
  const meta = useApi(() => get<Meta>('/site-closures/meta'), [], { live: false })
  const cheques = useApi(() => get<{ items: ChequeRow[] }>(`/site-closures/${encodeURIComponent(closureId)}/cheques`), [closureId])
  const [modal, setModal] = useState<'' | 'return' | 'noCheques' | 'cancel' | 'request' | 'reject' | 'fnf' | 'payment'>('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  // pending multi-sign approval: hide "Approve & close site" for a user who already signed or may not sign next
  const signoff = useChainApproveState(
    'projects.site-closure.fnf',
    h.data?.closure.approval?.status === 'Pending' ? h.data.closure.closureId : null,
    'Approve',
    signKey,
  )

  if (h.error) return <ErrorState message={h.error} onRetry={h.reload} />
  if (!h.data) return <Loading />
  const c = h.data.closure
  const s = h.data.summary
  const open = c.status !== 'Closed' && c.status !== 'Cancelled'
  const awaiting = c.approval?.status === 'Pending'
  const editable = open && !awaiting
  const reloadAll = () => {
    h.reload()
    cheques.reload()
  }
  const act = async (fn: () => Promise<unknown>, ok: string, fail: string) => {
    setBusy(true)
    try {
      await apiCall(fn, fail)
      toast.success(ok)
      setModal('')
      reloadAll()
      setSignKey((k) => k + 1)
      return true
    } catch (e) {
      // 202 "approval recorded — waiting for the next approver" (apiCall already showed it as an info toast)
      return handlePendingApproval(e, () => {
        setModal('')
        reloadAll()
        setSignKey((k) => k + 1)
      })
    } finally {
      setBusy(false)
    }
  }
  const P = `/site-closures/${encodeURIComponent(c.closureId)}`

  const chequeCols = [
    {
      key: 'pick',
      header: '',
      cell: (r: ChequeRow) =>
        editable && canProject && r.returnable ? (
          <input
            type="checkbox"
            aria-label={`Select cheque ${r.chequeNumber}`}
            checked={picked.has(`${r.chequeRecordId}#${r.sn}`)}
            onChange={(e) =>
              setPicked((p) => {
                const n = new Set(p)
                const k = `${r.chequeRecordId}#${r.sn}`
                if (e.target.checked) n.add(k)
                else n.delete(k)
                return n
              })
            }
          />
        ) : null,
    },
    { key: 'no', header: 'Cheque no.', cell: (r: ChequeRow) => <span className="font-mono">{r.chequeNumber}</span> },
    {
      key: 'bank',
      header: 'Bank / A/c',
      cell: (r: ChequeRow) => (
        <div className="leading-tight">
          <div>{r.bankName}</div>
          <div className="font-mono text-caption text-muted">{r.accountNumber}</div>
        </div>
      ),
    },
    {
      key: 'rec',
      header: 'Cheque record',
      cell: (r: ChequeRow) => (
        <div className="leading-tight">
          <div className="font-mono text-label">{r.chequeRecordId}</div>
          <div className="text-caption text-muted">
            {r.thisSite ? 'This site' : `Site ${r.siteId}`} · {r.type}
          </div>
        </div>
      ),
    },
    { key: 'recv', header: 'Received earlier', cell: (r: ChequeRow) => ddmmyyyy(r.receivedOn) },
    {
      key: 'status',
      header: 'Return status',
      cell: (r: ChequeRow) => (
        <div className="flex flex-col items-start gap-0.5">
          <StatusBadge value={r.returnStatus} />
          {r.returnDakId ? (
            <span className="font-mono text-caption text-muted">
              {r.returnDakId} {r.returnAwb}
            </span>
          ) : null}
        </div>
      ),
    },
  ]
  const dakCols = [
    {
      key: 'dak',
      header: 'Dispatch ID',
      cell: (d: History['daks'][number]) => (
        <Link className="font-mono text-label text-brand-700 hover:underline" to="/operations/postal-courier/outward">
          {d.dakId}
        </Link>
      ),
    },
    {
      key: 'awb',
      header: 'Consignment no.',
      cell: (d: History['daks'][number]) => (
        <span>
          {d.courierCompany} <span className="font-mono">{d.awb || '—'}</span>
        </span>
      ),
    },
    {
      key: 'sent',
      header: 'Dak sent on / by',
      cell: (d: History['daks'][number]) => (
        <div className="leading-tight">
          <div>{ddmmyyyy(d.dispatchDate)}</div>
          <div className="text-caption text-muted">
            {d.handledBy || d.dispatchedByName}
            {d.handledByCode ? ` (${d.handledByCode})` : ''}
          </div>
        </div>
      ),
    },
    {
      key: 'cheques',
      header: 'Cheques',
      cell: (d: History['daks'][number]) =>
        c.chequeReturns
          .filter((r) => r.dakId === d.dakId)
          .map((r) => r.chequeNumber)
          .join(', '),
    },
    { key: 'st', header: 'Postal status', cell: (d: History['daks'][number]) => <StatusBadge value={d.deliveryStatus} /> },
    {
      key: 'recv',
      header: 'Received by FR',
      cell: (d: History['daks'][number]) =>
        d.deliveredAt ? (
          ddmmyyyy(new Date(new Date(d.deliveredAt).getTime() + 330 * 60_000).toISOString())
        ) : d.returnReason ? (
          <span className="text-danger-700">{d.returnReason}</span>
        ) : (
          '—'
        ),
    },
  ]

  return (
    <div data-crisp-page className={`flex flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title={`${c.closureId} · ${c.atmId || c.siteId}`}
        breadcrumbs={[{ label: 'Projects', to: '/section/projects' }, { label: 'Site Closure & FNF', to: BASE }, { label: c.closureId }]}
        meta={
          <StatusBadge
            value={c.status}
            label={
              <>
                {c.status}
                {awaiting ? ' · awaiting final approval' : ''}
              </>
            }
          />
        }
        actions={
          <div className="flex flex-wrap gap-2">
            {editable && (canProject || canFinance) ? (
              <Button
                size="sm"
                icon="shield"
                disabled={s.pending.length > 0}
                title={s.pending.join('; ')}
                onClick={() => setModal('request')}
              >
                Send for final approval
              </Button>
            ) : null}
            {awaiting && isApprover ? (
              <>
                {signoff.hide ? null : (
                  <Button
                    size="sm"
                    variant="success-outline"
                    icon="checkCircle"
                    loading={busy}
                    onClick={() =>
                      act(
                        () => post(`${P}/approval`, { decision: 'Approve' }),
                        'Final Approval given — site permanently Closed',
                        'Approval failed',
                      )
                    }
                  >
                    Approve &amp; close site
                  </Button>
                )}
                <Button size="sm" variant="danger-outline" icon="x" onClick={() => setModal('reject')}>
                  Reject
                </Button>
              </>
            ) : null}
            {editable && canProject && !c.payment && !c.chequeReturns.some((r) => r.status !== 'Dak Returned') ? (
              <Button size="sm" variant="danger-outline" icon="ban" onClick={() => setModal('cancel')}>
                Cancel closure
              </Button>
            ) : null}
          </div>
        }
      />

      {s.pending.length && open ? (
        <Alert tone="warning" title="Before Final Approval">
          {s.pending.join(' · ')}
        </Alert>
      ) : c.status === 'Closed' ? (
        <Alert tone="success" title="Site permanently Closed">
          Final Approval by {c.approval?.decidedByName} on {c.approval?.decidedAt ? fmtDateTime(c.approval.decidedAt) : '—'}
          {c.approval?.remark ? ` — ${c.approval.remark}` : ''}
        </Alert>
      ) : c.status === 'Cancelled' ? (
        <Alert tone="info" title="Closure cancelled">
          {c.cancelReason}
        </Alert>
      ) : null}
      {awaiting ? <ChainSignoffs chain="projects.site-closure.fnf" refId={c.closureId} data={signoff.signoffs} /> : null}
      {c.approval?.status === 'Rejected' && open ? (
        <Alert tone="error" title="Final Approval rejected">
          {c.approval.decidedByName}: {c.approval.remark}
        </Alert>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Closure summary" icon="history" />
          <DetailList
            items={[
              { label: 'Site / ATM', value: `${c.siteId} · ${c.atmId || '—'} (${c.siteType || '—'})` },
              { label: 'Location', value: [c.location, c.district, c.state].filter(Boolean).join(', ') },
              { label: 'Franchise', value: `${c.franchiseName} (${c.frId})` },
              { label: 'Closure date', value: ddmmyyyy(c.closureDate) },
              { label: 'Reason', value: `${c.reason}${c.reasonDetail ? ` — ${c.reasonDetail}` : ''}` },
              { label: 'Initiated by', value: `${c.createdByName} · ${fmtDateTime(c.createdAt)}` },
              { label: 'Lifecycle before closure', value: c.priorLifecycle },
              { label: 'Closed on (final approval)', value: s.closedOn ? fmtDateTime(s.closedOn) : null },
              c.remarks ? { label: 'Remarks', value: c.remarks } : null,
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Settlement at a glance" icon="wallet" />
          <DetailList
            items={[
              { label: 'Cheques received earlier', value: s.chequesReceived },
              {
                label: 'Cheques returned to FR',
                value: `${s.chequesReturned}${s.chequesInTransit ? ` (+${s.chequesInTransit} in transit)` : ''}${c.noChequesReason ? ` — none to return: ${c.noChequesReason}` : ''}`,
              },
              { label: 'Security deposit to return', value: inr(s.sdToReturnPaise) },
              { label: 'Deducted (outstanding + deductions)', value: inr(s.deductedPaise) },
              { label: 'FNF', value: c.fnf ? `${c.fnf.direction} ${inr(Math.abs(c.fnf.netPaise))}` : null },
              { label: 'FNF paid / recovered', value: c.payment ? `${inr(c.payment.amountPaise)} · ${c.payment.mode}` : null },
              { label: 'Payment date / UTR', value: c.payment ? `${ddmmyyyy(c.payment.date)} · ${c.payment.utr || '—'}` : null },
              {
                label: 'All formalities complete',
                value: s.formalitiesComplete ? (
                  <Badge tone="success" dot>
                    Yes
                  </Badge>
                ) : (
                  <Badge tone="warning" dot>
                    No
                  </Badge>
                ),
              },
            ]}
          />
        </Card>
      </div>

      {/* Formalities */}
      <Card>
        <CardHeader title="Closure formalities" icon="listChecks" />
        <ul className="divide-y divide-line">
          {c.checklist.map((i) => (
            <li key={i.key} className="flex flex-wrap items-center gap-3 px-4 py-2 text-body">
              <Icon name={i.done ? 'checkCircle' : 'clock'} size={16} className={i.done ? 'text-success-600' : 'text-subtle'} />
              <span className="min-w-48 flex-1 font-medium">
                {i.label}
                {i.auto ? <span className="ml-1.5 text-caption font-normal text-muted">(automatic)</span> : null}
              </span>
              <span className="text-label text-muted">
                {i.done ? `${i.by ?? ''}${i.at ? ` · ${fmtDateTime(i.at)}` : ''}${i.remark ? ` · ${i.remark}` : ''}` : 'Pending'}
              </span>
              {!i.auto && editable && canProject ? (
                <Button
                  size="sm"
                  variant={i.done ? 'edit-outline' : 'success-outline'}
                  icon={i.done ? 'refresh' : 'check'}
                  loading={busy}
                  onClick={() =>
                    act(
                      () => post(`${P}/checklist`, { key: i.key, done: !i.done }),
                      i.done ? 'Reopened' : 'Marked done',
                      'Checklist update failed',
                    )
                  }
                >
                  {i.done ? 'Reopen' : 'Mark done'}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      {/* Tab 2 data: cheques + linked dak */}
      <Card>
        <CardHeader
          title="Security cheques — return to FR"
          icon="send"
          description="Fetched from Legal › Cheque Records for this site and franchise. Returning creates one linked outward dak in Postal; its status updates this record automatically."
          action={
            editable && canProject ? (
              <div className="flex gap-2">
                {!c.chequeReturns.length && !c.noChequesReason ? (
                  <Button size="sm" variant="secondary" icon="x" onClick={() => setModal('noCheques')}>
                    No cheque to return
                  </Button>
                ) : null}
                <Button size="sm" icon="send" disabled={!picked.size} onClick={() => setModal('return')}>
                  Return selected ({picked.size})
                </Button>
              </div>
            ) : null
          }
        />
        {cheques.error ? (
          <ErrorState message={cheques.error} onRetry={cheques.reload} />
        ) : (
          <DataTable
            columns={chequeCols}
            rows={cheques.data?.items ?? []}
            rowKey={(r: ChequeRow) => `${r.chequeRecordId}#${r.sn}`}
            loading={cheques.loading && !cheques.data}
            empty={<p className="px-4 py-6 text-center text-body text-muted">No cheque records for this site / franchise.</p>}
            minWidth={760}
          />
        )}
        {h.data.daks.length ? (
          <div className="border-t border-line">
            <p className="px-4 pt-3 text-xs font-semibold text-ink-soft">Postal dispatch (linked)</p>
            <DataTable columns={dakCols} rows={h.data.daks} rowKey={(d: History['daks'][number]) => d.dakId} minWidth={820} />
          </div>
        ) : null}
      </Card>

      {/* Tab 3 data: FNF */}
      <Card>
        <CardHeader
          title="Full & final settlement"
          icon="wallet"
          description="Net = Security Deposit − Outstanding − Deductions. Positive is paid to the FR; negative is recovered from the FR."
          action={
            editable && canFinance ? (
              <div className="flex gap-2">
                {!c.payment ? (
                  <Button size="sm" variant={c.fnf ? 'edit-outline' : 'primary'} icon="edit" onClick={() => setModal('fnf')}>
                    {c.fnf ? 'Recalculate' : 'Calculate FNF'}
                  </Button>
                ) : null}
                {c.fnf && !c.payment ? (
                  <Button size="sm" icon="banknote" onClick={() => setModal('payment')}>
                    Record payment
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        />
        {c.fnf ? (
          <div className="grid gap-3 p-4 lg:grid-cols-2">
            <table className="w-full text-body">
              <tbody className="[&>tr>td]:py-1">
                <tr>
                  <td className="text-muted">Security deposit received</td>
                  <td className="text-right">{inr(c.fnf.sdReceivedPaise)}</td>
                </tr>
                <tr>
                  <td className="text-muted">Less: already refunded</td>
                  <td className="text-right">{inr(c.fnf.sdRefundedPaise)}</td>
                </tr>
                <tr className="font-semibold">
                  <td>Security deposit held</td>
                  <td className="text-right">{inr(c.fnf.sdNetPaise)}</td>
                </tr>
                {c.fnf.outstanding.map((l) => (
                  <tr key={l.lineId}>
                    <td className="text-muted">
                      Less: {l.head}
                      {l.ref ? ` (${l.ref})` : ''}
                      {l.source === 'System' ? ' · auto' : ''}
                    </td>
                    <td className="text-right text-danger-700">−{inr(l.amountPaise)}</td>
                  </tr>
                ))}
                {c.fnf.deductions.map((l) => (
                  <tr key={l.lineId}>
                    <td className="text-muted">
                      Less: {l.head} — {l.remark}
                    </td>
                    <td className="text-right text-danger-700">−{inr(l.amountPaise)}</td>
                  </tr>
                ))}
                <tr className="border-t border-line text-body font-bold">
                  <td className="pt-2">{c.fnf.direction}</td>
                  <td className="pt-2 text-right">{inr(Math.abs(c.fnf.netPaise))}</td>
                </tr>
              </tbody>
            </table>
            <DetailList
              items={[
                { label: 'Calculated by', value: `${c.fnf.calculatedByName} · ${fmtDateTime(c.fnf.calculatedAt)} (v${c.fnf.version})` },
                { label: 'SD records', value: c.fnf.sdRecords.join(', ') || '—' },
                c.fnf.remark ? { label: 'Remark', value: c.fnf.remark } : null,
                {
                  label: 'Payment',
                  value: c.payment ? `${inr(c.payment.amountPaise)} · ${c.payment.mode} · ${ddmmyyyy(c.payment.date)}` : 'Not recorded',
                },
                c.payment ? { label: 'UTR', value: <span className="font-mono">{c.payment.utr || '—'}</span> } : null,
                c.payment?.proof
                  ? {
                      label: 'Payment proof',
                      value: (
                        <button className="text-brand-700 hover:underline" onClick={() => openFile(c.payment!.proof!.fileId)}>
                          {c.payment.proof.name}
                        </button>
                      ),
                    }
                  : null,
                c.payment ? { label: 'Recorded by', value: `${c.payment.byName} · ${fmtDateTime(c.payment.at)}` } : null,
              ]}
            />
          </div>
        ) : (
          <p className="px-4 py-6 text-center text-body text-muted">FNF not calculated yet.</p>
        )}
      </Card>

      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Timeline" icon="clock" />
          <Timeline
            className="px-4 py-3"
            oldestFirst
            items={(c.timeline ?? []).map((e) => ({ at: e.at, by: e.by, text: e.action, detail: e.note }))}
          />
        </Card>
        <Card>
          <CardHeader title="Audit history" icon="history" />
          <Timeline
            className="max-h-96 overflow-auto px-4 py-3"
            oldestFirst
            items={h.data.audit.map((e) => ({
              at: e.at,
              by: e.actor ? `${e.actor.name} (${e.actor.role})` : null,
              text: e.action,
              detail: e.detail,
            }))}
          />
        </Card>
      </div>

      {modal === 'return' ? (
        <ReturnModal
          count={picked.size}
          busy={busy}
          onClose={() => setModal('')}
          onSubmit={(b) =>
            act(
              () =>
                post(`${P}/return-cheques`, {
                  ...b,
                  cheques: [...picked].map((k) => ({ chequeRecordId: k.split('#')[0], sn: Number(k.split('#')[1]) })),
                }),
              'Cheques sent — outward dak created in Postal',
              'Cheque return failed',
            ).then((ok) => ok && setPicked(new Set()))
          }
        />
      ) : null}
      {modal === 'noCheques' ? (
        <ReasonDialog
          title="No cheque to return"
          label="Why is there no cheque to return?"
          busy={busy}
          onClose={() => setModal('')}
          onConfirm={(reason) => act(() => post(`${P}/no-cheques`, { reason }), 'Cheque stage closed', 'Update failed')}
          confirmLabel="Save"
          maxLength={300}
          minLength={3}
        />
      ) : null}
      {modal === 'cancel' ? (
        <ReasonDialog
          title="Cancel closure"
          label="Reason"
          busy={busy}
          onClose={() => setModal('')}
          onConfirm={(reason) => act(() => post(`${P}/cancel`, { reason }), 'Closure cancelled', 'Cancel failed')}
          confirmLabel="Save"
          maxLength={300}
          minLength={3}
        />
      ) : null}
      {modal === 'request' ? (
        <ReasonDialog
          title="Send for Final Approval"
          label="Note for the approver (optional)"
          required={false}
          busy={busy}
          onClose={() => setModal('')}
          onConfirm={(note) =>
            act(() => post(`${P}/request-approval`, { note: note || undefined }), 'Sent for Final Approval', 'Request failed')
          }
          confirmLabel="Save"
          maxLength={300}
        />
      ) : null}
      {modal === 'reject' ? (
        <ReasonDialog
          title="Reject Final Approval"
          label="Reason"
          busy={busy}
          onClose={() => setModal('')}
          onConfirm={(remark) => act(() => post(`${P}/approval`, { decision: 'Reject', remark }), 'Rejected', 'Reject failed')}
          confirmLabel="Save"
          maxLength={300}
          minLength={3}
        />
      ) : null}
      {modal === 'fnf' ? (
        <FnfModal
          closureId={c.closureId}
          meta={meta.data}
          current={c}
          busy={busy}
          onClose={() => setModal('')}
          onSubmit={(b) => act(() => post(`${P}/fnf`, b), 'FNF calculated', 'FNF calculation failed')}
        />
      ) : null}
      {modal === 'payment' && c.fnf ? (
        <PaymentModal
          closure={c}
          meta={meta.data}
          busy={busy}
          onClose={() => setModal('')}
          onSubmit={(b) => act(() => post(`${P}/payment`, b), 'FNF payment recorded', 'Payment failed')}
        />
      ) : null}
    </div>
  )
}

type ReturnBody = { dispatchDate: string; courierCompany: string; awb: string; handledBy: string; chargesPaise: number; remarks: string }
function ReturnModal({
  count,
  busy,
  onClose,
  onSubmit,
}: {
  count: number
  busy: boolean
  onClose: () => void
  onSubmit: (b: ReturnBody) => void
}) {
  const couriers = useApi(() => get<{ courierCompanies: string[] }>('/courier/meta'), [], { live: false })
  const [f, setF] = useState({ dispatchDate: todayIso(), courierCompany: '', awb: '', handledBy: '', charges: '', remarks: '' })
  const byHand = ['Hand Delivery', 'By Hand'].includes(f.courierCompany)
  const ok = f.dispatchDate && f.courierCompany.trim().length >= 2 && (byHand || f.awb.trim())
  return (
    <Modal
      size="lg"
      title={`Return ${count} cheque(s) to the FR`}
      description="Creates ONE outward dak in Postal & Courier (recipient: franchise; purpose: Cheque return – site closure). Its dispatch ID and tracking no. stay linked to each cheque."
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon="send"
            loading={busy}
            disabled={!ok}
            onClick={() =>
              onSubmit({
                dispatchDate: f.dispatchDate,
                courierCompany: f.courierCompany.trim(),
                awb: f.awb.trim(),
                handledBy: f.handledBy.trim(),
                chargesPaise: Number.isFinite(toPaise(f.charges)) ? toPaise(f.charges) : 0,
                remarks: f.remarks.trim(),
              })
            }
          >
            Create dak &amp; send
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Dispatch date" required>
          <Input
            type="date"
            value={f.dispatchDate}
            max={todayIso()}
            onChange={onSelect((dispatchDate) => setF((x) => ({ ...x, dispatchDate })))}
          />
        </Field>
        <Field label="Courier / postal service" required>
          <Input
            list="closure-couriers"
            value={f.courierCompany}
            onChange={onSelect((courierCompany) => setF((x) => ({ ...x, courierCompany })))}
          />
          <datalist id="closure-couriers">
            {(couriers.data?.courierCompanies ?? []).map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </Field>
        <Field label="Tracking / consignment no." required={!byHand}>
          <Input value={f.awb} maxLength={40} onChange={onSelect((awb) => setF((x) => ({ ...x, awb })))} />
        </Field>
        <Field label="Sent by (employee)" hint="Employee code is filled from the Employee master">
          <Input value={f.handledBy} maxLength={80} onChange={onSelect((handledBy) => setF((x) => ({ ...x, handledBy })))} />
        </Field>
        <Field label="Postal charges (₹)" hint="Paid by the company">
          <Input inputMode="decimal" value={f.charges} onChange={onSelect((charges) => setF((x) => ({ ...x, charges })))} />
        </Field>
        <Field label="Remarks">
          <Input value={f.remarks} maxLength={500} onChange={onSelect((remarks) => setF((x) => ({ ...x, remarks })))} />
        </Field>
      </div>
    </Modal>
  )
}

type Line = { head: string; amount: string; ref: string; remark: string }
function FnfModal({
  closureId,
  meta,
  current,
  busy,
  onClose,
  onSubmit,
}: {
  closureId: string
  meta: Meta | null
  current: Closure
  busy: boolean
  onClose: () => void
  onSubmit: (b: unknown) => void
}) {
  const pv = useApi(() => get<FnfPreview>(`/site-closures/${encodeURIComponent(closureId)}/fnf`), [closureId], { live: false })
  const fromSaved = (src: 'outstanding' | 'deductions'): Line[] =>
    (current.fnf?.[src] ?? [])
      .filter((l) => l.source === 'Manual')
      .map((l) => ({ head: l.head, amount: String(l.amountPaise / 100), ref: l.ref ?? '', remark: l.remark ?? '' }))
  const [out, setOut] = useState<Line[]>(fromSaved('outstanding'))
  const [ded, setDed] = useState<Line[]>(fromSaved('deductions'))
  const [remark, setRemark] = useState(current.fnf?.remark ?? '')
  // heads = admin-editable masters; heads already on the saved calculation stay selectable when deactivated
  const outHeads = useMasterOptions('fnfOutstandingHeads', {
    current: fromSaved('outstanding').map((l) => l.head),
    fallback: meta?.outstandingHeads ?? [],
  }).options
  const dedHeads = useMasterOptions('fnfDeductionHeads', {
    current: fromSaved('deductions').map((l) => l.head),
    fallback: meta?.deductionHeads ?? [],
  }).options
  const sum = (ls: Line[]) => ls.reduce((a, l) => a + (Number.isFinite(toPaise(l.amount)) ? toPaise(l.amount) : 0), 0)
  const sysOut = (pv.data?.outstanding ?? []).reduce((a, l) => a + l.amountPaise, 0)
  const net = (pv.data?.sd.netPaise ?? 0) - sysOut - sum(out) - sum(ded)
  const valid = useMemo(
    () => [...out, ...ded].every((l) => l.head && toPaise(l.amount) > 0) && ded.every((l) => l.remark.trim()),
    [out, ded],
  )
  const editor = (label: string, heads: SelectOption[], ls: Line[], set: (f: (x: Line[]) => Line[]) => void, needReason: boolean) => (
    <div className="grid gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-ink-soft">{label}</span>
        <Button
          size="sm"
          variant="secondary"
          icon="plus"
          onClick={() => set((x) => [...x, { head: heads.find((h) => !h.inactive)?.value ?? '', amount: '', ref: '', remark: '' }])}
        >
          Add line
        </Button>
      </div>
      {ls.map((l, i) => (
        <div key={i} className="grid grid-cols-[1.2fr_0.8fr_0.8fr_1.4fr_auto] gap-1.5">
          <Select
            value={l.head}
            onChange={onSelect((head) => set((x) => x.map((y, j) => (j === i ? { ...y, head } : y))))}
            aria-label="Head"
          >
            {heads.map((hd) => (
              <option key={hd.value} value={hd.value} disabled={hd.inactive && hd.value !== l.head}>
                {hd.label}
              </option>
            ))}
          </Select>
          <Input
            inputMode="decimal"
            placeholder="₹"
            value={l.amount}
            onChange={onSelect((amount) => set((x) => x.map((y, j) => (j === i ? { ...y, amount } : y))))}
            aria-label="Amount"
          />
          <Input
            placeholder="Ref"
            value={l.ref}
            maxLength={60}
            onChange={onSelect((ref) => set((x) => x.map((y, j) => (j === i ? { ...y, ref } : y))))}
            aria-label="Reference"
          />
          <Input
            placeholder={needReason ? 'Reason (required)' : 'Remark'}
            value={l.remark}
            maxLength={300}
            onChange={onSelect((rm) => set((x) => x.map((y, j) => (j === i ? { ...y, remark: rm } : y))))}
            aria-label="Remark"
          />
          <Button
            size="sm"
            variant="danger-outline"
            icon="trash"
            aria-label="Remove line"
            onClick={() => set((x) => x.filter((_, j) => j !== i))}
          />
        </div>
      ))}
    </div>
  )
  const lines = (ls: Line[]) =>
    ls.map((l) => ({ head: l.head, amountPaise: toPaise(l.amount), ref: l.ref.trim() || undefined, remark: l.remark.trim() || undefined }))
  return (
    <Modal
      title="FNF calculation"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!valid || !pv.data}
            onClick={() => onSubmit({ outstanding: lines(out), deductions: lines(ded), remark: remark.trim() || undefined })}
          >
            Save calculation
          </Button>
        </>
      }
    >
      {pv.error ? (
        <ErrorState message={pv.error} onRetry={pv.reload} />
      ) : !pv.data ? (
        <Loading />
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-1 rounded-lg bg-sunken p-3 text-body">
            <div className="flex justify-between">
              <span>Security deposit held ({pv.data.sd.records.join(', ') || 'no approved deposit'})</span>
              <b>{inr(pv.data.sd.netPaise)}</b>
            </div>
            {pv.data.outstanding.map((l) => (
              <div key={l.ref} className="flex justify-between text-muted">
                <span>
                  {l.head} ({l.ref}) · auto
                </span>
                <span>−{inr(l.amountPaise)}</span>
              </div>
            ))}
          </div>
          {editor('Other outstanding (CLF / indent / payout recovery…)', outHeads, out, setOut, false)}
          {editor('Deductions (penalties, damages…)', dedHeads, ded, setDed, true)}
          <Field label="Remark">
            <Input value={remark} maxLength={500} onChange={onSelect(setRemark)} />
          </Field>
          <div
            className={`rounded-lg p-3 text-body font-bold ${net < 0 ? 'bg-danger-50 text-danger-700' : 'bg-success-50 text-success-700'}`}
          >
            {net > 0 ? 'Payable to FR' : net < 0 ? 'Recoverable from FR' : 'Nil'}: {inr(Math.abs(net))}
          </div>
        </div>
      )}
    </Modal>
  )
}

function PaymentModal({
  closure,
  meta,
  busy,
  onClose,
  onSubmit,
}: {
  closure: Closure
  meta: Meta | null
  busy: boolean
  onClose: () => void
  onSubmit: (b: unknown) => void
}) {
  const fnf = closure.fnf!
  const nil = fnf.direction === 'Nil'
  const [f, setF] = useState({ date: todayIso(), mode: nil ? 'Nil' : 'NEFT', utr: '', remark: '' })
  const [proof, setProof] = useState<{ fileId: string; name: string } | null>(null)
  const [uploading, setUploading] = useState(false)
  const needUtr = (meta?.utrModes ?? []).includes(f.mode)
  const ok = f.date && (nil || ((!needUtr || f.utr.trim().length >= 6) && proof))
  return (
    <Modal
      size="lg"
      title={fnf.direction === 'Recoverable from FR' ? 'Record FNF recovery' : 'Record FNF payment'}
      description={`${fnf.direction}: ${inr(Math.abs(fnf.netPaise))}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" onClick={onClose}>
            Cancel
          </Button>
          <Button
            icon="check"
            loading={busy}
            disabled={!ok || uploading}
            onClick={() =>
              onSubmit({
                date: f.date,
                amountPaise: Math.abs(fnf.netPaise),
                mode: f.mode,
                utr: f.utr.trim() || undefined,
                proofFileId: proof?.fileId,
                remark: f.remark.trim() || undefined,
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payment date" required>
          <Input
            type="date"
            value={f.date}
            min={closure.closureDate}
            max={todayIso()}
            onChange={onSelect((date) => setF((x) => ({ ...x, date })))}
          />
        </Field>
        <Field label="Amount">
          <Input value={inr(Math.abs(fnf.netPaise))} disabled />
        </Field>
        <Field label="Payment mode" required>
          <Select value={f.mode} disabled={nil} onChange={onSelect((mode) => setF((x) => ({ ...x, mode })))}>
            {(meta?.paymentModes ?? [])
              .filter((m) => (nil ? m === 'Nil' : m !== 'Nil'))
              .map((m) => (
                <option key={m}>{m}</option>
              ))}
          </Select>
        </Field>
        <Field label="UTR / reference" required={needUtr && !nil}>
          <Input
            value={f.utr}
            maxLength={22}
            disabled={nil}
            onChange={onSelect((utr) => setF((x) => ({ ...x, utr: utr.toUpperCase() })))}
          />
        </Field>
        <Field label="Payment proof" required={!nil} className="sm:col-span-2">
          {proof ? (
            <FileRow name={proof.name} onRemove={() => setProof(null)} />
          ) : (
            <FileDrop
              accept=".pdf,image/*"
              disabled={nil}
              busy={uploading}
              onFiles={async ([file]) => {
                setUploading(true)
                try {
                  const r = await apiCall(
                    () => uploadFile(file, { entity: 'SiteClosure', ref: closure.closureId, purpose: 'FNF payment proof' }),
                    'Upload failed',
                  )
                  setProof({ fileId: r.fileId, name: r.name })
                } catch {
                  setProof(null)
                } finally {
                  setUploading(false)
                }
              }}
            />
          )}
        </Field>
        <Field label="Remark" className="sm:col-span-2">
          <Input value={f.remark} maxLength={500} onChange={onSelect((remark) => setF((x) => ({ ...x, remark })))} />
        </Field>
      </div>
    </Modal>
  )
}
