// Failed transactions: my disputes (returned / open first) → one dispute → "Raise a dispute" in 3 steps.
// Same data, validation (validateFtd) and API (raiseFtdAsync) as v1 (MobileFailedTxnScreen).
import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, CheckCircle2, Plus, RotateCcw, SearchX, Send } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { apiEnabled, uploadFile } from '@/lib/api'
import { BANK_RECIPIENTS, raiseFtd, raiseFtdAsync, useFailedTxnDisputes, validateFtd, type FtdInput } from '@/data/failedTxnDisputes'
import { atmInfo, atmOptions } from '@/modules/operations/recon/atmDirectory'
import { rupees } from '@/modules/operations/recon/util'
import { useMyScope } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useActionAccess, useMobileNav, useView } from '../nav'
import { MActionBar, MBanner, MButton, MConfirm, MEmpty, MHero, MList, MPill, MRow, MScreen, MSearch } from '../ui'
import { MSteps } from './complaints/parts'
import { CustomerStep, ReviewStep, STEP_KEYS, TxnStep, machineTypeOf } from './failedTxns/RaiseSteps'
import { DisputeRecord, ftdTone } from './failedTxns/DisputeRecord'
import { fmtDayTime } from '@/lib/format'

const STEPS = ['txn', 'customer', 'review'] as const
type Step = (typeof STEPS)[number]
const blank = (atmId: string): FtdInput => ({
  raisedVia: 'Franchise Mobile',
  atmId,
  machineType: 'ATM',
  txnType: 'Withdrawal - Card',
  txnId: '',
  utr: '',
  txnDate: new Date().toISOString().slice(0, 10),
  txnTime: '',
  customerName: '',
  customerMobile: '',
  accountNo: '',
  bankName: '',
  ifscCode: '',
  cardDetails: '',
  branch: '',
  rrn: '',
  amount: 0,
  remarks: '',
  recipient: BANK_RECIPIENTS[0],
})
const rank = (s: string) => (s === 'Returned for Correction' ? 0 : ['Closed', 'Resolved', 'Rejected'].includes(s) ? 2 : 1)

export default function FailedTxns() {
  const { frId, sites } = useMyScope()
  const atms = useMemo(
    () => [...new Set([...sites.map((s) => s.atmId), ...atmOptions().filter((a) => atmInfo(a).franchiseId === frId)])],
    [sites, frId],
  )
  const all = useFailedTxnDisputes()
  const toast = useToast()
  const navigate = useNavigate()
  const { state } = useLocation()
  const { setParams } = useMobileNav()
  const v = useView<'list' | 'record' | 'new'>('list')
  // RBAC: raising = Failed txns dispute · Raise (the server also takes Verify); legacy: always shown, as today
  const canRaise = useActionAccess()('ops.field-dispute', ['Raise', 'Verify'], true)
  const defaultAtm = atms.find((a) => atmInfo(a).funding === 'Self Funding') ?? atms[0] ?? ''
  const [form, setForm] = useState<FtdInput>(() => blank(defaultAtm))
  const f = form.atmId ? form : { ...form, atmId: defaultAtm }
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [slip, setSlip] = useState<File | null>(null)
  const [newId, setNewId] = useState('')
  const [q, setQ] = useState('')
  const info = useMemo(() => atmInfo(f.atmId), [f.atmId])
  const set = <K extends keyof FtdInput>(k: K, val: FtdInput[K]) =>
    setForm((x) => ({ ...(x.atmId ? x : { ...x, atmId: defaultAtm }), [k]: val }))
  const mine = useMemo(
    () =>
      all
        .filter((r) => r.franchiseName === info.franchiseName || r.raisedBy === `Franchise: ${info.franchiseName}`)
        .sort((a, b) => rank(a.status) - rank(b.status) || b.createdAt.localeCompare(a.createdAt)),
    [all, info.franchiseName],
  )

  if (v.view === 'record') {
    const r = mine.find((x) => x.id === v.id)
    return r ? (
      <DisputeRecord r={r} />
    ) : (
      <MScreen>
        <MEmpty
          title="Dispute not found"
          text="It may belong to another franchise. Go back to your disputes."
          action={
            <MButton variant="soft" onClick={v.close}>
              Back to my disputes
            </MButton>
          }
        />
      </MScreen>
    )
  }

  if (v.view === 'new' && canRaise) {
    const step: Step = (STEPS as readonly string[]).includes(v.id ?? '') ? (v.id as Step) : 'txn'
    const idx = STEPS.indexOf(step)
    const next = () => {
      const all = validateFtd(f)
      const mineErr = Object.fromEntries(
        Object.entries(all).filter(([k]) => (STEP_KEYS[step as 'txn' | 'customer'] as readonly string[]).includes(k)),
      )
      setErrors(mineErr)
      if (!Object.keys(mineErr).length) v.open('new', STEPS[idx + 1])
    }
    const submit = async () => {
      const e = validateFtd(f)
      if (Object.keys(e).length) {
        setAsk(false)
        return setErrors({ ...e, form: `Please fix: ${Object.values(e).join(', ')}.` })
      }
      setBusy(true)
      const g = { ...f, machineType: machineTypeOf(f) }
      let slipFileId: string | undefined
      try {
        // the slip itself is uploaded first; the dispute stores its file id (same as the CRM form)
        if (apiEnabled && slip) slipFileId = (await uploadFile(slip, { entity: 'FailedTxnDispute' })).fileId
      } catch (x) {
        setBusy(false)
        setAsk(false)
        return setErrors({ form: `The slip could not be uploaded: ${x instanceof Error ? x.message : 'please try again'}` })
      }
      const res = apiEnabled
        ? await raiseFtdAsync(g, { franchiseActor: info.franchiseName, slipFileId })
        : raiseFtd(g, { franchiseActor: info.franchiseName })
      setBusy(false)
      setAsk(false)
      if (!res.ok) return setErrors({ form: res.error })
      setForm(blank(f.atmId))
      setSlip(null)
      setErrors({})
      setNewId(res.id ?? '')
      toast.success('Dispute raised', res.id ? `Dispute ${res.id} is with CRM for verification.` : undefined)
      if ((state as { inApp?: boolean } | null)?.inApp) navigate(-(idx + 1))
      else setParams({ view: null, id: null })
    }
    return (
      <MScreen>
        <MSteps steps={['Transaction', 'Customer', 'Review']} index={idx} />
        {step === 'txn' ? (
          <TxnStep f={f} set={set} errors={errors} atms={atms} />
        ) : step === 'customer' ? (
          <CustomerStep f={f} set={set} errors={errors} onSlip={(x) => (setSlip(x), set('txnSlipName', x?.name))} />
        ) : (
          <ReviewStep f={f} errors={errors} />
        )}
        <MActionBar>
          <MButton variant="secondary" icon={ArrowLeft} onClick={v.close} className="w-28 shrink-0">
            Back
          </MButton>
          {step === 'review' ? (
            <MButton block icon={Send} onClick={() => setAsk(true)}>
              Submit dispute
            </MButton>
          ) : (
            <MButton block icon={ArrowRight} onClick={next}>
              Next
            </MButton>
          )}
        </MActionBar>
        <MConfirm
          open={ask}
          title="Submit this dispute?"
          text={`${rupees(f.amount)} at ATM ${f.atmId} for ${f.customerName}. CRM will verify it before the bank is emailed.`}
          confirmLabel="Submit dispute"
          busy={busy}
          onConfirm={() => void submit()}
          onClose={() => setAsk(false)}
        />
      </MScreen>
    )
  }

  const returned = mine.filter((r) => r.status === 'Returned for Correction').length
  const open = mine.filter((r) => rank(r.status) < 2).length
  const t = q.toLowerCase().trim()
  const shown = t ? mine.filter((r) => [r.id, r.atmId, r.rrn, r.customerName].some((x) => x.toLowerCase().includes(t))) : mine
  return (
    <MScreen>
      <MHero
        tone={returned ? 'amber' : 'brand'}
        icon={RotateCcw}
        eyebrow={`${info.franchiseName} · ${info.funding}`}
        title={open ? `${open} dispute${open === 1 ? '' : 's'} in progress` : 'No open disputes'}
        subtitle={
          returned
            ? `${returned} returned for correction. CRM will call you.`
            : 'Raise a dispute when a customer was debited but the transaction failed.'
        }
      />
      {newId ? (
        <MBanner
          tone="success"
          title={`Dispute ${newId} raised`}
          action={
            <MButton size="md" variant="secondary" onClick={() => (v.open('record', newId), setNewId(''))}>
              Open it
            </MButton>
          }
        >
          It is waiting for CRM verification.
        </MBanner>
      ) : null}
      {mine.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Dispute ID, ATM, RRN or customer" /> : null}
      {shown.length ? (
        <MList>
          {shown.map((r) => (
            <MRow
              key={r.id}
              icon={rank(r.status) === 2 ? CheckCircle2 : RotateCcw}
              tone={ftdTone(r.status)}
              title={
                <>
                  {r.id} <span className="font-normal text-slate-500">· {rupees(r.amount)}</span>
                </>
              }
              subtitle={`${r.atmId} · ${r.customerName || '—'} · ${fmtDayTime(r.createdAt)}`}
              right={<MPill tone={ftdTone(r.status)}>{r.status === 'Returned for Correction' ? 'Returned' : r.status}</MPill>}
              onClick={() => v.open('record', r.id)}
            />
          ))}
        </MList>
      ) : t ? (
        <MEmpty icon={SearchX} title="No disputes match" text="Change the search to see more." />
      ) : (
        <MEmpty
          icon={RotateCcw}
          title={`No disputes for ${info.franchiseName} yet`}
          text="Disputes you raise show here with their progress."
        />
      )}
      {canRaise ? (
        <MActionBar>
          <MButton block icon={Plus} onClick={() => (setErrors({}), v.open('new', 'txn'))}>
            Raise a dispute
          </MButton>
        </MActionBar>
      ) : null}
    </MScreen>
  )
}
