import { Navigate } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Notices (/notices, and /communication-hub/announcements/notices where the current app shows the same page inside
// Announcements): the v2 Notifications page (/communication-hub/notifications) is the rebuilt Notices page (same data, filters, mark
// read / unread, mark all read, CSV export, details and "open in module"), so these paths open it.
// Without a backend that page cannot load (it reads GET /notifications only), so the current app's Notices page,
// with its local sample notices, is shown instead.

export default function NoticesRoute() {
  return apiEnabled ? <Navigate to="/communication-hub/notifications" replace /> : <NeedsBackend />
}
