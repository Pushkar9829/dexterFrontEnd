// Live (backend) views for the franchise app, in Sumit's visual style: the site journey up to the operations handover,
// Legal documents (LOI / Agreement / Affidavit / PVC / KYC), and the Accounts sub-modules (settlement, payout, SD, GST,
// CLF). Every value comes from the franchise self-service API (/my/*); nothing here is mock data.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, CheckCircle2, Circle, Clock, Lock, Upload, RefreshCw } from 'lucide-react'
import {
  getJourney,
  getLegalDocs,
  getMyAccounts,
  getMyFinance,
  uploadSignedCopy,
  type Journey,
  type JourneySite,
  type LegalDoc,
  type MyAccount,
  type FinRecord,
  type Cell,
} from '../data/franchiseApi'

// ── helpers ──
export function useLoad<T>(fn: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const run = useCallback(() => {
    setLoading(true)
    setError('')
    fn()
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : 'Could not load'))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(run, [run])
  return { data, error, loading, reload: run }
}
const fmt = (iso?: string) =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : ''
/** Finance amounts are stored in paise. */
const inr = (paise?: number) => (paise ? `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—')

const GOOD = /^(done|complete|completed|approved|verified|mapped|live|registered|shared|uploaded|handed over)/i
const BAD = /(reject|resubmission|correction|incomplete|action required|failed)/i
export function Pill({ v, tone }: { v?: string; tone?: Cell }) {
  const s = v || 'Pending'
  const cls =
    tone === 'Done' || GOOD.test(s) || / verified$| mapped$/i.test(s)
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : BAD.test(s)
        ? 'bg-red-50 text-red-700 border-red-200'
        : /lock/i.test(s)
          ? 'bg-slate-100 text-slate-500 border-slate-200'
          : 'bg-amber-50 text-amber-700 border-amber-200'
  return <span className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${cls}`}>{s}</span>
}

export function SubHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
      <div className="flex items-center gap-2.5">
        <button onClick={onBack} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15" aria-label="Back">
          <ArrowLeft size={16} />
        </button>
        <h2 className="font-bold text-base">{title}</h2>
      </div>
      {right}
    </div>
  )
}

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3 text-xs ${className}`}>{children}</div>
}
function Row({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 last:border-0">
      <span className="text-slate-500">{k}</span>
      <span className="font-semibold text-slate-800 text-right">{v || '—'}</span>
    </div>
  )
}
function State({ loading, error, empty, reload }: { loading: boolean; error: string; empty?: boolean; reload: () => void }) {
  if (loading)
    return (
      <Card>
        <p className="text-slate-500">Loading…</p>
      </Card>
    )
  if (error)
    return (
      <Card>
        <p className="text-red-600 font-semibold">{error}</p>
        <button onClick={reload} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold text-[11px]">
          Try again
        </button>
      </Card>
    )
  if (empty)
    return (
      <Card>
        <p className="text-slate-500">Nothing here yet for your franchise.</p>
      </Card>
    )
  return null
}

// ══════════════ Site journey ══════════════
type Step = { title: string; state: Cell; detail?: string; sub?: string }
const cellOf = (ok: boolean, started: boolean): Cell => (ok ? 'Done' : started ? 'In Progress' : 'Pending')

export function journeySteps(j: Journey, s: JourneySite): Step[] {
  const app = j.application
  const kyc = j.kyc
  const legalDone = (['LOI', 'Agreement', 'Affidavit', 'KYC', 'PVC'] as const).filter((k) => s.legal[k]?.final === 'Complete')
  const inst = s.installation
  const h = s.handover
  const loiIdx = s.loiStages.indexOf(s.loiStage)
  const clfIdx = s.clfStages.indexOf(s.clfStage)
  return [
    {
      title: 'Registration submitted',
      state: 'Done',
      detail: app ? `${app.appId} · ${fmt(app.submittedAt)}` : 'Registered before the app',
      sub: app?.status,
    },
    {
      title: 'KYC verification',
      state: kyc ? cellOf(kyc.status === 'Approved', true) : 'Done',
      detail: kyc ? `${kyc.caseId}${kyc.decidedAt ? ` · ${fmt(kyc.decidedAt)}` : ''}` : undefined,
      sub: kyc?.status ?? 'Verified',
    },
    {
      title: 'Franchise approved & site created',
      state: 'Done',
      detail: `${s.siteId}${app?.approvedAt ? ` · ${fmt(app.approvedAt)}` : ''}`,
    },
    {
      title: 'LOI signing & verification',
      state: s.cells?.loi ?? cellOf(s.loiStage === 'LOI Verified', loiIdx > 0),
      detail: `Stage ${loiIdx + 1} of ${s.loiStages.length}`,
      sub: s.loiStage,
    },
    {
      title: 'Legal documents',
      state: s.cells?.legal ?? cellOf(legalDone.length === 5, legalDone.length > 0),
      detail: `${legalDone.length} of 5 complete (LOI, Agreement, Affidavit, KYC, PVC)`,
    },
    {
      title: 'Settlement (WLA) account',
      state: s.cells?.settlement ?? 'Pending',
      detail: s.accounts.settlement
        ? `${s.accounts.settlement.bank ?? ''} ${s.accounts.settlement.type ? `· ${s.accounts.settlement.type}` : ''}`
        : undefined,
      sub: s.accounts.settlement?.approval,
    },
    {
      title: 'Payout account',
      state: s.cells?.payout ?? 'Pending',
      detail: s.accounts.payout?.bank,
      sub: s.accounts.payoutChangePending ? 'Change request pending' : s.accounts.payout?.status,
    },
    { title: 'Security deposit', state: cellOf(/complete|approved/i.test(s.sd), !/not started|pending/i.test(s.sd)), sub: s.sd },
    {
      title: 'Cash loading fund (CLF)',
      state: s.cells?.clf ?? cellOf(clfIdx === s.clfStages.length - 1, clfIdx > 0),
      detail: `Stage ${clfIdx + 1} of ${s.clfStages.length}`,
      sub: s.clfStage,
    },
    {
      title: 'Site installation',
      state: s.cells?.project ?? (inst ? 'In Progress' : 'Locked'),
      detail: inst ? `${inst.installId} · ${inst.status}` : 'Opens once the LOI is verified',
      sub: inst?.locked ? `Approved ${fmt(inst.approvedAt)}` : inst?.approval,
    },
    {
      title: 'ATM live & first transaction',
      state: s.cells?.firstTxn ?? 'Pending',
      detail: s.atmId ? `ATM ID ${s.atmId}` : 'ATM ID not generated yet',
    },
    {
      title: 'Apna App registration',
      state: s.apnaApp.registered ? 'Done' : inst?.locked ? 'In Progress' : 'Pending',
      detail: s.apnaApp.registered ? `User ${s.apnaApp.userId ?? ''}` : undefined,
      sub: s.apnaApp.registered ? `${s.apnaApp.sharedStatus ?? ''} · ${fmt(s.apnaApp.at)}` : undefined,
    },
    {
      title: 'Cash loading register',
      state: s.cashRegister ? 'Done' : 'Pending',
      detail: s.cashRegister ? `Mapped ${fmt(s.cashRegister.mappedAt)}` : undefined,
    },
    {
      title: 'Handover to Operations',
      state: s.cells?.handover ?? (h?.status === 'Completed' ? 'Done' : h ? 'In Progress' : 'Pending'),
      detail: h?.operationsExecutive
        ? `Operations: ${h.operationsExecutive}`
        : 'After installation approval, first transaction and Apna App',
      sub: h?.status === 'Completed' ? `Taken over ${fmt(h.takenOverAt)}` : h?.assignedAt ? `Assigned ${fmt(h.assignedAt)}` : undefined,
    },
  ]
}

function StepIcon({ state }: { state: Cell }) {
  if (state === 'Done') return <CheckCircle2 size={18} className="text-emerald-600" />
  if (state === 'In Progress') return <Clock size={18} className="text-amber-500" />
  if (state === 'Locked') return <Lock size={16} className="text-slate-400" />
  return <Circle size={18} className="text-slate-300" />
}

export function JourneyTimeline({ journey, site }: { journey: Journey; site: JourneySite }) {
  const steps = journeySteps(journey, site)
  const done = steps.filter((s) => s.state === 'Done').length
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="font-black text-[#061D52] text-sm block">{site.siteId}</span>
          <span className="text-[10px] text-slate-500">
            {site.location || '—'}
            {site.atmId ? ` · ATM ${site.atmId}` : ''}
          </span>
        </div>
        <Pill v={site.status} />
      </div>
      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-[#1453CA] to-emerald-500"
          style={{ width: `${Math.round((done / steps.length) * 100)}%` }}
        />
      </div>
      <p className="text-[10px] text-slate-500 font-semibold">
        {done} of {steps.length} steps done{site.openTasks ? ` · ${site.openTasks} open with Dexter teams` : ''}
      </p>
      <ol className="relative ml-2 border-l-2 border-slate-100 space-y-3 pt-1">
        {steps.map((st, i) => (
          <li key={i} className="ml-4">
            <span className="absolute -left-[10px] flex h-5 w-5 items-center justify-center rounded-full bg-white">
              <StepIcon state={st.state} />
            </span>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className={`font-bold ${st.state === 'Locked' ? 'text-slate-400' : 'text-slate-800'}`}>
                  {i + 1}. {st.title}
                </p>
                {st.detail && <p className="text-[10px] text-slate-500">{st.detail}</p>}
              </div>
              <Pill v={st.sub || st.state} tone={st.state} />
            </div>
          </li>
        ))}
      </ol>
    </Card>
  )
}

/** Whole-franchise journey: application + KYC, then one timeline per site. */
export function JourneyView({ onBack, siteId }: { onBack: () => void; siteId?: string }) {
  const { data, error, loading, reload } = useLoad(getJourney)
  const items = (data?.items ?? []).filter((s) => !siteId || s.siteId === siteId)
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader
        title={siteId ? `Site Journey · ${siteId}` : 'Site Journey'}
        onBack={onBack}
        right={
          <button onClick={reload} aria-label="Refresh" className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
            <RefreshCw size={14} />
          </button>
        }
      />
      <State loading={loading} error={error} empty={!!data && items.length === 0} reload={reload} />
      {data && !siteId && (
        <Card>
          <span className="font-black text-[#061D52] text-sm">Registration & KYC</span>
          <Row
            k="Application"
            v={
              data.application ? (
                <>
                  {data.application.appId} <Pill v={data.application.status} />
                </>
              ) : (
                'Registered before the app'
              )
            }
          />
          {data.application && <Row k="Submitted" v={fmt(data.application.submittedAt)} />}
          {data.application?.approvedAt && <Row k="Approved" v={fmt(data.application.approvedAt)} />}
          {data.application && <Row k="GST certificate" v={<Pill v={data.application.gst} />} />}
          <Row
            k="KYC case"
            v={
              data.kyc ? (
                <>
                  {data.kyc.caseId} <Pill v={data.kyc.status} />
                </>
              ) : (
                'Verified'
              )
            }
          />
        </Card>
      )}
      {data && items.map((s) => <JourneyTimeline key={s.siteId} journey={data} site={s} />)}
    </div>
  )
}

// ══════════════ Legal ══════════════
const KIND_OF: Record<string, LegalDoc['kind']> = { loi: 'LOI', agreement: 'AGR', affidavit: 'AFF', pvc: 'PVC', kyc: 'KYC' }
const TITLE_OF: Record<string, string> = {
  loi: 'Letter of Intent (LOI)',
  agreement: 'Franchise Agreement',
  affidavit: 'Affidavit',
  pvc: 'Police Verification (PVC)',
  kyc: 'KYC Documents',
}

/** One legal document type across the franchise's sites: status, versions, courier, and the signed-copy upload. */
export function LegalDocsLive({ sub, onBack }: { sub: 'loi' | 'agreement' | 'affidavit' | 'pvc'; onBack: () => void }) {
  const { data, error, loading, reload } = useLoad(getLegalDocs)
  const docs = (data ?? []).filter((d) => d.kind === KIND_OF[sub])
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const target = useRef<string>('')
  const pick = (docId: string) => {
    target.current = docId
    fileRef.current?.click()
  }
  const onFile = async (f?: File | null) => {
    if (!f || !target.current) return
    setBusy(target.current)
    setMsg('')
    try {
      await uploadSignedCopy(target.current, f)
      setMsg('Signed copy uploaded — Legal will review it.')
      reload()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Upload failed')
    } finally {
      setBusy('')
      if (fileRef.current) fileRef.current.value = ''
    }
  }
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title={TITLE_OF[sub]} onBack={onBack} />
      <input ref={fileRef} type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      {msg && (
        <Card>
          <p className="font-semibold text-blue-700">{msg}</p>
        </Card>
      )}
      <State loading={loading} error={error} empty={!!data && docs.length === 0} reload={reload} />
      {docs.map((d) => {
        const canUpload = !['Under Review', 'Approved'].includes(d.status)
        const last = d.uploads?.[d.uploads.length - 1]
        const courier = d.couriers?.[d.couriers.length - 1]
        return (
          <Card key={d.docId}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-black text-[#061D52] block">Site {d.siteId}</span>
                <span className="text-[10px] text-slate-500">
                  {d.docId}
                  {d.atmId ? ` · ATM ${d.atmId}` : ''}
                </span>
              </div>
              <Pill v={d.status} />
            </div>
            <Row k="Version" v={d.version ? String(d.version).replace(/^v?/, 'v') : '—'} />
            {d.dueDate && <Row k="Due date" v={fmt(d.dueDate)} />}
            {d.instructions && <Row k="Instructions" v={d.instructions} />}
            {d.feedback && <Row k="Legal feedback" v={<span className="text-red-600">{d.feedback}</span>} />}
            {last && (
              <Row
                k="Your last upload"
                v={
                  <>
                    {last.file} {last.decision ? <Pill v={last.decision} /> : null}
                  </>
                }
              />
            )}
            {last?.reason && <Row k="Reason" v={<span className="text-red-600">{last.reason}</span>} />}
            {courier && <Row k="Courier" v={`${courier.direction} · ${courier.courier} ${courier.awb} · ${courier.status}`} />}
            {canUpload ? (
              <button
                disabled={busy === d.docId}
                onClick={() => pick(d.docId)}
                className="w-full mt-1 py-2 rounded-xl bg-blue-600 text-white font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                <Upload size={13} /> {busy === d.docId ? 'Uploading…' : 'Upload signed copy'}
              </button>
            ) : (
              <p className="text-[10px] text-slate-500">
                {d.status === 'Approved' ? 'Verified by Dexter Legal.' : 'Under review by Dexter Legal — the file cannot be replaced now.'}
              </p>
            )}
          </Card>
        )
      })}
    </div>
  )
}

/** KYC: case status, each document's review, and the franchise's KYC legal documents per site. */
export function KycLive({ onBack }: { onBack: () => void }) {
  const j = useLoad(getJourney)
  const kyc = j.data?.kyc
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title="KYC Verification" onBack={onBack} />
      <State loading={j.loading} error={j.error} reload={j.reload} />
      {j.data && (
        <Card>
          <span className="font-black text-[#061D52] text-sm">KYC case</span>
          {kyc ? (
            <>
              <Row k="Case" v={kyc.caseId} />
              <Row k="Status" v={<Pill v={kyc.status} />} />
              <Row k="Submitted" v={fmt(kyc.submittedAt)} />
              {kyc.decidedAt && <Row k="Decided" v={fmt(kyc.decidedAt)} />}
              <div className="pt-1 space-y-1.5">
                {kyc.docs.map((d) => (
                  <div key={d.type} className="flex items-start justify-between gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50">
                    <div>
                      <span className="font-bold text-slate-800 block">{d.type}</span>
                      {d.reason && <span className="text-[10px] text-red-600">{d.reason}</span>}
                    </div>
                    <Pill v={d.review} />
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-slate-500">Your KYC was completed before the app was used — no open case.</p>
          )}
          {j.data.items.map((s) => (
            <Row
              key={s.siteId}
              k={`Site ${s.siteId} — KYC document`}
              v={<Pill v={s.legal.KYC.final === 'Complete' ? 'Complete' : s.legal.KYC.upload} />}
            />
          ))}
        </Card>
      )}
    </div>
  )
}

// ══════════════ Accounts ══════════════
export function AccountLive({ kind, onBack }: { kind: 'settlement' | 'payout'; onBack: () => void }) {
  const { data, error, loading, reload } = useLoad(getMyAccounts)
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title={kind === 'settlement' ? 'Settlement Account' : 'Payout Account'} onBack={onBack} />
      <State loading={loading} error={error} empty={!!data && data.length === 0} reload={reload} />
      {(data ?? []).map((a: MyAccount) => {
        const m = kind === 'settlement' ? a.account : a.payout
        return (
          <Card key={a.siteId}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="font-black text-[#061D52] block">Site {a.siteId}</span>
                <span className="text-[10px] text-slate-500">
                  {a.atmId ? `ATM ${a.atmId}` : 'ATM ID not generated yet — mapped by Site ID'}
                </span>
              </div>
              <Pill v={kind === 'settlement' ? (a.account?.approval ?? 'Not mapped') : (a.payout?.status ?? 'Not mapped')} />
            </div>
            {m ? (
              kind === 'settlement' && a.account ? (
                <>
                  <Row k="Type" v={a.account.type} />
                  <Row k="Bank" v={a.account.bank} />
                  <Row k="Account holder" v={a.account.holder} />
                  <Row k="Account no." v={a.account.accountNo} />
                  <Row k="IFSC" v={a.account.ifsc} />
                  <Row k="Mapped on" v={fmt(a.account.mappedOn)} />
                </>
              ) : (
                a.payout && (
                  <>
                    <Row k="Bank" v={a.payout.bank} />
                    <Row k="Account no." v={a.payout.accountNo} />
                    <Row k="IFSC" v={a.payout.ifsc} />
                    {a.payoutChangePending && <Row k="Change request" v={<Pill v="Pending approval" />} />}
                  </>
                )
              )
            ) : (
              <p className="text-slate-500">Dexter Finance has not mapped this account yet.</p>
            )}
          </Card>
        )
      })}
    </div>
  )
}

const sdAmount = (r: FinRecord) => Number(r.data.amount ?? r.data.fundAmount ?? r.data.sdAmount ?? 0)
export function SecurityDepositLive({ onBack }: { onBack: () => void }) {
  const recs = useLoad(() => getMyFinance('security-deposits'))
  const j = useLoad(getJourney)
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title="Security Deposit" onBack={onBack} />
      {j.data && (
        <Card>
          <span className="font-black text-[#061D52] text-sm">Site-wise status</span>
          {j.data.items.map((s) => (
            <Row key={s.siteId} k={s.siteId} v={<Pill v={s.sd} />} />
          ))}
        </Card>
      )}
      <State loading={recs.loading} error={recs.error} empty={!!recs.data && recs.data.length === 0} reload={recs.reload} />
      {(recs.data ?? []).map((r) => (
        <Card key={r.recordId}>
          <div className="flex items-center justify-between">
            <span className="font-black text-[#061D52]">{r.recordId}</span>
            <Pill v={r.status} />
          </div>
          <Row k="Site / ATM" v={[r.siteId, r.atmId].filter(Boolean).join(' · ')} />
          <Row k="Amount" v={inr(sdAmount(r))} />
          <Row k="UTR / Txn no." v={r.data.txnNumber ?? r.data.utr ?? r.data.utrNo} />
          <Row k="Date" v={fmt(r.data.paymentDate ?? r.data.date ?? r.createdAt)} />
        </Card>
      ))}
    </div>
  )
}

export function GstLive({ onBack }: { onBack: () => void }) {
  const { data, error, loading, reload } = useLoad(() => getMyFinance('gst-invoices'))
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title="GST Invoices" onBack={onBack} />
      <State loading={loading} error={error} empty={!!data && data.length === 0} reload={reload} />
      {(data ?? []).map((r) => (
        <Card key={r.recordId}>
          <div className="flex items-center justify-between">
            <span className="font-black text-[#061D52]">{r.data.invoiceNumber ?? r.recordId}</span>
            <Pill v={r.status} />
          </div>
          <Row k="Site / ATM" v={[r.siteId, r.atmId].filter(Boolean).join(' · ')} />
          <Row k="Month" v={r.data.month ?? r.data.period} />
          <Row k="Basic amount" v={inr(Number(r.data.basicAmount ?? 0))} />
          <Row k="GST rate" v={r.data.gstRatePct != null ? `${r.data.gstRatePct}%` : ''} />
          <Row k="Invoice / payment" v={[r.data.invoiceStatus, r.data.paymentStatus].filter(Boolean).join(' · ')} />
        </Card>
      ))}
    </div>
  )
}

export function ClfLive({ onBack }: { onBack: () => void }) {
  const { data, error, loading, reload } = useLoad(getJourney)
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <SubHeader title="Cash Loading Fund (CLF)" onBack={onBack} />
      <State loading={loading} error={error} empty={!!data && data.items.length === 0} reload={reload} />
      {(data?.items ?? []).map((s) => {
        const idx = s.clfStages.indexOf(s.clfStage)
        return (
          <Card key={s.siteId}>
            <div className="flex items-center justify-between">
              <span className="font-black text-[#061D52]">Site {s.siteId}</span>
              <Pill v={s.clfStage} />
            </div>
            <div className="flex gap-1">
              {s.clfStages.map((st, i) => (
                <div key={st} title={st} className={`h-1.5 flex-1 rounded-full ${i <= idx ? 'bg-emerald-500' : 'bg-slate-200'}`} />
              ))}
            </div>
            {(s.clf ?? []).length === 0 && <p className="text-slate-500">No CLF request yet.</p>}
            {(s.clf ?? []).map((c) => (
              <div key={c.recordId} className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold">{c.recordId}</span>
                  <Pill v={c.status} />
                </div>
                <Row k="Amount" v={inr(c.amount)} />
                <Row k="UTR" v={c.utr} />
                <Row k="Payment date" v={fmt(c.paymentDate)} />
              </div>
            ))}
            {s.cashRegister && <Row k="Cash loading register" v={<Pill v={`Mapped ${fmt(s.cashRegister.mappedAt)}`} />} />}
          </Card>
        )
      })}
    </div>
  )
}
