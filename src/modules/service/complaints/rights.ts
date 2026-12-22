import { useRole } from '@/lib/rbac'
import { opsCan, usePermState } from '@/modules/operations/intel/opsData'

/**
 * Same checks the backend makes (complaints/access.ts): the Operations matrix, module Complaint, with per-user
 * overrides — no separate ERP Complaints right. Engineers work the complaints assigned to them (view + updates).
 *   create → Raise / Verify / Assign / Process · edit → Process / Verify / Assign · assign → Assign
 *   close (CRM verify / reopen) → Verify · export → View + MIS & Reports Export
 */
export function useComplaintRights() {
  usePermState() // re-render when the Operations matrix loads
  const role = useRole()
  const eng = role === 'Engineer'
  const any = (...a: Parameters<typeof opsCan>[1][]) => a.some((x) => opsCan('Complaint', x))
  const view = eng || any('View')
  return {
    view,
    create: !eng && any('Raise', 'Verify', 'Assign', 'Process'),
    edit: eng || any('Process', 'Verify', 'Assign'),
    assign: !eng && any('Assign'),
    close: !eng && any('Verify'),
    export: !eng && view && opsCan('MIS & Reports', 'Export'),
  }
}
