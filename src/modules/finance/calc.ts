// Live calculation preview for the finance forms. Same formulas as the server hooks (gst/index.ts gstMaths,
// salary/index.ts salaryMaths, staffexpense/index.ts prepare, tdscompliance/index.ts prepare), in integer paise.
// The server recalculates on save; these values are only shown, never sent (they are server-calculated fields).
import { pctOf } from './lib'

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0)

export function gstCalc(d: Record<string, any>) {
  const basic = n(d.basicAmount)
  const rate = d.gstRatePct === undefined || d.gstRatePct === null || d.gstRatePct === '' ? 18 : n(d.gstRatePct)
  const igst = d.interState ? pctOf(basic, rate) : 0
  const half = d.interState ? 0 : pctOf(basic, rate / 2)
  const invoiceAmount = basic + igst + 2 * half + n(d.roundOff)
  const totalDeductions =
    n(d.tds) + n(d.cashShortageDeduction) + n(d.disputeDeduction) + n(d.chargebackDeduction) + n(d.gstRelatedDeduction)
  return { cgst: half, sgst: half, igst, invoiceAmount, totalDeductions, netAmount: Math.max(0, invoiceAmount - totalDeductions) }
}

export function salaryCalc(d: Record<string, any>) {
  const grossSalary = n(d.basicSalary) + n(d.hra) + n(d.specialAllowance) + n(d.conveyance)
  const totalDeductions = n(d.pfDeduction) + n(d.esiDeduction) + n(d.profTax) + n(d.tdsDeduction) + n(d.otherDeductions)
  return { grossSalary, totalDeductions, netSalary: Math.max(0, grossSalary - totalDeductions) }
}

export function expenseCalc(d: Record<string, any>) {
  const approved = d.approvedAmount === undefined || d.approvedAmount === null ? n(d.billAmount) : n(d.approvedAmount)
  return { reimbursementAmount: Math.max(0, approved - n(d.deductionAmount)) }
}

export function tdsCalc(d: Record<string, any>) {
  return { tdsDeducted: pctOf(n(d.annualWithdrawal), n(d.tdsRate)) }
}

/** Calculated amounts that a user with the Finance Edit right may override with a reason (server: `overridable`). */
export const OVERRIDABLE: Record<string, readonly string[]> = {
  'gst-invoices': ['cgst', 'sgst', 'igst', 'invoiceAmount', 'totalDeductions', 'netAmount'],
  salaries: ['grossSalary', 'totalDeductions', 'netSalary'],
  'staff-expenses': ['reimbursementAmount'],
  'tds-compliance': ['tdsDeducted'],
}

/** Register key → live values of its server-calculated fields. */
export const CALC: Record<string, (d: Record<string, any>) => Record<string, number>> = {
  'gst-invoices': gstCalc,
  salaries: salaryCalc,
  'staff-expenses': expenseCalc,
  'tds-compliance': tdsCalc,
}
