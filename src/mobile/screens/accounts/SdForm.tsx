// Add a security deposit. Same checks and calls as v1: API mode → slip upload + POST /my/finance/security-deposits
// (paid-from account + IFSC required); demo mode → saveSecurityDeposit ("Pending Verification").
import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { get } from '@/lib/api'
import { getMasterAccountForAtm } from '@/data/financeClf'
import { createEmptySecurityDeposit, saveSecurityDeposit } from '@/data/financeSdStore'
import { rupeesToPaise, submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import {
  MActionBar,
  MBanner,
  MButton,
  MConfirm,
  MFacts,
  MField,
  MFilePick,
  MInput,
  MPill,
  MScreen,
  MSearchSelect,
  MSelect,
} from '@/mobile/ui'
import { useBanks } from '@/mobile/banks'
import { ACC_RE, digits, finErr, finLabel, finTone, IFSC_RE, num, rs, upperCode, type AccountsData, type AccountsNav } from './shared'
import { todayIso } from '@/lib/format'
import type { SdPaymentType } from '@/data/financeSd'

const PAYMENT_TYPES: SdPaymentType[] = ['NEFT', 'RTGS', 'IMPS', 'Cheque', 'UPI', 'Direct Transfer', 'Cash']
const CASH_MAX = 200_000
type Payee = { name: string; category?: string; active?: boolean }

export default function SdForm({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const { sites, user, franchise, frId } = d
  const [atmId, setAtmId] = useState(() => sites[0]?.atmId ?? '')
  const [payType, setPayType] = useState<SdPaymentType>('NEFT')
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState(todayIso)
  const [utr, setUtr] = useState('')
  const [bank, setBank] = useState('')
  const banks = useBanks() // 'banks' master (BANKS offline)
  const [holder, setHolder] = useState(() => (user?.name ?? franchise?.name ?? '').slice(0, 120))
  const [branch, setBranch] = useState('')
  const [time, setTime] = useState('')
  const [account, setAccount] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const site = sites.find((x) => x.atmId === atmId)
  // Paid to: same vendor list as the Finance form (master `payeeAccounts`)
  const [payees, setPayees] = useState<Payee[]>([])
  const [vendor, setVendor] = useState('HPY')
  const [vendorBank, setVendorBank] = useState('')
  const [payAcc, setPayAcc] = useState('')
  useEffect(() => {
    if (!d.apiFin) return
    let live = true
    get<{ items: Payee[] }>('/categories/payeeAccounts')
      .then((r) => live && setPayees(r.items.filter((x) => x.active !== false)))
      .catch(() => {}) // HPY and the site's own account stay available
    return () => {
      live = false
    }
  }, [d.apiFin])
  const vendors = [...new Set(['HPY', ...payees.map((x) => x.category || 'HPY')])]
  const accounts = [
    ...new Set([
      ...(vendor === 'HPY' && site?.hpy?.account ? [site.hpy.account] : []),
      ...payees.filter((x) => (x.category || 'HPY') === vendor).map((x) => x.name),
    ]),
  ]
  const hpyAccount = accounts.includes(payAcc) ? payAcc : accounts.length === 1 ? accounts[0]! : ''
  const due = site?.sd?.pending
  const last = d.sdMine.find((x) => x.atmId === atmId)
  const status = last && (last.recordStatus ? finLabel(last.recordStatus) : last.status)

  const check = () => {
    if (!site || !num(amount) || !date || bank.trim().length < 2)
      return (setError('Select the ATM and enter the amount, transaction date and FR bank name.'), false)
    if (d.apiFin && vendorBank.trim().length < 2) return (setError('Pick the vendor bank you paid into.'), false)
    if (due !== undefined && num(amount) * 100 > due)
      return (setError(`Amount is more than the deposit still pending for this ATM (${rs(due / 100)}).`), false)
    if (utr.trim().length < 4) return (setError('TXN Number: 4 to 40 characters.'), false)
    if (payType === 'Cash' && num(amount) > CASH_MAX) return (setError('Cash above ₹2,00,000 is not accepted.'), false)
    if (holder.trim().length < 2) return (setError('Enter the account holder name.'), false)
    if (!ACC_RE.test(account) || !IFSC_RE.test(ifsc))
      return (setError('Enter the FR account number (9–18 digits) and FR IFSC the deposit was paid from.'), false)
    if (payType !== 'Cash' && !file) return (setError('Attach the payment proof: Finance cannot verify a bank deposit without it.'), false)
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
          paymentType: payType,
          paymentDate: date,
          transactionDate: date,
          ...(time ? { transferTime: time } : {}),
          txnNumber: utr.trim(),
          amount: rupeesToPaise(amount),
          depositCategory: 'Security Deposit',
          payeeCategory: vendor,
          payeeBank: vendorBank.trim(),
          ...(hpyAccount ? { hpyAccount } : {}),
          frBankName: bank.trim(),
          accountHolder: holder.trim(),
          frAccount: account,
          frIfsc: ifsc,
          ...(branch.trim() ? { branchName: branch.trim() } : {}),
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
      hpyAccount: d.live ? '' : getMasterAccountForAtm(site.atmId).hpyAccount,
      paymentType: payType,
      transferTime: time,
      paymentDate: date,
      transactionDate: date,
      txnNumber: utr.trim(),
      amount: String(num(amount)),
      frBankName: bank,
      accountHolder: holder.trim(),
      frAccount: account,
      frIfsc: ifsc,
      branchName: branch.trim(),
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
      <MField label="ATM ID" required htmlFor="sd-atm">
        <MSelect id="sd-atm" value={atmId} onChange={(e) => setAtmId(e.target.value)}>
          {sites.map((x) => (
            <option key={x.atmId} value={x.atmId}>
              {x.atmId} ({x.location})
            </option>
          ))}
        </MSelect>
      </MField>
      <div className="flex items-center justify-between gap-2 px-1 text-[13px]">
        <span className="text-slate-500">Deposit status</span>
        {status ? <MPill tone={finTone(status)}>{status}</MPill> : <MPill tone="slate">No deposit on record</MPill>}
      </div>
      {site?.sd ? (
        <MFacts
          items={[
            { label: 'SD plan', value: site.sd.plan ?? '—' },
            { label: 'Required SD', value: site.sd.required ? rs(site.sd.required / 100) : 'Not set yet' },
            { label: 'Received', value: rs(site.sd.received / 100) },
            { label: 'Pending balance', value: due === undefined ? '—' : rs(due / 100) },
          ]}
        />
      ) : null}
      {/* UAT 04.12.2026: amount + date together, UTR on its own line (it is long), then the paying bank, a/c and IFSC, one under another. */}
      <div className="grid grid-cols-2 gap-3">
        <MField label="Amount (₹)" required htmlFor="sd-amt" hint={num(amount) ? rs(num(amount)) : undefined}>
          <MInput id="sd-amt" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
        </MField>
        <MField label="Transaction Date" required htmlFor="sd-date">
          <MInput id="sd-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </MField>
      </div>
      <MField label="Payment Type" required htmlFor="sd-type" hint="Cash above ₹2,00,000 is not accepted">
        <MSelect id="sd-type" value={payType} onChange={(e) => setPayType(e.target.value as SdPaymentType)}>
          {PAYMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </MSelect>
      </MField>
      <MField label="TXN Number" required htmlFor="sd-utr" hint="UTR or reference, 4 to 40 characters">
        <MInput
          id="sd-utr"
          maxLength={40}
          className="font-mono"
          value={utr}
          onChange={(e) => setUtr(e.target.value.toUpperCase())}
          placeholder="e.g. UTIBR52026120400123456"
        />
      </MField>
      {d.apiFin ? (
        <>
          <MField label="Vendor category" required htmlFor="sd-vendor" hint="Who you paid: HPY or another vendor">
            <MSelect id="sd-vendor" value={vendor} onChange={(e) => (setVendor(e.target.value), setPayAcc(''))}>
              {vendors.map((x) => (
                <option key={x} value={x}>
                  {x}
                </option>
              ))}
            </MSelect>
          </MField>
          <MField label="Vendor bank" required htmlFor="sd-vbank">
            <MSearchSelect
              id="sd-vbank"
              value={vendorBank}
              onChange={setVendorBank}
              options={banks}
              placeholder="Search or pick the bank"
            />
          </MField>
          {accounts.length ? (
            <MField label={`${vendor} Account Number`} htmlFor="sd-vacc">
              <MSelect id="sd-vacc" className="font-mono" value={hpyAccount} onChange={(e) => setPayAcc(e.target.value)}>
                <option value="">Select</option>
                {accounts.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </MSelect>
            </MField>
          ) : null}
        </>
      ) : null}
      <MField label="FR Bank Name" required htmlFor="sd-bank">
        <MSearchSelect id="sd-bank" value={bank} onChange={setBank} options={banks} placeholder="Search or pick the bank" />
      </MField>
      <MField label="Account Holder Name" required htmlFor="sd-holder">
        <MInput id="sd-holder" maxLength={120} value={holder} onChange={(e) => setHolder(e.target.value)} />
      </MField>
      <MField label="FR Account Number" required htmlFor="sd-acc">
        <MInput
          id="sd-acc"
          className="font-mono"
          inputMode="numeric"
          value={account}
          onChange={(e) => setAccount(digits(e.target.value, 18))}
          placeholder="9 to 18 digits"
        />
      </MField>
      <MField label="FR IFSC" required htmlFor="sd-ifsc">
        <MInput
          id="sd-ifsc"
          className="font-mono uppercase"
          value={ifsc}
          onChange={(e) => setIfsc(upperCode(e.target.value, 11))}
          placeholder="e.g. UTIB0000240"
        />
      </MField>
      <MField label="FR Branch" htmlFor="sd-branch">
        <MInput id="sd-branch" maxLength={120} value={branch} onChange={(e) => setBranch(e.target.value)} />
      </MField>
      <MField label="Payment Transfer Time" htmlFor="sd-time">
        <MInput id="sd-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      </MField>
      <MField label="Payment proof" required={payType !== 'Cash'}>
        <MFilePick
          file={file}
          onPick={setFile}
          onClear={() => setFile(null)}
          accept="image/*,application/pdf"
          hint="Photo or PDF"
          label="Attach the receipt or UTR screenshot"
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
        text={`${rs(num(amount))} for ${atmId}, ${payType}, TXN ${utr.trim()}.`}
        confirmLabel="Submit"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
