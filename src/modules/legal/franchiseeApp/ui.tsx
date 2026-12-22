import { Badge, toneFor, type Tone } from '@/components/ui/Badge'

const LEGAL_TONE: Record<string, Tone> = {
  'Action Required': 'amber',
  'Under Review': 'blue',
  Approved: 'green',
  'Resubmission Required': 'red',
  'Compliance pending': 'amber',
  'Legally cleared': 'green',
  Superseded: 'gray',
  'Current version': 'blue',
  Saved: 'blue',
  Opened: 'blue',
  Delivered: 'blue',
  Created: 'blue',
  Received: 'blue',
  Downloaded: 'blue',
  Restored: 'blue',
  Archived: 'gray',
}

export const legalTone = (s: string): Tone => LEGAL_TONE[s] ?? toneFor(s)

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <Badge tone={legalTone(status)} className={className}>
      {status}
    </Badge>
  )
}

/** API mode: loading / error line for a legal register (nothing in mock mode or once loaded). */
export function LoadNote({
  load,
  what = 'legal records',
  onRetry,
}: {
  load: { loading: boolean; error: string | null; loaded: boolean }
  what?: string
  onRetry?: () => void
}) {
  if (load.loaded && !load.error) return null
  if (load.error)
    return (
      <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-700">
        Could not load {what} from the server: {load.error}
        {onRetry && (
          <button className="ml-2 font-semibold underline" onClick={onRetry}>
            Retry
          </button>
        )}
      </div>
    )
  return (
    <div className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-[12.5px] text-blue-700">
      Loading {what} from the server…
    </div>
  )
}
