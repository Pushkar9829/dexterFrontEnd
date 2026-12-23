// New settlement / payout bank request: the fields of Finance › A/C change requests (names and order as on that form).
// API mode → upload the documents with their type, POST /my/finance/ac-change-requests; demo mode → addAcChangeRequest.
import { useState } from 'react'
import { FileCheck, Send, Trash2 } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { addAcChangeRequest } from '@/data/financeSettlementBank'
import { submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import { useMasterOptions } from '@/lib/masters'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MFacts,
  MField,
  MFilePick,
  MInput,
  MScreen,
  MSearchSelect,
  MSelect,
  MTextarea,
} from '@/mobile/ui'
import { useBanks } from '@/mobile/banks'
import { ACC_RE, digits, finErr, IFSC_RE, maskNo, upperCode, type AccountsData, type AccountsNav } from './shared'

const DOC_TYPES = ['Cancelled Cheque', 'Bank Statement', 'PAN Card Copy', 'Passbook Copy', 'Branch NOC Letter']
const DOC_FILTER = { field: 'lists', value: 'acChange' }
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/
const MOBILE_RE = /^[6-9]\d{9}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function BankRequestForm({ d, type, nav }: { d: AccountsData; type: 'settlement' | 'payout'; nav: AccountsNav }) {
  const toast = useToast()
  const { user, franchise, frId, sites } = d
  const [atmId, setAtmId] = useState(() => (type === 'payout' ? d.payoutSite : d.settlementSite)?.atmId ?? sites[0]?.atmId ?? '')
  const [holder, setHolder] = useState(() => user?.name ?? '')
  const [bank, setBank] = useState('')
  const banks = useBanks() // 'banks' master (BANKS offline)
  const [acc, setAcc] = useState('')
  const [acc2, setAcc2] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [nameOnPan, setNameOnPan] = useState('')
  const [pan, setPan] = useState('')
  const [aadhaarMobile, setAadhaarMobile] = useState('')
  const [email, setEmail] = useState('')
  const [reason, setReason] = useState('')
  // document type = the financeDocTypes values offered on the A/C change request (admin-editable); the server checks it
  const docTypes = useMasterOptions('financeDocTypes', { fallback: DOC_TYPES, filter: DOC_FILTER }).options
  const [docType, setDocType] = useState('')
  const [docs, setDocs] = useState<{ type: string; file: File }[]>([])
  const [error, setError] = useState('')
  const [tried, setTried] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const label = type === 'settlement' ? 'Settlement' : 'Payout'
  const site = sites.find((x) => x.atmId === atmId)
  const now = type === 'settlement' ? site?.account : site?.payout

  const check = () => {
    setTried(true)
    if (!site) return (setError('Select the ATM ID.'), false)
    if (holder.trim().length < 2 || bank.trim().length < 2 || !acc || !acc2 || !ifsc)
      return (setError('Fill in every field marked *.'), false)
    if (!ACC_RE.test(acc)) return (setError('Bank Account No.: 9 to 18 digits.'), false)
    if (acc !== acc2) return (setError('Account numbers do not match!'), false)
    if (!IFSC_RE.test(ifsc)) return (setError('IFSC Code: 11 characters, e.g. HDFC0003925.'), false)
    if (pan && !PAN_RE.test(pan)) return (setError('PAN No: 10 characters, e.g. CSPPP1214E.'), false)
    if (aadhaarMobile && !MOBILE_RE.test(aadhaarMobile))
      return (setError('Mobile number linked with Aadhar: 10 digits starting with 6 to 9.'), false)
    if (email.trim() && !EMAIL_RE.test(email.trim())) return (setError('Email ID is not valid.'), false)
    if (!docs.length) return (setError('Pick the document type and attach at least one document.'), false)
    setError('')
    return true
  }

  const submit = async () => {
    if (!site) return
    if (d.apiFin) {
      // POST /my/finance/ac-change-requests — the existing particulars come from the Site Master on the server
      const mobile = (user?.phone ?? '').replace(/\D/g, '').slice(-10)
      const part = {
        nameAsPerBank: holder.trim(),
        bankName: bank.trim(),
        accountNumber: acc,
        ifscCode: ifsc,
        ...(nameOnPan.trim() ? { nameOnPan: nameOnPan.trim() } : {}),
        ...(pan ? { panNo: pan } : {}),
        ...(aadhaarMobile ? { aadhaarLinkedMobile: aadhaarMobile } : {}),
        ...(email.trim() ? { emailId: email.trim() } : {}),
        ...(reason.trim() ? { reasonForChange: reason.trim() } : {}),
      }
      setBusy(true)
      try {
        const documentFileIds: string[] = []
        for (const x of docs) documentFileIds.push(await uploadMyFinanceFile(x.file, x.type))
        const r = await submitMyFinance('ac-change-requests', {
          atmId: site.atmId,
          mobileNo: mobile,
          ...(user?.email && user.email !== '—' ? { emailId: user.email } : {}),
          requestDate: new Date().toISOString().slice(0, 10),
          hasSettlementChange: type === 'settlement',
          ...(type === 'settlement' ? { settlementNew: part } : {}),
          hasPayoutChange: type === 'payout',
          ...(type === 'payout' ? { payoutNew: part } : {}),
          documentFileIds,
          note: 'Submitted from the franchise mobile app',
        })
        toast.success(`${label} account request sent`, `${r.recordId} — Dexter Finance will verify it.`)
        setConfirm(false)
        nav.close()
      } catch (err) {
        setError(finErr(err))
        setConfirm(false)
      } finally {
        setBusy(false)
      }
      return
    }
    const blank = {
      nameAsPerBank: 'NA',
      bankName: 'NA',
      accountNumber: 'NA',
      ifscCode: 'NA',
      nameOnPan: 'NA',
      panNo: 'NA',
      aadhaarLinkedMobile: 'NA',
      emailId: 'NA',
      reasonForChange: 'No change',
    }
    const existingSettlement = {
      ...blank,
      nameAsPerBank: site.account?.holder ?? 'NA',
      bankName: site.account?.bank ?? 'NA',
      accountNumber: site.account?.accountNo ?? 'NA',
      ifscCode: site.account?.ifsc ?? 'NA',
    }
    const existingPayout = {
      ...blank,
      nameAsPerBank: 'NA',
      bankName: site.payout?.bank || 'NA',
      accountNumber: site.payout?.accountNo || 'NA',
      ifscCode: site.payout?.ifsc || 'NA',
    }
    const fresh = {
      nameAsPerBank: holder.trim(),
      bankName: bank.trim(),
      accountNumber: acc,
      ifscCode: ifsc,
      nameOnPan: nameOnPan.trim(),
      panNo: pan,
      aadhaarLinkedMobile: aadhaarMobile,
      emailId: email.trim(),
      reasonForChange: reason.trim(),
    }
    addAcChangeRequest({
      atmId: site.atmId,
      siteId: site.siteId,
      franchiseeName: user?.name ?? franchise?.name ?? frId,
      mobileNo: (user?.phone ?? '').replace(/\D/g, '').slice(-10),
      emailId: user?.email,
      requestDate: new Date().toISOString().slice(0, 10),
      settlementExisting: existingSettlement,
      settlementNew: type === 'settlement' ? fresh : blank,
      hasPayoutChange: type === 'payout',
      payoutExisting: existingPayout,
      payoutNew: type === 'payout' ? fresh : blank,
      documents: docs.map((x, i) => ({
        id: `DOC-${Date.now().toString(36)}-${i}`,
        docType: x.type,
        fileName: x.file.name,
        uploadedOn: new Date().toISOString().slice(0, 10),
      })),
      note: 'Submitted from the franchise mobile app',
      status: 'Pending',
    })
    setConfirm(false)
    toast.success(`${label} account request sent`, 'Dexter Finance will review your documents.')
    nav.close()
  }

  const bad = (v: string) => tried && !v.trim()
  return (
    <MScreen>
      <div>
        <h2 className="text-[17px] font-bold text-slate-900">New {label.toLowerCase()} bank</h2>
        <p className="text-[13px] text-slate-500">Dexter Finance checks every change before it is used.</p>
      </div>
      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <MField label="ATM ID" required htmlFor="bq-atm">
        <MSelect id="bq-atm" value={atmId} onChange={(e) => setAtmId(e.target.value)}>
          {sites.map((x) => (
            <option key={x.atmId} value={x.atmId}>
              {x.atmId} ({x.location})
            </option>
          ))}
        </MSelect>
      </MField>
      <MCard className="p-4">
        <MFacts
          items={[
            { label: 'Existing bank', value: now?.bank || 'Not mapped' },
            { label: 'Existing account no.', value: <span className="font-mono">{maskNo(now?.accountNo)}</span> },
          ]}
        />
      </MCard>
      <MField
        label="Name as per the Bank Details"
        required
        htmlFor="bq-holder"
        error={bad(holder) ? 'Enter the name on the bank account.' : undefined}
      >
        <MInput id="bq-holder" maxLength={160} value={holder} onChange={(e) => setHolder(e.target.value)} invalid={bad(holder)} />
      </MField>
      <MField label="Bank Name" required htmlFor="bq-bank" error={bad(bank) ? 'Enter the bank name.' : undefined}>
        <MSearchSelect
          id="bq-bank"
          value={bank}
          onChange={setBank}
          options={banks}
          placeholder="Search or pick your bank"
          invalid={bad(bank)}
        />
      </MField>
      <MField
        label="Bank Account No."
        required
        htmlFor="bq-acc"
        error={tried && !ACC_RE.test(acc) ? 'Enter the account number, 9 to 18 digits.' : undefined}
      >
        <MInput
          id="bq-acc"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={acc}
          onChange={(e) => setAcc(digits(e.target.value, 18))}
          placeholder="9 to 18 digits"
          invalid={tried && !ACC_RE.test(acc)}
        />
      </MField>
      <MField label="Confirm A/C No" required htmlFor="bq-acc2" error={tried && acc2 !== acc ? 'Account numbers do not match.' : undefined}>
        <MInput
          id="bq-acc2"
          inputMode="numeric"
          autoComplete="off"
          value={acc2}
          onChange={(e) => setAcc2(digits(e.target.value, 18))}
          placeholder="Type it again"
          invalid={tried && acc2 !== acc}
        />
      </MField>
      <MField
        label="IFSC Code"
        required
        htmlFor="bq-ifsc"
        error={tried && !IFSC_RE.test(ifsc) ? 'Enter the 11-character IFSC code.' : undefined}
      >
        <MInput
          id="bq-ifsc"
          className="font-mono uppercase"
          value={ifsc}
          onChange={(e) => setIfsc(upperCode(e.target.value, 11))}
          placeholder="e.g. HDFC0003925"
          invalid={tried && !IFSC_RE.test(ifsc)}
        />
      </MField>
      <MField label="Name on PAN Card" htmlFor="bq-pan-name">
        <MInput id="bq-pan-name" maxLength={160} value={nameOnPan} onChange={(e) => setNameOnPan(e.target.value)} />
      </MField>
      <MField label="PAN No" htmlFor="bq-pan">
        <MInput
          id="bq-pan"
          className="font-mono uppercase"
          value={pan}
          onChange={(e) => setPan(upperCode(e.target.value, 10))}
          placeholder="e.g. CSPPP1214E"
        />
      </MField>
      <MField label="Mobile number linked with Aadhar" htmlFor="bq-aadhaar">
        <MInput
          id="bq-aadhaar"
          type="tel"
          inputMode="numeric"
          value={aadhaarMobile}
          onChange={(e) => setAadhaarMobile(digits(e.target.value, 10))}
          placeholder="10 digits"
        />
      </MField>
      <MField label="Email ID" htmlFor="bq-email">
        <MInput id="bq-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
      </MField>
      <MField label="Reason for Account Change" htmlFor="bq-reason">
        <MTextarea
          id="bq-reason"
          rows={3}
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Axis Bank does not provide full cash daily."
        />
      </MField>
      <MField label="Document" required htmlFor="bq-doc" hint="Pick the type, then attach the file. You can add more than one.">
        <div className="space-y-2">
          {docs.map((x, i) => (
            <div
              key={`${x.file.name}-${i}`}
              className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2"
            >
              <FileCheck size={19} className="shrink-0 text-emerald-600" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold text-slate-900">{x.type}</span>
                <span className="block truncate text-[11px] text-slate-600">{x.file.name}</span>
              </span>
              <button
                type="button"
                aria-label={`Remove ${x.type}`}
                onClick={() => setDocs(docs.filter((_, j) => j !== i))}
                className="grid h-11 w-11 place-items-center rounded-lg text-rose-600 active:bg-emerald-100"
              >
                <Trash2 size={17} />
              </button>
            </div>
          ))}
          {docs.length < 20 ? (
            <>
              <MSelect id="bq-doc" value={docType} onChange={(e) => setDocType(e.target.value)} invalid={tried && !docs.length}>
                <option value="">Select document type</option>
                {docTypes.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </MSelect>
              {docType ? (
                <MFilePick
                  onPick={(f) => (setDocs([...docs, { type: docType, file: f }]), setDocType(''))}
                  accept=".pdf,.png,.jpg,.jpeg"
                  hint="PDF or photo"
                  label={`Attach ${docType}`}
                />
              ) : null}
            </>
          ) : null}
        </div>
      </MField>
      <MActionBar>
        <MButton block icon={Send} onClick={() => check() && setConfirm(true)}>
          Send for approval
        </MButton>
      </MActionBar>
      <MConfirm
        open={confirm}
        title={`Send ${label.toLowerCase()} account request?`}
        text={`${atmId}: ${bank} · IFSC ${ifsc}. Dexter Finance will verify it before it is used.`}
        confirmLabel="Send request"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
