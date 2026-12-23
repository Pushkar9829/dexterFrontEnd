// Indent withdrawal confirmation (v1 MobileIndentConfirmationScreen). Indents come from the franchise's CBR (Full
// Funding) / Cash Loading (Self Funding) records: Issued = daily indent, Revised = a CRM correction of the indent,
// Final = cash loaded. The franchise's confirmation is saved on the record (POST /my/…/records/:id/confirm-indent); only the
// offline demo keeps it in `indentConfirmStore`, as in v1.
import { useMemo, useState } from 'react'
import { Check, ClipboardCheck, SearchX } from 'lucide-react'
import { cbrMaster } from '@/data/cbr'
import { clMaster } from '@/data/cashLoadingRegisterStore'
import { apiEnabled } from '@/lib/api'
import { indentConfirmStore } from '../data/mobileFeeds'
import { fmtDate, fmtDateTime, useMobileUser } from '../data/mobileSession'
import { useToast } from '@/ds/useToast'
import { useActionAccess, useView } from '../nav'
import {
  MActionBar,
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MHero,
  MList,
  MPill,
  MRow,
  MScreen,
  MSearch,
  MSegment,
  cx,
  inr,
} from '../ui'
import { FranchiseBar } from './ops/parts'
import { useIndentRecords } from './ops/data'
import { useTxnStore } from '@/data/txnData'

type F = 'todo' | 'done' | 'all'

export default function IndentConfirmation() {
  const { view, id, open } = useView<'list' | 'record'>('list')
  return view === 'record' ? <IndentRecord id={id} /> : <IndentList onOpen={(rid) => open('record', rid)} />
}

function IndentList({ onOpen }: { onOpen: (id: string) => void }) {
  const { records, confirms } = useIndentRecords()
  const todo = records.filter((r) => !confirms[r.id]).length
  const [f, setF] = useState<F>(todo ? 'todo' : 'all')
  const [q, setQ] = useState('')
  const shown = useMemo(() => {
    const w = q.trim().toLowerCase()
    return records.filter(
      (r) => (f === 'all' || (f === 'todo') === !confirms[r.id]) && (!w || `${r.id} ${r.atmId}`.toLowerCase().includes(w)),
    )
  }, [records, confirms, f, q])
  return (
    <MScreen>
      <FranchiseBar />
      <MHero
        tone="teal"
        icon={ClipboardCheck}
        eyebrow="Indent withdrawal"
        title={todo ? `${todo} indent${todo > 1 ? 's' : ''} to confirm` : 'All indents confirmed'}
        subtitle="Issued, revised and final withdrawal indent from your CBR and cash loading records."
      />
      <MSegment
        value={f}
        onChange={setF}
        options={[
          { value: 'todo', label: 'To confirm', count: todo },
          { value: 'done', label: 'Confirmed', count: records.length - todo },
          { value: 'all', label: 'All' },
        ]}
      />
      {records.length > 10 ? <MSearch value={q} onChange={setQ} placeholder="Search ATM or record ID" /> : null}
      {shown.length ? (
        <MList>
          {shown.map((r) => (
            <MRow
              key={r.id}
              icon={ClipboardCheck}
              tone={confirms[r.id] ? 'emerald' : 'amber'}
              title={`${r.atmId} · ${fmtDate(r.date)}`}
              subtitle={`${r.kind} ${r.id} · indent ${inr(r.dailyIndent)}`}
              right={<MPill tone={confirms[r.id] ? 'emerald' : 'amber'}>{confirms[r.id] ? 'Confirmed' : 'To confirm'}</MPill>}
              onClick={() => onOpen(r.id)}
            />
          ))}
        </MList>
      ) : (
        <MEmpty
          icon={SearchX}
          title={records.length ? 'Nothing in this filter' : 'No indents yet'}
          text={records.length ? 'Choose another filter.' : 'Indents show here once your CBR / cash loading records are submitted.'}
        />
      )}
    </MScreen>
  )
}

function Stage({
  n,
  title,
  when,
  label,
  value,
  tone,
  children,
}: {
  n: number
  title: string
  when: string
  label: string
  value: string
  tone: 'sky' | 'amber' | 'emerald'
  children?: React.ReactNode
}) {
  const c = {
    sky: 'border-sky-200 bg-sky-50/60 text-sky-800',
    amber: 'border-amber-200 bg-amber-50/60 text-amber-800',
    emerald: 'border-emerald-200 bg-emerald-50/60 text-emerald-800',
  }[tone]
  return (
    <div className={cx('rounded-2xl border p-3.5', c)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[14px] font-bold">
          {n}. {title}
        </p>
        <span className="shrink-0 text-[11px] text-slate-500">{when}</span>
      </div>
      <div className="mt-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[13px] text-slate-600">{label}</span>
        <span className="text-[17px] font-bold tabular-nums">{value}</span>
      </div>
      {children ? <div className="mt-1 text-[12px] text-slate-500">{children}</div> : null}
    </div>
  )
}

function IndentRecord({ id }: { id: string | null }) {
  const user = useMobileUser()
  const toast = useToast()
  const { records, confirms } = useIndentRecords()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const can = useActionAccess()
  const rec = records.find((r) => r.id === id)
  // The day's transaction data carries the revised indent (same source as the CRM's CBR form)
  const txns = useTxnStore().records
  if (!rec)
    return (
      <MScreen>
        <MEmpty title="Indent not found" text="Go back to the list and pick it again." />
      </MScreen>
    )
  const revision = rec.trail.modifications.filter((m) => m.field === 'dailyIndent' || m.field === 'Daily Indent').pop()
  const revisedTxn = txns.find((t) => t.atmId === rec.atmId && t.txnDate === rec.date)?.revisedIndent
  const confirmed = confirms[rec.id]
  const confirm = async () => {
    if (!user || busy) return
    if (apiEnabled) {
      setBusy(true)
      const r = await (rec.kind === 'CBR' ? cbrMaster : clMaster).confirmIndentAsync(rec.id)
      setBusy(false)
      setAsk(false)
      if (r.ok) toast.success('Withdrawal indent confirmed', `${rec.atmId} · ${fmtDate(rec.date)}`)
      else toast.error('Could not confirm the indent', r.error)
      return
    }
    indentConfirmStore.set((s) => ({ ...s, [rec.id]: { at: new Date().toISOString(), by: user.name, amount: rec.amount } }))
    setAsk(false)
    toast.success('Withdrawal indent confirmed', `${rec.atmId} · ${fmtDate(rec.date)}`)
  }
  return (
    <MScreen>
      <MCard className="flex items-center justify-between gap-2 p-4">
        <div className="min-w-0">
          <p className="text-[12px] font-semibold text-slate-500">
            {rec.kind} · {rec.id}
          </p>
          <p className="text-[17px] font-bold text-slate-900">
            {rec.atmId} · {fmtDate(rec.date)}
          </p>
        </div>
        <MPill>{rec.status}</MPill>
      </MCard>
      <Stage
        n={1}
        tone="sky"
        title="Issued indent"
        when={fmtDateTime(rec.trail.submittedAt ?? rec.trail.createdAt)}
        label="Issued Indent"
        value={inr(revision ? Number(revision.oldValue) || rec.dailyIndent : rec.dailyIndent)}
      >
        Ref {rec.id} · {rec.formName}
      </Stage>
      <Stage
        n={2}
        tone="amber"
        title="Revised indent"
        when={revision ? fmtDateTime(revision.at) : revisedTxn != null ? fmtDate(rec.date) : '—'}
        label="Revised Indent"
        value={revision ? inr(rec.dailyIndent) : revisedTxn != null ? inr(revisedTxn) : 'No revision'}
      >
        {revision ? `By ${revision.by} · ${revision.reason}` : revisedTxn != null ? "From the day's transaction data" : null}
      </Stage>
      <Stage
        n={3}
        tone="emerald"
        title="Cash withdrawal and loading"
        when={fmtDate(rec.date)}
        label="Loaded Amount"
        value={inr(rec.amount)}
      >
        Cash withdrawal {inr(rec.cashWithdrawal)} · {rec.kind} ref {rec.id}
      </Stage>
      {confirmed ? (
        <MBanner tone="success" title="Confirmed">
          By {confirmed.by} · {fmtDateTime(confirmed.at)}
        </MBanner>
      ) : can(rec.kind === 'CBR' ? 'ops.cbr' : 'ops.cash-loading', 'Submit', true) ? (
        // RBAC: confirming = Submit on the record's register (CBR / Cash Loading); legacy: always shown
        <MActionBar>
          <MButton block icon={Check} loading={busy} onClick={() => setAsk(true)}>
            Confirm withdrawal indent
          </MButton>
        </MActionBar>
      ) : null}
      <MConfirm
        open={ask}
        title="Confirm this withdrawal indent?"
        text={`${rec.atmId} · ${fmtDate(rec.date)} · cash withdrawal ${inr(rec.cashWithdrawal)}, loaded ${inr(rec.amount)}. You can't undo this.`}
        confirmLabel="Confirm"
        onConfirm={() => void confirm()}
        onClose={() => setAsk(false)}
      />
    </MScreen>
  )
}
