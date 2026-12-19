// Finance & Accounts › Settlement account / Payout account (client 07.12.2026). Each opens on two choices:
//   Settlement account → New account mapping (WLA account | Axis indent | ICICI SR) || Change request
//   Payout account     → New account mapping || Change request
// Every form takes the ATM ID and fills the rest from the Site Master; on approval the Site Master account is updated.
import { CRISP_SCOPE, PageHeader } from '~/ds/ui'
import { HubTiles } from '~/shell/HubTiles'
import type { NavLink } from '~/shell/nav'

const MAP = '/finance/settlement-bank/account-mapping'
const ACR = '/finance/settlement-bank/ac-change-request'

function Section({ title, note, links, tag }: { title: string; note: string; links: NavLink[]; tag: string }) {
  return (
    <section className="mb-6">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <p className="mb-3 text-[12px] text-muted">{note}</p>
      <HubTiles links={links} tag={tag} />
    </section>
  )
}

export function SettlementAccountHub() {
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title="Settlement account" meta={<span className="text-[12px] text-muted">Linked with the Site Master</span>} />
      <Section
        title="New account mapping"
        note="Enter the ATM ID; site, franchisee and address come from the Site Master. On approval the site's settlement account is updated."
        tag="New account mapping"
        links={[
          // client 12.12.2026: WLA, Axis Indent and ICICI SR merged into one Account Mapping (type picked on the form)
          { to: `${MAP}/new?type=WLA`, label: 'New account mapping', icon: 'landmark', desc: 'WLA, Axis Indent or ICICI SR: pick the type on the form' },
          { to: MAP, label: 'Account mapping', icon: 'layers', desc: 'Every settlement mapping and its approval status' },
          { to: '/finance/icici-sr', label: 'ICICI SR', icon: 'fileText', desc: 'SR requests of ICICI-mapped ATMs (client spec 14.11.2026)' },
        ]}
      />
      <Section
        title="Change request"
        note="Existing account is filled from the Site Master; on approval the Site Master gets the new account."
        tag="Change request"
        links={[
          { to: `${ACR}/new`, label: 'New change request', icon: 'arrowLeftRight', desc: 'Change the settlement account of a site' },
          { to: ACR, label: 'All change requests', icon: 'listChecks', desc: 'Pending, approved and rejected requests' },
        ]}
      />
      <Section
        title="Related"
        note="Bank account opening and the company's settlement banks."
        tag="Settlement"
        links={[
          { to: '/finance/settlement-bank/account-opening', label: 'Account opening', icon: 'building', desc: 'Bank account opening and KYC' },
          { to: '/finance/settlement-bank/banks', label: 'Settlement banks', icon: 'landmark', desc: 'Company settlement bank accounts' },
        ]}
      />
    </div>
  )
}

export function PayoutAccountHub() {
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader title="Payout account" meta={<span className="text-[12px] text-muted">Linked with the Site Master</span>} />
      <Section
        title="New account mapping"
        note="Pick the beneficiary from the masters and, for a site-specific account, the ATM ID from the Site Master."
        tag="New account mapping"
        links={[
          { to: '/finance/payouts/accounts/new', label: 'New payout account', icon: 'wallet', desc: 'Map a payout bank account to a franchise or site' },
          { to: '/finance/payouts/accounts', label: 'All payout accounts', icon: 'layers', desc: 'Every payout bank account and its status' },
        ]}
      />
      <Section
        title="Change request"
        note="Existing payout account is filled from the Site Master; on approval the Site Master gets the new account."
        tag="Change request"
        links={[
          { to: `${ACR}/new?for=payout`, label: 'New change request', icon: 'arrowLeftRight', desc: 'Change the payout account of a site' },
          { to: ACR, label: 'All change requests', icon: 'listChecks', desc: 'Pending, approved and rejected requests' },
        ]}
      />
    </div>
  )
}
