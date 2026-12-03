import type { BroadcastCategory } from '@/pages/mobile/data/mobileFeeds'

/** A published broadcast as the franchise app shows it (same mapping as v1). */
export type CircularItem = {
  id: string
  title: string
  subtitle: string
  message: string
  attachment?: { name: string; size: string }
  category: BroadcastCategory
  categoryLabel: string
  priority: string
  date: string
  department: string
  pinned: boolean
  ackRequired: boolean
  acknowledged: boolean
  ackAt?: string
}
