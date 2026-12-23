// CBR / Cash Loading history of the franchise ("View own"): what's due today first, then the records with status.
import { useEffect, useMemo, useState } from 'react'
import { Calculator, Pencil, FileSpreadsheet, Plus, SearchX } from 'lucide-react'
import { KIND_META, clBalance, type CashRecord } from '@/data/cbr'
import { apiEnabled } from '@/lib/api'
import { useToast } from '@/ds/useToast'
import { BOX_TYPES, fetchCashExtras, particularsOf, rowTotalOrNull, timeLabelOf, type CashExtras } from '@/modules/operations/cash/extras'
import { fmtDate, fmtDateTime } from '@/mobile/data/mobileSession'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MEmpty,
  MFacts,
  MHero,
  MList,
  MPill,
  MRow,
  MScreen,
  MSearch,
  MSection,
  MSegment,
  MStat,
  inr,
  toneOfStatus,
} from '@/mobile/ui'
import { FranchiseBar, SumRow } from '../ops/parts'
import { openFile } from '../accounts/gstApi'
import { cashStatus, useMyCashRecords, useTodayDue } from '../ops/data'

type F = 'all' | 'open' | 'returned' | 'done'
const groupOf = (r: CashRecord): Exclude<F, 'all'> =>
  r.locked || r.status === 'Approved' ? 'done' : r.status === 'Returned for Correction' || r.status === 'Rejected' ? 'returned' : 'open'
const rank = (r: CashRecord) => (groupOf(r) === 'returned' ? 0 : groupOf(r) === 'open' ? 1 : 2)

export function CbrHistory({ onNew, onOpen }: { onNew?: () => void; onOpen: (id: string) => void }) {
  const rows = useMyCashRecords()
  const { cashSites, cbrDue } = useTodayDue()
  const [f, setF] = useState<F>('all')
  const [q, setQ] = useState('')
  const count = (g: F) => (g === 'all' ? rows.length : rows.filter((r) => groupOf(r) === g).length)
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase()
    return rows
      .filter((r) => (f === 'all' || groupOf(r) === f) && (!w || `${r.id} ${r.atmId} ${r.atmLocation}`.toLowerCase().includes(w)))
      .sort((a, b) => rank(a) - rank(b))
  }, [rows, f, q])
  const done = cashSites.length - cbrDue.length

  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="teal"
        icon={Calculator}
        eyebrow="Today"
        title={cashSites.length ? `${done} of ${cashSites.length} ATMs reported` : 'No cash ATMs mapped'}
        subtitle={
          cbrDue.length
            ? `Still to report: ${cbrDue
                .map((s) => s.atmId)
                .slice(0, 3)
                .join(', ')}${cbrDue.length > 3 ? ` +${cbrDue.length - 3}` : ''}`
            : cashSites.length
              ? 'All your ATMs are reported for today.'
              : 'Full-funding (CBR) and self-funding (cash loading) ATMs show here.'
        }
      >
        {onNew ? (
          <MButton variant="secondary" icon={Plus} onClick={onNew} className="border-0">
            New cash loading entry
          </MButton>
        ) : null}
      </MHero>
      <div className="grid grid-cols-3 gap-2">
        <MStat label="Waiting" value={count('open')} tone="amber" onClick={() => setF('open')} />
        <MStat label="Returned" value={count('returned')} tone="rose" onClick={() => setF('returned')} />
        <MStat label="Approved" value={count('done')} tone="emerald" onClick={() => setF('done')} />
      </div>
      {count('returned') ? (
        <MBanner tone="error" title="Some entries were returned or rejected">
          Open them to read the reason given by the CRM team.
        </MBanner>
      ) : null}
      <MSection title="My submissions">
        <div className="space-y-2.5">
          <MSegment
            value={f}
            onChange={setF}
            options={[
              { value: 'all', label: 'All', count: count('all') },
              { value: 'open', label: 'Waiting' },
              { value: 'returned', label: 'Returned' },
              { value: 'done', label: 'Approved' },
            ]}
          />
          {rows.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Search ID or ATM" /> : null}
          {shown.length ? (
            <MList>
              {shown.map((r) => (
                <MRow
                  key={r.id}
                  icon={FileSpreadsheet}
                  tone={toneOfStatus(cashStatus(r))}
                  title={`${r.atmId} · ${inr(r.amount)}`}
                  subtitle={
                    r.status === 'Returned for Correction' && r.trail.returnReason
                      ? r.trail.returnReason
                      : `${r.kind} ${r.id} · ${fmtDate(r.date)}`
                  }
                  right={<MPill>{cashStatus(r)}</MPill>}
                  onClick={() => onOpen(r.id)}
                />
              ))}
            </MList>
          ) : (
            <MEmpty
              icon={SearchX}
              title={rows.length ? 'Nothing in this filter' : 'No submissions yet'}
              text={rows.length ? 'Choose another filter.' : 'Your CBR and cash loading entries will show here after you submit them.'}
            />
          )}
        </div>
      </MSection>
    </MScreen>
  )
}

export function CbrRecord({ id, onEdit }: { id: string | null; onEdit?: () => void }) {
  const rows = useMyCashRecords()
  const toast = useToast()
  const r = rows.find((x) => x.id === id)
  // CBR Time, CRA, the account box and the note counts are stored next to the record (the CRM form's extras)
  const [x, setX] = useState<CashExtras>()
  const kind = r?.kind
  useEffect(() => {
    let live = true
    if (kind && id) void fetchCashExtras(kind, id).then((v) => live && setX(v))
    return () => {
      live = false
    }
  }, [kind, id])
  if (!r)
    return (
      <MScreen>
        <MEmpty title="Record not found" text="It may belong to another franchise. Go back to the list." />
      </MScreen>
    )
  const st = cashStatus(r)
  const money = (n?: number | null) => (n == null ? undefined : inr(n))
  const filled = particularsOf(r.kind).filter((p) => rowTotalOrNull(x?.cashDetails, p.key) != null)
  return (
    <MScreen>
      <MCard className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-semibold text-slate-500">
              {r.kind} · {r.id}
            </p>
            <p className="mt-0.5 text-[22px] font-bold text-slate-900 tabular-nums">{inr(r.amount)}</p>
            <p className="text-[12px] text-slate-500">{KIND_META[r.kind].amountLabel}</p>
          </div>
          <MPill>{st}</MPill>
        </div>
      </MCard>
      {r.status === 'Returned for Correction' && r.trail.returnReason ? (
        <MBanner tone="error" title="Returned for correction">
          {r.trail.returnReason}
        </MBanner>
      ) : null}
      {r.status === 'Rejected' && r.rejectReason ? (
        <MBanner tone="error" title="Rejected">
          {r.rejectReason}
        </MBanner>
      ) : null}
      <MCard className="p-4">
        <MFacts
          items={[
            { label: r.kind === 'CBR' ? 'CBR date' : 'Loading date', value: fmtDate(r.date) },
            { label: timeLabelOf(r.kind), value: x?.eodTime },
            { label: 'Form', value: r.formName },
            { label: 'CRA / MF Name', value: x?.craName },
            { label: 'Site ID', value: r.siteId },
            { label: 'ATM ID', value: r.atmId },
            { label: 'ATM location', value: r.atmLocation },
            { label: 'Bank', value: r.bank },
            { label: 'WLA account', value: r.wlaAccount },
            { label: 'Settlement', value: r.settlementExercise },
            { label: 'Last Day TXN Count', value: x?.lastDayTxnCount },
            { label: 'Last Day TXN Amount (₹)', value: money(x?.lastDayTxnAmount) },
            { label: 'Funding model', value: r.fundingModel },
            { label: 'Last date', value: r.lastDate ? fmtDate(r.lastDate) : undefined },
            { label: 'Entry channel', value: r.channel },
          ]}
        />
      </MCard>
      <MCard className="p-4">
        <MFacts
          items={[
            { label: 'Based on', value: BOX_TYPES.find((b) => b.value === x?.boxType)?.label },
            { label: 'Daily indent', value: inr(r.dailyIndent) },
            { label: 'Cash withdrawal', value: inr(r.cashWithdrawal) },
            { label: 'Withdrawal Indent', value: x?.withdrawalIndent },
            x?.boxType === 'WLA Account' && { label: 'Opening Balance (₹)', value: money(x.boxOpeningBalance) },
            x?.boxType === 'WLA Account' && { label: 'Given Settlement (₹)', value: money(x.givenSettlement) },
            x?.boxType === 'WLA Account' && { label: 'Closing Balance (₹)', value: money(x.closingBalance) },
            r.kind === 'Cash Loading' && { label: 'Opening balance', value: inr(r.openingBalance) },
            r.kind === 'Cash Loading' && { label: 'Balance (provisional)', value: inr(clBalance(r)) },
          ]}
        />
        {r.remarks ? (
          <p className="mt-3 border-t border-slate-100 pt-3 text-[13px] text-slate-700">
            <span className="block text-[11px] font-medium text-slate-500">Remarks</span>
            {r.remarks}
          </p>
        ) : null}
      </MCard>
      {filled.length ? (
        <MSection title="Cash & Transaction Details">
          <MCard className="px-3.5 py-1">
            {filled.map((p) => (
              <SumRow key={p.key} label={p.label} value={money(rowTotalOrNull(x?.cashDetails, p.key))} />
            ))}
          </MCard>
        </MSection>
      ) : null}
      {r.documents.length ? (
        <MSection title="Documents">
          <MList>
            {r.documents.map((d) => (
              <MRow
                key={d.id}
                tone="sky"
                title={d.name}
                subtitle={`${Math.max(1, Math.round(d.size / 1024))} KB · ${fmtDateTime(d.at)}`}
                onClick={
                  apiEnabled ? () => void openFile(d.id).catch((e: Error) => toast.error('Could not open the file', e.message)) : undefined
                }
              />
            ))}
          </MList>
        </MSection>
      ) : null}
      <MSection title="Status history">
        <MCard className="p-4">
          <ol className="space-y-3">
            {[...r.statusLog].reverse().map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${i === 0 ? 'bg-[#1453ca]' : 'bg-slate-300'}`} />
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-slate-900">{s.status}</p>
                  <p className="text-[12px] text-slate-500">
                    {fmtDateTime(s.at)} · {s.by}
                    {s.note ? ` · ${s.note}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </MCard>
      </MSection>
      {onEdit && (r.status === 'Returned for Correction' || r.status === 'Draft') ? (
        <MActionBar>
          <MButton block icon={Pencil} onClick={onEdit}>
            {r.status === 'Draft' ? 'Edit and submit' : 'Correct and resubmit'}
          </MButton>
        </MActionBar>
      ) : null}
    </MScreen>
  )
}
