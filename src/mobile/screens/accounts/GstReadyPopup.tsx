// "Your monthly GST invoice is ready" popup (Finance spec §5.5): shown once per app session when the ERP has
// generated invoices that wait for the franchise's signed copy (/my/gst/pending). The push / in-app alert is sent by
// the server when the invoice is generated.
import { useState } from 'react'
import { FileSignature } from 'lucide-react'
import { MButton, MList, MRow, MSheet } from '@/mobile/ui'
import { rs, type AccountsData, type AccountsNav } from './shared'
import { useMyGst, type MyGstInvoice } from './gstApi'

const KEY = 'dexter.gst.readyPopupSeen'
const monthLabel = (m?: string) =>
  m && /^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : (m ?? '')

export default function GstReadyPopup({ d, nav }: { d: AccountsData; nav: AccountsNav }) {
  const pending = useMyGst<{ count: number; items: MyGstInvoice[] }>(d.apiFin ? '/my/gst/pending' : null)
  const items = pending.data?.items ?? []
  const sig = items.map((i) => `${i.recordId}:${i.version}:${i.status}`).join(',')
  const [closed, setClosed] = useState(() => sessionStorage.getItem(KEY) ?? '')
  const close = () => {
    sessionStorage.setItem(KEY, sig)
    setClosed(sig)
  }
  if (!items.length || closed === sig) return null
  return (
    <MSheet
      open
      title={items.length === 1 ? 'Your GST invoice is ready' : `${items.length} GST invoices are ready`}
      subtitle="Download it, sign and stamp it, enter your billing serial and upload the signed copy."
      onClose={close}
      footer={
        <MButton block icon={FileSignature} onClick={() => (close(), nav.open('gst-month', items[0]!.recordId))}>
          Open {items.length === 1 ? 'the invoice' : 'the first invoice'}
        </MButton>
      }
    >
      <MList>
        {items.map((i) => (
          <MRow
            key={i.recordId}
            icon={FileSignature}
            tone={i.status === 'Rejected' ? 'rose' : 'amber'}
            title={`${monthLabel(i.data.month)} · ${i.atmId ?? ''}`}
            subtitle={
              i.status === 'Rejected'
                ? `Returned: ${i.rejectReason ?? 'see the invoice'}`
                : `Invoice ${i.recordId} · serial ${i.data.billingSerial ?? i.data.invoiceNumber ?? '—'}`
            }
            right={<span className="text-[13px] font-bold tabular-nums text-slate-900">{rs((i.data.invoiceAmount ?? 0) / 100)}</span>}
            onClick={() => (close(), nav.open('gst-month', i.recordId))}
          />
        ))}
      </MList>
    </MSheet>
  )
}
