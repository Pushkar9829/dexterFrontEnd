import { accessCanChain } from '@/lib/access'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { apiEnabled, get, patch, post } from '@/lib/api'
import { can, useRole } from '@/lib/rbac'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Alert, Button, Card, CardHeader, DetailList, ErrorState, Field, Input, Loading, PageHeader } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { message, useRights, type ApiFranchise } from './shared'
import { ActivityLog, CheckRow, forgetFranchises, nameFrom, refLabel, useFranchiseLookup, type ApiExit } from './transferShared'
import { Stepper } from '@/ds/Stepper'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Exit request record (/franchise/exits/:id). Same workflow and endpoints as the current screen in API mode:
// checklist → PATCH /exits/:id/checklist (the server moves the request to "Under Review"), approve (Super Admin, checklist
// complete) → POST /exits/:id/approve (the server hands the network over and sets the franchise to Exited at once),
// reject → POST /exits/:id/reject (reason). Every step waits for the server. Without a backend the current screen is shown.

const EXIT_STAGES = ['Exit Requested', 'Checklist & Review', 'Super Admin Approval', 'Exit Executed'] as const
const stageOf = (s: ApiExit['status']) => (s === 'Requested' ? 1 : s === 'Under Review' ? 2 : 3)
const CHECKS: { key: 'settlementCleared' | 'documentsReturned' | 'nocIssued'; label: string }[] = [
  { key: 'settlementCleared', label: 'Settlement cleared' },
  { key: 'documentsReturned', label: 'Documents returned' },
  { key: 'nocIssued', label: 'NOC issued' },
]
type Child = Pick<ApiFranchise, 'frId' | 'name' | 'tier' | 'status'>

export default function ExitRecordPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <ExitRecord />
}

function ExitRecord() {
  const { id = '' } = useParams()
  const exitId = decodeURIComponent(id)
  const toast = useToast()
  const role = useRole()
  const allow = useRights('Franchise')
  const rec = useApi(() => get<ApiExit>(`/exits/${encodeURIComponent(exitId)}`), [exitId])
  const e = rec.data && rec.data.exitId === exitId ? rec.data : null
  const frId = e?.frId ?? ''
  const party = useApi(
    () => (frId ? get<ApiFranchise>(`/franchises/${encodeURIComponent(frId)}`).catch(() => null) : Promise.resolve(null)),
    [frId, e?.status],
  )
  const kidsApi = useApi(
    () =>
      frId && e?.status !== 'Exited'
        ? get<{ items: Child[] }>(`/franchises/${encodeURIComponent(frId)}/children`).then((r) =>
            r.items.filter((k) => k.status !== 'Exited'),
          )
        : Promise.resolve([] as Child[]),
    [frId, e?.status],
  )
  const names = useFranchiseLookup(e ? [e.frId, ...(e.result?.remapped ?? [])] : [])
  const [busy, setBusy] = useState<string | null>(null)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [approveRemark, setApproveRemark] = useState('')
  const [err, setErr] = useState('')

  if (rec.error && !e)
    return (
      <div>
        <PageHeader title={exitId} breadcrumbs={[{ label: 'Franchise exits', to: '/franchise/exits' }]} />
        <ErrorState title="Exit request not found or could not be loaded" message={rec.error} onRetry={rec.reload} />
        <p className="mt-3 text-center text-body">
          <Link to="/franchise/exits" className="text-brand-700 hover:underline">
            Back to Franchise exits
          </Link>
        </p>
      </div>
    )
  if (!e) return <Loading />

  const isSuper = accessCanChain('franchise.exits.request', 'Approve', role === 'Super Admin', role) // final approval of exits (§25)
  const open = e.status === 'Requested' || e.status === 'Under Review'
  const node = party.data
  const kids = kidsApi.data ?? []
  const checklistDone = e.settlementCleared && e.documentsReturned && e.nocIssued
  const handoverMissing = kids.length > 0 && !e.networkTo
  const partyName = node?.name ?? nameFrom(names, e.frId)
  const rejectReason = [...(e.log ?? [])]
    .reverse()
    .find((l) => l.text?.startsWith('Rejected'))
    ?.text.replace(/^Rejected:?\s*/, '')

  const run = async (key: string, call: () => Promise<ApiExit>, ok: string) => {
    setBusy(key)
    setErr('')
    try {
      const next = await call()
      if (next?.exitId) rec.setData(next)
      else rec.reload()
      toast.success(ok)
      return true
    } catch (x) {
      toast.error('The server rejected the step', message(x))
      rec.reload()
      return false
    } finally {
      setBusy(null)
    }
  }
  const toggle = (k: (typeof CHECKS)[number]['key'], v: boolean) => {
    const label = CHECKS.find((c) => c.key === k)?.label ?? k
    void run(
      k,
      () => patch<ApiExit>(`/exits/${encodeURIComponent(e.exitId)}/checklist`, { [k]: v }),
      `${label} ${v ? 'marked done' : 'unmarked'}`,
    )
  }
  const approve = () => {
    if (!isSuper) return
    if (!checklistDone) return setErr('The exit checklist is not complete')
    if (handoverMissing) return setErr('This party has an active network but no hand-over target')
    const remark = approveRemark.trim().length >= 3 ? approveRemark.trim() : 'Approved by Super Admin'
    void run(
      'approve',
      () => post<ApiExit>(`/exits/${encodeURIComponent(e.exitId)}/approve`, { remark }),
      'Exit approved — franchise exited',
    ).then((ok) => {
      if (!ok) return
      setApproveRemark('')
      forgetFranchises([e.frId, ...kids.map((k) => k.frId)])
    })
  }

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={e.exitId}
        breadcrumbs={[{ label: 'Franchise exits', to: '/franchise/exits' }]}
        meta={<StatusBadge value={e.status} />}
      />
      <Card className="mb-4">
        <CardHeader
          title="Workflow"
          icon="listChecks"
          description={e.status === 'Exited' && e.decidedAt ? `Exited on ${fmtDateTime(e.decidedAt)}` : undefined}
        />
        <Stepper
          steps={EXIT_STAGES}
          current={stageOf(e.status)}
          done={e.status === 'Exited'}
          failedAt={e.status === 'Rejected' ? 2 : undefined}
        />
      </Card>

      {e.status === 'Rejected' ? (
        <Alert tone="error" className="mb-4">
          Rejected{e.approvedBy ? ` by ${e.approvedBy}` : ''}
          {e.decidedAt ? ` on ${fmtDateTime(e.decidedAt)}` : ''} — {rejectReason || 'no reason recorded'}
        </Alert>
      ) : null}

      <div className="mb-4 grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Exit details" icon="fileText" />
          <DetailList
            items={[
              {
                label: 'Party',
                value: (
                  <Link to={`/franchise/master-data/${encodeURIComponent(e.frId)}`} className="text-brand-700 hover:underline">
                    {partyName} ({[node?.code, e.frId].filter(Boolean).join(' · ')})
                  </Link>
                ),
              },
              { label: 'Tier', value: e.tier },
              { label: 'Node status', value: node?.status ?? '—' },
              { label: 'Current parent', value: node?.parent ? `${node.parent.name || node.parent.id} (${node.parent.kind})` : '—' },
              { label: 'Reason', value: e.reason },
              { label: 'Effective date', value: e.effectiveDate ? fmtDate(e.effectiveDate) : '—' },
              {
                label: 'Requested by',
                value: `${e.requestedBy ?? e.log?.[0]?.by ?? '—'}${e.requestedOn ? ` · ${fmtDate(e.requestedOn)}` : ''}`,
              },
              {
                label: 'Approved by',
                value: e.status !== 'Rejected' && e.approvedBy ? `${e.approvedBy}${e.decidedAt ? ` · ${fmtDate(e.decidedAt)}` : ''}` : '—',
              },
              { label: 'Remark', value: e.remark || '—' },
            ]}
          />
        </Card>
        <div className="space-y-4">
          <Card>
            <CardHeader title="Exit checklist" description="All three items are required before approval." icon="checkCircle" />
            <div className="grid gap-2 px-4 py-3">
              {CHECKS.map((c) => (
                <CheckRow
                  key={c.key}
                  label={busy === c.key ? `${c.label} (saving…)` : c.label}
                  checked={e[c.key]}
                  disabled={!open || !!busy || !allow('Edit')}
                  onChange={(v) => toggle(c.key, v)}
                />
              ))}
              {open && !allow('Edit') ? (
                <p className="text-label text-warning-700">Updating the checklist needs Franchise › Edit.</p>
              ) : null}
            </div>
          </Card>
          <Card>
            <CardHeader title="Network hand-over" description="Goes to another SMF / MF, a Team Leader or the Company." icon="layers" />
            {e.status === 'Exited' ? (
              e.result?.remapped?.length ? (
                <ul className="space-y-1 px-4 py-3 text-body">
                  {e.result.remapped.map((m) => (
                    <li key={m}>
                      <Link to={`/franchise/master-data/${encodeURIComponent(m)}`} className="text-brand-700 hover:underline">
                        {nameFrom(names, m)} ({m})
                      </Link>
                      : {partyName} → <b>{refLabel(e.networkTo)}</b>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-4 py-3 text-body text-muted">No network was attached to this party at exit.</p>
              )
            ) : (
              <>
                <DetailList
                  items={[
                    {
                      label: 'Active network',
                      value:
                        kidsApi.loading && !kidsApi.data
                          ? 'Loading…'
                          : kids.length
                            ? `${kids.length} node(s): ${kids
                                .slice(0, 6)
                                .map((k) => k.name)
                                .join(', ')}${kids.length > 6 ? '…' : ''}`
                            : 'None',
                    },
                    {
                      label: 'Hand-over target',
                      value: e.networkTo ? (
                        `${refLabel(e.networkTo)} · ${e.networkTo.kind}`
                      ) : kids.length ? (
                        <span className="text-danger-600">Not set (mandatory)</span>
                      ) : (
                        'Not required'
                      ),
                    },
                  ]}
                />
                {open && kids.length > 0 ? (
                  <p className="px-4 pb-3 text-label text-muted">
                    The server keeps the hand-over target given when the exit was raised. To hand the network to someone else, reject this
                    request and raise a new exit with the right target.
                  </p>
                ) : null}
              </>
            )}
          </Card>
        </div>
      </div>

      {open || e.status === 'Approved' ? (
        <Card className="mb-4">
          <CardHeader
            title={
              e.status === 'Requested'
                ? 'Next step: complete the checklist'
                : e.status === 'Under Review'
                  ? 'Next step: Super Admin approval'
                  : 'Approved'
            }
            icon="arrowRight"
            action={
              open && accessCanChain('franchise.exits.request', 'Reject', () => can('Reject', role), role) ? (
                <Button size="sm" variant="danger-outline" icon="x" disabled={!!busy} onClick={() => setRejectOpen(true)}>
                  Reject
                </Button>
              ) : null
            }
          />
          <div className="space-y-3 px-4 py-3">
            {e.status === 'Requested' ? (
              <p className="text-body text-ink-soft">
                The request goes to review with the first checklist update; it can be approved once all three items are done.
              </p>
            ) : null}
            {e.status === 'Under Review' ? (
              <>
                <Field label="Approval remark" hint={'Recorded with the approval ("Approved by Super Admin" when left empty).'}>
                  <Input
                    value={approveRemark}
                    maxLength={500}
                    disabled={!isSuper}
                    onChange={(x: React.ChangeEvent<HTMLInputElement>) => setApproveRemark(x.target.value)}
                  />
                </Field>
                <p className="text-body text-ink-soft">
                  Approving sets {partyName} to <b>Exited</b>
                  {kids.length && e.networkTo ? (
                    <>
                      {' '}
                      and hands {kids.length} node(s) over to <b>{e.networkTo.name || e.networkTo.id}</b>
                    </>
                  ) : null}
                  . Old mappings stay in history.
                </p>
                <Button
                  icon="checkCircle"
                  loading={busy === 'approve'}
                  disabled={!isSuper || !checklistDone || handoverMissing || !!busy}
                  onClick={approve}
                >
                  Approve exit
                </Button>
                {!isSuper ? (
                  <p className="text-label text-warning-700">
                    Admin can request an exit; only Super Admin can approve it (§25). You are signed in as {role}.
                  </p>
                ) : null}
                {isSuper && (!checklistDone || handoverMissing) ? (
                  <p className="text-label text-warning-700">
                    Complete the checklist{handoverMissing ? ' and set the hand-over target' : ''} to approve.
                  </p>
                ) : null}
              </>
            ) : null}
            {e.status === 'Approved' ? (
              <p className="text-body text-ink-soft">Approved by {e.approvedBy ?? '—'}. The server executes the exit with the approval.</p>
            ) : null}
            {err ? <p className="text-label text-danger-600">{err}</p> : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardHeader title="Activity log" icon="history" />
        <ActivityLog log={e.log} />
      </Card>

      {rejectOpen ? (
        <ReasonDialog
          title="Reject exit request"
          description="The reason is recorded in the activity log and audit trail."
          confirmLabel="Reject"
          tone="danger"
          label="Rejection reason"
          minLength={3}
          maxLength={500}
          busy={busy === 'reject'}
          onClose={() => setRejectOpen(false)}
          onConfirm={async (text) => {
            const ok = await run(
              'reject',
              () => post<ApiExit>(`/exits/${encodeURIComponent(e.exitId)}/reject`, { remark: text }),
              'Exit request rejected',
            )
            if (ok) setRejectOpen(false)
          }}
        />
      ) : null}
    </div>
  )
}
