// Photos of one checklist item: thumbnails with review colour, rejected photos with their reason and a replace
// button, and the GPS camera / gallery buttons (v1 behaviour).
import { useEffect, useState } from 'react'
import { Camera, Image as ImageIcon, RefreshCw } from 'lucide-react'
import { api, apiEnabled } from '@/lib/api'
import { activePhotos, type InstallPhoto, type InstallRecord, type PhotoStage } from '@/data/siteInstallation'
import { MButton, cx } from '@/mobile/ui'

const dot = (p: InstallPhoto) => (p.review === 'Accepted' ? 'bg-emerald-500' : p.review === 'Rejected' ? 'bg-rose-500' : 'bg-amber-400')

// Stored photos, loaded once per session (same as the admin photo strip). In live mode the generated picture that
// stands in for a photo is never shown: a neutral box appears until the real file is loaded.
const loaded = new Map<string, Promise<string | null>>()
function loadPhoto(fileId: string) {
  let job = loaded.get(fileId)
  if (!job) {
    job = api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
      .then(async (res) => (res.ok ? URL.createObjectURL(await res.blob()) : null))
      .catch(() => null)
      .then((url) => {
        if (!url) loaded.delete(fileId) // try again the next time the photo is shown
        return url
      })
    loaded.set(fileId, job)
  }
  return job
}
const isGenerated = (url: string) => url.startsWith('data:image/svg+xml')

function Thumb({ p }: { p: InstallPhoto }) {
  const local = apiEnabled && isGenerated(p.dataUrl) ? '' : p.dataUrl
  const fileId = apiEnabled ? p.fileId : undefined
  const [stored, setStored] = useState<{ fileId: string; url: string | null } | null>(null)
  useEffect(() => {
    if (!fileId) return
    let live = true
    void loadPhoto(fileId).then((url) => live && setStored({ fileId, url }))
    return () => {
      live = false
    }
  }, [fileId])
  const mine = stored && stored.fileId === fileId ? stored : null
  const src = mine?.url || local
  const cls = cx('h-16 w-20 rounded-xl border', p.review === 'Rejected' ? 'border-rose-400 opacity-70' : 'border-slate-200')
  if (src) return <img src={src} alt={p.name} className={cx(cls, 'object-cover')} />
  return (
    <span
      role="img"
      aria-label={p.name}
      className={cx(cls, 'flex flex-col items-center justify-center gap-0.5 bg-slate-100 text-[9.5px] text-slate-500')}
    >
      <ImageIcon size={16} />
      {fileId && !mine ? 'Loading…' : 'No preview'}
    </span>
  )
}

export function Photos({
  r,
  stage,
  itemKey,
  editable,
  onGps,
  onGallery,
}: {
  r: InstallRecord
  stage: PhotoStage
  itemKey: string
  editable: boolean
  onGps: (replacesId?: string) => void
  onGallery: (replacesId?: string) => void
}) {
  const photos = activePhotos(r, stage, itemKey)
  return (
    <div className="space-y-2">
      {photos.length ? (
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <span key={p.id} className="relative">
              <Thumb p={p} />
              <span
                className={cx('absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full border-2 border-white', dot(p))}
                aria-label={p.review}
              />
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[12px] text-slate-400">No photos yet</p>
      )}
      {photos
        .filter((p) => p.review === 'Rejected')
        .map((p) => (
          <div key={p.id} className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] text-rose-800">
            <span className="font-semibold">Photo rejected:</span> {p.rejectReason || 'take a new photo'}
            {editable ? (
              <span className="mt-2 grid grid-cols-2 gap-2">
                <MButton size="md" variant="danger-soft" icon={RefreshCw} onClick={() => onGps(p.id)}>
                  Retake
                </MButton>
                <MButton size="md" variant="danger-soft" icon={ImageIcon} onClick={() => onGallery(p.id)}>
                  From gallery
                </MButton>
              </span>
            ) : null}
          </div>
        ))}
      {editable ? (
        <div className="grid grid-cols-2 gap-2">
          <MButton size="md" icon={Camera} onClick={() => onGps()}>
            GPS camera
          </MButton>
          <MButton size="md" variant="soft" icon={ImageIcon} onClick={() => onGallery()}>
            Gallery
          </MButton>
        </div>
      ) : null}
    </div>
  )
}
