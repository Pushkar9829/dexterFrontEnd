// EOD lists: my CRM EOD requests (action needed first), NCR / Perto "EOD done" marks, monthly EOD status (view only).
import { useMemo, useState } from 'react'
import { CalendarDays, CheckCircle2, Cpu } from 'lucide-react'
import { useSites } from '@/data/network'
import {
  crmEodSites,
  dispenserEodSites,
  eodFundingOf,
  frUser,
  ledgerOf,
  markDispenserEodAsync,
  purposeOf,
  useEod,
  type EodRecord,
} from '@/data/eodStore'
import { buildMonthly, monthLabel, useMonthlyMeta, type MonthlyRow } from '@/modules/operations/eod/monthly'
import { nextActionOf } from '@/modules/operations/eod/flow'
import { inr } from '@/modules/operations/eod/fmt'
import { fmtDate } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import { MBanner, MButton, MCard, MConfirm, MEmpty, MField, MInput, MList, MPill, MRow, MSelect, type Tone } from '@/mobile/ui'
import { needsMe } from '../ops/data'
import { todayIso } from '@/lib/format'

/** Stage colour (v1 stageTone): approved green, rejected / exception red, returned amber, rest neutral. */
export const stageTone = (s: string): Tone =>
  s === 'Approved' ? 'emerald' : s === 'Rejected' || s === 'Exception Review' ? 'rose' : s === 'Returned for Correction' ? 'amber' : 'sky'

export function MyEods({ rows, onOpen }: { rows: EodRecord[]; onOpen: (id: string) => void }) {
  const sorted = useMemo(() => [...rows].sort((a, b) => Number(needsMe(b)) - Number(needsMe(a))), [rows])
  if (!rows.length)
    return <MEmpty icon={CalendarDays} title="No CRM EOD requests yet" text="Tap “New CRM EOD” to send one for a CRM machine." />
  return (
    <MList>
      {sorted.map((r) => (
        <MRow
          key={r.id}
          icon={CalendarDays}
          tone={needsMe(r) ? 'amber' : stageTone(r.stage)}
          title={`${r.atmId} · ${r.type === 'Cash Audit' && r.auditReason === 'Random audit' ? 'Random EOD' : purposeOf(r)}`}
          subtitle={
            needsMe(r)
              ? `${r.id} · ${fmtDate(r.eodDate)} · Your turn: ${nextActionOf(r).replace(/^Franchise: /, '')}`
              : `${r.id} · ${fmtDate(r.eodDate)} · ${nextActionOf(r)}`
          }
          right={<MPill tone={stageTone(r.stage)}>{r.stage}</MPill>}
          onClick={() => onOpen(r.id)}
        />
      ))}
    </MList>
  )
}

export function NcrMarks({ frId, canMark = true }: { frId: string; canMark?: boolean }) {
  const { sites } = useSites()
  const { history } = useEod()
  const toast = useToast()
  const mine = useMemo(() => dispenserEodSites(sites).filter((s) => s.frId === frId), [sites, frId])
  const [date, setDate] = useState(todayIso())
  const [ask, setAsk] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!mine.length) return <MEmpty icon={Cpu} title="No NCR / Perto machines" text="No NCR or Perto machine is mapped to this franchise." />
  const site = mine.find((s) => s.siteId === ask)
  const mark = async () => {
    if (!site) return
    setBusy(true)
    const e = await markDispenserEodAsync(site.siteId, date, frUser(frId))
    setBusy(false)
    setAsk(null)
    if (e) toast.error('Not marked', e)
    else toast.success(`EOD marked done for ${site.atmId}`, `On ${fmtDate(date)}`)
  }
  return (
    <div className="space-y-3">
      <MBanner tone="info">
        NCR and Perto machines need no docket or CRM request. Do the EOD on the machine, then mark it here. It is recorded on the CBR / Cash
        Loading history.
      </MBanner>
      <MField label="EOD date">
        <MInput type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
      </MField>
      <MList>
        {mine.map((s) => {
          const done = history.find((h) => h.refId === `${s.atmId}|${date}`)
          const f = eodFundingOf(s)!
          return (
            <MRow
              key={s.siteId}
              icon={Cpu}
              tone={done ? 'emerald' : 'amber'}
              title={`${s.atmId} · ${s.machineType}`}
              subtitle={`${f} → ${ledgerOf(f)}`}
              right={
                done ? (
                  <MPill tone="emerald">Done</MPill>
                ) : canMark ? (
                  <MButton size="md" onClick={() => setAsk(s.siteId)}>
                    Mark done
                  </MButton>
                ) : (
                  <MPill tone="amber">Not done</MPill>
                )
              }
            />
          )
        })}
      </MList>
      <MConfirm
        open={!!site}
        title={`Mark EOD done for ${site?.atmId ?? ''}?`}
        text={`EOD date ${fmtDate(date)}. This is recorded on the ${site ? ledgerOf(eodFundingOf(site)!) : ''} and cannot be undone here.`}
        confirmLabel="Mark EOD done"
        tone="success"
        busy={busy}
        onConfirm={() => void mark()}
        onClose={() => setAsk(null)}
      />
    </div>
  )
}

/** This month and the four before it, newest first. */
const MONTHS = Array.from({ length: 5 }, (_, i) => {
  const [y, m] = todayIso().split('-').map(Number)
  return new Date(Date.UTC(y!, m! - 1 - i, 1)).toISOString().slice(0, 7)
})

export function MonthlyStatus({ frId }: { frId: string }) {
  const { sites } = useSites()
  const meta = useMonthlyMeta()
  const [month, setMonth] = useState(MONTHS[0]!)
  const rows = useMemo(
    () =>
      crmEodSites(sites)
        .filter((s) => s.frId === frId)
        .map((s) => buildMonthly(s, month, meta))
        .filter((r): r is MonthlyRow => !!r),
    [sites, frId, month, meta],
  )
  return (
    <div className="space-y-3">
      <MField label="Month">
        <MSelect value={month} onChange={(e) => setMonth(e.target.value)}>
          {MONTHS.map((m) => (
            <option key={m} value={m}>
              {monthLabel(m)}
            </option>
          ))}
        </MSelect>
      </MField>
      {!rows.length ? <MEmpty icon={CheckCircle2} title="No CRM sites" text="Monthly EOD applies to CRM machines only." /> : null}
      {rows.map((r) => {
        const d = r.totals.eod.closing - r.totals.source.closing
        return (
          <MCard key={r.id} className="p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[15px] font-bold text-slate-900">{r.atmId}</span>
              <MPill tone={r.status === 'Mismatch' ? 'rose' : r.status === 'Approved' || r.status === 'Matched' ? 'emerald' : 'sky'}>
                {r.status}
              </MPill>
            </div>
            <p className="mt-0.5 text-[12px] text-slate-500">
              {r.funding} · source {r.source} · {r.mismatchDays} mismatch day{r.mismatchDays === 1 ? '' : 's'}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-[13px]">
              <div className="rounded-xl bg-slate-50 px-3 py-2">
                <p className="text-[11px] text-slate-500">Source closing</p>
                <p className="font-bold text-slate-900 tabular-nums">{inr(r.totals.source.closing)}</p>
              </div>
              <div className={`rounded-xl px-3 py-2 ${d === 0 ? 'bg-emerald-50' : 'bg-rose-50'}`}>
                <p className="text-[11px] text-slate-500">EOD closing</p>
                <p className={`font-bold tabular-nums ${d === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{inr(r.totals.eod.closing)}</p>
              </div>
            </div>
          </MCard>
        )
      })}
      <p className="px-0.5 text-[12px] text-slate-500">View only. Reconciliation is done by the CRM and Finance teams.</p>
    </div>
  )
}
