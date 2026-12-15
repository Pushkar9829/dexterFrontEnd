// New / edit CBR or cash loading entry. Identification comes from the masters; the funding model of the ATM
// must match the register (Full Funding → CBR, Self Funding → cash loading). Submit takes the bilingual
// acknowledgement, then the record goes to CRM verification.
import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useSites } from '@/data/network'
import { ACK_VERSION } from '@/data/workflow'
import { canCreateRole, checkSiteFor, type CashDoc } from '@/data/cbr'
import { Alert, Button, Card, EmptyState, Field, Input, Loading, Modal, PageHeader, Select, Textarea } from '~/ds/ui'
import { MoneyInput, Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { AckBlock, DropZone, MiniTable, Section, day, fmtSize, inr, onSelect, todayIso } from '../shared'
import { cbrBaseOf, registerOf, type Register, type RegisterKey } from './kinds'
import { MAX_DOC_BYTES, makeDoc } from './docs'
import { BOX_TYPES, CRA_OPTIONS, boxTypeOfSite, fetchOpeningBalance, rowTotalOrNull, saveCashExtras, timeLabelOf, useCashExtrasState, type BoxType, type CashDetails, type CashExtras } from './extras'
import { CashDetailsTable } from './CashDetailsTable'
import { apiEnabled } from '@/data/opsApi'
import { useTxnStore } from '@/data/txnData'
import { getFranchise } from '@/data/franchises'

type FormState = {
  atmId: string; formName: string; date: string; lastDate: string; amount: string; dailyIndent: string; cashWithdrawal: string; openingBalance: string; remarks: string; documents: CashDoc[]
  // Sumit's form fields (8d8afe2): CBR Time / Loading Time, CRA Name, Last Day TXN Count / Amount, Withdrawal Indent, Type 1-4 grid
  eodTime: string; craName: string; lastDayTxnCount: string; lastDayTxnAmount: string; withdrawalIndent: string; cashDetails: CashDetails
  // UAT 15.12.2026 upper box: '' = follow the site's default (WLA account mapping → WLA Account Based, else Axis Indent Based)
  boxType: BoxType | ''; boxOpeningBalance: string; givenSettlement: string; closingBalance: string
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
  return <FormInner key={`${editId ?? 'new'}-${existing ? 'loaded' : 'none'}`} reg={reg} editId={editId} extras={editId ? xs.extras[editId] : undefined} />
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
    atmId: existing?.atmId ?? (prefill.get('atm') ?? ''),
    formName: existing?.formName ?? m.formNames[0],
    date: existing?.date ?? (/^\d{4}-\d{2}-\d{2}$/.test(prefill.get('date') ?? '') && prefill.get('date')! <= todayIso() ? prefill.get('date')! : todayIso()),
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
  const [ack, setAck] = useState<null | { asFranchise: boolean }>(null)
  const [busy, setBusy] = useState(false)
  // Editing a field clears its own error (a stale message stays otherwise until the next submit).
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setErrors((p) => (p[k] ? { ...p, [k]: '' } : p))
  }

  const check = useMemo(() => (f.atmId.trim() ? checkSiteFor(reg.kind, f.atmId) : null), [f.atmId, reg.kind])
  const allowed = useMemo(() => sites.sites.filter((s) => s.siteType === m.siteType).slice(0, 60), [sites, m.siteType])
  const wrongExample = useMemo(() => sites.sites.find((s) => s.siteType === (m.siteType === 'FFM' ? 'SF' : 'FFM'))?.atmId, [sites, m.siteType])
  const lastApproved = useMemo(
    () => (check?.ok ? list.filter((r) => r.atmId === check.snap.atmId && r.locked && r.id !== editId).sort((a, b) => b.date.localeCompare(a.date))[0] : undefined),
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
    void fetchOpeningBalance(reg.kind, atmKey, f.date, list.filter((r) => r.id !== editId)).then((o) => {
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
    <>
      <PageHeader title={title} breadcrumbs={breadcrumbs} />
      <Card className="p-6">
        <EmptyState icon="lock" title="This entry cannot be edited here" description={text} action={action} />
      </Card>
    </>
  )
  if (editId && !existing) return blocked(`${editId} was not found in the ${m.master}.`, <Button variant="secondary" size="sm" onClick={() => navigate(reg.listPath)}>Back to the register</Button>)
  if (existing && existing.status !== 'Draft' && existing.status !== 'Returned for Correction')
    return blocked(
      `${existing.id} is ${existing.status.toLowerCase()}${existing.locked ? ' and locked. Admins can use controlled correction on the record.' : ' and can no longer be edited.'}`,
      <Button variant="secondary" size="sm" onClick={() => navigate(`${reg.listPath}?record=${existing.id}`)}>Open the record</Button>,
    )
  if (!canCreateRole(role)) return blocked(`Your role (${role}) can view ${m.master} records but cannot create entries.`)

  const validate = () => {
    const e: Record<string, string> = {}
    if (!check) e.atmId = 'Enter an ATM ID.'
    else if (!check.ok) e.atmId = check.error
    if (!f.date) e.date = 'Enter the date.'
    if (!f.eodTime) e.eodTime = `Enter the ${timeLabelOf(reg.kind)}.`
    if (f.lastDayTxnCount !== '' && !/^\d+$/.test(f.lastDayTxnCount)) e.lastDayTxnCount = 'Enter a whole number.'
    if (f.lastDayTxnAmount !== '' && (Number.isNaN(Number(f.lastDayTxnAmount)) || Number(f.lastDayTxnAmount) < 0)) e.lastDayTxnAmount = 'Enter a valid amount.'
    if (!(n(f.amount) > 0)) e.amount = `${m.amountLabel} must be more than ₹0.`
    for (const k of (isWla ? ['boxOpeningBalance', 'givenSettlement', 'closingBalance'] as const : ['dailyIndent'] as const)) if (f[k] !== '' && (Number.isNaN(Number(f[k])) || Number(f[k]) < 0)) e[k] = 'Enter a valid amount.'
    setErrors(e)
    return Object.keys(e).length === 0
  }
  const input = () => ({
    atmId: f.atmId, formName: f.formName, date: f.date, lastDate: f.lastDate || lastApproved?.date || '',
    amount: n(f.amount), dailyIndent: n(f.dailyIndent), cashWithdrawal: n(f.cashWithdrawal), openingBalance: isCl ? (rowTotalOrNull(f.cashDetails, 'opening') ?? n(f.openingBalance)) : 0,
    remarks: f.remarks, documents: f.documents,
  })
  const extrasInput = (): CashExtras => ({
    eodTime: f.eodTime, craName: f.craName,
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

  const saveDraft = async () => {
    if (!check?.ok) {
      const msg = check ? check.error : 'Enter an ATM ID.'
      setErrors({ atmId: msg })
      toast.error(msg)
      return
    }
    setBusy(true)
    const res = await master.saveDraftAsync(input(), { id: editId })
    if (!res.ok) {
      setBusy(false)
      return toast.error(res.error)
    }
    const xr = await saveCashExtras(reg.kind, res.id, extrasInput())
    setBusy(false)
    if (!xr.ok) toast.error(`${res.id} saved, but the form details were not: ${xr.error}`)
    toast.success(`Draft ${res.id} saved`)
    navigate(`${reg.listPath}?record=${res.id}`)
  }
  const startSubmit = (asFranchise: boolean) => {
    if (!validate()) return toast.error(check && !check.ok ? check.error : 'Fix the highlighted fields.')
    if (!f.documents.length) {
      setErrors((p) => ({ ...p, documents: 'Attach at least one supporting document (counter slip or proof).' }))
      return toast.error('Attach at least one supporting document (counter slip or proof).')
    }
    setAck({ asFranchise })
  }
  const confirm = async (lang: 'Hindi' | 'English') => {
    const asFranchise = ack?.asFranchise ?? false
    setAck(null)
    setBusy(true)
    const saved = await master.saveDraftAsync(input(), { id: editId, asFranchise })
    if (!saved.ok) {
      setBusy(false)
      return toast.error(saved.error)
    }
    const xr = await saveCashExtras(reg.kind, saved.id, extrasInput())
    if (!xr.ok) {
      setBusy(false)
      toast.error(`${xr.error} (saved as draft ${saved.id})`)
      return navigate(`${reg.listPath}?record=${saved.id}`)
    }
    const res = await master.submitAsync(saved.id, { lang, asFranchise })
    setBusy(false)
    if (!res.ok) {
      toast.error(`${res.error} (saved as draft ${saved.id})`)
      return navigate(`${reg.listPath}?record=${saved.id}`)
    }
    toast.success(`${saved.id} submitted. It now waits for CRM verification.`)
    navigate(`${reg.listPath}?record=${saved.id}`)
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
    <div className="flex flex-col gap-4 pb-8">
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
          {existing.trail.returnReason} Correct the data and resubmit; the acknowledgement is taken again.
        </Alert>
      ) : null}

      {/* client 13.12.2026: Sumit's cash loading form order (frontend-main CashLoadingForm.tsx): ATM & Franchise Information, then the cash grid */}
      <Section
        title="ATM & Franchise Information"
        description="Identification fields come from the site, franchise and bank masters"
        action={
          <span className="flex flex-col items-end gap-1">
            <Tabs inline tabs={BOX_TYPES.map((b) => ({ value: b.value, label: b.label }))} value={boxType} onChange={(v: BoxType) => set('boxType', v)} />
            {!f.boxType && chkSite ? <span className="text-[11px] text-muted">Default from the site's account mapping</span> : null}
          </span>
        }
      >
        <div className="grid gap-3 px-4 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="CRA Name" htmlFor="cash-cra">
              <Select id="cash-cra" value={f.craName} onChange={onSelect((v) => set('craName', v))}>
                <option value="">Select CRA Name</option>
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
            <Field label="ATM ID" required htmlFor="cash-atm" error={check && !check.ok ? undefined : errors.atmId} hint={existing ? 'The ATM cannot change after the entry is created.' : `Only ${m.funding} ATMs are listed${wrongExample ? `; a ${m.otherFunding} ATM such as ${wrongExample} is refused` : ''}.`}>
              <Input id="cash-atm" list="cash-atm-list" value={f.atmId} onChange={onSelect((v) => set('atmId', v))} placeholder="Search ATM ID or site ID" disabled={!!existing} invalid={!!errors.atmId || (!!check && !check.ok)} />
            </Field>
            <datalist id="cash-atm-list">
              {allowed.map((s) => (
                <option key={s.siteId} value={s.atmId}>
                  {s.siteId} · {s.location}
                </option>
              ))}
            </datalist>
        </div>
        <div className="grid gap-3 px-4 pt-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="ATM Location">
              <Input value={snap?.atmLocation ?? ''} readOnly placeholder="—" />
            </Field>
            <Field label="Bank">
              <Input value={snap?.bank ?? ''} readOnly placeholder="—" />
            </Field>
            <Field label="Last Day TXN Count" error={errors.lastDayTxnCount}>
              <Input inputMode="numeric" value={f.lastDayTxnCount} placeholder="--" invalid={!!errors.lastDayTxnCount} onChange={onSelect((v) => set('lastDayTxnCount', v.replace(/[^\d]/g, '')))} />
            </Field>
            <Field label="Last Day TXN Amount (₹)" error={errors.lastDayTxnAmount}>
              <MoneyInput value={f.lastDayTxnAmount === '' ? null : Math.round(Number(f.lastDayTxnAmount) * 100)} invalid={!!errors.lastDayTxnAmount} onChange={(p: number | null) => set('lastDayTxnAmount', p == null ? '' : String(p / 100))} />
            </Field>
        </div>
        <div className={`grid gap-3 px-4 py-3 sm:grid-cols-2 ${isWla ? 'lg:grid-cols-6' : 'lg:grid-cols-5'}`}>
          {isWla ? (
            <>
              <Field label="Opening Balance (₹)" error={errors.boxOpeningBalance} hint={openingTouched ? 'Entered' : openingFrom ? `Previous day's closing balance${openingFrom.date ? ` (${day(openingFrom.date)})` : ''}` : 'Auto-fetched from the previous closing balance'}>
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
            </Field>
          {isWla ? (
            <Field label="Closing Balance (₹)" error={errors.closingBalance} hint="Next day's opening balance">
              {money('closingBalance')}
            </Field>
          ) : null}
            <Field label="Loaded Amount (₹)" required error={errors.amount} hint={isCl ? 'Cash loaded · fills from the Cash Loading row of the grid below' : 'Cash replenished · fills from the Cash Replenishment row of the grid below'}>
              {money('amount')}
            </Field>
            <Field label="Cash in Hand (₹)" hint="Physical cash row of the grid below">
              <Input value={cashInHand == null ? '' : inr(cashInHand)} readOnly placeholder="—" />
            </Field>
          <div className={`sm:col-span-2 ${isWla ? 'lg:col-span-6' : 'lg:col-span-5'}`}>
              {check && !check.ok ? <Alert tone="error">{check.error}</Alert> : null}
              {check?.ok ? <Alert tone="success">{snap?.fundingModel} site. Identification fields are read-only (from the masters).</Alert> : null}
          </div>
        </div>
      </Section>

      <Section title="Cash & Transaction Details" description="Note count per type; Total = count × denomination">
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
      </Section>

      <Section title="Remarks">
        <div className="px-4 py-3">
          <Textarea rows={3} value={f.remarks} onChange={onSelect((v) => set('remarks', v))} placeholder="Enter any discrepancy remarks, custodian notes or cash handling observations..." />
        </div>
      </Section>

      <Section title="Supporting documents" description="Counter slip or proof; any file type, up to 5 MB">
        <div className="px-4 pt-3 pb-3">
          <DropZone label="Upload counter slip or proof" hint="Drop a file here or click to choose · max 5 MB · upload, replace and delete history is kept on the record" busy={busy} onFile={(file) => void addFile(file)} />
        </div>
        <MiniTable
          heads={['Document', 'Size', '']}
          empty="No documents yet. At least one is needed to submit."
          rows={f.documents.map((d) => [
            <span key="n" className="font-medium text-ink">{d.name}</span>,
            fmtSize(d.size),
            <span key="r" className="flex justify-end">
              <Button size="sm" variant="ghost" icon="trash" onClick={() => set('documents', f.documents.filter((x) => x.id !== d.id))}>
                Remove
              </Button>
            </span>,
          ])}
        />
        {errors.documents ? <p className="px-4 pb-3 text-[11px] text-danger-700">{errors.documents}</p> : null}
      </Section>

      <Alert tone="info" title="Acknowledgement on submit">
        Submitting shows the Hindi and English acknowledgement ({ACK_VERSION}); the text, version and time are stored with the record. “Submit as franchise” records the franchise as the maker (as from the mobile app). “Submit (authorised entry)” records you as the maker, so you then cannot verify it.
      </Alert>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="secondary" icon="arrowLeft" onClick={() => navigate(editId ? `${reg.listPath}?record=${editId}` : reg.listPath)}>
          Back
        </Button>
        <span className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" loading={busy} onClick={() => void saveDraft()}>
            Save draft
          </Button>
          <Button variant="secondary" icon="send" disabled={busy} onClick={() => startSubmit(true)}>
            Submit as franchise
          </Button>
          <Button icon="send" disabled={busy} onClick={() => startSubmit(false)}>
            {isCl ? 'Submit Cash Loading' : 'Submit CBR'}
          </Button>
        </span>
      </div>

      {ack ? <AckModal kind={reg.kind} atmId={f.atmId} amount={n(f.amount)} amountLabel={m.amountLabel} onConfirm={(l) => void confirm(l)} onClose={() => setAck(null)} /> : null}
    </div>
  )
}

function AckModal({ kind, atmId, amount, amountLabel, onConfirm, onClose }: { kind: string; atmId: string; amount: number; amountLabel: string; onConfirm: (lang: 'Hindi' | 'English') => void; onClose: () => void }) {
  const [lang, setLang] = useState<'Hindi' | 'English'>('English')
  const [agree, setAgree] = useState(false)
  return (
    <Modal
      open
      size="lg"
      title="Acknowledgement / पावती"
      description={`${kind} · ATM ${atmId} · ${amountLabel} ${inr(amount)}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button icon="send" disabled={!agree} onClick={() => onConfirm(lang)}>
            Confirm and submit
          </Button>
        </>
      }
    >
      <AckBlock lang={lang} onLang={setLang} checked={agree} onChecked={setAgree} />
    </Modal>
  )
}
