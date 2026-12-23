// My network (SMF / MF): the members below, and which one the app shows.
import { useState } from 'react'
import { Building2, CheckCircle2, UserRound } from 'lucide-react'
import { getSession } from '@/lib/auth'
import { useAccess } from '@/lib/access'
import { getShowing } from '@/lib/panel'
import { useApi } from '@/lib/useApi'
import { loadMembers } from '@/modules/organisation/api'
import { showMember } from '../Showing'
import { MBanner, MEmpty, MList, MPill, MRow, MScreen, MSearch, MSegment, MSkeleton, toneOfStatus } from '../ui'

const TIER: Record<string, string> = { 'Super Master': 'SMF', Master: 'MF', Franchise: 'Franchise' }

export default function Network() {
  const org = useAccess().perms?.organisation
  const [q, setQ] = useState('')
  const [tier, setTier] = useState('')
  const list = useApi(() => loadMembers(q, tier || undefined), [q, tier])
  const picked = getShowing(getSession()?.userId)?.id
  const c = list.data?.counts ?? {}
  const items = (list.data?.items ?? []).filter((m) => m.frId !== org?.orgId)
  return (
    <MScreen>
      <MList>
        <MRow
          icon={UserRound}
          title="My own records"
          subtitle={org?.name}
          right={picked ? null : <CheckCircle2 size={20} className="text-emerald-600" />}
          chevron={!!picked}
          onClick={() => showMember(null)}
        />
      </MList>
      <MSearch value={q} onChange={setQ} placeholder="Search name or ID" />
      {org?.tier === 'Super Master' ? (
        <MSegment
          value={tier}
          onChange={setTier}
          options={[
            { value: '', label: 'All' },
            { value: 'Master', label: 'MF', count: c.Master ?? 0 },
            { value: 'Franchise', label: 'Franchises', count: c.Franchise ?? 0 },
          ]}
        />
      ) : null}
      {list.error ? (
        <MBanner tone="error" title="Could not load your network">
          {list.error}
        </MBanner>
      ) : !list.data ? (
        <MSkeleton rows={4} />
      ) : items.length ? (
        <>
          <MList>
            {items.map((m) => (
              <MRow
                key={m.frId}
                icon={Building2}
                tone={m.tier === 'Franchise' ? 'sky' : 'violet'}
                title={m.name}
                subtitle={`${TIER[m.tier] ?? m.tier} · ${m.frId}`}
                right={
                  picked === m.frId ? (
                    <CheckCircle2 size={20} className="text-emerald-600" />
                  ) : m.status === 'Active' ? null : (
                    <MPill tone={toneOfStatus(m.status)}>{m.status}</MPill>
                  )
                }
                onClick={() => showMember(m)}
              />
            ))}
          </MList>
          {list.data.items.length >= 50 ? <p className="px-1 text-[12px] text-slate-500">First 50 shown. Search to find others.</p> : null}
        </>
      ) : (
        <MEmpty
          icon={Building2}
          title="No member found"
          text={q ? 'Try another name or ID.' : 'Members appear here when Dexter approves them.'}
        />
      )}
    </MScreen>
  )
}
