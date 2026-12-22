// Steps of "Raise a failed-transaction dispute": ATM & transaction → customer & what happened → review.
import { FTD_TXN_TYPES, type FtdInput } from '@/data/failedTxnDisputes'
import { atmInfo } from '@/modules/operations/recon/atmDirectory'
import { resolveSite } from '@/lib/siteRef'
import { rupees } from '@/modules/operations/recon/util'
import { fmtDate } from '@/mobile/data/mobileSession'
import { MBanner, MFacts, MField, MFilePick, MInput, MSelect, MTextarea } from '@/mobile/ui'
import { MBlock } from '../complaints/parts'
import { useMasterOptions } from '@/lib/masters'

type P = { f: FtdInput; set: <K extends keyof FtdInput>(k: K, v: FtdInput[K]) => void; errors: Record<string, string> }

/** Machine type comes from the Site Master (the server sets it from the site); falls back to the form value. */
export const machineTypeOf = (f: FtdInput) => resolveSite(f.atmId)?.machineType || f.machineType

/** validateFtd keys checked on each step. */
export const STEP_KEYS = { txn: ['atmId', 'txnDate', 'rrn', 'amount'], customer: ['customerName', 'bankName', 'remarks'] } as const

export function TxnStep({ f, set, errors, atms }: P & { atms: string[] }) {
  const info = atmInfo(f.atmId)
  // admin-editable master 'ftdTxnTypes' (FTD_TXN_TYPES = offline fallback); the draft's stored type stays listed
  const txnTypes = useMasterOptions('ftdTxnTypes', { current: f.txnType || undefined, fallback: FTD_TXN_TYPES }).options
  return (
    <>
      <MField
        label="ATM ID"
        required
        htmlFor="ftd-atm"
        error={errors.atmId}
        hint={`Site ${info.siteId} · ${info.funding}${info.funding !== 'Self Funding' ? ' (failed txn disputes are mainly for Self Funding sites)' : ''}`}
      >
        <MSelect id="ftd-atm" value={f.atmId} invalid={!!errors.atmId} onChange={(e) => set('atmId', e.target.value)}>
          {!atms.length ? <option value="">No ATM mapped to your franchise</option> : null}
          {atms.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </MSelect>
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Site ID" htmlFor="ftd-site">
          <MInput id="ftd-site" readOnly value={info.siteId} className="bg-slate-50" />
        </MField>
        <MField label="Machine Type" htmlFor="ftd-machine">
          <MInput id="ftd-machine" readOnly value={machineTypeOf(f)} className="bg-slate-50" />
        </MField>
      </div>
      <MField label="TXN Type" htmlFor="ftd-type">
        <MSelect id="ftd-type" value={f.txnType} onChange={(e) => set('txnType', e.target.value)}>
          {txnTypes.map((t) => (
            <option key={t.value} value={t.value}>
              {t.label}
            </option>
          ))}
        </MSelect>
      </MField>
      <MField label="Amount (₹)" required htmlFor="ftd-amt" error={errors.amount}>
        <MInput
          id="ftd-amt"
          inputMode="numeric"
          invalid={!!errors.amount}
          value={f.amount ? String(f.amount) : ''}
          onChange={(e) => set('amount', Number(e.target.value.replace(/\D/g, '')))}
          placeholder="0"
        />
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Date" required htmlFor="ftd-date" error={errors.txnDate}>
          <MInput id="ftd-date" type="date" invalid={!!errors.txnDate} value={f.txnDate} onChange={(e) => set('txnDate', e.target.value)} />
        </MField>
        <MField label="Time" htmlFor="ftd-time">
          <MInput id="ftd-time" type="time" value={f.txnTime} onChange={(e) => set('txnTime', e.target.value)} />
        </MField>
      </div>
      <MField label="RRN" required htmlFor="ftd-rrn" error={errors.rrn} hint="12 digits, printed on the customer's slip">
        <MInput
          id="ftd-rrn"
          inputMode="numeric"
          maxLength={12}
          invalid={!!errors.rrn}
          value={f.rrn}
          onChange={(e) => set('rrn', e.target.value.replace(/\D/g, ''))}
        />
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Txn ID" htmlFor="ftd-txnid">
          <MInput id="ftd-txnid" value={f.txnId} onChange={(e) => set('txnId', e.target.value)} />
        </MField>
        <MField label="UTR" htmlFor="ftd-utr">
          <MInput id="ftd-utr" value={f.utr} onChange={(e) => set('utr', e.target.value)} />
        </MField>
      </div>
    </>
  )
}

export function CustomerStep({ f, set, errors }: P) {
  return (
    <>
      <MField label="Customer name" required htmlFor="ftd-name" error={errors.customerName}>
        <MInput
          id="ftd-name"
          invalid={!!errors.customerName}
          value={f.customerName}
          onChange={(e) => set('customerName', e.target.value)}
        />
      </MField>
      <MField label="Customer mobile" htmlFor="ftd-mob">
        <MInput id="ftd-mob" inputMode="tel" value={f.customerMobile} onChange={(e) => set('customerMobile', e.target.value)} />
      </MField>
      <MField label="Customer's bank" required htmlFor="ftd-bank" error={errors.bankName}>
        <MInput id="ftd-bank" invalid={!!errors.bankName} value={f.bankName} onChange={(e) => set('bankName', e.target.value)} />
      </MField>
      <MField label="Branch Name" htmlFor="ftd-branch">
        <MInput id="ftd-branch" value={f.branch} onChange={(e) => set('branch', e.target.value)} />
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Account No" htmlFor="ftd-acc">
          <MInput id="ftd-acc" value={f.accountNo} onChange={(e) => set('accountNo', e.target.value)} />
        </MField>
        <MField label="Card Last 4 Digits" htmlFor="ftd-card">
          <MInput
            id="ftd-card"
            inputMode="numeric"
            maxLength={4}
            value={f.cardDetails}
            onChange={(e) => set('cardDetails', e.target.value.replace(/\D/g, '').slice(0, 4))}
          />
        </MField>
      </div>
      <MField label="What happened?" required htmlFor="ftd-rem" error={errors.remarks}>
        <MTextarea
          id="ftd-rem"
          rows={3}
          invalid={!!errors.remarks}
          value={f.remarks}
          onChange={(e) => set('remarks', e.target.value)}
          placeholder="e.g. Card debited ₹2,000 but no cash came out"
        />
      </MField>
      <MField label="Txn slip / customer receipt">
        <MFilePick
          file={f.txnSlipName ? { name: f.txnSlipName } : null}
          accept="image/*,.pdf"
          label="Attach slip or receipt"
          onPick={(x) => set('txnSlipName', x.name)}
          onClear={() => set('txnSlipName', undefined)}
        />
      </MField>
    </>
  )
}

export function ReviewStep({ f, errors }: { f: FtdInput; errors: Record<string, string> }) {
  const info = atmInfo(f.atmId)
  return (
    <>
      {errors.form ? <MBanner tone="error">{errors.form}</MBanner> : null}
      <MBlock title="Transaction">
        <MFacts
          items={[
            { label: 'ATM', value: f.atmId },
            { label: 'Site ID', value: `${info.siteId} · ${info.funding}` },
            { label: 'Machine Type', value: machineTypeOf(f) },
            { label: 'TXN Type', value: f.txnType },
            { label: 'Amount', value: rupees(f.amount) },
            { label: 'Date', value: `${fmtDate(f.txnDate)}${f.txnTime ? ` ${f.txnTime}` : ''}` },
            { label: 'RRN', value: f.rrn },
            { label: 'Txn ID', value: f.txnId },
            { label: 'UTR', value: f.utr },
          ]}
        />
      </MBlock>
      <MBlock title="Customer">
        <MFacts
          items={[
            { label: 'Name', value: f.customerName },
            { label: 'Mobile', value: f.customerMobile },
            { label: 'Bank', value: f.bankName },
            { label: 'Branch Name', value: f.branch },
            { label: 'Account No', value: f.accountNo },
            { label: 'Card Last 4 Digits', value: f.cardDetails },
            { label: 'Slip', value: f.txnSlipName ?? 'None' },
          ]}
        />
        <p className="mt-3 text-[11px] font-medium text-slate-500">What happened</p>
        <p className="mt-0.5 text-[14px] whitespace-pre-line text-slate-800">{f.remarks}</p>
      </MBlock>
      <MBlock title="Communication & Remark">
        <MFacts
          items={[
            { label: 'Complaint Number', value: 'Generated on submit' },
            { label: 'Complaint Status', value: 'Pending Verification' },
          ]}
        />
      </MBlock>
      <p className="px-0.5 text-[12px] text-slate-500">
        A dispute ID is created as soon as you submit. CRM verifies it, Admin approves and the bank is emailed. Track it under My disputes.
      </p>
    </>
  )
}
