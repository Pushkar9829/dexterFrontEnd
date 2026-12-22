// New / edit CBR or cash loading entry. Identification comes from the masters; the funding model of the ATM
// must match the register (Full Funding → CBR, Self Funding → cash loading).
// UAT 16.12.2026: Back | Save — Save keeps the entry and opens the separate review page (?step=review, CashReview),
// where the CRM Executive checks everything and submits it for approval. A franchise-submitted record (Pending
// Verification) can be corrected here by the CRM checker before that; approved records stay locked.
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useSites } from '@/data/network'
import { isOwnRecord } from '@/data/workflow'
import { canCreateRole, canVerifyRole, checkSiteFor, type CashDoc } from '@/data/cbr'
import { FileDrop } from '@/ds/FileDrop'
import { FORM_BAR, CRISP_SCOPE, Alert, Button, Card, EmptyState, Field, Input, Loading, PageHeader, Select, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { MiniTable, day, fmtSize, inr, onSelect, todayIso } from '../shared'
import { cbrBaseOf, registerOf, type Register, type RegisterKey } from './kinds'
import { MAX_DOC_BYTES, makeDoc } from './docs'
import {
  BOX_TYPES,
  CRA_OPTIONS,
  boxTypeOfSite,
  cashExtrasBody,
  fetchCashExtras,
  fetchOpeningBalance,
  rowTotalOrNull,
  saveCashExtras,
  timeLabelOf,
  useCashExtrasState,
  type BoxType,
  type CashDetails,
  type CashExtras,
} from './extras'
import { CashDetailsTable } from './CashDetailsTable'
import CashReview from './CashReview'
import { apiEnabled } from '@/data/opsApi'
import { useTxnStore } from '@/data/txnData'
import { getFranchise } from '@/data/franchises'
import { WlaIndentRef } from '../wlaindent/WlaIndentRef'
import { Panel } from '@/ds/Panel'
import { MoneyInput } from '@/ds/RupeeInput'

type FormState = {
  atmId: string
  formName: string
  date: string
  lastDate: string
  amount: string
  dailyIndent: string
  cashWithdrawal: string
  openingBalance: string
  remarks: string
  documents: CashDoc[]
  // Sumit's form fields (8d8afe2): CBR Time / Loading Time, CRA Name, Last Day TXN Count / Amount, Withdrawal Indent, Type 1-4 grid
  eodTime: string
  craName: string
  lastDayTxnCount: string
  lastDayTxnAmount: string
  withdrawalIndent: string
  cashDetails: CashDetails
  // UAT 15.12.2026 upper box: '' = follow the site's default (WLA account mapping → WLA Account Based, else Axis Indent Based)
  boxType: BoxType | ''
  boxOpeningBalance: string
  givenSettlement: string
  closingBalance: string
}
const numStr = (v: number | null | undefined) => (v == null ? '' : String(v))

export default function CashForm({ register: key }: { register: RegisterKey }) {
  const { pathname } = useLocation()
  const { id } = useParams()
  const [params] = useSearchParams()
  const reg = registerOf(key, cbrBaseOf(pathname))
  const editId = id ?? params.get('edit') ?? undefined
  reg.master.store.use()
  const load = reg.master.loader.use()
  const existing = editId ? reg.master.get(editId) : undefined
  const xs = useCashExtrasState(reg.kind)
  if (editId && !existing && (load.loading || !load.loaded)) return <Loading label={`Loading ${editId}…`} />
  if (editId && apiEnabled && !xs.loaded && !xs.error) return <Loading label={`Loading ${editId}…`} />
  if (editId && params.get('step') === 'review') return <CashReview key={editId} reg={reg} id={editId} />
  return (
    <FormInner
      key={`${editId ?? 'new'}-${existing ? 'loaded' : 'none'}`}
      reg={reg}
      editId={editId}
      extras={editId ? xs.extras[editId] : undefined}
    />
  )
}

function FormInner({ reg, editId, extras }: { reg: Register; editId?: string; extras?: CashExtras }) {
  const { master } = reg
  const m = master.meta
  const isCl = reg.kind === 'Cash Loading'
  const role = useRole()
  const navigate = useNavigate()
  const toast = useToast()
  const sites = useSites()
  const list = master.store.use()
  const existing = editId ? master.get(editId) : undefined
  // UAT 15.12.2026: the CRM EOD form's "Open CBR Form" opens a new entry with ?atm=&date= prefilled
  const [prefill] = useSearchParams()
  const [f, setF] = useState<FormState>(() => ({
    atmId: existing?.atmId ?? prefill.get('atm') ?? '',
    formName: existing?.formName ?? m.formNames[0],
    date:
      existing?.date ??
      (/^\d{4}-\d{2}-\d{2}$/.test(prefill.get('date') ?? '') && prefill.get('date')! <= todayIso() ? prefill.get('date')! : todayIso()),
    lastDate: existing?.lastDate ?? '',
    amount: existing ? String(existing.amount) : '',
    dailyIndent: existing ? String(existing.dailyIndent) : '',
    cashWithdrawal: existing ? String(existing.cashWithdrawal) : '',
    openingBalance: existing ? String(existing.openingBalance) : '',
    remarks: existing?.remarks ?? '',
    documents: existing?.documents ?? [],
    eodTime: extras?.eodTime ?? '',
    craName: extras?.craName ?? '',
    lastDayTxnCount: extras?.lastDayTxnCount == null ? '' : String(extras.lastDayTxnCount),
    lastDayTxnAmount: extras?.lastDayTxnAmount == null ? '' : String(extras.lastDayTxnAmount),
    withdrawalIndent: extras?.withdrawalIndent ?? '',
    cashDetails: extras?.cashDetails ?? {},
    boxType: extras?.boxType ?? '',
    boxOpeningBalance: numStr(extras?.boxOpeningBalance),
    givenSettlement: numStr(extras?.givenSettlement),
    closingBalance: numStr(extras?.closingBalance),
  }))
  // the opening balance is auto-fetched until the user types one (a saved value counts as typed)
  const [openingTouched, setOpeningTouched] = useState(() => extras?.boxOpeningBalance != null)
  const [openingFrom, setOpeningFrom] = useState<null | { id: string | null; date: string }>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  // Editing a field clears its own error (a stale message stays otherwise until the next submit).
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setErrors((p) => (p[k] ? { ...p, [k]: '' } : p))
  }

  const check = useMemo(() => (f.atmId.trim() ? checkSiteFor(reg.kind, f.atmId) : null), [f.atmId, reg.kind])
  const allowed = useMemo(() => sites.sites.filter((s) => s.siteType === m.siteType).slice(0, 60), [sites, m.siteType])
  const wrongExample = useMemo(
    () => sites.sites.find((s) => s.siteType === (m.siteType === 'FFM' ? 'SF' : 'FFM'))?.atmId,
    [sites, m.siteType],
  )
  const lastApproved = useMemo(
    () =>
      check?.ok
        ? list.filter((r) => r.atmId === check.snap.atmId && r.locked && r.id !== editId).sort((a, b) => b.date.localeCompare(a.date))[0]
        : undefined,
    [check, list, editId],
  )
  const snap = check?.snap
  // client 14.12.2026: Sumit's FR Name, Revised Indent and Cash in Hand. v2 does not store them, so they are shown
  // read-only from the franchise master, the day's transaction data and the grid's physical cash row.
  const txnRecs = useTxnStore().records
  const chkSite = (check as { site?: { siteId: string; frId: string; account?: { type?: string } } } | null)?.site
  const boxType: BoxType = f.boxType || boxTypeOfSite(chkSite)
  const isWla = boxType === 'WLA Account'
  // UAT 15.12.2026: "Closing Balance — it will be next day opening balance auto fetched"
  const atmKey = check?.ok ? check.snap.atmId : ''
  useEffect(() => {
    if (!isWla || !atmKey || !f.date || openingTouched) return
    let live = true
    void fetchOpeningBalance(
      reg.kind,
      atmKey,
      f.date,
      list.filter((r) => r.id !== editId),
    ).then((o) => {
      if (!live) return
      setOpeningFrom(o ? { id: o.fromId, date: o.fromDate } : null)
      setF((p) => ({ ...p, boxOpeningBalance: o ? String(o.amount) : '' }))
    })
    return () => {
      live = false
    }
  }, [isWla, atmKey, f.date, openingTouched, reg.kind, list, editId])
  const frOwner = chkSite ? (getFranchise(chkSite.frId)?.owner ?? '') : ''
  const revisedIndent = chkSite ? txnRecs.find((t) => t.siteId === chkSite.siteId && t.txnDate === f.date)?.revisedIndent : undefined
  const cashInHand = rowTotalOrNull(f.cashDetails, 'physical')
  const n = (v: string) => (v === '' ? 0 : Number(v))
  // client 14.12.2026: Sumit's page titles (CashLoadingForm / CashReplenishmentForm)
  const title = editId ? `Edit ${editId}` : isCl ? 'Daily ATM Cash Loading Register' : 'Daily ATM Cash Loading / Replenishment / CBR'
  const breadcrumbs = [{ label: 'Operations', to: '/operations' }, ...reg.crumbs]

  const blocked = (text: string, action?: React.ReactNode) => (
    <div data-crisp-page className={`flex flex-col gap-3 ${CRISP_SCOPE}`}>
      <PageHeader title={title} breadcrumbs={breadcrumbs} />
      <Card className="p-6">
        <EmptyState icon="lock" title="This entry cannot be edited here" description={text} action={action} />
      </Card>
    </div>
  )
  if (editId && !existing)
    return blocked(
      `${editId} was not found in the ${m.master}.`,
      <Button icon="arrowLeft" variant="secondary" size="sm" onClick={() => navigate(reg.listPath)}>
        Back to the register
      </Button>,
    )
  // UAT 16.12.2026: the CRM checker may correct a franchise-submitted record before submitting it for approval
  const reviewEdit = existing?.status === 'Pending Verification' && !existing.locked && canVerifyRole(role) && !isOwnRecord(existing.trail)
  if (existing && existing.status !== 'Draft' && existing.status !== 'Returned for Correction' && !reviewEdit)
    return blocked(
      `${existing.id} is ${existing.status.toLowerCase()}${existing.locked ? ' and locked. Admins can use controlled correction on the record.' : ' and can no longer be edited.'}`,
      <Button icon="eye" variant="brand-outline" size="sm" onClick={() => navigate(`${reg.listPath}?record=${existing.id}`)}>
        Open the record
      </Button>,
    )
  if (!canCreateRole(role)) return blocked(`Your role (${role}) can view ${m.master} records but cannot create entries.`)

  const validate = () => {
    const e: Record<string, string> = {}
    if (!check) e.atmId = 'Enter an ATM ID.'
    else if (!check.ok) e.atmId = check.error
    if (!f.date) e.date = 'Enter the date.'
    if (!f.eodTime) e.eodTime = `Enter the ${timeLabelOf(reg.kind)}.`
    if (f.lastDayTxnCount !== '' && !/^\d+$/.test(f.lastDayTxnCount)) e.lastDayTxnCount = 'Enter a whole number.'
    if (f.lastDayTxnAmount !== '' && (Number.isNaN(Number(f.lastDayTxnAmount)) || Number(f.lastDayTxnAmount) < 0))
      e.lastDayTxnAmount = 'Enter a valid amount.'
    if (!(n(f.amount) > 0)) e.amount = `${m.amountLabel} must be more than ₹0.`
    for (const k of isWla ? (['boxOpeningBalance', 'givenSettlement', 'closingBalance'] as const) : (['dailyIndent'] as const))
      if (f[k] !== '' && (Number.isNaN(Number(f[k])) || Number(f[k]) < 0)) e[k] = 'Enter a valid amount.'
    setErrors(e)
    return Object.keys(e).length === 0
  }
  const input = () => ({
    atmId: f.atmId,
    formName: f.formName,
    date: f.date,
    lastDate: f.lastDate || lastApproved?.date || '',
    amount: n(f.amount),
    dailyIndent: n(f.dailyIndent),
    cashWithdrawal: n(f.cashWithdrawal),
    openingBalance: isCl ? (rowTotalOrNull(f.cashDetails, 'opening') ?? n(f.openingBalance)) : 0,
    remarks: f.remarks,
    documents: f.documents,
  })
  const extrasInput = (): CashExtras => ({
    eodTime: f.eodTime,
    craName: f.craName,
    lastDayTxnCount: f.lastDayTxnCount === '' || !/^\d+$/.test(f.lastDayTxnCount) ? null : Number(f.lastDayTxnCount),
    lastDayTxnAmount: f.lastDayTxnAmount === '' || Number.isNaN(Number(f.lastDayTxnAmount)) ? null : Number(f.lastDayTxnAmount),
    withdrawalIndent: f.withdrawalIndent.trim(),
    cashDetails: Object.keys(f.cashDetails).length ? f.cashDetails : undefined,
    boxType,
    // WLA Account Based only; switching back to Axis Indent Based clears them
    boxOpeningBalance: isWla && f.boxOpeningBalance !== '' ? Number(f.boxOpeningBalance) : null,
    givenSettlement: isWla && f.givenSettlement !== '' ? Number(f.givenSettlement) : null,
    closingBalance: isWla && f.closingBalance !== '' ? Number(f.closingBalance) : null,
  })

  /** Record fields + the form extras in one request (one version per save on a CRM review edit). */
  const persist = async () => {
    const x = extrasInput()
    const res = await master.saveDraftAsync(input(), { id: editId, extra: apiEnabled ? cashExtrasBody(x) : undefined })
    if (!res.ok) return res
    if (apiEnabled) await fetchCashExtras(reg.kind, res.id)
    else {
      const xr = await saveCashExtras(reg.kind, res.id, x)
      if (!xr.ok) return { ok: false as const, error: `${res.id} saved, but the form details were not: ${xr.error}` }
    }
    return res
  }
  /** Save → the separate review page. Documents may still be missing (the review page says so before submit). */
  const save = async () => {
    if (!validate()) return toast.error(check && !check.ok ? check.error : 'Fix the highlighted fields.')
    setBusy(true)
    const res = await persist()
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    toast.success(`${res.id} saved. Review it before submitting.`)
    navigate(`${reg.formPath}?edit=${encodeURIComponent(res.id)}&step=review`)
  }
  const addFile = async (file: File) => {
    if (file.size > MAX_DOC_BYTES) {
      const msg = `${file.name} is ${fmtSize(file.size)}. The limit is 5 MB.`
      setErrors((p) => ({ ...p, documents: msg }))
      return toast.error(msg)
    }
    setBusy(true)
    const doc = await makeDoc(file, `${reg.kind} supporting document`, reg.kind)
    setBusy(false)
    if (!doc) return
    setF((p) => ({ ...p, documents: [...p.documents, doc] }))
    setErrors((p) => ({ ...p, documents: '' }))
  }
  const money = (k: 'amount' | 'dailyIndent' | 'boxOpeningBalance' | 'givenSettlement' | 'closingBalance', after?: () => void) => (
    <MoneyInput
      value={f[k] === '' ? null : Math.round(Number(f[k]) * 100)}
      invalid={!!errors[k]}
      onChange={(p: number | null) => {
        set(k, p == null ? '' : String(p / 100))
        after?.()
      }}
    />
  )

  return (
    <div data-crisp-page className={`flex flex-col gap-4 pb-8 ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        breadcrumbs={breadcrumbs}
        meta={<span className="text-xs text-muted">{m.funding} sites only</span>}
        actions={
          <span className="flex items-end gap-3">
            <Field label={isCl ? 'Loading Date' : 'CBR Date'} required error={errors.date}>
              <Input type="date" value={f.date} onChange={onSelect((v) => set('date', v))} invalid={!!errors.date} />
            </Field>
            <Field label={timeLabelOf(reg.kind)} required error={errors.eodTime}>
              <Input type="time" value={f.eodTime} onChange={onSelect((v) => set('eodTime', v))} invalid={!!errors.eodTime} />
            </Field>
          </span>
        }
      />

      {existing?.status === 'Returned for Correction' ? (
        <Alert tone="warning" title={`Returned by ${existing.trail.returnedBy ?? '—'}`}>
          {existing.trail.returnReason} Correct the data, save and submit it again from the review page.
        </Alert>
      ) : null}
      {reviewEdit && existing ? (
        <Alert tone="info" title={`Submitted by ${existing.trail.submittedBy ?? existing.franchiseName}`}>
          Check the franchise's data and correct it if needed. Every change is logged with the old and new value. Save opens the review
          page, where you submit it for approval.
        </Alert>
      ) : null}

      {/* client 13.12.2026: Sumit's cash loading form order (frontend-main CashLoadingForm.tsx): ATM & Franchise Information, then the cash grid */}
      <Panel
        flush
        title="1. ATM & Franchise Information"
        icon="atm"
        description="Identification fields come from the site, franchise and bank masters"
        action={
          <span className="flex flex-col items-end gap-1">
            <Tabs
              chips
              inline
              tabs={BOX_TYPES.map((b) => ({ value: b.value, label: b.label }))}
              value={boxType}
              onChange={(v: BoxType) => set('boxType', v)}
            />
            {!f.boxType && chkSite ? <span className="text-caption text-muted">Default from the site's account mapping</span> : null}
          </span>
        }
      >
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="CRA / MF Name" htmlFor="cash-cra">
            <Select id="cash-cra" value={f.craName} onChange={onSelect((v) => set('craName', v))}>
              <option value="">Select CRA / MF Name</option>
              {[...CRA_OPTIONS, ...(f.craName && !CRA_OPTIONS.includes(f.craName) ? [f.craName] : [])].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Franchise Firm Name">
            <Input value={snap?.franchiseName ?? ''} readOnly placeholder="—" />
          </Field>
          <Field label="FR Name">
            <Input value={frOwner} readOnly placeholder="—" />
          </Field>
          <Field
            label="ATM ID"
            required
            htmlFor="cash-atm"
            error={check && !check.ok ? undefined : errors.atmId}
            hint={
              existing
                ? 'The ATM cannot change after the entry is created.'
                : `Only ${m.funding} ATMs are listed${wrongExample ? `; a ${m.otherFunding} ATM such as ${wrongExample} is refused` : ''}.`
            }
          >
            <Input
              id="cash-atm"
              list="cash-atm-list"
              value={f.atmId}
              onChange={onSelect((v) => set('atmId', v))}
              placeholder="Search ATM ID or site ID"
              disabled={!!existing}
              invalid={!!errors.atmId || (!!check && !check.ok)}
            />
          </Field>
          <datalist id="cash-atm-list">
            {allowed.map((s) => (
              <option key={s.siteId} value={s.atmId}>
                {s.siteId} · {s.location}
              </option>
            ))}
          </datalist>
          <Field label="ATM Location">
            <Input value={snap?.atmLocation ?? ''} readOnly placeholder="—" />
          </Field>
          <Field label="Bank">
            <Input value={snap?.bank ?? ''} readOnly placeholder="—" />
          </Field>
          <Field label="Last Day TXN Count" error={errors.lastDayTxnCount}>
            <Input
              inputMode="numeric"
              value={f.lastDayTxnCount}
              placeholder="--"
              invalid={!!errors.lastDayTxnCount}
              onChange={onSelect((v) => set('lastDayTxnCount', v.replace(/[^\d]/g, '')))}
            />
          </Field>
          <Field label="Last Day TXN Amount (₹)" error={errors.lastDayTxnAmount}>
            <MoneyInput
              value={f.lastDayTxnAmount === '' ? null : Math.round(Number(f.lastDayTxnAmount) * 100)}
              invalid={!!errors.lastDayTxnAmount}
              onChange={(p: number | null) => set('lastDayTxnAmount', p == null ? '' : String(p / 100))}
            />
          </Field>
          {isWla ? (
            <>
              <Field
                label="Opening Balance (₹)"
                error={errors.boxOpeningBalance}
                hint={
                  openingTouched
                    ? 'Entered'
                    : openingFrom
                      ? `Previous day's closing balance${openingFrom.date ? ` (${day(openingFrom.date)})` : ''}`
                      : 'Auto-fetched from the previous closing balance'
                }
              >
                {money('boxOpeningBalance', () => setOpeningTouched(true))}
              </Field>
              <Field label="Given Settlement (₹)" error={errors.givenSettlement}>
                {money('givenSettlement')}
              </Field>
            </>
          ) : (
            <>
              <Field label="Issued Indent" error={errors.dailyIndent} hint="From the franchise app">
                {money('dailyIndent')}
              </Field>
              <Field label="Revised Indent" hint="From the day's transaction data">
                <Input value={revisedIndent == null ? '' : inr(revisedIndent)} readOnly placeholder="—" />
              </Field>
            </>
          )}
          <Field label="Withdrawal Indent">
            <Input value={f.withdrawalIndent} placeholder="--" maxLength={60} onChange={onSelect((v) => set('withdrawalIndent', v))} />
            {/* spec 14.11.2026: read-only link to the WLA Indent of this ATM + date (CBR logic unchanged) */}
            <WlaIndentRef atmId={atmKey} date={f.date} />
          </Field>
          {isWla ? (
            <Field label="Closing Balance (₹)" error={errors.closingBalance} hint="Next day's opening balance">
              {money('closingBalance')}
            </Field>
          ) : null}
          <Field
            label="Loaded Amount (₹)"
            required
            error={errors.amount}
            hint={
              isCl
                ? 'Cash loaded · fills from the Cash Loading row of the grid below'
                : 'Cash replenished · fills from the Cash Replenishment row of the grid below'
            }
          >
            {money('amount')}
          </Field>
          <Field label="Cash in Hand (₹)" hint="Physical cash row of the grid below">
            <Input value={cashInHand == null ? '' : inr(cashInHand)} readOnly placeholder="—" />
          </Field>
          <div className="col-span-full empty:hidden">
            {check && !check.ok ? <Alert tone="error">{check.error}</Alert> : null}
            {check?.ok ? (
              <Alert tone="success">{snap?.fundingModel} site. Identification fields are read-only (from the masters).</Alert>
            ) : null}
          </div>
        </div>
      </Panel>

      <Panel flush title="2. Cash & Transaction Details" icon="banknote" description="Note count per type; Total = count × denomination">
        <CashDetailsTable
          kind={reg.kind}
          value={f.cashDetails}
          onChange={(v) => {
            set('cashDetails', v)
            // Sumit 8d8afe2: the amount saved is the Cash Loading / Cash Replenishment row total of this grid
            const t = rowTotalOrNull(v, reg.kind === 'Cash Loading' ? 'loading' : 'replenishment')
            if (t != null) set('amount', String(t))
          }}
        />
      </Panel>

      <Panel flush title="3. Remarks" icon="edit">
        <div className="px-4 py-3">
          <Textarea
            rows={3}
            value={f.remarks}
            onChange={onSelect((v) => set('remarks', v))}
            placeholder="Enter any discrepancy remarks, custodian notes or cash handling observations..."
          />
        </div>
      </Panel>

      <Panel flush title="4. Supporting documents" icon="file" description="Counter slip or proof; any file type, up to 5 MB">
        <div className="px-4 pt-3 pb-3">
          <FileDrop
            label="Upload counter slip or proof"
            hint="Drop a file here or click to choose · max 5 MB · upload, replace and delete history is kept on the record"
            busy={busy}
            onFiles={([file]) => void addFile(file)}
          />
        </div>
        <MiniTable
          heads={['Document', 'Size', '']}
          empty="No documents yet. At least one is needed to submit."
          rows={f.documents.map((d) => [
            <span key="n" className="font-medium text-ink">
              {d.name}
            </span>,
            fmtSize(d.size),
            <span key="r" className="flex justify-end">
              <Button
                size="sm"
                variant="danger-outline"
                icon="trash"
                onClick={() =>
                  set(
                    'documents',
                    f.documents.filter((x) => x.id !== d.id),
                  )
                }
              >
                Remove
              </Button>
            </span>,
          ])}
        />
        {errors.documents ? <p className="px-4 pb-3 text-caption text-danger-700">{errors.documents}</p> : null}
      </Panel>

      <Alert tone="info" title="Save and review">
        Save keeps the entry and opens the review page with all the data together. Go back to edit from there if anything is wrong, then
        submit it for approval. After approval the record is locked.
      </Alert>

      <div className={FORM_BAR}>
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(editId ? `${reg.listPath}?record=${editId}` : reg.listPath)}>
          Back
        </Button>
        <Button icon="check" loading={busy} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  )
}
