// Finance flow boxes, nested like the current app (frontend-main pages/finance/*Hub.tsx):
//   Finance & Accounts → Security Deposit | Cash Loading Funds | GST | Account Management | HR Payments
//   Account Management → Payout | Settlement Bank | Payout Account | TDS Compliance
//   Settlement Bank    → Account Mapping | A/C Change Request | Account Opening | Settlement Banks
//   GST                → GST Mapping | GST Invoice (→ Invoice data | New invoice entry) | Monthly run | Exceptions | Payments | Dispatch log
//   HR Payments        → Staff Salary | Expenses
// Each box opens the next level; boxes the role cannot open are left out (same rules as the sidebar).
import { useRole } from '@/lib/rbac'
import { isNetworkCrm } from '@/lib/auth'
import { routeGate } from '@/shell/access'
import { CRISP_SCOPE, PageHeader } from '@/ds/ui'
import { HubTiles } from '@/shell/HubTiles'
import type { NavLink } from '@/shell/nav'

function FlowHub({
  title,
  sub,
  links,
  tag,
  breadcrumbs,
}: {
  title: string
  sub: string
  links: NavLink[]
  tag: string
  breadcrumbs?: { label: string; to: string }[]
}) {
  const role = useRole()
  const shown = links.filter((l) => !routeGate(l.to.split('?')[0], role))
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title={title} info={sub} breadcrumbs={breadcrumbs} />
      <HubTiles links={shown} tag={tag} />
    </div>
  )
}

export function AccountManagementHub() {
  return (
    <FlowHub
      title="Account Management"
      sub="Partner payouts, settlement bank accounts and TDS compliance"
      tag="Banking & Tax"
      links={[
        {
          to: '/finance/payouts',
          label: 'Payout',
          icon: 'wallet',
          desc: 'Monthly payout runs, plans and disbursements for franchise, MF and Super MF partners',
        },
        {
          to: '/finance/settlement-bank',
          label: 'Settlement Bank',
          icon: 'landmark',
          desc: 'Settlement account mapping, A/C change requests and new account openings',
        },
        {
          to: '/finance/payout-account',
          label: 'Payout Account',
          icon: 'banknote',
          desc: 'Map or change the payout bank account of a franchise or site',
        },
        { to: '/finance/tds-compliance', label: 'TDS Compliance', icon: 'fileText', desc: 'TDS challans, certificates and Form 16A' },
        // client spec 14.11.2026
        {
          to: '/finance/overage-payments',
          label: 'Overage / Shortage Payment',
          icon: 'arrowLeftRight',
          desc: 'Overage, shortage, ALF, difference and CMT amount payments with UTR, proof and Excel upload',
        },
      ]}
    />
  )
}

export function SettlementBankHub() {
  return (
    <FlowHub
      title="Settlement Bank"
      sub="Linked with the Site Master"
      tag="Banking Operations"
      breadcrumbs={[{ label: 'Account Management', to: '/finance/account-management' }]}
      links={[
        {
          to: isNetworkCrm() ? '/finance/account-mapping' : '/finance/settlement-account',
          label: 'Account Mapping',
          icon: 'arrowLeftRight',
          desc: 'Map the settlement account of an ATM: WLA, Axis indent or ICICI SR',
        },
        // client spec 14.11.2026: ICICI SR page & database, next to Account Mapping
        {
          to: '/finance/icici-sr',
          label: 'ICICI SR',
          icon: 'fileText',
          desc: 'Settlement / fund requests of ICICI-mapped ATMs: SR number, amounts, credit and UTR',
        },
        {
          to: '/finance/change-request',
          label: 'A/C Change Request',
          icon: 'listChecks',
          desc: 'Review, verify and approve settlement or payout account changes',
        },
        {
          to: '/finance/account-opening',
          label: 'Account Opening',
          icon: 'building',
          desc: 'Track new bank account opening applications and KYC',
        },
        {
          to: '/finance/settlement-bank/banks',
          label: 'Settlement Banks',
          icon: 'landmark',
          desc: "The company's settlement bank accounts, limits and cycles",
        },
      ]}
    />
  )
}

export function GstHub() {
  return (
    <FlowHub
      title="GST"
      sub="GST details of franchises and monthly invoices"
      tag="Tax & Invoices"
      links={[
        {
          to: '/finance/gst-mapping',
          label: 'GST Mapping',
          icon: 'layers',
          desc: 'Franchise GST details: legal name, GSTIN, PAN and state',
        },
        {
          to: '/finance/gst/invoice',
          label: 'GST Invoice',
          icon: 'fileText',
          desc: 'Monthly GST invoice records, payment reconciliation and new entries',
        },
        {
          to: '/finance/gst-invoices/monthly-run',
          label: 'Monthly Run',
          icon: 'refresh',
          desc: 'Generate the month’s GST invoices for every franchise',
        },
        {
          to: '/finance/gst-invoices/exceptions',
          label: 'Exceptions',
          icon: 'alertTriangle',
          desc: 'Invoices the monthly run could not make, to resolve or override',
        },
        { to: '/finance/gst-invoices/dispatch-log', label: 'Dispatch Log', icon: 'mail', desc: 'Invoice e-mails sent and failed' },
      ]}
    />
  )
}

export function GstInvoiceHub() {
  return (
    <FlowHub
      title="GST Invoice"
      sub="Invoices and returns"
      tag="Invoices & Returns"
      links={[
        {
          to: '/finance/gst-invoices',
          label: 'GST Invoice Data',
          icon: 'listChecks',
          desc: 'All GST invoices, payment status, breakdown and export',
        },
        {
          to: '/finance/gst-invoices/new',
          label: 'New GST Invoice Entry',
          icon: 'plus',
          desc: 'Record a new franchise GST invoice with the tax worked out',
        },
      ]}
    />
  )
}

export function HrPaymentsHub() {
  return (
    <FlowHub
      title="HR Payments"
      sub="Employee payments, allowances and deductions"
      tag="Payroll"
      links={[
        {
          to: '/finance/staff-salary',
          label: 'Staff Salary',
          icon: 'users',
          desc: 'Staff salary disbursements, allowances, deductions and monthly payroll',
        },
        { to: '/finance/expenses', label: 'Expenses', icon: 'receipt', desc: 'Employee expense claims, vouchers and reimbursements' },
      ]}
    />
  )
}
