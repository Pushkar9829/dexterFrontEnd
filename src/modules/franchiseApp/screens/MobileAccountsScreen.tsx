import { useState, useRef } from 'react'
import {
  Landmark,
  Coins,
  Banknote,
  FileBarChart,
  FileText,
  Percent,
  ShieldCheck,
  Sliders,
  ChevronRight,
  ArrowLeft,
  Upload,
  Download,
  CheckCircle,
  PlusCircle,
  FileCheck,
  Building2,
  Calendar,
  X,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react'
import { CardCornerAccent } from '../components/CardCornerAccent'
import { gstMonthOf, isCompletePdf, saveLocalFile, uploadOnce, type AttachedFile, type GstMonthItem } from '../data/accountsForms'
import { downloadAuthed } from '@/data/docsApi'
import { fyOf, isoDate, rupeesToPaise, submitMyFinance } from '@/data/myFinanceApi'
import { openTdsAsync } from '@/data/tdsLetters'
import { logWlaAccessAsync, uploadWlaAsync, WLA_MAX_MB } from '@/data/wlaStatements'
import { fmtMonth, thisMonth, todayIso } from '@/lib/format'
import { useMasterOptions } from '@/lib/masters'
import { useBanks } from '@/mobile/banks'
import { submitSigned, useMyGst, type MyGstInvoice } from '@/mobile/screens/accounts/gstApi'
import {
  ACC_RE,
  finErr,
  finLabel,
  IFSC_RE,
  lastMonth,
  maskNo,
  monthText,
  num,
  rs,
  showDate,
  useAccounts,
  type ClfItem,
} from '@/mobile/screens/accounts/shared'

interface MobileAccountsScreenProps {
  onBackToMore: () => void
}

type AccountSubmodule = 'list' | 'settlement' | 'payout' | 'clf' | 'wla' | 'tds' | 'gst' | 'security-deposit' | 'dynamic-limit'

const CLF_COUNTS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th']
const NO_FILE = 'No document is on file for this account yet.'

/** Download a file stored on the server, or save one that was only picked on this phone. */
const downloadFile = async (f: AttachedFile | undefined, missing: string) => {
  if (f?.file) return saveLocalFile(f.file)
  if (!f?.fileId) return alert(missing)
  try {
    await downloadAuthed(`/files/${encodeURIComponent(f.fileId)}/download`, f.name)
  } catch (err) {
    alert(finErr(err))
  }
}

export function MobileAccountsScreen({ onBackToMore }: MobileAccountsScreenProps) {
  const [activeSub, setActiveSub] = useState<AccountSubmodule>('list')
  const d = useAccounts()
  const { sites, user, franchise, clfRecords, pendingRequests } = d
  const userMobile = (user?.phone ?? '').replace(/\D/g, '').slice(-10)
  const [saving, setSaving] = useState(false)

  // CLF state matching Cash Loading Funds (CLF) specification
  const [showClfDepositForm, setShowClfDepositForm] = useState(false)
  const [selectedClfRecord, setSelectedClfRecord] = useState<ClfItem | null>(null)
  const [copiedHpyAcct, setCopiedHpyAcct] = useState(false)

  // Top Selectors
  const [newClfSite, setNewClfSite] = useState('')
  const [newClfTxnDate, setNewClfTxnDate] = useState(todayIso)
  const clfSite = sites.find((x) => x.siteId === newClfSite) ?? sites[0]
  const clfAccount = clfSite?.account
  const newClfHpyCode = clfSite?.hpy?.code ?? ''
  const newClfHpyAccount = clfSite?.hpy?.account ?? ''

  // CLF 8 Transaction Details
  const [newClfPaymentType, setNewClfPaymentType] = useState('NEFT')
  const clfPaymentTypes = useMasterOptions('paymentModes', {
    fallback: [
      { value: 'NEFT', label: 'NEFT' },
      { value: 'RTGS', label: 'RTGS' },
      { value: 'IMPS', label: 'IMPS' },
      { value: 'UPI', label: 'UPI / NetBanking' },
    ],
  }).options
  const [newClfUtr, setNewClfUtr] = useState('')
  const [newClfCount, setNewClfCount] = useState('1st')
  // null = not typed yet: the franchise's own name and mobile number are shown
  const [typedSenderName, setNewClfSenderName] = useState<string | null>(null)
  const [typedSenderContact, setNewClfSenderContact] = useState<string | null>(null)
  const newClfSenderName = typedSenderName ?? franchise?.name ?? ''
  const newClfSenderContact = typedSenderContact ?? userMobile
  const [newClfSenderAccount, setNewClfSenderAccount] = useState('')
  const [newClfSenderIfsc, setNewClfSenderIfsc] = useState('')

  // Amount & File Receipt
  const [newClfAmount, setNewClfAmount] = useState('')
  const [newClfReceiptFile, setNewClfReceiptFile] = useState<File | null>(null)
  const [clfFormSuccess, setClfFormSuccess] = useState<string | null>(null)
  const clfFileInputRef = useRef<HTMLInputElement>(null)

  // WLA Statement state (matching 4.57.59 PM.jpeg)
  const [wlaSiteId, setWlaSiteId] = useState('')
  const wlaSite = d.wlaSites.find((x) => x.siteId === wlaSiteId) ?? d.wlaSites[0]
  const [wlaPeriod, setWlaPeriod] = useState(lastMonth)
  const wlaMonthYear = fmtMonth(wlaPeriod, true).replace(' ', ' - ')
  const [isPasswordProtected, setIsPasswordProtected] = useState<'yes' | 'no'>('no')
  const [wlaPassword, setWlaPassword] = useState('')
  const [showWlaPassword, setShowWlaPassword] = useState(false)
  const [wlaSelectedFile, setWlaSelectedFile] = useState<File | null>(null)

  // Security Deposit state (matching 5.00.45 PM.jpeg)
  const [sdSiteId, setSdSiteId] = useState('')
  const sdSite = sites.find((x) => x.siteId === sdSiteId) ?? sites[0]
  const [sdAmount, setSdAmount] = useState('')
  const [sdDate, setSdDate] = useState('')
  const [sdUtr, setSdUtr] = useState('')
  const [sdBank, setSdBank] = useState('')
  const banks = useBanks()
  const [sdSlip, setSdSlip] = useState<File | null>(null)
  const sdFileInputRef = useRef<HTMLInputElement>(null)
  const sdLast = d.sdMine.find((x) => (x.siteId ? x.siteId === sdSite?.siteId : x.atmId === sdSite?.atmId))
  const sdStatusOf = (x: (typeof d.sdMine)[number]) => (x.recordStatus ? finLabel(x.recordStatus) : x.status)
  const sdStatus = sdLast ? sdStatusOf(sdLast) : ''
  const sdStatusColor = (status: string) =>
    status === 'Approved' ? 'text-emerald-600' : status === 'Rejected' ? 'text-rose-600' : 'text-amber-600'

  // GST state
  const myFranchise = useMyGst<{ pan?: string; nameOnPan?: string }>(activeSub === 'clf' ? '/my/franchise' : null)
  const gst = useMyGst<{ items: MyGstInvoice[] }>(activeSub === 'gst' ? '/my/gst/invoices' : null)
  const gstRecords = (gst.data?.items ?? []).map((x) => gstMonthOf(x, sites.length > 1, franchise?.name ?? '—'))
  const [selectedGstId, setSelectedGstId] = useState<string | null>(null)
  const [gstSignedFile, setGstSignedFile] = useState<AttachedFile | null>(null)
  const [gstGstr2bFile, setGstGstr2bFile] = useState<AttachedFile | null>(null)
  const [gstSupportingFiles, setGstSupportingFiles] = useState<AttachedFile[]>([])
  const [gstDeclaration, setGstDeclaration] = useState(false)
  const [gstRemarks, setGstRemarks] = useState('')
  const [previewGstInvoice, setPreviewGstInvoice] = useState<GstMonthItem | null>(null)
  const [viewGstDocModal, setViewGstDocModal] = useState<{ title: string; doc: AttachedFile; approved: boolean } | null>(null)

  const handleOpenGstMonth = (rec: GstMonthItem) => {
    setSelectedGstId(rec.id)
    setGstSignedFile(rec.signedInvoiceFile || null)
    setGstGstr2bFile(rec.gstr2bScreenshot || null)
    setGstSupportingFiles([...rec.supportingDocs])
    setGstDeclaration(Boolean(rec.signedInvoiceFile))
    setGstRemarks(rec.remarks || '')
  }

  const handleSubmitGstFiling = async (e: React.FormEvent) => {
    e.preventDefault()
    const currentRecord = gstRecords.find((x) => x.id === selectedGstId)
    if (!currentRecord || saving) return
    if (gstSignedFile && !gstSignedFile.file) {
      alert(
        currentRecord.rejectReason
          ? `This signed invoice was rejected (${currentRecord.rejectReason}). Remove it and upload a new signed copy.`
          : 'This signed invoice is already with Dexter Finance.',
      )
      return
    }
    if (!gstSignedFile?.file) {
      alert('Please upload the physically signed and stamped GST invoice.')
      return
    }
    if (!gstGstr2bFile) {
      alert('Please attach your GSTR-2B portal screenshot showing Dexter India ITC.')
      return
    }
    if (!gstDeclaration) {
      alert('Please confirm the proprietor signature and GSTR-2B declaration checkbox.')
      return
    }

    if (!/\.pdf$/i.test(gstSignedFile.name)) {
      alert('The signed copy must be a PDF: the server does not accept an image here.')
      return
    }
    setSaving(true)
    try {
      // a file that is already on the server (rejected invoice sent again) keeps its id
      const idOf = async (f: AttachedFile) => f.fileId ?? (f.file ? await uploadOnce(f.file, 'gst-invoice-signed') : '')
      const gstr2bFileId = await idOf(gstGstr2bFile)
      const supportingFileIds: string[] = []
      for (const f of gstSupportingFiles) supportingFileIds.push(await idOf(f))
      const sent = await submitSigned(currentRecord.id, gstSignedFile.file, undefined, {
        gstr2bFileId,
        ...(supportingFileIds.length ? { supportingFileIds } : {}),
        ...(gstRemarks.trim() ? { remarks: gstRemarks.trim() } : {}),
      })
      await gst.reload()
      handleOpenGstMonth(gstMonthOf(sent, sites.length > 1, franchise?.name ?? '—'))
      alert(
        `Signed GST Invoice, GSTR-2B screenshot & ${gstSupportingFiles.length} supporting file(s) for ${currentRecord.month} submitted successfully! CRM Finance will verify for ITC reconciliation.`,
      )
    } catch (err) {
      alert(finErr(err))
    } finally {
      setSaving(false)
    }
  }

  // Account change request and document modal state
  const [showAccountRequestModal, setShowAccountRequestModal] = useState<'settlement' | 'payout' | null>(null)
  const [viewDocModal, setViewDocModal] = useState<{ type: 'settlement' | 'payout'; title: string } | null>(null)
  // Form fields for new account request
  const [reqBankName, setReqBankName] = useState('')
  const reqHolderName = user?.name ?? franchise?.name ?? ''
  const [reqAccountNo, setReqAccountNo] = useState('')
  const [reqConfirmAccountNo, setReqConfirmAccountNo] = useState('')
  const [reqIfsc, setReqIfsc] = useState('')
  const [reqBranch, setReqBranch] = useState('')
  const [reqFile, setReqFile] = useState<File | null>(null)
  const [formError, setFormError] = useState('')

  const handleSubmitAccountRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!showAccountRequestModal || saving) return
    if (reqAccountNo !== reqConfirmAccountNo) {
      setFormError('Account numbers do not match!')
      return
    }
    if (!ACC_RE.test(reqAccountNo)) {
      setFormError('Account Number: 9 to 18 digits.')
      return
    }
    if (!IFSC_RE.test(reqIfsc)) {
      setFormError('IFSC Code: 11 characters, e.g. ICIC0000047.')
      return
    }
    if (!reqFile) {
      setFormError('Please attach the cancelled cheque or passbook copy.')
      return
    }
    setFormError('')
    const targetType = showAccountRequestModal
    const site = (targetType === 'settlement' ? d.settlementSite : d.payoutSite) ?? sites[0]
    if (!site) {
      alert('No ATM is mapped to your franchise yet.')
      return
    }
    const part = {
      nameAsPerBank: reqHolderName.trim(),
      bankName: reqBankName.trim(),
      accountNumber: reqAccountNo,
      ifscCode: reqIfsc,
    }
    setSaving(true)
    try {
      const fileId = await uploadOnce(reqFile, /passbook/i.test(reqFile.name) ? 'Passbook Copy' : 'Cancelled Cheque')
      await submitMyFinance('ac-change-requests', {
        atmId: site.atmId,
        mobileNo: userMobile,
        ...(user?.email && user.email !== '—' ? { emailId: user.email } : {}),
        requestDate: todayIso(),
        hasSettlementChange: targetType === 'settlement',
        ...(targetType === 'settlement' ? { settlementNew: part } : {}),
        hasPayoutChange: targetType === 'payout',
        ...(targetType === 'payout' ? { payoutNew: part } : {}),
        documentFileIds: [fileId],
        note: `Branch / City: ${reqBranch.trim()}`.slice(0, 500),
      })
      setShowAccountRequestModal(null)
      setReqBankName('')
      setReqAccountNo('')
      setReqConfirmAccountNo('')
      setReqIfsc('')
      setReqBranch('')
      setReqFile(null)
      alert(
        `New ${targetType === 'settlement' ? 'Settlement' : 'Payout'} Account request submitted! CRM Admin will review and verify your documents.`,
      )
    } catch (err) {
      alert(finErr(err))
    } finally {
      setSaving(false)
    }
  }

  const submodules = [
    {
      id: 'settlement' as AccountSubmodule,
      title: 'Settlement Account',
      icon: Landmark,
      desc: 'Franchise settlement account & verification',
    },
    { id: 'payout' as AccountSubmodule, title: 'Payout Account', icon: Coins, desc: 'Registered payout accounts & passbook' },
    {
      id: 'clf' as AccountSubmodule,
      title: 'Cash Loading Fund (CLF)',
      icon: Banknote,
      desc: 'CLF deposit, verification, refund & history',
    },
    { id: 'wla' as AccountSubmodule, title: 'WLA Statement', icon: FileBarChart, desc: 'Month-wise WLA statements upload & download' },
    { id: 'tds' as AccountSubmodule, title: 'TDS Letters', icon: FileText, desc: 'Backend uploaded TDS certificates history' },
    { id: 'gst' as AccountSubmodule, title: 'GST', icon: Percent, desc: 'Monthly GST returns & compliance documents' },
    {
      id: 'security-deposit' as AccountSubmodule,
      title: 'Security Deposit',
      icon: ShieldCheck,
      desc: 'Site-wise security deposit entry & approval',
    },
    { id: 'dynamic-limit' as AccountSubmodule, title: 'Dynamic Limit', icon: Sliders, desc: 'Live credit limit calculated on CLF refund' },
  ]

  const handleAddClfDeposit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    if (!clfSite) {
      alert('No ATM is mapped to your franchise yet.')
      return
    }
    if (!newClfUtr.trim()) {
      alert('Please enter a valid UTR Number.')
      return
    }

    if (!num(newClfAmount)) {
      alert('Please enter the deposit amount.')
      return
    }

    setSaving(true)
    try {
      const utr = newClfUtr.trim().toUpperCase()
      const receiptFileId = newClfReceiptFile ? await uploadOnce(newClfReceiptFile, 'clf-receipt') : undefined
      const record = await submitMyFinance('clf', {
        atmId: clfSite.atmId,
        clfStatus: newClfCount,
        clfAmount: rupeesToPaise(newClfAmount),
        paymentType: newClfPaymentType,
        paymentDate: newClfTxnDate,
        transactionDate: newClfTxnDate,
        settlementBank: clfAccount?.bank ?? '',
        utr,
        senderName: newClfSenderName.trim(),
        senderContact: newClfSenderContact.trim(),
        senderAccountNumber: newClfSenderAccount.trim(),
        senderIfsc: newClfSenderIfsc.trim(),
        ...(receiptFileId ? { receiptFileId } : {}),
      })
      setShowClfDepositForm(false)
      setNewClfUtr('')
      setNewClfSenderName(null)
      setNewClfSenderContact(null)
      setNewClfSenderAccount('')
      setNewClfSenderIfsc('')
      setNewClfAmount('')
      setNewClfReceiptFile(null)
      setClfFormSuccess(`CLF Deposit ${record.recordId} (${newClfCount} Loading • UTR: ${utr}) submitted for CRM verification!`)
      setTimeout(() => setClfFormSuccess(null), 6000)
    } catch (err) {
      alert(finErr(err))
    } finally {
      setSaving(false)
    }
  }

  // WLA statement: the typed password stays on this phone; the server has no field for it
  const handleUploadWla = async () => {
    if (saving) return
    if (!wlaSite || !wlaPeriod) {
      alert('Please select the ATM ID and the month.')
      return
    }
    if (!wlaSelectedFile) {
      alert('Please choose the statement PDF first.')
      return
    }
    if (!/\.pdf$/i.test(wlaSelectedFile.name) || !(await isCompletePdf(wlaSelectedFile))) {
      alert('This file is not a readable PDF. Please choose the statement PDF again.')
      return
    }
    if (wlaSelectedFile.size > WLA_MAX_MB * 1024 * 1024) {
      alert(`The file is larger than ${WLA_MAX_MB} MB.`)
      return
    }
    if (isPasswordProtected === 'yes' && !wlaPassword.trim()) {
      alert('Please enter the document password to upload a password-protected statement.')
      return
    }
    // a returned / withdrawn statement of the same ATM and month gets this file as its next version
    const replacing = d.wlaStatements.find(
      (w) => w.siteId === wlaSite.siteId && w.period === wlaPeriod && (w.status === 'Returned' || w.status === 'Withdrawn'),
    )
    setSaving(true)
    const res = await uploadWlaAsync(
      {
        siteId: wlaSite.siteId,
        period: wlaPeriod,
        file: { name: wlaSelectedFile.name, size: wlaSelectedFile.size },
        passwordProtected: isPasswordProtected === 'yes',
        password: 'not collected', // only passes the shared form check; never sent
        readable: true, // checked above
        remarks: '',
        replacingId: replacing?.id,
      },
      'Mobile App',
      wlaSelectedFile,
    )
    setSaving(false)
    if (res.error) {
      alert(res.error)
      return
    }
    setWlaSelectedFile(null)
    setWlaPassword('')
    alert(
      `WLA Statement for ${wlaMonthYear} uploaded successfully!${isPasswordProtected === 'yes' ? ' The document password was not sent: please share it with your CRM executive when they ask for it.' : ''}`,
    )
  }

  const handleSubmitSd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (saving) return
    const date = isoDate(sdDate)
    if (!sdSite || !num(sdAmount) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !sdUtr.trim() || !sdBank) {
      alert('Please select the ATM ID and bank, and enter the fund amount, date (dd/mm/yyyy) and UTR number.')
      return
    }
    if (!sdSlip) {
      alert('Please upload the confirmation slip (image or PDF).')
      return
    }
    setSaving(true)
    try {
      const attachmentFileId = await uploadOnce(sdSlip, 'security-deposit-slip')
      const record = await submitMyFinance('security-deposits', {
        atmId: sdSite.atmId,
        paymentDate: date,
        transactionDate: date,
        txnNumber: sdUtr.trim(),
        amount: rupeesToPaise(sdAmount),
        depositCategory: 'Security Deposit',
        frBankName: sdBank,
        attachmentFileId,
      })
      setSdAmount('')
      setSdDate('')
      setSdUtr('')
      setSdBank('')
      setSdSlip(null)
      alert(`Security Deposit entry ${record.recordId} submitted successfully! CRM Finance will verify it.`)
    } catch (err) {
      alert(finErr(err))
    } finally {
      setSaving(false)
    }
  }

  const downloadWla = async (id: string) => {
    try {
      await logWlaAccessAsync(id, user?.name ?? '', 'Download')
    } catch (err) {
      alert(finErr(err))
    }
  }
  const downloadTds = async (id: string) => {
    try {
      await openTdsAsync(id, 'Download')
    } catch (err) {
      alert(finErr(err))
    }
  }

  // Settlement / payout account of the franchise (GET /my/accounts); '—' = the server has no value
  const bankInfo = (type: 'settlement' | 'payout') => {
    if (type === 'settlement') {
      const a = d.settlementSite?.account
      return {
        title: 'Settlement Account',
        cardTitle: 'Primary Settlement Bank',
        holder: a?.holder || '—',
        bank: a?.bank || '—',
        accountNo: maskNo(a?.accountNo),
        ifsc: a?.ifsc || '—',
        branch: a?.branch || '—',
        doc: undefined as AttachedFile | undefined, // the server does not list the cheque of the settlement account
        docLabel: 'Cancelled Cheque (—)',
        previewTitle: `${a?.bank || 'Bank'} - Cancelled Cheque`,
        approved: a?.approval === 'Approved',
        status: a ? `${a.approval}` : 'Not Mapped',
      }
    }
    const p = d.payoutSite?.payout?.bank ? d.payoutSite.payout : undefined
    const doc: AttachedFile | undefined = p?.documents?.[0]
    return {
      title: 'Payout Account',
      cardTitle: 'Primary Payout Bank',
      holder: p?.holder || '—',
      bank: p?.bank || '—',
      accountNo: maskNo(p?.accountNo),
      ifsc: p?.ifsc || '—',
      branch: '—',
      doc,
      docLabel: `Cancelled Cheque / Passbook (${doc?.name ?? '—'})`,
      previewTitle: `${p?.bank || 'Bank'} - Bank Passbook / Cheque`,
      approved: p?.status === 'Mapped',
      status: p ? 'Pending' : 'Not Mapped',
    }
  }

  // Render Submodule List (Main screen matching WhatsApp Image 2026-11-09 at 10.29.42 PM.jpeg)
  if (activeSub === 'list') {
    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Banner with Wallet / Accounts Header */}
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackToMore}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 active:scale-95 text-white"
            >
              <ArrowLeft size={18} />
            </button>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-blue-200 font-semibold">
                <Landmark size={14} />
                <span>Financial Management</span>
              </div>
              <h1 className="text-xl font-black text-white">Accounts</h1>
            </div>
          </div>
          <span className="rounded-xl bg-white/20 px-2.5 py-1 text-xs font-bold text-white border border-white/20">8 Sub-modules</span>
        </div>

        {/* 8 Full-width Submodule Cards matching screenshot */}
        <div className="space-y-2.5">
          {submodules.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSub(item.id)}
                className="group relative flex w-full items-center justify-between rounded-2xl border border-blue-200/90 bg-white p-3.5 shadow-xs hover:border-blue-400 hover:shadow-md active:scale-[0.99] transition-all overflow-hidden text-left"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-50/80 group-hover:bg-blue-100 transition-colors">
                    <Icon size={24} className="text-[#0C3E98] stroke-[2]" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-[#0B2A6B] group-hover:text-blue-700">{item.title}</h3>
                    <p className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">{item.desc}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-blue-600">
                  <ChevronRight size={18} />
                </div>

                <CardCornerAccent />
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // Modals for Account Request and Document Viewer
  const renderModals = () => {
    const viewInfo = bankInfo(viewDocModal?.type ?? 'settlement')
    return (
      <>
        {/* Document Preview Modal */}
        {viewDocModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                    <FileCheck size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-xs text-slate-800">{viewDocModal.title}</h3>
                    <span className="text-[10px] text-slate-500 font-mono">{viewInfo.doc?.name ?? '—'}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewDocModal(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Simulated Document / Passbook / Cheque view */}
              <div className="rounded-2xl border-2 border-slate-200 bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 p-3.5 relative overflow-hidden shadow-inner">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-1.5">
                    <Building2 size={16} className="text-blue-700" />
                    <span className="text-xs font-black text-blue-950 uppercase tracking-wide">{viewInfo.bank}</span>
                  </div>
                  <span
                    className={`rounded-md text-[9px] font-extrabold px-1.5 py-0.5 border ${
                      viewInfo.approved
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-amber-100 text-amber-800 border-amber-300'
                    }`}
                  >
                    {viewInfo.approved ? 'VERIFIED' : viewInfo.status.toUpperCase()}
                  </span>
                </div>

                <div className="space-y-1.5 py-3 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-500 text-[10px]">A/C Holder:</span>
                    <span className="font-bold text-slate-800">{viewInfo.holder}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 text-[10px]">Account No:</span>
                    <span className="font-mono font-bold text-slate-900">{viewInfo.accountNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 text-[10px]">IFSC Code:</span>
                    <span className="font-mono font-bold text-slate-900">{viewInfo.ifsc}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500 text-[10px]">Branch:</span>
                    <span className="font-semibold text-slate-700 text-right">{viewInfo.branch}</span>
                  </div>
                </div>

                {/* Bank Seal & MICR */}
                <div className="mt-2 pt-2 border-t border-dashed border-slate-300 flex items-center justify-between">
                  <span className="text-[9px] font-mono text-slate-400">⑈ — ⑈</span>
                  <span className="text-[9px] font-extrabold text-blue-700 border border-blue-300 rounded px-1.5 py-0.5 bg-blue-50/90">
                    {viewInfo.approved ? 'DEXTER CRM APPROVED' : 'DEXTER CRM'}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void downloadFile(viewInfo.doc, NO_FILE)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100"
                >
                  <Download size={13} /> Download
                </button>
                <button
                  type="button"
                  onClick={() => setViewDocModal(null)}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Request New Account Modal */}
        {showAccountRequestModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150 overflow-y-auto">
            <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl space-y-3 my-auto max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                    <PlusCircle size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-xs text-slate-800">
                      Request New {showAccountRequestModal === 'settlement' ? 'Settlement' : 'Payout'} Bank
                    </h3>
                    <span className="text-[10px] text-slate-500">Subject to CRM Admin Approval</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAccountRequestModal(null)
                    setFormError('')
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSubmitAccountRequest} className="space-y-2.5">
                {formError && (
                  <div className="p-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">Account Holder Name *</label>
                  <input
                    type="text"
                    value={reqHolderName}
                    className="w-full h-8 rounded-xl border border-slate-200 bg-slate-100 px-2.5 text-xs font-bold text-slate-800"
                    required
                    readOnly
                  />
                  <span className="text-[9px] text-slate-400">Must match registered franchise partner name</span>
                </div>

                <div>
                  <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">Bank Name *</label>
                  <input
                    type="text"
                    value={reqBankName}
                    onChange={(e) => setReqBankName(e.target.value)}
                    placeholder="e.g. ICICI Bank Ltd, Punjab National Bank"
                    className="w-full h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">Account Number *</label>
                    <input
                      type="password"
                      value={reqAccountNo}
                      onChange={(e) => setReqAccountNo(e.target.value)}
                      placeholder="Enter Account No"
                      className="w-full h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-mono font-medium text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">Confirm A/C No *</label>
                    <input
                      type="text"
                      value={reqConfirmAccountNo}
                      onChange={(e) => setReqConfirmAccountNo(e.target.value)}
                      placeholder="Confirm Account No"
                      className="w-full h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-mono font-medium text-slate-800"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">IFSC Code *</label>
                    <input
                      type="text"
                      value={reqIfsc}
                      onChange={(e) => setReqIfsc(e.target.value.toUpperCase())}
                      placeholder="e.g. ICIC0000047"
                      className="w-full h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-mono font-medium uppercase text-slate-800"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">Branch / City *</label>
                    <input
                      type="text"
                      value={reqBranch}
                      onChange={(e) => setReqBranch(e.target.value)}
                      placeholder="e.g. Civil Lines, Mainpuri"
                      className="w-full h-8 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-medium text-slate-800"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10.5px] font-semibold text-slate-600 block mb-0.5">
                    Upload Cancelled Cheque / Passbook Copy *
                  </label>
                  <label className="cursor-pointer border border-dashed border-slate-300 rounded-xl p-2.5 flex items-center justify-center gap-2 bg-slate-50 hover:bg-blue-50 transition-colors">
                    <Upload size={14} className="text-blue-600" />
                    <span className="text-[10.5px] text-slate-600 font-medium">
                      {reqFile ? reqFile.name : 'Select PDF or Cheque Image'}
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.png,.jpg,.jpeg"
                      onChange={(e) => {
                        if (e.target.files?.[0]) {
                          setReqFile(e.target.files[0])
                        }
                      }}
                    />
                  </label>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAccountRequestModal(null)
                      setFormError('')
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-xs"
                  >
                    Submit for Approval
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </>
    )
  }

  // Reusable Bank Account detail renderer for Settlement & Payout
  const renderBankAccountView = (type: 'settlement' | 'payout') => {
    const isSettlement = type === 'settlement'
    const accountInfo = bankInfo(type)

    const pending = pendingRequests[type]

    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Header */}
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setActiveSub('list')}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 active:scale-95 transition-all"
            >
              <ArrowLeft size={16} />
            </button>
            <h2 className="font-bold text-base">{accountInfo.title}</h2>
          </div>
          <span
            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
              accountInfo.approved
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
            }`}
          >
            {accountInfo.approved ? 'Active Approved' : accountInfo.status}
          </span>
        </div>

        {/* Pending Request Alert if present */}
        {pending && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 text-xs flex items-start gap-2.5 shadow-xs">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-200 text-amber-800 font-bold text-[10px]">
              !
            </div>
            <div>
              <span className="font-bold text-amber-900 block">Change Request Under Verification</span>
              <span className="text-amber-700 text-[11px] block mt-0.5">
                Requested: <strong>{pending.bankName}</strong> ({pending.accountNo}) on {pending.date}. Awaiting CRM Admin approval.
              </span>
            </div>
          </div>
        )}

        {/* Primary Bank Card */}
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b pb-2">
            <span className="text-xs font-bold text-slate-700">{accountInfo.cardTitle}</span>
            <span
              className={`rounded-full text-[10px] font-extrabold px-2 py-0.5 flex items-center gap-1 ${
                accountInfo.approved ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}
            >
              {accountInfo.approved ? (
                <>
                  <CheckCircle size={11} className="text-emerald-700" /> Verified & Mapped
                </>
              ) : (
                accountInfo.status
              )}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 block">Account Holder</span>
              <span className="font-bold text-slate-800">{accountInfo.holder}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 block">Bank Name</span>
              <span className="font-bold text-slate-800">{accountInfo.bank}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 block">Masked Account No</span>
              <span className="font-bold text-slate-800 font-mono">{accountInfo.accountNo}</span>
            </div>
            <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 block">IFSC Code</span>
              <span className="font-bold text-slate-800 font-mono">{accountInfo.ifsc}</span>
            </div>
            <div className="col-span-2 bg-slate-50 p-2 rounded-xl border border-slate-100">
              <span className="text-[10px] text-slate-500 block">Branch Address</span>
              <span className="font-bold text-slate-800">{accountInfo.branch}</span>
            </div>
          </div>

          <div className="pt-2">
            <div className="flex items-center justify-between text-[11px] text-slate-600 bg-blue-50/70 p-2 rounded-xl">
              <span className="flex items-center gap-1.5 font-medium">
                <FileCheck size={14} className="text-blue-600" /> {accountInfo.docLabel}
              </span>
              <button
                type="button"
                onClick={() => setViewDocModal({ type, title: accountInfo.previewTitle })}
                className="text-blue-700 font-bold underline cursor-pointer hover:text-blue-900"
              >
                View
              </button>
            </div>
          </div>
        </div>

        {/* Change Request Card */}
        <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4 text-center">
          <p className="text-xs text-slate-600 font-medium">
            Need to update your {isSettlement ? 'settlement' : 'payout'} bank? Per CRM policy, changes require Admin verification. Old
            verified accounts remain permanently archived in history.
          </p>
          <button
            type="button"
            onClick={() => setShowAccountRequestModal(type)}
            className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-xs hover:bg-blue-700 active:scale-95 transition-all"
          >
            <PlusCircle size={14} /> Submit New Account Request
          </button>
        </div>

        {/* Modals */}
        {renderModals()}
      </div>
    )
  }

  // 1. Settlement Account Detail View
  if (activeSub === 'settlement') {
    return renderBankAccountView('settlement')
  }

  // 2. Payout Account Detail View
  if (activeSub === 'payout') {
    return renderBankAccountView('payout')
  }

  // 3. Cash Loading Fund (CLF) Detail View (matching Section 3.3 and Page 4 Table!)
  if (activeSub === 'clf') {
    // The server records a CLF return as a date + UTR without an amount: once one is returned, its refund figure is unknown.
    const refundOf = (r: ClfItem) => (r.returnDate ? `Returned ${showDate(r.returnDate)}` : r.status === 'Approved' ? rs(0) : '—')
    const outstandingOf = (r: ClfItem) => (r.status === 'Approved' && !r.returnDate ? rs(r.depositAmount) : '—')
    const anyReturned = clfRecords.some((r) => r.returnDate)
    const totalRefunded = anyReturned ? '—' : rs(0)
    const totalOutstanding = anyReturned
      ? '—'
      : rs(clfRecords.filter((r) => r.status === 'Approved').reduce((acc, r) => acc + r.depositAmount, 0))

    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Header */}
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setActiveSub('list')} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
              <ArrowLeft size={16} />
            </button>
            <div>
              <h2 className="font-bold text-base leading-tight">Cash Loading Fund</h2>
            </div>
          </div>
          <button
            onClick={() => setShowClfDepositForm(!showClfDepositForm)}
            className="rounded-xl bg-white px-2.5 py-1 text-xs font-bold text-blue-900 shadow-xs hover:bg-blue-50"
          >
            {showClfDepositForm ? 'View Records' : '+ Deposit CLF'}
          </button>
        </div>

        {/* Dashboard Summary Cards (matching Section 3.3.E) */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">Total Deposited</span>
            <span className="text-sm font-black text-[#0B2A6B]">{rs(d.clfTotal)}</span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">Total Refunded</span>
            <span className="text-sm font-black text-emerald-600">{totalRefunded}</span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">Outstanding</span>
            <span className="text-sm font-black text-amber-600">{totalOutstanding}</span>
          </div>
        </div>

        {/* CLF Success Notification Toast */}
        {clfFormSuccess && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-2.5 text-xs text-emerald-800 flex items-center justify-between animate-in fade-in">
            <div className="flex items-center gap-2">
              <CheckCircle size={15} className="text-emerald-600 shrink-0" />
              <span className="font-semibold text-[11px]">{clfFormSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setClfFormSuccess(null)}
              className="text-emerald-600 hover:text-emerald-800 font-bold text-xs"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {/* CLF Deposit Entry Form matching Cash Loading Funds (CLF) specification */}
        {showClfDepositForm && (
          <form
            onSubmit={handleAddClfDeposit}
            className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-md space-y-3.5 animate-in fade-in"
          >
            {/* Form Title */}
            <div className="flex items-center justify-between border-b pb-2 border-slate-100">
              <h3 className="text-xs font-black text-[#0B2A6B] flex items-center gap-1.5">
                <PlusCircle size={15} className="text-blue-600" /> New Cash Loading Funds (CLF) Entry
              </h3>
              <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-full">
                Portal Sync
              </span>
            </div>

            {/* Section 1: Top Bar (ATM ID, HPY Code, Transaction Date) */}
            <div className="rounded-xl bg-slate-50/80 p-3 border border-slate-200/80 space-y-2.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Identification & Date</span>

              <div className="grid grid-cols-2 gap-2">
                {/* ATM ID */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                    ATM ID <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={clfSite?.siteId ?? ''}
                    onChange={(e) => setNewClfSite(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {sites.map((x) => (
                      <option key={x.siteId} value={x.siteId}>
                        {x.atmId} ({x.location})
                      </option>
                    ))}
                  </select>
                </div>

                {/* HPY Code */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                    HPY Code <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={newClfHpyCode}
                    onChange={() => undefined} // one HPY code per ATM: it follows the ATM ID
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={newClfHpyCode}>{newClfHpyCode || '—'}</option>
                  </select>
                </div>
              </div>

              {/* Transaction Date */}
              <div>
                <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                  Transaction Date <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="date"
                    value={newClfTxnDate}
                    onChange={(e) => setNewClfTxnDate(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Daily Settlement Account (Read-Only Reference Card matching screenshot) */}
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3 space-y-2">
              <div className="flex items-center justify-between border-b pb-1.5 border-blue-200/60">
                <span className="text-[11px] font-bold text-[#0B2A6B] flex items-center gap-1.5">
                  <Landmark size={14} className="text-blue-600" /> Daily Settlement Account
                </span>
                {clfAccount?.approval === 'Approved' ? (
                  <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full border border-emerald-300 flex items-center gap-1">
                    <CheckCircle size={10} /> Verified (FR)
                  </span>
                ) : (
                  <span className="text-[9.5px] font-bold text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full border border-amber-300 flex items-center gap-1">
                    {clfAccount?.approval ?? 'Not Mapped'} (FR)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">HPY Code</span>
                  <span className="font-bold text-slate-800">{newClfHpyCode || '—'}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">Bank Name</span>
                  <span className="font-bold text-slate-800">{clfAccount?.bank || '—'}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">Name As Per Pan (FR)</span>
                  <span className="font-bold text-slate-800 truncate block">{myFranchise.data?.nameOnPan || '—'}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">Pan Number (FR)</span>
                  <span className="font-mono font-bold text-slate-800">{myFranchise.data?.pan || '—'}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">Account Number (FR)</span>
                  <span className="font-mono font-bold text-blue-700">{maskNo(clfAccount?.accountNo)}</span>
                </div>
                <div className="bg-white p-2 rounded-lg border border-blue-100">
                  <span className="text-[9.5px] text-slate-400 font-semibold block">IFSC Code</span>
                  <span className="font-mono font-bold text-slate-800">{clfAccount?.ifsc || '—'}</span>
                </div>
              </div>

              <div className="bg-white p-2 rounded-lg border border-blue-100 text-xs">
                <span className="text-[9.5px] text-slate-400 font-semibold block">Beneficiary name (FR)</span>
                <span className="font-bold text-slate-800 truncate block">{clfAccount?.holder || '—'}</span>
              </div>
            </div>

            {/* Section 3: CLF Transaction Details (Fields 1 to 8 matching screenshot) */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
              <div className="flex items-center gap-1.5 border-b pb-1.5 border-slate-100">
                <FileText size={14} className="text-blue-600" />
                <h4 className="text-[11px] font-bold text-[#0B2A6B]">CLF Transaction Details</h4>
              </div>

              <div className="space-y-2.5 text-xs">
                {/* 1 & 2: Payment Type & UTR Number */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        1
                      </span>
                      Payment Type <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={newClfPaymentType}
                      onChange={(e) => setNewClfPaymentType(e.target.value)}
                      className="w-full h-9 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {clfPaymentTypes.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        2
                      </span>
                      UTR Number <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter UTR Number"
                      value={newClfUtr}
                      onChange={(e) => setNewClfUtr(e.target.value)}
                      className="w-full h-9 rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>
                </div>

                {/* 3 & 4: CLF Count & Sender Name */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        3
                      </span>
                      CLF Count <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={newClfCount}
                      onChange={(e) => setNewClfCount(e.target.value)}
                      className="w-full h-9 rounded-xl border border-slate-300 bg-slate-50 px-2.5 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {CLF_COUNTS.map((c) => (
                        <option key={c} value={c}>
                          {c} Loading
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        4
                      </span>
                      Sender Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter Sender Name"
                      value={newClfSenderName}
                      onChange={(e) => setNewClfSenderName(e.target.value)}
                      className="w-full h-9 rounded-xl border border-slate-300 px-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>
                </div>

                {/* 5: Sender Contact */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                    <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                      5
                    </span>
                    Sender Contact <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    placeholder="Enter Sender Contact"
                    value={newClfSenderContact}
                    onChange={(e) => setNewClfSenderContact(e.target.value)}
                    className="w-full h-9 rounded-xl border border-slate-300 px-3 font-mono text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>

                {/* 6 & 7: Sender Account Number & Sender IFSC */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        6
                      </span>
                      Sender Account No <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Enter Sender Account Number"
                      value={newClfSenderAccount}
                      onChange={(e) => setNewClfSenderAccount(e.target.value)}
                      className="w-full h-9 rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                      <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                        7
                      </span>
                      Sender IFSC <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="ENTER SENDER IFSC"
                      value={newClfSenderIfsc}
                      onChange={(e) => setNewClfSenderIfsc(e.target.value.toUpperCase())}
                      className="w-full h-9 rounded-xl border border-slate-300 px-2.5 font-mono text-xs font-bold text-slate-800 uppercase focus:outline-none focus:ring-2 focus:ring-blue-500"
                      required
                    />
                  </div>
                </div>

                {/* 8: HPY Account Number with 1-click Copy */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-700 block mb-1">
                    <span className="h-4 w-4 inline-flex items-center justify-center bg-blue-100 text-blue-800 rounded-md text-[9px] mr-1">
                      8
                    </span>
                    HPY Account Number <span className="text-red-500">*</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={newClfHpyAccount || '—'}
                      className="flex-1 h-9 rounded-xl border border-slate-300 bg-slate-50 px-3 font-mono font-bold text-blue-800 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!newClfHpyAccount) return
                        navigator.clipboard?.writeText(newClfHpyAccount)
                        setCopiedHpyAcct(true)
                        setTimeout(() => setCopiedHpyAcct(false), 2000)
                      }}
                      className="h-9 px-3 rounded-xl border border-blue-200 bg-blue-50 text-blue-700 text-xs font-bold hover:bg-blue-100 flex items-center gap-1 active:scale-95 transition-all"
                    >
                      {copiedHpyAcct ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      <span>{copiedHpyAcct ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <span className="text-[9.5px] text-slate-400 block mt-0.5">
                    Beneficiary account allocated by Hitachi/Dexter for cash loading
                  </span>
                </div>
              </div>
            </div>

            {/* Section 4: Deposit Amount & Payment Slip Upload */}
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">
                  Deposit Amount (₹) <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-slate-400 font-bold text-sm">₹</span>
                  <input
                    type="number"
                    value={newClfAmount}
                    onChange={(e) => setNewClfAmount(e.target.value)}
                    placeholder="Enter deposit amount"
                    className="w-full h-9 rounded-xl border border-slate-300 pl-7 pr-3 text-xs font-black text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    required
                  />
                </div>
              </div>

              {/* Upload Slip */}
              <div>
                <label className="text-[11px] font-bold text-slate-700 block mb-1">Upload Payment Slip / Bank Receipt</label>
                <input
                  type="file"
                  ref={clfFileInputRef}
                  accept="application/pdf,image/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      setNewClfReceiptFile(e.target.files[0])
                    }
                  }}
                />

                <div
                  onClick={() => clfFileInputRef.current?.click()}
                  className="border-2 border-dashed border-blue-300 hover:border-blue-500 rounded-xl p-3 text-center bg-blue-50/40 cursor-pointer transition-all"
                >
                  <Upload size={20} className="mx-auto text-blue-600 mb-1" />
                  {newClfReceiptFile ? (
                    <div>
                      <span className="font-bold text-blue-800 text-xs block truncate">{newClfReceiptFile.name}</span>
                      <span className="text-[10px] text-slate-500">
                        {Math.round(newClfReceiptFile.size / 1024)} KB • Click to change file
                      </span>
                    </div>
                  ) : (
                    <div>
                      <span className="font-bold text-slate-700 text-xs block">Tap to select receipt image or PDF</span>
                      <span className="text-[10px] text-slate-400">PNG, JPG, PDF up to 10MB</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Form Action Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowClfDepositForm(false)}
                className="flex-1 h-10 rounded-xl border border-slate-300 bg-white font-bold text-xs text-slate-700 hover:bg-slate-50 active:scale-95 transition-all"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md active:scale-95 transition-all flex items-center justify-center gap-1.5"
              >
                <CheckCircle size={14} /> Submit CLF Deposit
              </button>
            </div>
          </form>
        )}

        {/* Consolidated Transaction History - Tiles View (matching reference image) */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-700">CLF Deposit & Refund Records</span>
            <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">{clfRecords.length} Entries</span>
          </div>

          <div className="space-y-2.5">
            {clfRecords.length === 0 && (
              <p className="px-1 text-[11px] text-slate-500">{d.finLoad.error ?? (d.finLoad.loading ? 'Loading…' : 'No records yet.')}</p>
            )}
            {clfRecords.map((r) => {
              const getStatusStyle = (status: string) => {
                switch (status) {
                  case 'Approved':
                    return 'bg-emerald-100/90 text-emerald-800 border-emerald-200'
                  case 'Pending at Finance':
                  case 'Pending at Admin':
                    return 'bg-amber-100/90 text-amber-800 border-amber-200'
                  default:
                    return 'bg-slate-100 text-slate-700 border-slate-200'
                }
              }

              return (
                <div
                  key={r.clfReference}
                  onClick={() => setSelectedClfRecord(r)}
                  className="group rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs hover:border-blue-400 hover:shadow-md active:scale-[0.99] transition-all cursor-pointer space-y-2.5"
                >
                  {/* Top Row: Primary ID + Docket/UTR & Status Pill + Chevron */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-[#0B2A6B] group-hover:text-blue-700 tracking-tight">{r.clfReference}</h3>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">Docket No. : {r.txnId}</p>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${getStatusStyle(r.status)}`}>
                        {r.status}
                      </span>
                      <ChevronRight size={16} className="text-slate-400 group-hover:text-blue-600 transition-colors" />
                    </div>
                  </div>

                  {/* Middle Row: ATM ID (left) and Problem / Deposit Amount (right) */}
                  <div className="flex items-start justify-between text-xs pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400 text-[11px]">ATM ID: </span>
                      <span className="font-bold text-slate-800 text-xs">{r.atmId}</span>
                    </div>

                    <div className="text-right">
                      <span className="text-slate-400 text-[11px] block">Deposit Amount:</span>
                      <span className="font-bold text-[#0B2A6B] text-xs block">{rs(r.depositAmount)}</span>
                    </div>
                  </div>

                  {/* Refund & Outstanding Row */}
                  <div className="flex items-center justify-between text-[11px] bg-slate-50/70 p-2 rounded-xl">
                    <div>
                      <span className="text-slate-400 text-[10.5px]">Refund: </span>
                      <span className="font-bold text-emerald-600">{refundOf(r)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 text-[10.5px]">Balance: </span>
                      <span className="font-bold text-amber-600">{outstandingOf(r)}</span>
                    </div>
                  </div>

                  {/* Bottom Row: Raised date */}
                  <div className="flex items-center justify-between text-[10.5px] text-slate-400 pt-0.5">
                    <span>Raised: {showDate(r.depositDate)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* CLF Detail Modal on Tile Tap */}
        {selectedClfRecord && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div>
                  <h3 className="font-bold text-sm text-[#0B2A6B]">{selectedClfRecord.clfReference}</h3>
                  <p className="text-[10px] text-slate-500 font-mono">Docket No. : {selectedClfRecord.txnId}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedClfRecord(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  <X size={15} />
                </button>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <span className="text-slate-500 text-[11px]">Status</span>
                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-blue-100 text-blue-800">
                    {selectedClfRecord.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">ATM ID</span>
                    <span className="font-bold text-slate-800 text-xs">{selectedClfRecord.atmId}</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">Deposit Amount</span>
                    <span className="font-black text-[#0B2A6B] text-xs">{rs(selectedClfRecord.depositAmount)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">Refund Amount</span>
                    <span className="font-bold text-emerald-600 text-xs">{refundOf(selectedClfRecord)}</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">Outstanding</span>
                    <span className="font-bold text-amber-600 text-xs">{outstandingOf(selectedClfRecord)}</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">Raised Date</span>
                    <span className="font-semibold text-slate-800 text-xs">{showDate(selectedClfRecord.depositDate)}</span>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="text-slate-400 text-[10px] block">Expected Refund</span>
                    <span className="font-semibold text-slate-800 text-xs">—</span>
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedClfRecord(null)}
                  className="w-full py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 shadow-xs"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  // 4. WLA Statement Screen (Matching WhatsApp Image 2026-11-12 at 4.57.59 PM.jpeg)
  if (activeSub === 'wla') {
    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Top Header */}
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setActiveSub('list')} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
              <ArrowLeft size={16} />
            </button>
            <h2 className="font-bold text-base">Statement Upload</h2>
          </div>
          <span className="text-xs text-blue-200">WLA Account</span>
        </div>

        {/* Form Container */}
        <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3.5">
          {/* ATM ID Field */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Building2 size={16} className="text-blue-600" />
              <span>ATM ID</span>
            </div>
            <select
              value={wlaSite?.siteId ?? ''}
              onChange={(e) => setWlaSiteId(e.target.value)}
              aria-label="ATM ID"
              className="appearance-none bg-transparent text-right font-mono font-bold text-xs text-slate-900 focus:outline-none"
            >
              {d.wlaSites.length === 0 && <option value="">—</option>}
              {d.wlaSites.map((x) => (
                <option key={x.siteId} value={x.siteId}>
                  {x.atmId}
                </option>
              ))}
            </select>
          </div>

          {/* Month-Year Field */}
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <Calendar size={16} className="text-blue-600" />
              <span>MONTH-YEAR</span>
            </div>
            <div className="relative flex items-center gap-1.5 font-bold text-xs text-slate-900">
              <span>{wlaMonthYear}</span>
              <Calendar size={14} className="text-blue-600" />
              <input
                type="month"
                value={wlaPeriod}
                max={thisMonth()}
                onChange={(e) => setWlaPeriod(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                aria-label="Month and year"
                className="absolute inset-0 w-full cursor-pointer opacity-0"
              />
            </div>
          </div>

          {/* Upload PDF Box */}
          <div className="rounded-2xl border-2 border-dashed border-blue-300 bg-blue-50/30 p-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
              <Upload size={22} />
            </div>
            <p className="mt-2 text-xs font-bold text-[#0B2A6B]">UPLOAD STATEMENT (PDF only allowed)</p>
            {wlaSelectedFile ? (
              <div className="mt-2 inline-flex items-center gap-2 rounded-xl bg-blue-100/80 px-3 py-1.5 text-xs font-bold text-blue-900 border border-blue-200">
                <FileCheck size={14} className="text-blue-700" />
                <span className="font-mono">{wlaSelectedFile.name}</span>
                <button type="button" onClick={() => setWlaSelectedFile(null)} className="text-slate-400 hover:text-slate-600 ml-1">
                  <X size={13} />
                </button>
              </div>
            ) : (
              <label className="mt-2 inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs cursor-pointer hover:bg-blue-700 active:scale-95 transition-all">
                <Upload size={12} /> Upload PDF
                <input
                  type="file"
                  accept=".pdf"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      setWlaSelectedFile(e.target.files[0])
                    }
                  }}
                />
              </label>
            )}
          </div>

          {/* Password Protected Radio & Password Field */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
            <span className="text-[11px] font-bold text-slate-700 block">🔒 IS THE DOCUMENT PASSWORD PROTECTED?</span>
            <div className="flex items-center gap-6 text-xs font-semibold text-slate-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pwdProtected"
                  checked={isPasswordProtected === 'yes'}
                  onChange={() => setIsPasswordProtected('yes')}
                  className="text-blue-600"
                />
                <span>Yes</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="pwdProtected"
                  checked={isPasswordProtected === 'no'}
                  onChange={() => {
                    setIsPasswordProtected('no')
                    setWlaPassword('')
                  }}
                  className="text-blue-600"
                />
                <span>No</span>
              </label>
            </div>

            {/* When 'yes' is selected: Password Input Feature */}
            {isPasswordProtected === 'yes' && (
              <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5 animate-in fade-in slide-in-from-top-1 duration-150">
                <div className="flex items-center justify-between">
                  <label className="text-[10.5px] font-bold text-slate-700 flex items-center gap-1">
                    <Lock size={12} className="text-blue-600" />
                    DOCUMENT PASSWORD *
                  </label>
                </div>
                <div className="relative">
                  <input
                    type={showWlaPassword ? 'text' : 'password'}
                    value={wlaPassword}
                    onChange={(e) => setWlaPassword(e.target.value)}
                    placeholder="Enter PDF password (e.g. DOB/PAN)"
                    className="w-full h-9 rounded-xl border border-slate-300 bg-white px-3 pr-10 text-xs font-mono font-medium text-slate-900 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 shadow-xs"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowWlaPassword(!showWlaPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    title={showWlaPassword ? 'Hide password' : 'Show password'}
                  >
                    {showWlaPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Upload Button */}
          <button
            type="button"
            onClick={() => void handleUploadWla()}
            disabled={saving}
            className="w-full h-11 rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-all"
          >
            <Upload size={16} /> UPLOAD
          </button>

          {/* Statement History Header Button */}
          <div className="flex items-center justify-center rounded-xl border border-blue-300 bg-blue-50/60 py-2 text-xs font-extrabold text-[#0B2A6B] gap-1.5">
            <FileBarChart size={15} />
            STATEMENT HISTORY
          </div>

          {/* Statement History Table */}
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <table className="w-full text-center text-xs">
              <thead className="bg-blue-100/70 text-[#0B2A6B] font-bold text-[11px]">
                <tr>
                  <th className="py-2">MONTH</th>
                  <th className="py-2">STATUS</th>
                  <th className="py-2">REMARKS</th>
                  <th className="py-2">DOWNLOAD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-[11px]">
                {d.wlaStatements.length === 0 && (
                  <tr>
                    <td colSpan={4} className="py-2.5 text-slate-400">
                      No records yet.
                    </td>
                  </tr>
                )}
                {d.wlaStatements.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 font-bold text-slate-800">
                      {fmtMonth(s.period, true).toUpperCase()}
                      {d.wlaSites.length > 1 && ` · ${s.atmId}`}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                          s.status === 'Accepted' || s.status === 'Processed'
                            ? 'bg-emerald-100 text-emerald-700'
                            : s.status === 'Pending Verification'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-rose-100 text-rose-700'
                        }`}
                      >
                        {s.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-2.5 text-slate-400">{s.reason || s.remark || (s.passwordProtected ? 'Password Protected' : '-')}</td>
                    <td className="py-2.5">
                      <button onClick={() => void downloadWla(s.id)} className="text-red-600 hover:text-red-700 mx-auto">
                        <Download size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    )
  }

  // 5. Security Deposit Screen (Matching WhatsApp Image 2026-11-12 at 5.00.45 PM.jpeg)
  if (activeSub === 'security-deposit') {
    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
          <div className="flex items-center gap-2.5">
            <button onClick={() => setActiveSub('list')} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
              <ArrowLeft size={16} />
            </button>
            <h2 className="font-bold text-base">Security Deposits</h2>
          </div>
          <span className="text-xs text-blue-200">Site-wise Record</span>
        </div>

        <form onSubmit={handleSubmitSd} className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Select ATM ID</label>
            <select
              value={sdSite?.siteId ?? ''}
              onChange={(e) => setSdSiteId(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            >
              {sites.map((x) => (
                <option key={x.siteId} value={x.siteId}>
                  {x.atmId} ({x.location})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">FUND AMOUNT</label>
            <input
              type="text"
              value={sdAmount}
              onChange={(e) => setSdAmount(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">DATE (dd/mm/yyyy)</label>
              <input
                type="text"
                value={sdDate}
                onChange={(e) => setSdDate(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-slate-600 block mb-1">UTR NO</label>
              <input
                type="text"
                value={sdUtr}
                onChange={(e) => setSdUtr(e.target.value)}
                className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">Select Bank</label>
            <select
              value={sdBank}
              onChange={(e) => setSdBank(e.target.value)}
              className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-800"
            >
              <option value="">Select Bank</option>
              {banks.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-dashed border-red-300 bg-red-50/20 p-4 text-center">
            <span className="text-[11px] font-bold text-slate-700 block mb-2">UPLOAD CONFIRMATION SLIP (IMAGE OR PDF)</span>
            <input
              type="file"
              ref={sdFileInputRef}
              accept="application/pdf,image/png,image/jpeg"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.[0]) {
                  setSdSlip(e.target.files[0])
                }
              }}
            />
            <button
              type="button"
              onClick={() => sdFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 text-white font-bold text-xs"
            >
              <Upload size={13} /> {sdSlip ? sdSlip.name : 'Upload Image or Pdf'}
            </button>
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-600 block mb-1">VERIFICATION STATUS</label>
            <div
              className={`h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 flex items-center text-xs font-bold ${sdStatusColor(sdStatus)}`}
            >
              {sdStatus === 'Approved' ? 'Approved by Authorized CRM Finance Team' : sdStatus || '—'}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full h-11 rounded-2xl border-2 border-red-600 text-red-600 font-extrabold text-xs hover:bg-red-50 tracking-wider"
          >
            UPDATE
          </button>
        </form>

        {/* History Table */}
        <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
          <span className="text-xs font-bold text-slate-800 block border-b pb-1">Security Deposit History</span>
          {d.sdMine.length === 0 && (
            <p className="py-1 text-[10px] text-slate-400">{d.finLoad.error ?? (d.finLoad.loading ? 'Loading…' : 'No records yet.')}</p>
          )}
          {d.sdMine.map((item) => (
            <div key={item.id} className="flex items-center justify-between py-1 text-xs">
              <div>
                <span className="font-bold text-slate-800">{item.atmId}</span>
                <span className="text-[10px] text-slate-400 block">
                  {item.txnNumber || '—'} • {showDate(item.transactionDate || item.paymentDate)}
                </span>
              </div>
              <div className="text-right">
                <span className="font-extrabold text-[#0B2A6B] block">{rs(num(item.amount))}</span>
                <span className={`text-[10px] font-bold ${sdStatusColor(sdStatusOf(item))}`}>{sdStatusOf(item)}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    )
  }

  // Modals for GST (Invoice Preview & Document Viewer)
  const renderGstModals = () => {
    return (
      <>
        {/* GST Invoice Preview Modal */}
        {previewGstInvoice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150 overflow-y-auto">
            <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl space-y-3 my-auto max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                    <Percent size={15} />
                  </div>
                  <div>
                    <h3 className="font-bold text-xs text-slate-900">Tax Invoice Preview</h3>
                    <span className="text-[10px] text-slate-500 font-mono">{previewGstInvoice.invoiceNo}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewGstInvoice(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Realistic Tax Invoice Simulation */}
              <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-slate-50 to-white p-3.5 space-y-3 text-[11px] shadow-xs">
                {/* Header */}
                <div className="text-center border-b border-slate-200 pb-2">
                  <span className="text-[10px] uppercase tracking-wider font-extrabold text-blue-900 block">Tax Invoice</span>
                  <h4 className="font-black text-xs text-slate-900">DEXTER INDIA SERVICES PVT. LTD.</h4>
                  <p className="text-[9.5px] text-slate-500">GSTIN: — • State: —</p>
                </div>

                {/* Billed to */}
                <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400 text-[10px]">Billed To:</span>
                    <span className="font-bold text-slate-800">{previewGstInvoice.franchiseeName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 text-[10px]">Franchise GSTIN:</span>
                    <span className="font-mono font-bold text-slate-900">{previewGstInvoice.gstNumber}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400 text-[10px]">Invoice Date:</span>
                    <span className="font-medium text-slate-700">{previewGstInvoice.invoiceDate}</span>
                  </div>
                </div>

                {/* Line items table */}
                <div className="rounded-xl border border-slate-200 overflow-hidden text-[10.5px]">
                  <div className="bg-slate-100 font-bold px-2 py-1 text-slate-700 flex justify-between">
                    <span>Description (SAC —)</span>
                    <span>Amount (₹)</span>
                  </div>
                  <div className="p-2 space-y-1 divide-y divide-slate-100">
                    <div className="flex justify-between pt-1">
                      <span className="text-slate-600">ATM Operations Fee ({previewGstInvoice.month})</span>
                      <span className="font-mono font-bold text-slate-800">
                        ₹{previewGstInvoice.basicAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="text-slate-600">
                        {previewGstInvoice.igst ? 'IGST' : 'CGST'} @{' '}
                        {(previewGstInvoice.igst ? previewGstInvoice.gstRatePct : previewGstInvoice.gstRatePct / 2).toFixed(1)}%
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        ₹{(previewGstInvoice.igst || previewGstInvoice.cgst).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1">
                      <span className="text-slate-600">
                        SGST @ {(previewGstInvoice.igst ? 0 : previewGstInvoice.gstRatePct / 2).toFixed(1)}%
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        ₹{previewGstInvoice.sgst.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="flex justify-between pt-1 font-bold bg-blue-50/60 p-1 rounded">
                      <span className="text-blue-950">Total Invoice Value (INR)</span>
                      <span className="font-mono text-[#0B2A6B]">
                        ₹{previewGstInvoice.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Stamp & Signature requirement box */}
                <div className="p-2 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 text-center">
                  <span className="text-[10px] font-bold text-amber-900 block">Physical Signature & Franchisee Seal Required</span>
                  <span className="text-[9px] text-amber-700">Print this PDF, sign & stamp in bottom-right corner, then upload back.</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void downloadFile(previewGstInvoice.originalFile, 'The invoice PDF is not ready yet.')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100"
                >
                  <Download size={13} /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewGstInvoice(null)}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* GST Document Viewer Modal */}
        {viewGstDocModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 animate-in fade-in duration-150">
            <div className="w-full max-w-sm rounded-3xl bg-white p-4 shadow-2xl space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <div className="flex items-center gap-2">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
                    <FileCheck size={16} />
                  </div>
                  <div>
                    <h3 className="font-bold text-xs text-slate-800">{viewGstDocModal.title}</h3>
                    <span className="text-[10px] text-slate-500 font-mono truncate max-w-[200px] block">{viewGstDocModal.doc.name}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewGstDocModal(null)}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200"
                >
                  <X size={15} />
                </button>
              </div>

              {/* Preview card */}
              <div className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 text-center space-y-2">
                <div className="flex h-12 w-12 mx-auto items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <FileCheck size={24} />
                </div>
                <h4 className="font-bold text-xs text-slate-800">{viewGstDocModal.doc.name}</h4>
                <p className="text-[10px] text-slate-500">
                  {viewGstDocModal.approved ? 'Verified document' : 'Document'} attached for GST input tax credit reconciliation.
                </p>
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[9.5px] font-bold border ${
                    viewGstDocModal.approved
                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      : 'bg-amber-100 text-amber-800 border-amber-300'
                  }`}
                >
                  {viewGstDocModal.approved ? 'COMPLIANCE VERIFIED' : viewGstDocModal.doc.fileId ? 'UNDER VERIFICATION' : 'NOT SUBMITTED'}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => void downloadFile(viewGstDocModal.doc, 'This file is not available.')}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 text-xs font-bold hover:bg-slate-100"
                >
                  <Download size={13} /> Download
                </button>
                <button
                  type="button"
                  onClick={() => setViewGstDocModal(null)}
                  className="px-4 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    )
  }

  // 6. GST Screen (Dedicated Monthly Tiles + Dedicated Month Page)
  if (activeSub === 'gst') {
    const currentGstRecord = gstRecords.find((r) => r.id === selectedGstId)

    // A) If a month is selected: Dedicated Upload & Invoice Page
    if (currentGstRecord) {
      return (
        <div className="space-y-4 pb-8 pt-3 px-3">
          {/* Top Header */}
          <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedGstId(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 active:scale-95 transition-all"
              >
                <ArrowLeft size={16} />
              </button>
              <div>
                <h2 className="font-bold text-base leading-tight">GST Filing Details</h2>
                <span className="text-[10px] text-blue-200">{currentGstRecord.month}</span>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                currentGstRecord.status === 'Verified & Approved'
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                  : currentGstRecord.status === 'Submitted'
                    ? 'bg-blue-500/20 text-blue-200 border-blue-400/30'
                    : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
              }`}
            >
              {currentGstRecord.status}
            </span>
          </div>

          {/* Month & Invoice Summary Card */}
          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-xs font-bold text-slate-700">Tax Invoice Summary</span>
              <span className="text-[10.5px] font-mono font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-lg border border-blue-200">
                {currentGstRecord.invoiceNo}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">Billed Franchisee</span>
                <span className="font-bold text-slate-800">{currentGstRecord.franchiseeName}</span>
              </div>
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">Invoice Date</span>
                <span className="font-bold text-slate-800">{currentGstRecord.invoiceDate}</span>
              </div>
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">Basic Amount</span>
                <span className="font-bold text-slate-800">
                  ₹{currentGstRecord.basicAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="bg-slate-50 p-2 rounded-xl border border-slate-100">
                <span className="text-[10px] text-slate-400 block font-medium">
                  GST ({currentGstRecord.igst ? 'IGST' : 'CGST+SGST'} {currentGstRecord.gstRatePct}%)
                </span>
                <span className="font-bold text-slate-800">
                  ₹
                  {(currentGstRecord.cgst + currentGstRecord.sgst + currentGstRecord.igst).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="col-span-2 bg-blue-50/70 p-2.5 rounded-xl border border-blue-200 flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-slate-500 block font-medium">Total Gross Invoice Amount</span>
                  <span className="text-base font-black text-[#0B2A6B]">
                    ₹{currentGstRecord.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 block">Filing Due Date</span>
                  <span className="text-xs font-bold text-rose-600">{currentGstRecord.dueDate}</span>
                </div>
              </div>
            </div>
          </div>

          {/* STEP 1: Download System Generated Invoice */}
          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700 font-bold text-xs">1</div>
              <div>
                <h3 className="font-bold text-xs text-[#0B2A6B]">Download Dexter GST Invoice</h3>
                <p className="text-[10.5px] text-slate-500">Download pre-generated PDF to sign and affix franchise stamp</p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void downloadFile(currentGstRecord.originalFile, 'The invoice PDF is not ready yet.')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-xs hover:bg-blue-700 active:scale-95 transition-all"
              >
                <Download size={14} /> Download Invoice (PDF)
              </button>
              <button
                type="button"
                onClick={() => setPreviewGstInvoice(currentGstRecord)}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 bg-slate-50 text-slate-700 font-bold text-xs hover:bg-slate-100 active:scale-95 transition-all"
              >
                <Eye size={14} /> Preview
              </button>
            </div>
          </div>

          {/* STEP 2: Upload Signed & Stamped Invoice */}
          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700 font-bold text-xs">2</div>
              <div>
                <h3 className="font-bold text-xs text-[#0B2A6B]">Upload Signed & Stamped Invoice *</h3>
              </div>
            </div>

            {gstSignedFile ? (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-3 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs">
                  <FileCheck size={18} className="text-emerald-700 shrink-0" />
                  <div>
                    <span className="font-bold text-emerald-900 block text-xs">{gstSignedFile.name}</span>
                    <span className="text-[10px] text-emerald-700">Signed & Stamped copy attached</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setViewGstDocModal({
                        title: 'Signed & Stamped GST Invoice',
                        doc: gstSignedFile,
                        approved: !gstSignedFile.file && currentGstRecord.status === 'Verified & Approved',
                      })
                    }
                    className="text-blue-700 font-bold text-xs underline px-1.5 py-1"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => setGstSignedFile(null)}
                    className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ) : (
              <label className="border-2 border-dashed border-blue-300 rounded-2xl p-4 flex flex-col items-center justify-center gap-1.5 bg-blue-50/30 hover:bg-blue-50/70 transition-colors cursor-pointer text-center">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                  <Upload size={18} />
                </div>
                <span className="font-bold text-xs text-[#0B2A6B]">Tap to Upload Signed & Stamped Invoice</span>
                <span className="text-[10.5px] text-slate-500">PDF, JPG, PNG allowed (Max 5MB)</span>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) {
                      setGstSignedFile({ name: e.target.files[0].name, file: e.target.files[0] })
                    }
                  }}
                />
              </label>
            )}
          </div>

          {/* STEP 3: Attach 2-3 Supporting Files (Including GSTR-2B Screenshot) */}
          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700 font-bold text-xs">3</div>
              <div>
                <h3 className="font-bold text-xs text-[#0B2A6B]">Supporting Documents (2-3 Files) *</h3>
                <p className="text-[10.5px] text-slate-500">Attach GSTR-2B portal screenshot & filing receipts</p>
              </div>
            </div>

            {/* Required Item: GSTR-2B Screenshot */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <span className="font-bold text-xs text-amber-950 flex items-center gap-1">
                    <AlertCircle size={13} className="text-amber-700" /> GSTR-2B Screenshot / ITC Proof *
                  </span>
                </div>
              </div>

              {gstGstr2bFile ? (
                <div className="bg-white p-2.5 rounded-lg border border-amber-300 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <FileCheck size={14} className="text-amber-700" />
                    <span className="text-xs truncate max-w-[180px]">{gstGstr2bFile.name}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        setViewGstDocModal({
                          title: 'GSTR-2B Portal Screenshot',
                          doc: gstGstr2bFile,
                          approved: !gstGstr2bFile.file && currentGstRecord.status === 'Verified & Approved',
                        })
                      }
                      className="text-blue-700 font-bold text-xs underline px-1"
                    >
                      View
                    </button>
                    <button type="button" onClick={() => setGstGstr2bFile(null)} className="text-slate-400 hover:text-rose-600 p-1">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ) : (
                <label className="border border-dashed border-amber-300 rounded-xl p-2.5 flex items-center justify-center gap-2 bg-white hover:bg-amber-100/50 cursor-pointer transition-colors">
                  <Upload size={14} className="text-amber-700" />
                  <span className="text-xs font-bold text-amber-900">Upload GSTR-2B Screenshot</span>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setGstGstr2bFile({ name: e.target.files[0].name, file: e.target.files[0] })
                      }
                    }}
                  />
                </label>
              )}
            </div>

            {/* Additional 1-2 Supporting Documents (Challan, CA Certificate, Bank Proof) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Additional Documents ({gstSupportingFiles.length}/2 attached)</span>
              </div>

              {gstSupportingFiles.map((file, idx) => (
                <div key={idx} className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                  <div className="flex items-center gap-2">
                    <FileText size={14} className="text-blue-600" />
                    <span className="font-semibold text-slate-800 text-xs truncate max-w-[200px]">{file.name}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setViewGstDocModal({
                          title: `Supporting Doc ${idx + 1}`,
                          doc: file,
                          approved: !file.file && currentGstRecord.status === 'Verified & Approved',
                        })
                      }
                      className="text-blue-700 font-bold underline text-xs"
                    >
                      View
                    </button>
                    <button
                      type="button"
                      onClick={() => setGstSupportingFiles(gstSupportingFiles.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-600 p-1"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}

              {gstSupportingFiles.length < 2 && (
                <label className="border border-dashed border-slate-300 rounded-xl p-2 flex items-center justify-center gap-1.5 bg-slate-50 hover:bg-blue-50 cursor-pointer text-xs font-bold text-blue-700 transition-colors">
                  <PlusCircle size={14} /> Attach Additional Supporting Document
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files?.[0]) {
                        setGstSupportingFiles([...gstSupportingFiles, { name: e.target.files[0].name, file: e.target.files[0] }])
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>

          {/* STEP 4: Declaration & Submit Form */}
          <form onSubmit={handleSubmitGstFiling} className="rounded-2xl border border-blue-200 bg-white p-4 shadow-xs space-y-3">
            <div>
              <label className="text-[10.5px] font-semibold text-slate-600 block mb-1">
                Franchise Remarks / Tax Filing Notes (Optional)
              </label>
              <textarea
                value={gstRemarks}
                onChange={(e) => setGstRemarks(e.target.value)}
                placeholder="e.g. GSTR-3B filed on 18th, ITC reflected in Table 4(A)(5)..."
                rows={2}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </div>

            <label className="flex items-start gap-2 cursor-pointer bg-slate-50 p-2.5 rounded-xl border border-slate-200">
              <input
                type="checkbox"
                checked={gstDeclaration}
                onChange={(e) => setGstDeclaration(e.target.checked)}
                className="mt-0.5 rounded text-blue-600 focus:ring-blue-500"
                required
              />
              <span className="text-[10.5px] text-slate-600 leading-tight">
                I declare that the uploaded GST invoice has been physically signed & stamped with proprietor seal, and Dexter India ITC is
                verified in GSTR-2B.
              </span>
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full h-11 rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.99] transition-all"
            >
              <Upload size={16} /> Submit GST Compliance for Verification
            </button>
          </form>

          {renderGstModals()}
        </div>
      )
    }

    // B) Main Month Tiles List View
    return (
      <div className="space-y-4 pb-6 pt-3 px-3">
        {/* Top Header */}
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setActiveSub('list')}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15 active:scale-95 transition-all"
            >
              <ArrowLeft size={16} />
            </button>
            <div>
              <h2 className="font-bold text-base leading-tight">GST Invoices & Filing</h2>
            </div>
          </div>
          <span className="rounded-xl bg-white/20 px-2 py-1 text-xs font-bold text-white border border-white/20">
            FY {fyOf(todayIso())}
          </span>
        </div>

        {/* GST KPI Summary Cards */}
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">Filed Months</span>
            <span className="text-sm font-black text-emerald-700">
              {gstRecords.filter((r) => r.status === 'Verified & Approved').length}
            </span>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">In Verification</span>
            <span className="text-sm font-black text-blue-700">{gstRecords.filter((r) => r.status === 'Submitted').length}</span>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-2">
            <span className="text-[9.5px] font-bold text-slate-500 block">Pending Action</span>
            <span className="text-sm font-black text-amber-700">{gstRecords.filter((r) => r.status === 'Action Required').length}</span>
          </div>
        </div>

        {/* Month Tiles List */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold text-slate-700">Monthly Invoices ({gstRecords.length})</span>
          </div>

          {gstRecords.length === 0 && (
            <p className="px-1 text-[11px] text-slate-500">{gst.error || (gst.loading ? 'Loading…' : 'No records yet.')}</p>
          )}
          {gstRecords.map((m) => {
            const isPending = m.status === 'Action Required'
            const isSubmitted = m.status === 'Submitted'
            return (
              <div
                key={m.id}
                onClick={() => handleOpenGstMonth(m)}
                className="group rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs hover:border-blue-400 hover:shadow-md active:scale-[0.99] transition-all cursor-pointer space-y-2.5"
              >
                {/* Top Row: Month Name & Status Pill + Chevron */}
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B2A6B] group-hover:text-blue-700 tracking-tight">{m.month}</h3>
                    <p className="text-[10.5px] text-slate-500 font-mono mt-0.5">Inv No : {m.invoiceNo}</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${
                        m.status === 'Verified & Approved'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                          : isSubmitted
                            ? 'bg-blue-100 text-blue-800 border-blue-300'
                            : 'bg-amber-100 text-amber-800 border-amber-300'
                      }`}
                    >
                      {m.status}
                    </span>
                    <ChevronRight size={16} className="text-slate-400 group-hover:text-blue-600 transition-colors" />
                  </div>
                </div>

                {/* Middle Row: Amounts */}
                <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                  <div>
                    <span className="text-slate-400 text-[10.5px] block">Invoice Date</span>
                    <span className="font-semibold text-slate-800 text-xs">{m.invoiceDate}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 text-[10.5px] block">Gross Amount (with GST)</span>
                    <span className="font-bold text-[#0B2A6B] text-xs">
                      ₹{m.totalAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Bottom Row: Status Tag & Due Date */}
                <div className="flex items-center justify-between text-[10.5px] bg-slate-50/80 p-2 rounded-xl">
                  {isPending && (
                    <span className="text-amber-700 font-semibold flex items-center gap-1">
                      <AlertCircle size={12} /> {m.rejectReason ? `Rejected: ${m.rejectReason}` : 'Upload Signed Copy & GSTR-2B'}
                    </span>
                  )}
                  {isSubmitted && (
                    <span className="text-blue-700 font-semibold flex items-center gap-1">
                      <CheckCircle size={12} /> Under Verification • {m.submissionDate}
                    </span>
                  )}
                  {m.status === 'Verified & Approved' && (
                    <span className="text-emerald-700 font-semibold flex items-center gap-1">
                      <CheckCircle size={12} /> Verified & ITC Mapped
                    </span>
                  )}

                  <span className="text-slate-400">Due: {m.dueDate}</span>
                </div>
              </div>
            )
          })}
        </div>

        {renderGstModals()}
      </div>
    )
  }

  // 7, 8: TDS, Dynamic Limit screens
  const tdsYears = [...new Set(d.tdsMine.map((t) => t.fy))].join(', ')
  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-3 text-white">
        <div className="flex items-center gap-2.5">
          <button onClick={() => setActiveSub('list')} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
            <ArrowLeft size={16} />
          </button>
          <h2 className="font-bold text-base capitalize">{activeSub.replace('-', ' ')}</h2>
        </div>
      </div>

      <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm space-y-3">
        {activeSub === 'tds' && (
          <div>
            <p className="text-xs text-slate-600 mb-3">
              Quarterly TDS Certificates uploaded by Backend Finance Team{tdsYears && ` for FY ${tdsYears}`}:
            </p>
            <div className="space-y-2">
              {d.tdsMine.length === 0 && <p className="text-xs text-slate-500">No records yet.</p>}
              {d.tdsMine.map((t) => (
                <div key={t.id} className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50 text-xs">
                  <div className="flex items-center gap-2">
                    <FileText size={16} className="text-blue-600" />
                    <span className="font-bold text-slate-800">
                      {t.docType} – {t.period} {t.fy}
                      {t.month && ` · ${monthText(t.month)}`}
                      {t.atmId && ` · ${t.atmId}`}
                    </span>
                  </div>
                  <button onClick={() => void downloadTds(t.id)} className="text-blue-600 font-bold hover:underline">
                    Download
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeSub === 'dynamic-limit' && (
          <div className="space-y-3">
            <div className="bg-blue-50 p-3 rounded-xl border border-blue-200 text-xs text-slate-700">
              <span className="font-bold text-[#0B2A6B] block mb-1">Dynamic Limit System Logic</span>
              Dynamic Limit is computed dynamically based on eligible CLF refunds returned by the company. It allows franchise partners to
              forecast cash operations with 100% transparency.
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 bg-slate-50 rounded-xl">
                <span className="text-[10px] text-slate-500 block">Active Dynamic Limit</span>
                <span className="text-base font-extrabold text-blue-700">{d.dynLimit.sites ? rs(d.dynLimit.limit) : '—'}</span>
              </div>
              <div className="p-2.5 bg-slate-50 rounded-xl">
                <span className="text-[10px] text-slate-500 block">Available Headroom</span>
                <span className="text-base font-extrabold text-emerald-600">{d.dynLimit.sites ? rs(d.dynLimit.available) : '—'}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
