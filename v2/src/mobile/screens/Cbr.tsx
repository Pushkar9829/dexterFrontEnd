// CBR / Cash Loading (v1 MobileCbrScreen): history of the franchise's entries → record, and a guided new entry.
// The ATM's funding model (Site Master) routes the entry to CBR (Full Funding) or the Cash Loading Register (Self Funding).
import { useView } from '../nav'
import { CbrEntry } from './cbr/Entry'
import { CbrHistory, CbrRecord } from './cbr/History'

export default function Cbr() {
  const { view, id, open } = useView<'list' | 'record' | 'new'>('list')
  if (view === 'new') return <CbrEntry />
  if (view === 'record') return <CbrRecord id={id} />
  return <CbrHistory onNew={() => open('new')} onOpen={(rid) => open('record', rid)} />
}
