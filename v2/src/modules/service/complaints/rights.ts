import { useCanIn } from '@/lib/guard'
import { opsCan, usePermState } from '@/pages/operations/intel/opsData'

/**
 * Same checks as the current Complaints screens: the Complaints module rights, and for assignment also the
 * Operations matrix (CRM verifies / assigns), as the backend does.
 */
export function useComplaintRights() {
  const allow = useCanIn('Complaints')
  usePermState() // re-render when the Operations matrix loads
  return {
    view: allow('View'),
    create: allow('Create'),
    edit: allow('Edit'),
    assign: allow('Assign') && opsCan('Complaint', 'Assign'),
    close: allow('Close'),
    export: allow('Export'),
  }
}
