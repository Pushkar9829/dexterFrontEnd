// New settlement / payout bank request (Finance › A/C change requests). Same fields, checks and API call as v1:
// API mode → upload the cheque, POST /my/finance/ac-change-requests; demo mode → addAcChangeRequest.
import { useState } from 'react'
import { Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { addAcChangeRequest } from '@/data/financeSettlementBank'
import { submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import { MActionBar, MBanner, MButton, MConfirm, MField, MFilePick, MInput, MScreen, MSearchSelect } from '@/mobile/ui'
import { useBanks } from '@/mobile/banks'
import { finErr, type AccountsData, type AccountsNav } from './shared'

export default function BankRequestForm({ d, type, nav }: { d: AccountsData; type: 'settlement' | 'payout'; nav: AccountsNav }) {
  const toast = useToast()
  const { user, franchise, frId, sites } = d
  const [holder] = useState(() => user?.name ?? '')
  const [bank, setBank] = useState('')
  const banks = useBanks() // 'banks' master (BANKS offline)
  const [acc, setAcc] = useState('')
  const [acc2, setAcc2] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [branch, setBranch] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [tried, setTried] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const label = type === 'settlement' ? 'Settlement' : 'Payout'
  const site = d.settlementSite ?? sites[0]

  const check = () => {
    setTried(true)
    if (!holder.trim() || !bank.trim() || !acc.trim() || !acc2.trim() || !ifsc.trim() || !branch.trim())
      return (setError('Fill in every field marked *.'), false)
    if (acc !== acc2) return (setError('Account numbers do not match!'), false)
    if (!site) return (setError('No site is mapped to your franchise.'), false)
    if (d.apiFin && !file) return (setError('Attach the cancelled cheque / passbook copy.'), false)
    setError('')
    return true
  }

  const submit = async () => {
    if (!site) return
    if (d.apiFin && file) {
      // POST /my/finance/ac-change-requests — the existing particulars come from the Site Master on the server
      const mobile = (user?.phone ?? '').replace(/\D/g, '').slice(-10)
      const part = {
        nameAsPerBank: holder.trim(),
        bankName: bank.trim(),
        accountNumber: acc.trim(),
        ifscCode: ifsc.trim().toUpperCase(),
        reasonForChange: `Requested from the franchise app${branch ? ` (${branch})` : ''}`,
      }
      setBusy(true)
      try {
        const fileId = await uploadMyFinanceFile(file, 'ac-change-request')
        const r = await submitMyFinance('ac-change-requests', {
          atmId: site.atmId,
          mobileNo: mobile,
          ...(user?.email && user.email !== '—' ? { emailId: user.email } : {}),
          requestDate: new Date().toISOString().slice(0, 10),
          hasSettlementChange: type === 'settlement',
          ...(type === 'settlement' ? { settlementNew: part } : {}),
          hasPayoutChange: type === 'payout',
          ...(type === 'payout' ? { payoutNew: part } : {}),
          documentFileIds: [fileId],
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
    const party = {
      nameOnPan: holder,
      panNo: '',
      aadhaarLinkedMobile: (user?.phone ?? '').replace(/\D/g, '').slice(-10),
      emailId: user?.email ?? '',
      reasonForChange: `Requested from the franchise app (${branch})`,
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
      nameAsPerBank: site.account?.holder ?? 'NA',
      bankName: site.payout?.bank || 'NA',
      accountNumber: site.payout?.accountNo || 'NA',
      ifscCode: site.payout?.ifsc || 'NA',
    }
    const fresh = { ...party, nameAsPerBank: holder, bankName: bank, accountNumber: acc, ifscCode: ifsc.toUpperCase() }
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
      documents: file
        ? [
            {
              id: `DOC-${Date.now().toString(36)}`,
              docType: 'Cancelled cheque / passbook',
              fileName: file.name,
              uploadedOn: new Date().toISOString().slice(0, 10),
            },
          ]
        : [],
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
      <MField label="Account holder name" required hint="Must match the registered franchise partner name" htmlFor="bq-holder">
        <MInput id="bq-holder" value={holder} readOnly disabled />
      </MField>
      <MField label="Bank name" required htmlFor="bq-bank" error={bad(bank) ? 'Enter the bank name.' : undefined}>
        <MSearchSelect
          id="bq-bank"
          value={bank}
          onChange={setBank}
          options={banks}
          placeholder="Search or pick your bank"
          invalid={bad(bank)}
        />
      </MField>
      <MField label="Account number" required htmlFor="bq-acc" error={bad(acc) ? 'Enter the account number.' : undefined}>
        <MInput
          id="bq-acc"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={acc}
          onChange={(e) => setAcc(e.target.value)}
          placeholder="Enter account no."
          invalid={bad(acc)}
        />
      </MField>
      <MField label="Confirm A/C No" required htmlFor="bq-acc2" error={tried && acc2 !== acc ? 'Account numbers do not match.' : undefined}>
        <MInput
          id="bq-acc2"
          inputMode="numeric"
          autoComplete="off"
          value={acc2}
          onChange={(e) => setAcc2(e.target.value)}
          placeholder="Type it again"
          invalid={tried && acc2 !== acc}
        />
      </MField>
      <MField label="IFSC code" required htmlFor="bq-ifsc" error={bad(ifsc) ? 'Enter the IFSC code.' : undefined}>
        <MInput
          id="bq-ifsc"
          className="font-mono uppercase"
          value={ifsc}
          onChange={(e) => setIfsc(e.target.value.toUpperCase())}
          placeholder="e.g. ICIC0000047"
          invalid={bad(ifsc)}
        />
      </MField>
      <MField label="Branch / city" required htmlFor="bq-branch" error={bad(branch) ? 'Enter the branch or city.' : undefined}>
        <MInput
          id="bq-branch"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          placeholder="e.g. Civil Lines, Kanpur"
          invalid={bad(branch)}
        />
      </MField>
      <MField label="Upload Cancelled Cheque / Passbook Copy" required>
        <MFilePick file={file} onPick={setFile} onClear={() => setFile(null)} accept=".pdf,.png,.jpg,.jpeg" hint="PDF or cheque photo" />
      </MField>
      <MActionBar>
        <MButton block icon={Send} onClick={() => check() && setConfirm(true)}>
          Send for approval
        </MButton>
      </MActionBar>
      <MConfirm
        open={confirm}
        title={`Send ${label.toLowerCase()} account request?`}
        text={`${bank} · IFSC ${ifsc}. Dexter Finance will verify it before it is used.`}
        confirmLabel="Send request"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
