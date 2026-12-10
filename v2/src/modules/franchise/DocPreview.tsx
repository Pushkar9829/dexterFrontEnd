// Inline document preview for the KYC review (client 09.12.2026: "make the KYC page easy"). Same loading as DocViewer
// (authenticated download → object URL, PDFs re-typed from the name), shown in the page instead of a dialog, with a
// viewer watermark. "Open large" still opens DocViewer for zoom.
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Icon } from '~/ds/icons'
import { Button, Loading } from '~/ds/ui'
import { fmtDateTime } from '~/lib/dates'
import { message, myName } from './shared'

type Loaded = { url: string; kind: 'image' | 'pdf' | 'other' }

const kindOf = (type: string, name: string): Loaded['kind'] => {
  const t = type.toLowerCase()
  const n = name.toLowerCase()
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/.test(n)) return 'image'
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  return 'other'
}

export function DocPreview({ fileId, name, className = '', empty }: { fileId?: string; name?: string; className?: string; empty?: React.ReactNode }) {
  const [file, setFile] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const [stamp] = useState(() => `${myName() || 'Viewer'} · ${fmtDateTime(new Date())} IST`)

  useEffect(() => {
    if (!fileId) return
    let url = ''
    let alive = true
    setFile(null)
    setError(null)
    api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
      .then((res) => res.blob())
      .then((blob) => {
        if (!alive) return
        const kind = kindOf(blob.type, name ?? '')
        const typed = kind === 'pdf' && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob
        url = URL.createObjectURL(typed)
        setFile({ url, kind })
      })
      .catch((e: unknown) => alive && setError(message(e)))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [fileId, name, retry])

  const frame = `relative flex items-center justify-center overflow-hidden rounded-md border border-line bg-canvas ${className}`
  if (!fileId)
    return (
      <div className={frame}>
        {empty ?? (
          <span className="flex flex-col items-center gap-2 text-center text-[13px] text-muted">
            <Icon name="file" size={28} />
            No file to show
          </span>
        )}
      </div>
    )
  if (error)
    return (
      <div className={frame}>
        <span className="flex flex-col items-center gap-2 px-6 text-center text-[13px] text-danger-700">
          <Icon name="alertCircle" size={24} />
          Could not load the file: {error}
          <Button size="sm" variant="secondary" icon="refresh" onClick={() => setRetry((n) => n + 1)}>
            Try again
          </Button>
        </span>
      </div>
    )
  if (!file)
    return (
      <div className={frame}>
        <Loading />
      </div>
    )
  return (
    <div className={frame}>
      {file.kind === 'image' ? (
        <img src={file.url} alt={name ?? 'Document'} className="max-h-full max-w-full object-contain" />
      ) : file.kind === 'pdf' ? (
        <iframe src={file.url} title={name ?? 'Document'} className="h-full w-full bg-white" />
      ) : (
        <span className="flex flex-col items-center gap-2 text-center text-[13px] text-muted">
          <Icon name="file" size={28} />
          This file type can't be shown here.
          <Button size="sm" variant="secondary" icon="externalLink" onClick={() => window.open(file.url, '_blank', 'noopener')}>
            Open in new tab
          </Button>
        </span>
      )}
      {file.kind === 'image' ? (
        <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/45 px-1.5 py-0.5 text-[10px] text-white select-none">{stamp}</span>
      ) : null}
    </div>
  )
}
