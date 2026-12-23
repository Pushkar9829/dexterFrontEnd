// Raise a GST invoice (API mode, franchisee session): upload the signed invoice, POST /my/finance/gst-invoices.
import { useState } from 'react'
import { Send } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { fyOf, isoDate, rupeesToPaise, submitMyFinance, uploadMyFinanceFile } from '@/data/myFinanceApi'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MFacts, MField, MFilePick, MInput, MScreen, MSelect, MTextarea } from '@/mobile/ui'
import { finErr, MCheck, rs, type AccountsData, type AccountsNav } from './shared'
import { todayIso } from '@/lib/format'

const SERIAL_RE = /^[A-Za-z0-9/-]{1,16}$/
/** pct% of paise, half-up to the paisa: as the server and the admin form work it out. */
const pct = (p: number, rate: number) => Math.floor((p * Math.round(rate * 100) + 5000) / 10000)

export default function GstNew({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const { sites } = d
  const [g, setG] = useState({
    atmId: '',
    month: new Date().toISOString().slice(0, 7),
    invoiceNumber: '',
    invoiceDate: todayIso(),
    basic: '',
    rate: '18',
    interState: false,
    roundOff: '',
    remark: '',
  })
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const atm = g.atmId || sites[0]?.atmId || ''
  const basic = rupeesToPaise(g.basic)
  const igst = g.interState ? pct(basic, Number(g.rate)) : 0
  const half = g.interState ? 0 : pct(basic, Number(g.rate) / 2)
  const roundOff = Math.round((Number(g.roundOff) || 0) * 100)
  const total = basic + igst + 2 * half + roundOff
  const fYear = g.month ? fyOf(`${g.month}-01`) : ''
  const gstin = d.gstMine.find((x) => x.gstNumber)?.gstNumber

  const check = () => {
    if (!g.month || !atm || !g.invoiceDate) return (setError('Select the month, ATM ID and invoice date.'), false)
    if (!SERIAL_RE.test(g.invoiceNumber.trim()))
      return (setError('Billing serial: letters, digits, / and - only, up to 16 characters.'), false)
    if (basic <= 0) return (setError('Enter the basic (taxable) amount.'), false)
    if (g.roundOff && (!/^-?\d*\.?\d{0,2}$/.test(g.roundOff) || Math.abs(roundOff) > 99))
      return (setError('Round Off: between −0.99 and 0.99.'), false)
    if (!file) return (setError('Attach the signed GST invoice (PDF / image).'), false)
    setError('')
    return true
  }
  const submit = async () => {
    if (!file) return
    setBusy(true)
    try {
      const invoiceFileId = await uploadMyFinanceFile(file, 'gst-invoice')
      const r = await submitMyFinance('gst-invoices', {
        atmId: atm,
        fYear,
        month: g.month,
        invoiceNumber: g.invoiceNumber.trim(),
        invoiceDate: isoDate(g.invoiceDate),
        basicAmount: basic,
        gstRatePct: Number(g.rate),
        interState: g.interState,
        roundOff,
        ...(g.remark.trim() ? { remark: g.remark.trim() } : {}),
        invoiceFileId,
      })
      toast.success('GST invoice sent', `${r.recordId} — Dexter Finance will verify it.`)
      setConfirm(false)
      nav.close()
    } catch (err) {
      setError(finErr(err))
      setConfirm(false)
    } finally {
      setBusy(false)
    }
  }

  if (!d.apiFin)
    return (
      <MScreen>
        <MBanner tone="info" title="Not available here">
          Raising an invoice from the app needs a franchisee sign-in on the live server.
        </MBanner>
      </MScreen>
    )
  return (
    <MScreen>
      <div>
        <h2 className="text-[17px] font-bold text-slate-900">Raise a GST invoice</h2>
        <p className="text-[13px] text-slate-500">Dexter Finance checks it before it is booked.</p>
      </div>
      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <div className="grid grid-cols-2 gap-3">
        <MField label="Financial year" htmlFor="gn-fy" hint="From the month">
          <MInput id="gn-fy" value={fYear || '—'} readOnly disabled />
        </MField>
        <MField label="Month" required htmlFor="gn-month">
          <MInput id="gn-month" type="month" value={g.month} onChange={(e) => setG({ ...g, month: e.target.value })} />
        </MField>
      </div>
      <MField label="ATM ID" required htmlFor="gn-atm">
        <MSelect id="gn-atm" value={atm} onChange={(e) => setG({ ...g, atmId: e.target.value })}>
          {sites.map((x) => (
            <option key={x.atmId} value={x.atmId}>
              {x.atmId}
            </option>
          ))}
        </MSelect>
      </MField>
      <MField label="Franchise GSTIN" htmlFor="gn-gstin">
        <MInput id="gn-gstin" className="font-mono" value={gstin ?? 'Filled from your GST mapping'} readOnly disabled />
      </MField>
      <MField label="Billing serial" required htmlFor="gn-no" hint="Letters, digits, / and - (max 16)">
        <MInput
          id="gn-no"
          maxLength={16}
          value={g.invoiceNumber}
          onChange={(e) => setG({ ...g, invoiceNumber: e.target.value })}
          placeholder="Serial on your bill"
        />
      </MField>
      <MField label="Invoice date" required htmlFor="gn-date">
        <MInput id="gn-date" type="date" value={g.invoiceDate} onChange={(e) => setG({ ...g, invoiceDate: e.target.value })} />
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Basic (taxable) amount" required htmlFor="gn-basic">
          <MInput
            id="gn-basic"
            inputMode="decimal"
            value={g.basic}
            onChange={(e) => setG({ ...g, basic: e.target.value.replace(/[^\d.]/g, '') })}
            placeholder="0"
          />
        </MField>
        <MField label="GST rate (%)" htmlFor="gn-rate">
          <MSelect id="gn-rate" value={g.rate} onChange={(e) => setG({ ...g, rate: e.target.value })}>
            {['0', '5', '12', '18', '28'].map((r) => (
              <option key={r} value={r}>
                {r}%
              </option>
            ))}
          </MSelect>
        </MField>
      </div>
      <MCheck checked={g.interState} onChange={(v) => setG({ ...g, interState: v })}>
        Inter-state supply (IGST)
      </MCheck>
      <MField label="Round Off (₹)" htmlFor="gn-round" hint="From −0.99 to 0.99. Leave blank for none.">
        <MInput
          id="gn-round"
          value={g.roundOff}
          onChange={(e) => setG({ ...g, roundOff: e.target.value.replace(/[^\d.-]/g, '') })}
          placeholder="0.00"
        />
      </MField>
      {basic ? (
        <MCard className="p-4">
          <MFacts
            items={[
              ...(g.interState
                ? [{ label: 'IGST', value: rs(igst / 100, true) }]
                : [
                    { label: 'CGST', value: rs(half / 100, true) },
                    { label: 'SGST', value: rs(half / 100, true) },
                  ]),
              { label: 'Gross Invoice Total (₹)', value: rs(total / 100, true) },
            ]}
          />
          <p className="mt-2 text-[12px] text-slate-500">The server works out the final figure.</p>
        </MCard>
      ) : null}
      <MField label="Remarks / Compliance Notes" htmlFor="gn-remark">
        <MTextarea id="gn-remark" rows={2} maxLength={500} value={g.remark} onChange={(e) => setG({ ...g, remark: e.target.value })} />
      </MField>
      <MField label="Signed invoice" required>
        <MFilePick
          file={file}
          onPick={setFile}
          onClear={() => setFile(null)}
          accept={ACCEPT}
          hint="PDF or photo"
          label="Attach the signed invoice"
        />
      </MField>
      <MActionBar>
        <MButton block icon={Send} onClick={() => check() && setConfirm(true)}>
          Submit invoice
        </MButton>
      </MActionBar>
      <MConfirm
        open={confirm}
        title="Submit this GST invoice?"
        text={`${g.invoiceNumber.trim()} for ${atm}, total ${rs(total / 100, true)} with GST ${g.rate}%.`}
        confirmLabel="Submit"
        busy={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirm(false)}
      />
    </MScreen>
  )
}
const ACCEPT = '.pdf,.png,.jpg,.jpeg'
