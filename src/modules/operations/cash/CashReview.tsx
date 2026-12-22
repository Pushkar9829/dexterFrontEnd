// UAT 16.12.2026 — review page of a CBR / cash loading entry (CashForm ?edit=<id>&step=review), opened by Save.
// Read-only summary of everything saved: ATM & franchise box (incl. the Axis Indent / WLA Account fields), the full
// cash grid with totals, remarks and documents (view). "Back to edit" returns to the form; "Submit for approval":
//   · franchise-submitted record (Pending Verification) → CRM verification → Pending Approval;
//   · CRM-entered record (Draft / Returned) → Pending Approval directly (the approver must be another user).
// Roles without the CRM check right keep the old submit with the bilingual acknowledgement (→ CRM verification).
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useAccess } from '@/lib/access'
import { ACK_VERSION, isOwnRecord } from '@/data/workflow'
import { canCreateRole, canVerifyRole } from '@/data/cbr'
import { apiEnabled } from '@/data/opsApi'
import { getFranchise } from '@/data/franchises'
import { openFile } from '@/modules/finance/lib'
import { CRISP_SCOPE, Alert, Button, Card, DetailList, EmptyState, Field, Loading, Modal, PageHeader, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { AckBlock, MiniTable, StatusPill, day, fmtSize, inr, onSelect } from '../shared'
import type { Register } from './kinds'
import { BOX_TYPES, rowTotalOrNull, timeLabelOf, useCashExtras } from './extras'
import { CashDetailsTable } from './CashDetailsTable'
import { Panel } from '@/ds/Panel'

export default function CashReview({ reg, id }: { reg: Register; id: string }) {
  const { master } = reg
  const m = master.meta
  const isCl = reg.kind === 'Cash Loading'
  const list = master.store.use()
  const load = master.loader.use()
  const x = useCashExtras(reg.kind)[id]
  const role = useRole()
  const { canChain } = useAccess()
  const navigate = useNavigate()
  const toast = useToast()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [ackOpen, setAckOpen] = useState(false)
  const [remark, setRemark] = useState('')
  const [busy, setBusy] = useState(false)
  const rec = list.find((r) => r.id === id)
  const crumbs = [{ label: 'Operations', to: '/operations' }, ...reg.crumbs]
  const editPath = `${reg.formPath}?edit=${encodeURIComponent(id)}`

  if (!rec && load.loading) return <Loading label={`Loading ${id}…`} />
  if (!rec)
    return (
      <>
        <PageHeader title={`Review ${id}`} breadcrumbs={crumbs} />
        <Card className="p-6">
          <EmptyState
            icon="search"
            title="Record not found"
            description={`${id} is not in the ${m.master}.`}
            action={
              <Button icon="arrowLeft" variant="secondary" size="sm" onClick={() => navigate(reg.listPath)}>
                Back to the register
              </Button>
            }
          />
        </Card>
      </>
    )

  const own = isOwnRecord(rec.trail)
  const checker = canVerifyRole(role)
  const draftLike = rec.status === 'Draft' || rec.status === 'Returned for Correction'
  const frDraft = rec.status === 'Draft' && rec.channel === 'Franchise App'
  // CRM path: own Draft / Returned → Pending Approval; someone else's Pending Verification → verify
  // RBAC phase 6: verify / submit for approval = chain step Verify (legacy / shadow → today's rule)
  const chain = reg.kind === 'CBR' ? 'ops.cbr.record' : 'ops.cash-loading.record'
  const chainChecker = canChain(chain, 'Verify', checker)
  const canFinal = chainChecker && ((draftLike && !frDraft) || (rec.status === 'Pending Verification' && !own && !rec.locked))
  // other creators: the old submit with acknowledgement → CRM verification
  const canAckSubmit = !chainChecker && canChain(chain, 'Submit', canCreateRole(role)) && draftLike
  const canEdit = draftLike || (rec.status === 'Pending Verification' && checker && !own && !rec.locked)

  const boxType = x?.boxType ?? 'Axis Indent'
  const isWla = boxType === 'WLA Account'
  const blocking = [
    !(rec.amount > 0) ? `${m.amountLabel} must be more than ₹0.` : null,
    !rec.documents.length ? 'Attach at least one supporting document (counter slip or proof).' : null,
  ].filter((v): v is string => !!v)
  const money = (v: number | null | undefined) => (v == null ? null : inr(v))

  const finalSubmit = async () => {
    setBusy(true)
    const res = await master.submitForApprovalAsync(rec.id, remark.trim() || undefined)
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    setConfirmOpen(false)
    toast.success(`${rec.id} submitted for approval. After approval it is locked.`)
    navigate(`${reg.listPath}?record=${rec.id}`)
  }
  const ackSubmit = async (lang: 'Hindi' | 'English') => {
    setBusy(true)
    const res = await master.submitAsync(rec.id, { lang })
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    setAckOpen(false)
    toast.success(`${rec.id} submitted. It now waits for CRM verification.`)
    navigate(`${reg.listPath}?record=${rec.id}`)
  }

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title={`Review ${rec.id}`}
        breadcrumbs={crumbs}
        meta={
          <>
            <StatusPill status={rec.status} locked={rec.locked} />
            <span className="text-xs text-muted">Check all the data before submitting</span>
          </>
        }
      />

      {blocking.length ? (
        <Alert tone="warning" title="Not ready to submit">
          {blocking.join(' ')} Go back to edit to complete it.
        </Alert>
      ) : null}
      {!canFinal && !canAckSubmit ? (
        <Alert tone="info" title="Read-only">
          {rec.locked
            ? `${rec.id} is approved and locked. Only an Admin can change it through a controlled correction.`
            : frDraft
              ? `${rec.id} is a franchise draft. The franchise submits it with its acknowledgement first.`
              : own && rec.status === 'Pending Verification'
                ? 'You created or submitted this record, so another CRM Executive must check it (maker-checker).'
                : `${rec.id} is ${rec.status.toLowerCase()} and cannot be submitted from here.`}
        </Alert>
      ) : null}

      <Panel flush title="ATM & Franchise Information" description={BOX_TYPES.find((b) => b.value === boxType)?.label}>
        <DetailList
          items={[
            { label: isCl ? 'Loading date' : 'CBR date', value: day(rec.date) },
            { label: timeLabelOf(reg.kind), value: x?.eodTime || null },
            { label: 'CRA / MF Name', value: x?.craName || null },
            { label: 'Franchise Firm Name', value: `${rec.franchiseName} · ${rec.frId}` },
            { label: 'FR Name', value: getFranchise(rec.frId)?.owner || null },
            { label: 'ATM ID', value: rec.atmId },
            { label: 'Site ID', value: rec.siteId },
            { label: 'ATM location', value: rec.atmLocation },
            { label: 'Bank', value: rec.bank },
            { label: 'Last Day TXN Count', value: x?.lastDayTxnCount ?? null },
            { label: 'Last Day TXN Amount (₹)', value: money(x?.lastDayTxnAmount) },
            ...(isWla
              ? [
                  { label: 'Opening Balance (₹)', value: money(x?.boxOpeningBalance) },
                  { label: 'Given Settlement (₹)', value: money(x?.givenSettlement) },
                ]
              : [{ label: 'Issued Indent', value: inr(rec.dailyIndent) }]),
            { label: 'Withdrawal Indent', value: x?.withdrawalIndent || null },
            ...(isWla ? [{ label: 'Closing Balance (₹)', value: money(x?.closingBalance) }] : []),
            { label: 'Loaded Amount (₹)', value: <span className="font-semibold tabular-nums">{inr(rec.amount)}</span> },
            { label: 'Cash in Hand (₹)', value: money(rowTotalOrNull(x?.cashDetails, 'physical')) },
            { label: 'Entry channel', value: rec.channel },
          ]}
        />
      </Panel>

      <Panel flush title="Cash & Transaction Details" description="Note count per type; Total = count × denomination">
        <CashDetailsTable kind={reg.kind} value={x?.cashDetails} />
      </Panel>

      <Panel flush title="Remarks">
        <p className="px-4 py-3 text-body whitespace-pre-line text-ink">{rec.remarks || <span className="text-muted">No remarks.</span>}</p>
      </Panel>

      <Panel flush title="Supporting documents">
        <MiniTable
          heads={['Document', 'Size', '']}
          empty="No documents attached. At least one is needed to submit."
          rows={rec.documents.map((d) => [
            <span key="n" className="font-medium text-ink">
              {d.name}
            </span>,
            fmtSize(d.size),
            <span key="v" className="flex justify-end">
              <Button
                size="sm"
                variant="brand-outline"
                icon="eye"
                disabled={!apiEnabled}
                title={apiEnabled ? 'View the file' : 'Viewing needs the live API'}
                onClick={() => void openFile(d.id).catch((e: Error) => toast.error(e.message))}
              >
                View
              </Button>
            </span>,
          ])}
        />
      </Panel>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="secondary"
          icon="arrowLeft"
          disabled={busy}
          onClick={() => navigate(canEdit ? editPath : `${reg.listPath}?record=${rec.id}`)}
        >
          {canEdit ? 'Back to edit' : 'Back'}
        </Button>
        {canFinal ? (
          <Button icon="send" disabled={busy || blocking.length > 0} onClick={() => setConfirmOpen(true)}>
            Submit for approval
          </Button>
        ) : canAckSubmit ? (
          <Button icon="send" disabled={busy || blocking.length > 0} onClick={() => setAckOpen(true)}>
            {isCl ? 'Submit Cash Loading' : 'Submit CBR'}
          </Button>
        ) : null}
      </div>

      {confirmOpen ? (
        <Modal
          open
          title={`Submit ${rec.id} for approval`}
          description={`${reg.kind} · ATM ${rec.atmId} · ${m.amountLabel} ${inr(rec.amount)}`}
          onClose={() => !busy && setConfirmOpen(false)}
          footer={
            <>
              <Button variant="danger-outline" icon="x" disabled={busy} onClick={() => setConfirmOpen(false)}>
                Cancel
              </Button>
              <Button icon="send" loading={busy} onClick={() => void finalSubmit()}>
                Submit for approval
              </Button>
            </>
          }
        >
          <div className="grid gap-3">
            <p className="text-body text-ink-soft">
              The entry goes to the Admin for approval. After approval it is locked and can no longer be changed by the CRM team.
            </p>
            <Field label="Remark (optional)">
              <Textarea rows={2} value={remark} maxLength={500} onChange={onSelect(setRemark)} />
            </Field>
          </div>
        </Modal>
      ) : null}
      {ackOpen ? (
        <AckModal
          busy={busy}
          title={`${reg.kind} · ATM ${rec.atmId} · ${m.amountLabel} ${inr(rec.amount)}`}
          onConfirm={(l) => void ackSubmit(l)}
          onClose={() => !busy && setAckOpen(false)}
        />
      ) : null}
    </div>
  )
}

function AckModal({
  title,
  busy,
  onConfirm,
  onClose,
}: {
  title: string
  busy: boolean
  onConfirm: (lang: 'Hindi' | 'English') => void
  onClose: () => void
}) {
  const [lang, setLang] = useState<'Hindi' | 'English'>('English')
  const [agree, setAgree] = useState(false)
  return (
    <Modal
      open
      size="lg"
      title="Acknowledgement / पावती"
      description={`${title} · ${ACK_VERSION}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button icon="send" disabled={!agree} loading={busy} onClick={() => onConfirm(lang)}>
            Confirm and submit
          </Button>
        </>
      }
    >
      <AckBlock lang={lang} onLang={setLang} checked={agree} onChecked={setAgree} />
    </Modal>
  )
}
