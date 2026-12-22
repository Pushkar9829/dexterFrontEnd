// Supporting-document upload for the cash registers: API mode uploads to POST /files (the document id is the
// backend fileId); mock mode keeps a local document entry. Same behaviour as the current CashRecordUi.
import { newDoc, type CashDoc, type CashKind } from '@/data/cbr'
import { uploadCashDoc } from '@/data/cbrApi'
import { apiEnabled, toastError } from '@/data/opsApi'

export const MAX_DOC_BYTES = 5 * 1024 * 1024

export async function makeDoc(file: File, purpose: string, kind: CashKind, ref?: string): Promise<CashDoc | null> {
  if (file.size > MAX_DOC_BYTES) {
    toastError(new Error(`${file.name} is larger than 5 MB.`))
    return null
  }
  if (!apiEnabled) return newDoc(file.name, file.size)
  try {
    return await uploadCashDoc(file, purpose, kind === 'CBR' ? 'CbrRecord' : 'CashLoadingRecord', ref)
  } catch (e) {
    toastError(e, 'Upload failed')
    return null
  }
}
