// "Showing": whose data is on screen for an SMF or MF — everything below it, or one member. Every list, total and
// form follows it, because the server narrows each request (header X-Showing). A franchise has no switch.
import { useState } from 'react'
import { get } from '@/lib/api'
import { getSession } from '@/lib/auth'
import { getShowing, setShowing } from '@/lib/panel'
import { useApi } from '@/lib/useApi'
import { useAccessMe } from '@/modules/admin/access/api'
import { Popover } from '@/ds/Popover'
import { Alert, Badge, SearchInput } from '@/ds/ui'
import { cx } from '@/ds/cx'

type Member = { frId: string; name: string; tier: string; status: string }
export const TIER_SHORT: Record<string, string> = { 'Super Master': 'SMF', Master: 'MF', Franchise: 'Franchise' }

/** What the signed-in person is called on screen: the staff role, or the place in an SMF, MF or franchise. */
export function useRoleLabel(role: string) {
  const org = useAccessMe()?.organisation
  return org ? `${TIER_SHORT[org.tier] ?? 'Franchise'} ${org.superAdmin ? 'super admin' : 'team'}` : role
}

export function ShowingSwitch() {
  const me = useAccessMe()
  const org = me?.organisation
  const user = getSession()?.userId ?? ''
  const picked = getShowing(user)
  if (!org || (!picked && !org.members)) return null
  return (
    <Popover label={`Showing: ${picked?.name ?? 'Whole network'}`} icon="layers" active={!!picked} width={320} align="right">
      {(close) => <Members orgId={org.orgId} user={user} picked={picked?.id} close={close} />}
    </Popover>
  )
}

/** Above every page while one member is picked: whose data this is, and that the member hears of each change. */
export function WorkingFor() {
  const org = useAccessMe()?.organisation
  const picked = getShowing(getSession()?.userId ?? '')
  if (!org || !picked || picked.id === org.orgId) return null
  return (
    <Alert tone="info" className="relative z-40 mb-3 shrink-0">
      You are working for {picked.name}. It will be told about any change you make.
    </Alert>
  )
}

function Members({ orgId, user, picked, close }: { orgId: string; user: string; picked?: string; close: () => void }) {
  const [q, setQ] = useState('')
  const list = useApi(() => get<{ items: Member[] }>('/organisation/members', { q }), [q])
  const pick = (m: Member | null) => {
    close()
    if ((m?.frId ?? undefined) !== picked) setShowing(m && { user, id: m.frId, name: m.name })
  }
  const row = (key: string, on: boolean, onClick: () => void, name: string, tag?: string) => (
    <li key={key}>
      <button
        type="button"
        onClick={onClick}
        aria-current={on || undefined}
        className={cx(
          'flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body hover:bg-sunken',
          on ? 'font-semibold text-brand-700' : 'text-ink-soft',
        )}
      >
        <span className="min-w-0 flex-1 truncate">{name}</span>
        {tag ? <Badge>{tag}</Badge> : null}
      </button>
    </li>
  )
  return (
    <div className="space-y-2">
      <SearchInput value={q} onChange={setQ} placeholder="Search name or ID" />
      <ul className="scrollbar-thin max-h-72 overflow-y-auto">
        {q ? null : row('all', !picked, () => pick(null), 'Whole network')}
        {(list.data?.items ?? []).map((m) =>
          row(m.frId, picked === m.frId, () => pick(m), m.frId === orgId ? `${m.name} (own data)` : m.name, TIER_SHORT[m.tier]),
        )}
      </ul>
      {list.error ? <p className="px-2 text-caption text-danger-700">{list.error}</p> : null}
      {list.data && !list.data.items.length ? <p className="px-2 text-caption text-muted">No member matches.</p> : null}
      {(list.data?.items.length ?? 0) >= 50 ? <p className="px-2 text-caption text-muted">First 50 shown. Search to find others.</p> : null}
    </div>
  )
}
