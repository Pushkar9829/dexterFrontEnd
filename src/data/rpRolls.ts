import type { Site } from './network'
import { franchiseNameOf } from '@/lib/sites'
import { pickSite } from './cbrSites'
import { createStore } from '@/lib/store'
import { del, get, patch, post, uploadFile } from '@/lib/api'
import { apiEnabled, apiCall, createLoader, fetchAll } from './opsApi'

export interface RpRollRecord {
  id: string
  sn: number
  atmId: string
  siteId: string
  franchiseeName: string
  hubLocations: string
  frName: string
  frAddressWithPin: string
  frNumber: string
  state: string
  pinCode: string
  despatchChallanNo: string
  dispatchedViaCourierName: string
  docketNo: string
  dispatchDate: string
  deliveryStatusDate: string
  remarks: string
  documentName?: string
  status?: string
  /** client UAT 15.12.2026: a request raised by the franchise in the mobile app (to be dispatched by the dak desk). */
  source?: string
  requestedDate?: string
  requestNote?: string
  rolls?: number
  /** client UAT 16.12.2026: NCR / CRM / Perto (defaults from the Site Master machine). */
  machineType?: string
  /** client UAT 16.12.2026: list "Mobile" — FR number, else the franchise contact mobile (server). */
  mobile?: string
}

/** client UAT 16.12.2026: machine types for the entry form / list filter. */
export const RP_MACHINE_TYPES = ['NCR', 'CRM', 'Perto'] as const
/** Site Master machine → RP machine type ('' when it is none of NCR / CRM / Perto). */
export const rpMachineOf = (m?: string) =>
  RP_MACHINE_TYPES.find(
    (x) =>
      x.toLowerCase() ===
      String(m ?? '')
        .trim()
        .toLowerCase(),
  ) ?? ''

const KNOWN_ATMS_RAW = [
  {
    atmId: 'MCRM0389',
    siteId: 'MCRM1943',
    franchiseeName: 'Siddhant Shakya',
    hubLocations: 'MAINPURI - MCRM1943',
    frName: 'Dexter India Management & Services Pvt. Ltd.',
    frAddressWithPin: 'Anil Automobiles, Chaudhary Petrol Pump, Kachehari Road Mainpuri, U.P. 205001',
    frNumber: '8755555003',
    state: 'UTTAR PRADESH',
    pinCode: '205001',
  },
  {
    atmId: 'MBP13124',
    siteId: 'ST-UP-LKO-00305',
    franchiseeName: 'Awadh Banking Point',
    hubLocations: 'LUCKNOW - MCRM2045',
    frName: 'Dexter India Management & Services Pvt. Ltd.',
    frNumber: '9415030518',
    frAddressWithPin: 'Hazratganj, Ashok Marg, Lucknow, Uttar Pradesh 226001',
    state: 'UTTAR PRADESH',
    pinCode: '226001',
  },
  {
    atmId: 'DX-MH-01482',
    siteId: 'ST-MH-PUN-00124',
    franchiseeName: 'Shree Sai Financial Services',
    hubLocations: 'PUNE - MCRM5011',
    frName: 'Shree Sai Financial Services Pvt. Ltd.',
    frNumber: '9822041124',
    frAddressWithPin: 'Kothrud, Paud Road, Pune, Maharashtra 411038',
    state: 'MAHARASHTRA',
    pinCode: '411038',
  },
  {
    atmId: 'DX-GJ-02187',
    siteId: 'ST-GJ-AMD-00218',
    franchiseeName: 'Patel Cash Solutions',
    hubLocations: 'AHMEDABAD - MCRM6012',
    frName: 'Patel Cash & Payment Services',
    frNumber: '9825021867',
    frAddressWithPin: 'Navrangpura, CG Road, Ahmedabad, Gujarat 380009',
    state: 'GUJARAT',
    pinCode: '380009',
  },
  {
    atmId: 'DX-KA-00761',
    siteId: 'ST-KA-BLR-00076',
    franchiseeName: 'Namma ATM Network',
    hubLocations: 'BENGALURU - MCRM7015',
    frName: 'Namma ATM Network Pvt. Ltd.',
    frNumber: '9845007612',
    frAddressWithPin: 'Jayanagar 4th Block, Bengaluru, Karnataka 560011',
    state: 'KARNATAKA',
    pinCode: '560011',
  },
]

export const STATES_LIST = [
  'All States',
  'UTTAR PRADESH',
  'MAHARASHTRA',
  'GUJARAT',
  'KARNATAKA',
  'DELHI',
  'WEST BENGAL',
  'RAJASTHAN',
  'MADHYA PRADESH',
  'BIHAR',
  'TAMIL NADU',
  'HARYANA',
  'PUNJAB',
]

/** Logistics companies offered in the searchable "Logistics Company" field (client UAT 16.12.2026); a new name can be typed. */
export const COURIER_LIST = [
  'DTDC',
  'Blue Dart',
  'Delhivery',
  'India Post',
  'Speed Post',
  'Professional Couriers',
  'Trackon',
  'Ekart',
  'Ecom Express',
  'Tirupati Courier',
  'Other',
]

export const HUB_LOCATIONS_LIST = [
  'MAINPURI - MCRM1943',
  'AGRA - MCRM1012',
  'LUCKNOW - MCRM2045',
  'KANPUR - MCRM3011',
  'PUNE - MCRM5011',
  'AHMEDABAD - MCRM6012',
  'BENGALURU - MCRM7015',
  'NOIDA - MCRM4022',
  'VARANASI - MCRM3044',
  'JAIPUR - MCRM5020',
]

export const DELIVERY_STATUSES = ['All Status', 'Delivered', 'In Transit', 'Dispatched', 'Out for Delivery', 'Pending', 'Delayed', 'RTO']

const INITIAL_RAW: RpRollRecord[] = [
  {
    id: 'rp-1',
    sn: 1,
    atmId: 'MCRM0389',
    siteId: 'MCRM1943',
    franchiseeName: 'Siddhant Shakya',
    hubLocations: 'MAINPURI - MCRM1943',
    frName: 'Dexter India Management & Services Pvt. Ltd.',
    frAddressWithPin: 'Anil Automobiles, Chaudhary Petrol Pump, Kachehari Road Mainpuri, U.P. 205001',
    frNumber: '8755555003',
    state: 'UTTAR PRADESH',
    pinCode: '205001',
    despatchChallanNo: 'KVP-H-610',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49557733',
    dispatchDate: '19-Nov-2026',
    deliveryStatusDate: '24-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-2',
    sn: 2,
    atmId: 'MBP13124',
    siteId: 'ST-UP-LKO-00305',
    franchiseeName: 'Awadh Banking Point',
    hubLocations: 'LUCKNOW - MCRM2045',
    frName: 'Dexter India Management & Services Pvt. Ltd.',
    frAddressWithPin: 'Hazratganj, Ashok Marg, Lucknow, Uttar Pradesh 226001',
    frNumber: '9415030518',
    state: 'UTTAR PRADESH',
    pinCode: '226001',
    despatchChallanNo: 'KVP-H-611',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49558912',
    dispatchDate: '20-Nov-2026',
    deliveryStatusDate: '25-Nov-2026',
    remarks: 'In Transit',
    status: 'In Transit',
  },
  {
    id: 'rp-3',
    sn: 3,
    atmId: 'DX-MH-01482',
    siteId: 'ST-MH-PUN-00124',
    franchiseeName: 'Shree Sai Financial Services',
    hubLocations: 'PUNE - MCRM5011',
    frName: 'Shree Sai Financial Services Pvt. Ltd.',
    frAddressWithPin: 'Kothrud, Paud Road, Pune, Maharashtra 411038',
    frNumber: '9822041124',
    state: 'MAHARASHTRA',
    pinCode: '411038',
    despatchChallanNo: 'KVP-H-612',
    dispatchedViaCourierName: 'Blue Dart',
    docketNo: 'BL98341201',
    dispatchDate: '21-Nov-2026',
    deliveryStatusDate: '26-Nov-2026',
    remarks: 'Dispatched',
    status: 'Dispatched',
  },
  {
    id: 'rp-4',
    sn: 4,
    atmId: 'DX-GJ-02187',
    siteId: 'ST-GJ-AMD-00218',
    franchiseeName: 'Patel Cash Solutions',
    hubLocations: 'AHMEDABAD - MCRM6012',
    frName: 'Patel Cash & Payment Services',
    frAddressWithPin: 'Navrangpura, CG Road, Ahmedabad, Gujarat 380009',
    frNumber: '9825021867',
    state: 'GUJARAT',
    pinCode: '380009',
    despatchChallanNo: 'KVP-H-613',
    dispatchedViaCourierName: 'Delhivery',
    docketNo: 'DL44921045',
    dispatchDate: '18-Nov-2026',
    deliveryStatusDate: '23-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-5',
    sn: 5,
    atmId: 'DX-KA-00761',
    siteId: 'ST-KA-BLR-00076',
    franchiseeName: 'Namma ATM Network',
    hubLocations: 'BENGALURU - MCRM7015',
    frName: 'Namma ATM Network Pvt. Ltd.',
    frAddressWithPin: 'Jayanagar 4th Block, Bengaluru, Karnataka 560011',
    frNumber: '9845007612',
    state: 'KARNATAKA',
    pinCode: '560011',
    despatchChallanNo: 'KVP-H-614',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49561022',
    dispatchDate: '22-Nov-2026',
    deliveryStatusDate: '27-Nov-2026',
    remarks: 'Out for Delivery',
    status: 'Out for Delivery',
  },
  {
    id: 'rp-6',
    sn: 6,
    atmId: 'MCRM0412',
    siteId: 'ST-UP-AGR-00102',
    franchiseeName: 'Kanchan Sharma',
    hubLocations: 'AGRA - MCRM1012',
    frName: 'Sharma Financial Point',
    frAddressWithPin: 'MG Road, Sanjay Place, Agra, U.P. 282002',
    frNumber: '9837012345',
    state: 'UTTAR PRADESH',
    pinCode: '282002',
    despatchChallanNo: 'KVP-H-615',
    dispatchedViaCourierName: 'Speed Post',
    docketNo: 'SP88219034',
    dispatchDate: '17-Nov-2026',
    deliveryStatusDate: '22-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-7',
    sn: 7,
    atmId: 'MCRM0501',
    siteId: 'ST-UP-KNP-00211',
    franchiseeName: 'Rajesh Varma',
    hubLocations: 'KANPUR - MCRM3011',
    frName: 'Varma Cash & Retail Solutions',
    frAddressWithPin: 'Mall Road, Civil Lines, Kanpur, U.P. 208001',
    frNumber: '9415123987',
    state: 'UTTAR PRADESH',
    pinCode: '208001',
    despatchChallanNo: 'KVP-H-616',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49562890',
    dispatchDate: '20-Nov-2026',
    deliveryStatusDate: '26-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-8',
    sn: 8,
    atmId: 'DX-MH-01497',
    siteId: 'ST-MH-PUN-00131',
    franchiseeName: 'Shree Sai Financial Services',
    hubLocations: 'PUNE - MCRM5011',
    frName: 'Shree Sai Financial Services Pvt. Ltd.',
    frAddressWithPin: 'Baner, Balewadi Phata, Pune, Maharashtra 411045',
    frNumber: '9822041124',
    state: 'MAHARASHTRA',
    pinCode: '411045',
    despatchChallanNo: 'KVP-H-617',
    dispatchedViaCourierName: 'Blue Dart',
    docketNo: 'BL98345678',
    dispatchDate: '23-Nov-2026',
    deliveryStatusDate: '28-Nov-2026',
    remarks: 'In Transit',
    status: 'In Transit',
  },
  {
    id: 'rp-9',
    sn: 9,
    atmId: 'DX-DL-03102',
    siteId: 'ST-UP-NOI-00422',
    franchiseeName: 'Capital Cash Services',
    hubLocations: 'NOIDA - MCRM4022',
    frName: 'Capital Cash Management Pvt. Ltd.',
    frAddressWithPin: 'Sector 18, Noida, Uttar Pradesh 201301',
    frNumber: '9811098765',
    state: 'UTTAR PRADESH',
    pinCode: '201301',
    despatchChallanNo: 'KVP-H-618',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49567123',
    dispatchDate: '21-Nov-2026',
    deliveryStatusDate: '26-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-10',
    sn: 10,
    atmId: 'DX-RJ-04021',
    siteId: 'ST-RJ-JAI-00520',
    franchiseeName: 'Marwar Payments Hub',
    hubLocations: 'JAIPUR - MCRM5020',
    frName: 'Marwar ATM & Retail Network',
    frAddressWithPin: 'MI Road, Jayanti Market, Jaipur, Rajasthan 302001',
    frNumber: '9829054321',
    state: 'RAJASTHAN',
    pinCode: '302001',
    despatchChallanNo: 'KVP-H-619',
    dispatchedViaCourierName: 'Professional Couriers',
    docketNo: 'PC33901245',
    dispatchDate: '19-Nov-2026',
    deliveryStatusDate: '25-Nov-2026',
    remarks: 'Delivered',
    status: 'Delivered',
  },
  {
    id: 'rp-11',
    sn: 11,
    atmId: 'DX-WB-01831',
    siteId: 'ST-WB-KOL-00811',
    franchiseeName: 'Bengal Rural Payments',
    hubLocations: 'KOLKATA - MCRM8011',
    frName: 'Bengal Rural Payments Services',
    frAddressWithPin: 'Park Street, Kolkata, West Bengal 700016',
    frNumber: '9433018307',
    state: 'WEST BENGAL',
    pinCode: '700016',
    despatchChallanNo: 'KVP-H-620',
    dispatchedViaCourierName: 'Speed Post',
    docketNo: 'SP90123456',
    dispatchDate: '22-Nov-2026',
    deliveryStatusDate: '28-Nov-2026',
    remarks: 'Dispatched',
    status: 'Dispatched',
  },
  {
    id: 'rp-12',
    sn: 12,
    atmId: 'MCRM0618',
    siteId: 'ST-UP-VAR-00344',
    franchiseeName: 'Manoj Dubey',
    hubLocations: 'VARANASI - MCRM3044',
    frName: 'Kashi Cash Point',
    frAddressWithPin: 'Sigra, Cantt Road, Varanasi, U.P. 221002',
    frNumber: '9450012398',
    state: 'UTTAR PRADESH',
    pinCode: '221002',
    despatchChallanNo: 'KVP-H-621',
    dispatchedViaCourierName: 'DTDC',
    docketNo: 'Z49570189',
    dispatchDate: '24-Nov-2026',
    deliveryStatusDate: '29-Nov-2026',
    remarks: 'In Transit',
    status: 'In Transit',
  },
]

// Every demo ATM re-points at a real Site Master site in the same state (Site ID SITE-UP-0001 / ATM ID DXUP70007);
// franchisee name, address and PIN come from the Site Master so the record never disagrees with it.
const usedSites = new Set<string>()
const siteForLegacy = new Map<string, Site>()
function siteFor(legacyAtm: string, stateUpper: string): Site {
  const hit = siteForLegacy.get(legacyAtm)
  if (hit) return hit
  const free = (x: Site) => !usedSites.has(x.siteId)
  const s = pickSite(0, (x) => free(x) && x.state.toUpperCase() === stateUpper, free)
  usedSites.add(s.siteId)
  siteForLegacy.set(legacyAtm, s)
  return s
}
function toSiteMaster<
  T extends { atmId: string; siteId: string; franchiseeName: string; frAddressWithPin: string; state: string; pinCode: string },
>(r: T): T {
  if (!r.atmId) return r
  const s = siteFor(r.atmId, r.state)
  return {
    ...r,
    atmId: s.atmId,
    siteId: s.siteId,
    franchiseeName: franchiseNameOf(s),
    frAddressWithPin: `${s.address}, ${s.state} ${s.pin}`,
    state: s.state.toUpperCase(),
    pinCode: s.pin,
  }
}

export const KNOWN_ATMS = KNOWN_ATMS_RAW.map(toSiteMaster)
export const INITIAL_RP_ROLLS: RpRollRecord[] = INITIAL_RAW.map(toSiteMaster)

// v2: seed now references Site Master sites (old keys held module-specific IDs)
const STORAGE_KEY = 'dexter_rp_rolls_data.v2'
const DRAFT_STORAGE_KEY = 'dexter_rp_rolls_draft.v2'

export function getStoredRpRolls(): RpRollRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
      }
    }
  } catch (e) {
    console.error('Failed to load RP Rolls from storage', e)
  }
  return INITIAL_RP_ROLLS
}

export function saveStoredRpRolls(records: RpRollRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records))
  } catch (e) {
    console.error('Failed to save RP Rolls to storage', e)
  }
}

export function addRpRollRecord(newEntry: Omit<RpRollRecord, 'id' | 'sn'>): RpRollRecord {
  const current = getStoredRpRolls()

  // Find first empty row or append
  const emptyIndex = current.findIndex((r) => !r.atmId && !r.franchiseeName && !r.despatchChallanNo)

  const newRecord: RpRollRecord = {
    ...newEntry,
    id: `rp-${Date.now()}`,
    sn: emptyIndex !== -1 ? current[emptyIndex].sn : current.length + 1,
  }

  let updated: RpRollRecord[]
  if (emptyIndex !== -1) {
    updated = [...current]
    updated[emptyIndex] = newRecord
  } else {
    updated = [...current, newRecord]
  }

  saveStoredRpRolls(updated)
  return newRecord
}

export function getStoredDraft(): Partial<RpRollRecord> | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch (e) {
    console.error('Failed to load RP Rolls draft', e)
  }
  return null
}

export function saveStoredDraft(draft: Partial<RpRollRecord>): void {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch (e) {
    console.error('Failed to save RP Rolls draft', e)
  }
}

export function clearStoredDraft(): void {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY)
  } catch (e) {
    console.error('Failed to clear RP Rolls draft', e)
  }
}

export function resetStoredRpRolls(): RpRollRecord[] {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch (e) {
    console.error('Failed to reset RP Rolls', e)
  }
  return INITIAL_RP_ROLLS
}

// ── Backend (/ops-intel/rp-rolls) ───────────────────────────────────────
// API mode: records come from the server; the localStorage functions above stay the mock-mode path.
export const RP_API_STATUSES = ['Delivered', 'In Transit', 'Dispatched', 'Out for Delivery', 'Pending', 'Delayed', 'RTO'] as const
type ApiRp = {
  rpId: string
  atmId: string
  siteId: string
  frId: string
  franchiseeName: string
  hubLocation: string
  frAddressWithPin: string
  frNumber: string
  state: string
  pinCode: string
  despatchChallanNo: string
  courierName: string
  docketNo: string
  rolls: number
  dispatchDate: string
  deliveryStatus: string
  deliveryStatusDate: string
  remarks: string
  documentFileId?: string
  source?: string
  requestedDate?: string
  requestNote?: string
  machineType?: string
  mobile?: string
  podNumber?: string
}

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** '19-Nov-2026' / '19-Nov' / '19-11-2026' / '2026-11-19' → '2026-11-19' ('' when unparseable). */
export function rpDateToIso(s: string): string {
  const t = (s || '').trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  let m = t.match(/^(\d{1,2})[-/ .](\d{1,2})[-/ .](\d{4})$/)
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  m = t.match(/^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*(?:[-/ ](\d{4}))?$/)
  if (m) {
    const mi = MON.indexOf(m[2].toLowerCase())
    if (mi >= 0) return `${m[3] ?? new Date().getFullYear()}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  }
  return ''
}
const isoToRp = (iso: string) => {
  if (!iso) return ''
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}-${MON[Number(m) - 1]?.replace(/^./, (c) => c.toUpperCase()) ?? m}-${y}`
}

const fromApi = (r: ApiRp, sn: number): RpRollRecord => ({
  id: r.rpId,
  sn,
  atmId: r.atmId,
  siteId: r.siteId,
  franchiseeName: r.franchiseeName,
  hubLocations: r.hubLocation,
  frName: r.franchiseeName,
  frAddressWithPin: r.frAddressWithPin,
  frNumber: r.frNumber,
  state: r.state,
  pinCode: r.pinCode,
  despatchChallanNo: r.podNumber ?? r.despatchChallanNo,
  dispatchedViaCourierName: r.courierName,
  docketNo: r.docketNo,
  dispatchDate: isoToRp(r.dispatchDate),
  deliveryStatusDate: isoToRp(r.deliveryStatusDate),
  // the register shows the delivery status in the Remarks column (mock data convention)
  remarks: r.remarks || r.deliveryStatus,
  status: r.deliveryStatus,
  documentName: r.documentFileId,
  source: r.source,
  requestedDate: r.requestedDate ? isoToRp(r.requestedDate) : undefined,
  requestNote: r.requestNote,
  rolls: r.rolls,
  machineType: r.machineType || '',
  mobile: r.mobile || r.frNumber || '',
})

export const rpStore = createStore<RpRollRecord[]>('dexter.api.rprolls.v1', () => [])
export const rpLoader = createLoader('RP rolls', async () => {
  const items = await fetchAll<ApiRp>('/ops-intel/rp-rolls', { sort: 'dispatchDate' })
  rpStore.set(items.map((r, i) => fromApi(r, i + 1)))
})

/** API-aware create (mock mode → addRpRollRecord). Uploads the optional document first. */
export async function addRpRollRecordAsync(newEntry: Omit<RpRollRecord, 'id' | 'sn'>, file?: File | null): Promise<RpRollRecord> {
  if (!apiEnabled) return addRpRollRecord(newEntry)
  // explicit delivery status (v2 form, client UAT 16.12.2026) or, as before, a status typed in Remarks
  const remark = (newEntry.remarks || '').trim()
  const pick = (v?: string) =>
    RP_API_STATUSES.find(
      (x) =>
        x.toLowerCase() ===
        String(v ?? '')
          .trim()
          .toLowerCase(),
    )
  const status = pick(newEntry.status) ?? pick(remark)
  const dispatchDate = rpDateToIso(newEntry.dispatchDate)
  if (!dispatchDate) throw new Error('Dispatch date must be a date such as 19-Nov-2026')
  const r = await apiCall(async () => {
    const documentFileId = file ? (await uploadFile(file, { purpose: 'rp-rolls', entity: 'RpRoll' })).fileId : undefined
    return post<ApiRp>('/ops-intel/rp-rolls', {
      atmOrSite: newEntry.siteId || newEntry.atmId,
      hubLocation: newEntry.hubLocations,
      frAddressWithPin: newEntry.frAddressWithPin,
      frNumber: newEntry.frNumber,
      podNumber: newEntry.despatchChallanNo,
      courierName: newEntry.dispatchedViaCourierName,
      machineType: rpMachineOf(newEntry.machineType) || undefined,
      docketNo: newEntry.docketNo,
      dispatchDate,
      deliveryStatus: status ?? 'Dispatched',
      deliveryStatusDate: rpDateToIso(newEntry.deliveryStatusDate),
      remarks: status && remark.toLowerCase() === status.toLowerCase() ? '' : remark,
      documentFileId,
    })
  }, 'Could not save RP roll dispatch')
  const out = fromApi(r, rpStore.get().length + 1)
  rpStore.set((xs) => [...xs, out])
  return out
}

/** client UAT 15.12.2026: dak desk fills the dispatch of a franchise request / corrects a dispatch (PATCH, audited). */
export type RpDispatchPatch = {
  despatchChallanNo?: string
  podNumber?: string
  courierName?: string
  docketNo?: string
  dispatchDate?: string
  deliveryStatus?: string
  deliveryStatusDate?: string
  remarks?: string
  hubLocation?: string
  machineType?: string
  frAddressWithPin?: string
  frNumber?: string
}
/** keepEmpty: fields sent even when '' (the edit form clears a remark / POD number). */
export async function updateRpRollAsync(id: string, p: RpDispatchPatch, keepEmpty: (keyof RpDispatchPatch)[] = []): Promise<void> {
  const body = Object.fromEntries(
    Object.entries(p).filter(([k, v]) => v !== undefined && (v !== '' || keepEmpty.includes(k as keyof RpDispatchPatch))),
  )
  await apiCall(() => patch<ApiRp>(`/ops-intel/rp-rolls/${encodeURIComponent(id)}`, body), 'Could not update the RP roll dispatch')
  await rpLoader.reload()
}

/** One record for the edit form (`/operations/rp-rolls/entry?id=…`): server in API mode, the browser sheet otherwise. */
export async function getRpRollAsync(id: string): Promise<RpRollRecord | undefined> {
  if (!apiEnabled) return getStoredRpRolls().find((r) => r.id === id)
  const hit = rpStore.get().find((r) => r.id === id)
  const r = await apiCall(() => get<ApiRp>(`/ops-intel/rp-rolls/${encodeURIComponent(id)}`), 'Could not load the RP roll dispatch')
  return fromApi(r, hit?.sn ?? 0)
}

/** Mock mode edit (browser sheet): replaces the record with the same id. */
export function updateRpRollLocal(id: string, p: Partial<RpRollRecord>): void {
  saveStoredRpRolls(getStoredRpRolls().map((r) => (r.id === id ? { ...r, ...p } : r)))
}

/** client 13.12.2026: bulk upload. Sheet columns as in the RP rolls export / sample CSV (header row first). */
export type RpBulkResult = { total: number; created: string[]; errors: { line: number; message: string }[] }
export async function bulkUploadRpRollsAsync(fileName: string, grid: string[][]): Promise<RpBulkResult> {
  const [head = [], ...body] = grid.filter((r) => r.some((c) => c.trim()))
  const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '')
  const col = (...names: string[]) => head.findIndex((h) => names.map(norm).includes(norm(h)))
  const at = {
    atm: col('ATM ID', 'Site ID'),
    hub: col('Hub Locations', 'Hub Location'),
    addr: col('FR Address with PIN Code'),
    num: col('FR Number'),
    challan: col('POD Number', 'POD No', 'Despatch Challan No', 'Despatch Challan', 'Despatch Challan No.'),
    courier: col('Logistic Name', 'Logistics Company', 'Dispatched Via Courier Name', 'Courier Name'),
    docket: col('Docket No', 'Docket No.', 'Docket Number'),
    disp: col('Dispatch Date'),
    del: col('Delivery Status (Date)', 'Delivery Date'),
    status: col('Current Status', 'Status / Remarks', 'Remarks', 'Delivery Status'),
    machine: col('Machine Type'),
    addr2: col('Delivery Address'),
    num2: col('Mobile'),
  }
  if (at.atm < 0) throw new Error('The sheet needs an "ATM ID" column (download the sample CSV for the layout)')
  const v = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const rows = body.map((r) => {
    const remark = v(r, at.status)
    const status = RP_API_STATUSES.find((x) => x.toLowerCase() === remark.toLowerCase())
    return {
      atmOrSite: v(r, at.atm),
      hubLocation: v(r, at.hub),
      frAddressWithPin: v(r, at.addr) || v(r, at.addr2),
      frNumber: v(r, at.num) || v(r, at.num2),
      podNumber: v(r, at.challan),
      ...(v(r, at.machine) ? { machineType: rpMachineOf(v(r, at.machine)) || v(r, at.machine) } : {}),
      courierName: v(r, at.courier),
      docketNo: v(r, at.docket),
      dispatchDate: rpDateToIso(v(r, at.disp)),
      deliveryStatus: status ?? 'Dispatched',
      deliveryStatusDate: rpDateToIso(v(r, at.del)),
      remarks: status ? '' : remark,
    }
  })
  if (!rows.length) throw new Error('The sheet has no data rows')
  if (!apiEnabled) throw new Error('Bulk upload needs the server connection')
  const res = await apiCall(() => post<RpBulkResult>('/ops-intel/rp-rolls/bulk', { fileName, rows }), 'Could not upload the RP rolls sheet')
  await rpLoader.reload()
  return res
}

/** Soft delete (Super Admin / Admin): DELETE /ops-intel/rp-rolls/:id {reason} — hidden from the list, kept + audited. */
export async function deleteRpRollAsync(id: string, reason: string): Promise<void> {
  await apiCall(() => del(`/ops-intel/rp-rolls/${encodeURIComponent(id)}`, { reason: reason.trim() }), 'Could not delete RP roll dispatch')
  rpStore.set((xs) => xs.filter((x) => x.id !== id))
}
