// Record one vault / bolt opening on a CRM EOD (v1 EodCard "Record vault / bolt opening #n"), with live difference.
import { useState } from 'react'
import { Save } from 'lucide-react'
import { addEventAsync, emptyEvent, frUser, useEod, validateEvent, type EventInput } from '@/data/eodStore'
import { inr } from '@/modules/operations/eod/fmt'
import { useToast } from '@/ds/useToast'
import { MActionBar, MButton, MCard, MConfirm, MEmpty, MField, MFilePick, MInput, MList, MRow, MScreen, MTextarea } from '@/mobile/ui'
import { useActionAccess } from '@/mobile/nav'
import { todayIso } from '@/lib/format'
import { SumRow, signed } from '../ops/parts'

export function EodOpening({ id, onDone }: { id: string | null; onDone: () => void }) {
  const { records } = useEod()
  const r = records.find((x) => x.id === id)
  const toast = useToast()
  const [ev, setEv] = useState<EventInput>(() => emptyEvent(r?.eodDate ?? ''))
  const [files, setFiles] = useState<File[]>([])
  const [err, setErr] = useState<Record<string, string>>({})
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const can = useActionAccess()
  if (!r)
    return (
      <MScreen>
        <MEmpty title="EOD not found" text="Go back and open the EOD again." />
      </MScreen>
    )
  // RBAC: recording an opening = Submit on the EOD's type (Routine / Cash Audit); legacy: always, as today
  if (!can(r.type === 'Cash Audit' ? 'ops.cash-audit-eod' : 'ops.routine-eod', 'Submit', true))
    return (
      <MScreen>
        <MEmpty title="Not available for your account" text="Recording a vault opening is not in your permissions." />
      </MScreen>
    )
  if (!(r.stage === 'OTC Generated' || (r.stage === 'Vault Opened' && r.type === 'Cash Audit')))
    return (
      <MScreen>
        <MEmpty title="No opening needed now" text={`${r.id} is at “${r.stage}”.`} />
      </MScreen>
    )
  const n = r.events.length + 1
  const set = (k: keyof EventInput) => (e: React.ChangeEvent<HTMLInputElement>) => setEv((p) => ({ ...p, [k]: e.target.value }))
  const evx: EventInput = { ...ev, date: ev.date || r.eodDate }
  const both = ev.expectedCash !== '' && ev.actualCash !== ''
  const diff = Number(ev.actualCash) - Number(ev.expectedCash)
  const check = () => {
    const v = validateEvent(evx)
    setErr(v)
    if (!Object.keys(v).length) setAsk(true)
  }
  const save = async () => {
    setBusy(true)
    const e = await addEventAsync(r.id, evx, frUser(r.frId), files)
    setBusy(false)
    setAsk(false)
    if (e) return toast.error('Opening not saved', e)
    toast.success(`Opening #${n} saved`, 'Saved as a separate event.')
    onDone()
  }
  return (
    <MScreen>
      <p className="px-0.5 text-[13px] text-slate-500">
        {r.id} · {r.atmId} · opening #{n}
      </p>
      <MField label="Audit date" required error={err.date}>
        <MInput type="date" max={todayIso()} value={evx.date} onChange={set('date')} invalid={!!err.date} />
      </MField>
      <div className="grid grid-cols-2 items-end gap-3">
        <MField label="Vault / bolt opened at" required error={err.boltOpenedAt}>
          <MInput type="time" value={ev.boltOpenedAt} onChange={set('boltOpenedAt')} invalid={!!err.boltOpenedAt} />
        </MField>
        <MField label="Closed at" error={err.boltClosedAt}>
          <MInput type="time" value={ev.boltClosedAt} onChange={set('boltClosedAt')} invalid={!!err.boltClosedAt} />
        </MField>
      </div>
      <MField label="Authorised by" required error={err.authorizedBy}>
        <MInput value={ev.authorizedBy} onChange={set('authorizedBy')} invalid={!!err.authorizedBy} />
      </MField>
      <MField label="Cash counted by" required error={err.countedBy}>
        <MInput value={ev.countedBy} onChange={set('countedBy')} invalid={!!err.countedBy} />
      </MField>
      <div className="grid grid-cols-2 gap-3">
        <MField label="Expected cash (₹)" required error={err.expectedCash}>
          <MInput type="number" inputMode="numeric" value={ev.expectedCash} onChange={set('expectedCash')} invalid={!!err.expectedCash} />
        </MField>
        <MField label="Actual cash found (₹)" required error={err.actualCash}>
          <MInput type="number" inputMode="numeric" value={ev.actualCash} onChange={set('actualCash')} invalid={!!err.actualCash} />
        </MField>
      </div>
      {both ? (
        <MCard className="px-3.5 py-1">
          <SumRow
            label="Difference"
            value={`${signed(diff)} ${diff > 0 ? 'Overage' : diff < 0 ? 'Shortage' : 'Nil'}`}
            tone={diff < 0 ? 'rose' : diff > 0 ? 'amber' : 'emerald'}
          />
        </MCard>
      ) : null}
      <MField label="Documents / photos" required error={err.docs}>
        <div className="space-y-2">
          {ev.docs.length ? (
            <MList>
              {ev.docs.map((d, i) => (
                <MRow key={`${d}-${i}`} tone="sky" title={d} />
              ))}
            </MList>
          ) : null}
          <MFilePick
            file={null}
            accept=".jpg,.jpeg,.png,.pdf"
            label={ev.docs.length ? 'Add another photo or document' : 'Take a photo or choose a file'}
            onPick={(f) => {
              setEv((p) => ({ ...p, docs: [...p.docs, f.name] }))
              setFiles((xs) => [...xs, f])
            }}
          />
        </div>
      </MField>
      <MField label="Remarks">
        <MTextarea rows={2} maxLength={500} value={ev.remarks} onChange={(e) => setEv((p) => ({ ...p, remarks: e.target.value }))} />
      </MField>
      <MActionBar>
        <MButton block icon={Save} onClick={check}>
          Save opening
        </MButton>
      </MActionBar>
      <MConfirm
        open={ask}
        title={`Save opening #${n}?`}
        text={`Opened ${ev.boltOpenedAt}${ev.boltClosedAt ? `–${ev.boltClosedAt}` : ''} · actual ${inr(Number(ev.actualCash))} vs expected ${inr(Number(ev.expectedCash))} (${signed(diff)}). Operations will verify it.`}
        confirmLabel="Save opening"
        busy={busy}
        onConfirm={() => void save()}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}
