// Payout & earnings: pick a month, see what was (or will be) credited, how it adds up and which ATM earned what.
// Same data as v1's MobilePayoutScreen: useMyPayout() (GET /payout/self/payouts for franchisees in API mode,
// Finance › Monthly Payout batches otherwise).
import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Banknote, CalendarCheck2, Coins, Download, Landmark, Loader2, ReceiptText } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { inrP } from '@/data/payout'
import { useMyPayout, type MonthPayout, monthName } from '../data/mobileFeeds'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { useMobileNav } from '../nav'
import { MCard, MEmpty, MFacts, MHero, MList, MPill, MRow, MScreen, MSection, MSegment, cx } from '../ui'
import { saveFile, textPdf } from '../saveFile'

const maskAcc = (no?: string) => (no && no.length > 4 ? `${no.slice(0, 4)}…${no.slice(-2)}` : no || '—')
const statusOf = (p: MonthPayout) => (p.credited ? 'Credited' : p.batch.status === 'On Hold' ? 'On hold' : 'Processing')

/** Payout statement PDF for one month (UAT 04.12.2026: the blue Statement option downloads it). */
function statementPdf(p: MonthPayout, frName: string, acc?: { bank?: string; accountNo?: string }) {
  const rows = p.lines.map((l) => ({
    text: `${l.atmId.padEnd(14)} txns ${String(l.txn.cash + l.txn.nonCash).padStart(7)}   gross ${inrP(l.gross, 0).padStart(12)}   TDS ${inrP(l.taxAmt, 0).padStart(10)}   net ${inrP(l.net, 0).padStart(12)}   ${l.creditStatus}`,
  }))
  return textPdf([
    { text: 'Dexter India - Payout statement', bold: true, size: 16 },
    { text: `${frName} · ${monthName(p.month)} · FY ${p.batch.fy}`, size: 11, gap: 4 },
    { text: `Status: ${statusOf(p)}${p.paidDate ? ` · credited ${fmtDate(p.paidDate)}` : ''}${p.utr ? ` · UTR ${p.utr}` : ''}`, gap: 2 },
    { text: `Credited to: ${acc?.bank ? `${acc.bank} ${maskAcc(acc.accountNo)}` : 'payout account on file'}` },
    { text: 'Summary', bold: true, size: 12, gap: 10 },
    { text: `Gross earnings      ${inrP(p.gross, 0)}` },
    { text: `TDS deducted        ${inrP(p.tds, 0)}` },
    { text: `Net payout          ${inrP(p.net, 0)}`, bold: true },
    { text: `Transactions        ${p.txns.toLocaleString('en-IN')}` },
    { text: `ATM-wise (${p.lines.length})`, bold: true, size: 12, gap: 10 },
    ...rows,
    { text: `Generated from the Dexter Franchise app on ${new Date().toLocaleString('en-IN')}.`, size: 8, gap: 16 },
  ])
}

export default function Payout() {
  const payouts = useMyPayout()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const { sites, franchise } = useMyScope()
  const { params, setParams } = useMobileNav()
  const paid = payouts.filter((p) => p.credited)
  const last = paid[0]
  const prev = paid[1]
  const change = last && prev && prev.net ? ((last.net - prev.net) / prev.net) * 100 : null
  const payoutAcc = sites.find((s) => s.payout?.status === 'Mapped')?.payout
  const live = sites.filter((s) => s.operational).length

  if (!payouts.length)
    return (
      <MScreen>
        <MHero
          tone="emerald"
          icon={Coins}
          eyebrow="Payout & earnings"
          title="No payout yet"
          subtitle="Dexter Finance releases a statement every month for your live sites."
        />
        <MEmpty
          icon={Coins}
          title="No payout statements yet"
          text={`Payouts start after your sites go live (${live} of ${sites.length} live).`}
        />
      </MScreen>
    )

  const sel = payouts.find((p) => p.month === params.get('month')) ?? payouts[0]
  const st = statusOf(sel)
  const download = async (p: MonthPayout) => {
    setBusy(p.month)
    try {
      const how = await saveFile(`Dexter-payout-statement-${p.month}.pdf`, statementPdf(p, franchise?.name ?? 'Franchise', payoutAcc))
      toast.success(
        'Statement ready',
        how === 'shared' ? 'Choose where to save or share the PDF.' : `Dexter-payout-statement-${p.month}.pdf downloaded.`,
      )
    } catch (e) {
      toast.error('Could not create the statement', e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }
  const dlButton = (p: MonthPayout) => (
    <button
      type="button"
      onClick={() => void download(p)}
      disabled={busy === p.month}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#1e3f95] px-3.5 text-[12.5px] font-bold text-white active:bg-[#19347c] disabled:opacity-60"
    >
      {busy === p.month ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Statement
    </button>
  )

  return (
    <MScreen>
      {/* Month picker: newest first */}
      <MSegment
        value={sel.month}
        onChange={(m) => setParams({ month: m })}
        options={payouts.map((p) => ({ value: p.month, label: monthName(p.month) }))}
      />

      <MHero
        tone={sel.credited ? 'emerald' : 'amber'}
        icon={Coins}
        eyebrow={`Net payout · ${monthName(sel.month)} · FY ${sel.batch.fy}`}
        title={<span className="text-[28px] tabular-nums">{inrP(sel.net, 0)}</span>}
        subtitle={sel.credited ? `Credited on ${fmtDate(sel.paidDate)}` : `Being processed by Dexter Finance (${sel.batch.status})`}
      >
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <span className="rounded-full bg-white/20 px-2.5 py-1 font-semibold">{st}</span>
          {sel.utr ? <span className="rounded-full bg-white/15 px-2.5 py-1 font-mono">UTR {sel.utr}</span> : null}
          <span className="rounded-full bg-white/15 px-2.5 py-1">
            {sel.txns.toLocaleString('en-IN')} txns · {sel.lines.length} ATM{sel.lines.length > 1 ? 's' : ''}
          </span>
        </div>
      </MHero>

      {/* How the month adds up */}
      <MSection title="Breakdown">
        <MCard className="p-3.5">
          <Line label="Gross earnings" value={inrP(sel.gross, 0)} />
          <Line label="TDS deducted" value={`− ${inrP(sel.tds, 0)}`} tone="text-rose-600" />
          <div className="my-2 border-t border-dashed border-slate-200" />
          <Line label="Net payout" value={inrP(sel.net, 0)} strong />
        </MCard>
      </MSection>

      {/* Where it goes (v1: last credited payout, bank, date, change vs previous) */}
      <MSection title="Last credited payout">
        <MCard className="p-3.5">
          {last ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[20px] font-bold text-slate-900 tabular-nums">{inrP(last.net, 0)}</span>
                {change !== null ? (
                  <span
                    className={cx(
                      'inline-flex items-center gap-0.5 text-[12px] font-semibold',
                      change >= 0 ? 'text-emerald-600' : 'text-rose-600',
                    )}
                  >
                    {change >= 0 ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
                    {change >= 0 ? '+' : ''}
                    {change.toFixed(1)}% vs {monthName(prev!.month)}
                  </span>
                ) : null}
              </div>
              <MFacts
                items={[
                  { label: 'Month', value: monthName(last.month) },
                  { label: 'Credited on', value: last.paidDate ? fmtDate(last.paidDate) : '—' },
                  {
                    label: 'Bank account',
                    value: payoutAcc ? `${payoutAcc.bank} ${maskAcc(payoutAcc.accountNo)}` : 'Payout account pending',
                  },
                  { label: 'UTR', value: last.utr ? <span className="font-mono">{last.utr}</span> : '—' },
                ]}
              />
            </>
          ) : (
            <MRow
              icon={Landmark}
              tone="slate"
              title="No payout credited yet"
              subtitle={payoutAcc ? `Will be credited to ${payoutAcc.bank} ${maskAcc(payoutAcc.accountNo)}` : 'Payout account pending'}
            />
          )}
        </MCard>
      </MSection>

      {/* Statement lines: one per ATM */}
      <MSection title={`Statement · ${monthName(sel.month)}`} action={dlButton(sel)}>
        <MList>
          {sel.lines.map((l) => (
            <MRow
              key={l.id}
              icon={Banknote}
              tone={l.creditStatus === 'Credited' ? 'emerald' : l.creditStatus === 'Failed' ? 'rose' : 'amber'}
              title={l.atmId}
              subtitle={`${(l.txn.cash + l.txn.nonCash).toLocaleString('en-IN')} txns · Gross ${inrP(l.gross, 0)} · TDS ${inrP(l.taxAmt, 0)}`}
              right={
                <span className="flex flex-col items-end gap-1">
                  <span className="text-[14px] font-bold text-slate-900 tabular-nums">{inrP(l.net, 0)}</span>
                  {l.creditStatus !== 'Credited' ? <MPill>{l.creditStatus}</MPill> : null}
                </span>
              }
            />
          ))}
        </MList>
      </MSection>

      {/* All months */}
      <MSection title="All statements">
        <MList>
          {payouts.map((p) => (
            <MRow
              key={p.month}
              icon={p.credited ? CalendarCheck2 : ReceiptText}
              tone={p.credited ? 'emerald' : 'amber'}
              title={`${monthName(p.month)} payout`}
              subtitle={
                p.credited ? `Credited ${fmtDate(p.paidDate)}${p.utr ? ` · UTR ${p.utr}` : ''}` : `Under processing (${p.batch.status})`
              }
              right={<span className="text-[14px] font-bold text-slate-900 tabular-nums">{inrP(p.net, 0)}</span>}
              onClick={
                p.month === sel.month
                  ? undefined
                  : () => (setParams({ month: p.month }), document.getElementById('m-scroll')?.scrollTo({ top: 0, behavior: 'smooth' }))
              }
            />
          ))}
        </MList>
      </MSection>
    </MScreen>
  )
}

function Line({ label, value, tone, strong }: { label: string; value: string; tone?: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className={cx('text-[13px]', strong ? 'font-bold text-slate-900' : 'text-slate-600')}>{label}</span>
      <span
        className={cx('tabular-nums', strong ? 'text-[17px] font-bold text-emerald-700' : 'text-[14px] font-semibold text-slate-900', tone)}
      >
        {value}
      </span>
    </div>
  )
}
