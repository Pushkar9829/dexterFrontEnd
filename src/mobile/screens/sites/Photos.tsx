// Photos of one checklist item: thumbnails with review colour, rejected photos with their reason and a replace
// button, and the GPS camera / gallery buttons (v1 behaviour).
import { Camera, Image as ImageIcon, RefreshCw } from 'lucide-react'
import { activePhotos, type InstallPhoto, type InstallRecord, type PhotoStage } from '@/data/siteInstallation'
import { MButton, cx } from '@/mobile/ui'

const dot = (p: InstallPhoto) => (p.review === 'Accepted' ? 'bg-emerald-500' : p.review === 'Rejected' ? 'bg-rose-500' : 'bg-amber-400')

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
              <img
                src={p.dataUrl}
                alt={p.name}
                className={cx(
                  'h-16 w-20 rounded-xl border object-cover',
                  p.review === 'Rejected' ? 'border-rose-400 opacity-70' : 'border-slate-200',
                )}
              />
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
            <span className="font-semibold">Photo rejected:</span> {p.rejectReason}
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
