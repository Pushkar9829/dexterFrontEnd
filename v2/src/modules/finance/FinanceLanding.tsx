// Finance & Accounts landing (client mockup 12.12.2026): one page with every finance box, grouped under
// Account Management, Payout, GST, Plan Mapping & Site Expenses and HR Payment, with Overview / SD / CLF on top.
// Boxes the role cannot open are left out (same rules as the sidebar); a section with no box left is hidden.
import { Link } from 'react-router-dom'
import { routeBlock, useRole } from '@/lib/rbac'
import { Icon } from '~/ds/icons'
import { cx } from '~/ds/cx'

type Tone = 'blue' | 'purple' | 'emerald' | 'amber'
type Box = { to: string; label: string; desc: string; icon: string; tone: Tone }
type Section = { title: string; sub: string; boxes: Box[]; cols: string }

const TONE: Record<Tone, { bar: string; icon: string; tint: string }> = {
  blue: { bar: 'border-t-blue-500', icon: 'bg-gradient-to-br from-blue-500 to-blue-700 shadow-blue-500/30', tint: 'from-blue-50/80' },
  purple: { bar: 'border-t-fuchsia-500', icon: 'bg-gradient-to-br from-fuchsia-500 to-purple-700 shadow-purple-500/30', tint: 'from-fuchsia-50/80' },
  emerald: { bar: 'border-t-emerald-500', icon: 'bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-emerald-500/30', tint: 'from-emerald-50/80' },
  amber: { bar: 'border-t-orange-400', icon: 'bg-gradient-to-br from-amber-400 to-orange-600 shadow-orange-500/30', tint: 'from-orange-50/80' },
}

const MAP = '/finance/settlement-bank/account-mapping'
const TOP: Box[] = [
  { to: '/finance', label: 'Overview', desc: 'Finance & account summary at a glance', icon: 'chart', tone: 'blue' },
  { to: '/finance/sd', label: 'Security Deposit (SD)', desc: 'Manage security deposit records', icon: 'layers', tone: 'purple' },
  { to: '/finance/clf', label: 'Cash Loading Funds (CLF)', desc: 'Manage cash loading fund (CLF) requests', icon: 'banknote', tone: 'emerald' },
]
const SECTIONS: Section[] = [
  {
    title: 'Account Management',
    sub: 'Manage all account related operations including WLA, vendor, bank accounts, payout and change requests.',
    cols: 'xl:grid-cols-6',
    boxes: [
      { to: `${MAP}?mappingType=WLA`, label: 'WLA Account', desc: 'White label account mapping & management', icon: 'landmark', tone: 'blue' },
      { to: `${MAP}?mappingType=${encodeURIComponent('Axis Indent')}`, label: 'Axis Indent', desc: 'Axis indent account, SOL ID & vendor KYC', icon: 'atm', tone: 'purple' },
      { to: `${MAP}?mappingType=ICICI`, label: 'ICICI SR', desc: 'ICICI SR account, SOL ID & vendor KYC', icon: 'building', tone: 'emerald' },
      { to: '/finance/payout-account', label: 'Payout Account', desc: 'Manage payout bank account details', icon: 'wallet', tone: 'amber' },
      { to: '/finance/settlement-bank/ac-change-request', label: 'New Change Request', desc: 'Raise & track account change requests', icon: 'arrowLeftRight', tone: 'blue' },
      { to: '/finance/settlement-bank/account-opening', label: 'Account Opening', desc: 'New bank account opening & documentation', icon: 'fileText', tone: 'purple' },
    ],
  },
  {
    title: 'Payout',
    sub: 'Manage payout cycles, franchise, incentives and business operations.',
    cols: 'xl:grid-cols-6',
    boxes: [
      { to: '/finance/payouts/franchise', label: 'Franchise', desc: 'Franchise master & registration details', icon: 'users', tone: 'blue' },
      { to: '/finance/payouts/smf', label: 'SMF', desc: 'Site Management Framework (SMF)', icon: 'layers', tone: 'purple' },
      { to: '/finance/payouts/mf', label: 'MF', desc: 'Management Framework (MF)', icon: 'layers', tone: 'emerald' },
      { to: '/finance/payouts/business', label: 'Business Model', desc: 'Manage business model & plan details', icon: 'briefcase', tone: 'amber' },
      { to: '/finance/payouts/team-leader', label: 'Team Leaders', desc: 'Team leader mapping & hierarchy', icon: 'users', tone: 'blue' },
      { to: '/onboarding/applications', label: 'Site Sourcing', desc: 'Site identification, shortlisting & sourcing', icon: 'mapPin', tone: 'purple' },
    ],
  },
  {
    title: 'GST',
    sub: 'Manage GST compliance, invoicing and payment processes.',
    cols: 'xl:grid-cols-4',
    boxes: [
      { to: '/finance/gst/mapping', label: 'GST Mapping', desc: 'Map GST details with vendor, site and franchise', icon: 'dashboard', tone: 'blue' },
      { to: '/finance/gst/monthly-run', label: 'GST Monthly Invoice & Dispatch Details', desc: 'Generate & manage monthly GST invoices and dispatch details', icon: 'fileText', tone: 'purple' },
      { to: '/finance/gst/payments', label: 'GST Invoice Payment', desc: 'Invoice payment processing & status', icon: 'banknote', tone: 'emerald' },
    ],
  },
  {
    title: 'Plan Mapping & Site Expenses',
    sub: 'Manage plan mapping and site level expenses.',
    cols: 'xl:grid-cols-4',
    boxes: [
      { to: '/finance/payouts/plans/mapping', label: 'Plan Mapping', desc: 'Map GST plans with business & franchise', icon: 'layers', tone: 'amber' },
      { to: '/operations/site-expenses', label: 'Site Expenses', desc: 'Manage site level expenses & approvals', icon: 'building', tone: 'emerald' },
    ],
  },
  {
    title: 'HR Payment',
    sub: 'Manage staff salary, reimbursements and site related expenses.',
    cols: 'xl:grid-cols-4',
    boxes: [
      { to: '/finance/hr-payments/salary', label: 'Staff Salary', desc: 'Manage staff salary, payroll & disbursement', icon: 'users', tone: 'blue' },
      { to: '/finance/hr-payments/expenses', label: 'Expenses', desc: 'Record & track departmental expenses', icon: 'receipt', tone: 'purple' },
      { to: '/operations/site-expenses', label: 'Site Expenses', desc: 'Manage site level expenses & approvals', icon: 'building', tone: 'emerald' },
    ],
  },
]

function FinBox({ box, big }: { box: Box; big?: boolean }) {
  const t = TONE[box.tone]
  return (
    <Link
      to={box.to}
      className={cx(
        'group flex h-full items-center gap-2.5 rounded-xl border border-t-[3px] border-line bg-gradient-to-br to-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md',
        t.bar,
        t.tint,
        big ? 'px-5 py-4' : 'px-2.5 py-2.5',
      )}
    >
      <span className={cx('grid shrink-0 place-items-center rounded-xl text-white shadow-md', t.icon, big ? 'size-12' : 'size-9')}>
        <Icon name={box.icon} size={big ? 24 : 18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block font-semibold leading-tight text-ink', big ? 'text-[16px]' : 'text-[13px]')}>{box.label}</span>
        <span className={cx('mt-0.5 block leading-snug text-ink-soft', big ? 'text-[13px]' : 'text-[11px]')}>{box.desc}</span>
      </span>
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white text-ink shadow-sm ring-1 ring-line transition group-hover:bg-brand-600 group-hover:text-white group-hover:ring-brand-600">
        <Icon name="arrowRight" size={12} />
      </span>
    </Link>
  )
}

export function FinanceLanding() {
  const role = useRole()
  const ok = (b: Box) => !routeBlock(b.to.split('?')[0], role)
  const top = TOP.filter(ok)
  const sections = SECTIONS.map((s) => ({ ...s, boxes: s.boxes.filter(ok) })).filter((s) => s.boxes.length)
  return (
    <div className="space-y-6 pb-6">
      <div>
        <h1 className="text-[22px] font-bold text-ink">Account Management</h1>
        <p className="mt-0.5 text-[13px] text-ink-soft">Manage all finance, payout, GST, franchise and HR payment related activities in one place.</p>
      </div>
      {top.length ? (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {top.map((b) => (
            <li key={b.to}>
              <FinBox box={b} big />
            </li>
          ))}
        </ul>
      ) : null}
      {sections.map((s) => (
        <section key={s.title}>
          <h2 className="text-[17px] font-bold text-ink">{s.title}</h2>
          <p className="mb-2.5 text-[12.5px] text-ink-soft">{s.sub}</p>
          <ul className={cx('grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3', s.cols)}>
            {s.boxes.map((b) => (
              <li key={`${s.title}-${b.label}`}>
                <FinBox box={b} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
