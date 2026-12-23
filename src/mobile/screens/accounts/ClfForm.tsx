// New CLF deposit in 4 steps (v1's single long form). Same fields, checks and calls as v1:
// API mode → receipt upload + POST /my/finance/clf; demo mode → saveClfRecord as a draft for CRM verification.
import { useState } from 'react'
import { CheckCircle2, Landmark } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { CLF_SETTLEMENT_BANKS, getMasterAccountForAtm, saveClfRecord } from '@/data/financeClf'
import { rupeesToPaise, submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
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
  MPill,
  MScreen,
  MSearchSelect,
  MSelect,
} from '@/mobile/ui'
import {
  ACC_RE,
  ddmmyyyy,
  digits,
  finErr,
  IFSC_RE,
  maskNo,
  MCopyField,
  num,
  rs,
  showDate,
  StepHead,
  upperCode,
  type AccountsData,
  type AccountsNav,
} from './shared'
import { todayIso } from '@/lib/format'

const UTR_RE = /^[A-Z0-9]{8,22}$/
const COUNTS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th']
// Fields 1–8 are numbered and ordered as in v1 (Sumit 8d8afe2): 1 Payment Type … 8 HPY Account Number, then amount + slip.
const STEPS = ['Where you paid', 'Payment details', 'Who sent it', 'Amount & receipt']

export default function ClfForm({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const { sites, franchise, user, frId } = d
  const [step, setStep] = useState(1)
  const [site, setSite] = useState(() => sites[0]?.atmId ?? '')
  const picked = sites.find((x) => x.atmId === site)
  // The bank master is sample data: shown and saved in demo mode only. Live: the HPY code / account come from the site's
  // approved Finance records (GET /my/accounts) and the server stores them on the CLF itself.
  const master = d.live ? undefined : getMasterAccountForAtm(site)
  const hpyCode = master?.hpyCode ?? picked?.hpy?.code
  const hpyAccount = master?.hpyAccount ?? picked?.hpy?.account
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
  // settlement bank = the channels master, then the bank names (as on the admin form); default: this ATM's own bank
  const channels = useMasterOptions('settlementChannels', { fallback: CLF_SETTLEMENT_BANKS.slice(0, 3) }).options.map((o) => o.value)
  const bankOptions = [...new Set([...channels, ...CLF_SETTLEMENT_BANKS.slice(3), ...(picked?.account?.bank ? [picked.account.bank] : [])])]
  const [bankPick, setBankPick] = useState<string | null>(null)
  const settlementBank = (bankPick ?? picked?.account?.bank ?? '').trim()
  const [time, setTime] = useState('')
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
    if (n === 1 && (!picked || !txnDate)) return 'Select your ATM and the transaction date.'
    if (n === 2 && !UTR_RE.test(utr)) return 'UTR: 8 to 22 letters or digits.'
    if (n === 3) {
      if (!senderContact.trim()) return 'Enter the sender contact.'
      if (senderAcc && !ACC_RE.test(senderAcc)) return 'Sender account number: 9 to 18 digits.'
      if (senderIfsc && !IFSC_RE.test(senderIfsc)) return 'Sender IFSC: 11 characters, e.g. HDFC0001234.'
    }
    if (n === 4 && !num(amount)) return 'Enter the CLF amount.'
    if (n === 4 && settlementBank.length < 2) return 'Select the settlement bank.'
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
    if (!picked) return
    const u = utr
    if (d.apiFin) {
      setBusy(true)
      try {
        const receiptFileId = receipt ? await uploadMyFinanceFile(receipt, 'clf-receipt') : undefined
        const r = await submitMyFinance('clf', {
          atmId: picked.atmId,
          clfStatus: count,
          clfAmount: rupeesToPaise(amount),
          paymentType: payType,
          paymentDate: txnDate,
          transactionDate: txnDate,
          ...(time ? { transferTime: time } : {}),
          settlementBank,
          utr: u,
          ...(senderName.trim() ? { senderName: senderName.trim() } : {}),
          ...(senderContact.trim() ? { senderContact: senderContact.trim() } : {}),
          ...(senderAcc ? { senderAccountNumber: senderAcc } : {}),
          ...(senderIfsc ? { senderIfsc } : {}),
          ...(receiptFileId ? { receiptFileId } : {}),
        })
        toast.success('CLF deposit sent', `${r.recordId} (${count} loading · UTR ${u}) — Dexter Finance will verify it.`)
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
      siteId: picked.siteId,
      atmId: picked.atmId,
      franchiseeName: master?.franchiseName || franchise?.name || '',
      franchiseeNo: master?.franchiseNo || frId,
      cashLiveDate: '',
      clfStatus: count,
      hpyAccount: master?.hpyAccount ?? '',
      clfAmount: num(amount).toLocaleString('en-IN'),
      paymentDate: ddmmyyyy(txnDate),
      transferTime: time,
      frBank: master?.bankName ?? '',
      holder: master?.holder ?? '',
      utr: u,
      settlementBank,
      hpyCode: master?.hpyCode ?? '',
      transactionDate: ddmmyyyy(txnDate),
      nameAsPerPan: master?.nameAsPerPan ?? '',
      panNumber: master?.panNumber ?? '',
      accountNumber: master?.accountNumber ?? '',
      beneficiaryName: master?.beneficiaryName ?? '',
      bankName: master?.bankName ?? '',
      ifscCode: master?.ifscCode ?? '',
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
            <MSelect id="clf-atm" value={site} onChange={(e) => (setSite(e.target.value), setBankPick(null))}>
              {sites.map((x) => (
                <option key={x.atmId} value={x.atmId}>
                  {x.atmId} ({x.location})
                </option>
              ))}
            </MSelect>
          </MField>
          <MField
            label="HPY Code"
            htmlFor="clf-hpy"
            hint={hpyCode ? 'Fetched from the Site Master for this ATM' : 'Dexter Finance fills it in'}
          >
            <MInput id="clf-hpy" className="font-mono" value={hpyCode ?? 'Not available'} readOnly disabled />
          </MField>
          <MField label="Transaction date" required htmlFor="clf-date">
            <MInput id="clf-date" type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} invalid={bad(txnDate)} />
          </MField>
          <MCard className="space-y-3 p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[13px] font-bold text-slate-900">
                <Landmark size={16} className="text-[#1453ca]" /> Daily settlement account
              </span>
              {master ? (
                <MPill tone="emerald">Verified (FR)</MPill>
              ) : picked?.account ? (
                <MPill tone={picked.account.approval === 'Approved' ? 'emerald' : 'amber'}>{picked.account.approval}</MPill>
              ) : (
                <MPill tone="slate">Not mapped</MPill>
              )}
            </div>
            {master ? (
              <>
                <MFacts
                  items={[
                    { label: 'HPY Code', value: master.hpyCode },
                    { label: 'Bank', value: master.bankName },
                    { label: 'Name As Per Pan (FR)', value: master.nameAsPerPan },
                    { label: 'PAN', value: <span className="font-mono">{master.panNumber}</span> },
                    { label: 'Account Number (FR)', value: <span className="font-mono">{master.accountNumber}</span> },
                    { label: 'IFSC', value: <span className="font-mono">{master.ifscCode}</span> },
                  ]}
                />
                <MFacts cols={1} items={[{ label: 'Beneficiary name (FR)', value: master.beneficiaryName }]} />
              </>
            ) : (
              <MFacts
                items={[
                  { label: 'Beneficiary name (FR)', value: picked?.account?.holder },
                  { label: 'Bank', value: picked?.account?.bank },
                  { label: 'Account Number (FR)', value: <span className="font-mono">{maskNo(picked?.account?.accountNo)}</span> },
                  { label: 'IFSC', value: <span className="font-mono">{picked?.account?.ifsc || '—'}</span> },
                ]}
              />
            )}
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
          <MField
            label="2 UTR (NEFT / RTGS / IMPS)"
            required
            htmlFor="clf-utr"
            error={tried && !UTR_RE.test(utr) ? 'Enter the UTR from your bank: 8 to 22 letters or digits.' : undefined}
          >
            <MInput
              id="clf-utr"
              className="font-mono"
              value={utr}
              onChange={(e) => setUtr(upperCode(e.target.value, 22))}
              placeholder="Enter UTR number"
              invalid={tried && !UTR_RE.test(utr)}
            />
          </MField>
          <MField label="3 CLF Count" required htmlFor="clf-count">
            <MSelect id="clf-count" value={count} onChange={(e) => setCount(e.target.value)}>
              {COUNTS.map((c) => (
                <option key={c} value={c}>
                  {c} loading
                </option>
              ))}
            </MSelect>
          </MField>
        </>
      ) : null}

      {step === 3 ? (
        <>
          <MField label="4 Sender Name" htmlFor="clf-sn">
            <MInput
              id="clf-sn"
              maxLength={120}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="Enter sender name"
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
              maxLength={20}
              value={senderContact}
              onChange={(e) => setSenderContact(e.target.value)}
              placeholder="Enter sender contact"
              invalid={bad(senderContact)}
            />
          </MField>
          <MField
            label="6 Sender Account No"
            htmlFor="clf-sa"
            error={tried && senderAcc && !ACC_RE.test(senderAcc) ? '9 to 18 digits.' : undefined}
          >
            <MInput
              id="clf-sa"
              inputMode="numeric"
              className="font-mono"
              value={senderAcc}
              onChange={(e) => setSenderAcc(digits(e.target.value, 18))}
              placeholder="Enter sender account number"
              invalid={tried && !!senderAcc && !ACC_RE.test(senderAcc)}
            />
          </MField>
          <MField
            label="7 Sender IFSC"
            htmlFor="clf-si"
            error={tried && senderIfsc && !IFSC_RE.test(senderIfsc) ? '11 characters, e.g. HDFC0001234.' : undefined}
          >
            <MInput
              id="clf-si"
              className="font-mono uppercase"
              value={senderIfsc}
              onChange={(e) => setSenderIfsc(upperCode(e.target.value, 11))}
              placeholder="ENTER SENDER IFSC"
              invalid={tried && !!senderIfsc && !IFSC_RE.test(senderIfsc)}
            />
          </MField>
          <MField
            label="8 HPY Account Number"
            hint={hpyAccount ? 'Beneficiary account allocated by Hitachi/Dexter for cash loading' : 'Dexter Finance fills it in'}
          >
            {hpyAccount ? (
              <MCopyField value={hpyAccount} label="HPY Account Number" />
            ) : (
              <MInput value="Not available" readOnly disabled aria-label="HPY Account Number" />
            )}
          </MField>
        </>
      ) : null}

      {step === 4 ? (
        <>
          <MField
            label="CLF amount"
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
          <MField label="Transfer time" htmlFor="clf-time">
            <MInput id="clf-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </MField>
          <MField
            label="Settlement bank"
            required
            htmlFor="clf-bank"
            error={tried && settlementBank.length < 2 ? 'Select the settlement bank.' : undefined}
          >
            <MSearchSelect
              id="clf-bank"
              value={bankPick ?? picked?.account?.bank ?? ''}
              onChange={setBankPick}
              options={bankOptions}
              placeholder="Search or pick the bank"
              invalid={tried && settlementBank.length < 2}
            />
          </MField>
          <MField label="Receipt">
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
                { label: 'UTR', value: <span className="font-mono">{utr}</span> },
                { label: 'Date', value: showDate(txnDate) },
                { label: 'Settlement bank', value: settlementBank },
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
        text={`${rs(num(amount))} for ${site}, UTR ${utr}. Dexter Finance will verify it against the bank credit.`}
        confirmLabel="Submit deposit"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
