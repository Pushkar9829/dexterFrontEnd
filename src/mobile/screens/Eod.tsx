// End of day (v1 MobileEodScreen, spec §5): CRM Routine / Cash Audit requests with docket, OTC, vault openings and
// cash acknowledgement; NCR & Perto "EOD done" marks; monthly EOD status (view only).
import { CalendarDays, Plus } from 'lucide-react'
import { useEod } from '@/data/eodStore'
import { useMobileFr } from '@/modules/operations/eod/fmt'
import { useActionAccess, useMobileNav, useView } from '../nav'
import { MButton, MHero, MScreen, MSegment, MStat } from '../ui'
import { FranchiseBar } from './ops/parts'
import { needsMe, useTodayDue } from './ops/data'
import { MonthlyStatus, MyEods, NcrMarks } from './eod/Lists'
import { NewEod } from './eod/NewEod'
import { EodRecordView } from './eod/Record'
import { EodOpening } from './eod/Opening'

type Tab = 'mine' | 'ncr' | 'monthly'

export default function Eod() {
  const frId = useMobileFr()
  const { view, id, open, close } = useView<'list' | 'record' | 'new' | 'opening'>('list')
  const { params, setParams } = useMobileNav()
  // RBAC (legacy: everything shown, as today): a new request = Submit on Routine or Cash Audit EOD (the purpose picks
  // the type); NCR / Perto marks = Routine EOD · Submit; the Monthly tab = Monthly EOD · View / View Own.
  const can = useActionAccess()
  const canNew = can(['ops.routine-eod', 'ops.cash-audit-eod'], 'Submit', true)
  const canNcr = can('ops.routine-eod', 'Submit', true)
  const monthlyOk = can('ops.monthly-eod', ['View', 'View Own'], true)
  const asked = (['mine', 'ncr', 'monthly'].includes(params.get('tab') ?? '') ? params.get('tab') : 'mine') as Tab
  const tab: Tab = asked === 'monthly' && !monthlyOk ? 'mine' : asked
  const { records } = useEod()
  const { ncrDue } = useTodayDue()
  const mine = records.filter((r) => r.frId === frId)

  if (view === 'new' && canNew) return <NewEod key={frId} frId={frId} onNcr={() => setParams({ view: null, step: null, tab: 'ncr' })} />
  if (view === 'record') return <EodRecordView id={id} onOpening={(rid) => open('opening', rid)} />
  if (view === 'opening') return <EodOpening id={id} onDone={close} />

  const action = mine.filter(needsMe).length
  const withDexter = mine.filter((r) => !needsMe(r) && r.stage !== 'Approved' && r.stage !== 'Rejected').length
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="sky"
        icon={CalendarDays}
        eyebrow="End of day"
        title={action ? `${action} EOD${action > 1 ? 's' : ''} need${action > 1 ? '' : 's'} you` : 'Nothing waiting on you'}
        subtitle={
          ncrDue.length
            ? `${ncrDue.length} NCR / Perto machine${ncrDue.length > 1 ? 's' : ''} not marked done today.`
            : 'CRM: routine / cash audit with docket and OTC. NCR & Perto: mark EOD done.'
        }
      >
        {canNew ? (
          <MButton variant="secondary" icon={Plus} className="border-0" onClick={() => open('new')}>
            New CRM EOD
          </MButton>
        ) : null}
      </MHero>
      <div className="grid grid-cols-3 gap-2">
        <MStat label="Your turn" value={action} tone="amber" />
        <MStat label="With Dexter" value={withDexter} tone="sky" />
        <MStat label="Approved" value={mine.filter((r) => r.stage === 'Approved').length} tone="emerald" />
      </div>
      <MSegment
        value={tab}
        onChange={(t) => setParams({ tab: t === 'mine' ? null : t })}
        options={[
          { value: 'mine', label: 'My EODs', count: mine.length },
          { value: 'ncr', label: 'NCR / Perto', count: ncrDue.length || undefined },
          ...(monthlyOk ? [{ value: 'monthly' as const, label: 'Monthly' }] : []),
        ]}
      />
      {tab === 'mine' ? <MyEods rows={mine} onOpen={(rid) => open('record', rid)} /> : null}
      {tab === 'ncr' ? <NcrMarks frId={frId} canMark={canNcr} /> : null}
      {tab === 'monthly' ? <MonthlyStatus frId={frId} /> : null}
    </MScreen>
  )
}
