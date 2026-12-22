// New CLF deposit in 4 steps (v1's single long form). Same fields, checks and calls as v1:
// API mode → receipt upload + POST /my/finance/clf; demo mode → saveClfRecord as a draft for CRM verification.
import { useState } from 'react'
import { CheckCircle2, Landmark } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { getMasterAccountForAtm, saveClfRecord } from '@/data/financeClf'
import { rupeesToPaise, submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import { useMasterOptions } from '@/lib/masters'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MFacts, MField, MFilePick, MInput, MPill, MScreen, MSelect } from '@/mobile/ui'
import { ddmmyyyy, finErr, MCopyField, num, rs, showDate, StepHead, type AccountsData, type AccountsNav } from './shared'
import { todayIso } from '@/lib/format'

// Fields 1–8 are numbered and ordered as in v1 (Sumit 8d8afe2): 1 Payment Type … 8 HPY Account Number, then amount + slip.
const STEPS = ['Where you paid', 'Payment details', 'Who sent it', 'Amount & receipt']

export default function ClfForm({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const { sites, franchise, user, frId } = d
  const [step, setStep] = useState(1)
  const [site, setSite] = useState(() => sites[0]?.atmId ?? '')
  const master = getMasterAccountForAtm(site || sites[0]?.atmId || '')
  const [txnDate, setTxnDate] = useState(todayIso)
  const [payType, setPayType] = useState('NEFT')
  // payment type = the admin-editable 'paymentModes' master (the four app values offline)
  const payTypes = useMasterOptions('paymentModes', {
    fallback: [
      { value: 'NEFT', label: 'NEFT' },
      { value: 'RTGS', label: 'RTGS' },
      { value: 'IMPS', label: 'IMPS' },
      { value: 'UPI', label: 'UPI / NetBanking' },
    ],
  }).options
  const [utr, setUtr] = useState('')
  const [count, setCount] = useState('1st')
  const [senderName, setSenderName] = useState(() => franchise?.name ?? '')
  const [senderContact, setSenderContact] = useState(() => (user?.phone ?? '').replace(/^\+91\s*/, ''))
  const [senderAcc, setSenderAcc] = useState('')
  const [senderIfsc, setSenderIfsc] = useState('')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [tried, setTried] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)

  const stepOk = (n: number): string => {
    if (n === 1 && (!master.siteId || !txnDate)) return 'Select your ATM and the transaction date.'
    if (n === 2 && !utr.trim()) return 'Please enter a valid UTR number.'
    if (n === 3 && (!senderName.trim() || !senderContact.trim() || !senderAcc.trim() || !senderIfsc.trim()))
      return 'Fill in all sender details.'
    if (n === 4 && !num(amount)) return 'Enter the deposit amount.'
    return ''
  }
  const next = () => {
    setTried(true)
    const e = stepOk(step)
    setError(e)
    if (e) return
    setTried(false)
    if (step < 4) setStep(step + 1)
    else setConfirm(true)
  }
  const bad = (v: string) => tried && !v.trim()

  const submit = async () => {
    const u = utr.trim()
    if (d.apiFin) {
      const atm = site || sites[0]?.atmId || ''
      const settlementBank = d.settlementSite?.account?.bank ?? master.bankName
      setBusy(true)
      try {
        const receiptFileId = receipt ? await uploadMyFinanceFile(receipt, 'clf-receipt') : undefined
        const r = await submitMyFinance('clf', {
          atmId: atm,
          clfStatus: count,
          clfAmount: rupeesToPaise(amount),
          paymentType: payType,
          paymentDate: txnDate,
          transactionDate: txnDate,
          transferTime: new Date().toTimeString().slice(0, 5),
          settlementBank: settlementBank && settlementBank.length >= 2 ? settlementBank : 'Not mapped',
          utr: u.toUpperCase(),
          ...(senderName.trim() ? { senderName: senderName.trim() } : {}),
          ...(senderContact.trim() ? { senderContact: senderContact.trim() } : {}),
          ...(master.hpyCode ? { hpyCode: master.hpyCode } : {}),
          ...(master.hpyAccount ? { hpyAccount: master.hpyAccount } : {}),
          ...(senderAcc.trim() ? { senderAccountNumber: senderAcc.trim() } : {}),
          ...(senderIfsc.trim() ? { senderIfsc: senderIfsc.trim().toUpperCase() } : {}),
          ...(receiptFileId ? { receiptFileId } : {}),
        })
        toast.success('CLF deposit sent', `${r.recordId} (${count} loading · UTR ${u.toUpperCase()}) — Dexter Finance will verify it.`)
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
    const saved = saveClfRecord({
      id: '',
      siteId: master.siteId,
      atmId: master.atmId,
      franchiseeName: master.franchiseName || franchise?.name || '',
      franchiseeNo: master.franchiseNo || frId,
      cashLiveDate: '',
      clfStatus: count,
      hpyAccount: master.hpyAccount,
      clfAmount: num(amount).toLocaleString('en-IN'),
      paymentDate: ddmmyyyy(txnDate),
      transferTime: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
      frBank: master.bankName,
      holder: master.holder,
      utr: u,
      settlementBank: d.settlementSite?.account?.bank ?? master.bankName,
      hpyCode: master.hpyCode,
      transactionDate: ddmmyyyy(txnDate),
      nameAsPerPan: master.nameAsPerPan,
      panNumber: master.panNumber,
      accountNumber: master.accountNumber,
      beneficiaryName: master.beneficiaryName,
      bankName: master.bankName,
      ifscCode: master.ifscCode,
      paymentType: payType,
      clfCount: count,
      senderName,
      senderContact,
      senderAccountNumber: senderAcc,
      senderIfsc,
      isDraft: true,
    })
    setConfirm(false)
    toast.success(
      'CLF deposit sent',
      `${saved.id} (${count} loading · UTR ${saved.utr}${receipt ? ` · slip ${receipt.name}` : ''}) — sent for CRM verification.`,
    )
    nav.close()
  }

  return (
    <MScreen>
      <StepHead n={step} of={4} title={STEPS[step - 1]} hint={step === 1 ? 'New cash loading fund deposit' : undefined} />
      {error ? <MBanner tone="error">{error}</MBanner> : null}

      {step === 1 ? (
        <>
          <MField label="ATM ID" required htmlFor="clf-atm">
            <MSelect id="clf-atm" value={site} onChange={(e) => setSite(e.target.value)}>
              {sites.map((x) => (
                <option key={x.atmId} value={x.atmId}>
                  {x.atmId} ({x.location})
                </option>
              ))}
            </MSelect>
          </MField>
          <MField label="HPY Code" required htmlFor="clf-hpy" hint="Fetched from the Site Master for this ATM">
            <MInput id="clf-hpy" className="font-mono" value={master.hpyCode || '—'} readOnly disabled />
          </MField>
          <MField label="Transaction date" required htmlFor="clf-date">
            <MInput id="clf-date" type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} invalid={bad(txnDate)} />
          </MField>
          <MCard className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900">
                <Landmark size={16} className="text-[#1e3f95]" /> Daily settlement account
              </span>
              <MPill tone="emerald">Verified (FR)</MPill>
            </div>
            <MFacts
              items={[
                { label: 'HPY Code', value: master.hpyCode },
                { label: 'Bank', value: master.bankName },
                { label: 'Name as per PAN', value: master.nameAsPerPan },
                { label: 'PAN', value: <span className="font-mono">{master.panNumber}</span> },
                { label: 'Account no. (FR)', value: <span className="font-mono">{master.accountNumber}</span> },
                { label: 'IFSC', value: <span className="font-mono">{master.ifscCode}</span> },
              ]}
            />
            <MFacts cols={1} items={[{ label: 'Beneficiary name (FR)', value: master.beneficiaryName }]} />
          </MCard>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <MField label="1 Payment Type" required htmlFor="clf-type">
            <MSelect id="clf-type" value={payType} onChange={(e) => setPayType(e.target.value)}>
              {payTypes.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </MSelect>
          </MField>
          <MField label="2 UTR Number" required htmlFor="clf-utr" error={bad(utr) ? 'Enter the UTR from your bank.' : undefined}>
            <MInput
              id="clf-utr"
              className="font-mono"
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="Enter UTR number"
              invalid={bad(utr)}
            />
          </MField>
          <MField label="3 CLF Count" required htmlFor="clf-count">
            <MSelect id="clf-count" value={count} onChange={(e) => setCount(e.target.value)}>
              <option value="1st">1st loading</option>
              <option value="2nd">2nd loading</option>
              <option value="3rd">3rd loading</option>
              <option value="4th">4th loading</option>
            </MSelect>
          </MField>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <MField label="4 Sender Name" required htmlFor="clf-sn" error={bad(senderName) ? 'Enter the sender name.' : undefined}>
            <MInput
              id="clf-sn"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Enter sender name"
              invalid={bad(senderName)}
            />
          </MField>
          <MField
            label="5 Sender Contact"
            required
            htmlFor="clf-sc"
            error={bad(senderContact) ? 'Enter the sender phone number.' : undefined}
          >
            <MInput
              id="clf-sc"
              type="tel"
              value={senderContact}
              onChange={(e) => setSenderContact(e.target.value)}
              placeholder="Enter sender contact"
              invalid={bad(senderContact)}
            />
          </MField>
          <MField
            label="6 Sender Account No"
            required
            htmlFor="clf-sa"
            error={bad(senderAcc) ? 'Enter the account the money came from.' : undefined}
          >
            <MInput
              id="clf-sa"
              inputMode="numeric"
              className="font-mono"
              value={senderAcc}
              onChange={(e) => setSenderAcc(e.target.value)}
              placeholder="Enter sender account number"
              invalid={bad(senderAcc)}
            />
          </MField>
          <MField label="7 Sender IFSC" required htmlFor="clf-si" error={bad(senderIfsc) ? 'Enter the sender IFSC.' : undefined}>
            <MInput
              id="clf-si"
              className="font-mono uppercase"
              value={senderIfsc}
              onChange={(e) => setSenderIfsc(e.target.value.toUpperCase())}
              placeholder="ENTER SENDER IFSC"
              invalid={bad(senderIfsc)}
            />
          </MField>
          <MField label="8 HPY Account Number" required hint="Beneficiary account allocated by Hitachi/Dexter for cash loading">
            <MCopyField value={master.hpyAccount} label="HPY Account Number" />
          </MField>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <MField
            label="Deposit Amount (₹)"
            required
            htmlFor="clf-amt"
            error={tried && !num(amount) ? 'Enter the amount you deposited.' : undefined}
          >
            <MInput
              id="clf-amt"
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Enter deposit amount"
              invalid={tried && !num(amount)}
            />
          </MField>
          <MField label="Upload Payment Slip / Bank Receipt">
            <MFilePick
              file={receipt}
              onPick={setReceipt}
              onClear={() => setReceipt(null)}
              accept="application/pdf,image/*"
              hint="PNG, JPG or PDF up to 10 MB"
              label="Choose the receipt or take a photo"
            />
          </MField>
          <MCard className="p-4">
            <MFacts
              items={[
                { label: 'ATM ID', value: site },
                { label: 'Amount', value: rs(num(amount)) },
                { label: 'Payment', value: `${payType} · ${count} loading` },
                { label: 'UTR', value: <span className="font-mono">{utr.trim().toUpperCase()}</span> },
                { label: 'Date', value: showDate(txnDate) },
                { label: 'Sender', value: senderName },
              ]}
            />
          </MCard>
        </>
      ) : null}

      <MActionBar>
        {step > 1 ? (
          <MButton variant="secondary" onClick={() => (setError(''), setStep(step - 1))}>
            Back
          </MButton>
        ) : null}
        <MButton block icon={step === 4 ? CheckCircle2 : undefined} onClick={next}>
          {step === 4 ? 'Submit CLF deposit' : 'Next'}
        </MButton>
      </MActionBar>

      <MConfirm
        open={confirm}
        title="Submit this CLF deposit?"
        text={`${rs(num(amount))} for ${site}, UTR ${utr.trim().toUpperCase()}. Dexter Finance will verify it against the bank credit.`}
        confirmLabel="Submit deposit"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
