// Add a security deposit. Same checks and calls as v1: API mode → slip upload + POST /my/finance/security-deposits
// (paid-from account + IFSC required); demo mode → saveSecurityDeposit ("Pending Verification").
import { useState } from 'react'
import { Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { getMasterAccountForAtm } from '@/data/financeClf'
import { createEmptySecurityDeposit, saveSecurityDeposit } from '@/data/financeSdStore'
import { rupeesToPaise, submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import { MActionBar, MBanner, MButton, MConfirm, MField, MFilePick, MInput, MPill, MScreen, MSearchSelect, MSelect } from '@/mobile/ui'
import { useBanks } from '@/mobile/banks'
import { finErr, num, rs, type AccountsData, type AccountsNav } from './shared'
import { todayIso } from '@/lib/format'

export default function SdForm({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const { sites, user, franchise, frId } = d
  const [atmId, setAtmId] = useState(() => sites[0]?.atmId ?? '')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayIso)
  const [utr, setUtr] = useState('')
  const [bank, setBank] = useState('')
  const banks = useBanks() // 'banks' master (BANKS offline)
  const [account, setAccount] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const site = sites.find((x) => x.atmId === atmId)
  const status = d.sdMine.find((x) => x.atmId === atmId)?.status

  const check = () => {
    if (!site || !num(amount) || !utr.trim() || !bank.trim())
      return (setError('Select the ATM and enter the amount, UTR number and bank.'), false)
    if (d.apiFin && (!/^\d{9,18}$/.test(account.trim()) || !/^[A-Z]{4}[A-Z0-9]{7}$/.test(ifsc.trim().toUpperCase())))
      return (setError('Enter the account number (9–18 digits) and IFSC the deposit was paid from.'), false)
    if (d.apiFin && !file) return (setError('Upload the payment slip: Finance cannot verify a bank deposit without proof.'), false)
    setError('')
    return true
  }
  const submit = async () => {
    if (!site) return
    if (d.apiFin) {
      setBusy(true)
      try {
        const attachmentFileId = file ? await uploadMyFinanceFile(file, 'security-deposit-slip') : undefined
        const r = await submitMyFinance('security-deposits', {
          atmId: site.atmId,
          paymentType: 'NEFT',
          paymentDate: date,
          transactionDate: date,
          txnNumber: utr.trim(),
          amount: rupeesToPaise(amount),
          depositCategory: 'Security Deposit',
          frBankName: bank,
          accountHolder: (user?.name ?? franchise?.name ?? 'Franchise').slice(0, 120),
          frAccount: account.trim(),
          frIfsc: ifsc.trim().toUpperCase(),
          ...(attachmentFileId ? { attachmentFileId } : {}),
        })
        toast.success('Security deposit sent', `${r.recordId} — Finance will verify it.`)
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
    const saved = saveSecurityDeposit({
      ...createEmptySecurityDeposit(),
      siteId: site.siteId,
      atmId: site.atmId,
      franchiseeName: franchise?.name ?? frId,
      franchiseeNo: frId,
      hpyAccount: getMasterAccountForAtm(site.atmId).hpyAccount,
      paymentDate: date,
      transactionDate: date,
      txnNumber: utr.trim(),
      amount: String(num(amount)),
      frBankName: bank,
      accountHolder: user?.name ?? '',
      attachmentName: file?.name ?? '',
      attachmentSize: file?.size ?? 0,
      status: 'Pending Verification',
    })
    setConfirm(false)
    toast.success('Security deposit sent', `${saved.receiptNo} — Finance will verify it.`)
    nav.close()
  }

  return (
    <MScreen>
      <div>
        <h2 className="text-[17px] font-bold text-slate-900">Add a security deposit</h2>
        <p className="text-[13px] text-slate-500">Enter the payment you made; Finance matches it with the bank credit.</p>
      </div>
      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <MField label="Select ATM ID" required htmlFor="sd-atm">
        <MSelect id="sd-atm" value={atmId} onChange={(e) => setAtmId(e.target.value)}>
          {sites.map((x) => (
            <option key={x.atmId} value={x.atmId}>
              {x.atmId} ({x.location})
            </option>
          ))}
        </MSelect>
      </MField>
      <div className="flex items-center justify-between gap-2 px-1 text-[13px]">
        <span className="text-slate-500">VERIFICATION STATUS</span>
        {status ? <MPill>{status}</MPill> : <MPill tone="slate">No deposit on record</MPill>}
      </div>
      {/* UAT 04.12.2026: amount + date together, UTR on its own line (it is long), then the paying bank, a/c and IFSC, one under another. */}
      <div className="grid grid-cols-2 gap-3">
        <MField label="FUND AMOUNT" required htmlFor="sd-amt" hint={num(amount) ? rs(num(amount)) : undefined}>
          <MInput id="sd-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </MField>
        <MField label="DATE (dd/mm/yyyy)" required htmlFor="sd-date">
          <MInput id="sd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </MField>
      </div>
      <MField label="UTR NO" required htmlFor="sd-utr">
        <MInput
          id="sd-utr"
          className="font-mono"
          value={utr}
          onChange={(e) => setUtr(e.target.value.toUpperCase())}
          placeholder="e.g. UTIBR52026120400123456"
        />
      </MField>
      <MField label="Select Bank" required htmlFor="sd-bank">
        <MSearchSelect id="sd-bank" value={bank} onChange={setBank} options={banks} placeholder="Search or pick the bank" />
      </MField>
      <MField label="Paid from account number" required={d.apiFin} htmlFor="sd-acc">
        <MInput
          id="sd-acc"
          className="font-mono"
          inputMode="numeric"
          value={account}
          onChange={(e) => setAccount(e.target.value.replace(/\D/g, '').slice(0, 18))}
          placeholder="9 to 18 digits"
        />
      </MField>
      <MField label="IFSC code" required={d.apiFin} htmlFor="sd-ifsc">
        <MInput
          id="sd-ifsc"
          className="font-mono uppercase"
          value={ifsc}
          onChange={(e) =>
            setIfsc(
              e.target.value
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, '')
                .slice(0, 11),
            )
          }
          placeholder="e.g. UTIB0000240"
        />
      </MField>
      <MField label="Upload payment slip / screenshot" required={d.apiFin}>
        <MFilePick
          file={file}
          onPick={setFile}
          onClear={() => setFile(null)}
          accept="image/*,application/pdf"
          hint="Photo or PDF"
          label="Upload the slip"
        />
      </MField>
      <MActionBar>
        <MButton block icon={Send} onClick={() => check() && setConfirm(true)}>
          Submit deposit
        </MButton>
      </MActionBar>
      <MConfirm
        open={confirm}
        title="Submit this security deposit?"
        text={`${rs(num(amount))} for ${atmId}, UTR ${utr.trim()}.`}
        confirmLabel="Submit"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
