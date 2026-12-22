// One config per finance register: list columns, filters, CSV columns and the form. Field keys are the backend
// `data.*` keys (money in paise, dates ISO), so nothing is converted on the way in or out. Option lists are the
// backend's own enums (finance/*/index.ts); free-text where the backend has no list.
import { REGISTER_PATH } from './registerPaths'
import type { ReactNode } from 'react'
import { StatusBadge } from '@/ds/StatusBadge'
import { Badge } from '@/ds/ui'
import { STATUS, statusLabel, currentFy, day, fyOptions, getPath, inr, monthLabel, type FinRec } from './lib'
import type { CategoryItem, SiteAccounts, SiteInfo } from './lookup'
import { todayIso } from '@/lib/format'

export type FieldType =
  | 'text'
  | 'upper'
  | 'textarea'
  | 'number'
  | 'money'
  | 'signedMoney'
  | 'date'
  | 'time'
  | 'month'
  | 'select'
  | 'combo'
  | 'bool'
  | 'employee'
  | 'file'
  | 'files'
  | 'kyc'
/** Option sources for `combo` fields (a dropdown with "Other" for values outside the list). */
export type OptionSource = 'banks' | 'states' | 'clfBanks' | 'hpy' | 'plans' | 'payeeCategories' | 'payeeAccounts'
export type Field = {
  key: string // data path ("settlementNew.bankName")
  /** Keep the value (it is still sent and validated) but draw no input, e.g. a type already chosen before the form opened. */
  hideInput?: (d: Record<string, any>) => boolean // eslint-disable-line @typescript-eslint/no-explicit-any
  label: string
  type?: FieldType
  options?: readonly (string | number)[]
  /** option list for `combo` */
  source?: OptionSource
  /** admin-editable master (System Configuration › Masters) the options come from; `options` is only its fallback */
  master?: string
  /** labels for select options (e.g. TDS rate 2 → "2%") */
  optionLabel?: (o: string | number) => string
  required?: boolean
  /** required only in some cases (e.g. per mapping type) */
  requiredIf?: (d: Record<string, any>) => boolean
  hint?: string
  half?: boolean
  /** shown read-only (server-calculated or filled from a master) */
  computed?: boolean
  showIf?: (d: Record<string, any>) => boolean
  placeholder?: string
  /** label that depends on the data (e.g. "Axis SOL ID") */
  labelFor?: (d: Record<string, any>) => string
  /** look the value up in the masters when it is entered */
  lookup?: 'site' | 'hpy' | 'franchise'
  /** optional field with a format the server checks (PAN, IFSC, mobile, date…): it cannot be emptied once saved */
  noBlank?: boolean
  /** vendor KYC: the fixed three-person table of Sumit's form (no add / remove rows) */
  fixedRows?: boolean
  /** draw a select as a row of tab buttons (Sumit's WLA | Axis Indent | ICICI switcher) */
  tabs?: boolean
  /** document types offered when uploading (stored as the file's purpose) — offline fallback of the master list */
  docTypes?: readonly string[]
  /** Masters: the 'financeDocTypes' list (meta.lists tag) this upload offers — admin-editable on Setup › Masters */
  docList?: string
  /** IFSC field: on entry fetch the bank / branch into these data keys (UAT 07.12.2026 §6) */
  ifscFill?: { bank?: string; branch?: string }
  /** input length (e.g. 18 for an account number) and digits-only keyboard */
  maxLength?: number
  numeric?: boolean
  /** read-only value shown as a link (e.g. the account mapping record an ICICI SR used) */
  linkTo?: (v: string) => string
}
export type Section = {
  title: string
  titleFor?: (d: Record<string, any>) => string
  description?: string
  fields: Field[]
  /** Sumit's A/C change request: draw the fields as a Particulars | Existing | New table (`${existing}.x` beside `${next}.x`),
   *  the `${next}.reasonForChange` row across both columns; `toggle` = a checkbox in the header that turns the New column on */
  compare?: { existing: string; next: string; nextHeader: (d: Record<string, any>) => string; toggle?: { key: string; label: string } }
} // eslint-disable-line @typescript-eslint/no-explicit-any
/**
 * List filter. `server` filters go to the API as exact `data.<key>` matches (engine filterFields); the others are
 * applied in the browser over every record the server returns for the rest of the query (contains, case-insensitive).
 */
export type Filter = {
  key: string
  label: string
  type?: 'select' | 'text' | 'month' | 'dateRange'
  options?: readonly string[] | 'banks' | 'states' | 'clfBanks' | 'departments' | 'fy'
  /** admin-editable master the options come from (`options` = fallback) */
  master?: string
  server?: boolean
  /** data paths matched in the browser (default: the key); '@atmId' / '@siteId' for the record's site */
  paths?: string[]
  /** value the list opens with when the URL has none ('all' in the URL = no filter) */
  initial?: () => string
  allLabel?: string
}
export type Column = {
  key: string
  header: string
  cell: (r: FinRec) => ReactNode
  align?: 'right'
  csv?: (r: FinRec) => string
  /** two-line cells: each line is its own CSV column */
  csvCols?: [string, (r: FinRec) => string][]
  /** server sort path (`sort` query) */
  sortKey?: string
}
export type GroupKey = 'gst' | 'bank' | 'hr' | 'tds'
export type Kpi = {
  label: string
  hint: string
  icon: string
  tone: 'warning' | 'info' | 'danger' | 'success' | 'brand' | 'neutral'
  query: Record<string, string>
}
/** What auto-fill knows when an ATM / site / franchise is entered. */
export type AutoCtx = {
  site?: SiteInfo | null
  frName?: string
  franchise?: { name?: string; state?: string; city?: string } | null
  gst?: Record<string, any> | null
  last?: FinRec | null
  accounts?: SiteAccounts | null
  plans?: CategoryItem[]
}
/** Payment status that can be set from the list on drafts (PATCH), as in the current app. */
export type PaymentCfg = {
  statuses: readonly string[]
  paid: string
  unpaid: string
  needsDate?: boolean
  needsUtr: boolean
  amountKey?: string
}

export type Register = {
  key: string // backend module key
  title: string // list title
  singular: string
  /** label of the list's New button (default "New <singular>") */
  newLabel?: string
  icon: string
  list: string // list path
  recordBase: string // record path prefix (`${recordBase}/new`, `${recordBase}/:id`)
  group?: GroupKey
  site: 'required' | 'none'
  search: string
  filters: Filter[]
  columns: Column[]
  /** extra CSV-only columns appended after the visible ones */
  csvExtra?: [string, (r: FinRec) => string][]
  sections: Section[]
  defaults: () => Record<string, any>
  /** fields the server fills (shown on the record, never sent) */
  serverFields?: string[]
  /** one-line summary for the record header */
  summary?: (r: FinRec) => string
  kpis?: Kpi[]
  defaultSort?: string
  /** fill empty fields from the masters (only empty fields are filled; server-filled ones always) */
  autofill?: (ctx: AutoCtx, d: Record<string, any>) => Record<string, any>
  payment?: PaymentCfg
  /** Reports & MIS list path, title and subtitle */
  reportList?: string
  reportTitle?: string
  reportSubtitle?: string
  /** data key of the financial year, for legacy "26-27" handling in the duplicate check */
  fyKey?: string
  /** client duplicate check (the server compares the FY text exactly, so "26-27" and "2026-27" would not clash) */
  unique?: { fields: string[]; message: string }
  /** extra checks before submit (field key → message) */
  validate?: (d: Record<string, any>) => Record<string, string>
  /** adjust the data after a change (e.g. copy the settlement account into the payout account) */
  onChange?: (prev: Record<string, any>, next: Record<string, any>) => Record<string, any>
  /** shown above the form */
  formNote?: string
  /** values a new record starts with, taken from the address (e.g. ?type=WLA from the Settlement account page) */
  presets?: (q: URLSearchParams) => Record<string, any>
  /** client spec 14.11.2026: Excel / CSV bulk upload to /finance/<key>/import (dry run first); `columns` = the sheet headers */
  bulkImport?: { columns: string[]; note?: string }
  /** server Excel / CSV download (/finance/<key>/export) in the client's column order */
  serverExport?: boolean
}

// ── shared cells ──────────────────────────────────────────────────────────
const d = (r: FinRec, k: string) => getPath(r.data, k)
const PAYOUT_STATUSES = ['Active', 'Pending verification', 'Inactive'] as const
const txt = (k: string) => (r: FinRec) => String(d(r, k) ?? '')
const recordCell: Column = {
  key: 'id',
  header: 'Record',
  cell: (r) => (
    <span className="block whitespace-nowrap">
      <span className="block font-medium text-ink tabular-nums">{r.recordId}</span>
      {r.version > 1 ? <span className="block text-caption text-muted">Version {r.version}</span> : null}
    </span>
  ),
  csv: (r) => r.recordId,
  csvCols: [
    ['Record', (r) => r.recordId],
    ['Version', (r) => String(r.version)],
  ],
  sortKey: 'recordId',
}
const siteCell: Column = {
  key: 'site',
  header: 'ATM / site',
  cell: (r) => (
    <span className="block whitespace-nowrap">
      <span className="block tabular-nums text-ink">{r.atmId ?? '—'}</span>
      <span className="block text-caption text-muted tabular-nums">{r.siteId ?? ''}</span>
    </span>
  ),
  csv: (r) => `${r.atmId ?? ''}`,
  csvCols: [
    ['ATM ID', (r) => r.atmId ?? ''],
    ['Site ID', (r) => r.siteId ?? ''],
  ],
  sortKey: 'atmId',
}
const two = (
  key: string,
  header: string,
  a: string,
  b: string,
  labels: [string, string],
  fmtB: (v: any) => string = (v) => String(v ?? ''),
  sortable = false,
): Column => ({
  key,
  header,
  cell: (r) => (
    <span className="block">
      <span className="block max-w-[16rem] truncate text-ink" title={String(d(r, a) ?? '')}>
        {d(r, a) || '—'}
      </span>
      <span className="block max-w-[16rem] truncate text-caption text-muted tabular-nums" title={fmtB(d(r, b))}>
        {fmtB(d(r, b))}
      </span>
    </span>
  ),
  csv: (r) => String(d(r, a) ?? ''),
  csvCols: [
    [labels[0], (r) => String(d(r, a) ?? '')],
    [labels[1], (r) => (typeof d(r, b) === 'boolean' ? (d(r, b) ? 'Yes' : 'No') : String(d(r, b) ?? ''))],
  ],
  sortKey: sortable ? `data.${a}` : undefined,
})
const rupeesCsv = (v: unknown) => (v == null || v === '' ? '' : String(Number(v) / 100))
const money = (key: string, header: string): Column => ({
  key,
  header,
  align: 'right',
  cell: (r) => <span className="tabular-nums whitespace-nowrap">{inr(d(r, key))}</span>,
  csv: (r) => rupeesCsv(d(r, key)),
  sortKey: `data.${key}`,
})
const date = (key: string, header: string): Column => ({
  key,
  header,
  cell: (r) => <span className="whitespace-nowrap">{day(d(r, key))}</span>,
  csv: (r) => String(d(r, key) ?? ''),
  sortKey: `data.${key}`,
})
const plain = (key: string, header: string): Column => ({
  key,
  header,
  cell: (r) => <span className="whitespace-nowrap">{d(r, key) || '—'}</span>,
  csv: txt(key),
  sortKey: `data.${key}`,
})
const badge = (key: string, header: string, map?: Record<string, string>): Column => ({
  key,
  header,
  cell: (r) => (d(r, key) ? <StatusBadge value={String(d(r, key))} map={map} /> : '—'),
  csv: txt(key),
  sortKey: `data.${key}`,
})
export const statusCol: Column = {
  key: 'status',
  header: 'Approval',
  cell: (r) => (
    <Badge tone={STATUS[r.status].tone} dot>
      {statusLabel(r.status, r.module)}
    </Badge>
  ),
  csv: (r) => statusLabel(r.status, r.module),
}

// ── backend enums ─────────────────────────────────────────────────────────
// client spec 14.11.2026 (finance/overage + finance/iciciSr): other payment types may be typed
const OVERAGE_TYPES = ['ALF', 'Overage', 'Shortage', 'Difference Amount', 'CMT Amount'] as const
const OVERAGE_MODES = ['UPI', 'NEFT', 'RTGS', 'IMPS', 'Net Banking', 'Cheque', 'Cash', 'Other'] as const
const SR_STATUSES = ['Raised', 'Credited', 'Rejected'] as const
const SD_PAYMENT_TYPES = ['NEFT', 'RTGS', 'IMPS', 'Cheque', 'UPI', 'Direct Transfer', 'Cash'] as const
const DEPOSIT_CATEGORIES = ['Security Deposit', 'Refundable Deposit', 'Additional Deposit', 'Top-up Deposit'] as const
const SD_STATUSES = ['Pending Verification', 'Under Review', 'Verified', 'Refunded', 'Disputed'] as const
const CLF_STATUS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'] as const
const CLF_PAYMENT_TYPES = ['NEFT', 'RTGS', 'IMPS', 'UPI', 'Axis Indent', 'ICICI SR'] as const
const INVOICE_STATUSES = ['Pending at Franchise', 'Pending at Team', 'Approved', 'Reconciled'] as const
const GST_RATES = [0, 5, 12, 18, 28] as const
const SGST_RATES = [0, 2.5, 6, 9, 14] as const
/** GST mapping: the GST registration parts show only when GST is applicable (client 13.12.2026) */
const GST_ON = (x: Record<string, any>) => x.gstStatus !== 'Not Applicable'
const REGISTRATION_TYPES = ['Regular Taxpayer', 'Composition Scheme', 'SEZ Unit / Developer', 'Consumer / Unregistered'] as const
const FILING = ['Monthly (GSTR-1 & 3B)', 'Quarterly (QRMP Scheme)'] as const
const VERIFICATION = ['Verified', 'Pending Verification', 'Discrepancy', 'Suspended'] as const
const MAPPING_TYPES = ['WLA', 'Axis Indent', 'ICICI'] as const
const BANK_ACCOUNT_TYPES = ['Nodal', 'Escrow', 'Current', 'Virtual'] as const
const CYCLES = ['T+0 (Instant)', 'T+1 (End of Day)', 'T+2 (Batch)'] as const
const BANK_STATUSES = ['Active', 'Primary Nodal', 'Standby', 'Under Audit'] as const
const OPENING_TYPES = ['Individual', 'Firm Name'] as const
const ACC_STATUS = ['Active', 'In Process', 'On Hold'] as const
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const
const SAL_PAY = ['Pending', 'Paid', 'On Hold'] as const
const EXPENSE_CATEGORIES = [
  'Travel & Conveyance',
  'Food & Meals',
  'Lodging & Hotel',
  'Fuel & Mileage',
  'Office Supplies',
  'Client Entertainment',
  'Mobile & Internet',
  'Miscellaneous',
] as const
const EXP_PAY = ['Pending', 'Approved', 'Paid', 'Rejected'] as const
const SECTIONS = ['194N', '194C', '194J', '194H'] as const
const FORM15G = ['Filed & Verified', 'Not Submitted', 'Exempted', 'Expired'] as const
const COMPLIANCE = ['Compliant', 'Certificate Pending', 'Threshold Warning', 'Audit Required'] as const

/** Transaction date of an SD / CLF record (older records carry it as the payment date). */
const txnDay = (r: FinRec) => r.data.transactionDate ?? r.data.paymentDate
const txnCol = (header = 'Payment'): Column => ({
  key: 'pay',
  header,
  cell: (r) => (
    <span className="block">
      <span className="block text-ink">{r.data.paymentType || '—'}</span>
      <span className="block text-caption text-muted tabular-nums">{day(txnDay(r))}</span>
    </span>
  ),
  csv: (r) => String(r.data.paymentType ?? ''),
  csvCols: [
    ['Payment type', (r) => String(r.data.paymentType ?? '')],
    ['Transaction date', (r) => String(txnDay(r) ?? '')],
  ],
  sortKey: 'data.paymentDate',
})
/** Axis Indent / ICICI vendor KYC: first, second, third person × PAN and Aadhaar. */
const KYC_ROWS = () =>
  ['First Person', 'Second Person', 'Third Person'].flatMap((person) =>
    ['PAN Card', 'Aadhaar No.'].map((docType) => ({ person, vendorName: '', docType, docRefNo: '' })),
  )
const notWla = (x: Record<string, any>) => !!x.mappingType && x.mappingType !== 'WLA'
const isWla = (x: Record<string, any>) => x.mappingType === 'WLA'
// Approved is not the end of a payment: it still has to be paid.
const payTone = { Approved: 'info' }
const fy = fyOptions()

// ── particulars block of an A/C change request ────────────────────────────
const particulars = (prefix: string, show?: (d: Record<string, any>) => boolean): Field[] => [
  // labels and order as Sumit's A/C change request table
  { key: `${prefix}.nameAsPerBank`, label: 'Name as per the Bank Details', required: true, showIf: show },
  { key: `${prefix}.bankName`, label: 'Bank Name', type: 'combo', source: 'banks', required: true, half: true, showIf: show },
  {
    key: `${prefix}.accountNumber`,
    label: 'Bank Account No.',
    required: true,
    half: true,
    showIf: show,
    maxLength: 18,
    numeric: true,
    placeholder: 'e.g. 502000622323610',
  },
  {
    key: `${prefix}.ifscCode`,
    label: 'IFSC Code',
    type: 'upper',
    required: true,
    half: true,
    showIf: show,
    maxLength: 11,
    ifscFill: { bank: `${prefix}.bankName` },
    placeholder: 'e.g. HDFC0003925',
  },
  { key: `${prefix}.nameOnPan`, label: 'Name on PAN Card', half: true, showIf: show },
  { key: `${prefix}.panNo`, label: 'PAN No', type: 'upper', half: true, showIf: show, maxLength: 10, placeholder: 'e.g. CSPPP1214E' },
  {
    key: `${prefix}.aadhaarLinkedMobile`,
    label: 'Mobile number linked with Aadhar',
    half: true,
    showIf: show,
    maxLength: 10,
    numeric: true,
  },
  { key: `${prefix}.emailId`, label: 'Email ID', half: true, showIf: show },
  {
    key: `${prefix}.reasonForChange`,
    label: 'Reason for Account Change',
    type: 'textarea',
    showIf: show,
    placeholder: 'Specify detailed reason (e.g. Axis Bank does not provide full cash daily.)',
  },
]

/** Existing particulars (same fields as the new ones, none required, no reason). */
const existingParticulars = (prefix: string, show?: (d: Record<string, any>) => boolean): Field[] =>
  particulars(prefix, show)
    .filter((f) => !f.key.endsWith('.reasonForChange'))
    .map((f) => ({
      ...f,
      required: false,
      ifscFill: undefined,
      noBlank: /\.(accountNumber|ifscCode|panNo|aadhaarLinkedMobile|emailId)$/.test(f.key) || undefined,
    }))

// ── contact for an HR payment (salary / expense claim) ────────────────────
const CONTACT_FIELDS: Field[] = [
  { key: 'contactPerson', label: 'Contact person', half: true },
  { key: 'contactMobile', label: 'Contact mobile', half: true, hint: '10 digits, starting 6–9', placeholder: '98XXXXXXXX' },
  { key: 'contactEmail', label: 'Contact e-mail', half: true },
]
const CONTACT_CSV: [string, (r: FinRec) => string][] = [
  ['Contact person', txt('contactPerson')],
  ['Contact mobile', txt('contactMobile')],
  ['Contact e-mail', txt('contactEmail')],
]
/** Same formats as the server (finance/shared.ts zMobile / zEmail); empty is allowed. */
const contactErrors = (x: Record<string, any>) => {
  const e: Record<string, string> = {}
  if (x.contactMobile && !/^[6-9]\d{9}$/.test(String(x.contactMobile).trim())) e.contactMobile = 'Mobile: 10 digits, starting 6–9'
  if (x.contactEmail && !/^\S+@\S+\.\S+$/.test(String(x.contactEmail).trim())) e.contactEmail = 'Enter a valid e-mail'
  return e
}

export const REGISTERS: Register[] = [
  {
    key: 'security-deposits',
    title: 'Security deposits',
    singular: 'Security deposit',
    icon: 'shield',
    list: REGISTER_PATH['security-deposits'],
    recordBase: REGISTER_PATH['security-deposits'],
    site: 'required',
    search: 'Record, ATM, TXN, receipt or franchisee',
    filters: [
      { key: 'paymentType', label: 'Payment type', options: SD_PAYMENT_TYPES, server: true },
      { key: 'depositCategory', label: 'Category', options: DEPOSIT_CATEGORIES, master: 'depositCategories', server: true },
      { key: 'sdStatus', label: 'Deposit status', options: SD_STATUSES, server: true },
      { key: 'siteId', label: 'Site ID', type: 'text', paths: ['@siteId'] },
      { key: 'franchiseeName', label: 'Franchise Name', type: 'text' },
      { key: 'franchiseeNo', label: 'Franchise no.', type: 'text' },
      { key: 'hpyAccount', label: 'HPY account', type: 'text' },
      { key: 'frBankName', label: 'FR Bank Name', options: 'banks' },
      { key: 'transactionDate', label: 'Transaction date', type: 'dateRange', paths: ['transactionDate', 'paymentDate'] },
    ],
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchisee Name', 'franchiseeName', 'franchiseeNo', ['Franchisee Name', 'Franchisee no.']),
      txnCol(),
      plain('transferTime', 'Payment Transfer Time'),
      plain('txnNumber', 'TXN number'),
      money('amount', 'Amount'),
      badge('sdStatus', 'Deposit status'),
      statusCol,
    ],
    csvExtra: [
      ['Site ID', (r) => r.siteId ?? ''],
      ['Receipt no.', txt('receiptNo')],
      ['Category', txt('depositCategory')],
      ['Cash live date', txt('cashLiveDate')],
      ['Paid to (vendor)', txt('payeeCategory')],
      ['Vendor bank', txt('payeeBank')],
      ['HPY / vendor account', txt('hpyAccount')],
      ['SD plan', txt('sdPlan')],
      ['Required SD', (r) => rupeesCsv(r.data.requiredSd)],
      ['FR mobile', txt('frMobile')],
      ['FR bank', txt('frBankName')],
      ['Account holder', txt('accountHolder')],
      ['FR account', txt('frAccount')],
      ['FR IFSC', txt('frIfsc')],
      ['Branch', txt('branchName')],
      [
        'Refund to (settlement account)',
        (r) => [r.data.settlementAccount?.bank, r.data.settlementAccount?.accountNo].filter(Boolean).join(' '),
      ],
    ],
    serverFields: [
      'franchiseeName',
      'franchiseeNo',
      'receiptNo',
      'sdStatus',
      'refund',
      'verifierRemarks',
      'groupId',
      'pan',
      'refundRequest',
      'frMobile',
      'settlementAccount',
    ],
    summary: (r) => `${r.data.franchiseeName ?? ''} · ${inr(r.data.amount)}`,
    defaults: () => ({ paymentType: 'NEFT', depositCategory: 'Security Deposit', payeeCategory: 'HPY' }),
    reportList: '/reports/financial/sd',
    reportTitle: 'Security deposit report',
    reportSubtitle: 'View and analyse security deposits collected, verified and refunded.',
    // UAT 07.12.2026 §9: the franchise's mapped (saving) account and the settlement account come from the core account
    // mapping; the SD plan's amount is the Required SD (§2)
    autofill: ({ site, frName, last, accounts, plans }, cur) => {
      const own =
        accounts?.saving ??
        (site?.account
          ? {
              bank: site.account.bank,
              holder: site.account.holder,
              accountNo: site.account.accountNo,
              ifsc: site.account.ifsc,
              branch: site.account.branch,
            }
          : undefined)
      const planName = cur.sdPlan || accounts?.plan
      const plan = plans?.find(
        (p) => p.name.toLowerCase() === String(planName ?? '').toLowerCase() || p.code === String(planName ?? '').toUpperCase(),
      )
      return {
        franchiseeName: frName ?? accounts?.frName,
        franchiseeNo: site?.frId,
        frMobile: accounts?.frMobile,
        'settlementAccount.bank': accounts?.settlement?.bank,
        'settlementAccount.accountNo': accounts?.settlement?.accountNo,
        'settlementAccount.ifsc': accounts?.settlement?.ifsc,
        payeeCategory: last?.data.payeeCategory,
        payeeBank: last?.data.payeeBank,
        hpyAccount: last?.data.hpyAccount,
        frBankName: own?.bank,
        accountHolder: own?.holder ?? frName,
        frAccount: own?.accountNo,
        frIfsc: own?.ifsc,
        branchName: own?.branch,
        sdPlan: plan?.name ?? planName,
        requiredSd: plan?.amount || undefined,
      }
    },
    // field order as the client's Security Deposit form (UAT 07.12.2026 design page 02)
    sections: [
      {
        title: 'ATM & franchise details',
        description: 'Search by ATM ID (or Site ID); franchise details and mapped accounts are filled from Master Data.',
        fields: [
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Searches ATM IDs only',
            maxLength: 20,
          },
          { key: '@siteId', label: 'Site ID', half: true, hint: 'Searches Site IDs only', lookup: 'site', maxLength: 40 },
          { key: 'transactionDate', label: 'Transaction Date', type: 'date', required: true, half: true },
          { key: 'franchiseeName', label: 'FR Name', computed: true, half: true },
          { key: 'frMobile', label: 'FR Mobile Number', computed: true, half: true },
          { key: 'franchiseeNo', label: 'Franchisee no.', computed: true, half: true },
          { key: 'groupId', label: 'Franchise group ID', computed: true, half: true, hint: 'From the PAN group' },
          { key: 'pan', label: 'Group PAN', computed: true, half: true },
          { key: 'cashLiveDate', label: 'Cash live date', type: 'date', half: true },
        ],
      },
      {
        title: 'Bank & payment details',
        description: 'Paid to: pick the vendor (HPY or another vendor), its bank and account from the Master Data list.',
        fields: [
          {
            key: 'payeeCategory',
            label: 'Vendor category',
            type: 'combo',
            source: 'payeeCategories',
            required: true,
            half: true,
            hint: 'HPY or another vendor category',
          },
          { key: 'payeeBank', label: 'Bank', type: 'combo', source: 'banks', required: true, half: true },
          {
            key: 'hpyAccount',
            label: 'HPY Account Number',
            labelFor: (x) => (x.payeeCategory && x.payeeCategory !== 'HPY' ? `${x.payeeCategory} Account Number` : 'HPY Account Number'),
            type: 'combo',
            source: 'payeeAccounts',
            required: true,
            half: true,
            hint: 'From Master Data › Categories › HPY / vendor accounts',
          },
          { key: 'accountHolder', label: 'Account Holder Name', required: true, half: true },
          {
            key: 'frAccount',
            label: 'FR Account Number',
            required: true,
            half: true,
            hint: '9–18 digits; the franchise’s mapped account',
            maxLength: 18,
            numeric: true,
          },
          {
            key: 'frIfsc',
            label: 'FR IFSC',
            type: 'upper',
            required: true,
            half: true,
            maxLength: 11,
            ifscFill: { bank: 'frBankName', branch: 'branchName' },
            hint: 'Bank and branch are fetched from the IFSC',
          },
          { key: 'frBankName', label: 'FR Bank Name', type: 'combo', source: 'banks', required: true, half: true },
          { key: 'branchName', label: 'FR Branch', half: true },
          { key: 'transferTime', label: 'Payment Transfer Time', type: 'time', half: true, hint: '24-hour' },
          {
            key: 'paymentType',
            label: 'Payment Type',
            type: 'select',
            options: SD_PAYMENT_TYPES,
            required: true,
            half: true,
            hint: 'Cash above ₹2,00,000 is not accepted',
          },
          { key: 'txnNumber', label: 'TXN Number', type: 'upper', required: true, half: true, maxLength: 40 },
          { key: 'amount', label: 'Amount (₹)', type: 'money', required: true, half: true },
          {
            key: 'depositCategory',
            label: 'Type',
            type: 'select',
            options: DEPOSIT_CATEGORIES,
            master: 'depositCategories',
            required: true,
            half: true,
          },
        ],
      },
      {
        title: 'SD plan',
        description: 'The Required SD must match the plan; the amount cannot go over what is still due for the site.',
        fields: [
          { key: 'sdPlan', label: 'SD plan', type: 'combo', source: 'plans', required: true, half: true, hint: 'Default: the site’s plan' },
          {
            key: 'requiredSd',
            label: 'Required SD amount',
            type: 'money',
            required: true,
            half: true,
            hint: 'Set from the plan (Master Data › Categories › Plans)',
          },
          {
            key: 'settlementAccount.accountNo',
            label: 'Refund to (settlement account)',
            computed: true,
            half: true,
            hint: 'From the core account mapping',
          },
          { key: 'settlementAccount.bank', label: 'Settlement bank', computed: true, half: true },
        ],
      },
      {
        title: 'Proof and remarks',
        fields: [
          {
            key: 'attachmentFileId',
            label: 'Payment proof',
            type: 'file',
            half: true,
            requiredIf: (d) => d.paymentType !== 'Cash',
            hint: 'Required (bank receipt or UTR screenshot)',
          },
          {
            key: 'conversationPdfFileId',
            label: 'E-mail conversation (PDF)',
            type: 'file',
            half: true,
            hint: 'CRM only: never shown in the franchise app',
          },
          { key: 'remarks', label: 'Remarks', type: 'textarea' },
        ],
      },
    ],
  },
  {
    key: 'clf',
    title: 'Cash loading funds',
    singular: 'CLF payment',
    icon: 'banknote',
    list: REGISTER_PATH['clf'],
    recordBase: REGISTER_PATH['clf'],
    site: 'required',
    search: 'Record, ATM, UTR, franchisee or HPY code',
    filters: [
      { key: 'clfStatus', label: 'CLF count', options: CLF_STATUS, server: true },
      { key: 'paymentType', label: 'Payment type', options: CLF_PAYMENT_TYPES, master: 'paymentModes', server: true },
      { key: 'settlementBank', label: 'Settlement Bank Name', options: 'clfBanks' },
      { key: 'siteId', label: 'Site ID', type: 'text', paths: ['@siteId'] },
      { key: 'franchiseeName', label: 'Franchise Name', type: 'text' },
      { key: 'franchiseeNo', label: 'Franchise no.', type: 'text' },
      { key: 'hpyAccount', label: 'HPY account', type: 'text' },
      { key: 'bankName', label: 'Bank', options: 'banks' },
      { key: 'cashLiveDate', label: 'Cash live date', type: 'dateRange' },
      { key: 'transactionDate', label: 'Transaction date', type: 'dateRange', paths: ['transactionDate', 'paymentDate'] },
    ],
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchise Name', 'franchiseeName', 'franchiseeNo', ['Franchise Name', 'Franchisee no.']),
      plain('clfStatus', 'CLF'),
      money('clfAmount', 'Amount'),
      txnCol(),
      plain('transferTime', 'Payment Transfer Time'),
      plain('utr', 'UTR'),
      plain('settlementBank', 'Settlement bank'),
      statusCol,
    ],
    csvExtra: [
      ['Site ID', (r) => r.siteId ?? ''],
      ['Cash live date', txt('cashLiveDate')],
      ['HPY code', txt('hpyCode')],
      ['HPY account', txt('hpyAccount')],
      ['Beneficiary', txt('beneficiaryName')],
      ['Bank', txt('bankName')],
      ['Account number', txt('accountNumber')],
      ['IFSC', txt('ifscCode')],
      ['Sender', txt('senderName')],
      ['Sender account', txt('senderAccountNumber')],
      ['Sender IFSC', txt('senderIfsc')],
      ['WLA account', (r) => [r.data.wlaAccount?.bank, r.data.wlaAccount?.accountNo].filter(Boolean).join(' ')],
      ['Payout account', (r) => [r.data.payoutAccount?.bank, r.data.payoutAccount?.accountNo].filter(Boolean).join(' ')],
    ],
    serverFields: ['franchiseeName', 'franchiseeNo', 'siteFundingType', 'groupId', 'groupPan', 'wlaAccount', 'payoutAccount'],
    summary: (r) => `${r.data.franchiseeName ?? ''} · ${r.data.clfStatus ?? ''} CLF · ${inr(r.data.clfAmount)}`,
    defaults: () => ({ clfStatus: '1st', paymentType: 'NEFT' }),
    reportList: '/reports/financial/clf',
    reportTitle: 'Cash loading funds (CLF) report',
    reportSubtitle: 'View and analyse cash loading funds transactions and ledgers.',
    autofill: ({ site, frName, last, accounts }) => ({
      franchiseeName: frName,
      franchiseeNo: site?.frId,
      'wlaAccount.bank': accounts?.wla?.bank,
      'wlaAccount.accountNo': accounts?.wla?.accountNo,
      'payoutAccount.bank': accounts?.payout?.bank,
      'payoutAccount.accountNo': accounts?.payout?.accountNo,
      hpyCode: last?.data.hpyCode,
      hpyAccount: last?.data.hpyAccount,
      nameAsPerPan: last?.data.nameAsPerPan,
      panNumber: last?.data.panNumber,
      beneficiaryName: site?.account?.holder ?? last?.data.beneficiaryName,
      bankName: site?.account?.bank ?? last?.data.bankName,
      accountNumber: site?.account?.accountNo ?? last?.data.accountNumber,
      ifscCode: site?.account?.ifsc ?? last?.data.ifscCode,
    }),
    sections: [
      {
        title: 'Site',
        fields: [
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Searches ATM IDs only',
            maxLength: 20,
          },
          { key: '@siteId', label: 'Site ID', half: true, hint: 'Searches Site IDs only', lookup: 'site', maxLength: 40 },
          { key: 'transactionDate', label: 'Transaction date', type: 'date', required: true, half: true },
          { key: 'franchiseeName', label: 'Franchisee', computed: true, half: true },
          { key: 'franchiseeNo', label: 'Franchisee no.', computed: true, half: true },
          {
            key: 'siteFundingType',
            label: 'Site funding type',
            computed: true,
            half: true,
            hint: 'From the Site Master; Self Funding CLF raises the cash-loading limit',
          },
          { key: 'groupId', label: 'Franchise group ID', computed: true, half: true, hint: 'From the PAN group' },
          {
            key: 'hpyCode',
            label: 'HPY code',
            type: 'combo',
            source: 'hpy',
            half: true,
            lookup: 'hpy',
            hint: 'Picks the ATM when the code is known',
          },
          { key: 'hpyAccount', label: 'HPY account number', half: true },
          { key: 'cashLiveDate', label: 'Cash live date', type: 'date', half: true },
        ],
      },
      {
        title: 'CLF payment',
        fields: [
          { key: 'clfStatus', label: 'CLF count', type: 'select', options: CLF_STATUS, required: true, half: true },
          { key: 'clfAmount', label: 'CLF amount', type: 'money', required: true, half: true },
          {
            key: 'paymentType',
            label: 'Payment type',
            type: 'select',
            options: CLF_PAYMENT_TYPES,
            master: 'paymentModes',
            required: true,
            half: true,
          },
          { key: 'utr', label: 'UTR (NEFT / RTGS / IMPS)', type: 'upper', required: true, half: true, maxLength: 22 },
          { key: 'transferTime', label: 'Transfer time', type: 'time', half: true },
          { key: 'settlementBank', label: 'Settlement bank', type: 'combo', source: 'clfBanks', required: true, half: true },
          { key: 'receiptFileId', label: 'Receipt', type: 'file', half: true },
          { key: 'remarks', label: 'Remarks', type: 'textarea' },
        ],
      },
      {
        // client 10.12.2026: a CLF can be returned — the return date and UTR sit on the same record
        title: 'CLF return',
        description: 'Fill only when this CLF amount is returned.',
        fields: [
          { key: 'returnDate', label: 'Return date', type: 'date', half: true },
          { key: 'returnUtr', label: 'Return UTR', type: 'upper', half: true, maxLength: 22 },
        ],
      },
      {
        title: 'Mapped accounts',
        description: 'WLA and payout accounts of this site from the core account mapping; a CLF cannot go to approval without them.',
        fields: [
          { key: 'wlaAccount.accountNo', label: 'WLA account', computed: true, half: true },
          { key: 'wlaAccount.bank', label: 'WLA bank', computed: true, half: true },
          { key: 'payoutAccount.accountNo', label: 'Payout account', computed: true, half: true },
          { key: 'payoutAccount.bank', label: 'Payout bank', computed: true, half: true },
        ],
      },
      {
        title: 'Daily settlement account',
        fields: [
          { key: 'nameAsPerPan', label: 'Name As Per Pan (FR)', half: true },
          { key: 'panNumber', label: 'PAN', type: 'upper', half: true, noBlank: true },
          { key: 'beneficiaryName', label: 'Beneficiary name (FR)', half: true },
          { key: 'bankName', label: 'Bank', type: 'combo', source: 'banks', half: true },
          { key: 'accountNumber', label: 'Account Number (FR)', half: true, noBlank: true, maxLength: 18, numeric: true },
          { key: 'ifscCode', label: 'IFSC', type: 'upper', half: true, noBlank: true, maxLength: 11, ifscFill: { bank: 'bankName' } },
        ],
      },
      {
        title: 'Sender',
        fields: [
          { key: 'senderName', label: 'Sender name', half: true },
          { key: 'senderAccountNumber', label: 'Sender account number', half: true, noBlank: true, maxLength: 18, numeric: true },
          { key: 'senderIfsc', label: 'Sender IFSC', type: 'upper', half: true, noBlank: true, maxLength: 11 },
        ],
      },
    ],
  },
  {
    key: 'gst-invoices',
    // client UAT 13.12.2026 (GST 05): Sumit's "GST Invoice Data" page
    title: 'GST Invoice Data',
    singular: 'GST invoice',
    newLabel: 'New GST Invoice Entry',
    icon: 'percent',
    list: REGISTER_PATH['gst-invoices'],
    recordBase: REGISTER_PATH['gst-invoices'],
    group: 'gst',
    site: 'required',
    search: 'Record, invoice no., franchisee, GSTIN or SAP code',
    filters: [
      { key: 'fYear', label: 'Financial year', options: 'fy' },
      { key: 'month', label: 'Month', type: 'month', server: true },
      { key: 'invoiceStatus', label: 'Invoice status', options: INVOICE_STATUSES, server: true },
      { key: 'paymentStatus', label: 'Payment', options: ['Unpaid', 'Partially paid', 'Paid'], server: true },
    ],
    kpis: [
      {
        label: 'Pending at Franchise',
        hint: 'Invoice not yet received',
        icon: 'users',
        tone: 'warning',
        query: { invoiceStatus: 'Pending at Franchise' },
      },
      {
        label: 'Pending at Team',
        hint: 'Waiting for the Finance team',
        icon: 'fileText',
        tone: 'info',
        query: { invoiceStatus: 'Pending at Team' },
      },
      { label: 'Payment Pending', hint: 'Approved, not paid yet', icon: 'wallet', tone: 'danger', query: { paymentStatus: 'Unpaid' } },
      { label: 'Reconciled', hint: 'Matched and closed', icon: 'checkCircle', tone: 'success', query: { invoiceStatus: 'Reconciled' } },
    ],
    // no "Mark paid": payments (several, partial, with UTR + proof) are recorded on the GST › Payments tab
    fyKey: 'fYear',
    unique: {
      fields: ['gstNumber', 'fYear', 'invoiceNumber'],
      message: 'This invoice number is already recorded for this GSTIN and financial year',
    },
    columns: [
      recordCell,
      plain('fYear', 'F. Year'),
      {
        key: 'month',
        header: 'Month',
        cell: (r) => <span className="whitespace-nowrap">{monthLabel(r.data.month)}</span>,
        csv: (r) => String(r.data.month ?? ''),
        sortKey: 'data.month',
      },
      {
        key: 'site',
        header: 'Site ID',
        cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.siteId ?? '—'}</span>,
        csv: (r) => r.siteId ?? '',
        sortKey: 'siteId',
      },
      {
        key: 'fr',
        header: 'Franchisee Name',
        cell: (r) => (
          <span className="block whitespace-nowrap">
            <span className="block text-ink">{r.data.franchiseeName ?? '—'}</span>
            <span className="block text-caption text-muted tabular-nums">{r.atmId ?? ''}</span>
          </span>
        ),
        csv: txt('franchiseeName'),
        csvCols: [
          ['Franchisee Name', txt('franchiseeName')],
          ['ATM ID', (r) => r.atmId ?? ''],
        ],
      },
      money('invoiceAmount', 'Invoice Amount (₹)'),
      money('netAmount', 'Net Amount (₹)'),
      badge('invoiceStatus', 'GST Invoice Status', payTone),
      {
        key: 'pay',
        header: 'GST Payment Status',
        cell: (r) => {
          const st = r.data.paymentStatus === 'Pending' ? 'Unpaid' : String(r.data.paymentStatus ?? 'Unpaid')
          const out = Math.max(0, (r.data.netAmount ?? 0) - (r.data.paidAmount ?? 0))
          return (
            <span className="block whitespace-nowrap">
              <StatusBadge value={st} />
              {r.status === 'Approved' && out > 0 ? <span className="block text-caption text-muted">Outstanding {inr(out)}</span> : null}
            </span>
          )
        },
        csv: (r) => (r.data.paymentStatus === 'Pending' ? 'Unpaid' : String(r.data.paymentStatus ?? '')),
      },
      {
        key: 'email',
        header: 'E-mail',
        cell: (r) => {
          const e = String(r.ext?.emailStatus ?? (r.status === 'Approved' ? 'Not sent' : '—'))
          return <StatusBadge value={e} />
        },
        csv: (r) => String(r.ext?.emailStatus ?? ''),
      },
      statusCol,
    ],
    csvExtra: [
      ['Financial year', txt('fYear')],
      ['Site ID', (r) => r.siteId ?? ''],
      ['State', txt('state')],
      ['State code', txt('stateCode')],
      ['SAP code', txt('sapCode')],
      ['Billing serial (system)', txt('billingSerial')],
      ['PAN', txt('panNumber')],
      ['Signed copy', (r) => (r.ext?.signed?.fileId ? 'Uploaded' : '')],
      ['Basic amount', (r) => String((r.data.basicAmount ?? 0) / 100)],
      ['CGST', (r) => String((r.data.cgst ?? 0) / 100)],
      ['SGST', (r) => String((r.data.sgst ?? 0) / 100)],
      ['IGST', (r) => String((r.data.igst ?? 0) / 100)],
      ['Round off', (r) => String((r.data.roundOff ?? 0) / 100)],
      ['TDS', (r) => String((r.data.tds ?? 0) / 100)],
      ['Cash shortage', (r) => String((r.data.cashShortageDeduction ?? 0) / 100)],
      ['Net payable', (r) => String((r.data.netAmount ?? 0) / 100)],
      ['Paid amount', (r) => String((r.data.paidAmount ?? 0) / 100)],
      ['Outstanding', (r) => String(Math.max(0, (r.data.netAmount ?? 0) - (r.data.paidAmount ?? 0)) / 100)],
      ['Last payment date', txt('paymentDate')],
      ['Last UTR', txt('utrNumber')],
      ['IRN', (r) => String(r.ext?.irn ?? '')],
    ],
    serverFields: ['franchiseeName', 'billingSerial', 'cgst', 'sgst', 'igst', 'invoiceAmount', 'totalDeductions', 'netAmount'],
    summary: (r) => `${r.data.franchiseeName ?? ''} · ${r.data.invoiceNumber ?? ''} · ${inr(r.data.invoiceAmount)}`,
    defaults: () => ({ fYear: fy[1], gstRatePct: 18, interState: false, invoiceStatus: 'Pending at Team', roundOff: 0 }),
    autofill: ({ site, frName, gst }) => ({
      franchiseeName: frName,
      locationName: site?.location,
      state: gst?.state ?? site?.state,
      gstNumber: gst?.gstin,
      stateCode: gst?.stateCode,
      panNumber: gst?.panNumber,
      contactNo: gst?.contactPhone,
      address: gst?.registeredAddress ?? site?.address,
    }),
    sections: [
      {
        title: 'Period and site',
        description: 'GSTIN, state, PAN and address default from the franchise’s approved GST mapping.',
        fields: [
          { key: 'fYear', label: 'Financial year', type: 'select', options: fy, required: true, half: true },
          { key: 'month', label: 'Month', type: 'month', required: true, half: true },
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Details are filled from the Site Master',
          },
          { key: 'franchiseeName', label: 'Franchisee Name', computed: true, half: true },
          { key: 'sapCode', label: 'HSN/SAC Code', half: true },
          {
            key: 'gstNumber',
            label: 'Franchise GSTIN',
            type: 'upper',
            half: true,
            hint: 'Leave blank to use the GST mapping',
            noBlank: true,
          },
        ],
      },
      {
        title: 'Invoice and tax',
        description: 'Taxes, invoice total and net payable are calculated live here and again by the server on save.',
        fields: [
          // client 13.12.2026: the billing serial is typed (one field)
          {
            key: 'invoiceNumber',
            label: 'Billing serial',
            required: true,
            half: true,
            maxLength: 16,
            hint: 'Letters, digits, / and - (max 16)',
          },
          { key: 'invoiceDate', label: 'Invoice date', type: 'date', required: true, half: true },
          { key: 'basicAmount', label: 'Basic (taxable) amount', type: 'money', required: true, half: true },
          { key: 'gstRatePct', label: 'GST rate (%)', type: 'select', options: GST_RATES, half: true },
          { key: 'interState', label: 'Inter-state supply (IGST)', type: 'bool', half: true },
          { key: 'roundOff', label: 'Round Off (₹)', type: 'number', half: true, hint: 'In paise, −99 to 99: 50 = ₹0.50' },
          { key: 'cgst', label: 'CGST', type: 'money', computed: true, half: true },
          { key: 'sgst', label: 'SGST', type: 'money', computed: true, half: true },
          { key: 'igst', label: 'IGST', type: 'money', computed: true, half: true },
          { key: 'invoiceAmount', label: 'Gross Invoice Total (₹)', type: 'money', computed: true, half: true },
        ],
      },
      {
        title: 'Deductions',
        fields: [
          { key: 'tds', label: 'TDS', type: 'money', half: true },
          { key: 'totalDeductions', label: 'Total deductions', type: 'money', computed: true, half: true },
          { key: 'netAmount', label: 'Net Payable / Reconciled (₹)', type: 'money', computed: true, half: true },
        ],
      },
      {
        title: 'Status',
        description: 'Payments, outstanding amount and reconciliation are recorded on the GST › Payments tab after approval.',
        fields: [
          {
            key: 'invoiceStatus',
            label: 'GST Invoice Status',
            type: 'select',
            options: INVOICE_STATUSES.filter((x) => x !== 'Reconciled'),
            half: true,
            hint: 'Reconciled is set when the invoice is fully paid',
          },
          { key: 'paymentStatus', label: 'Payment status', computed: true, half: true },
          // client 13.12.2026: typed by hand, like the UTR
          { key: 'paymentDate', label: 'Payment Date', type: 'date', half: true },
          { key: 'utrNumber', label: 'UTR Number', type: 'upper', half: true, maxLength: 22, noBlank: true },
          { key: 'dispatchDate', label: 'Dispatch Date', type: 'date', half: true },
          { key: 'podNumber', label: 'POD Number', half: true },
          { key: 'dispatchedBy', label: 'Dispatched By', half: true },
          { key: 'remark', label: 'Remarks / Compliance Notes', type: 'textarea' },
        ],
      },
    ],
  },
  {
    key: 'gst-mappings',
    title: 'Franchise GST Mapping',
    singular: 'GST mapping',
    newLabel: 'Map New Franchise GST',
    icon: 'landmark',
    list: REGISTER_PATH['gst-mappings'],
    recordBase: REGISTER_PATH['gst-mappings'],
    group: 'gst',
    site: 'none',
    search: 'Franchise, legal name, GSTIN or PAN',
    filters: [
      { key: 'state', label: 'State', options: 'states' },
      { key: 'registrationType', label: 'Registration', options: REGISTRATION_TYPES, server: true },
      { key: 'verificationStatus', label: 'Verification', options: VERIFICATION, server: true },
    ],
    kpis: [
      { label: 'Total mappings', hint: 'Registered franchises', icon: 'landmark', tone: 'brand', query: {} },
      {
        label: 'Verified GSTINs',
        hint: 'Certificate verified',
        icon: 'checkCircle',
        tone: 'success',
        query: { verificationStatus: 'Verified' },
      },
      {
        label: 'Pending verification',
        hint: 'Certificate not checked yet',
        icon: 'clock',
        tone: 'warning',
        query: { verificationStatus: 'Pending Verification' },
      },
      {
        label: 'Composition scheme',
        hint: 'Special scheme dealers',
        icon: 'building',
        tone: 'info',
        query: { registrationType: 'Composition Scheme' },
      },
    ],
    columns: [
      recordCell,
      two('fr', 'Franchise Details', 'franchiseeName', 'franchiseId', ['Franchisee', 'Franchise ID'], undefined, true),
      plain('legalBusinessName', 'Legal Entity'),
      badge('gstStatus', 'GST Status'),
      two('gstin', 'GSTIN & PAN', 'gstin', 'panNumber', ['GSTIN', 'PAN'], undefined, true),
      two('state', 'State & Code', 'state', 'stateCode', ['State', 'State code'], undefined, true),
      two('reg', 'Reg Type & Filing', 'registrationType', 'filingFrequency', ['Registration type', 'Filing frequency'], undefined, true),
      badge('verificationStatus', 'Status'),
      statusCol,
    ],
    csvExtra: [
      ['PAN', txt('panNumber')],
      ['Trade name', txt('tradeName')],
      ['Filing frequency', txt('filingFrequency')],
      ['Reverse charge', txt('reverseChargeApplicable')],
      ['City', txt('city')],
      ['Pincode', txt('pincode')],
      ['Effective date', txt('effectiveDate')],
    ],
    serverFields: ['franchiseeName'],
    summary: (r) => `${r.data.franchiseeName ?? r.data.franchiseId} · ${r.data.gstin ?? 'Unregistered'}`,
    defaults: () => ({
      gstStatus: 'Applicable',
      registrationType: 'Regular Taxpayer',
      cgstRatePct: 9,
      filingFrequency: FILING[0],
      reverseChargeApplicable: 'No',
      verificationStatus: 'Pending Verification',
      gstRatePct: 18,
      sgstRatePct: 9,
      hsnSac: '99940',
      serviceDescription: 'ATM Operating Services',
    }),
    autofill: ({ franchise, site, frName, accounts }) => ({
      franchiseId: site?.frId,
      atmId: site?.atmId,
      siteId: site?.siteId,
      franchiseeName: frName ?? franchise?.name,
      contactPhone: accounts?.frMobile,
      contactEmail: accounts?.frEmail,
      state: franchise?.state ?? site?.state,
      city: franchise?.city,
    }),
    // client UAT 13.12.2026: Franchise Details | Franchise GST Registration Details | Part B (Invoice Recipient / TO) |
    // Bank Details (FR account the GST amount is credited to)
    onChange: (_prev, next) => {
      const c = Number(next.cgstRatePct ?? 0),
        sg = Number(next.sgstRatePct ?? 0),
        ig = Number(next.igstRatePct ?? 0)
      const total = c + sg || ig
      return [0, 5, 12, 18, 28].includes(total) && total !== next.gstRatePct ? { ...next, gstRatePct: total } : next
    },
    sections: [
      {
        title: 'Franchise Details',
        fields: [
          {
            key: 'siteId',
            label: 'Site ID',
            half: true,
            lookup: 'site',
            hint: 'The franchise and its contact are filled from the Site Master',
          },
          { key: 'gstStatus', label: 'GST Status', type: 'select', options: ['Applicable', 'Not Applicable'], required: true, half: true },
          { key: 'atmId', label: 'ATM ID', type: 'upper', required: true, half: true, lookup: 'site' },
          // filled from the ATM ID (Site Master); the server checks it
          { key: 'franchiseId', label: 'Franchise ID', type: 'upper', half: true, hideInput: () => true },
          { key: 'franchiseeName', label: 'FR Name', computed: true, half: true },
          { key: 'contactPhone', label: 'FR Mobile Number', half: true, maxLength: 10, numeric: true, noBlank: true },
          { key: 'contactEmail', label: 'FR Email ID', half: true, noBlank: true },
          { key: 'effectiveDate', label: 'Effective from', type: 'date', required: true, half: true },
        ],
      },
      {
        title: 'Franchise GST Registration Details',
        description: 'GSTIN must start with the state code and contain the PAN.',
        fields: [
          {
            key: 'legalBusinessName',
            label: 'Legal Business Name (As on GST Certificate)',
            requiredIf: GST_ON,
            half: true,
            showIf: GST_ON,
          },
          { key: 'registeredAddress', label: 'Address', type: 'textarea', showIf: GST_ON },
          {
            key: 'gstin',
            label: 'GSTIN Number',
            type: 'upper',
            half: true,
            maxLength: 15,
            hint: 'Required unless unregistered',
            showIf: (x) => x.gstStatus !== 'Not Applicable' && x.registrationType !== 'Consumer / Unregistered',
            requiredIf: (x) => x.registrationType !== 'Consumer / Unregistered',
            noBlank: true,
          },
          { key: 'panNumber', label: 'PAN Number', type: 'upper', requiredIf: GST_ON, half: true, maxLength: 10, showIf: GST_ON },
          { key: 'state', label: 'State / Jurisdiction', type: 'combo', source: 'states', requiredIf: GST_ON, half: true, showIf: GST_ON },
          {
            key: 'stateCode',
            label: 'State Code',
            requiredIf: GST_ON,
            half: true,
            maxLength: 2,
            numeric: true,
            hint: '2 digits; the GSTIN starts with it',
            showIf: GST_ON,
          },
          { key: 'placeOfSupply', label: 'Place Of Supply', type: 'combo', source: 'states', half: true, showIf: GST_ON },
          {
            key: 'registrationType',
            label: 'Registration Type',
            type: 'select',
            options: REGISTRATION_TYPES,
            requiredIf: GST_ON,
            half: true,
            showIf: GST_ON,
          },
          {
            key: 'filingFrequency',
            label: 'GST Filing Frequency',
            type: 'select',
            options: FILING,
            master: 'gstFilingFrequencies',
            requiredIf: GST_ON,
            half: true,
            showIf: GST_ON,
          },
          {
            key: 'cgstRatePct',
            label: 'CGST Rate (%)',
            type: 'select',
            options: SGST_RATES,
            half: true,
            hint: 'CGST + SGST (or IGST) is the rate the monthly GST run applies',
            showIf: GST_ON,
          },
          { key: 'gstRatePct', label: 'GST rate', half: true, hideInput: () => true, showIf: GST_ON },
          { key: 'sgstRatePct', label: 'SGST Rate (%)', type: 'select', options: SGST_RATES, half: true, showIf: GST_ON },
          { key: 'igstRatePct', label: 'IGST Rate (%)', type: 'select', options: GST_RATES, half: true, showIf: GST_ON },
          { key: 'hsnSac', label: 'HSN / SAC Number', half: true, showIf: GST_ON },
          { key: 'serviceDescription', label: 'Description of Services', type: 'textarea', showIf: GST_ON },
        ],
      },
      {
        title: 'Invoice Recipient / Bill To (Part B)',
        description: 'The party the monthly GST invoice is raised to (Tax Invoice format, GST Module 28.10.2026).',
        fields: [
          { key: 'recipient.legalBusinessName', label: 'Legal Business Name (As on GST Certificate)', half: true, showIf: GST_ON },
          { key: 'recipient.gstin', label: 'GSTIN Number', type: 'upper', half: true, maxLength: 15, showIf: GST_ON },
          { key: 'recipient.address', label: 'Address', type: 'textarea', showIf: GST_ON },
          { key: 'recipient.panNumber', label: 'PAN Number', type: 'upper', half: true, maxLength: 10, showIf: GST_ON },
          { key: 'recipient.stateCode', label: 'State Code', half: true, maxLength: 2, numeric: true, showIf: GST_ON },
          { key: 'recipient.placeOfSupply', label: 'Place Of Supply', type: 'combo', source: 'states', half: true, showIf: GST_ON },
          {
            key: 'recipient.registrationType',
            label: 'Registration Type',
            type: 'select',
            options: REGISTRATION_TYPES,
            half: true,
            showIf: GST_ON,
          },
          {
            key: 'recipient.filingFrequency',
            label: 'GST Filing Frequency',
            type: 'select',
            options: FILING,
            master: 'gstFilingFrequencies',
            half: true,
            showIf: GST_ON,
          },
          { key: 'recipient.cgstRatePct', label: 'CGST Rate (%)', type: 'select', options: SGST_RATES, half: true, showIf: GST_ON },
          { key: 'recipient.sgstRatePct', label: 'SGST Rate (%)', type: 'select', options: SGST_RATES, half: true, showIf: GST_ON },
          { key: 'recipient.igstRatePct', label: 'IGST Rate (%)', type: 'select', options: GST_RATES, half: true, showIf: GST_ON },
          { key: 'recipient.hsnSac', label: 'HSN / SAC Number', half: true, showIf: GST_ON },
          { key: 'recipient.email', label: 'Email ID', half: true, showIf: GST_ON },
          { key: 'recipient.serviceDescription', label: 'Description of Services', type: 'textarea', showIf: GST_ON },
        ],
      },
      {
        title: 'Bank Details',
        description: 'FR bank account the GST amount is credited to.',
        fields: [
          { key: 'bankName', label: 'Bank Name', type: 'combo', source: 'banks', half: true },
          { key: 'accountNumber', label: 'Account Number', half: true, maxLength: 18, numeric: true, noBlank: true },
          {
            key: 'ifscCode',
            label: 'IFSC Code',
            type: 'upper',
            half: true,
            maxLength: 11,
            ifscFill: { bank: 'bankName', branch: 'branchName' },
            noBlank: true,
          },
          { key: 'branchName', label: 'Branch Name', half: true },
        ],
      },
      {
        title: 'Verification',
        fields: [
          {
            key: 'verificationStatus',
            label: 'Verification Status',
            type: 'select',
            options: VERIFICATION,
            half: true,
            hint: 'Must be Verified before approval (registered taxpayers)',
            showIf: GST_ON,
          },
        ],
      },
    ],
  },
  {
    key: 'settlement-mappings',
    title: 'Settlement account mapping',
    singular: 'Account mapping',
    icon: 'layers',
    list: REGISTER_PATH['settlement-mappings'],
    recordBase: REGISTER_PATH['settlement-mappings'],
    group: 'bank',
    site: 'required',
    search: 'Record, ATM, franchisee, account or HPY code',
    filters: [
      { key: 'mappingType', label: 'Mapping type', options: MAPPING_TYPES, server: true },
      { key: 'hpyCode', label: 'HPY code', type: 'text' },
      { key: 'franchiseeName', label: 'Franchisee Name', type: 'text' },
      { key: 'bankName', label: 'Bank', options: 'banks' },
    ],
    defaultSort: '-data.effectiveDate',
    columns: [
      recordCell,
      siteCell,
      plain('mappingType', 'Type'),
      {
        key: 'hpySite',
        header: 'HPY / SITE ID',
        cell: (r) => <span className="whitespace-nowrap tabular-nums">{r.data.hpyCode || r.siteId || '—'}</span>,
        csv: (r) => String(r.data.hpyCode || r.siteId || ''),
      },
      two('fr', 'FRANCHISEE / VENDOR', 'franchiseeName', 'contact', ['Franchisee / vendor', 'Contact'], undefined, true),
      two('bank', 'Bank', 'bankName', 'ifscCode', ['Bank', 'IFSC'], undefined, true),
      plain('accountNumber', 'Account no.'),
      plain('branchSolId', 'SOL ID'),
      date('effectiveDate', 'Effective'),
      {
        key: 'docs',
        header: 'Documents',
        cell: (r) => `${(r.data.documentFileIds ?? []).length}`,
        csv: (r) => String((r.data.documentFileIds ?? []).length),
      },
      statusCol,
    ],
    csvExtra: [
      ['Site ID', (r) => r.siteId ?? ''],
      ['HPY code', txt('hpyCode')],
      ['Name as per bank', txt('nameAsPerBank')],
      ['Site Master update', (r) => String(r.ext?.siteSync ?? '')],
    ],
    summary: (r) =>
      `${r.data.mappingType} · ${r.data.mappingType !== 'WLA' ? `SOL ${r.data.branchSolId ?? ''} · IFSC ${r.data.ifscCode ?? ''}` : `${r.data.bankName ?? ''} ${r.data.accountNumber ?? ''}`}`,
    defaults: () => ({ mappingType: 'WLA', vendorKyc: [], documentFileIds: [] }),
    presets: (q) => {
      const t = q.get('type')
      return t && (MAPPING_TYPES as readonly string[]).includes(t)
        ? { mappingType: t, ...(t === 'WLA' ? {} : { vendorKyc: KYC_ROWS() }) }
        : {}
    },
    // Axis Indent: three persons × PAN / Aadhaar rows, as on the client's form
    onChange: (prev, next) =>
      next.mappingType !== prev.mappingType && next.mappingType !== 'WLA' && !(next.vendorKyc ?? []).length
        ? { ...next, vendorKyc: KYC_ROWS() }
        : next,
    autofill: ({ site, frName, last, accounts }) => ({
      franchiseeName: frName,
      hpyCode: last?.data.hpyCode,
      location: site?.location,
      contact: accounts?.frMobile,
      emailId: accounts?.frEmail,
      city: site?.district,
      state: site?.state,
      pincode: site?.pin,
    }),
    // Field order as Sumit's form (8d8afe2): one Account Mapping form with a WLA | Axis Indent | ICICI switcher.
    // WLA = ATM ID → bank account details → documents; Axis Indent and ICICI share one layout =
    // HPY code → ATM / location / FR / contact / email → bank branch (SOL-ID, address, IFSC) → vendor KYC → documents → remarks.
    sections: [
      {
        title: 'ATM & account type',
        titleFor: (x) => (notWla(x) ? 'ATM & Franchise Details' : 'ATM & Account Type'),
        // Client 12.12.2026: WLA, Axis Indent and ICICI SR merged into one Account Mapping; the type is a switcher on the form.
        description: 'On approval the Site Master account is updated and is in force at once.',
        fields: [
          { key: 'mappingType', label: 'Account type', type: 'select', options: MAPPING_TYPES, required: true, tabs: true },
          // client 12.12.2026: no HPY code on Axis Indent / ICICI, so the ATM ID is required for every type
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Searches ATM IDs only',
            maxLength: 20,
          },
          { key: '@siteId', label: 'Site ID', half: true, lookup: 'site', hint: 'Searches Site IDs only', maxLength: 40 },
          { key: 'location', label: 'Location', half: true, showIf: notWla },
          { key: 'franchiseeName', label: 'FR Name', half: true, showIf: notWla },
          { key: 'contact', label: 'Contact', half: true, noBlank: true, maxLength: 10, numeric: true, showIf: notWla },
          { key: 'emailId', label: 'Email ID', half: true, noBlank: true, showIf: notWla },
          { key: 'effectiveDate', label: 'Effective from', type: 'date', required: true, half: true },
        ],
      },
      {
        title: 'Bank account details',
        fields: [
          // Sequence as in Sumit's WLA form (8d8afe2): bank → PAN → Aadhaar mobile / email → SOL ID → branch manager
          { key: 'nameAsPerBank', label: 'Name as per the Bank Details', required: true, half: true, showIf: isWla },
          { key: 'bankName', label: 'Bank Name', type: 'combo', source: 'banks', required: true, half: true, showIf: isWla },
          {
            key: 'accountNumber',
            label: 'Bank Account No.',
            required: true,
            half: true,
            hint: '9–18 digits',
            maxLength: 18,
            numeric: true,
            showIf: isWla,
          },
          {
            key: 'ifscCode',
            label: 'IFSC Code',
            type: 'upper',
            required: true,
            half: true,
            maxLength: 11,
            ifscFill: { bank: 'bankName', branch: 'branchAddress' },
            showIf: isWla,
          },
          { key: 'nameOnPan', label: 'Name on PAN Card', half: true, required: true, showIf: isWla },
          { key: 'panNo', label: 'PAN No.', type: 'upper', half: true, maxLength: 10, required: true, noBlank: true, showIf: isWla },
          {
            key: 'aadhaarLinkedMobile',
            label: 'Mobile Number Linked with Aadhaar',
            half: true,
            noBlank: true,
            maxLength: 10,
            numeric: true,
            required: true,
            showIf: isWla,
          },
          { key: 'emailId', label: 'Email ID', required: true, half: true, showIf: isWla },
          { key: 'branchSolId', label: 'Bank Branch SOL ID', required: true, half: true, maxLength: 20, showIf: isWla },
          { key: 'bankManagerName', label: 'Bank Manager Name', half: true, required: true, showIf: isWla },
          {
            key: 'bankManagerMobile',
            label: 'Bank Manager Mobile Number',
            half: true,
            noBlank: true,
            maxLength: 10,
            numeric: true,
            required: true,
            showIf: isWla,
          },
          { key: 'bankManagerEmail', label: 'Bank Manager Email ID', half: true, noBlank: true, required: true, showIf: isWla },
        ],
      },
      {
        title: 'Bank branch details',
        titleFor: (x) => (x.mappingType === 'ICICI' ? 'ICICI Bank Branch Details' : 'Axis Bank Branch Details'),
        fields: [
          {
            key: 'branchSolId',
            label: 'SOL-ID',
            labelFor: (x) => (x.mappingType === 'ICICI' ? 'ICICI SOL-ID' : 'Axis SOL-ID'),
            required: true,
            half: true,
            maxLength: 20,
            showIf: notWla,
          },
          { key: 'addressShortName', label: 'Address Short Name', half: true, showIf: notWla },
          { key: 'branchAddress', label: 'Branch Address', type: 'textarea', showIf: notWla },
          { key: 'city', label: 'Address City', half: true, showIf: notWla },
          { key: 'state', label: 'Address State', type: 'combo', source: 'states', half: true, showIf: notWla },
          { key: 'pincode', label: 'Zip / Pin', half: true, noBlank: true, maxLength: 6, numeric: true, showIf: notWla },
          { key: 'ifscCode', label: 'IFSC Code', type: 'upper', required: true, half: true, maxLength: 11, showIf: notWla },
        ],
      },
      {
        title: 'Vendor / KYC Details',
        fields: [{ key: 'vendorKyc', label: 'Vendor / KYC details', type: 'kyc', fixedRows: true, showIf: notWla }],
      },
      {
        title: 'Documents Upload',
        fields: [
          // Document types as on Sumit's form: WLA and Axis Indent / ICICI each have their own list; remarks on Axis / ICICI only.
          {
            key: 'documentFileIds',
            label: 'Documents',
            type: 'files',
            docTypes: ['Cancelled Cheque', 'Bank Statement', 'PAN Card', 'Aadhaar Card', 'Manager Verification Letter'],
            docList: 'settlementWla',
            showIf: isWla,
          },
          {
            key: 'documentFileIds',
            label: 'Documents',
            type: 'files',
            docTypes: ['Cancelled Cheque Copy', 'Bank Statement Copy', 'PAN Card Copy'],
            docList: 'settlementAxisIcici',
            showIf: notWla,
          },
        ],
      },
      {
        title: 'Remarks',
        fields: [{ key: 'remarks', label: 'Remarks', type: 'textarea', placeholder: 'Enter remarks here...', showIf: notWla }],
      },
    ],
  },
  {
    key: 'ac-change-requests',
    title: 'A/C change requests',
    singular: 'A/C change request',
    icon: 'arrowLeftRight',
    list: REGISTER_PATH['ac-change-requests'],
    recordBase: REGISTER_PATH['ac-change-requests'],
    group: 'bank',
    site: 'required',
    search: 'Record, ATM, franchisee or mobile',
    filters: [
      { key: 'requestId', label: 'Request ID', type: 'text', paths: ['@recordId'] },
      { key: 'newBank', label: 'New bank', options: 'banks', paths: ['settlementNew.bankName', 'payoutNew.bankName'] },
      { key: 'requestDate', label: 'Request date', type: 'dateRange' },
    ],
    defaultSort: '-data.requestDate',
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchisee', 'franchiseeName', 'mobileNo', ['Franchisee', 'Mobile'], undefined, true),
      two(
        'old',
        'Existing settlement',
        'settlementExisting.bankName',
        'settlementExisting.accountNumber',
        ['Existing settlement bank', 'Existing settlement account'],
        undefined,
        true,
      ),
      two(
        'new',
        'New settlement',
        'settlementNew.bankName',
        'settlementNew.accountNumber',
        ['New settlement bank', 'New settlement account'],
        undefined,
        true,
      ),
      {
        key: 'payout',
        header: 'Payout A/C',
        cell: (r) =>
          r.data.hasPayoutChange ? <Badge tone="info">Changing</Badge> : <span className="whitespace-nowrap text-muted">No change</span>,
        csv: (r) => (r.data.hasPayoutChange ? 'Changing' : 'No change'),
      },
      {
        key: 'reason',
        header: 'REASON FOR CHANGE',
        cell: (r) => {
          const v = String(d(r, 'settlementNew.reasonForChange') || d(r, 'payoutNew.reasonForChange') || '')
          return (
            <span className="block max-w-[14rem] truncate" title={v}>
              {v || '—'}
            </span>
          )
        },
        csv: (r) => String(d(r, 'settlementNew.reasonForChange') || d(r, 'payoutNew.reasonForChange') || ''),
      },
      date('requestDate', 'Requested'),
      statusCol,
    ],
    csvExtra: [
      ['New settlement IFSC', txt('settlementNew.ifscCode')],
      ['New payout bank', txt('payoutNew.bankName')],
      ['New payout account', txt('payoutNew.accountNumber')],
      ['Site Master update', (r) => [r.ext?.settlementSync, r.ext?.payoutSync].filter(Boolean).join('; ')],
    ],
    summary: (r) => `${r.data.franchiseeName ?? ''} · ${r.data.mobileNo ?? ''}`,
    // the settlement account change is on by default; each account has its own checkbox
    defaults: () => ({ hasSettlementChange: true, hasPayoutChange: false, requestDate: todayIso(), documentFileIds: [] }),
    presets: (q) => (q.get('for') === 'payout' ? { hasSettlementChange: false, hasPayoutChange: true } : {}),
    validate: (x): Record<string, string> =>
      !x.hasSettlementChange && !x.hasPayoutChange ? { hasSettlementChange: 'Tick the settlement and / or the payout account change' } : {},
    // UAT 07.12.2026 p13/p14: existing particulars come from the core account mapping (Site Master)
    autofill: ({ site, frName, accounts }) => ({
      franchiseeName: frName ?? accounts?.frName,
      mobileNo: accounts?.frMobile,
      emailId: accounts?.frEmail,
      'settlementExisting.nameAsPerBank': accounts?.settlement?.holder ?? site?.account?.holder,
      'settlementExisting.bankName': accounts?.settlement?.bank ?? site?.account?.bank,
      'settlementExisting.accountNumber': accounts?.settlement?.accountNo ?? site?.account?.accountNo,
      'settlementExisting.ifscCode': accounts?.settlement?.ifsc ?? site?.account?.ifsc,
      'settlementExisting.aadhaarLinkedMobile': accounts?.frMobile,
      'settlementExisting.emailId': accounts?.frEmail,
      'payoutExisting.nameAsPerBank': accounts?.payout?.holder,
      'payoutExisting.bankName': accounts?.payout?.bank ?? site?.payout?.bank,
      'payoutExisting.accountNumber': accounts?.payout?.accountNo ?? site?.payout?.accountNo,
      'payoutExisting.ifscCode': accounts?.payout?.ifsc ?? site?.payout?.ifsc,
      'payoutExisting.aadhaarLinkedMobile': accounts?.frMobile,
      'payoutExisting.emailId': accounts?.frEmail,
    }),
    onChange: (prev, next) => {
      // turning the payout change on copies the new settlement account (as the current app did); the user can edit it
      if (next.hasPayoutChange && !prev.hasPayoutChange && !next.payoutNew?.accountNumber && next.settlementNew) {
        const { reasonForChange: _r, ...copy } = next.settlementNew as Record<string, any>
        void _r
        return { ...next, payoutNew: { ...copy, aadhaarLinkedMobile: copy.aadhaarLinkedMobile ?? next.mobileNo } }
      }
      return next
    },
    sections: [
      {
        title: 'ATM & Franchise Information',
        fields: [
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            placeholder: 'Enter ATM ID',
            hint: 'Details are filled from the Site Master',
          },
          { key: 'hpyCode', label: 'HPY Code', type: 'upper', half: true, placeholder: 'e.g. HPY-9921408' },
          { key: 'franchiseeName', label: 'Franchisee Name', required: true, half: true, placeholder: 'Enter Franchisee Name' },
          {
            key: 'mobileNo',
            label: 'Mobile Number',
            required: true,
            half: true,
            maxLength: 10,
            numeric: true,
            placeholder: 'Enter Mobile Number',
          },
          { key: 'requestDate', label: 'Request Date', type: 'date', half: true },
        ],
      },
      {
        title: 'Settlement Account',
        description: 'Nodal & Cash Replenishment Account',
        // client 12.12.2026: the same checkbox as the payout account turns the settlement change on / off
        compare: {
          existing: 'settlementExisting',
          next: 'settlementNew',
          nextHeader: (x) => (x.hasSettlementChange ? 'New WLA Account' : 'New (NA - No Change)'),
          toggle: { key: 'hasSettlementChange', label: 'Change Settlement Account details as well?' },
        },
        fields: [...existingParticulars('settlementExisting'), ...particulars('settlementNew', (x) => !!x.hasSettlementChange)],
      },
      {
        title: 'Payout Account',
        compare: {
          existing: 'payoutExisting',
          next: 'payoutNew',
          nextHeader: (x) => (x.hasPayoutChange ? 'New' : 'New (NA - No Change)'),
          toggle: { key: 'hasPayoutChange', label: 'Change Payout Account details as well?' },
        },
        fields: [...existingParticulars('payoutExisting'), ...particulars('payoutNew', (x) => !!x.hasPayoutChange)],
      },
      {
        title: 'Documents',
        fields: [
          {
            key: 'documentFileIds',
            label: 'Document',
            type: 'files',
            docTypes: ['Cancelled Cheque', 'Bank Statement', 'PAN Card Copy', 'Passbook Copy', 'Branch NOC Letter'],
            docList: 'acChange',
          },
        ],
      },
      {
        title: 'Note',
        description: 'Add operational notes, validation observations, or special instructions for finance approval.',
        fields: [{ key: 'note', label: 'Note', type: 'textarea', placeholder: 'Enter operational or review notes...' }],
      },
    ],
  },
  {
    key: 'account-openings',
    title: 'Account opening',
    singular: 'Account opening',
    icon: 'building',
    list: REGISTER_PATH['account-openings'],
    recordBase: REGISTER_PATH['account-openings'],
    group: 'bank',
    site: 'required',
    search: 'Record, franchisee, bank, account or CIF',
    filters: [
      { key: 'applicationId', label: 'Application ID', type: 'text', paths: ['@recordId'] },
      { key: 'accountType', label: 'Current account type', options: OPENING_TYPES, master: 'accountOpeningTypes', server: true },
      { key: 'accountStatus', label: 'Account status', options: ACC_STATUS, server: true },
      { key: 'siteId', label: 'Site ID', type: 'text', paths: ['@siteId'] },
      { key: 'bankName', label: 'Bank', options: 'banks' },
    ],
    defaultSort: '-data.applicationDate',
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchisee', 'franchiseeName', 'mobileNo', ['Franchisee', 'Mobile'], undefined, true),
      two('name', 'Account opening name', 'accountOpeningName', 'accountType', ['Account opening name', 'Account type'], undefined, true),
      two('bank', 'Bank', 'bankName', 'branchName', ['Bank', 'Branch'], undefined, true),
      plain('accountNumber', 'Account no.'),
      badge('accountStatus', 'Account'),
      date('applicationDate', 'Applied'),
      statusCol,
    ],
    csvExtra: [
      ['Site ID', (r) => r.siteId ?? ''],
      ['Email ID', txt('emailId')],
      ['IFSC', txt('ifscCode')],
      ['SOL ID', txt('solId')],
      ['Branch address', txt('branchAddress')],
      ['Branch manager', txt('branchManagerName')],
      ['Branch manager mobile', txt('branchManagerMobile')],
      ['Branch email', txt('branchEmailId')],
      ['CIF', txt('cifNumber')],
    ],
    summary: (r) => `${r.data.accountOpeningName || r.data.franchiseeName || ''} · ${r.data.bankName} ${r.data.accountType}`,
    defaults: () => ({ accountType: 'Individual', accountStatus: 'In Process', documentFileIds: [] }),
    autofill: ({ frName, accounts }) => ({
      franchiseeName: frName ?? accounts?.frName,
      mobileNo: accounts?.frMobile,
      emailId: accounts?.frEmail,
    }),
    // client UAT 13.12.2026: Franchise Details | Bank Details | Documents Upload (application date set by the system)
    sections: [
      {
        title: 'Franchise Details',
        description: 'Approve once the generated account number and IFSC are entered; approval makes the account Active.',
        fields: [
          { key: '@siteId', label: 'Site ID', half: true, lookup: 'site' },
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Details are filled from the Site Master',
          },
          { key: 'franchiseeName', label: 'FR Name', half: true },
          { key: 'mobileNo', label: 'Mobile Number', half: true, maxLength: 10, numeric: true, noBlank: true },
          { key: 'emailId', label: 'Email ID', half: true, noBlank: true },
          { key: 'applicationDate', label: 'Application Date', computed: true, half: true },
          {
            key: 'accountType',
            label: 'Current Account Type',
            type: 'select',
            options: OPENING_TYPES,
            master: 'accountOpeningTypes',
            required: true,
            half: true,
          },
          {
            key: 'accountOpeningName',
            label: 'Account Opening Name',
            required: true,
            half: true,
            placeholder: 'e.g. Mukesh Singh / M/s Vivswan Technology / M/s Dexter India',
          },
        ],
      },
      {
        title: 'Bank Details',
        fields: [
          { key: 'bankName', label: 'Bank Name', type: 'combo', source: 'banks', required: true, half: true },
          { key: 'branchName', label: 'Branch Name', half: true },
          {
            key: 'ifscCode',
            label: 'IFSC Code',
            type: 'upper',
            half: true,
            maxLength: 11,
            ifscFill: { bank: 'bankName', branch: 'branchName' },
            hint: 'Needed before approval',
            noBlank: true,
          },
          { key: 'solId', label: 'SOL ID', half: true },
          { key: 'branchAddress', label: 'Branch Address', type: 'textarea' },
          { key: 'branchManagerName', label: 'Branch Manager Name', half: true },
          { key: 'branchManagerMobile', label: 'Branch Manager Mobile', half: true, maxLength: 10, numeric: true, noBlank: true },
          { key: 'branchEmailId', label: 'Branch Email ID', half: true, noBlank: true },
        ],
      },
      {
        title: 'Account status',
        fields: [
          {
            key: 'accountNumber',
            label: 'Generated Account No.',
            half: true,
            hint: 'Needed before approval',
            maxLength: 18,
            numeric: true,
            noBlank: true,
          },
          { key: 'accountStatus', label: 'Account status', type: 'select', options: ACC_STATUS, half: true },
        ],
      },
      {
        title: 'Documents Upload',
        fields: [
          {
            key: 'documentFileIds',
            label: 'Document',
            type: 'files',
            docTypes: ['Application Form', 'KYC Documents', 'PAN Card', 'Aadhaar Card', 'Firm Registration', 'Cancelled Cheque', 'Other'],
            docList: 'accountOpening',
          },
        ],
      },
    ],
  },
  {
    key: 'settlement-banks',
    title: 'Settlement banks',
    singular: 'Settlement bank',
    icon: 'landmark',
    list: REGISTER_PATH['settlement-banks'],
    recordBase: REGISTER_PATH['settlement-banks'],
    group: 'bank',
    site: 'none',
    search: 'Bank, account, name or IFSC',
    filters: [
      { key: 'accountType', label: 'Account type', options: BANK_ACCOUNT_TYPES, master: 'settlementAccountTypes', server: true },
      { key: 'bankStatus', label: 'Bank status', options: BANK_STATUSES, server: true },
      { key: 'settlementCycle', label: 'Cycle', options: CYCLES, master: 'settlementCycles', server: true },
    ],
    columns: [
      recordCell,
      two('bank', 'Bank', 'bankName', 'branchLocation', ['Bank', 'Branch']),
      two('acc', 'Account', 'accountNo', 'ifscCode', ['Account no.', 'IFSC']),
      plain('accountName', 'Account name'),
      plain('accountType', 'Type'),
      plain('settlementCycle', 'Cycle'),
      money('dailyLimit', 'Daily limit'),
      badge('bankStatus', 'Bank status'),
      date('registeredDate', 'Registered'),
      statusCol,
    ],
    summary: (r) => `${r.data.bankName} · ${r.data.accountNo}`,
    defaults: () => ({ accountType: 'Nodal', settlementCycle: CYCLES[1], bankStatus: 'Standby' }),
    sections: [
      {
        title: 'Bank account',
        fields: [
          { key: 'bankName', label: 'Bank', type: 'combo', source: 'banks', required: true, half: true },
          { key: 'accountName', label: 'Account name', required: true, half: true },
          { key: 'accountNo', label: 'Account number', required: true, half: true },
          { key: 'ifscCode', label: 'IFSC', type: 'upper', required: true, half: true },
          { key: 'branchLocation', label: 'Branch', required: true, half: true },
          {
            key: 'accountType',
            label: 'Account type',
            type: 'select',
            options: BANK_ACCOUNT_TYPES,
            master: 'settlementAccountTypes',
            required: true,
            half: true,
          },
          { key: 'dailyLimit', label: 'Daily limit', type: 'money', required: true, half: true },
          {
            key: 'settlementCycle',
            label: 'Settlement cycle',
            type: 'select',
            options: CYCLES,
            master: 'settlementCycles',
            required: true,
            half: true,
          },
          { key: 'bankStatus', label: 'Bank status', type: 'select', options: BANK_STATUSES, half: true },
          { key: 'registeredDate', label: 'Registered on', type: 'date', required: true, half: true },
        ],
      },
    ],
  },
  // client 12.12.2026: Finance › Payout account = Sumit's Payout list + "New Payout Record" form (PayoutRecord.tsx), same
  // fields and sections; backend /finance/payout-accounts (approval writes the Site Master payout account)
  {
    key: 'payout-accounts',
    title: 'Payout account',
    singular: 'Payout account',
    newLabel: 'Payout AC',
    icon: 'wallet',
    list: REGISTER_PATH['payout-accounts'],
    recordBase: REGISTER_PATH['payout-accounts'],
    site: 'required',
    search: 'FR name, mobile, account holder or number',
    filters: [{ key: 'payoutStatus', label: 'Payout status', options: PAYOUT_STATUSES, server: true }],
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchise', 'frName', 'mobileNo', ['FR name', 'Mobile']),
      two('ben', 'Beneficiary', 'accName', 'panNo', ['Account holder', 'PAN']),
      two('acc', 'Account', 'accNo', 'ifsc', ['Account no.', 'IFSC']),
      plain('bankName', 'Bank'),
      plain('accountType', 'Type'),
      date('effectiveFrom', 'Effective'),
      badge('payoutStatus', 'Payout status'),
      statusCol,
    ],
    summary: (r) => `${r.data.accName ?? ''} · ${r.data.bankName ?? ''}`,
    // confirmAccNo is form-only: on a new record it must be typed; an opened record has none, so it is asked only if retyped
    defaults: () => ({ payoutStatus: 'Pending verification', documentFileIds: [], confirmAccNo: '' }),
    autofill: ({ site, frName, accounts }) => {
      const acc = accounts?.payout ?? accounts?.settlement
      const name = frName ?? accounts?.frName
      return {
        frName: name,
        mobileNo: accounts?.frMobile,
        emailId: accounts?.frEmail,
        accName: acc?.holder ?? name,
        accNo: acc?.accountNo ?? site?.payout?.accountNo,
        bankName: acc?.bank ?? site?.payout?.bank,
        ifsc: acc?.ifsc ?? site?.payout?.ifsc,
        panName: name,
      }
    },
    validate: (x): Record<string, string> =>
      x.confirmAccNo !== undefined && x.accNo && x.confirmAccNo !== x.accNo ? { confirmAccNo: 'The account numbers do not match' } : {},
    // client UAT 13.12.2026 (Payout Page 02): Franchise Details | Beneficiary Details | Documents Upload
    sections: [
      {
        title: 'Franchise Details',
        fields: [
          { key: '@siteId', label: 'Site ID', half: true, lookup: 'site' },
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Details are filled from the Site Master',
          },
          { key: 'frName', label: 'FR Name', half: true },
          { key: 'mobileNo', label: 'Mobile Number', half: true, maxLength: 10, numeric: true, noBlank: true },
          { key: 'emailId', label: 'Email ID', half: true, noBlank: true },
          { key: 'effectiveFrom', label: 'Effective Date', computed: true, half: true },
        ],
      },
      {
        title: 'Beneficiary Details',
        fields: [
          { key: 'bankName', label: 'Bank Name', type: 'combo', source: 'banks', required: true, half: true },
          { key: 'accName', label: 'Account Holder Name', required: true, half: true },
          { key: 'accNo', label: 'Account Number', required: true, half: true, maxLength: 18, numeric: true, hint: '9–18 digits' },
          {
            key: 'confirmAccNo',
            label: 'Confirm Account Number',
            requiredIf: (x) => x.confirmAccNo !== undefined,
            half: true,
            maxLength: 18,
            numeric: true,
          },
          { key: 'ifsc', label: 'IFSC Code', type: 'upper', required: true, half: true, maxLength: 11, ifscFill: { bank: 'bankName' } },
          {
            key: 'accountType',
            label: 'Account Type',
            type: 'select',
            options: ['Savings', 'Current'],
            master: 'bankAccountTypes',
            half: true,
          },
          { key: 'panName', label: 'PAN Name', required: true, half: true },
          { key: 'panNo', label: 'PAN Number', type: 'upper', required: true, half: true, maxLength: 10 },
        ],
      },
      {
        title: 'Documents Upload',
        fields: [
          {
            key: 'documentFileIds',
            label: 'Document',
            type: 'files',
            docTypes: ['Cancel Cheque', 'Bank Statement', 'Passbook', 'PAN Card', 'Email Confirmation PDF'],
            docList: 'payoutAccount',
          },
        ],
      },
    ],
  },
  {
    key: 'tds-compliance',
    title: 'TDS compliance',
    group: 'tds',
    singular: 'TDS compliance record',
    icon: 'fileText',
    list: REGISTER_PATH['tds-compliance'],
    recordBase: REGISTER_PATH['tds-compliance'],
    site: 'required',
    search: 'Record, ATM, franchise, PAN or BSR code',
    filters: [
      { key: 'financialYear', label: 'Financial year', options: fy, server: true, initial: currentFy, allLabel: 'All years' },
      { key: 'sectionCode', label: 'Section', options: SECTIONS, master: 'tdsSections', server: true },
      { key: 'franchiseName', label: 'Franchise Name', type: 'text' },
      { key: 'complianceStatus', label: 'Status', options: COMPLIANCE, server: true, allLabel: 'Any compliance status' },
      { key: 'form15GStatus', label: 'Form 15G/15H', options: FORM15G, server: true },
    ],
    defaultSort: '-data.annualWithdrawal',
    columns: [
      recordCell,
      siteCell,
      two('fr', 'Franchise Name', 'franchiseName', 'panNo', ['Franchise Name', 'PAN'], undefined, true),
      two('sec', 'Section', 'sectionCode', 'financialYear', ['Section', 'Financial year'], (v) => (v ? `FY ${v}` : ''), true),
      money('annualWithdrawal', 'Annual withdrawal'),
      { key: 'rate', header: 'Rate', align: 'right', cell: (r) => `${r.data.tdsRate ?? 0}%`, csv: txt('tdsRate'), sortKey: 'data.tdsRate' },
      money('tdsDeducted', 'TDS deducted'),
      plain('challanBsrCode', 'BSR code'),
      plain('form15GStatus', 'Form 15G'),
      badge('complianceStatus', 'Status'),
      statusCol,
    ],
    csvExtra: [
      ['Site ID', (r) => r.siteId ?? ''],
      ['Last audit', txt('lastAuditDate')],
    ],
    serverFields: ['franchiseName', 'tdsDeducted'],
    summary: (r) => `${r.data.franchiseName ?? ''} · ${r.data.sectionCode} · FY ${r.data.financialYear}`,
    defaults: () => ({
      sectionCode: '194N',
      financialYear: fy[1],
      tdsRate: 2,
      form15GStatus: 'Not Submitted',
      complianceStatus: 'Certificate Pending',
    }),
    autofill: ({ frName, gst }) => ({ franchiseName: frName, panNo: gst?.panNumber }),
    sections: [
      {
        title: 'Franchise and section',
        fields: [
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Details are filled from the Site Master',
          },
          { key: '@siteId', label: 'Site ID', half: true, lookup: 'site' },
          { key: 'franchiseName', label: 'Franchise', computed: true, half: true },
          { key: 'panNo', label: 'PAN', type: 'upper', required: true, half: true },
          { key: 'sectionCode', label: 'Section', type: 'select', options: SECTIONS, master: 'tdsSections', required: true, half: true },
          { key: 'financialYear', label: 'Financial year', type: 'select', options: fy, required: true, half: true },
        ],
      },
      {
        title: 'TDS',
        description: 'TDS deducted = annual withdrawal × rate, shown live and calculated again by the server.',
        fields: [
          { key: 'annualWithdrawal', label: 'Annual withdrawal', type: 'money', required: true, half: true },
          {
            key: 'tdsRate',
            label: 'TDS rate',
            type: 'select',
            options: [1, 2, 5, 10],
            optionLabel: (o) => `${o}%`,
            required: true,
            half: true,
          },
          { key: 'tdsDeducted', label: 'TDS deducted', type: 'money', computed: true, half: true },
          {
            key: 'challanBsrCode',
            label: 'Challan BSR code',
            half: true,
            hint: '7 digits; needed for Compliant',
            requiredIf: (x) => x.complianceStatus === 'Compliant',
            noBlank: true,
          },
          { key: 'form15GStatus', label: 'Form 15G/15H', type: 'select', options: FORM15G, required: true, half: true },
          { key: 'complianceStatus', label: 'Compliance status', type: 'select', options: COMPLIANCE, half: true },
          { key: 'lastAuditDate', label: 'Last audit', type: 'date', half: true },
          { key: 'certificateFileId', label: 'TDS certificate', type: 'file', half: true },
        ],
      },
    ],
  },
  {
    key: 'salaries',
    title: 'Staff salary',
    singular: 'Salary record',
    icon: 'users',
    list: REGISTER_PATH['salaries'],
    recordBase: REGISTER_PATH['salaries'],
    group: 'hr',
    site: 'none',
    search: 'Record, employee ID, name or department',
    filters: [
      { key: 'empId', label: 'Employee ID', type: 'text' },
      { key: 'fYear', label: 'Financial year', options: 'fy' },
      { key: 'month', label: 'Month', options: MONTHS, server: true },
      { key: 'paymentStatus', label: 'Status', options: SAL_PAY, server: true, allLabel: 'Any payment status' },
      { key: 'department', label: 'Department', options: 'departments', server: true },
      { key: 'bankName', label: 'Bank', options: 'banks' },
    ],
    payment: { statuses: SAL_PAY, paid: 'Paid', unpaid: 'Pending', needsDate: true, needsUtr: true },
    fyKey: 'fYear',
    unique: { fields: ['empId', 'fYear', 'month'], message: 'A salary record for this employee and month already exists' },
    columns: [
      recordCell,
      two('emp', 'Employee', 'empName', 'empId', ['Employee', 'Employee ID']),
      two('dept', 'Department', 'department', 'designation', ['Department', 'Designation']),
      {
        key: 'period',
        header: 'Month',
        cell: (r) => (
          <span className="whitespace-nowrap">
            {r.data.month} {r.data.fYear}
          </span>
        ),
        csv: (r) => `${r.data.month} ${r.data.fYear}`,
        csvCols: [
          ['Month', (r) => String(r.data.month ?? '')],
          ['Financial year', (r) => String(r.data.fYear ?? '')],
        ],
      },
      money('grossSalary', 'Gross Salary'),
      money('totalDeductions', 'Deductions'),
      money('netSalary', 'Net'),
      badge('paymentStatus', 'Payment', payTone),
      date('paymentDate', 'Paid on'),
      statusCol,
    ],
    csvExtra: [
      ['Working days', txt('workingDays')],
      ['Paid days', txt('paidDays')],
      ['Bank', txt('bankName')],
      ['Account', txt('accountNumber')],
      ['IFSC', txt('ifscCode')],
      ['UTR', txt('utrNumber')],
      ...CONTACT_CSV,
    ],
    validate: contactErrors,
    serverFields: ['empName', 'designation', 'department', 'grossSalary', 'totalDeductions', 'netSalary'],
    summary: (r) => `${r.data.empName ?? r.data.empId} · ${r.data.month} ${r.data.fYear} · net ${inr(r.data.netSalary)}`,
    defaults: () => ({ fYear: fy[1], workingDays: 30, paidDays: 30, paymentStatus: 'Pending' }),
    sections: [
      {
        title: 'Employee and attendance',
        description: 'Name, designation and department come from the employee record.',
        fields: [
          { key: 'empId', label: 'Employee ID', type: 'employee', required: true },
          { key: 'empName', label: 'Employee name', computed: true, half: true },
          { key: 'designation', label: 'Designation', computed: true, half: true },
          { key: 'department', label: 'Department', computed: true, half: true },
          { key: 'fYear', label: 'Financial year', type: 'select', options: fy, required: true, half: true },
          { key: 'month', label: 'Month', type: 'select', options: MONTHS, required: true, half: true },
          { key: 'workingDays', label: 'Total Working Days', type: 'number', required: true, half: true },
          { key: 'paidDays', label: 'Paid days', type: 'number', required: true, half: true, hint: 'Not more than working days' },
        ],
      },
      {
        title: 'Earnings',
        fields: [
          { key: 'basicSalary', label: 'Basic Salary (₹)', type: 'money', required: true, half: true },
          { key: 'hra', label: 'HRA', type: 'money', half: true },
          { key: 'specialAllowance', label: 'Special allowance', type: 'money', half: true },
          { key: 'conveyance', label: 'Conveyance', type: 'money', half: true },
          { key: 'grossSalary', label: 'Gross Salary (₹)', type: 'money', computed: true, half: true },
        ],
      },
      {
        title: 'Deductions',
        description: 'Gross, total deductions and net are shown live and calculated again by the server.',
        fields: [
          { key: 'pfDeduction', label: 'PF', type: 'money', half: true },
          { key: 'esiDeduction', label: 'ESI', type: 'money', half: true },
          { key: 'profTax', label: 'Professional tax', type: 'money', half: true },
          { key: 'tdsDeduction', label: 'TDS', type: 'money', half: true },
          { key: 'otherDeductions', label: 'Other Deductions (₹)', type: 'money', half: true },
          { key: 'totalDeductions', label: 'Total deductions', type: 'money', computed: true, half: true },
          { key: 'netSalary', label: 'Net salary', type: 'money', computed: true, half: true },
        ],
      },
      {
        title: 'Disbursement',
        fields: [
          { key: 'bankName', label: 'Bank', type: 'combo', source: 'banks', half: true },
          { key: 'accountNumber', label: 'Account number', half: true, noBlank: true },
          { key: 'ifscCode', label: 'IFSC', type: 'upper', half: true, noBlank: true },
          { key: 'paymentStatus', label: 'Payment status', type: 'select', options: SAL_PAY, half: true },
          {
            key: 'paymentDate',
            label: 'Payment date',
            type: 'date',
            half: true,
            hint: 'Needed when paid',
            requiredIf: (x) => x.paymentStatus === 'Paid',
          },
          {
            key: 'utrNumber',
            label: 'UTR',
            type: 'upper',
            half: true,
            hint: 'Needed when paid',
            requiredIf: (x) => x.paymentStatus === 'Paid',
            noBlank: true,
          },
          { key: 'remarks', label: 'Remarks', type: 'textarea' },
        ],
      },
      {
        title: 'Contact',
        description: 'Who to contact about this payment.',
        fields: CONTACT_FIELDS,
      },
    ],
  },
  {
    key: 'staff-expenses',
    title: 'Staff expenses',
    singular: 'Expense claim',
    icon: 'receipt',
    list: REGISTER_PATH['staff-expenses'],
    recordBase: REGISTER_PATH['staff-expenses'],
    group: 'hr',
    site: 'none',
    search: 'Claim, employee ID, name or bill no.',
    filters: [
      { key: 'category', label: 'Category', options: EXPENSE_CATEGORIES, master: 'staffExpenseCategories', server: true },
      { key: 'paymentStatus', label: 'Payment', options: EXP_PAY, server: true },
      { key: 'department', label: 'Department', options: 'departments', server: true },
      { key: 'bankName', label: 'Bank', options: 'banks' },
    ],
    payment: { statuses: EXP_PAY, paid: 'Paid', unpaid: 'Pending', needsDate: false, needsUtr: true },
    columns: [
      recordCell,
      two('emp', 'Employee', 'empName', 'empId', ['Employee', 'Employee ID']),
      plain('category', 'Category'),
      date('expenseDate', 'Expense date'),
      plain('billNumber', 'Bill no.'),
      money('billAmount', 'Bill'),
      money('approvedAmount', 'Approved'),
      money('reimbursementAmount', 'Reimbursement'),
      badge('paymentStatus', 'Payment', payTone),
      statusCol,
    ],
    csvExtra: [
      ['Department', txt('department')],
      ['Claim date', txt('claimDate')],
      ['Payment date', txt('paymentDate')],
      ['UTR', txt('utrNumber')],
      ...CONTACT_CSV,
    ],
    validate: contactErrors,
    serverFields: ['empName', 'department', 'reimbursementAmount'],
    summary: (r) => `${r.data.empName ?? r.data.empId} · ${r.data.category} · ${inr(r.data.billAmount)}`,
    defaults: () => ({ category: 'Travel & Conveyance', paymentStatus: 'Pending' }),
    sections: [
      {
        title: 'Claim',
        description: 'Name, designation and department come from the employee record.',
        fields: [
          { key: 'empId', label: 'Employee ID', type: 'employee', required: true },
          { key: 'empName', label: 'Employee name', computed: true, half: true },
          { key: 'designation', label: 'Designation', computed: true, half: true },
          { key: 'department', label: 'Department', computed: true, half: true },
          {
            key: 'category',
            label: 'Expense Category',
            type: 'select',
            options: EXPENSE_CATEGORIES,
            master: 'staffExpenseCategories',
            required: true,
            half: true,
          },
          { key: 'billNumber', label: 'Bill / Receipt Number', required: true, half: true },
          { key: 'expenseDate', label: 'Expense date', type: 'date', required: true, half: true },
          { key: 'claimDate', label: 'Claim date', type: 'date', required: true, half: true },
          { key: 'billAmount', label: 'Bill amount', type: 'money', required: true, half: true },
          { key: 'taxAmount', label: 'GST / tax in the bill', type: 'money', half: true },
          { key: 'billFileId', label: 'Bill', type: 'file', half: true, hint: 'Needed before approval' },
          { key: 'description', label: 'Expense Description & Business Purpose', type: 'textarea' },
        ],
      },
      {
        title: 'Verification',
        description: 'Reimbursement = approved − deduction, shown live and calculated again by the server.',
        fields: [
          {
            key: 'approvedAmount',
            label: 'Approved amount',
            type: 'money',
            half: true,
            hint: 'Defaults to the bill amount; not more than the bill',
            noBlank: true,
          },
          { key: 'deductionAmount', label: 'Deduction / disallowed', type: 'money', half: true },
          { key: 'reimbursementAmount', label: 'Final Reimbursement (₹)', type: 'money', computed: true, half: true },
        ],
      },
      {
        title: 'Payment',
        fields: [
          { key: 'bankName', label: 'Bank', type: 'combo', source: 'banks', half: true },
          { key: 'accountNumber', label: 'Account number', half: true, noBlank: true },
          { key: 'ifscCode', label: 'IFSC', type: 'upper', half: true, noBlank: true },
          { key: 'paymentStatus', label: 'Payment status', type: 'select', options: EXP_PAY, half: true },
          { key: 'paymentDate', label: 'Payment date', type: 'date', half: true },
          {
            key: 'utrNumber',
            label: 'UTR',
            type: 'upper',
            half: true,
            hint: 'Needed when paid',
            requiredIf: (x) => x.paymentStatus === 'Paid',
            noBlank: true,
          },
          { key: 'remarks', label: 'Remarks & Audit Notes', type: 'textarea' },
        ],
      },
      {
        title: 'Contact',
        description: 'Who to contact about this payment.',
        fields: CONTACT_FIELDS,
      },
    ],
  },
  // client spec "Final Draft for Web CRM – 14.11.2026": Overage / Shortage payments (separate database). Amounts may be
  // negative / decimal; the ATM ID fills FR contact and the paid-to account (payout account, else the franchise saving
  // account). Backend /finance/overage-payments (+ /import Excel upload, /export in the sheet's column order).
  {
    key: 'overage-payments',
    title: 'Overage / Shortage payments',
    singular: 'Overage / shortage payment',
    newLabel: 'New payment',
    icon: 'arrowLeftRight',
    list: REGISTER_PATH['overage-payments'],
    recordBase: REGISTER_PATH['overage-payments'],
    site: 'required',
    search: 'Record, ATM, transaction ID, sender, contact, account or UTR',
    filters: [
      { key: 'paymentType', label: 'Payment type', options: OVERAGE_TYPES, master: 'overagePaymentTypes', server: true },
      { key: 'paymentMode', label: 'Payment mode', options: OVERAGE_MODES, server: true },
      { key: 'transactionDate', label: 'Transaction date', type: 'dateRange' },
      { key: 'paymentDate', label: 'Payment date', type: 'dateRange' },
    ],
    columns: [
      recordCell,
      plain('paymentType', 'Payment Type'),
      date('transactionDate', 'Transaction Date'),
      siteCell,
      plain('transactionId', 'Transaction ID'),
      money('amount', 'Amount (₹)'),
      plain('senderName', 'Sender Name'),
      plain('frContact', 'FR Contact'),
      plain('paidToAccount', 'Paid to Account Number'),
      date('paymentDate', 'Payment Date'),
      plain('utrNumber', 'UTR'),
      plain('paymentMode', 'Payment Mode'),
      statusCol,
    ],
    csvExtra: [
      ['FR Name', txt('frName')],
      ['Remarks', txt('remarks')],
    ],
    serverFields: ['accountSource'],
    summary: (r) => `${r.data.paymentType ?? ''} · ${inr(r.data.amount)} · ${r.atmId ?? ''}`,
    defaults: () => ({ paymentType: 'Overage', proofFileIds: [] }),
    autofill: ({ accounts, frName }) => {
      const acc = accounts?.payout ?? accounts?.saving
      return {
        frName: frName ?? accounts?.frName,
        frContact: accounts?.frMobile,
        paidToAccount: acc?.accountNo,
        paidToHolder: acc?.holder ?? accounts?.frName,
        paidToBank: acc?.bank,
        paidToIfsc: acc?.ifsc,
      }
    },
    formNote:
      'Enter the ATM ID: FR name, FR contact and the paid-to account come from the Site Master and the account mapping. Use a minus sign for a negative amount (e.g. -2533.33). Payment date, mode and UTR are needed before submitting for approval.',
    sections: [
      {
        title: 'Transaction',
        fields: [
          {
            key: '@atmId',
            label: 'ATM ID',
            type: 'upper',
            required: true,
            half: true,
            lookup: 'site',
            hint: 'Details are filled from the Site Master',
          },
          {
            key: 'paymentType',
            label: 'Payment Type',
            type: 'combo',
            options: OVERAGE_TYPES,
            master: 'overagePaymentTypes',
            required: true,
            half: true,
            hint: 'Pick one or choose Other to type a new type',
          },
          { key: 'transactionDate', label: 'Transaction Date', type: 'date', required: true, half: true },
          { key: 'transactionId', label: 'Transaction ID', half: true },
          {
            key: 'amount',
            label: 'Amount (₹)',
            type: 'signedMoney',
            required: true,
            half: true,
            hint: 'Overage amount; may be negative or have paise',
          },
          { key: 'senderName', label: 'Sender Name', half: true },
        ],
      },
      {
        title: 'Beneficiary',
        description: 'Filled from the franchise / payout account mapping when empty; edit if the payment went elsewhere.',
        fields: [
          { key: 'frName', label: 'FR Name', half: true },
          { key: 'frContact', label: 'FR Contact', half: true, maxLength: 20 },
          { key: 'paidToAccount', label: 'Paid to Account Number', half: true, maxLength: 30, noBlank: true },
          { key: 'paidToHolder', label: 'Account holder', half: true },
          { key: 'paidToBank', label: 'Bank', type: 'combo', source: 'banks', half: true },
          { key: 'paidToIfsc', label: 'IFSC', type: 'upper', half: true, maxLength: 11, noBlank: true, ifscFill: { bank: 'paidToBank' } },
          { key: 'accountSource', label: 'Account from', computed: true, half: true },
        ],
      },
      {
        title: 'Payment',
        fields: [
          { key: 'paymentDate', label: 'Payment Date', type: 'date', half: true, noBlank: true },
          { key: 'paymentMode', label: 'Payment Mode', type: 'select', options: OVERAGE_MODES, half: true, noBlank: true },
          { key: 'utrNumber', label: 'UTR Number', type: 'upper', half: true, noBlank: true, hint: 'Needed before approval (except cash)' },
          { key: 'remarks', label: 'Remarks', type: 'textarea' },
          { key: 'proofFileIds', label: 'Proof', type: 'files' },
        ],
      },
    ],
    bulkImport: {
      columns: [
        'S.N.',
        'Payment Type',
        'Transaction Date',
        'ATM ID',
        'Transaction ID',
        'Overage Amount',
        'Sender Name',
        'FR Contact',
        'Paid to Account Number',
        'Payment Date',
        'UTR Number',
        'Payment Mode',
        'Remarks',
      ],
      note: 'First sheet, first row = headers. Dates as 05.11.2026 or 2026-11-05; amounts like 5266.67 or -2533.33. Each valid row is saved as a Draft; blank FR contact / account are filled from the ATM.',
    },
    serverExport: true,
  },
  // client spec 14.11.2026: ICICI SR page & database — settlement / fund requests of ATMs mapped to ICICI (Account Mapping
  // type ICICI SR). The ATM fills the FR name and ICICI bank / account / SOL-ID / HPY code from that mapping on save.
  {
    key: 'icici-sr',
    title: 'ICICI SR',
    singular: 'ICICI SR',
    newLabel: 'New ICICI SR',
    icon: 'fileText',
    list: REGISTER_PATH['icici-sr'],
    recordBase: REGISTER_PATH['icici-sr'],
    site: 'required',
    search: 'Record, ATM, SR number, FR name, account, HPY code or UTR',
    filters: [
      { key: 'srStatus', label: 'SR status', options: SR_STATUSES, server: true },
      { key: 'srDate', label: 'SR date', type: 'dateRange' },
      { key: 'creditDate', label: 'Credit date', type: 'dateRange' },
    ],
    columns: [
      recordCell,
      date('srDate', 'Date'),
      siteCell,
      plain('frName', 'FR Name'),
      two('acc', 'Bank / Account', 'bankName', 'accountNumber', ['Bank', 'Account']),
      plain('srNumber', 'SR Number'),
      money('requestedAmount', 'Requested'),
      money('approvedAmount', 'Approved / Credited'),
      date('creditDate', 'Credit Date'),
      plain('utrNumber', 'UTR'),
      badge('srStatus', 'SR Status'),
      statusCol,
    ],
    csvExtra: [
      ['IFSC', txt('ifscCode')],
      ['SOL ID', txt('branchSolId')],
      ['HPY code', txt('hpyCode')],
      ['Account mapping', txt('mappingRecordId')],
      ['Remarks', txt('remarks')],
    ],
    serverFields: ['mappingRecordId', 'mappingStatus'],
    summary: (r) => `${r.data.srNumber ?? ''} · ${inr(r.data.requestedAmount)} · ${r.data.srStatus ?? ''}`,
    defaults: () => ({ srStatus: 'Raised', documentFileIds: [] }),
    autofill: ({ frName, accounts }) => ({ frName: frName ?? accounts?.frName }),
    validate: (x): Record<string, string> => {
      const e: Record<string, string> = {}
      if (x.srStatus === 'Credited') {
        if (!x.approvedAmount) e.approvedAmount = 'Enter the credited amount'
        if (!x.creditDate) e.creditDate = 'Enter the credit date'
        if (!x.utrNumber) e.utrNumber = 'Enter the UTR'
      }
      if (x.approvedAmount && x.requestedAmount && x.approvedAmount > x.requestedAmount)
        e.approvedAmount = 'Cannot be more than the requested amount'
      if (x.srStatus === 'Rejected' && !x.remarks) e.remarks = 'Give the rejection reason'
      return e
    },
    formNote:
      'Enter the ATM ID: the ICICI bank, account, SOL-ID and HPY code come from the ATM’s ICICI account mapping when left empty (Finance › Settlement Bank › Account Mapping).',
    sections: [
      {
        title: 'SR',
        fields: [
          { key: '@siteId', label: 'Site ID', half: true, lookup: 'site' },
          { key: '@atmId', label: 'ATM ID', type: 'upper', required: true, half: true, lookup: 'site' },
          { key: 'srDate', label: 'Date', type: 'date', required: true, half: true },
          { key: 'srNumber', label: 'SR Number', type: 'upper', required: true, half: true },
          { key: 'frName', label: 'FR Name', half: true },
          { key: 'srStatus', label: 'Status', type: 'select', options: SR_STATUSES, required: true, half: true },
        ],
      },
      {
        title: 'ICICI account (from the account mapping)',
        fields: [
          { key: 'bankName', label: 'Bank', type: 'combo', source: 'banks', half: true },
          { key: 'accountNumber', label: 'Account number', half: true, maxLength: 30, noBlank: true },
          { key: 'ifscCode', label: 'IFSC', type: 'upper', half: true, maxLength: 11, noBlank: true },
          { key: 'branchSolId', label: 'SOL ID', half: true },
          { key: 'hpyCode', label: 'HPY code', half: true },
          { key: 'mappingStatus', label: 'Mapping status', computed: true, half: true },
          {
            key: 'mappingRecordId',
            label: 'Account mapping record',
            computed: true,
            half: true,
            linkTo: (v) => `/finance/account-mapping/${encodeURIComponent(v)}`,
          },
        ],
      },
      {
        title: 'Amounts & credit',
        fields: [
          { key: 'requestedAmount', label: 'Requested Amount', type: 'money', required: true, half: true },
          {
            key: 'approvedAmount',
            label: 'Approved / Credited Amount',
            type: 'money',
            half: true,
            requiredIf: (x) => x.srStatus === 'Credited',
          },
          {
            key: 'creditDate',
            label: 'Credit Date',
            type: 'date',
            half: true,
            noBlank: true,
            requiredIf: (x) => x.srStatus === 'Credited',
          },
          { key: 'utrNumber', label: 'UTR', type: 'upper', half: true, noBlank: true, requiredIf: (x) => x.srStatus === 'Credited' },
          { key: 'remarks', label: 'Remarks', type: 'textarea', requiredIf: (x) => x.srStatus === 'Rejected' },
          { key: 'documentFileIds', label: 'Documents', type: 'files' },
        ],
      },
    ],
    serverExport: true,
  },
]

export const reg = (key: string) => REGISTERS.find((r) => r.key === key)!

export const GROUPS: Record<GroupKey, { label: string; to: string; key: string }[]> = {
  // TDS: the finance compliance register and the TDS letters uploaded in operations share one box.
  tds: [
    { label: 'TDS compliance', to: '/finance/tds-compliance', key: 'tds-compliance' },
    { label: 'TDS letters', to: '/operations/tds-letters', key: 'tds-letters' },
  ],
  gst: [
    { label: 'Invoices', to: '/finance/gst-invoices', key: 'gst-invoices' },
    { label: 'Monthly run', to: '/finance/gst-invoices/monthly-run', key: 'gst-monthly' },
    { label: 'Exceptions', to: '/finance/gst-invoices/exceptions', key: 'gst-exceptions' },
    { label: 'Dispatch log', to: '/finance/gst-invoices/dispatch-log', key: 'gst-dispatch' },
    { label: 'GST mapping', to: '/finance/gst-mapping', key: 'gst-mappings' },
  ],
  bank: [
    { label: 'Account mapping', to: '/finance/account-mapping', key: 'settlement-mappings' },
    { label: 'A/C change requests', to: '/finance/change-request', key: 'ac-change-requests' },
    { label: 'Account opening', to: '/finance/account-opening', key: 'account-openings' },
    { label: 'Settlement banks', to: '/finance/settlement-bank/banks', key: 'settlement-banks' },
  ],
  hr: [
    { label: 'Salary', to: '/finance/staff-salary', key: 'salaries' },
    { label: 'Expenses', to: '/finance/expenses', key: 'staff-expenses' },
  ],
}
export const GROUP_TITLE: Record<GroupKey, string> = { gst: 'GST', bank: 'Settlement account', hr: 'HR payments', tds: 'TDS' }
