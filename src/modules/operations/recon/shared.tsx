import { cn } from '@/lib/cn'
import { apiEnabled, type LoadState } from '@/data/opsApi'

/** API mode: loading / error strip for a page backed by a loader (renders nothing in mock mode or when loaded). */
export function LoadBanner({ state, onRetry }: { state: LoadState; onRetry?: () => void }) {
  if (!apiEnabled || (!state.loading && !state.error)) return null
  return (
    <div
      className={cn(
        'mb-3 flex items-center gap-2 rounded-md px-3 py-2 text-label',
        state.error ? 'bg-red-50 text-red-700' : 'bg-brand-50 text-brand-700',
      )}
    >
      {state.error ? (
        <>
          Could not load from the server: {state.error}
          {onRetry && (
            <button type="button" onClick={onRetry} className="ml-auto font-semibold underline">
              Retry
            </button>
          )}
        </>
      ) : (
        'Loading from the server…'
      )}
    </div>
  )
}
