// Complaint Type Master (client Complaint_Type_Master.xlsx — "Modification will be setup option").
// API mode: stored on the server (/setup-config/complaint-types: read by staff, changed by Super Admin / Admin; rows
// are activated / deactivated, never deleted). New complaints use the ACTIVE rows, served to every screen through
// GET /complaints/meta (`categories` + `types`). Without a backend: the client's sheet below, kept in the page.
import { get, patch, post } from '@/lib/api'
import { useComplaintMeta } from '@/modules/service/lib'

export const ENGINEER_TYPES = ['ATM', 'Network', 'UPS'] as const
export type EngineerType = (typeof ENGINEER_TYPES)[number]
export const CT_DEPARTMENTS = ['HD Team', 'Field Service', 'Network Operations', 'Cash Management', 'Vendor Management'] as const
export const CT_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'] as const
export type CtPriority = (typeof CT_PRIORITIES)[number]
/** Same default as the server (UAT 15.12.2026 "Priority as per issue"): ATM / Network / UPS / Electrical High, Branding Low, others Medium. */
const PRIO: Record<string, CtPriority> = { ATM: 'High', Network: 'High', UPS: 'High', Electrical: 'High', Branding: 'Low' }
export const defaultPriority = (category: string): CtPriority => PRIO[category] ?? 'Medium'

export type ComplaintTypeRow = {
  typeId: string
  category: string
  type: string
  flmRequired: boolean
  active: boolean
  sortOrder: number
  department: string
  engineerType: EngineerType
  /** Complaint priority as per issue (server: the stored value, else the category default). */
  priority?: CtPriority
  legacy?: boolean
  updatedBy?: string
  updatedAt?: string
}
/** One active row as GET /complaints/meta sends it. */
export type MetaComplaintType = Pick<
  ComplaintTypeRow,
  'typeId' | 'category' | 'type' | 'flmRequired' | 'department' | 'engineerType' | 'priority'
>
export type ComplaintTypeBody = Pick<ComplaintTypeRow, 'category' | 'type' | 'flmRequired' | 'department' | 'engineerType' | 'priority'> & {
  active?: boolean
}

/** "Category / Type": the value the mobile raise flow and Create complaint pick. */
export const typeKey = (r: { category: string; type: string }) => `${r.category} / ${r.type}`

/** Same defaults as the server: engineer by category, routing department by category. */
export const defaultEngineerType = (category: string): EngineerType =>
  /^network/i.test(category) ? 'Network' : /^(ups|electrical)$/i.test(category) || /^power/i.test(category) ? 'UPS' : 'ATM'
const DEPT: Record<string, string> = {
  ATM: 'Field Service',
  Electrical: 'Field Service',
  UPS: 'Field Service',
  Survillance: 'Field Service',
  TIS: 'Field Service',
  Branding: 'Field Service',
  Network: 'Network Operations',
  General: 'HD Team',
  EOD: 'Cash Management',
}
export const defaultDepartment = (category: string) => DEPT[category] ?? 'HD Team'

// Client sheet, exact wording (incl. "Survillance"). Y = FLM required.
const SHEET: [string, string, 'Y' | 'N'][] = [
  ...(
    [
      ['100 Denomination Cassette Issue', 'Y'],
      ['200 Denomination Cassette Issue', 'Y'],
      ['500 Denomination Cassette Issue', 'Y'],
      ['ATM Dispenser Issue', 'Y'],
      ['ATM Display Issue', 'Y'],
      ['ATM Keypad (EPP) Issue', 'Y'],
      ['ATM Machine Issue', 'Y'],
      ['ATM Presenter Issue', 'Y'],
      ['Slow TXN Processing Issue', 'Y'],
      ['ATM Software Issue', 'Y'],
      ['ATM Withdrawal Slip Issue', 'Y'],
      ['Card Reader Issue', 'Y'],
      ['Cassette Configuration Issue', 'Y'],
      ['Dispenser Shutter Issue', 'Y'],
      ['Duracell Battery Issue', 'Y'],
      ['Grouting Issue', 'N'],
      ['Hard Disk Issue', 'Y'],
      ['Hood Lock Issue', 'Y'],
      ['ATM Shutter Issue', 'Y'],
      ['Printer Issue', 'Y'],
      ['RP Roll Issue', 'Y'],
      ['Routine Preventive Maintenance', 'Y'],
      ['ATM Shutter Tampering Issue', 'Y'],
      ['SNG Lock Issue', 'Y'],
      ['UPI Application Issue', 'Y'],
      ['White Card Issue', 'Y'],
    ] as [string, 'Y' | 'N'][]
  ).map(([t, f]): [string, string, 'Y' | 'N'] => ['ATM', t, f]),
  ['Branding', 'Branding Issue', 'N'],
  ['Branding', 'Wall Stickers Issue', 'N'],
  ['Branding', 'Lollipop Issue', 'N'],
  ['Branding', 'Signage Board Issue', 'N'],
  ...[
    'DB Box Issue',
    'Earthing Issue',
    'Electrical Issue',
    'MCB Issue',
    'Power Supply Issue',
    'Raw Power Issue',
    'Timer Issue',
    'Tubelight Issue',
  ].map((t): [string, string, 'Y' | 'N'] => ['Electrical', t, 'N']),
  ['General', 'ONTICO App Issue', 'N'],
  ['Network', 'Network Flapping Issue', 'Y'],
  ['Network', 'Network Issue', 'Y'],
  ['Network', 'Router Issue', 'Y'],
  ['Network', 'V-SAT Issue', 'Y'],
  ['Survillance', 'Camera Issue', 'N'],
  ['TIS', 'Lobby Door Issue', 'N'],
  ['TIS', 'Main Door Issue', 'N'],
  ['UPS', 'Battery Backup Issue', 'N'],
  ['UPS', 'Isolation Transformer (IT) Issue', 'N'],
  ['UPS', 'Stabilizer Issue', 'Y'],
  ['UPS', 'UPS Issue', 'Y'],
  ['EOD', 'EOD Docket', 'N'],
  ['EOD', 'EOD Docket Number – Cash Stuck', 'N'],
  ['EOD', 'EOD Cash Reconciliation', 'N'],
]
/** The client's master (mock mode sample; the server seeds the same 53 rows). */
export const CLIENT_COMPLAINT_TYPES: ComplaintTypeRow[] = SHEET.map(([category, type, f], i) => ({
  typeId: `CT-${String(i + 1).padStart(4, '0')}`,
  category,
  type,
  flmRequired: f === 'Y',
  active: true,
  sortOrder: (i + 1) * 10,
  department: defaultDepartment(category),
  engineerType: defaultEngineerType(category),
  priority: defaultPriority(category),
  updatedBy: 'System',
}))

// ── Server calls ──
type Page<T> = { items: T[]; total: number; page: number; pages: number }
const C = '/setup-config/complaint-types'
export const complaintTypeApi = {
  list: async () => (await get<Page<ComplaintTypeRow>>(C, { limit: 200 })).items,
  create: (b: ComplaintTypeBody) => post<ComplaintTypeRow>(C, b),
  update: (typeId: string, b: Partial<ComplaintTypeBody>) => patch<ComplaintTypeRow>(`${C}/${encodeURIComponent(typeId)}`, b),
}

/**
 * Active complaint types for pickers: API mode → GET /complaints/meta (`types`; null until it arrives), mock mode →
 * the client sheet. `find("Category / Type")` gives the row (FLM required, engineer type, department).
 */
export function useActiveComplaintTypes(apiMode: boolean) {
  const meta = useComplaintMeta()
  const rows: MetaComplaintType[] | null = apiMode ? (meta?.types ?? null) : CLIENT_COMPLAINT_TYPES
  const find = (key: string) => rows?.find((r) => typeKey(r) === key)
  return { rows, find, loading: apiMode && !meta }
}
