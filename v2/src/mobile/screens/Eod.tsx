// End of day (v1 MobileEodScreen, spec §5): CRM Routine / Cash Audit requests with docket, OTC, vault openings and
// cash acknowledgement; NCR & Perto "EOD done" marks; monthly EOD status (view only).
import { CalendarDays, Plus } from 'lucide-react'
import { useEod } from '@/data/eodStore'
import { useMobileFr } from '@/pages/operations/eod2/fmt'
import { useMobileNav, useView } from '../nav'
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
  const tab = (['mine', 'ncr', 'monthly'].includes(params.get('tab') ?? '') ? params.get('tab') : 'mine') as Tab
  const { records } = useEod()
  const { ncrDue } = useTodayDue()
  const mine = records.filter((r) => r.frId === frId)

  if (view === 'new') return <NewEod key={frId} frId={frId} onNcr={() => setParams({ view: null, step: null, tab: 'ncr' })} />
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
        subtitle={ncrDue.length ? `${ncrDue.length} NCR / Perto machine${ncrDue.length > 1 ? 's' : ''} not marked done today.` : 'CRM: routine / cash audit with docket and OTC. NCR & Perto: mark EOD done.'}
      >
        <MButton variant="secondary" icon={Plus} className="border-0" onClick={() => open('new')}>
          New CRM EOD
        </MButton>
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
          { value: 'monthly', label: 'Monthly' },
        ]}
      />
      {tab === 'mine' ? <MyEods rows={mine} onOpen={(rid) => open('record', rid)} /> : null}
      {tab === 'ncr' ? <NcrMarks frId={frId} /> : null}
      {tab === 'monthly' ? <MonthlyStatus frId={frId} /> : null}
    </MScreen>
  )
}
