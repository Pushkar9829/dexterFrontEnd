// Finance & Accounts landing (client mockup 12.12.2026): one page with every finance box, grouped under
// Account Management, Payout, GST, Plan Mapping & Site Expenses and HR Payment, with Overview / SD / CLF on top.
// Boxes the role cannot open are left out (same rules as the sidebar); a section with no box left is hidden.
import type { Role } from '@/lib/rbac'
import { routeGate } from '@/shell/access'

type Tone = 'blue' | 'purple' | 'emerald' | 'amber'
type Box = { to: string; label: string; desc: string; icon: string; tone: Tone }
type Section = { title: string; sub: string; boxes: Box[]; cols: string } // sub, cols: not shown since 18.12.2026

const MAP = '/finance/account-mapping'
const TOP: Box[] = [
  { to: '/finance', label: 'Overview', desc: 'Finance & account summary at a glance', icon: 'chart', tone: 'blue' },
  { to: '/finance/sd', label: 'Security Deposit (SD)', desc: 'Manage security deposit records', icon: 'layers', tone: 'purple' },
  {
    to: '/finance/clf',
    label: 'Cash Loading Funds (CLF)',
    desc: 'Manage cash loading fund (CLF) requests',
    icon: 'banknote',
    tone: 'emerald',
  },
]
const SECTIONS: Section[] = [
  {
    title: 'Account Management',
    sub: 'Manage all account related operations including WLA, vendor, bank accounts, payout and change requests.',
    cols: 'xl:grid-cols-6',
    boxes: [
      // client 13.12.2026: Account Opening first in the row
      {
        to: '/finance/account-opening',
        label: 'Account Opening',
        desc: 'New bank account opening & documentation',
        icon: 'fileText',
        tone: 'purple',
      },
      { to: MAP, label: 'Account Mapping', desc: 'WLA, Axis Indent & ICICI SR settlement account mapping', icon: 'landmark', tone: 'blue' },
      { to: '/finance/payout-account', label: 'Payout Account', desc: 'Manage payout bank account details', icon: 'wallet', tone: 'amber' },
      {
        to: '/finance/change-request',
        label: 'New Change Request',
        desc: 'Raise & track account change requests',
        icon: 'arrowLeftRight',
        tone: 'blue',
      },
    ],
  },
  {
    title: 'Payout',
    sub: 'Manage payout cycles, franchise, incentives and business operations.',
    cols: 'xl:grid-cols-6',
    boxes: [
      { to: '/finance/franchise', label: 'Franchise', desc: 'Monthly payout lines of franchisees', icon: 'users', tone: 'blue' },
      { to: '/finance/smf', label: 'SMF', desc: 'Monthly payout of super master franchises', icon: 'layers', tone: 'purple' },
      { to: '/finance/mf', label: 'MF', desc: 'Monthly payout of master franchises', icon: 'layers', tone: 'emerald' },
      {
        to: '/finance/business-model',
        label: 'Business Model',
        desc: 'Manage business model & plan details',
        icon: 'briefcase',
        tone: 'amber',
      },
      { to: '/finance/team-leaders', label: 'Team Leaders', desc: 'Team leader profit sharing rules', icon: 'users', tone: 'blue' },
      {
        to: '/franchise/registrations',
        label: 'Site Sourcing',
        desc: 'Franchise registrations with their site sourcing details',
        icon: 'mapPin',
        tone: 'purple',
      },
    ],
  },
  {
    title: 'GST',
    sub: 'Manage GST compliance, invoicing and dispatch.', // client 14.12.2026: GST Invoice Payment box removed
    cols: 'xl:grid-cols-4',
    boxes: [
      {
        to: '/finance/gst-mapping',
        label: 'GST Mapping',
        desc: 'Map GST details with vendor, site and franchise',
        icon: 'dashboard',
        tone: 'blue',
      },
      {
        to: '/finance/gst-invoices',
        label: 'GST Monthly Invoice & Dispatch Details',
        desc: 'Generate & manage monthly GST invoices and dispatch details',
        icon: 'fileText',
        tone: 'purple',
      },
    ],
  },
  {
    title: 'Plan Mapping & Site Expenses',
    sub: 'Manage plan mapping and site level expenses.',
    cols: 'xl:grid-cols-4',
    boxes: [
      {
        to: '/finance/plan-mapping',
        label: 'Plan Mapping',
        desc: 'Map payout plans to ATM sites & beneficiaries',
        icon: 'layers',
        tone: 'amber',
      },
      {
        to: '/finance/site-expenses',
        label: 'Site Expenses',
        desc: 'Manage site level expenses & approvals',
        icon: 'building',
        tone: 'emerald',
      },
    ],
  },
  {
    title: 'HR Payment',
    sub: 'Manage staff salary and reimbursements.', // client 14.12.2026: Site Expenses lives under Plan Mapping & Site Expenses only
    cols: 'xl:grid-cols-4',
    boxes: [
      {
        to: '/finance/staff-salary',
        label: 'Staff Salary',
        desc: 'Manage staff salary, payroll & disbursement',
        icon: 'users',
        tone: 'blue',
      },
      { to: '/finance/expenses', label: 'Expenses', desc: 'Record & track departmental expenses', icon: 'receipt', tone: 'purple' },
    ],
  },
]

/** Every box on this page (name, address, what it does), so page headers and breadcrumbs use the same names. */
export const FINANCE_BOXES: { to: string; label: string; desc: string; icon: string }[] = [
  ...TOP,
  ...SECTIONS.flatMap((sec) => sec.boxes),
].map(({ to, label, desc, icon }) => ({ to, label, desc, icon }))

/**
 * The Finance & Accounts page's boxes for this role, in the client's order: Overview / SD / CLF first, then each
 * heading. Boxes the role cannot open are left out (same rules as the sidebar); a heading with no box left is hidden.
 * 18.12.2026: drawn by the shared section page (pages/GroupHub) in the same box format as every other section.
 */
export function financeSections(role: Role): { title?: string; boxes: Box[] }[] {
  const ok = (b: Box) => !routeGate(b.to.split('?')[0], role)
  return [{ boxes: TOP.filter(ok) }, ...SECTIONS.map((s) => ({ title: s.title, boxes: s.boxes.filter(ok) }))].filter((s) => s.boxes.length)
}
