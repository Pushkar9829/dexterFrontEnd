// Mock data store and hooks for Settlement Bank modules:
// 1. Account Mapping (WLA, Axis Indent, ICICI)
// 2. A/C Change Request (Settlement Account & Payout Account)
// 3. Account Opening

import { useState, useEffect } from 'react'
import { apiEnabled, finLoader, finSave, type FinCfg } from './financeApi'
import { franchiseNameOf, siteAt } from '@/lib/sites'

// Seed rows take their Site ID / ATM ID / franchise from the common Site Master (no module-specific ID formats)
function withSite<T extends { atmId: string; siteId?: string; franchiseeName: string }>(rec: T, i: number): T {
  const site = siteAt(i)
  return { ...rec, siteId: site.siteId, atmId: site.atmId, franchiseeName: franchiseNameOf(site) || rec.franchiseeName }
}

/* ==========================================================================
   1. ACCOUNT MAPPING
   ========================================================================== */

export interface UploadedDoc {
  id: string
  docType: string
  fileName: string
  uploadedOn: string
}

/* ==========================================================================
   2. A/C CHANGE REQUEST (SETTLEMENT ACCOUNT & PAYOUT ACCOUNT)
   ========================================================================== */

export interface AccountChangeParticulars {
  nameAsPerBank: string
  bankName: string
  accountNumber: string
  ifscCode: string
  nameOnPan: string
  panNo: string
  aadhaarLinkedMobile: string
  emailId: string
  reasonForChange: string
}

export interface AcChangeRequestRecord {
  id: string
  atmId: string
  hpyCode?: string
  siteId?: string
  franchiseeName: string
  mobileNo: string
  emailId?: string
  requestDate: string

  // Section 1: Type of Account with HPY: Settlement Account
  settlementExisting: AccountChangeParticulars
  settlementNew: AccountChangeParticulars

  // Section 2: Type of Account with HPY: Payout Account
  hasPayoutChange: boolean
  payoutExisting: AccountChangeParticulars
  payoutNew: AccountChangeParticulars

  // Documents & Notes
  documents: UploadedDoc[]
  note?: string

  // Status & Actions
  status: 'Approved' | 'Pending' | 'Under Review' | 'Rejected'
  actionDate?: string
  actionRemarks?: string
}

export const INITIAL_CHANGE_REQUESTS: AcChangeRequestRecord[] = [
  {
    id: 'CR-2026-001',
    atmId: 'DX-UP-02391',
    hpyCode: 'HPY-9921408',
    siteId: 'ST-UP-MNP-00142',
    franchiseeName: 'Ranjeet Pal',
    mobileNo: '8126817131',
    emailId: 'ranjeetpal.mainpuri@gmail.com',
    requestDate: '2026-10-24',
    settlementExisting: {
      nameAsPerBank: 'Ranjeet Pal & Shikha Pal',
      bankName: 'Axis Indent Account',
      accountNumber: '91802008765432',
      ifscCode: 'UTIB0000240',
      nameOnPan: 'Ranjeet Pal',
      panNo: 'CSPP1214179E',
      aadhaarLinkedMobile: '8126817131',
      emailId: 'ranjeetpal.mainpuri@gmail.com',
      reasonForChange: 'Axis Bank does not provide full cash daily.',
    },
    settlementNew: {
      nameAsPerBank: 'Ranjeet Pal',
      bankName: 'HDFC Bank',
      accountNumber: '502000622323610',
      ifscCode: 'HDFC0003925',
      nameOnPan: 'Ranjeet Pal',
      panNo: 'CSPP1214179E',
      aadhaarLinkedMobile: '8126817131',
      emailId: 'ranjeetpal.mainpuri@gmail.com',
      reasonForChange: 'Axis Bank does not provide full cash daily.',
    },
    hasPayoutChange: false,
    payoutExisting: {
      nameAsPerBank: 'Ranjeet Pal',
      bankName: 'BANK OF INDIA',
      accountNumber: '770310110005160',
      ifscCode: 'BKID0007703',
      nameOnPan: 'Ranjeet Pal',
      panNo: 'CSPP1214179E',
      aadhaarLinkedMobile: '8126817131',
      emailId: 'ranjeetpal.mainpuri@gmail.com',
      reasonForChange: 'There are no changes in the payout account.',
    },
    payoutNew: {
      nameAsPerBank: 'NA',
      bankName: 'NA',
      accountNumber: 'NA',
      ifscCode: 'NA',
      nameOnPan: 'NA',
      panNo: 'NA',
      aadhaarLinkedMobile: 'NA',
      emailId: 'NA',
      reasonForChange: 'NA',
    },
    documents: [
      { id: 'cr-doc-1', docType: 'Cancelled Cheque', fileName: 'hdfc_cheque_ranjeet.pdf', uploadedOn: '24-10-2026' },
      { id: 'cr-doc-2', docType: 'PAN Card Copy', fileName: 'pan_ranjeet_pal.pdf', uploadedOn: '24-10-2026' },
      { id: 'cr-doc-3', docType: 'Bank Statement', fileName: 'boi_statement.pdf', uploadedOn: '24-10-2026' },
    ],
    note: 'Franchisee requested quick settlement routing to avoid cash out during peak daily transactions.',
    status: 'Pending',
    actionRemarks: 'Pending review by Regional Ops Lead',
  },
  {
    id: 'CR-2026-002',
    atmId: 'DX-MH-01482',
    hpyCode: 'HPY-4491023',
    siteId: 'ST-MH-PUN-00124',
    franchiseeName: 'Rameshwar Kulkarni',
    mobileNo: '98220 41765',
    emailId: 'rameshwar.kulkarni@gmail.com',
    requestDate: '2026-10-26',
    settlementExisting: {
      nameAsPerBank: 'Rameshwar Kulkarni & Associates',
      bankName: 'Bank of Maharashtra',
      accountNumber: '20045123987',
      ifscCode: 'MAHB0000123',
      nameOnPan: 'Rameshwar S Kulkarni',
      panNo: 'ABCDE1234F',
      aadhaarLinkedMobile: '98220 41765',
      emailId: 'rameshwar.kulkarni@gmail.com',
      reasonForChange: 'Old branch relocated far from ATM site location.',
    },
    settlementNew: {
      nameAsPerBank: 'Rameshwar Kulkarni',
      bankName: 'ICICI Bank',
      accountNumber: '000405012345',
      ifscCode: 'ICIC0000004',
      nameOnPan: 'Rameshwar S Kulkarni',
      panNo: 'ABCDE1234F',
      aadhaarLinkedMobile: '98220 41765',
      emailId: 'rameshwar.kulkarni@gmail.com',
      reasonForChange: 'Direct nodal sweep facilities at new ICICI branch.',
    },
    hasPayoutChange: true,
    payoutExisting: {
      nameAsPerBank: 'Rameshwar Kulkarni',
      bankName: 'Bank of Maharashtra',
      accountNumber: '20045123987',
      ifscCode: 'MAHB0000123',
      nameOnPan: 'Rameshwar S Kulkarni',
      panNo: 'ABCDE1234F',
      aadhaarLinkedMobile: '98220 41765',
      emailId: 'rameshwar.kulkarni@gmail.com',
      reasonForChange: 'Consolidating payout account to match settlement bank.',
    },
    payoutNew: {
      nameAsPerBank: 'Rameshwar Kulkarni',
      bankName: 'ICICI Bank',
      accountNumber: '000405012345',
      ifscCode: 'ICIC0000004',
      nameOnPan: 'Rameshwar S Kulkarni',
      panNo: 'ABCDE1234F',
      aadhaarLinkedMobile: '98220 41765',
      emailId: 'rameshwar.kulkarni@gmail.com',
      reasonForChange: 'Consolidating payout account to match settlement bank.',
    },
    documents: [
      { id: 'cr-doc-4', docType: 'Cancelled Cheque', fileName: 'icici_cheque_kulkarni.pdf', uploadedOn: '26-10-2026' },
      { id: 'cr-doc-5', docType: 'Passbook Copy', fileName: 'passbook_kulkarni.pdf', uploadedOn: '26-10-2026' },
    ],
    note: 'Verified with penny drop and signature verification.',
    status: 'Approved',
    actionDate: '2026-10-27',
    actionRemarks: 'Verified and approved by Finance Controller',
  },
  {
    id: 'CR-2026-003',
    atmId: 'DX-GJ-02988',
    hpyCode: 'HPY-7734102',
    siteId: 'ST-GJ-AHM-00445',
    franchiseeName: 'Bhavin Patel',
    mobileNo: '98250 99887',
    emailId: 'bhavin.patel@gujfinance.com',
    requestDate: '2026-10-28',
    settlementExisting: {
      nameAsPerBank: 'Bhavin Patel & Sons',
      bankName: 'State Bank of India',
      accountNumber: '20194857610',
      ifscCode: 'SBIN0000012',
      nameOnPan: 'Bhavin Patel',
      panNo: 'BVPPT7712M',
      aadhaarLinkedMobile: '98250 99887',
      emailId: 'bhavin.patel@gujfinance.com',
      reasonForChange: 'Reconstitution of franchisee partnership firm.',
    },
    settlementNew: {
      nameAsPerBank: 'Bhavin Patel Enterprise',
      bankName: 'Kotak Mahindra Bank',
      accountNumber: '7812903456',
      ifscCode: 'KKBK0000812',
      nameOnPan: 'Bhavin Patel',
      panNo: 'BVPPT7712M',
      aadhaarLinkedMobile: '98250 99887',
      emailId: 'bhavin.patel@gujfinance.com',
      reasonForChange: 'Updated business current account opened at Kotak.',
    },
    hasPayoutChange: false,
    payoutExisting: {
      nameAsPerBank: 'Bhavin Patel',
      bankName: 'State Bank of India',
      accountNumber: '20194857610',
      ifscCode: 'SBIN0000012',
      nameOnPan: 'Bhavin Patel',
      panNo: 'BVPPT7712M',
      aadhaarLinkedMobile: '98250 99887',
      emailId: 'bhavin.patel@gujfinance.com',
      reasonForChange: 'There are no changes in the payout account.',
    },
    payoutNew: {
      nameAsPerBank: 'NA',
      bankName: 'NA',
      accountNumber: 'NA',
      ifscCode: 'NA',
      nameOnPan: 'NA',
      panNo: 'NA',
      aadhaarLinkedMobile: 'NA',
      emailId: 'NA',
      reasonForChange: 'NA',
    },
    documents: [{ id: 'cr-doc-6', docType: 'Bank Statement Copy', fileName: 'kotak_statement.pdf', uploadedOn: '28-10-2026' }],
    note: 'Legal deed copy pending submission.',
    status: 'Under Review',
    actionRemarks: 'Awaiting amended franchisee agreement copy',
  },
]

let changeRequestsStore = apiEnabled ? [] : INITIAL_CHANGE_REQUESTS.map(withSite)
let changeRequestsListeners: Array<() => void> = []
const setChangeRequests = (l: AcChangeRequestRecord[]) => {
  changeRequestsStore = l
  changeRequestsListeners.forEach((x) => x())
}
const CR_STATUS: Record<string, AcChangeRequestRecord['status']> = {
  Draft: 'Pending',
  Submitted: 'Under Review',
  Approved: 'Approved',
  Rejected: 'Rejected',
}
const EMPTY_PART: AccountChangeParticulars = {
  nameAsPerBank: '',
  bankName: '',
  accountNumber: '',
  ifscCode: '',
  nameOnPan: '',
  panNo: '',
  aadhaarLinkedMobile: '',
  emailId: '',
  reasonForChange: '',
}
const partOut = (p?: Partial<AccountChangeParticulars>) => {
  if (!p) return undefined
  const o = Object.fromEntries(
    Object.entries(p)
      .filter(([, v]) => typeof v === 'string' && v.trim() !== '')
      .map(([k, v]) => [k, String(v).trim()]),
  )
  return Object.keys(o).length ? o : undefined
}
/** API mode: A/C change requests ↔ /finance/ac-change-requests (supporting document file ids are required by the server). */
export const acChangeCfg: FinCfg<AcChangeRequestRecord> = {
  key: 'ac-change-requests',
  label: 'A/C change request',
  get: () => changeRequestsStore,
  set: setChangeRequests,
  fields: ['franchiseeName', 'mobileNo', 'emailId', 'requestDate', 'hasPayoutChange', 'note'],
  dates: ['requestDate'],
  dateOut: 'iso',
  statusField: 'status',
  fromExtra: (r) => ({
    status: CR_STATUS[r.status] ?? 'Pending',
    settlementExisting: { ...EMPTY_PART, ...((r.data.settlementExisting as object) ?? {}) },
    settlementNew: { ...EMPTY_PART, ...((r.data.settlementNew as object) ?? {}) },
    payoutExisting: { ...EMPTY_PART, ...((r.data.payoutExisting as object) ?? {}) },
    payoutNew: { ...EMPTY_PART, ...((r.data.payoutNew as object) ?? {}) },
    hasPayoutChange: Boolean(r.data.hasPayoutChange),
    documents: ((r.data.documentFileIds as string[]) ?? []).map((id) => ({ id, docType: 'Document', fileName: id, uploadedOn: '' })),
    actionDate: (r as { approvedAt?: string }).approvedAt?.slice(0, 10),
    actionRemarks: r.rejectReason,
  }),
  toExtra: (f) => ({
    hasSettlementChange: Boolean(partOut(f.settlementNew)),
    settlementExisting: partOut(f.settlementExisting),
    settlementNew: partOut(f.settlementNew),
    payoutExisting: f.hasPayoutChange ? partOut(f.payoutExisting) : undefined,
    payoutNew: f.hasPayoutChange ? partOut(f.payoutNew) : undefined,
    documentFileIds: f.documents.map((d) => d.id).filter((id) => /^FIL-\d+$/.test(id)),
  }),
}

export function useAcChangeRequests() {
  finLoader(acChangeCfg).use()
  const [data, setData] = useState<AcChangeRequestRecord[]>(changeRequestsStore)
  useEffect(() => {
    const listener = () => setData([...changeRequestsStore])
    changeRequestsListeners.push(listener)
    return () => {
      changeRequestsListeners = changeRequestsListeners.filter((l) => l !== listener)
    }
  }, [])
  return data
}

export function addAcChangeRequest(record: Omit<AcChangeRequestRecord, 'id'>) {
  const newRecord: AcChangeRequestRecord = {
    ...record,
    id: `CR-2026-${Date.now().toString().slice(-3)}`,
  }
  changeRequestsStore = [newRecord, ...changeRequestsStore]
  changeRequestsListeners.forEach((l) => l())
  if (apiEnabled) void finSave(acChangeCfg, undefined, newRecord)
  return newRecord
}

/* ==========================================================================
   3. ACCOUNT OPENING
   ========================================================================== */
