// Inline KYC document viewer (current app: KYC workspace viewer with zoom and a viewer watermark, Kyc.tsx).
// Shows the real stored file (authenticated download → object URL): images and PDFs inline, zoom − / + / fit, a
// watermark with the viewer's name and the time, and "Open in new tab".
import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { Button, ErrorState, Loading, Modal } from '~/ds/ui'
import { fmtDateTime } from '~/lib/dates'
import { message, myName } from './shared'

type Doc = { fileId: string; name: string; title: string }
type Loaded = { url: string; kind: 'image' | 'pdf' | 'other'; type: string }

const kindOf = (type: string, name: string): Loaded['kind'] => {
  const t = type.toLowerCase()
  const n = name.toLowerCase()
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/.test(n)) return 'image'
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  return 'other'
}
const ZOOMS = [50, 75, 100, 125, 150, 200, 300]

export function DocViewer({ doc, onClose }: { doc: Doc; onClose: () => void }) {
  const [file, setFile] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [try_, setTry] = useState(0)
  const [stamp] = useState(() => `${myName() || 'Viewer'} · ${fmtDateTime(new Date())} IST`)

  useEffect(() => {
    let url = ''
    let alive = true
    setFile(null)
    setError(null)
    api<Response>(`/files/${encodeURIComponent(doc.fileId)}/download`, { raw: true })
      .then((res) => res.blob())
      .then((blob) => {
        if (!alive) return
        // A PDF served as octet-stream would download instead of showing: re-type it from the name.
        const kind = kindOf(blob.type, doc.name)
        const typed = kind === 'pdf' && blob.type !== 'application/pdf' ? new Blob([blob], { type: 'application/pdf' }) : blob
        url = URL.createObjectURL(typed)
        setFile({ url, kind, type: typed.type })
      })
      .catch((e: unknown) => alive && setError(message(e)))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc.fileId, doc.name, try_])

  const pct = zoom === 'fit' ? 100 : zoom
  const step = (dir: 1 | -1) => {
    const cur = zoom === 'fit' ? 100 : zoom
    const next = dir > 0 ? ZOOMS.find((z) => z > cur) : [...ZOOMS].reverse().find((z) => z < cur)
    if (next) setZoom(next)
  }

  return (
    <Modal
      title={doc.title}
      description={doc.name}
      size="2xl"
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto flex items-center gap-1">
            <Button size="sm" variant="secondary" aria-label="Zoom out" disabled={!file || file.kind === 'other' || pct <= ZOOMS[0]} onClick={() => step(-1)}>
              −
            </Button>
            <span className="w-12 text-center text-xs text-muted tabular-nums">{zoom === 'fit' ? 'Fit' : `${zoom}%`}</span>
            <Button size="sm" variant="secondary" aria-label="Zoom in" disabled={!file || file.kind === 'other' || pct >= ZOOMS[ZOOMS.length - 1]} onClick={() => step(1)}>
              +
            </Button>
            <Button size="sm" variant="ghost" disabled={!file || zoom === 'fit'} onClick={() => setZoom('fit')}>
              Fit
            </Button>
          </span>
          <Button variant="brand-outline" icon="externalLink" disabled={!file} onClick={() => file && window.open(file.url, '_blank', 'noopener')}>
            Open in new tab
          </Button>
          <Button onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="relative h-[65vh] overflow-hidden rounded-lg border border-line bg-sunken">
        <div className="h-full overflow-auto">
        {error ? (
          <ErrorState message={error} onRetry={() => setTry((n) => n + 1)} />
        ) : !file ? (
          <Loading label="Opening the document…" />
        ) : file.kind === 'image' ? (
          zoom === 'fit' ? (
            <img src={file.url} alt={doc.title} className="mx-auto block h-full w-full object-contain" />
          ) : (
            <img src={file.url} alt={doc.title} className="block max-w-none" style={{ width: `${zoom}%` }} />
          )
        ) : file.kind === 'pdf' ? (
          <iframe title={doc.title} src={`${file.url}#toolbar=0&view=FitH`} className="block border-0" style={{ width: `${pct}%`, height: `${pct}%` }} />
        ) : (
          <div className="grid h-full place-items-center p-6 text-center text-body text-muted">
            This file type ({file.type || 'unknown'}) cannot be shown here. Use “Open in new tab”.
          </div>
        )}
        </div>
        {file && file.kind !== 'other' ? <Watermark text={stamp} /> : null}
      </div>
    </Modal>
  )
}

/** Repeated, rotated viewer stamp over the document (does not block scrolling or clicks). */
function Watermark({ text }: { text: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <div className="absolute -inset-1/2 flex rotate-[-30deg] flex-wrap content-start gap-x-16 gap-y-14 opacity-[0.13]">
        {Array.from({ length: 60 }, (_, i) => (
          <span key={i} className="text-body font-semibold whitespace-nowrap text-ink">
            {text}
          </span>
        ))}
      </div>
    </div>
  )
}
