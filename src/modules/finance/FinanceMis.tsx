// MIS & Reports › the finance registers (security deposit, CLF, settlement account mapping, A/C change request, account
// opening), client 23.12.2026: every record with every field of its form, plus who created, verified and approved it.
// The columns come from the register's own setup (registers.tsx), so a field added to a form shows here by itself.
// View only: nothing is created, approved, paid or deleted here. Amounts are stored in paise.
import { Fragment } from 'react'
import { useNavigate } from 'react-router-dom'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { countOf, distinct, totalOf, type Fact, type Group } from '@/modules/reports/ReportAnalytics'
import { MisReport, at, count, money, onDay, percent, type MisColumn, type MisFilter } from '@/modules/reports/MisReport'
import { fetchAllPages, getPath, statusLabel, type FinRec } from './lib'
import type { Field, Register } from './registers'

const rupees = (key: string) => (r: FinRec) => (Number(getPath(r.data, key)) || 0) / 100
const text = (path: string) => (r: FinRec) => String(getPath(r.data, path) ?? '')

type MisGroup = Omit<Group<FinRec>, 'pick'> & { pick?: string }
type Spec = {
  date: (r: FinRec) => string | undefined
  dateLabel: string
  amount?: string
  trend?: string
  facts?: (rows: FinRec[]) => Fact[]
  groups: MisGroup[]
}
const SPEC: Record<string, Spec> = {
  'security-deposits': {
    date: (r) => r.data.transactionDate ?? r.data.paymentDate,
    dateLabel: 'Transaction date',
    amount: 'amount',
    trend: 'Security deposit',
    groups: [
      { title: 'Deposit by SD plan', icon: 'layers', by: text('sdPlan'), sum: rupees('amount') },
      { title: 'Deposit by franchisee', icon: 'users', by: text('franchiseeName'), sum: rupees('amount'), pick: 'franchiseeName' },
      { title: 'Deposit status', icon: 'shield', by: text('sdStatus'), pick: 'sdStatus' },
      { title: 'Payment type', icon: 'wallet', by: text('paymentType'), pick: 'paymentType' },
      { title: 'Category', icon: 'folder', by: text('depositCategory'), pick: 'depositCategory' },
    ],
  },
  clf: {
    date: (r) => r.data.transactionDate ?? r.data.paymentDate,
    dateLabel: 'Transaction date',
    amount: 'clfAmount',
    trend: 'CLF amount',
    groups: [
      { title: 'CLF by settlement bank', icon: 'building', by: text('settlementBank'), sum: rupees('clfAmount'), pick: 'settlementBank' },
      { title: 'CLF by franchisee', icon: 'users', by: text('franchiseeName'), sum: rupees('clfAmount'), pick: 'franchiseeName' },
      { title: 'CLF count', icon: 'layers', by: text('clfStatus'), pick: 'clfStatus' },
      { title: 'Payment type', icon: 'wallet', by: text('paymentType'), pick: 'paymentType' },
    ],
  },
  'settlement-mappings': {
    date: (r) => r.data.effectiveDate,
    dateLabel: 'Effective date',
    groups: [
      { title: 'Mappings by type', icon: 'layers', by: text('mappingType'), pick: 'mappingType' },
      { title: 'Mappings by state', icon: 'mapPin', by: text('state'), pick: 'state' },
      { title: 'Mappings by franchisee', icon: 'users', by: text('franchiseeName'), pick: 'franchiseeName' },
    ],
  },
  'ac-change-requests': {
    date: (r) => r.data.requestDate,
    dateLabel: 'Request date',
    facts: (rows) => [
      { label: 'Settlement account changes', value: countOf(rows, (r) => r.data.hasSettlementChange), icon: 'building' },
      { label: 'Payout account changes', value: countOf(rows, (r) => r.data.hasPayoutChange), icon: 'wallet' },
    ],
    groups: [
      { title: 'New settlement bank', icon: 'building', by: text('settlementNew.bankName') },
      { title: 'New payout bank', icon: 'wallet', by: text('payoutNew.bankName') },
      { title: 'Requests by franchisee', icon: 'users', by: text('franchiseeName'), pick: 'franchiseeName' },
    ],
  },
  'account-openings': {
    date: (r) => r.data.applicationDate,
    dateLabel: 'Application date',
    facts: (rows) => [
      { label: 'Accounts active', value: countOf(rows, (r) => r.data.accountStatus === 'Active'), icon: 'checkCircle' },
      { label: 'KYC verified', value: countOf(rows, (r) => r.data.kycStatus === 'Verified'), icon: 'shield' },
    ],
    groups: [
      { title: 'Accounts by stage', icon: 'layers', by: text('stage'), pick: 'stage' },
      { title: 'Accounts by bank', icon: 'building', by: text('bankName'), pick: 'bankName' },
      { title: 'Account type', icon: 'user', by: text('accountType'), pick: 'accountType' },
    ],
  },
}

/** A stored value as text, by the kind of form field it was typed in. */
function valueOf(f: Field, r: FinRec): string {
  const v = getPath(r.data, f.key) as unknown
  if (v == null || v === '') return ''
  if (f.type === 'money' || f.type === 'signedMoney') return money(Number(v) / 100)
  if (f.type === 'date') return onDay(String(v))
  if (f.type === 'file') return 'Attached'
  if (f.type === 'files') return Array.isArray(v) && v.length ? `${v.length} attached` : ''
  if (f.type === 'kyc')
    return (Array.isArray(v) ? (v as Record<string, string>[]) : [])
      .filter((k) => k.docRefNo || k.vendorName)
      .map((k) => [k.person, k.vendorName, k.docType, k.docRefNo].filter(Boolean).join(' '))
      .join('; ')
  if (typeof v === 'boolean') return v ? 'Yes' : 'No'
  if (Array.isArray(v)) return v.filter((x) => typeof x !== 'object').join(', ')
  if (typeof v === 'object') return ''
  return f.optionLabel ? f.optionLabel(v as string | number) : String(v)
}

/** What the CSV adds that no form field holds; its other extras repeat a form field under a shorter name. */
const NOT_ON_FORM = new Set(['Receipt no.', 'Site Master update', 'WLA account', 'Payout account', 'Signed copy', 'IRN'])

const same = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/** The register's own columns (or the report's, `lead`) first under their own names, then every other field of its form, then the approval trail.
 * `shown`: form fields the lead columns already hold under another name. */
export function columnsOf(cfg: Register, lead?: MisColumn<FinRec>[], shown: string[] = []): MisColumn<FinRec>[] {
  const out: MisColumn<FinRec>[] = []
  const seen = new Set<string>()
  const add = (c: MisColumn<FinRec>) => {
    if (seen.has(same(c.header))) return
    seen.add(same(c.header))
    out.push(c)
  }
  lead?.forEach(add)
  for (const c of lead ? [] : cfg.columns)
    add({
      header: c.header,
      align: c.align,
      text: c.csv ?? (() => ''),
      cell: (r) => <Fragment>{c.cell(r)}</Fragment>,
      id: c.key === 'site',
    })
  // "ATM / site" shows both ids in one cell; the file gets each in its own column
  if (lead || cfg.columns.some((c) => c.key === 'site')) {
    add({ header: 'ATM ID', text: (r) => r.atmId ?? '' })
    add({ header: 'Site ID', text: (r) => r.siteId ?? '' })
  }
  add({ header: 'Franchise ID', text: (r) => r.frId ?? '' })
  for (const s of cfg.sections)
    for (const f of s.fields) {
      if (f.key.startsWith('@') || shown.includes(f.key)) continue
      // existing and new particulars carry the same labels: their section tells them apart
      const nested = f.key.includes('.') && cfg.sections.some((o) => o.fields.some((x) => x !== f && x.label === f.label))
      const side = f.key.split('.')[0]
      const name = nested ? `${f.label} (${side.replace(/([A-Z])/g, ' $1').toLowerCase()})` : f.label
      add({
        header: name,
        align: f.type === 'money' || f.type === 'signedMoney' ? 'right' : undefined,
        wide: f.type === 'textarea' || f.type === 'kyc' || f.type === undefined || f.type === 'combo',
        text: (r) => valueOf(f, r),
      })
    }
  for (const [header, csv] of cfg.csvExtra ?? []) if (NOT_ON_FORM.has(header)) add({ header, text: csv, wide: true })
  add({ header: 'Version', align: 'right', text: (r) => String(r.version) })
  add({ header: 'Created by', text: (r) => r.createdByName ?? '' })
  add({ header: 'Created on', text: (r) => at(r.createdAt) })
  add({ header: 'Verified by', text: (r) => r.verifiedByName ?? '' })
  add({ header: 'Verified on', text: (r) => at(r.verifiedAt) })
  add({ header: 'Approved by', text: (r) => r.approvedByName ?? '' })
  add({ header: 'Approved on', text: (r) => at(r.approvedAt) })
  add({ header: 'Reject reason', text: (r) => r.rejectReason ?? '', wide: true })
  add({ header: 'Correction reason', text: (r) => r.correctionReason ?? '', wide: true })
  add({ header: 'Locked', text: (r) => (r.locked == null ? '' : r.locked ? 'Yes' : 'No') })
  add({ header: 'Last updated', text: (r) => at(r.updatedAt) })
  return out
}

export function FinanceMis({ cfg }: { cfg: Register }) {
  const navigate = useNavigate()
  const allow = useCanIn('Finance')
  const load = useApi(() => fetchAllPages(cfg.key, {}), [cfg.key])
  const s = SPEC[cfg.key] ?? { date: (r) => r.createdAt, dateLabel: 'Created', groups: [] }
  const amount = s.amount ? rupees(s.amount) : undefined
  const label = (r: FinRec) => statusLabel(r.status, cfg.key)
  const filters: MisFilter<FinRec>[] = [
    { key: 'status', label: 'Approval', any: 'All statuses', of: label, bar: true },
    ...(cfg.site === 'required' ? [{ key: 'atmId', label: 'ATM ID', any: 'All ATMs', of: (r: FinRec) => r.atmId }] : []),
    ...cfg.filters
      .filter((f) => f.type !== 'dateRange')
      .map((f) => ({
        key: f.key,
        label: f.label,
        any: 'All',
        of: (r: FinRec) =>
          (f.paths ?? [f.key])
            .map((p) => (p === '@atmId' ? r.atmId : p === '@siteId' ? r.siteId : p === '@recordId' ? r.recordId : getPath(r.data, p)))
            .filter((x) => x != null && x !== '' && typeof x !== 'object')
            .map(String),
      })),
  ]
  const columns = columnsOf(cfg)
  return (
    <MisReport<FinRec>
      title={cfg.reportTitle ?? cfg.title}
      info={`Every record of this register with every field of its form and its approval details.${cfg.reportSubtitle ? ` ${cfg.reportSubtitle}` : ''} View only.`}
      file={cfg.key}
      noun={['record', 'records']}
      load={load}
      columns={columns}
      canExport={allow('Export')}
      rowKey={(r) => r.recordId}
      onOpen={(r) => navigate(`${cfg.recordBase}/${encodeURIComponent(r.recordId)}?source=report`)}
      date={s.date}
      dateLabel={s.dateLabel}
      search={(r) => [r.recordId, r.atmId, r.siteId, r.frId, ...Object.values(r.data).filter((x): x is string => typeof x === 'string')]}
      searchHint={`Search ${cfg.search.charAt(0).toLowerCase()}${cfg.search.slice(1)}`}
      filters={filters}
      sum={amount}
      trend={s.trend}
      facts={(rows) => {
        const approved = rows.filter((r) => r.status === 'Approved')
        return [
          { label: 'Records', value: count(rows.length), icon: 'fileText' },
          ...(amount
            ? [
                { label: 'Total amount', value: totalOf(rows, amount), icon: 'banknote' },
                { label: 'Approved amount', value: totalOf(approved, amount), icon: 'checkCircle' },
              ]
            : []),
          ...(s.facts?.(rows) ?? []),
          {
            label: 'Approved',
            value: `${percent(approved.length, rows.length)}%`,
            icon: 'checkCircle',
            hint: `${count(approved.length)} records`,
          },
          {
            label: 'Waiting for approval',
            value: countOf(rows, (r) => r.status === 'Submitted' || r.status === 'Verified'),
            icon: 'clock',
            tone: 'warning',
          },
          { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
          { label: 'Franchisees', value: distinct(rows, (r) => r.frId ?? r.data.franchiseeName), icon: 'users' },
        ]
      }}
      groups={[
        { title: 'Records by status', icon: 'listChecks', by: label, pick: 'status' },
        ...s.groups,
        { title: 'Created by', icon: 'user', by: (r) => r.createdByName },
      ]}
    />
  )
}
