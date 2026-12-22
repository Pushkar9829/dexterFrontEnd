import { EmptyState } from '@/ds/ui'

/** Shown instead of a page that only works with server data, when the app runs without a backend (no VITE_API_URL). */
export const NeedsBackend = () => (
  <EmptyState title="This page needs the live backend" description="It has no demo data. Connect the app to the backend to use it." />
)
