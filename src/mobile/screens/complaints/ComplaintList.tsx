// My complaints: status at a glance, then the list (open and overdue first) with search and status filter.
import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clock, Plus, SearchX, Ticket, Wrench } from 'lucide-react'
import type { Complaint } from '@/data/complaints'
import { fmtDateTime } from '@/mobile/data/mobileSession'
import { MActionBar, MBanner, MButton, MEmpty, MHero, MList, MPill, MRow, MScreen, MSearch, MSegment, MStat } from '@/mobile/ui'
import { STATUS_TONE, problemOf, slaFlag, statusOf, type CStatus } from './model'

type F = 'All' | CStatus

export function ComplaintList({
  list,
  notice,
  onDismiss,
  onOpen,
  onRaise,
}: {
  list: Complaint[]
  notice: string | null
  onDismiss: () => void
  onOpen: (id: string) => void
  onRaise?: () => void
}) {
  const [q, setQ] = useState('')
  const [f, setF] = useState<F>('All')
  const count = (s: CStatus) => list.filter((c) => statusOf(c) === s).length
  const overdue = list.filter((c) => slaFlag(c)?.tone === 'rose').length
  const open = list.filter((c) => c.status !== 'Closed').length
  const shown = useMemo(() => {
    const t = q.toLowerCase().trim()
    return list.filter(
      (c) =>
        (f === 'All' || statusOf(c) === f) &&
        (!t || [c.id, c.docket || 'NA', c.atmId, problemOf(c)].some((x) => x.toLowerCase().includes(t))),
    )
  }, [list, q, f])

  return (
    <MScreen>
      <MHero
        tone={overdue ? 'rose' : 'brand'}
        icon={AlertTriangle}
        eyebrow="ATM complaints"
        title={open ? `${open} open complaint${open === 1 ? '' : 's'}` : 'No open complaints'}
        subtitle={
          overdue
            ? `${overdue} past the resolution time. The help desk has been alerted.`
            : 'Raise a complaint for any of your ATMs and track it here.'
        }
      />

      <div className="grid grid-cols-2 gap-2.5">
        <MStat label="Open" value={count('Open')} tone="amber" icon={Ticket} onClick={() => setF('Open')} />
        <MStat label="In progress" value={count('In Progress')} tone="sky" icon={Wrench} onClick={() => setF('In Progress')} />
        <MStat label="On hold" value={count('On Hold')} tone="amber" icon={Clock} onClick={() => setF('On Hold')} />
        <MStat
          label="Awaiting closure"
          value={count('Awaiting closure')}
          tone="emerald"
          icon={CheckCircle2}
          onClick={() => setF('Awaiting closure')}
        />
        <MStat label="Closed" value={count('Closed')} tone="slate" icon={CheckCircle2} onClick={() => setF('Closed')} />
      </div>

      {notice ? (
        <MBanner
          tone="success"
          title="Complaint registered"
          action={
            <MButton size="md" variant="secondary" onClick={onDismiss}>
              OK
            </MButton>
          }
        >
          {notice}
        </MBanner>
      ) : null}

      {list.length > 0 ? (
        <>
          <MSearch value={q} onChange={setQ} placeholder="Complaint no., ATM ID or docket no." />
          <MSegment<F>
            value={f}
            onChange={setF}
            options={[
              { value: 'All', label: 'All', count: list.length },
              { value: 'Open', label: 'Open', count: count('Open') },
              { value: 'In Progress', label: 'In progress', count: count('In Progress') },
              { value: 'On Hold', label: 'On hold', count: count('On Hold') },
              { value: 'Awaiting closure', label: 'Awaiting closure', count: count('Awaiting closure') },
              { value: 'Closed', label: 'Closed', count: count('Closed') },
            ]}
          />
          {shown.length ? (
            <MList>
              {shown.map((c) => {
                const s = statusOf(c)
                const flag = slaFlag(c)
                return (
                  <MRow
                    key={c.id}
                    icon={flag?.tone === 'rose' ? AlertTriangle : s === 'Closed' || s === 'Awaiting closure' ? CheckCircle2 : Ticket}
                    tone={flag?.tone ?? STATUS_TONE[s]}
                    title={
                      <>
                        {c.id} <span className="font-normal text-slate-500">· {c.atmId}</span>
                      </>
                    }
                    subtitle={
                      <>
                        {problemOf(c)}
                        <br />
                        {flag ? (
                          <span className={flag.tone === 'rose' ? 'font-semibold text-rose-600' : 'font-semibold text-amber-700'}>
                            {flag.label}
                          </span>
                        ) : s === 'Closed' && c.closedAt ? (
                          `Closed ${fmtDateTime(c.closedAt)}`
                        ) : (
                          `Raised ${fmtDateTime(c.receivedAt)}`
                        )}
                      </>
                    }
                    right={<MPill tone={flag?.tone === 'rose' ? 'rose' : STATUS_TONE[s]}>{flag?.tone === 'rose' ? 'Overdue' : s}</MPill>}
                    onClick={() => onOpen(c.id)}
                  />
                )
              })}
            </MList>
          ) : (
            <MEmpty icon={SearchX} title="No complaints match" text="Change the search or pick another status." />
          )}
        </>
      ) : (
        <MEmpty
          icon={Ticket}
          title="No complaints yet"
          text="When an ATM has a problem, raise a complaint and we'll send it to the right team."
        />
      )}

      {onRaise ? (
        <MActionBar>
          <MButton block icon={Plus} onClick={onRaise}>
            Raise a complaint
          </MButton>
        </MActionBar>
      ) : null}
    </MScreen>
  )
}
