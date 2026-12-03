// HRMS expense claims (backend /hrms/expenses): types, labels and form options shared by the list, record and form.
export type Segment = 'Office' | 'Field' | 'Other'
export type ClaimStatus = 'Draft' | 'Pending' | 'Approved' | 'Rejected'
export type Stage = 'Senior' | 'HR' | 'Admin' | 'Finance'
export type PaymentMode = 'UPI' | 'Cash' | 'Card' | 'Net Banking'
export type ClaimItem = {
  itemId?: string; date: string; category: string; purpose: string; vendorRef?: string; amountPaise: number; paymentMode: PaymentMode
  receiptName?: string; receiptFileId?: string; remarks?: string; route?: string; travelMode?: string; km?: number
}
export type Claim = {
  claimNo: string; segment: Segment; source: string; refId?: string; empName: string; empCode: string; department: string; month: string
  claimantUserId?: string; createdBy?: string
  items: ClaimItem[]; amountPaise: number; stage: Stage; status: ClaimStatus
  approvals: { stage: string; decision: string; by: string; at: string; remark?: string }[]
  submittedAt?: string; decidedBy?: string; decidedAt?: string; createdAt: string
}

export const SEGMENTS: Segment[] = ['Office', 'Field', 'Other']
export const SEGMENT_LABEL: Record<Segment, string> = { Office: 'Office expenses', Field: 'Field staff expenses', Other: 'Other staff expenses' }
export const SEGMENT_TONE: Record<Segment, string> = { Office: 'sky', Field: 'teal', Other: 'violet' }
export const STAGES: Stage[] = ['Senior', 'HR', 'Admin', 'Finance']
export const SOURCES = ['Self', 'Courier', 'Field', 'Office', 'Other']
export const PAYMENT_MODES: PaymentMode[] = ['UPI', 'Cash', 'Card', 'Net Banking']
export const CLAIM_TONE: Record<ClaimStatus, string> = { Draft: 'neutral', Pending: 'warning', Approved: 'success', Rejected: 'danger' }
export const claimStatusLabel = (c: Pick<Claim, 'status' | 'stage'>) => (c.status === 'Pending' ? `Awaiting ${c.stage}` : c.status)

/** Expense heads used across the company (same list as the current screen's expense master). */
export const EXPENSE_HEADS = [
  'Accommodation Expenses', 'Client Meeting Expenses', 'Courier & Postage Expenses', 'Field Miscellaneous Expenses', 'Field Refreshments',
  'Field Visit Conveyance', 'Fuel & Vehicle Running Expenses', 'Hospitality Expenses', 'Incentive', 'Local Transportation (Auto/Taxi/Bus)',
  'Office Utilities', 'Office Stationery', 'Speed Post', 'Recharge (Mobile/Internet)', 'Office Supplies', 'ATM Hardware Maintenance',
  'Toll & Parking Charges', 'Vehicle Repair & Service', 'Staff Welfare & Tea', 'Printing & Photocopying', 'Bank & Demand Draft Charges',
  'Legal Notarization & Stamp Fees', 'Emergency Site Consumables', 'Other Operational Expenses',
]
/** Office-claim categories and field travel modes offered by the current "add expense" dialog. */
export const OFFICE_CATEGORIES = ['Speed Post', 'Recharge', 'Office Supplies', 'Courier', 'Stationery', 'Office Utilities']
export const TRAVEL_MODES = ['Petrol / Fuel', 'Local Travel', 'Intercity Travel', 'Accommodation', 'Daily Allowance (DA)']
