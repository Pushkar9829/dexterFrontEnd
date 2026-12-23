// One GST month: invoice summary, then the filing steps of v1 — get the invoice, upload the signed copy,
// GSTR-2B proof + up to 2 more files, remarks and declaration. Demo mode saves via saveGst ("Pending at Team").
// API mode works on the ERP invoice itself (/my/gst): download the ORIGINAL system PDF, enter the billing serial,
// upload the signed + stamped PDF against that invoice (→ Finance verification, then Admin approval), and follow the
// invoice, e-mail and payment status read-only.
import { useState } from 'react'
import { Download, Eye, FileCheck, SearchX, Trash2, Upload } from 'lucide-react'
import { finLoader } from '@/data/financeApi'
import { gstCfg } from '@/data/financeGst'
import { MInput, MSkeleton } from '@/mobile/ui'
import { openFile, submitSigned, useMyGst, type MyGstInvoice } from './gstApi'
import { useToast } from '@/ds/useToast'
import { gstStore, saveGst } from '@/data/financeGst'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MField,
  MFilePick,
  MPill,
  MScreen,
  MSection,
  MTextarea,
} from '@/mobile/ui'
import {
  finLabel,
  finTone,
  MCheck,
  MOBILE_TAG,
  monthText,
  rs,
  showDate,
  type AccountsData,
  type AccountsNav,
  type GstMonthItem,
} from './shared'
import { gstTone } from './Gst'
import { GstDocSheet, GstInvoiceSheet } from './GstSheets'

const ACCEPT = '.pdf,.png,.jpg,.jpeg'

function FileSlot({ name, title, onView, onClear }: { name: string; title: string; onView: () => void; onClear: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5">
      <FileCheck size={19} className="shrink-0 text-emerald-600" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-slate-900">{name}</span>
        <span className="text-[11px] text-emerald-700">{title}</span>
      </span>
      <button
        type="button"
        onClick={onView}
        aria-label={`View ${title}`}
        className="grid h-10 w-10 place-items-center rounded-lg text-[#1453ca] active:bg-emerald-100"
      >
        <Eye size={18} />
      </button>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Remove ${title}`}
        className="grid h-10 w-10 place-items-center rounded-lg text-rose-600 active:bg-emerald-100"
      >
        <Trash2 size={17} />
      </button>
    </div>
  )
}

export default function GstMonth({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  if (d.apiFin && nav.id) return <ApiFiling key={nav.id} id={nav.id} nav={nav} />
  const rec = d.gstRecords.find((r) => r.id === nav.id)
  if (!rec)
    return (
      <MScreen>
        <MEmpty
          icon={SearchX}
          title="Invoice not found"
          text="It may have been removed. Go back to the GST list."
          action={
            <MButton variant="secondary" onClick={nav.close}>
              Back to GST
            </MButton>
          }
        />
      </MScreen>
    )
  return <Filing key={rec.id} rec={rec} d={d} nav={nav} />
}

function Filing({ rec, d, nav }: { rec: GstMonthItem; d: AccountsData; nav: AccountsNav }) {
  const toast = useToast()
  const [signed, setSigned] = useState<string | null>(rec.signedInvoiceFile || null)
  const [gstr2b, setGstr2b] = useState<string | null>(rec.gstr2bScreenshot || null)
  const [docs, setDocs] = useState<string[]>(rec.supportingDocs ? [...rec.supportingDocs] : [])
  const [declared, setDeclared] = useState(Boolean(rec.signedInvoiceFile))
  const [remarks, setRemarks] = useState(rec.remarks || '')
  const [preview, setPreview] = useState(false)
  const [doc, setDoc] = useState<{ title: string; filename: string } | null>(null)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const header = d.gstMine[0]
  const billedTo = header?.franchiseeName || d.holderName

  const check = () => {
    if (!signed) return (setError('Please upload the physically signed and stamped GST invoice.'), false)
    if (!gstr2b) return (setError('Please attach your GSTR-2B portal screenshot showing Dexter India ITC.'), false)
    if (!declared) return (setError('Please confirm the proprietor signature and GSTR-2B declaration checkbox.'), false)
    setError('')
    return true
  }
  const submit = () => {
    const g = gstStore.get().find((x) => x.id === rec.id)
    setConfirm(false)
    if (!g || !signed || !gstr2b) return
    const clean = (v: string) => v.replace(/[|,=]/g, ' ')
    saveGst({
      ...g,
      invoiceStatus: 'Pending at Team',
      remark: `${MOBILE_TAG} signed=${clean(signed)}|gstr2b=${clean(gstr2b)}|docs=${docs.map(clean).join(',')}|note=${clean(remarks)}`,
    })
    toast.success(
      'GST filing sent',
      `Signed invoice, GSTR-2B and ${docs.length} supporting file(s) for ${g.month} — Finance will verify for ITC.`,
    )
    nav.close()
  }

  return (
    <MScreen>
      <MCard className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900">{rec.month}</h2>
            <p className="font-mono text-[12px] text-slate-500">Invoice {rec.invoiceNo}</p>
          </div>
          <MPill tone={gstTone(rec.status)}>{rec.status}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'Billed franchisee', value: billedTo },
            { label: 'Invoice date', value: rec.invoiceDate },
            { label: 'Basic amount', value: rs(rec.basicAmount, true) },
            { label: 'GST (CGST + SGST 18%)', value: rs(rec.cgst + rec.sgst, true) },
            { label: 'Total invoice', value: <span className="text-[#1453ca]">{rs(rec.totalAmount, true)}</span> },
            { label: 'Filing due', value: <span className="text-rose-600">{rec.dueDate}</span> },
          ]}
        />
      </MCard>

      {rec.status === 'Pending at Team' ? (
        <MBanner tone="info" title="Under verification">
          Sent{rec.submissionDate ? ` on ${rec.submissionDate}` : ''}. Finance is checking it.
        </MBanner>
      ) : null}
      {rec.status === 'Approved' || rec.status === 'Reconciled' ? (
        <MBanner tone="success" title="Verified & ITC mapped">
          Nothing more to do for this month.
        </MBanner>
      ) : null}

      <MSection title="1 · Get the Dexter invoice">
        <div className="grid grid-cols-2 gap-2">
          <MButton variant="soft" icon={Download} onClick={() => setPreview(true)}>
            Download
          </MButton>
          <MButton variant="secondary" icon={Eye} onClick={() => setPreview(true)}>
            Preview
          </MButton>
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-slate-500">Print it, sign it and put your franchise stamp on it.</p>
      </MSection>

      <MSection title="2 · Signed & stamped invoice *">
        {signed ? (
          <FileSlot
            name={signed}
            title="Signed & stamped copy"
            onView={() => setDoc({ title: 'Signed & stamped GST invoice', filename: signed })}
            onClear={() => setSigned(null)}
          />
        ) : (
          <MFilePick
            accept={ACCEPT}
            hint="PDF, JPG, PNG allowed (Max 5MB)"
            label="Tap to Upload Signed & Stamped Invoice"
            onPick={(f) => setSigned(f.name)}
          />
        )}
      </MSection>

      <MSection title="3 · Supporting documents">
        <div className="space-y-2">
          <MField label="GSTR-2B screenshot / ITC proof" required>
            {gstr2b ? (
              <FileSlot
                name={gstr2b}
                title="GSTR-2B screenshot"
                onView={() => setDoc({ title: 'GSTR-2B portal screenshot', filename: gstr2b })}
                onClear={() => setGstr2b(null)}
              />
            ) : (
              <MFilePick
                accept={ACCEPT}
                hint="Screenshot from the GST portal"
                label="Upload GSTR-2B screenshot"
                onPick={(f) => setGstr2b(f.name)}
              />
            )}
          </MField>
          <MField label={`More documents (${docs.length}/2)`} hint="Challan, CA certificate or bank proof">
            <div className="space-y-2">
              {docs.map((f, i) => (
                <FileSlot
                  key={`${f}-${i}`}
                  name={f}
                  title={`Supporting doc ${i + 1}`}
                  onView={() => setDoc({ title: `Supporting doc ${i + 1}`, filename: f })}
                  onClear={() => setDocs(docs.filter((_, j) => j !== i))}
                />
              ))}
              {docs.length < 2 ? (
                <MFilePick
                  accept={ACCEPT}
                  hint="Optional"
                  label="Attach Additional Supporting Document"
                  onPick={(f) => setDocs([...docs, f.name])}
                />
              ) : null}
            </div>
          </MField>
        </div>
      </MSection>

      <MSection title="4 · Declaration">
        <div className="space-y-3">
          <MField label="Franchise Remarks / Tax Filing Notes (Optional)" htmlFor="gst-rem">
            <MTextarea
              id="gst-rem"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              placeholder="e.g. GSTR-3B filed on 18th, ITC in Table 4(A)(5)"
            />
          </MField>
          <MCheck checked={declared} onChange={setDeclared}>
            I declare that the uploaded GST invoice is physically signed and stamped with the proprietor seal, and Dexter India ITC is
            verified in GSTR-2B.
          </MCheck>
        </div>
      </MSection>

      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <MActionBar>
        <MButton block icon={Upload} onClick={() => check() && setConfirm(true)}>
          Submit for verification
        </MButton>
      </MActionBar>

      <MConfirm
        open={confirm}
        title="Send GST filing to Finance?"
        text={`${rec.month}: signed invoice, GSTR-2B and ${docs.length} more file(s).`}
        confirmLabel="Send"
        onConfirm={submit}
        onClose={() => setConfirm(false)}
      />
      <GstInvoiceSheet inv={preview ? rec : null} billedTo={billedTo} gstin={header?.gstNumber || '—'} onClose={() => setPreview(false)} />
      <GstDocSheet doc={doc} onClose={() => setDoc(null)} />
    </MScreen>
  )
}

// ── API mode: the ERP invoice ────────────────────────────────────────────
const money = (p?: number) => rs((p ?? 0) / 100, true)
const SERIAL_RE = /^[A-Za-z0-9/-]{1,16}$/
/** The record's stage: the GST Invoice Status names of the admin register, and Rejected. */
const stageOf = (r: MyGstInvoice): { label: string; tone: 'rose' | 'amber' | 'slate' | 'emerald' } =>
  r.status === 'Rejected'
    ? { label: 'Rejected', tone: 'rose' }
    : r.awaitingSigned
      ? { label: 'Pending at Franchise', tone: 'rose' }
      : r.data.invoiceStatus === 'Reconciled'
        ? { label: 'Reconciled', tone: 'emerald' }
        : { label: finLabel(r.status), tone: finTone(finLabel(r.status)) }

function ApiFiling({ id, nav }: { id: string; nav: AccountsNav }) {
  const toast = useToast()
  const inv = useMyGst<MyGstInvoice>(`/my/gst/invoices/${encodeURIComponent(id)}`)
  const [file, setFile] = useState<File | null>(null)
  const [serial, setSerial] = useState<string | null>(null)
  const [declared, setDeclared] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const r = inv.data
  if (!r)
    return (
      <MScreen>
        {inv.error ? (
          <MEmpty
            icon={SearchX}
            title="Invoice not found"
            text={inv.error}
            action={
              <MButton variant="secondary" onClick={nav.close}>
                Back to GST
              </MButton>
            }
          />
        ) : (
          <MSkeleton rows={4} />
        )}
      </MScreen>
    )
  const d = r.data
  const st = stageOf(r)
  const billing = serial ?? (d.invoiceNumber || d.billingSerial || '')
  const deductions = [
    ['TDS', d.tds],
    ['Cash shortage deduction', d.cashShortageDeduction],
    ['Dispute deduction', d.disputeDeduction],
    ['Chargeback deduction', d.chargebackDeduction],
    ['GST related deduction', d.gstRelatedDeduction],
  ].filter(([, v]) => v) as [string, number][]
  const download = (fileId?: string) => fileId && openFile(fileId).catch((e) => toast.error('Download failed', (e as Error).message))
  const check = () => {
    if (!file) return (setError('Upload the signed and stamped invoice PDF.'), false)
    if (!/\.pdf$/i.test(file.name)) return (setError('The signed copy must be a PDF.'), false)
    if (!SERIAL_RE.test(billing)) return (setError('Billing serial: letters, digits, / and - only, up to 16 characters.'), false)
    if (!declared) return (setError('Confirm that the invoice is signed and stamped.'), false)
    setError('')
    return true
  }
  const send = async () => {
    setConfirm(false)
    if (!file) return
    setBusy(true)
    try {
      await submitSigned(r.recordId, file, billing !== d.invoiceNumber ? billing : undefined)
      toast.success('Signed invoice sent', `${r.recordId} is now with Dexter Finance for verification.`)
      void finLoader(gstCfg).reload()
      await inv.reload()
      setFile(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <MScreen>
      <MCard className="space-y-4 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold text-slate-900">
              {monthText(d.month)} · {r.atmId}
            </h2>
            <p className="font-mono text-[12px] text-slate-500">System invoice {r.recordId}</p>
          </div>
          <MPill tone={st.tone}>{st.label}</MPill>
        </div>
        <MFacts
          items={[
            { label: 'Billing serial', value: d.invoiceNumber || d.billingSerial || '—' },
            { label: 'Invoice date', value: showDate(d.invoiceDate) },
            { label: 'Financial year', value: d.fYear },
            { label: 'Franchise GSTIN', value: <span className="font-mono">{d.gstNumber || '—'}</span> },
            { label: 'Basic (taxable) amount', value: money(d.basicAmount) },
            { label: 'GST rate (%)', value: d.gstRatePct != null ? `${d.gstRatePct}%` : '—' },
            ...(d.igst || d.interState
              ? [{ label: 'IGST', value: money(d.igst) }]
              : [
                  { label: 'CGST', value: money(d.cgst) },
                  { label: 'SGST', value: money(d.sgst) },
                ]),
            { label: 'Round Off (₹)', value: `${d.roundOff < 0 ? '−' : ''}${money(Math.abs(d.roundOff ?? 0))}` },
            { label: 'Gross Invoice Total (₹)', value: <span className="text-[#1453ca]">{money(d.invoiceAmount)}</span> },
            ...deductions.map(([label, v]) => ({ label, value: `− ${money(v)}` })),
            deductions.length > 1 && {
              label: 'Total deductions',
              value: `− ${money(d.totalDeductions ?? deductions.reduce((a, [, v]) => a + v, 0))}`,
            },
            { label: 'Net Payable / Reconciled (₹)', value: money(d.netAmount) },
            !!d.dispatchDate && { label: 'Dispatch Date', value: showDate(d.dispatchDate) },
            !!d.podNumber && { label: 'POD Number', value: d.podNumber },
            !!d.dispatchedBy && { label: 'Dispatched By', value: d.dispatchedBy },
          ]}
        />
        {r.irn ? <MFacts cols={1} items={[{ label: 'IRN', value: <span className="font-mono break-all">{r.irn}</span> }]} /> : null}
        {d.remark ? <MFacts cols={1} items={[{ label: 'Remarks / Compliance Notes', value: d.remark }]} /> : null}
      </MCard>

      {r.status === 'Rejected' ? (
        <MBanner tone="error" title="Rejected by Dexter">
          {r.rejectReason || 'Correct it and upload the signed copy again.'}
        </MBanner>
      ) : null}
      {r.status === 'Submitted' || r.status === 'Verified' ? (
        <MBanner tone="info" title="Under verification">
          {r.status === 'Submitted' ? 'Finance is checking your signed copy.' : 'Finance verified it — waiting for Admin approval.'}
        </MBanner>
      ) : null}
      {r.status === 'Approved' ? (
        <MBanner tone="success" title={`Payment: ${r.pay.status}`}>
          Paid {money(r.pay.paid)} of {money(r.pay.net)}
          {r.pay.outstanding ? ` · outstanding ${money(r.pay.outstanding)}` : ''}. E-mail: {r.emailStatus}.
        </MBanner>
      ) : null}

      <MSection title="1 · Get the Dexter invoice">
        <div className="grid grid-cols-2 gap-2">
          <MButton variant="soft" icon={Download} disabled={!r.original} onClick={() => download(r.original?.fileId)}>
            Original PDF
          </MButton>
          <MButton variant="secondary" icon={Eye} disabled={!r.signed} onClick={() => download(r.signed?.fileId)}>
            Signed copy
          </MButton>
        </div>
        <p className="mt-1.5 px-1 text-[12px] text-slate-500">
          {r.original ? 'Print it, sign it and put your franchise stamp on it.' : 'No system PDF for this invoice (raised manually).'}
        </p>
      </MSection>

      {r.awaitingSigned ? (
        <>
          <MSection title="2 · Billing serial">
            <MField
              label="Billing serial on your bill"
              hint="Pre-filled with the default serial; change it if your bill carries your own serial."
              htmlFor="gst-serial"
              required
            >
              <MInput id="gst-serial" value={billing} maxLength={16} onChange={(e) => setSerial(e.target.value.toUpperCase())} />
            </MField>
          </MSection>
          <MSection title="3 · Signed & stamped invoice *">
            {file ? (
              <FileSlot
                name={file.name}
                title="Signed & stamped copy"
                onView={() => window.open(URL.createObjectURL(file), '_blank', 'noopener')}
                onClear={() => setFile(null)}
              />
            ) : (
              <MFilePick accept=".pdf" hint="PDF, up to 5 MB" label="Tap to Upload Signed & Stamped Invoice" onPick={setFile} />
            )}
            <div className="mt-2">
              <MCheck checked={declared} onChange={setDeclared}>
                I declare that the uploaded GST invoice is physically signed and stamped with the proprietor seal.
              </MCheck>
            </div>
          </MSection>
          {error ? <MBanner tone="error">{error}</MBanner> : null}
          <MActionBar>
            <MButton block icon={Upload} loading={busy} onClick={() => check() && setConfirm(true)}>
              Submit for verification
            </MButton>
          </MActionBar>
          <MConfirm
            open={confirm}
            busy={busy}
            title="Send the signed invoice to Finance?"
            text={`${r.recordId} · billing serial ${billing}`}
            confirmLabel="Send"
            onConfirm={() => void send()}
            onClose={() => setConfirm(false)}
          />
        </>
      ) : null}

      {r.payments.length ? (
        <MSection title="Payments">
          <MFacts cols={1} items={r.payments.map((p) => ({ label: `${showDate(p.date)} · UTR ${p.utr}`, value: money(p.amount) }))} />
        </MSection>
      ) : null}
    </MScreen>
  )
}
