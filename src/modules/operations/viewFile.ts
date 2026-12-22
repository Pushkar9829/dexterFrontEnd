// client 14.12.2026: WLA statements and TDS letters are view-only links (no download button) in the upload forms,
// the operations lists and the MIS & Reports tables. Opens the stored file in a new tab and logs the view.
import { useToast } from '@/ds/useToast'
import { openStored } from '@/modules/legal/shared'

export type ViewableDoc = { fileId?: string; name: string }

/** Returns `view(doc, log?)`: opens the stored file read-only; `log` records the view on the module's access log. */
export function useViewFile() {
  const toast = useToast()
  return (doc: ViewableDoc | undefined, log?: () => Promise<unknown>) => {
    if (!doc) return
    openStored(doc.fileId)
      .then((ok) => {
        if (!ok) return toast.info('No stored file', `${doc.name || 'This document'} was recorded without an uploaded file.`)
        if (log) void log().catch(() => undefined)
      })
      .catch((e) => toast.error('Could not open the file', e instanceof Error ? e.message : undefined))
  }
}

/** Newest upload first (version breaks a tie). */
export const newestFirst = <T extends { uploadedAt: string; version?: number }>(a: T, b: T) =>
  b.uploadedAt.localeCompare(a.uploadedAt) || (b.version ?? 0) - (a.version ?? 0)
