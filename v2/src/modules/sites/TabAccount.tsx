// Site record › Account and payout: settlement account mapping (approve / reject, maker-checker settlement
// changes, history) and payout account mapping (maker-checker in API mode). Same rules as the current tabs.
import { useState, type ReactNode } from 'react'
import {
  CURRENT_ACTOR, decidePayoutChange, decideSettlementChange, nowIso, requestPayoutChange, requestSettlementChange, updateSite, useCategories,
  type AccountMapping, type Site, type StepStatus,
} from '@/data/network'
import { apiEnabled } from '@/lib/api'
import { useRole } from '@/lib/rbac'
import { useReportMode } from '@/hooks/useReportMode'
import { maskAccount } from '@/lib/mask'
import { saveSite } from './actions'
import { ACCOUNT_RE, IFSC_RE, canApproveAccount, canSeeAccountNo, catName } from '@/pages/masterdata/sites/siteData'
import { Alert, Button, DataTable, Field, Input, Modal, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { Facts, Panel, Status, Val, dDate, dTime, todayIso } from './lib'

/** Moves a step forward without overriding On Hold (§10 auto-update). */
function stepTo(s: Site, key: string, status: StepStatus): Site['steps'] {
  const cur = s.steps[key]
  if (!cur || cur.status === status) return s.steps
  const now = nowIso()
  return { ...s.steps, [key]: { ...cur, status, since: now, updatedAt: now, remark: undefined } }
}
const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback)

export function AccountTab({ site, edit }: { site: Site; edit: boolean }) {
  return (
    <div className="space-y-4">
      <AccountPanel site={site} edit={edit} />
      <PayoutPanel site={site} edit={edit} />
    </div>
  )
}

type AccForm = { type: string; bank: string; holder: string; accountNo: string; ifsc: string; branch: string; mappedOn: string; reason: string }
type Remark = { remark: string; error: string }

function AccountPanel({ site, edit }: { site: Site; edit: boolean }) {
  const role = useRole()
  const cats = useCategories()
  const toast = useToast()
  const show = canSeeAccountNo(role)
  const { isReport } = useReportMode()
  const approver = canApproveAccount(role) && !isReport // report mode (?source=report) is view-only
  const acc = site.account
  const accNo = (v?: string) => (v ? (show ? v : maskAccount(v)) : '')
  const typeNames = cats.settlementTypes.filter((c) => c.active).map((c) => c.name)
  const [form, setForm] = useState<AccForm | null>(null)
  const [errors, setErrors] = useState<Partial<Record<keyof AccForm, string>>>({})
  const [reject, setReject] = useState<Remark | null>(null)
  const [stlReq, setStlReq] = useState<{ to: AccountMapping['settlement']; reason: string; error: string } | null>(null)
  const [stlReject, setStlReject] = useState<Remark | null>(null)
  const [stlBusy, setStlBusy] = useState(false)
  const [stlErr, setStlErr] = useState('')
  const [accBusy, setAccBusy] = useState<'save' | 'approve' | 'reject' | null>(null)
  const pendingStl = site.settlementRequest

  const submitStlReq = async () => {
    if (!stlReq) return
    if (stlReq.reason.trim().length < 3) return setStlReq({ ...stlReq, error: 'Give the reason for the change (at least 3 characters).' })
    setStlBusy(true)
    try {
      await requestSettlementChange(site.siteId, stlReq.to, stlReq.reason)
      setStlReq(null)
      toast.success(`Settlement change to ${stlReq.to} requested`, 'Another Finance user approves it.')
    } catch (e) {
      setStlReq({ ...stlReq, error: errMsg(e, 'The server rejected the request.') })
    } finally {
      setStlBusy(false)
    }
  }
  const decideStl = async (decision: 'Approved' | 'Rejected', remark?: string) => {
    if (decision === 'Rejected' && !remark?.trim()) return setStlReject({ remark: remark ?? '', error: 'Give a remark to reject.' })
    setStlBusy(true)
    setStlErr('')
    try {
      await decideSettlementChange(site.siteId, decision, remark)
      setStlReject(null)
      if (decision === 'Approved') toast.success('Settlement change approved')
      else toast.info('Settlement change rejected')
    } catch (e) {
      const msg = errMsg(e, 'The server rejected the decision.') // e.g. MAKER_CHECKER: the requester cannot decide
      if (decision === 'Rejected') setStlReject({ remark: remark ?? '', error: msg })
      else setStlErr(msg)
    } finally {
      setStlBusy(false)
    }
  }

  const open = () => {
    setErrors({})
    setForm({ type: '', bank: '', holder: acc?.holder ?? '', accountNo: '', ifsc: '', branch: '', mappedOn: todayIso(), reason: '' })
  }
  const save = async () => {
    if (!form || accBusy) return
    const e: typeof errors = {}
    if (!form.type) e.type = 'Choose the account type.'
    if (!form.bank.trim()) e.bank = 'Enter the bank.'
    if (!form.holder.trim()) e.holder = 'Enter the account holder.'
    if (!ACCOUNT_RE.test(form.accountNo)) e.accountNo = 'Account number must be 9–18 digits.'
    if (!IFSC_RE.test(form.ifsc)) e.ifsc = 'Enter a valid IFSC, for example HDFC0001234.'
    if (!form.branch.trim()) e.branch = 'Enter the branch.'
    if (!form.mappedOn) e.mappedOn = 'Enter the mapping date.'
    if (acc && !form.reason.trim()) e.reason = 'Give the reason for changing the account.'
    setErrors(e)
    if (Object.keys(e).length) return
    const code = cats.settlementTypes.find((c) => c.name === form.type)?.code ?? form.type
    const next: AccountMapping = { type: code, bank: form.bank.trim(), holder: form.holder.trim(), accountNo: form.accountNo, ifsc: form.ifsc, branch: form.branch.trim(), mappedOn: form.mappedOn, approval: 'Pending', settlement: 'Pending' }
    setAccBusy('save')
    const res = await saveSite(
      site.siteId,
      (s) => ({
        account: next,
        // The old account is never deleted; it moves to the account history.
        accountHistory: s.account ? [{ ...s.account, replacedOn: todayIso(), replacedBy: CURRENT_ACTOR }, ...s.accountHistory] : s.accountHistory,
        steps: s.steps.accountMapping?.status === 'On Hold' ? s.steps : stepTo(s, 'accountMapping', 'In Progress'),
      }),
      {
        action: acc ? 'Account mapping changed' : 'Account mapped',
        before: acc ? `${catName(cats, 'settlementTypes', acc.type)} · ${acc.bank} · ${maskAccount(acc.accountNo)}` : undefined,
        after: `${form.type} · ${next.bank} · ${maskAccount(next.accountNo)}${acc ? ` — ${form.reason.trim()}` : ''}`,
      },
    )
    setAccBusy(null)
    if (!res.ok) return toast.error(res.error)
    setForm(null)
    toast.success(acc ? 'New account mapped' : 'Account mapped', acc ? 'The old account moved to history. Awaiting approval.' : 'Awaiting approval.')
  }
  const approve = async () => {
    if (!acc || accBusy) return
    setAccBusy('approve')
    const res = await saveSite(
      site.siteId,
      (s) => ({
        account: s.account ? { ...s.account, approval: 'Approved', settlement: s.account.settlement === 'Pending' ? 'Active' : s.account.settlement } : s.account,
        steps: s.payout?.status === 'Mapped' ? stepTo(s, 'accountMapping', 'Completed') : s.steps,
      }),
      { action: 'Account mapping approved', before: 'Pending', after: 'Approved' },
    )
    setAccBusy(null)
    if (!res.ok) return toast.error(res.error)
    toast.success('Account mapping approved')
  }
  const doReject = async () => {
    if (!reject || !acc || accBusy) return
    if (!reject.remark.trim()) return setReject({ ...reject, error: 'Give a remark to reject.' })
    if (reject.remark.trim().length > 300) return setReject({ ...reject, error: 'Keep the remark within 300 characters.' })
    setAccBusy('reject')
    const res = await saveSite(site.siteId, (s) => ({ account: s.account ? { ...s.account, approval: 'Rejected', settlement: 'Stopped' } : s.account }), {
      action: 'Account mapping rejected', before: acc.approval, after: `Rejected — ${reject.remark.trim()}`, remark: reject.remark.trim(),
    })
    setAccBusy(null)
    if (!res.ok) return setReject((x) => (x ? { ...x, error: res.error } : x))
    setReject(null)
    toast.info('Account mapping rejected')
  }
  // Mock mode only (API mode uses the settlement change request above).
  const setSettlement = async (v: AccountMapping['settlement']) => {
    if (!acc || v === acc.settlement) return
    const res = await saveSite(site.siteId, (s) => ({ account: s.account ? { ...s.account, settlement: v } : s.account }), { action: 'Settlement status changed', before: acc.settlement, after: v })
    if (!res.ok) return toast.error(res.error)
    toast.success(`Settlement status: ${v}`)
  }
  const ctl = (k: keyof AccForm) => ({
    id: `acc-${k}`,
    value: form?.[k] ?? '',
    invalid: !!errors[k],
    onChange: (ev: { target: { value: string } }) => {
      let v = ev.target.value
      if (k === 'accountNo') v = v.replace(/\D/g, '').slice(0, 18)
      if (k === 'ifsc') v = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11)
      setForm((x) => (x ? { ...x, [k]: v } : x))
      setErrors((x) => ({ ...x, [k]: undefined }))
    },
  })
  const fld = (k: keyof AccForm, label: string, extra: { className?: string } = {}) => ({ label, required: true, error: errors[k], htmlFor: `acc-${k}`, ...extra })

  let settlementCell: ReactNode = <Status s={acc?.settlement} />
  if (acc && edit && apiEnabled)
    settlementCell = (
      <span className="inline-flex items-center gap-2">
        <Status s={acc.settlement} />
        {!pendingStl ? (
          <Button size="sm" variant="ghost" onClick={() => setStlReq({ to: acc.settlement === 'Active' ? 'Stopped' : 'Active', reason: '', error: '' })}>
            Request change
          </Button>
        ) : null}
      </span>
    )
  else if (acc && edit && acc.approval === 'Approved')
    settlementCell = (
      <Select className="w-32" aria-label="Settlement status" value={acc.settlement} onChange={(e: { target: { value: string } }) => setSettlement(e.target.value as AccountMapping['settlement'])}>
        {(['Active', 'Pending', 'Stopped'] as const).map((x) => (
          <option key={x}>{x}</option>
        ))}
      </Select>
    )

  type Hist = Site['accountHistory'][number]
  type Stl = NonNullable<Site['settlementHistory']>[number]
  return (
    <>
      <Panel
        title="Settlement account"
        icon="landmark"
        action={
          <>
            {acc?.approval === 'Pending' && approver ? (
              <>
                <Button size="sm" variant="danger-soft" icon="x" disabled={!!accBusy} onClick={() => setReject({ remark: '', error: '' })}>
                  Reject
                </Button>
                <Button size="sm" variant="success" icon="check" loading={accBusy === 'approve'} disabled={!!accBusy} onClick={approve}>
                  Approve
                </Button>
              </>
            ) : null}
            {edit ? (
              <Button size="sm" variant="secondary" icon="refresh" onClick={open}>
                {acc ? 'Change account' : 'Map account'}
              </Button>
            ) : null}
          </>
        }
      >
        <Facts
          items={[
            { label: 'Account type', value: <Val v={catName(cats, 'settlementTypes', acc?.type)} /> },
            { label: 'Bank', value: <Val v={acc?.bank} /> },
            { label: 'Account holder', value: <Val v={acc?.holder} /> },
            { label: 'Account no.', value: <span className="tabular-nums"><Val v={accNo(acc?.accountNo)} /></span> },
            { label: 'IFSC', value: <Val v={acc?.ifsc} /> },
            { label: 'Branch', value: <Val v={acc?.branch} /> },
            { label: 'Mapping date', value: <Val v={dDate(acc?.mappedOn)} /> },
            { label: 'Approval', value: <Status s={acc?.approval} /> },
            { label: 'Settlement', value: settlementCell },
            { label: 'Account mapping step', value: <Status s={site.steps.accountMapping?.status} /> },
          ]}
        />
        {pendingStl && acc ? (
          <div className="px-4 pb-3">
            <Alert
              tone="warning"
              title={`Settlement change waiting for approval: ${acc.settlement} → ${pendingStl.to}`}
              action={
                approver ? (
                  <span className="flex shrink-0 gap-1.5">
                    <Button size="sm" variant="danger-soft" disabled={stlBusy} onClick={() => setStlReject({ remark: '', error: '' })}>
                      Reject
                    </Button>
                    <Button size="sm" variant="success" loading={stlBusy} onClick={() => void decideStl('Approved')}>
                      Approve
                    </Button>
                  </span>
                ) : null
              }
            >
              Reason: {pendingStl.reason} · requested by {pendingStl.requestedByName ?? '—'}
              {pendingStl.requestedAt ? ` on ${dTime(pendingStl.requestedAt)}` : ''}. The requester cannot approve it.
              {stlErr ? <span className="mt-1 block font-medium text-danger-700">{stlErr}</span> : null}
            </Alert>
          </div>
        ) : null}
      </Panel>

      {(site.settlementHistory?.length ?? 0) > 0 ? (
        <Panel title="Settlement status history" icon="history">
          <DataTable
            rows={[...(site.settlementHistory ?? [])].reverse()}
            rowKey={(h: Stl) => `${h.decidedAt ?? ''}-${h.from}-${h.to}`}
            minWidth={900}
            columns={[
              { key: 'from', header: 'From', cell: (h: Stl) => h.from },
              { key: 'to', header: 'To', cell: (h: Stl) => h.to },
              { key: 'reason', header: 'Reason', cell: (h: Stl) => h.reason ?? '—' },
              { key: 'by', header: 'Requested by', cell: (h: Stl) => h.requestedByName ?? '—' },
              { key: 'dec', header: 'Decision', cell: (h: Stl) => <Status s={h.decision} /> },
              { key: 'dby', header: 'Decided by', cell: (h: Stl) => h.decidedByName ?? '—' },
              { key: 'don', header: 'Decided on', cell: (h: Stl) => (h.decidedAt ? dTime(h.decidedAt) : '—') },
              { key: 'rem', header: 'Remark', cell: (h: Stl) => h.remark ?? '—' },
            ]}
          />
        </Panel>
      ) : null}

      <Panel title="Account history" icon="history">
        <DataTable
          rows={site.accountHistory}
          rowKey={(h: Hist) => `${h.accountNo}-${h.replacedOn}-${site.accountHistory.indexOf(h)}`}
          minWidth={980}
          empty={<p className="px-4 py-4 text-[13px] text-muted">No earlier accounts. History appears here when the account is changed.</p>}
          columns={[
            { key: 'type', header: 'Account type', cell: (h: Hist) => catName(cats, 'settlementTypes', h.type) },
            { key: 'bank', header: 'Bank', cell: (h: Hist) => h.bank },
            { key: 'holder', header: 'Holder', cell: (h: Hist) => h.holder },
            { key: 'no', header: 'Account no.', cell: (h: Hist) => <span className="tabular-nums">{accNo(h.accountNo)}</span> },
            { key: 'ifsc', header: 'IFSC', cell: (h: Hist) => h.ifsc },
            { key: 'on', header: 'Mapped on', cell: (h: Hist) => dDate(h.mappedOn) },
            { key: 'rep', header: 'Replaced on', cell: (h: Hist) => dDate(h.replacedOn) },
            { key: 'by', header: 'Replaced by', cell: (h: Hist) => h.replacedBy },
            { key: 'ap', header: 'Approval', cell: (h: Hist) => <Status s={h.approval} /> },
          ]}
        />
      </Panel>

      <Modal
        open={!!form}
        size="lg"
        title={acc ? 'Change account' : 'Map account'}
        description={acc ? 'The new account becomes the current mapping; the old one is kept in the account history.' : 'Settlement account for this site.'}
        onClose={() => accBusy !== 'save' && setForm(null)}
        footer={
          <>
            <Button variant="secondary" disabled={accBusy === 'save'} onClick={() => setForm(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={accBusy === 'save'} disabled={accBusy === 'save'} onClick={save}>
              Save mapping
            </Button>
          </>
        }
      >
        {form ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field {...fld('type', 'Account type')}>
              <Select {...ctl('type')}>
                <option value="">Choose</option>
                {typeNames.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field {...fld('bank', 'Bank')}>
              <Input {...ctl('bank')} />
            </Field>
            <Field {...fld('holder', 'Account holder')}>
              <Input {...ctl('holder')} />
            </Field>
            <Field {...fld('accountNo', 'Account no.')}>
              <Input {...ctl('accountNo')} inputMode="numeric" autoComplete="off" />
            </Field>
            <Field {...fld('ifsc', 'IFSC')}>
              <Input {...ctl('ifsc')} />
            </Field>
            <Field {...fld('branch', 'Branch')}>
              <Input {...ctl('branch')} />
            </Field>
            <Field {...fld('mappedOn', 'Mapping date')}>
              <Input {...ctl('mappedOn')} type="date" />
            </Field>
            {acc ? (
              <Field {...fld('reason', 'Reason for change', { className: 'sm:col-span-2' })}>
                <Textarea {...ctl('reason')} />
              </Field>
            ) : null}
          </div>
        ) : null}
      </Modal>
      <RemarkModal open={!!reject} title="Reject account mapping" value={reject} onChange={setReject} onConfirm={doReject} busy={accBusy === 'reject'} confirmLabel="Reject" />
      <Modal
        open={!!(stlReq && acc)}
        title="Request settlement status change"
        description={acc ? `Current: ${acc.settlement}. Another Finance user approves the change.` : undefined}
        onClose={() => setStlReq(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStlReq(null)}>
              Cancel
            </Button>
            <Button loading={stlBusy} onClick={() => void submitStlReq()}>
              Send request
            </Button>
          </>
        }
      >
        {stlReq && acc ? (
          <div className="space-y-3">
            <Field label="New settlement status" required htmlFor="stl-to">
              <Select id="stl-to" value={stlReq.to} onChange={(e: { target: { value: string } }) => setStlReq({ ...stlReq, to: e.target.value as AccountMapping['settlement'], error: '' })}>
                {(['Active', 'Pending', 'Stopped'] as const).filter((x) => x !== acc.settlement).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Reason" required error={stlReq.error} htmlFor="stl-reason">
              <Textarea id="stl-reason" invalid={!!stlReq.error} value={stlReq.reason} onChange={(e: { target: { value: string } }) => setStlReq({ ...stlReq, reason: e.target.value, error: '' })} />
            </Field>
          </div>
        ) : null}
      </Modal>
      <RemarkModal open={!!stlReject} title="Reject settlement change" value={stlReject} onChange={setStlReject} onConfirm={() => void decideStl('Rejected', stlReject?.remark)} confirmLabel="Reject" busy={stlBusy} />
    </>
  )
}

function PayoutPanel({ site, edit }: { site: Site; edit: boolean }) {
  const role = useRole()
  const toast = useToast()
  const show = canSeeAccountNo(role)
  const { isReport } = useReportMode()
  const approver = canApproveAccount(role) && !isReport // report mode (?source=report) is view-only
  const p = site.payout
  const req = site.payoutRequest
  const [form, setForm] = useState<{ bank: string; accountNo: string; ifsc: string } | null>(null)
  const [errors, setErrors] = useState<{ bank?: string; accountNo?: string; ifsc?: string }>({})
  const [busy, setBusy] = useState(false)
  const [decErr, setDecErr] = useState('')
  const [rejecting, setRejecting] = useState<Remark | null>(null)
  const mask = (v: string) => (show ? v : maskAccount(v))

  const decide = async (decision: 'Approved' | 'Rejected', remark?: string) => {
    if (decision === 'Rejected' && !remark?.trim()) return setRejecting({ remark: remark ?? '', error: 'Give a remark to reject.' })
    setBusy(true)
    setDecErr('')
    try {
      await decidePayoutChange(site.siteId, decision, remark)
      setRejecting(null)
      if (decision === 'Approved') toast.success('Payout mapping approved', 'It is now in force.')
      else toast.info('Payout mapping change rejected')
    } catch (e) {
      const msg = errMsg(e, 'The server rejected the decision.')
      if (decision === 'Rejected') setRejecting({ remark: remark ?? '', error: msg })
      else setDecErr(msg)
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    if (!form) return
    const e: typeof errors = {}
    if (!form.bank.trim()) e.bank = 'Enter the bank.'
    if (!ACCOUNT_RE.test(form.accountNo)) e.accountNo = 'Account number must be 9–18 digits.'
    if (!IFSC_RE.test(form.ifsc)) e.ifsc = 'Enter a valid IFSC.'
    setErrors(e)
    if (Object.keys(e).length) return
    if (apiEnabled) {
      // 202: stored as a pending request; the current mapping stays until another Finance user approves.
      setBusy(true)
      requestPayoutChange(site.siteId, { bank: form.bank.trim(), accountNo: form.accountNo, ifsc: form.ifsc })
        .then(() => {
          setForm(null)
          toast.success('Payout mapping change sent for approval', 'Another Finance user approves it.')
        })
        .catch((err: unknown) => toast.error(errMsg(err, 'The server rejected the change.')))
        .finally(() => setBusy(false))
      return
    }
    updateSite(
      site.siteId,
      (s) => ({ payout: { bank: form.bank.trim(), accountNo: form.accountNo, ifsc: form.ifsc, status: 'Mapped' }, steps: s.account?.approval === 'Approved' ? stepTo(s, 'accountMapping', 'Completed') : s.steps }),
      { action: 'Payout account mapped', before: p?.accountNo ? `${p.bank} · ${maskAccount(p.accountNo)}` : 'Pending', after: `${form.bank.trim()} · ${maskAccount(form.accountNo)}` },
    )
    setForm(null)
    toast.success('Payout account mapped')
  }

  return (
    <Panel
      title="Payout account"
      icon="wallet"
      action={
        edit ? (
          form ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => (setForm(null), setErrors({}))}>
                Cancel
              </Button>
              <Button size="sm" icon="check" loading={busy} onClick={save}>
                {apiEnabled ? 'Send for approval' : 'Save'}
              </Button>
            </>
          ) : req ? null : (
            <Button size="sm" variant="secondary" icon="edit" onClick={() => setForm({ bank: p?.bank ?? '', accountNo: '', ifsc: p?.ifsc ?? '' })}>
              {p?.status === 'Mapped' ? 'Change payout' : 'Map payout'}
            </Button>
          )
        ) : null
      }
    >
      {form ? (
        <div className="grid gap-3 p-4 sm:grid-cols-3">
          <Field label="Payout bank" required error={errors.bank} htmlFor="p-bank">
            <Input id="p-bank" invalid={!!errors.bank} value={form.bank} onChange={(e: { target: { value: string } }) => (setForm({ ...form, bank: e.target.value }), setErrors((x) => ({ ...x, bank: undefined })))} />
          </Field>
          <Field label="Account no." required error={errors.accountNo} htmlFor="p-acc">
            <Input id="p-acc" inputMode="numeric" autoComplete="off" invalid={!!errors.accountNo} value={form.accountNo} onChange={(e: { target: { value: string } }) => (setForm({ ...form, accountNo: e.target.value.replace(/\D/g, '').slice(0, 18) }), setErrors((x) => ({ ...x, accountNo: undefined })))} />
          </Field>
          <Field label="IFSC" required error={errors.ifsc} htmlFor="p-ifsc">
            <Input id="p-ifsc" invalid={!!errors.ifsc} value={form.ifsc} onChange={(e: { target: { value: string } }) => (setForm({ ...form, ifsc: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11) }), setErrors((x) => ({ ...x, ifsc: undefined })))} />
          </Field>
        </div>
      ) : (
        <Facts
          items={[
            { label: 'Payout bank', value: <Val v={p?.bank} /> },
            { label: 'Account no.', value: <span className="tabular-nums"><Val v={p?.accountNo ? mask(p.accountNo) : ''} /></span> },
            { label: 'IFSC', value: <Val v={p?.ifsc} /> },
            { label: 'Payout status', value: <Status s={p?.status ?? 'Pending'} /> },
          ]}
        />
      )}
      {req ? (
        <div className="px-4 pb-3">
          <Alert
            tone="warning"
            title="Payout mapping change waiting for approval"
            action={
              approver ? (
                <span className="flex shrink-0 gap-1.5">
                  <Button size="sm" variant="danger-soft" disabled={busy} onClick={() => setRejecting({ remark: '', error: '' })}>
                    Reject
                  </Button>
                  <Button size="sm" variant="success" loading={busy} onClick={() => void decide('Approved')}>
                    Approve
                  </Button>
                </span>
              ) : null
            }
          >
            New: {req.bank} · {mask(req.accountNo)} · {req.ifsc}, requested by {req.requestedByName ?? '—'}
            {req.requestedAt ? ` on ${dTime(req.requestedAt)}` : ''}. The current mapping stays in force until a different Finance user approves.
            {decErr ? <span className="mt-1 block font-medium text-danger-700">{decErr}</span> : null}
          </Alert>
        </div>
      ) : null}
      <RemarkModal open={!!rejecting} title="Reject payout mapping change" value={rejecting} onChange={setRejecting} onConfirm={() => void decide('Rejected', rejecting?.remark)} confirmLabel="Reject" busy={busy} />
    </Panel>
  )
}

/** Reject-with-remark dialog used across the site record. */
export function RemarkModal({ open, title, description, value, onChange, onConfirm, confirmLabel, busy, tone = 'danger' }: { open: boolean; title: string; description?: string; value: Remark | null; onChange: (v: Remark | null) => void; onConfirm: () => void; confirmLabel: string; busy?: boolean; tone?: 'danger' | 'primary' }) {
  return (
    <Modal
      open={open}
      title={title}
      description={description}
      onClose={() => onChange(null)}
      dismissible={!busy}
      footer={
        <>
          <Button variant="secondary" disabled={busy} onClick={() => onChange(null)}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={busy} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {value ? (
        <Field label="Remark" required error={value.error} htmlFor="remark-modal">
          <Textarea id="remark-modal" invalid={!!value.error} value={value.remark} onChange={(e: { target: { value: string } }) => onChange({ remark: e.target.value, error: '' })} />
        </Field>
      ) : null}
    </Modal>
  )
}
