// GST sheets: tax invoice preview (to print, sign and stamp) and the attached-document viewer.
import { Download, FileCheck } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { MBanner, MButton, MFacts, MPill, MSheet } from '@/mobile/ui'
import { rs, type GstMonthItem } from './shared'

export function GstInvoiceSheet({
  inv,
  billedTo,
  gstin,
  onClose,
}: {
  inv: GstMonthItem | null
  billedTo: string
  gstin: string
  onClose: () => void
}) {
  const toast = useToast()
  return (
    <MSheet
      open={!!inv}
      title="Tax invoice preview"
      subtitle={inv?.invoiceNo}
      onClose={onClose}
      footer={
        <>
          <MButton variant="secondary" block icon={Download} onClick={() => inv && toast.info(`Downloading invoice PDF: ${inv.invoiceNo}`)}>
            Download PDF
          </MButton>
          <MButton block onClick={onClose}>
            Close
          </MButton>
        </>
      }
    >
      {inv ? (
        <>
          <div className="rounded-2xl border border-slate-200 bg-white p-4">
            <div className="border-b border-slate-100 pb-2 text-center">
              <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Tax invoice</p>
              <p className="text-[14px] font-bold text-slate-900">DEXTER INDIA SERVICES PVT. LTD.</p>
              <p className="text-[11px] text-slate-500">GSTIN: 09AAECD8812K1Z4 · State: Uttar Pradesh (09)</p>
            </div>
            <div className="py-3">
              <MFacts
                items={[
                  { label: 'Billed to', value: billedTo },
                  { label: 'Franchise GSTIN', value: <span className="font-mono">{gstin}</span> },
                  { label: 'Invoice date', value: inv.invoiceDate },
                  { label: 'Invoice no.', value: inv.invoiceNo },
                ]}
              />
            </div>
            <dl className="space-y-1.5 border-t border-slate-100 pt-3 text-[13px]">
              {[
                [`ATM operations fee (${inv.month}) · SAC 998311`, inv.basicAmount],
                ['CGST @ 9%', inv.cgst],
                ['SGST @ 9%', inv.sgst],
              ].map(([l, v]) => (
                <div key={String(l)} className="flex justify-between gap-3">
                  <dt className="text-slate-600">{l}</dt>
                  <dd className="font-mono font-semibold text-slate-900">{rs(Number(v), true)}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-3 border-t border-slate-200 pt-1.5 font-bold">
                <dt className="text-slate-900">Total invoice value</dt>
                <dd className="font-mono text-[#1e3f95]">{rs(inv.totalAmount, true)}</dd>
              </div>
            </dl>
          </div>
          <MBanner tone="warning" title="Signature and franchise seal needed">
            Print this PDF, sign and stamp the bottom-right corner, then upload it back.
          </MBanner>
        </>
      ) : null}
    </MSheet>
  )
}

export function GstDocSheet({ doc, onClose }: { doc: { title: string; filename: string } | null; onClose: () => void }) {
  const toast = useToast()
  return (
    <MSheet
      open={!!doc}
      title={doc?.title ?? ''}
      subtitle={doc?.filename}
      onClose={onClose}
      footer={
        <>
          <MButton variant="secondary" block icon={Download} onClick={() => doc && toast.info(`Downloading ${doc.filename}…`)}>
            Download
          </MButton>
          <MButton block onClick={onClose}>
            Close
          </MButton>
        </>
      }
    >
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-6 text-center">
        <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <FileCheck size={24} />
        </span>
        <p className="text-[14px] font-semibold break-all text-slate-900">{doc?.filename}</p>
        <p className="text-[12px] text-slate-500">Attached for GST input tax credit reconciliation.</p>
        <MPill tone="emerald">Attached</MPill>
      </div>
    </MSheet>
  )
}
