import { useSyncExternalStore } from 'react'
import { apiEnabled, get } from '@/lib/api'

// Unread notification count for the sidebar badge (the current app shows it on the header bell).
let unread = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())

export async function refreshUnread() {
  if (!apiEnabled) return
  try {
    const r = await get<{ total: number }>('/notifications', { unread: true, limit: 1 })
    if (r.total !== unread) {
      unread = r.total
      emit()
    }
  } catch {
    /* keep the last value */
  }
}

export function useUnread() {
  return useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => unread,
  )
}
