/** A published broadcast as the franchise app shows it (same mapping as v1). */
export type CircularItem = {
  id: string
  title: string
  subtitle: string
  message: string
  attachment?: { name: string; size: string; fileId?: string }
  categoryLabel: string
  priority: string
  /** Published date, with the time when the server sends it. */
  published: string
  department: string
  pinned: boolean
  ackRequired: boolean
  acknowledged: boolean
  ackAt?: string
}
