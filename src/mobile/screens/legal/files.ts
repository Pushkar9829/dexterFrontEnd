// Files on the Legal screens: the same type / size rule as the admin forms, and opening a stored file to view it.
import { apiEnabled } from '@/lib/api'
import { useToast } from '@/ds/useToast'
import { openFile } from '../accounts/gstApi'

export const MAX_MB = 10
export const ACCEPT = '.pdf,.jpg,.jpeg,.png'
export const FILE_HINT = `PDF, JPG or PNG, up to ${MAX_MB} MB`
const OK_TYPES = ['application/pdf', 'image/jpeg', 'image/png']

/** Same check as the admin legal forms (modules/legal/shared fileProblem). */
export function fileProblem(f: File) {
  if (f.size > MAX_MB * 1024 * 1024) return `${f.name} is larger than ${MAX_MB} MB`
  if (!OK_TYPES.includes(f.type) && !/\.(pdf|jpe?g|png)$/i.test(f.name)) return `${f.name} is not a PDF, JPG or PNG file`
  return null
}

/** Opens the stored file. Says so when the record has no file (demo mode has no file server). */
export function useViewFile() {
  const toast = useToast()
  return (file?: { fileId?: string; name?: string } | null) => {
    if (apiEnabled && file?.fileId) {
      void openFile(file.fileId).catch((e: Error) => toast.error('Could not open the file', e.message))
      return
    }
    if (apiEnabled) toast.info('No file is stored for this record', 'Ask the Legal team to add it.')
    else toast.info(file?.name ?? 'No file on record', 'Demo mode has no file server.')
  }
}
