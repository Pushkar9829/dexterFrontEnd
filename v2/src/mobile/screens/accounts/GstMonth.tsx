// One GST month: invoice summary, then the filing steps of v1 — get the invoice, upload the signed copy,
// GSTR-2B proof + up to 2 more files, remarks and declaration. Demo mode saves via saveGst ("Pending at Team");
// API mode explains that the invoice is already with Finance (the server has no franchise update), as v1 does.
import { useState } from 'react'
import { Download, Eye, FileCheck, SearchX, Trash2, Upload } from 'lucide-react'
import { useToast } from '~/ds/useToast'
import { gstStore, saveGst } from '@/data/financeGst'
import { MActionBar, MBanner, MButton, MCard, MConfirm, MEmpty, MFacts, MField, MFilePick, MPill, MScreen, MSection, MTextarea } from '../../ui'
import { MCheck, MOBILE_TAG, rs, type AccountsData, type AccountsNav, type GstMonthItem } from './shared'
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
      <button type="button" onClick={onView} aria-label={`View ${title}`} className="grid h-10 w-10 place-items-center rounded-lg text-[#1e3f95] active:bg-emerald-100">
        <Eye size={18} />
      </button>
      <button type="button" onClick={onClear} aria-label={`Remove ${title}`} className="grid h-10 w-10 place-items-center rounded-lg text-rose-600 active:bg-emerald-100">
        <Trash2 size={17} />
      </button>
    </div>
  )
}

export default function GstMonth({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const rec = d.gstRecords.find((r) => r.id === nav.id)
  if (!rec)
    return (
      <MScreen>
        <MEmpty icon={SearchX} title="Invoice not found" text="It may have been removed. Go back to the GST list." action={<MButton variant="secondary" onClick={nav.close}>Back to GST</MButton>} />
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
    if (!signed) return setError('Please upload the physically signed and stamped GST invoice.'), false
    if (!gstr2b) return setError('Please attach your GSTR-2B portal screenshot showing Dexter India ITC.'), false
    if (!declared) return setError('Please confirm the proprietor signature and GSTR-2B declaration checkbox.'), false
    setError('')
    return true
  }
  const submit = () => {
    const g = gstStore.get().find((x) => x.id === rec.id)
    setConfirm(false)
    if (!g || !signed || !gstr2b) return
    if (d.apiFin) {
      // The server register has no franchise update of an existing invoice — new invoices go through "Raise a GST invoice".
      setError(`${g.month}: this invoice is already with Dexter Finance (status: ${g.invoiceStatus}). To submit a new invoice use “Raise a GST invoice” on the GST screen.`)
      return
    }
    const clean = (v: string) => v.replace(/[|,=]/g, ' ')
    saveGst({ ...g, invoiceStatus: 'Pending at Team', remark: `${MOBILE_TAG} signed=${clean(signed)}|gstr2b=${clean(gstr2b)}|docs=${docs.map(clean).join(',')}|note=${clean(remarks)}` })
    toast.success('GST filing sent', `Signed invoice, GSTR-2B and ${docs.length} supporting file(s) for ${g.month} — Finance will verify for ITC.`)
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
            { label: 'Total invoice', value: <span className="text-[#1e3f95]">{rs(rec.totalAmount, true)}</span> },
            { label: 'Filing due', value: <span className="text-rose-600">{rec.dueDate}</span> },
          ]}
        />
      </MCard>

      {rec.status === 'Submitted' ? <MBanner tone="info" title="Under verification">Sent{rec.submissionDate ? ` on ${rec.submissionDate}` : ''}. Finance is checking it.</MBanner> : null}
      {rec.status === 'Verified & Approved' ? <MBanner tone="success" title="Verified & ITC mapped">Nothing more to do for this month.</MBanner> : null}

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
          <FileSlot name={signed} title="Signed & stamped copy" onView={() => setDoc({ title: 'Signed & stamped GST invoice', filename: signed })} onClear={() => setSigned(null)} />
        ) : (
          <MFilePick accept={ACCEPT} hint="PDF, JPG or PNG, up to 5 MB" label="Upload the signed invoice" onPick={(f) => setSigned(f.name)} />
        )}
      </MSection>

      <MSection title="3 · Supporting documents">
        <div className="space-y-2">
          <MField label="GSTR-2B screenshot / ITC proof" required>
            {gstr2b ? (
              <FileSlot name={gstr2b} title="GSTR-2B screenshot" onView={() => setDoc({ title: 'GSTR-2B portal screenshot', filename: gstr2b })} onClear={() => setGstr2b(null)} />
            ) : (
              <MFilePick accept={ACCEPT} hint="Screenshot from the GST portal" label="Upload GSTR-2B screenshot" onPick={(f) => setGstr2b(f.name)} />
            )}
          </MField>
          <MField label={`More documents (${docs.length}/2)`} hint="Challan, CA certificate or bank proof">
            <div className="space-y-2">
              {docs.map((f, i) => (
                <FileSlot key={`${f}-${i}`} name={f} title={`Supporting doc ${i + 1}`} onView={() => setDoc({ title: `Supporting doc ${i + 1}`, filename: f })} onClear={() => setDocs(docs.filter((_, j) => j !== i))} />
              ))}
              {docs.length < 2 ? <MFilePick accept={ACCEPT} hint="Optional" label="Add a supporting document" onPick={(f) => setDocs([...docs, f.name])} /> : null}
            </div>
          </MField>
        </div>
      </MSection>

      <MSection title="4 · Declaration">
        <div className="space-y-3">
          <MField label="Remarks / tax filing notes (optional)" htmlFor="gst-rem">
            <MTextarea id="gst-rem" value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={2} placeholder="e.g. GSTR-3B filed on 18th, ITC in Table 4(A)(5)" />
          </MField>
          <MCheck checked={declared} onChange={setDeclared}>
            I declare that the uploaded GST invoice is physically signed and stamped with the proprietor seal, and Dexter India ITC is verified in GSTR-2B.
          </MCheck>
        </div>
      </MSection>

      {error ? <MBanner tone="error">{error}</MBanner> : null}
      <MActionBar>
        <MButton block icon={Upload} onClick={() => check() && setConfirm(true)}>
          Submit for verification
        </MButton>
      </MActionBar>

      <MConfirm open={confirm} title="Send GST filing to Finance?" text={`${rec.month}: signed invoice, GSTR-2B and ${docs.length} more file(s).`} confirmLabel="Send" onConfirm={submit} onClose={() => setConfirm(false)} />
      <GstInvoiceSheet inv={preview ? rec : null} billedTo={billedTo} gstin={header?.gstNumber || '—'} onClose={() => setPreview(false)} />
      <GstDocSheet doc={doc} onClose={() => setDoc(null)} />
    </MScreen>
  )
}
