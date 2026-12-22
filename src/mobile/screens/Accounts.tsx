// Accounts hub: what is due / pending across the franchise's finance registers, then one section per register.
// Each section is an inner view (?view=…) so the phone's Back closes it. Parts live in ./accounts/.
import { ACCOUNTS_ACCESS, useActionAccess, useView } from '../nav'
import { useAccounts, type AccountsView } from './accounts/shared'
import Hub from './accounts/Hub'
import BankAccount from './accounts/BankAccount'
import BankRequestForm from './accounts/BankRequestForm'
import Clf, { ClfItemView } from './accounts/Clf'
import ClfForm from './accounts/ClfForm'
import Wla from './accounts/Wla'
import { Tds, DynamicLimit } from './accounts/TdsLimit'
import Gst from './accounts/Gst'
import GstMonth from './accounts/GstMonth'
import GstNew from './accounts/GstNew'
import SecurityDeposit from './accounts/SecurityDeposit'
import SdForm from './accounts/SdForm'

export default function Accounts() {
  const nav = useView<AccountsView>('hub')
  const d = useAccounts()
  const can = useActionAccess()
  const { id } = nav
  // RBAC: WLA statements / TDS letters follow their Operations keys (View / View Own); legacy: always open
  const blocked = nav.view in ACCOUNTS_ACCESS && !can(ACCOUNTS_ACCESS[nav.view], ['View', 'View Own'], true)
  const view: AccountsView = blocked ? 'hub' : nav.view
  switch (view) {
    case 'settlement':
    case 'payout':
      return <BankAccount d={d} type={view} nav={nav} />
    case 'bank-request':
      return <BankRequestForm d={d} type={id === 'payout' ? 'payout' : 'settlement'} nav={nav} />
    case 'clf':
      return <Clf d={d} nav={nav} />
    case 'clf-item':
      return <ClfItemView d={d} nav={nav} />
    case 'clf-new':
      return <ClfForm d={d} nav={nav} />
    case 'wla':
      return <Wla d={d} />
    case 'tds':
      return <Tds d={d} />
    case 'limit':
      return <DynamicLimit d={d} />
    case 'gst':
      return <Gst d={d} nav={nav} />
    case 'gst-month':
      return <GstMonth d={d} nav={nav} />
    case 'gst-new':
      return <GstNew d={d} nav={nav} />
    case 'sd':
      return <SecurityDeposit d={d} nav={nav} />
    case 'sd-new':
      return <SdForm d={d} nav={nav} />
    default:
      return <Hub d={d} nav={nav} />
  }
}
