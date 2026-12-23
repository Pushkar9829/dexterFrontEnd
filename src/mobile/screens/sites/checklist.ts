// Checklist rows as the admin installation form lists them (modules/sites/installation/InstallationRecord.tsx:
// checklistRows) — same labels, numbering and order. DB Box is stored in readiness but listed under equipment.
import type { ChecklistConfig, ChecklistItem } from '@/data/workflow'

export type DataStage = 'readiness' | 'equipment'
type Plan = [DataStage, string, string][]
const READINESS: Plan = [
  ['readiness', 'signage_board', 'Signage Board'],
  ['readiness', 'electrical_work', 'Electrical Work'],
  ['readiness', 'lollypop', 'Lollypop'],
  ['readiness', 'tis_status', 'TIS Status'],
  ['readiness', 'hitachi_branding', "Hitachi's Branding"],
  ['readiness', 'grouting', 'Grouting'],
  ['readiness', 'monkey_cage', 'Monkey Cage'],
]
const EQUIPMENT: Plan = [
  ['equipment', 'atm_type', 'ATM Machine'],
  ['equipment', 'atm_installed', 'ATM Machine Status'],
  ['readiness', 'db_box', 'DB Box'],
  ['equipment', 'it', 'Isolation Transformer (IT)'],
  ['equipment', 'stabilizer', 'Stabilizer'],
  ['equipment', 'ups', 'UPS'],
  ['equipment', 'battery', 'Battery'],
  ['equipment', 'battery_cage', 'Battery Cage'],
  ['equipment', 'vsat', 'V-SAT / Router'],
  ['equipment', 'vsat_company', 'V-SAT / Router Company'],
  ['equipment', 'camera', 'Camera'],
  ['equipment', 'dvr', 'DVR'],
]
/** ATM machine makes while the 'machineTypes' master has no active value (same fallback as admin). */
export const ATM_MAKES = [
  { value: 'NCR', label: 'NCR' },
  { value: 'Perto', label: 'Perto' },
  { value: 'CRM', label: 'CRM (Cash Recycler Machine)' },
  { value: 'Hitachi', label: 'Hitachi' },
  { value: 'Diebold Nixdorf', label: 'Diebold Nixdorf' },
  { value: 'Hyosung', label: 'Hyosung' },
  { value: 'Other', label: 'Other' },
]

export type CheckRow = { it: ChecklistItem; stage: DataStage; label: string }
export function checklistRows(cfg: ChecklistConfig, view: DataStage): CheckRow[] {
  const rows: CheckRow[] = []
  for (const [stage, key, label] of view === 'readiness' ? READINESS : EQUIPMENT) {
    const it = cfg[stage].find((i) => i.active && i.key === key)
    if (it) rows.push({ it, stage, label })
  }
  // items added in Setup follow with their own label
  for (const it of cfg[view])
    if (it.active && !rows.some((x) => x.stage === view && x.it.key === it.key) && !(view === 'readiness' && it.key === 'db_box'))
      rows.push({ it, stage: view, label: it.label })
  return rows
}
