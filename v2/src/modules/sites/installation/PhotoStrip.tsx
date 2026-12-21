// v2 installation photo strip (replaces the current app's PhotoStrip from pages/projects/AtmAssetPhotoUpload).
// Same props and the same rules (multiple upload, replace keeps the original in the audit, accept, reject with a reason
// sent to the franchise, soft delete with a reason, "n removed" audit list, photo details), but every action is AWAITED:
// uploads show a spinner tile per file, failures stay on screen with Retry, and toasts appear only on success.
// API mode: POST /files → POST /installations/:id/photos, review / DELETE through ../actions; thumbnails load the
// stored file (GET /files/:fileId/download) when the record only carries a placeholder. Local demo: the current app's
// local functions.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { api, apiEnabled } from '@/lib/api'
import { activePhotos, itemLabel, readImage, type InstallPhoto, type InstallRecord, type PhotoStage } from '@/data/siteInstallation'
import { fmtDT } from '@/pages/projects/format'
import { Button, Field, Modal, Spinner, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { addInstallPhoto, removeInstallPhoto, reviewInstallPhoto } from '../actions'

const REVIEW_DOT: Record<InstallPhoto['review'], string> = { 'Pending Review': 'bg-amber-500', Accepted: 'bg-emerald-600', Rejected: 'bg-red-600' }
const REJECT_REASONS = ['Blurred / not readable', 'Irrelevant to this item', 'Duplicate photo', 'Wrong category', 'GPS location missing / mismatch']
const MAX_FILES = 10
const MAX_BYTES = 10 * 1024 * 1024

// ── thumbnails: stored file → object URL (cached per fileId for the session) ──
const previews = new Map<string, string>()
const pending = new Map<string, Promise<string | null>>()
const fileIdOf = (p: InstallPhoto) => (p as InstallPhoto & { fileId?: string }).fileId
function loadPreview(fileId: string): Promise<string | null> {
  const hit = previews.get(fileId)
  if (hit) return Promise.resolve(hit)
  let job = pending.get(fileId)
  if (!job) {
    job = api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
      .then(async (res) => {
        if (!res.ok) return null
        const url = URL.createObjectURL(await res.blob())
        previews.set(fileId, url)
        return url
      })
      .catch(() => null)
      .finally(() => pending.delete(fileId))
    pending.set(fileId, job)
  }
  return job
}
function usePhotoSrc(p: InstallPhoto) {
  const fileId = apiEnabled ? fileIdOf(p) : undefined
  const [src, setSrc] = useState(() => (fileId && previews.get(fileId)) || p.dataUrl)
  useEffect(() => {
    if (!fileId) return setSrc(p.dataUrl)
    let live = true
    loadPreview(fileId).then((u) => live && setSrc(u ?? p.dataUrl))
    return () => {
      live = false
    }
  }, [fileId, p.dataUrl])
  return src
}

type Upload = { key: string; file: File; replacesId?: string; status: 'uploading' | 'failed'; error?: string }

export function PhotoStrip({ r, stage, itemKey, canReview, canUpload }: { r: InstallRecord; stage: PhotoStage; itemKey: string; canReview: boolean; canUpload: boolean }) {
  const toast = useToast()
  const photos = activePhotos(r, stage, itemKey)
  const removed = r.photos.filter((p) => p.stage === stage && p.itemKey === itemKey && (p.deleted || p.replacedById))
  const fileRef = useRef<HTMLInputElement>(null)
  const replaceFor = useRef<string | undefined>(undefined)
  const [uploads, setUploads] = useState<Upload[]>([])
  const [busyPhoto, setBusyPhoto] = useState<string | null>(null)
  const [dialog, setDialog] = useState<{ kind: 'reject' | 'delete'; photo: InstallPhoto } | null>(null)
  const [view, setView] = useState<InstallPhoto | null>(null)
  const [showAudit, setShowAudit] = useState(false)
  const uploading = uploads.some((u) => u.status === 'uploading')
  const label = itemLabel(stage, itemKey)
  // client 09.12.2026: whoever may upload may also replace / delete (reason kept in the audit); accept / reject stay CRM-only
  const canEdit = canUpload || canReview

  const patchUpload = (key: string, next: Partial<Upload> | null) => setUploads((xs) => (next ? xs.map((u) => (u.key === key ? { ...u, ...next } : u)) : xs.filter((u) => u.key !== key)))

  /** Uploads one file; resolves true when the server accepted it. */
  const runUpload = async (u: Upload) => {
    patchUpload(u.key, { status: 'uploading', error: undefined })
    let dataUrl = ''
    try {
      dataUrl = await readImage(u.file)
    } catch {
      patchUpload(u.key, { status: 'failed', error: 'This file could not be read as an image.' })
      return false
    }
    const res = await addInstallPhoto(r.id, { stage, itemKey, file: u.file, dataUrl, replacesId: u.replacesId })
    if (!res.ok) {
      patchUpload(u.key, { status: 'failed', error: res.error })
      return false
    }
    if (res.fileId) previews.set(res.fileId, dataUrl) // instant thumbnail; the stored file is the same picture
    patchUpload(u.key, null)
    return true
  }

  const onFiles = async (list: FileList | null) => {
    const replaces = replaceFor.current
    replaceFor.current = undefined
    const files = Array.from(list ?? []).slice(0, replaces ? 1 : MAX_FILES)
    if (fileRef.current) fileRef.current.value = ''
    if (!files.length) return
    const bad = files.filter((f) => !f.type.startsWith('image/') || f.size > MAX_BYTES)
    if (bad.length) toast.error(`${bad.length} file(s) skipped`, 'Pick images up to 10 MB.')
    const items: Upload[] = files.filter((f) => !bad.includes(f)).map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, replacesId: replaces, status: 'uploading' }))
    if (!items.length) return
    setUploads((xs) => [...xs, ...items])
    let ok = 0
    for (const u of items) if (await runUpload(u)) ok++ // one at a time: each upload re-reads the record
    if (ok) toast.success(replaces ? 'Photo replaced' : `${ok} photo(s) uploaded`, replaces ? 'The original is kept in the audit log.' : `Linked to ${r.siteId} · ${label}`)
  }
  const retry = async (u: Upload) => {
    if (await runUpload(u)) toast.success(u.replacesId ? 'Photo replaced' : 'Photo uploaded', `Linked to ${r.siteId} · ${label}`)
  }

  const accept = async (p: InstallPhoto) => {
    if (busyPhoto) return
    setBusyPhoto(p.id)
    const res = await reviewInstallPhoto(r.id, p.id, 'Accepted')
    setBusyPhoto(null)
    if (res.ok) toast.success('Photo accepted')
    else toast.error('Photo not accepted', res.error)
  }
  const pick = (replaces?: string) => {
    replaceFor.current = replaces
    fileRef.current?.click()
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        {photos.map((p) => (
          <Thumb key={p.id} p={p} busy={busyPhoto === p.id} canReview={canReview} canEdit={canEdit} disabled={!!busyPhoto || uploading} onView={() => setView(p)} onAccept={() => void accept(p)} onReject={() => setDialog({ kind: 'reject', photo: p })} onReplace={() => pick(p.id)} onDelete={() => setDialog({ kind: 'delete', photo: p })} />
        ))}
        {uploads.map((u) =>
          u.status === 'uploading' ? (
            <span key={u.key} className="grid h-12 w-16 place-items-center rounded-md border border-dashed border-line bg-sunken text-muted" title={`Uploading ${u.file.name}`} aria-label={`Uploading ${u.file.name}`}>
              <Spinner size={16} />
            </span>
          ) : null,
        )}
        {canUpload ? (
          <button
            type="button"
            onClick={() => pick()}
            disabled={uploading}
            className="grid h-12 w-12 place-items-center rounded-md border border-dashed border-line text-muted hover:border-brand-600 hover:text-brand-700 disabled:opacity-50"
            aria-label="Upload photos"
            title="Upload photos (multiple)"
          >
            <Icon name="image" size={16} />
          </button>
        ) : null}
        {!photos.length && !canUpload && !uploads.length ? <span className="text-caption text-muted">No photos</span> : null}
        {removed.length > 0 ? (
          <button type="button" onClick={() => setShowAudit((v) => !v)} className="ml-1 inline-flex items-center gap-0.5 text-caption text-muted hover:text-brand-700">
            <Icon name="history" size={11} /> {removed.length} removed
          </button>
        ) : null}
        <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
      </div>

      {uploads.filter((u) => u.status === 'failed').map((u) => (
        <div key={u.key} role="alert" className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-danger-600/30 bg-danger-50 px-2 py-1 text-caption text-danger-700">
          <Icon name="alertCircle" size={12} />
          <span className="min-w-0 flex-1 truncate" title={u.error}>
            {u.file.name}: {u.error}
          </span>
          <button type="button" className="font-semibold hover:underline disabled:opacity-50" disabled={uploading} onClick={() => void retry(u)}>
            Retry
          </button>
          <button type="button" className="hover:underline" onClick={() => patchUpload(u.key, null)}>
            Dismiss
          </button>
        </div>
      ))}
      {photos.some((p) => p.review === 'Rejected') ? <p className="mt-1 text-caption text-danger-700">Rejected: {photos.find((p) => p.review === 'Rejected')?.rejectReason}</p> : null}
      {/* server-side rule-based checks (file type / size / count / angles / duplicate) — they assist the CRM, never decide */}
      {photos.some((p) => p.checks?.length) ? (
        <ul className="mt-1 space-y-0.5 text-caption text-warning-700" aria-label="Automatic photo checks">
          {photos.flatMap((p) => (p.checks ?? []).map((c) => <li key={`${p.id}-${c.code}`} title={c.code}>Auto-check · {p.name}: {c.message}</li>))}
        </ul>
      ) : null}
      {showAudit ? (
        <ul className="mt-1.5 space-y-1 rounded-md bg-sunken p-2 text-caption text-ink">
          {removed.map((p) => (
            <li key={p.id}>
              <span className="font-semibold">{p.name}</span> — uploaded by {p.uploadedBy} ({p.source}) {fmtDT(p.uploadedAt)} ·{' '}
              {p.deleted ? `deleted by ${p.deleted.by} ${fmtDT(p.deleted.at)}: ${p.deleted.reason}` : `replaced by ${p.replacedById}`}
            </li>
          ))}
        </ul>
      ) : null}

      {dialog ? <ReasonDialog key={dialog.photo.id + dialog.kind} r={r} dialog={dialog} onClose={() => setDialog(null)} /> : null}
      {view ? <PhotoDetails r={r} p={view} onClose={() => setView(null)} onReplace={canEdit && !uploading ? () => (setView(null), pick(view.id)) : undefined} onDelete={canEdit ? () => (setView(null), setDialog({ kind: 'delete', photo: view })) : undefined} /> : null}
    </div>
  )
}

function Thumb({ p, busy, canReview, canEdit, disabled, onView, onAccept, onReject, onReplace, onDelete }: { p: InstallPhoto; busy: boolean; canReview: boolean; canEdit: boolean; disabled: boolean; onView: () => void; onAccept: () => void; onReject: () => void; onReplace: () => void; onDelete: () => void }) {
  const src = usePhotoSrc(p)
  const act = 'text-white hover:text-sky-200 disabled:opacity-40'
  return (
    <div className="group relative">
      <button type="button" onClick={onView} className="block h-12 w-16 overflow-hidden rounded-md border border-line" title={`${p.name} · ${p.review}`}>
        <img src={src} alt={p.name} className="h-full w-full object-cover" />
      </button>
      <span className={`absolute -top-1 -right-1 h-3 w-3 rounded-full border-2 border-white ${REVIEW_DOT[p.review]}`} title={p.review} />
      {busy ? (
        <span className="absolute inset-0 grid place-items-center rounded-md bg-black/45 text-white">
          <Spinner size={14} />
        </span>
      ) : null}
      {(canReview || canEdit) && !busy ? (
        <div className="absolute inset-x-0 bottom-0 flex justify-center gap-1 rounded-b-md bg-black/55 py-0.5">
          {canReview && p.review !== 'Accepted' ? (
            <button type="button" aria-label="Accept photo" title="Accept" disabled={disabled} onClick={onAccept} className={act}>
              <Icon name="check" size={12} />
            </button>
          ) : null}
          {canReview && p.review !== 'Rejected' ? (
            <button type="button" aria-label="Reject photo" title="Reject" disabled={disabled} onClick={onReject} className={act}>
              <Icon name="x" size={12} />
            </button>
          ) : null}
          {canEdit ? (
            <>
              <button type="button" aria-label="Replace photo" title="Replace" disabled={disabled} onClick={onReplace} className={act}>
                <Icon name="refresh" size={12} />
              </button>
              <button type="button" aria-label="Delete photo" title="Delete" disabled={disabled} onClick={onDelete} className={act}>
                <Icon name="trash" size={12} />
              </button>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function PhotoDetails({ r, p, onClose, onReplace, onDelete }: { r: InstallRecord; p: InstallPhoto; onClose: () => void; onReplace?: () => void; onDelete?: () => void }) {
  const src = usePhotoSrc(p)
  return (
    <Modal title={p.name} description={`${r.siteId} · ${itemLabel(p.stage, p.itemKey)}`} onClose={onClose} size="lg" footer={
        <>
          {onDelete ? <Button variant="danger" icon="trash" onClick={onDelete}>Delete</Button> : null}
          {onReplace ? <Button variant="edit-outline" icon="refresh" onClick={onReplace}>Replace</Button> : null}
          <Button variant="secondary" onClick={onClose}>Close</Button>
        </>
      }>
      <img src={src} alt={p.name} className="mx-auto max-h-[340px] rounded-lg border border-line" />
      <dl className="mt-3 grid grid-cols-2 gap-2 text-label">
        <Meta k="Uploaded by">{`${p.uploadedBy} (${p.uploadedByRole})`}</Meta>
        <Meta k="Uploaded at">{fmtDT(p.uploadedAt)}</Meta>
        <Meta k="Source">{p.source}</Meta>
        <Meta k="GPS">
          <span className="inline-flex items-center gap-1">
            <Icon name="mapPin" size={11} /> {p.gps ?? '—'}
          </span>
        </Meta>
        <Meta k="Review">{p.review}</Meta>
        <Meta k="Reviewed by">{p.reviewedBy ? `${p.reviewedBy} · ${fmtDT(p.reviewedAt)}` : '—'}</Meta>
        {p.rejectReason ? <Meta k="Rejection reason">{p.rejectReason}</Meta> : null}
        {p.replacesId ? <Meta k="Replaces">{p.replacesId}</Meta> : null}
      </dl>
      <p className="mt-3 text-caption text-muted">Final acceptance or rejection is always by an authorized CRM Executive or Admin.</p>
    </Modal>
  )
}

function Meta({ k, children }: { k: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-caption font-semibold text-muted">{k}</dt>
      <dd className="text-ink">{children}</dd>
    </div>
  )
}

function ReasonDialog({ r, dialog, onClose }: { r: InstallRecord; dialog: { kind: 'reject' | 'delete'; photo: InstallPhoto }; onClose: () => void }) {
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const reject = dialog.kind === 'reject'
  const submit = async () => {
    if (busy) return
    const text = reason.trim()
    if (!text) return setError(reject ? 'Give the reason and the correction you need.' : 'Give the reason for deleting this photo.')
    if (!reject && text.length < 3) return setError('Give a reason of at least 3 characters.')
    if (text.length > (reject ? 500 : 300)) return setError(`Keep the reason within ${reject ? 500 : 300} characters.`)
    setBusy(true)
    const res = reject ? await reviewInstallPhoto(r.id, dialog.photo.id, 'Rejected', text) : await removeInstallPhoto(r.id, dialog.photo.id, text)
    setBusy(false)
    if (!res.ok) return setError(res.error)
    toast.success(reject ? 'Photo rejected' : 'Photo deleted', reject ? 'A correction request was sent to the franchise.' : 'Soft delete: the original stays in the audit log.')
    onClose()
  }
  return (
    <Modal
      title={reject ? 'Reject photo' : 'Delete photo'}
      description={`${dialog.photo.name} · uploaded by ${dialog.photo.uploadedBy} ${fmtDT(dialog.photo.uploadedAt)}`}
      onClose={onClose}
      dismissible={!busy}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} disabled={busy || !reason.trim()} onClick={() => void submit()}>
            {reject ? 'Reject & request correction' : 'Delete'}
          </Button>
        </>
      }
    >
      {reject ? (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {REJECT_REASONS.map((x) => (
            <button
              key={x}
              type="button"
              onClick={() => (setReason(x), setError(''))}
              className={`rounded-full border px-2.5 py-1 text-caption ${reason === x ? 'border-brand-600 bg-brand-50 text-brand-700' : 'border-line text-ink'}`}
            >
              {x}
            </button>
          ))}
        </div>
      ) : null}
      <Field label={reject ? 'Reason & correction request (sent to the franchise)' : 'Reason for deletion'} required htmlFor="photo-reason" error={error || undefined}>
        <Textarea id="photo-reason" invalid={!!error} value={reason} onChange={(e: { target: { value: string } }) => (setReason(e.target.value), setError(''))} />
      </Field>
    </Modal>
  )
}
