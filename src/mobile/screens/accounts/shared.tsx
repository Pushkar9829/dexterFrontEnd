// Accounts: one data hook over every register the v1 Accounts screen reads (same stores, same scoping), plus the
// small helpers and local UI bits the kit does not have (checkbox, password field, copy button).
import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Eye, EyeOff } from 'lucide-react'
import { ApiError, apiEnabled, get } from '@/lib/api'
import { useClfRecords } from '@/data/financeClf'
import { periodLabel, canWithdrawWla, useWlaStatements } from '@/data/wlaStatements'
import { useTdsLetters } from '@/data/tdsLetters'
import { gstStore, type GstRecord } from '@/data/financeGst'
import { useSecurityDeposits } from '@/data/financeSdStore'
import { useAcChangeRequests } from '@/data/financeSettlementBank'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { dossierFor } from '@/data/franchises'
import { fmtDate, useMobileUser, useMyScope } from '@/mobile/data/mobileSession'
import { myFinanceApiOn, myFinanceLoader, myFinanceSummary } from '@/data/myFinanceApi'
import { cx, MInput } from '@/mobile/ui'

export type AccountsView =
  | 'hub'
  | 'settlement'
  | 'payout'
  | 'bank-request'
  | 'clf'
  | 'clf-item'
  | 'clf-new'
  | 'wla'
  | 'tds'
  | 'limit'
  | 'gst'
  | 'gst-month'
  | 'gst-new'
  | 'sd'
  | 'sd-new'

/** What useView<AccountsView>() returns; passed to the parts so they can open / close inner views. */
export type AccountsNav = {
  view: AccountsView
  id: string | null
  open: (v: AccountsView, id?: string | number) => void
  close: () => void
}

/** Backend refusal → one readable line (validation issues listed). Same as v1. */
export const finErr = (e: unknown) => {
  if (e instanceof ApiError) {
    const issues = Array.isArray(e.details)
      ? (e.details as { path?: string; message?: string }[]).map((i) => `${i.path ? `${i.path}: ` : ''}${i.message ?? ''}`).join('; ')
      : ''
    return issues ? `${e.message} — ${issues}` : e.message
  }
  return e instanceof Error ? e.message : 'The server refused the submission.'
}
export const num = (v: string | number | undefined) => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0
// Account numbers from /my/accounts arrive already masked (••••1234): show them as they are.
export const maskNo = (n?: string) =>
  n && /[•*X]/.test(n) ? n : n && n.length > 6 ? `${n.slice(0, 4)}${'*'.repeat(Math.max(2, n.length - 6))}${n.slice(-2)}` : n || '—'
export const ddmmyyyy = (iso: string) =>
  /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : iso
/** Show a date as 03 Dec 2026 (accepts yyyy-mm-dd, dd-mm-yyyy or a full ISO time). */
export const showDate = (d?: string) => {
  const m = d ? /^(\d{2})-(\d{2})-(\d{4})$/.exec(d) : null
  return fmtDate(m ? `${m[3]}-${m[2]}-${m[1]}` : d)
}
export const rs = (n: number, paise = false) =>
  `₹${n.toLocaleString('en-IN', paise ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)}`
export const MOBILE_TAG = '[App]'
/** GST submission files are kept in the record remark: "[App] signed=..|gstr2b=..|docs=a,b|note=..". */
export function parseGstRemark(r: string) {
  const m = r.startsWith(MOBILE_TAG) ? r.slice(MOBILE_TAG.length).trim() : ''
  const get = (k: string) => (m.split('|').find((p) => p.startsWith(`${k}=`)) ?? '').slice(k.length + 1)
  return { signed: get('signed'), gstr2b: get('gstr2b'), docs: get('docs') ? get('docs').split(',') : [], note: get('note') }
}

/** "2026-10" → "Oct 2026" (other values as they are). */
export const monthText = (m?: string) => (m && /^\d{4}-\d{2}$/.test(m) ? periodLabel(m) : m || '—')
export const ACC_RE = /^\d{9,18}$/
export const IFSC_RE = /^[A-Z]{4}[A-Z0-9]{7}$/
export const digits = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max)
export const upperCode = (v: string, max: number) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, max)

/** Record status in the words of the admin registers (GST, CLF and security deposits are checked in two stages). */
export const finLabel = (status: string) =>
  (({ Submitted: 'Pending at Finance', Verified: 'Pending at Admin' }) as Record<string, string>)[status] ?? status
export const finTone = (label: string): 'emerald' | 'rose' | 'slate' | 'amber' =>
  /^(approved|reconciled|verified)$/i.test(label)
    ? 'emerald'
    : /reject|disputed/i.test(label)
      ? 'rose'
      : /draft|refunded/i.test(label)
        ? 'slate'
        : 'amber'

export type ClfItem = {
  clfReference: string
  atmId: string
  depositAmount: number
  depositDate: string
  txnId: string
  /** Pending at Finance / Pending at Admin / Approved / Rejected / Draft */
  status: string
  rejectReason?: string
  clfCount: string
  paymentType: string
  transferTime: string
  settlementBank: string
  hpyCode: string
  hpyAccount: string
  senderName: string
  senderContact: string
  senderAccountNumber: string
  senderIfsc: string
  returnDate: string
  returnUtr: string
}
/** GST Invoice Status of the admin register, plus Rejected (from the record status). */
export type GstStatus = 'Pending at Franchise' | 'Pending at Team' | 'Approved' | 'Reconciled' | 'Rejected'
const gstStatusOf = (g: GstRecord): GstStatus =>
  g.recordStatus === 'Rejected'
    ? 'Rejected'
    : g.invoiceStatus === 'Pending at Franchise' || g.invoiceStatus === 'Pending at Team' || g.invoiceStatus === 'Reconciled'
      ? g.invoiceStatus
      : 'Approved'
/** The franchise has to act: sign the invoice, or correct a rejected one. */
export const gstNeedsMe = (s: GstStatus) => s === 'Pending at Franchise' || s === 'Rejected'
export type GstMonthItem = {
  id: string
  month: string
  fYear: string
  invoiceNo: string
  invoiceDate: string
  basicAmount: number
  cgst: number
  sgst: number
  totalAmount: number
  /** demo mode only: the server has no filing due date */
  dueDate: string
  status: GstStatus
  rejectReason?: string
  signedInvoiceFile?: string
  gstr2bScreenshot?: string
  supportingDocs: string[]
  remarks?: string
  submissionDate?: string
}

const LOADING_OPEN: string[] = ['Pending Verification', 'Pending Approval', 'Returned for Correction']

/** Everything the Accounts screens read, scoped to the signed-in franchise exactly as v1 does. */
export function useAccounts() {
  const apiFin = myFinanceApiOn()
  const finLoad = myFinanceLoader.use()
  const finSummary = apiFin && finLoad.loaded ? myFinanceSummary() : null
  const user = useMobileUser()
  const scope = useMyScope()
  const { frId, franchise, sites, siteIds, atmIds } = scope
  const dossier = useMemo(() => (franchise ? dossierFor(franchise) : undefined), [franchise])
  const holderName = `${user?.name ?? franchise?.name ?? '—'}${franchise ? ` · ${franchise.name}` : ''}`

  const clfAll = useClfRecords()
  const clfRecords = useMemo<ClfItem[]>(
    () =>
      clfAll
        .filter((r) => siteIds.has(r.siteId) || atmIds.has(r.atmId))
        .map((r) => ({
          clfReference: r.id,
          atmId: r.atmId,
          depositAmount: num(r.clfAmount),
          depositDate: r.transactionDate || r.paymentDate,
          txnId: r.utr || '—',
          status: r.recordStatus ? finLabel(r.recordStatus) : r.isDraft ? 'Pending at Finance' : 'Approved',
          rejectReason: r.rejectReason,
          clfCount: r.clfStatus,
          paymentType: r.paymentType ?? '',
          transferTime: r.transferTime,
          settlementBank: r.settlementBank,
          hpyCode: r.hpyCode ?? '',
          hpyAccount: r.hpyAccount,
          senderName: r.senderName ?? '',
          senderContact: r.senderContact ?? '',
          senderAccountNumber: r.senderAccountNumber ?? '',
          senderIfsc: r.senderIfsc ?? '',
          returnDate: r.returnDate ?? '',
          returnUtr: r.returnUtr ?? '',
        })),
    [clfAll, siteIds, atmIds],
  )

  const wlaAll = useWlaStatements()
  const wlaSites = sites // client 15.12.2026: a missing account mapping does not stop the upload
  const wlaMine = wlaAll.filter((w) => w.frId === frId && w.status !== 'Replaced')
  const wlaStatements = wlaMine.map((w) => ({
    id: w.id,
    atmId: w.atmId,
    siteId: w.siteId,
    period: w.period,
    periodText: `${showDate(w.periodFrom)} to ${showDate(w.periodTo)}`,
    month: `${periodLabel(w.period)} · ${w.atmId}`,
    status: w.status,
    reason: w.withdrawReason || w.reason || '',
    remark: w.remarks ?? '',
    passwordProtected: w.passwordProtected,
    account: [w.bank, w.wlaAccount].filter(Boolean).join(' · '),
    version: w.version,
    uploadedBy: w.uploadedBy,
    file: w.file.name,
    canWithdraw: canWithdrawWla(w),
    uploadedAt: w.uploadedAt,
  }))

  const sdAll = useSecurityDeposits()
  const sdMine = sdAll.filter((d) => siteIds.has(d.siteId) || atmIds.has(d.atmId))

  const gstAll = gstStore.use()
  const gstMine = useMemo(() => gstAll.filter((g) => siteIds.has(g.siteId) || atmIds.has(g.atmId)), [gstAll, siteIds, atmIds])
  const gstRecords = useMemo<GstMonthItem[]>(
    () =>
      gstMine.map((g: GstRecord) => {
        const files = parseGstRemark(g.remark)
        const [dd, mm, yy] = g.invoiceDate.split('-')
        const due =
          dd && mm && yy
            ? new Date(Number(yy), Number(mm) - 1, Number(dd) + 15).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : '—'
        return {
          id: g.id,
          month: `${g.month} · ${g.atmId}`,
          fYear: g.fYear,
          invoiceNo: g.invoiceNumber || '—',
          invoiceDate: g.invoiceDate || '—',
          basicAmount: num(g.basicAmount),
          cgst: num(g.cgst),
          sgst: num(g.sgst),
          totalAmount: num(g.invoiceAmount),
          dueDate: due,
          status: gstStatusOf(g),
          rejectReason: g.rejectReason,
          signedInvoiceFile: files.signed || undefined,
          gstr2bScreenshot: files.gstr2b || undefined,
          supportingDocs: files.docs,
          remarks: files.note,
          submissionDate: g.invoiceStatus !== 'Pending at Franchise' && g.updatedAt ? fmtDate(g.updatedAt) : undefined,
        }
      }),
    [gstMine],
  )

  const changeRequests = useAcChangeRequests()
  const myRequests = changeRequests.filter((r) => atmIds.has(r.atmId) && (r.status === 'Pending' || r.status === 'Under Review'))
  const pendingRequests = {
    settlement: (() => {
      const r = myRequests.find((x) => x.settlementNew.bankName && x.settlementNew.bankName !== 'NA')
      return r
        ? {
            atmId: r.atmId,
            bankName: r.settlementNew.bankName,
            accountNo: maskNo(r.settlementNew.accountNumber),
            ifsc: r.settlementNew.ifscCode,
            date: fmtDate(r.requestDate),
          }
        : undefined
    })(),
    payout: (() => {
      const r = myRequests.find((x) => x.hasPayoutChange)
      return r
        ? {
            atmId: r.atmId,
            bankName: r.payoutNew.bankName,
            accountNo: maskNo(r.payoutNew.accountNumber),
            ifsc: r.payoutNew.ifscCode,
            date: fmtDate(r.requestDate),
          }
        : undefined
    })(),
  }
  // Every request of this franchise (any status), newest first: the app shows its stage (UAT 04.12.2026).
  const requestHistory = (type: 'settlement' | 'payout') =>
    changeRequests
      .filter(
        (r) =>
          atmIds.has(r.atmId) && (type === 'payout' ? r.hasPayoutChange : r.settlementNew.bankName && r.settlementNew.bankName !== 'NA'),
      )
      .map((r) => {
        const part = type === 'payout' ? r.payoutNew : r.settlementNew
        return {
          id: r.id,
          bankName: part.bankName,
          accountNo: maskNo(part.accountNumber),
          ifsc: part.ifscCode,
          date: fmtDate(r.requestDate),
          at: r.requestDate,
          status: r.status,
          atmId: r.atmId,
          reason: part.reasonForChange && part.reasonForChange !== 'NA' ? part.reasonForChange : '',
          rejectReason: r.actionRemarks,
        }
      })
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const settlementSite = sites.find((x) => x.account?.approval === 'Approved') ?? sites.find((x) => x.account)
  const payoutSite = sites.find((x) => x.payout?.status === 'Mapped') ?? sites[0]

  const tdsAll = useTdsLetters()
  const tdsMine = tdsAll.filter((d) => d.frId === frId && d.status === 'Active')
  const clAll = clMaster.store.use()
  const clfTotal = clfRecords.filter((r) => r.status !== 'Rejected').reduce((a, r) => a + r.depositAmount, 0)
  // Dynamic limit, worked out as on the server (finance/clfLimit.ts): Self Funding sites only, approved CLF minus the
  // cash loading that is still in progress.
  const [srvLimit, setSrvLimit] = useState<{
    limit: number
    utilized: number
    available: number
    overLimit: boolean
    sites: number
  } | null>()
  useEffect(() => {
    if (!apiFin) return
    let live = true
    get<{ limit: typeof srvLimit }>('/my/finance/dynamic-limit')
      .then((r) => live && setSrvLimit(r.limit ?? null))
      .catch(() => {}) // older server: the figure worked out below stays
    return () => {
      live = false
    }
  }, [apiFin, clfRecords.length, clAll])
  const sfAtms = new Set(sites.filter((s) => s.siteType === 'SF').map((s) => s.atmId))
  const limit = clfRecords.filter((r) => r.status === 'Approved' && sfAtms.has(r.atmId)).reduce((a, r) => a + r.depositAmount, 0)
  const utilized = clAll.filter((r) => sfAtms.has(r.atmId) && LOADING_OPEN.includes(r.status)).reduce((a, r) => a + r.amount, 0)
  // paise from the server → rupees here
  const fromServer = srvLimit && {
    limit: srvLimit.limit / 100,
    utilized: srvLimit.utilized / 100,
    available: srvLimit.available / 100,
    over: srvLimit.overLimit,
    sites: srvLimit.sites,
  }
  const dynLimit = fromServer ?? { limit, utilized, available: Math.max(0, limit - utilized), over: utilized > limit, sites: sfAtms.size }

  return {
    apiFin,
    finLoad,
    finSummary,
    user,
    ...scope,
    dossier,
    holderName,
    clfRecords,
    clfTotal,
    wlaSites,
    wlaStatements,
    sdMine,
    gstMine,
    gstRecords,
    pendingRequests,
    myRequests,
    requestHistory,
    settlementSite,
    payoutSite,
    tdsMine,
    dynLimit,
    live: apiEnabled,
  }
}
export type AccountsData = ReturnType<typeof useAccounts>

/** Yes/no checkbox row (≥ 44 px). The kit has none. */
export function MCheck({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label
      className={cx(
        'flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-[13px]',
        checked ? 'border-[#bed7fa] bg-[#e8f2fc] text-[#0c3e98]' : 'border-slate-200 bg-white text-slate-700',
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-5 w-5 shrink-0 accent-[#1453ca]"
      />
      <span>{children}</span>
    </label>
  )
}

/** Password input with a show/hide button. */
export function MPassword({
  value,
  onChange,
  placeholder,
  invalid,
  id,
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  invalid?: boolean
  id?: string
}) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <MInput
        id={id}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        invalid={invalid}
        className="pr-12"
        autoComplete="off"
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? 'Hide password' : 'Show password'}
        className="absolute top-1/2 right-1 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-lg text-slate-500 active:bg-slate-100"
      >
        {show ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </div>
  )
}

/** Read-only value with a one-tap copy button. */
export function MCopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex gap-2">
      <MInput readOnly value={value} aria-label={label} className="flex-1 font-mono" />
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(value)
          setCopied(true)
          setTimeout(() => setCopied(false), 2000)
        }}
        className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-[#e8f2fc] px-3.5 text-[13px] font-semibold text-[#0c3e98] active:bg-[#d2e4fb]"
      >
        {copied ? <Check size={16} className="text-emerald-600" /> : <Copy size={16} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** Numbered step header for long forms. */
export function StepHead({ n, of, title, hint }: { n: number; of: number; title: string; hint?: string }) {
  return (
    <div>
      <p className="text-[12px] font-semibold text-slate-500">
        Step {n} of {of}
      </p>
      <h2 className="text-[17px] font-bold text-slate-900">{title}</h2>
      {hint ? <p className="mt-0.5 text-[13px] text-slate-500">{hint}</p> : null}
      <div className="mt-2 flex gap-1">
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className={cx('h-1.5 flex-1 rounded-full', i < n ? 'bg-[#1453ca]' : 'bg-slate-200')} />
        ))}
      </div>
    </div>
  )
}

export const lastMonth = () => {
  const d = new Date()
  d.setMonth(d.getMonth() - 1)
  return d.toISOString().slice(0, 7)
}
