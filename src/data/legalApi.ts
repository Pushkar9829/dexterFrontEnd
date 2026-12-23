// Shared helpers for the Legal registers (cheques, PVC, other documents) in API mode.
import { apiEnabled } from '@/lib/api'
import { currentRole } from '@/lib/rbac'
import { onPhoneApp } from '@/lib/panel'

/** Franchisee users only reach /my/* — the staff legal registers are refused (FRANCHISEE_SELF_SERVICE_ONLY). */
export const legalIsFranchisee = () => apiEnabled && currentRole() === 'Franchisee' && onPhoneApp()

/** Backend 'YYYY-MM-DD' → the registers' 'DD/MM/YYYY' display format (other strings pass through). */
export const isoToSlash = (s?: string | null) => {
  if (!s) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s
}
/** Numeric sn from a backend id like CHQ-00010 / PVC-00003. */
export const snOf = (id: string) => parseInt(id.replace(/\D/g, '').slice(-5), 10) || 0

export type FileMeta = { name: string; sizeKb: number; type: string; fileId?: string }
