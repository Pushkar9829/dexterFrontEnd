// SMF and MF on the phone: whose records the app shows. Nothing picked = the own records, as before; with a member
// picked every screen is that member's (header X-Showing), limited by the network permissions Dexter set.
import { ArrowLeftRight, Network, UserRound, Users } from 'lucide-react'
import { getSession } from '@/lib/auth'
import { useAccess } from '@/lib/access'
import { getShowing, setShowing } from '@/lib/panel'
import { useApi } from '@/lib/useApi'
import { loadMembers } from '@/modules/organisation/api'
import { useMobileNav, useScreenAccess } from './nav'
import { MList, MRow, MSection, MStat } from './ui'

/** Opens the app again on that member's records; null = the own records. */
export function showMember(m: { frId: string; name: string } | null) {
  const user = getSession()?.userId ?? ''
  if (m?.frId === getShowing(user)?.id) return
  window.history.replaceState({}, '', '/mobile')
  setShowing(m && { user, id: m.frId, name: m.name })
}

export function ShowingBar() {
  const org = useAccess().perms?.organisation
  const { go } = useMobileNav()
  const picked = getShowing(getSession()?.userId)
  if (!picked && !org?.members) return null
  return (
    <button
      type="button"
      onClick={() => go('network')}
      className="relative z-10 flex min-h-11 w-full shrink-0 items-center gap-2 border-b border-slate-200/70 bg-[#e8f2fc] px-4 text-left text-[13px] text-slate-700 active:bg-[#d9e9fa]"
    >
      <UserRound size={16} className="shrink-0 text-[#1453ca]" />
      <span className="min-w-0 flex-1 truncate">
        Showing: <span className="font-bold text-slate-900">{picked?.name ?? 'My own records'}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1 font-semibold text-[#1453ca]">
        <ArrowLeftRight size={14} /> Change
      </span>
    </button>
  )
}

/** Home: how large the network is and the way to it. */
export function NetworkCard() {
  const allowed = useScreenAccess()
  const { go } = useMobileNav()
  const org = useAccess().perms?.organisation
  const on = allowed('network') && !getShowing()
  const list = useApi(() => (on ? loadMembers('') : Promise.resolve(null)), [on])
  if (!on) return null
  const c = list.data?.counts
  const n = (tier: string) => (c ? (c[tier] ?? 0) : '—')
  return (
    <MSection title="My network">
      <div className={org?.tier === 'Super Master' ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-1 gap-2'}>
        {org?.tier === 'Super Master' ? (
          <MStat label="Master franchises" value={n('Master')} icon={Network} tone="violet" onClick={() => go('network')} />
        ) : null}
        <MStat label="Franchises" value={n('Franchise')} icon={Network} tone="sky" onClick={() => go('network')} />
      </div>
      {allowed('team') ? (
        <div className="mt-2">
          <MList>
            <MRow icon={Users} tone="indigo" title="My team" subtitle="People, roles and logins" onClick={() => go('team')} />
          </MList>
        </div>
      ) : null}
    </MSection>
  )
}
