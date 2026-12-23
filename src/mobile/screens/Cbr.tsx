// CBR / Cash Loading (v1 MobileCbrScreen): history of the franchise's entries → record, and a guided new entry.
// The ATM's funding model (Site Master) routes the entry to CBR (Full Funding) or the Cash Loading Register (Self Funding).
import { useActionAccess, useView } from '../nav'
import { CbrEdit, CbrEntry } from './cbr/Entry'
import { useMyCashRecords } from './ops/data'
import { CbrHistory, CbrRecord } from './cbr/History'

export default function Cbr() {
  const { view, id, open } = useView<'list' | 'record' | 'new' | 'edit'>('list')
  // RBAC: a new entry = Create on CBR (Full Funding) or Cash Loading (Self Funding); legacy: every franchise user
  const canCreate = useActionAccess()(['ops.cbr', 'ops.cash-loading'], 'Create', true)
  const rows = useMyCashRecords()
  if (view === 'new' && canCreate) return <CbrEntry />
  const rec = view === 'edit' && canCreate ? rows.find((r) => r.id === id) : undefined
  if (rec && (rec.status === 'Draft' || rec.status === 'Returned for Correction')) return <CbrEdit key={rec.id} rec={rec} />
  if (view === 'record' || view === 'edit')
    return <CbrRecord id={id} onEdit={canCreate ? () => open('edit', id ?? undefined) : undefined} />
  return <CbrHistory onNew={canCreate ? () => open('new') : undefined} onOpen={(rid) => open('record', rid)} />
}
