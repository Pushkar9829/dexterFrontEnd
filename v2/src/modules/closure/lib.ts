// Site Closure & FNF Settlement — shared types + helpers (server: wt-be/src/modules/closure).
export type ClosureStatus = 'Under Closure' | 'Cheques Returned' | 'FNF Pending' | 'Closed' | 'Cancelled'
export type ReturnStatus = 'Return Dispatched' | 'In Transit' | 'Returned to FR' | 'Dak Returned'
export type ChecklistItem = { key: string; label: string; auto: boolean; done: boolean; at?: string; by?: string; remark?: string }
export type ChequeReturn = {
  returnId: string; chequeRecordId: string; sn: number; chequeNumber: string; bankName: string; accountNumber: string; recordSiteId: string
  dakId: string; awb: string; courier: string; dispatchDate: string; sentBy: string; sentByCode: string; status: ReturnStatus; deliveredOn?: string; returnReason?: string; at: string; by: string
}
export type FnfLine = { lineId: string; source: 'System' | 'Manual'; head: string; ref?: string; amountPaise: number; remark?: string }
export type Fnf = {
  sdReceivedPaise: number; sdRefundedPaise: number; sdNetPaise: number; sdRecords: string[]; outstanding: FnfLine[]; deductions: FnfLine[]
  outstandingPaise: number; deductionsPaise: number; netPaise: number; direction: 'Payable to FR' | 'Recoverable from FR' | 'Nil'; remark?: string; calculatedByName: string; calculatedAt: string; version: number
}
export type Payment = { direction: string; date: string; amountPaise: number; utr: string; mode: string; proof?: { fileId: string; name: string }; remark?: string; byName: string; at: string }
export type Approval = { status: 'Pending' | 'Approved' | 'Rejected'; requestedByName: string; requestedAt: string; note?: string; decidedByName?: string; decidedAt?: string; remark?: string }
export type Closure = {
  closureId: string; siteId: string; atmId: string; frId: string; franchiseName: string; location: string; state: string; district: string; siteType: string; priorLifecycle?: string
  reason: string; reasonDetail: string; closureDate: string; remarks: string; status: ClosureStatus; checklist: ChecklistItem[]; chequeReturns: ChequeReturn[]; noChequesReason?: string
  fnf?: Fnf; payment?: Payment; approval?: Approval; closedAt?: string; cancelReason?: string; timeline?: { at: string; by: string; action: string; note?: string }[]
  createdByName: string; createdAt: string; pending?: string[]
}
export type Meta = { statuses: ClosureStatus[]; reasons: string[]; checklist: { key: string; label: string; auto: boolean }[]; returnStatuses: ReturnStatus[]; outstandingHeads: string[]; deductionHeads: string[]; paymentModes: string[]; utrModes: string[] }
export type Page<T> = { items: T[]; total: number; page: number; limit: number }

export const STATUS_TONE: Record<string, string> = {
  'Under Closure': 'warning', 'Cheques Returned': 'info', 'FNF Pending': 'violet', Closed: 'success', Cancelled: 'neutral',
  'Return Dispatched': 'info', 'In Transit': 'sky', 'Returned to FR': 'success', 'Dak Returned': 'danger', Held: 'neutral',
  Pending: 'warning', Approved: 'success', Rejected: 'danger',
}
export const BASE = '/projects/site-closure'
/** ₹ text → integer paise ('' → NaN). */
export const toPaise = (v: string) => (v.trim() === '' ? NaN : Math.round(Number(v.replace(/,/g, '')) * 100))
export const inr = (p?: number | null) => (p == null ? '—' : `₹${(p / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`)
export const ddmmyyyy = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '—')
