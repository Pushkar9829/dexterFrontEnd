// Stored files of the Legal and Download screens: open one, and read its real size / type / upload date
// (GET /files/:id) where the record itself does not carry them.
import { useEffect, useState } from 'react'
import { get } from '@/lib/api'
import { errMsg } from '@/data/opsApi'
import { openFile } from '@/mobile/screens/accounts/gstApi'

export type FileInfo = { size: number; mimeType: string; createdAt?: string }

/** Opens the stored file. False (with a message) when the record has no file or the server refuses it. */
export async function openStored(fileId?: string): Promise<boolean> {
  if (!fileId) {
    alert('No file is stored for this record.')
    return false
  }
  try {
    await openFile(fileId)
    return true
  } catch (e) {
    alert(errMsg(e))
    return false
  }
}

const cache = new Map<string, FileInfo>()
/** Real size / type / upload date by file id. An id that is not loaded yet (or refused) is simply missing. */
export function useFileInfo(ids: (string | undefined)[]): Map<string, FileInfo> {
  const [info, setInfo] = useState(() => new Map(cache))
  const key = [...new Set(ids.filter(Boolean))].join(',')
  useEffect(() => {
    let live = true
    void (async () => {
      for (const id of key.split(',').filter((x) => x && !cache.has(x))) {
        if (!live) return
        const f = await get<FileInfo>(`/files/${encodeURIComponent(id)}`).catch(() => null)
        if (f) cache.set(id, f)
        if (live) setInfo(new Map(cache))
      }
    })()
    return () => {
      live = false
    }
  }, [key])
  return info
}

/** dd/mm/yyyy (legal registers) → yyyy-mm-dd; other strings pass through. */
export const slashToIso = (s?: string) => (s && /^\d{2}\/\d{2}\/\d{4}$/.test(s) ? s.split('/').reverse().join('-') : (s ?? ''))
