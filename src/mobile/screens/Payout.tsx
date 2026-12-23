// Payout & earnings: pick a month, see what was (or will be) credited, how it adds up and which ATM earned what.
// Same data as v1's MobilePayoutScreen: useMyPayout() (GET /payout/self/payouts for franchisees in API mode,
// Finance › Monthly Payout batches otherwise).
import { useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Banknote, CalendarCheck2, Coins, Download, Landmark, Loader2, ReceiptText } from 'lucide-react'
import { useToast } from '@/ds/useToast'
import { DEDUCTION_LABELS, inrP, type Deductions, type PayoutLine } from '@/data/payout'
import { useMyPayout, type MonthPayout, monthName } from '../data/mobileFeeds'
import { fmtDate, useMyScope } from '../data/mobileSession'
import { useMobileNav } from '../nav'
import { MCard, MEmpty, MFacts, MHero, MList, MPill, MRow, MScreen, MSection, MSegment, MSheet, cx } from '../ui'
import { saveFile, textPdf } from '../saveFile'

const maskAcc = (no?: string) => (no && no.length > 4 ? `${no.slice(0, 4)}…${no.slice(-2)}` : no || '—')
// Names and order as on the admin payout register (06 to 18)
const PLUS: (keyof Deductions)[] = ['negativeFixedFee', 'waiver', 'credit']
const dedRows = (lines: PayoutLine[]) =>
  (Object.keys(DEDUCTION_LABELS) as (keyof Deductions)[])
    .map((k) => ({ label: DEDUCTION_LABELS[k], amount: lines.reduce((a, l) => a + (l.ded?.[k] ?? 0), 0), plus: PLUS.includes(k) }))
    .filter((x) => x.amount)
const signed = (x: { amount: number; plus: boolean }) => `${x.plus ? '+' : '−'} ${inrP(x.amount)}`
const TXNS: [keyof PayoutLine['txn'], string][] = [
  ['cash', 'Cash'],
  ['nonCash', 'Non Cash'],
  ['postCash', 'Post Cash'],
  ['postNonCash', 'Post Non Cash'],
  ['deposit', 'Deposit'],
]
const txnOf = (lines: PayoutLine[], k: keyof PayoutLine['txn']) => lines.reduce((a, l) => a + (l.txn[k] ?? 0), 0)
/** "TDS/GST Amount (5%)": the rate only when every ATM has the same one. */
const taxLabel = (lines: PayoutLine[]) => {
  const pct = new Set(lines.map((l) => l.taxPct))
  return `TDS/GST Amount${pct.size === 1 ? ` (${[...pct][0]}%)` : ''}`
}
const statusOf = (p: MonthPayout) => (p.credited ? 'Credited' : p.batch.status === 'On Hold' ? 'On hold' : 'Processing')

/** Corrections Finance added after the calculation (already inside the net payout). */
const adjOf = (lines: PayoutLine[]) => lines.reduce((a, l) => a + (l.adjTotal ?? 0), 0)
const adjText = (n: number) => `${n > 0 ? '+' : '−'} ${inrP(Math.abs(n))}`

/** Payout statement PDF for one month (UAT 04.12.2026: the blue Statement option downloads it). */
function statementPdf(p: MonthPayout, frName: string, acc?: { bank?: string; accountNo?: string }) {
  const rows = p.lines.flatMap((l) => [
    { text: `${l.atmId} · Site ${l.siteId || '-'} · ${l.creditStatus ?? 'Pending'}`, bold: true, gap: 6 },
    { text: TXNS.map(([k, t]) => `${t} ${(l.txn[k] ?? 0).toLocaleString('en-IN')}`).join('   ') },
    { text: `FR Gross Revenue ${inrP(l.gross)}   ${taxLabel([l])} ${inrP(l.taxAmt)}   Net Payout ${inrP(l.net)}` },
    ...dedRows([l]).map((x) => ({ text: `${x.label}  ${x.plus ? '+' : '-'} ${inrP(x.amount)}` })),
    ...(l.adjTotal ? [{ text: `Adjustment  ${l.adjTotal > 0 ? '+' : '-'} ${inrP(Math.abs(l.adjTotal))}` }] : []),
    ...(l.utr || l.paidDate ? [{ text: `UTR ${l.utr || '-'}   Paid Date ${l.paidDate ? fmtDate(l.paidDate) : '-'}` }] : []),
  ])
  return textPdf([
    { text: 'Dexter India - Payout statement', bold: true, size: 16 },
    { text: `${frName} · ${monthName(p.month)} · FY ${p.batch.fy}`, size: 11, gap: 4 },
    { text: `Status: ${statusOf(p)}${p.paidDate ? ` · credited ${fmtDate(p.paidDate)}` : ''}${p.utr ? ` · UTR ${p.utr}` : ''}`, gap: 2 },
    { text: `Credited to: ${acc?.bank ? `${acc.bank} ${maskAcc(acc.accountNo)}` : 'payout account on file'}` },
    { text: 'Summary', bold: true, size: 12, gap: 10 },
    { text: `FR Gross Revenue: ${inrP(p.gross)}` },
    ...dedRows(p.lines).map((x) => ({ text: `${x.label}: ${x.plus ? '+' : '-'} ${inrP(x.amount)}` })),
    { text: `${taxLabel(p.lines)}: - ${inrP(p.tds)}` },
    ...(adjOf(p.lines) ? [{ text: `Adjustment: ${adjOf(p.lines) > 0 ? '+' : '-'} ${inrP(Math.abs(adjOf(p.lines)))}` }] : []),
    { text: `Net Payout: ${inrP(p.net)}`, bold: true },
    { text: `Transactions: ${TXNS.map(([k, t]) => `${t} ${txnOf(p.lines, k).toLocaleString('en-IN')}`).join(' · ')}` },
    { text: `ATM-wise (${p.lines.length})`, bold: true, size: 12, gap: 10 },
    ...rows,
    { text: `Generated from the Dexter Franchise app on ${new Date().toLocaleString('en-IN')}.`, size: 8, gap: 16 },
  ])
}

export default function Payout() {
  const payouts = useMyPayout()
  const toast = useToast()
  const [busy, setBusy] = useState<string | null>(null)
  const [line, setLine] = useState<PayoutLine | null>(null)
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
          tone="brand"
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
      className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#1453ca] px-3.5 text-[12.5px] font-bold text-white active:bg-[#0c3e98] disabled:opacity-60"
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
        title={<span className="text-[28px] tabular-nums">{inrP(sel.net)}</span>}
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
          <Line label="FR Gross Revenue" value={inrP(sel.gross)} />
          {dedRows(sel.lines).map((x) => (
            <Line key={x.label} label={x.label} value={signed(x)} tone={x.plus ? undefined : 'text-rose-600'} />
          ))}
          <Line label={taxLabel(sel.lines)} value={`− ${inrP(sel.tds)}`} tone="text-rose-600" />
          {adjOf(sel.lines) ? (
            <Line label="Adjustment" value={adjText(adjOf(sel.lines))} tone={adjOf(sel.lines) > 0 ? undefined : 'text-rose-600'} />
          ) : null}
          <div className="my-2 border-t border-dashed border-slate-200" />
          <Line label="Net Payout" value={inrP(sel.net)} strong />
        </MCard>
      </MSection>

      <MSection title="Transactions">
        <MCard className="p-3.5">
          {TXNS.map(([k, t]) => (
            <Line key={k} label={t} value={txnOf(sel.lines, k).toLocaleString('en-IN')} />
          ))}
        </MCard>
      </MSection>

      {/* Where it goes (v1: last credited payout, bank, date, change vs previous) */}
      <MSection title="Last credited payout">
        <MCard className="p-3.5">
          {last ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[20px] font-bold text-slate-900 tabular-nums">{inrP(last.net)}</span>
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
              subtitle={`Site ${l.siteId || '—'} · Gross ${inrP(l.gross)}${l.utr ? ` · UTR ${l.utr}` : ''}`}
              onClick={() => setLine(l)}
              right={
                <span className="flex flex-col items-end gap-1">
                  <span className="text-[14px] font-bold text-slate-900 tabular-nums">{inrP(l.net)}</span>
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
              right={<span className="text-[14px] font-bold text-slate-900 tabular-nums">{inrP(p.net)}</span>}
              onClick={
                p.month === sel.month
                  ? undefined
                  : () => (setParams({ month: p.month }), document.getElementById('m-scroll')?.scrollTo({ top: 0, behavior: 'smooth' }))
              }
            />
          ))}
        </MList>
      </MSection>

      <MSheet
        open={!!line}
        title={line?.atmId ?? ''}
        subtitle={line ? `${monthName(line.month)} · Site ${line.siteId || '—'}` : undefined}
        onClose={() => setLine(null)}
      >
        {line ? (
          <>
            <div>
              <Line label="FR Gross Revenue" value={inrP(line.gross)} />
              {dedRows([line]).map((x) => (
                <Line key={x.label} label={x.label} value={signed(x)} tone={x.plus ? undefined : 'text-rose-600'} />
              ))}
              <Line label="FR Payout without TDS" value={inrP(line.withoutTds)} />
              <Line label={taxLabel([line])} value={`− ${inrP(line.taxAmt)}`} tone="text-rose-600" />
              {line.adjTotal ? (
                <Line label="Adjustment" value={adjText(line.adjTotal)} tone={line.adjTotal > 0 ? undefined : 'text-rose-600'} />
              ) : null}
              <div className="my-2 border-t border-dashed border-slate-200" />
              <Line label="Net Payout" value={inrP(line.net)} strong />
            </div>
            <MFacts
              items={[
                line.planCode ? { label: 'Plan', value: line.planCode } : null,
                ...TXNS.map(([k, t]) => ({ label: t, value: (line.txn[k] ?? 0).toLocaleString('en-IN') })),
                { label: 'Credit Status', value: line.creditStatus },
                { label: 'Paid Date', value: line.paidDate ? fmtDate(line.paidDate) : '—' },
                { label: 'UTR', value: line.utr ? <span className="font-mono">{line.utr}</span> : '—' },
              ]}
            />
          </>
        ) : null}
      </MSheet>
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
