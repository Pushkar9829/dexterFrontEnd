// Daily TXN entry from the franchise app (client UAT 15.12.2026: "both can entry – Mobile app franchise & CRM Executive").
// The franchise enters the day's card / UPI figures for one of its ATMs; the Total Card & UPI rows are worked out live and
// on the server. Saved to the same Transaction Data record the CRM sees on the web (Operations › TXN Data); a CRM
// Executive then verifies it.
import { useMemo, useState } from 'react'
import { CreditCard, QrCode, Save, Sigma } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { useSites } from '@/data/network'
import {
  TXN_SPLIT,
  createTxnAsync,
  emptyTxnInput,
  hasSplitInput,
  splitTotals,
  useTxnStore,
  type TxnInput,
  type TxnSplitKey,
} from '@/data/txnData'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useMobileFr } from '@/modules/operations/eod/fmt'
import { MActionBar, MBanner, MButton, MCard, MField, MInput, MScreen, MSection, MSelect, inr } from '@/mobile/ui'

type Extra = 'nonFinancialCount' | 'issuedIndent' | 'revisedIndent' | 'withdrawalAmount' | 'loadedAmount'
type Form = Partial<Record<TxnSplitKey | Extra, string>>

const yesterday = () => new Date(Date.now() + 5.5 * 3600_000 - 86400_000).toISOString().slice(0, 10)
const today = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10)
const CARD = TXN_SPLIT.filter((x) => x.key.startsWith('card'))
const UPI = TXN_SPLIT.filter((x) => x.key.startsWith('upi'))
const MORE: { key: Extra; label: string }[] = [
  { key: 'issuedIndent', label: 'Issued Indent / Settlement' },
  { key: 'revisedIndent', label: 'Revised Indent' },
  { key: 'withdrawalAmount', label: 'Withdrawal Amount' },
  { key: 'loadedAmount', label: 'Loaded Amount' },
]

function Num({
  id,
  label,
  money,
  value,
  onChange,
  error,
}: {
  id: string
  label: string
  money?: boolean
  value?: string
  onChange: (v: string) => void
  error?: string
}) {
  return (
    <MField label={money ? `${label} (₹)` : label} htmlFor={id} error={error}>
      <MInput
        id={id}
        type="number"
        min={0}
        step={money ? '0.01' : '1'}
        inputMode={money ? 'decimal' : 'numeric'}
        placeholder="0"
        value={value ?? ''}
        invalid={!!error}
        onChange={(e) => onChange(e.target.value)}
      />
    </MField>
  )
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <span className={strong ? 'text-[13px] font-bold text-slate-900' : 'text-[13px] text-slate-600'}>{label}</span>
      <span className={`text-[14px] tabular-nums ${strong ? 'font-bold text-slate-900' : 'font-semibold text-slate-800'}`}>{value}</span>
    </div>
  )
}

export function TxnDayEntry({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const frId = useMobileFr()
  const { sites } = useSites()
  const { records } = useTxnStore()
  const mySites = useMemo(() => sites.filter((s) => s.frId === frId && s.atmId), [sites, frId])
  const [siteId, setSiteId] = useState(() => (mySites.length === 1 ? mySites[0]!.siteId : ''))
  const [date, setDate] = useState(yesterday())
  const [f, setF] = useState<Form>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const site = mySites.find((s) => s.siteId === siteId)
  const existing = site ? records.find((r) => r.siteId === site.siteId && r.txnDate === date) : undefined
  const t = splitTotals(f)
  const set = (k: keyof Form) => (v: string) => setF((p) => ({ ...p, [k]: v }))

  const save = async () => {
    if (!site) return setErrors({ form: 'Pick your ATM' })
    if (!hasSplitInput(f)) return setErrors({ form: 'Enter the card and UPI figures for the day' })
    setBusy(true)
    const input: TxnInput = { ...emptyTxnInput(), ...f, atmOrSite: site.atmId, txnDate: date, sourceRef: 'Daily TXN entry (franchise app)' }
    const res = await createTxnAsync(input)
    setBusy(false)
    if (res.error) return setErrors(res.error)
    toast.success('Daily TXN saved', `${site.atmId} · ${fmtDate(date)} is now with the CRM Executive for verification.`)
    onDone()
  }

  return (
    <MScreen>
      <MField label="ATM ID" required htmlFor="txe-atm" error={errors.atmOrSite}>
        <MSelect id="txe-atm" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
          <option value="">Pick your ATM</option>
          {mySites.map((s) => (
            <option key={s.siteId} value={s.siteId}>
              {s.atmId} · {s.location}
            </option>
          ))}
        </MSelect>
      </MField>
      <MField label="Date" required htmlFor="txe-date" error={errors.txnDate}>
        <MInput id="txe-date" type="date" max={today()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </MField>

      {existing ? (
        <MBanner tone="info" title="Already saved for this day">
          {existing.atmId} · {fmtDate(existing.txnDate)}: {existing.withdrawalCount} cash / {existing.depositCount} deposit ·{' '}
          {inr(existing.amount)} dispensed ({existing.verification}). Contact your CRM executive for corrections.
        </MBanner>
      ) : (
        <>
          <MSection title="Totals (worked out)">
            <MCard className="divide-y divide-slate-100 px-3.5 py-1">
              <p className="flex items-center gap-1.5 py-2 text-[12px] font-semibold text-slate-500">
                <Sigma size={14} /> Card + UPI
              </p>
              <Line label="Total Card & UPI Cash Count" value={t.withdrawalCount.toLocaleString('en-IN')} />
              <Line label="Total Card & UPI Deposit Count" value={t.depositCount.toLocaleString('en-IN')} />
              <Line label="Total Card & UPI Non Cash Count" value={t.nonFinancialCount.toLocaleString('en-IN')} />
              <Line label="Total Card & UPI Amt Dispensed" value={inr(t.amount)} />
              <Line label="Total Card & UPI Amt Deposit" value={inr(t.depositAmount)} />
              <Line strong label="Total TXNs" value={t.txnCount.toLocaleString('en-IN')} />
            </MCard>
          </MSection>

          <MCard className="p-3.5">
            <Num
              id="txe-noncash"
              label="Total Card & UPI Non Cash Count"
              value={f.nonFinancialCount}
              onChange={set('nonFinancialCount')}
              error={errors.nonFinancialCount}
            />
          </MCard>
          <MSection title="Card">
            <MCard className="space-y-3 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
                <CreditCard size={14} /> Debit / credit card transactions
              </p>
              {CARD.map((x) => (
                <Num
                  key={x.key}
                  id={`txe-${x.key}`}
                  label={x.label}
                  money={x.money}
                  value={f[x.key]}
                  onChange={set(x.key)}
                  error={errors[x.key]}
                />
              ))}
            </MCard>
          </MSection>
          <MSection title="UPI">
            <MCard className="space-y-3 p-3.5">
              <p className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
                <QrCode size={14} /> UPI (QR) transactions
              </p>
              {UPI.map((x) => (
                <Num
                  key={x.key}
                  id={`txe-${x.key}`}
                  label={x.label}
                  money={x.money}
                  value={f[x.key]}
                  onChange={set(x.key)}
                  error={errors[x.key]}
                />
              ))}
            </MCard>
          </MSection>
          <MSection title="Indent & loading (optional)">
            <MCard className="space-y-3 p-3.5">
              {MORE.map((x) => (
                <Num key={x.key} id={`txe-${x.key}`} label={x.label} money value={f[x.key]} onChange={set(x.key)} error={errors[x.key]} />
              ))}
            </MCard>
          </MSection>
        </>
      )}

      {errors.form || errors.txnCount || errors.amount || errors.withdrawalCount || errors.sourceRef ? (
        <MBanner tone="error">{errors.form || errors.txnCount || errors.amount || errors.withdrawalCount || errors.sourceRef}</MBanner>
      ) : null}

      <MActionBar>
        <MButton variant="secondary" onClick={onDone}>
          Back
        </MButton>
        <MButton block icon={Save} loading={busy} disabled={!site || !!existing} onClick={() => void save()}>
          Save daily TXN
        </MButton>
      </MActionBar>
    </MScreen>
  )
}
