// Shows a file on screen: images and PDFs, zoom, and "Open in new tab" (docs/ui-design-system.md, section 5a).
//   FilePreview   inside the page
//   FileViewer    in a popup
// Give `fileId` for a stored file (downloaded with the user's sign-in, stamped with the viewer's name and the time),
// or `file` for one just chosen on this computer.
import { useEffect, useState, type ReactNode } from 'react'
import { api } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { Icon } from '@/ds/icons'
import { Button, ErrorState, Loading, Modal } from '@/ds/ui'
import { fmtDateTime } from '@/lib/dates'

type Source = { fileId?: string; file?: File | null; name?: string }
type Loaded = { url: string; kind: 'image' | 'pdf' | 'other'; type: string }

const kindOf = (type: string, name: string): Loaded['kind'] => {
  const t = type.toLowerCase()
  const n = name.toLowerCase()
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp)$/.test(n)) return 'image'
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf'
  return 'other'
}
const viewerStamp = () => `${getSession()?.name || 'Viewer'} · ${fmtDateTime(new Date())} IST`

function useFile({ fileId, file, name = '' }: Source) {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!fileId && !file) return
    let url = ''
    let alive = true
    setLoaded(null)
    setError(null)
    const blob: Promise<Blob> = file
      ? Promise.resolve(file)
      : api<Response>(`/files/${encodeURIComponent(fileId!)}/download`, { raw: true }).then((res) => res.blob())
    blob
      .then((b) => {
        if (!alive) return
        // a PDF served as octet-stream would download instead of showing: re-type it from the name
        const kind = kindOf(b.type, name)
        const typed = kind === 'pdf' && b.type !== 'application/pdf' ? new Blob([b], { type: 'application/pdf' }) : b
        url = URL.createObjectURL(typed)
        setLoaded({ url, kind, type: typed.type })
      })
      .catch((e: unknown) => alive && setError(e instanceof Error && e.message ? e.message : 'Could not load the file'))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [fileId, file, name, attempt])
  return { loaded, error, retry: () => setAttempt((n) => n + 1) }
}

const openTab = (url: string) => window.open(url, '_blank', 'noopener')

export function FilePreview({
  className = '',
  empty,
  ...source
}: Source & { className?: string; /** Shown when there is no file */ empty?: ReactNode }) {
  const { loaded, error, retry } = useFile(source)
  const [stamp] = useState(viewerStamp)
  const title = source.name ?? 'Document'
  let body: ReactNode
  if (!source.fileId && !source.file)
    body = empty ?? (
      <span className="flex flex-col items-center gap-2 text-center text-body text-muted">
        <Icon name="file" size={28} />
        No file to show
      </span>
    )
  else if (error) body = <ErrorState title="Could not load the file" message={error} onRetry={retry} />
  else if (!loaded) body = <Loading />
  else if (loaded.kind === 'image') body = <img src={loaded.url} alt={title} className="max-h-full max-w-full object-contain" />
  else if (loaded.kind === 'pdf') body = <iframe src={loaded.url} title={title} className="h-full w-full bg-white" />
  else
    body = (
      <span className="flex flex-col items-center gap-2 text-center text-body text-muted">
        <Icon name="file" size={28} />
        This file type can't be shown here.
        <Button size="sm" variant="brand-outline" icon="externalLink" onClick={() => openTab(loaded.url)}>
          Open in new tab
        </Button>
      </span>
    )
  return (
    <div className={`relative flex items-center justify-center overflow-hidden rounded-md border border-line bg-canvas ${className}`}>
      {body}
      {source.fileId && loaded?.kind === 'image' ? (
        <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/45 px-1.5 py-0.5 text-caption text-white select-none">
          {stamp}
        </span>
      ) : null}
    </div>
  )
}

const ZOOMS = [50, 75, 100, 125, 150, 200, 300]

export function FileViewer({
  title,
  description,
  children,
  onClose,
  ...source
}: Source & { title: string; description?: string; /** Details shown above the file */ children?: ReactNode; onClose: () => void }) {
  const { loaded, error, retry } = useFile(source)
  const [zoom, setZoom] = useState<number | 'fit'>('fit')
  const [stamp] = useState(viewerStamp)
  const pct = zoom === 'fit' ? 100 : zoom
  const step = (dir: 1 | -1) => {
    const next = dir > 0 ? ZOOMS.find((z) => z > pct) : [...ZOOMS].reverse().find((z) => z < pct)
    if (next) setZoom(next)
  }
  const flat = !loaded || loaded.kind === 'other'
  return (
    <Modal
      title={title}
      description={description ?? source.name}
      size="2xl"
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto flex items-center gap-1">
            <Button size="sm" variant="secondary" aria-label="Zoom out" disabled={flat || pct <= ZOOMS[0]} onClick={() => step(-1)}>
              −
            </Button>
            <span className="w-12 text-center text-xs text-muted tabular-nums">{zoom === 'fit' ? 'Fit' : `${zoom}%`}</span>
            <Button
              size="sm"
              variant="secondary"
              aria-label="Zoom in"
              disabled={flat || pct >= ZOOMS[ZOOMS.length - 1]}
              onClick={() => step(1)}
            >
              +
            </Button>
            <Button size="sm" variant="ghost" disabled={!loaded || zoom === 'fit'} onClick={() => setZoom('fit')}>
              Fit
            </Button>
          </span>
          <Button variant="brand-outline" icon="externalLink" disabled={!loaded} onClick={() => loaded && openTab(loaded.url)}>
            Open in new tab
          </Button>
          <Button variant="secondary" icon="x" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {children ? <div className="mb-3">{children}</div> : null}
      <div className="relative h-[65vh] overflow-hidden rounded-lg border border-line bg-sunken">
        <div className="h-full overflow-auto">
          {error ? (
            <ErrorState message={error} onRetry={retry} />
          ) : !loaded ? (
            <Loading label="Opening the document…" />
          ) : loaded.kind === 'image' ? (
            <img
              src={loaded.url}
              alt={title}
              className={zoom === 'fit' ? 'mx-auto block h-full w-full object-contain' : 'block max-w-none'}
              style={zoom === 'fit' ? undefined : { width: `${zoom}%` }}
            />
          ) : loaded.kind === 'pdf' ? (
            <iframe
              title={title}
              src={`${loaded.url}#toolbar=0&view=FitH`}
              className="block border-0"
              style={{ width: `${pct}%`, height: `${pct}%` }}
            />
          ) : (
            <div className="grid h-full place-items-center p-6 text-center text-body text-muted">
              This file type ({loaded.type || 'unknown'}) cannot be shown here. Use “Open in new tab”.
            </div>
          )}
        </div>
        {source.fileId && loaded && loaded.kind !== 'other' ? <Watermark text={stamp} /> : null}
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
