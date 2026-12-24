// Franchise GST invoices on the server (/my/gst/*): the ERP-generated monthly invoice, its ORIGINAL PDF, the
// signed-copy upload against that invoice (billing serial included) and the read-only payment state.
import { useCallback, useEffect, useState } from 'react'
import { api, apiEnabled, get, post, uploadFile } from '@/lib/api'

export type MyGstInvoice = {
  recordId: string
  status: 'Draft' | 'Submitted' | 'Verified' | 'Approved' | 'Rejected'
  atmId?: string
  siteId?: string
  version: number
  rejectReason?: string
  data: Record<string, any>
  original: { fileId: string; name: string; version: number } | null
  signed: {
    fileId: string
    name: string
    at: string
    billingSerial?: string
    gstr2b?: { fileId: string; name: string }
    supporting?: { fileId: string; name: string }[]
    remarks?: string
  } | null
  emailStatus: string
  irn?: string
  source: string
  pay: { net: number; paid: number; outstanding: number; status: 'Unpaid' | 'Partially paid' | 'Paid'; reconciled: boolean }
  payments: { paymentId: string; amount: number; date: string; utr: string }[]
  awaitingSigned: boolean
  history?: { at: string; action: string; note?: string }[]
}

export function useMyGst<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const load = useCallback(async () => {
    if (!path || !apiEnabled) return
    setLoading(true)
    try {
      setData(await get<T>(path))
      setError('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [path])
  useEffect(() => void load(), [load])
  return { data, error, loading, reload: load }
}

/** Open a stored file (authorised download) in a new tab. */
export async function openFile(fileId: string) {
  const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
  if (!res.ok) throw new Error('The file could not be downloaded')
  const url = URL.createObjectURL(await res.blob())
  window.open(url, '_blank', 'noopener')
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Upload the signed + stamped PDF and attach it to the ERP invoice (→ Finance verification queue). */
export async function submitSigned(
  recordId: string,
  file: File,
  billingSerial?: string,
  extras?: { gstr2bFileId?: string; supportingFileIds?: string[]; remarks?: string },
) {
  const up = await uploadFile(file, { purpose: 'gst-invoice-signed', entity: 'FinanceRecord', ref: recordId })
  return post<MyGstInvoice>(`/my/gst/invoices/${encodeURIComponent(recordId)}/signed`, {
    fileId: up.fileId,
    ...(billingSerial?.trim() ? { invoiceNumber: billingSerial.trim() } : {}),
    ...extras,
  })
}
