// Payout statement PDF of one month (the "Statement" button on the payout screen).
import { inrP, type PayoutLine } from '@/data/payout'
import { monthName, type MonthPayout } from '@/mobile/data/mobileFeeds'
import { fmtDate } from '@/mobile/data/mobileSession'
import { textPdf } from '@/mobile/saveFile'

const TXNS: [keyof PayoutLine['txn'], string][] = [
  ['cash', 'Cash'],
  ['nonCash', 'Non Cash'],
  ['postCash', 'Post Cash'],
  ['postNonCash', 'Post Non Cash'],
  ['deposit', 'Deposit'],
]
/** Everything between gross and net that is not tax, so the figures always add up. */
const other = (l: { gross: number; tax: number; net: number }) => l.net - (l.gross - l.tax)
const signed = (v: number) => `${v >= 0 ? '+' : '-'} ${inrP(Math.abs(v))}`

export function payoutStatementPdf(p: MonthPayout, frName: string, acc?: { bank?: string; accountNo?: string }) {
  const rest = other({ gross: p.gross, tax: p.tds, net: p.net })
  return textPdf([
    { text: 'Dexter India - Payout statement', bold: true, size: 16 },
    { text: `${frName} · ${monthName(p.month)} · FY ${p.batch.fy}`, size: 11, gap: 4 },
    {
      text: `Status: ${p.credited ? 'Credited' : 'Processing'}${p.paidDate ? ` ${fmtDate(p.paidDate)}` : ''}${p.utr ? ` · UTR ${p.utr}` : ''}`,
      gap: 2,
    },
    { text: `Credited to: ${acc?.bank ? `${acc.bank} ending ${(acc.accountNo ?? '').slice(-4)}` : 'payout account on file'}` },
    { text: 'Summary', bold: true, size: 12, gap: 10 },
    { text: `Gross revenue: ${inrP(p.gross)}` },
    { text: `TDS / GST: - ${inrP(p.tds)}` },
    ...(Math.abs(rest) >= 0.01 ? [{ text: `Other deductions and adjustments: ${signed(rest)}` }] : []),
    { text: `Net payout: ${inrP(p.net)}`, bold: true },
    { text: `ATM-wise (${p.lines.length})`, bold: true, size: 12, gap: 10 },
    ...p.lines.flatMap((l) => [
      { text: `${l.atmId} · Site ${l.siteId || '-'}`, bold: true, gap: 6 },
      { text: TXNS.map(([k, t]) => `${t} ${(l.txn[k] ?? 0).toLocaleString('en-IN')}`).join('   ') },
      { text: `Gross ${inrP(l.gross)}   Tax ${inrP(l.taxAmt)}   Net ${inrP(l.net)}${l.utr ? `   UTR ${l.utr}` : ''}` },
    ]),
  ])
}
