// Accounts screen of the franchise app: small helpers between Sumit's screen shapes and the server records.
import type { MyGstInvoice } from '@/mobile/screens/accounts/gstApi'
import { uploadMyFinanceFile } from '@/data/myFinanceApi'
import { fmtDay, fmtMonth } from '@/lib/format'

/** A file on the screen: just picked on the phone (`file`) or already stored on the server (`fileId`). */
export interface AttachedFile {
  name: string
  file?: File
  fileId?: string
}

export interface GstMonthItem {
  id: string
  month: string
  fYear: string
  invoiceNo: string
  invoiceDate: string
  franchiseeName: string
  gstNumber: string
  basicAmount: number
  cgst: number
  sgst: number
  igst: number
  gstRatePct: number
  totalAmount: number
  dueDate: string
  status: 'Action Required' | 'Submitted' | 'Verified & Approved'
  rejectReason?: string
  originalFile?: AttachedFile
  signedInvoiceFile?: AttachedFile
  gstr2bScreenshot?: AttachedFile
  supportingDocs: AttachedFile[]
  remarks?: string
  submissionDate: string
}

/** GET /my/gst/invoices row (paise) → month tile (rupees). `withAtm`: several ATMs have an invoice for the same month. */
export function gstMonthOf(r: MyGstInvoice, withAtm: boolean, franchiseName: string): GstMonthItem {
  const d = r.data
  const rupees = (v: unknown) => (Number(v) || 0) / 100
  return {
    id: r.recordId,
    month: `${fmtMonth(d.month, true)}${withAtm && r.atmId ? ` · ${r.atmId}` : ''}`,
    fYear: d.fYear ?? '',
    invoiceNo: d.invoiceNumber || d.billingSerial || r.recordId,
    invoiceDate: fmtDay(d.invoiceDate),
    franchiseeName: d.franchiseeName || franchiseName,
    gstNumber: d.gstNumber || '—',
    basicAmount: rupees(d.basicAmount),
    cgst: rupees(d.cgst),
    sgst: rupees(d.sgst),
    igst: rupees(d.igst),
    gstRatePct: Number(d.gstRatePct) || 0,
    totalAmount: rupees(d.invoiceAmount),
    dueDate: '—', // the server keeps no filing due date
    status: r.awaitingSigned ? 'Action Required' : r.status === 'Approved' ? 'Verified & Approved' : 'Submitted',
    rejectReason: r.status === 'Rejected' ? r.rejectReason || 'please upload it again' : undefined,
    originalFile: r.original ? { name: r.original.name, fileId: r.original.fileId } : undefined,
    signedInvoiceFile: r.signed ? { name: r.signed.name, fileId: r.signed.fileId } : undefined,
    gstr2bScreenshot: r.signed?.gstr2b,
    supportingDocs: r.signed?.supporting ?? [],
    remarks: r.signed?.remarks,
    submissionDate: fmtDay(r.signed?.at),
  }
}

/** Save a file that was picked on this phone and is not on the server. */
export function saveLocalFile(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** The picked file really is a complete PDF: it starts with the PDF header and has the end marker. */
export async function isCompletePdf(file: File): Promise<boolean> {
  const head = await file.slice(0, 1024).text()
  const tail = await file.slice(Math.max(0, file.size - 2048)).text()
  return head.includes('%PDF-') && tail.includes('%%EOF')
}

const uploaded = new WeakMap<File, string>()
/** Upload a picked file; a second try after a refused form reuses the first upload. */
export async function uploadOnce(file: File, purpose: string): Promise<string> {
  const fileId = uploaded.get(file) ?? (await uploadMyFinanceFile(file, purpose))
  uploaded.set(file, fileId)
  return fileId
}
