import { useState, useEffect, useRef } from 'react'
import { RotateCcw, ArrowLeft, Calendar, Clock, User, Building2, Upload, Send, Save } from 'lucide-react'
import {
  FTD_TXN_TYPES,
  editFtdAsync,
  raiseFtdAsync,
  submitFtdAsync,
  useFailedTxnDisputes,
  useFtdLoad,
  validateFtd,
  type FtdInput,
} from '@/data/failedTxnDisputes'
import { errMsg } from '@/data/opsApi'
import { uploadFile } from '@/lib/api'
import { fmtSheetDay, todayIso } from '@/lib/format'
import { useMasterOptions } from '@/lib/masters'
import { useMyScope } from '@/mobile/data/mobileSession'

interface MobileFailedTxnScreenProps {
  onBackToMore?: () => void
}

/** "2026-10-19" → "19.10.2026"; "20:00" → "08:00 PM" */
const showDate = (iso: string) => fmtSheetDay(iso, 'dd.mm.yyyy').replace(/-/g, '.')
const showTime = (t: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(t)
  if (!m) return t || 'hh:mm'
  return `${String(Number(m[1]) % 12 || 12).padStart(2, '0')}:${m[2]} ${Number(m[1]) < 12 ? 'AM' : 'PM'}`
}

export function MobileFailedTxnScreen({ onBackToMore }: MobileFailedTxnScreenProps) {
  const [tab, setTab] = useState<'form' | 'history'>('form')

  // Form states matching 3.31.52 PM.jpeg
  const { franchise, sites, atmIds } = useMyScope()
  const atms = sites.filter((s) => s.atmId)
  const [pickedAtmId, setAtmId] = useState('')
  const atmId = pickedAtmId || atms[0]?.atmId || ''
  const site = atms.find((s) => s.atmId === atmId)
  const siteId = site?.siteId ?? '—'
  const machineType = site?.machineType || '—' // Site Master value; the server stores the same
  const [pickedTxnType, setTxnType] = useState('')
  const txnTypes = useMasterOptions('ftdTxnTypes', { current: pickedTxnType || undefined, fallback: FTD_TXN_TYPES }).options
  const txnType = pickedTxnType || txnTypes[0]?.value || ''
  const [txnId, setTxnId] = useState('')
  const [utr, setUtr] = useState('')
  const [txnDate, setTxnDate] = useState('')
  const [txnTime, setTxnTime] = useState('')

  // Customer
  const [custName, setCustName] = useState('')
  const [accountNo, setAccountNo] = useState('')
  const [bankName, setBankName] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [cardLast4, setCardLast4] = useState('')
  const [branch, setBranch] = useState('')
  const [rrn, setRrn] = useState('')
  const [amount, setAmount] = useState('')
  const [slip, setSlip] = useState<File | null>(null)
  const [savedSlip, setSavedSlip] = useState('') // slip already stored with the draft
  const slipUploaded = !!slip || !!savedSlip
  const slipInput = useRef<HTMLInputElement>(null)
  const uploadedSlip = useRef<{ file: File; fileId: string } | null>(null)

  // Status & Remark
  // The complaint number and status are given by the server; an open draft already has its number.
  const [draftId, setDraftId] = useState('')
  const complaintNo = draftId || 'Auto-generated'
  const complaintStatus = 'Pending'
  const [remarks, setRemarks] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useFtdLoad()
  const all = useFailedTxnDisputes()
  const mine = load.loaded
    ? all.filter((r) => atmIds.has(r.atmId) || r.franchiseName === franchise?.name).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    : []
  const historyList = mine.map((r) => ({
    id: r.id,
    atmId: r.atmId,
    name: r.customerName || '—',
    amount: `₹${r.amount.toLocaleString('en-IN')}`,
    status: r.status as string,
    rrn: r.rrn || '—',
  }))

  // A draft kept on the server opens in the form (once per visit)
  const refilled = useRef(false)
  const draft = mine.find((r) => r.status === 'Draft' && r.raisedVia === 'Franchise Mobile')
  const ready = load.loaded
  useEffect(() => {
    if (!ready || refilled.current) return
    refilled.current = true
    // the user started typing before the list arrived: leave the form alone
    if (!draft || txnId || utr || custName || rrn || amount || remarks) return
    setDraftId(draft.id)
    setAtmId(draft.atmId)
    setTxnType(draft.txnType)
    setTxnId(draft.txnId)
    setUtr(draft.utr)
    setTxnDate(draft.txnDate)
    setTxnTime(draft.txnTime)
    setCustName(draft.customerName)
    setAccountNo(draft.accountNo)
    setBankName(draft.bankName)
    setIfsc(draft.ifscCode)
    setCardLast4(draft.cardDetails.replace(/\D/g, ''))
    setBranch(draft.branch)
    setRrn(draft.rrn)
    setAmount(draft.amount ? String(draft.amount) : '')
    setRemarks(draft.remarks)
    setSavedSlip(draft.txnSlipName ?? '')
  }, [ready, draft, txnId, utr, custName, rrn, amount, remarks])

  const resetForm = () => {
    setDraftId('')
    setTxnId('')
    setUtr('')
    setTxnDate('')
    setTxnTime('')
    setCustName('')
    setAccountNo('')
    setBankName('')
    setIfsc('')
    setCardLast4('')
    setBranch('')
    setRrn('')
    setAmount('')
    setRemarks('')
    setSlip(null)
    setSavedSlip('')
    uploadedSlip.current = null
  }

  const formInput = (): FtdInput => {
    const stored = mine.find((r) => r.id === draftId)
    const storedCard = stored?.cardDetails ?? ''
    return {
      raisedVia: 'Franchise Mobile',
      atmId,
      machineType: site?.machineType ?? '',
      txnType,
      txnId: txnId.trim(),
      utr: utr.trim(),
      txnDate,
      txnTime,
      customerName: custName.trim(),
      customerMobile: stored?.customerMobile ?? '',
      accountNo: accountNo.trim(),
      bankName: bankName.trim(),
      ifscCode: ifsc.trim().toUpperCase(),
      // the server keeps the card masked: unchanged digits are sent back as stored
      cardDetails: storedCard && storedCard.replace(/\D/g, '') === cardLast4 ? storedCard : cardLast4,
      branch: branch.trim(),
      rrn: rrn.trim(),
      amount: Number(amount) || 0,
      remarks: remarks.trim(),
      recipient: { name: '', email: '' }, // the bank contact is chosen by Dexter
    }
  }
  /** Uploads a newly chosen slip once; a second try after an error reuses it. */
  const slipFileId = async () => {
    if (!slip) return undefined
    if (uploadedSlip.current?.file !== slip)
      uploadedSlip.current = { file: slip, fileId: (await uploadFile(slip, { entity: 'FailedTxnDispute' })).fileId }
    return uploadedSlip.current.fileId
  }
  /** Creates the record, or updates the open draft. */
  const store = async (asDraft: boolean) => {
    const input = formInput()
    const fileId = await slipFileId()
    if (!draftId) return raiseFtdAsync(input, { draft: asDraft, franchiseActor: franchise?.name, slipFileId: fileId })
    const res = await editFtdAsync(draftId, input, 'Draft updated by the franchise', { slipFileId: fileId })
    if (!res.ok && res.error !== 'Nothing changed') return res
    return asDraft ? { ok: true as const, id: draftId } : submitFtdAsync(draftId)
  }

  const handleSaveDraft = async () => {
    if (saving) return
    setSaving(true)
    try {
      const res = await store(true)
      if (!res.ok) return alert(res.error)
      setDraftId(res.id)
      if (slip) {
        setSavedSlip(slip.name)
        setSlip(null)
      }
      alert('Draft saved successfully!')
    } catch (err) {
      alert(errMsg(err))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const problems = Object.values(validateFtd(formInput()))
    if (problems.length) return alert(problems.join('\n'))
    setSaving(true)
    try {
      const res = await store(false)
      if (!res.ok) return alert(res.error)
      resetForm()
      setTab('history')
      alert(`Failed Transaction complaint ${res.id} submitted! Customer ticket logged.`)
    } catch (err) {
      alert(errMsg(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      {/* Top Banner Matching 3.31.52 PM.jpeg */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBackToMore && (
              <button onClick={onBackToMore} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h1 className="text-base font-black text-white">Failed Transaction Complaint</h1>
              <p className="text-[11px] text-blue-100 mt-0.5">Register customer complaints for failed transactions and disputes.</p>
            </div>
          </div>
          <RotateCcw size={24} className="text-amber-300 shrink-0" />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTab('form')}
            className={`py-1.5 px-2 rounded-xl text-xs font-bold transition-all ${
              tab === 'form' ? 'bg-white text-[#0B2A6B] shadow-xs' : 'bg-white/15 text-white/90'
            }`}
          >
            Complaint Form
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`py-1.5 px-2 rounded-xl text-xs font-bold transition-all ${
              tab === 'history' ? 'bg-white text-[#0B2A6B] shadow-xs' : 'bg-white/15 text-white/90'
            }`}
          >
            Failed TXNs Log ({historyList.length})
          </button>
        </div>
      </div>

      {tab === 'form' ? (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Card 1: ATM & Transaction Details */}
          <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-1.5 text-white text-xs font-bold flex items-center gap-1.5">
              <Building2 size={14} /> ATM & Transaction Details
            </div>
            <div className="p-3.5 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">ATM ID *</label>
                  <select
                    value={atmId}
                    onChange={(e) => setAtmId(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold"
                  >
                    {atms.length === 0 && <option value="">No ATM mapped yet</option>}
                    {atms.map((s) => (
                      <option key={s.siteId} value={s.atmId}>
                        {s.atmId}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Site ID</label>
                  <input
                    type="text"
                    readOnly
                    value={siteId}
                    className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Machine Type *</label>
                  <select
                    value={machineType}
                    onChange={() => undefined}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold"
                  >
                    <option value={machineType}>{machineType}</option>
                  </select>
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">TXN Type *</label>
                  <select
                    value={txnType}
                    onChange={(e) => setTxnType(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold"
                  >
                    {txnTypes.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">TXN ID *</label>
                  <input
                    type="text"
                    value={txnId}
                    onChange={(e) => setTxnId(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">UTR</label>
                  <input
                    type="text"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Date & Time */}
          <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-1.5 text-white text-xs font-bold flex items-center gap-1.5">
              <Calendar size={14} /> Date & Time
            </div>
            <div className="p-3.5 grid grid-cols-2 gap-2 text-xs">
              <div className="relative flex items-center justify-between h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-bold">
                <span>{showDate(txnDate)}</span>
                <Calendar size={13} className="text-blue-600" />
                <input
                  type="date"
                  aria-label="TXN Date"
                  max={todayIso()}
                  value={txnDate}
                  onChange={(e) => setTxnDate(e.target.value)}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
              <div className="relative flex items-center justify-between h-9 rounded-xl border border-slate-200 bg-slate-50 px-2.5 font-bold">
                <span>{showTime(txnTime)}</span>
                <Clock size={13} className="text-blue-600" />
                <input
                  type="time"
                  aria-label="TXN Time"
                  value={txnTime}
                  onChange={(e) => setTxnTime(e.target.value)}
                  onClick={(e) => e.currentTarget.showPicker?.()}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
            </div>
          </div>

          {/* Card 3: Customer Details */}
          <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-1.5 text-white text-xs font-bold flex items-center gap-1.5">
              <User size={14} /> Customer Details
            </div>
            <div className="p-3.5 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Name *</label>
                  <input
                    type="text"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Account No</label>
                  <input
                    type="text"
                    value={accountNo}
                    onChange={(e) => setAccountNo(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Bank Name</label>
                  <input
                    type="text"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">IFSC Code</label>
                  <input
                    type="text"
                    value={ifsc}
                    onChange={(e) => setIfsc(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Branch Name</label>
                  <input
                    type="text"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-bold"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">RRN *</label>
                  <input
                    type="text"
                    value={rrn}
                    onChange={(e) => setRrn(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Card Last 4 Digits</label>
                  <input
                    type="text"
                    maxLength={4}
                    value={cardLast4}
                    onChange={(e) => setCardLast4(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 font-mono font-bold text-center"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-red-600 block mb-1">Amount (₹) *</label>
                  <input
                    type="number"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full h-9 rounded-xl border border-red-400 bg-red-50/50 px-2 font-black text-red-600 text-center"
                    required
                  />
                </div>
              </div>

              {/* Upload TXN Slip */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 flex items-center justify-between">
                <div>
                  <span className="font-bold text-slate-700 block">TXN Slip</span>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {slipUploaded ? 'Customer slip attached' : 'No file chosen'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => slipInput.current?.click()}
                  className="px-3 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold flex items-center gap-1"
                >
                  <Upload size={12} /> Choose File
                </button>
                <input
                  ref={slipInput}
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) setSlip(file)
                  }}
                />
              </div>
            </div>
          </div>

          {/* Card 4: Communication & Remark */}
          <div className="rounded-2xl border border-blue-200 bg-white overflow-hidden shadow-sm">
            <div className="bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-1.5 text-white text-xs font-bold">
              Communication & Remark
            </div>
            <div className="p-3.5 space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Complaint Number *</label>
                  <input
                    type="text"
                    readOnly
                    value={complaintNo}
                    className="w-full h-9 rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono font-bold text-blue-700"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-slate-700 block mb-1">Complaint Status *</label>
                  <select
                    value={complaintStatus}
                    disabled
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800"
                  >
                    <option value={complaintStatus}>{complaintStatus}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-700 block mb-1">Remarks</label>
                <textarea
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2 text-xs text-slate-800 bg-slate-50/50"
                />
              </div>
            </div>
          </div>

          {/* Buttons */}
          <div className="flex items-center gap-2 pt-1">
            {onBackToMore && (
              <button
                type="button"
                onClick={onBackToMore}
                className="h-11 px-4 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700"
              >
                ← Back
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleSaveDraft()}
              disabled={saving}
              className="flex-1 h-11 rounded-xl border border-blue-600 text-blue-700 text-xs font-bold hover:bg-blue-50 flex items-center justify-center gap-1.5"
            >
              <Save size={15} /> Save Draft
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-white text-xs font-bold shadow-md hover:shadow-lg flex items-center justify-center gap-1.5"
            >
              <Send size={15} /> Submit Complaint
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2.5">
          {historyList.length === 0 && (
            <p className="py-3 text-center text-[11px] text-slate-400">{load.loading ? 'Loading...' : (load.error ?? 'No records yet.')}</p>
          )}
          {historyList.map((item) => (
            <div key={item.id} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-black text-[#0B2A6B]">{item.id}</h4>
                  <p className="text-[10px] text-slate-500">
                    ATM: {item.atmId} • Customer: {item.name}
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 text-[10px] font-extrabold">
                  {item.status}
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between text-xs border-t pt-2">
                <span className="text-[10px] text-slate-400 font-mono">RRN: {item.rrn}</span>
                <span className="text-sm font-black text-rose-600">{item.amount}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
