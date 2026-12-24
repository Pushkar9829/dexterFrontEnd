import { useState } from 'react'
import {
  Database,
  ArrowLeft,
  Calendar,
  Download,
  CreditCard,
  QrCode,
  TrendingUp,
  ArrowUpRight,
  ArrowDownRight,
  ChevronDown,
  Building2,
} from 'lucide-react'
import { errMsg } from '@/data/opsApi'
import { txnLoader, useTxnStore, type TxnRecord } from '@/data/txnData'
import { todayIso } from '@/lib/format'
import { useMyScope } from '@/mobile/data/mobileSession'
import { saveFile } from '@/mobile/saveFile'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2026-11-06" → "06 Nov" */
const dayMonth = (iso: string) => `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
/** "2026-11-06" → "Nov 06" */
const monthDay = (iso: string) => dayMonth(iso).split(' ').reverse().join(' ')
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

type NumKey = { [K in keyof TxnRecord]-?: TxnRecord[K] extends number | undefined ? K : never }[keyof TxnRecord]
/** Total of a column; undefined when no record carries it (shown as "—", never as 0). */
const sum = (rows: TxnRecord[], key: NumKey): number | undefined => {
  const values = rows.map((r) => r[key]).filter((v): v is number => v != null)
  return values.length ? values.reduce((a, b) => a + b, 0) : undefined
}
const num = (v?: number) => (v == null ? '—' : Math.round(v).toLocaleString('en-IN'))
const rs = (v?: number, gap = '') => (v == null ? '—' : `₹${gap}${num(v)}`)
/** Lakh / crore short form */
const short = (v?: number) =>
  v == null ? '—' : v >= 1e7 ? `₹${(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)}L` : `₹${num(v)}`

interface MobileTransactionsScreenProps {
  onBackToMore?: () => void
}

export function MobileTransactionsScreen({ onBackToMore }: MobileTransactionsScreenProps) {
  const [tab, setTab] = useState<'overview' | 'sitewise' | 'performance'>('overview')
  const [selectedSiteId, setSelectedSiteId] = useState<string>('all')
  const [pickedEnd, setPickedEnd] = useState('')

  const { sites, siteIds, franchise } = useMyScope()
  const load = txnLoader.use()
  const store = useTxnStore()
  const records = load.loaded ? store.records.filter((r) => siteIds.has(r.siteId)) : []

  const mySites = sites.map((s) => ({
    id: s.siteId,
    siteCode: s.siteId,
    name: s.location,
    frName: franchise?.name ?? '—',
    atmId: s.atmId || '—',
    location: [...new Set([s.address || s.location, s.district, s.state].filter(Boolean))].join(', ') || '—',
    status: s.operational ? 'Active' : 'Not Active',
  }))
  const currentSite = mySites.find((s) => s.id === selectedSiteId) ??
    mySites[0] ?? { id: '', siteCode: '—', name: '—', frName: franchise?.name ?? '—', atmId: '—', location: '—', status: '—' }

  // Six days up to the chosen date; by default up to today, or yesterday while today has no data yet
  const today = todayIso()
  const endDay = pickedEnd || (records.some((r) => r.txnDate === today) ? today : addDays(today, -1))
  const days = [5, 4, 3, 2, 1, 0].map((n) => addDays(endDay, -n))
  const inWindow = records.filter((r) => r.txnDate >= days[0] && r.txnDate <= endDay)
  const ofSite = (siteId: string) => inWindow.filter((r) => r.siteId === siteId)

  // Overview: all sites or the chosen one
  const allSites = !mySites.some((s) => s.id === selectedSiteId)
  const overview = allSites ? inWindow : ofSite(selectedSiteId)
  const trend = days.map((day) => {
    const rows = overview.filter((r) => r.txnDate === day)
    return { date: dayMonth(day), dep: sum(rows, 'depositAmount'), with: sum(rows, 'amount') }
  })
  const trendMax = Math.max(1, ...trend.flatMap((t) => [t.dep ?? 0, t.with ?? 0]))
  const barHeight = (v?: number) => Math.round(((v ?? 0) / trendMax) * 88)

  // Site wise
  const siteRows = ofSite(currentSite.id)
  const siteTxnData = days.map((day) => {
    const rows = siteRows.filter((r) => r.txnDate === day)
    return {
      date: `${dayMonth(day)} ${day.slice(0, 4)}`,
      day,
      txns: num(sum(rows, 'txnCount')),
      cardDepositCount: num(sum(rows, 'cardDepositCount')),
      cardWithdrawalCount: num(sum(rows, 'cardWithdrawalCount')),
      upiDepositCount: num(sum(rows, 'upiDepositCount')),
      upiWithdrawalCount: num(sum(rows, 'upiWithdrawalCount')),
    }
  })

  // Performance: daily average over the recorded days of the last 30 days; monthly = 30 such days
  const performance = mySites.map((site) => {
    const month = records.filter((r) => r.siteId === site.id && r.txnDate > addDays(endDay, -30) && r.txnDate <= endDay)
    const count = new Set(month.map((r) => r.txnDate)).size
    const avg = (key: NumKey) => {
      const total = sum(month, key)
      return total == null ? undefined : total / count
    }
    const six = ofSite(site.id)
    const bars = days.map((day) => ({
      date: dayMonth(day),
      txns: sum(
        six.filter((r) => r.txnDate === day),
        'txnCount',
      ),
    }))
    const dailyTxns = avg('txnCount')
    const dailyAmount = avg('amount')
    return {
      ...site,
      bars,
      max: Math.max(1, ...bars.map((b) => b.txns ?? 0)),
      dailyTxns,
      dailyAmount,
      monthlyTxns: dailyTxns == null ? undefined : dailyTxns * 30,
      monthlyAmount: dailyAmount == null ? undefined : dailyAmount * 30,
    }
  })

  // The table as a file that opens in Excel, with the amounts next to the counts
  const handleDownload = async () => {
    if (!siteRows.length) return alert('No transaction data for these days.')
    const columns: [string, NumKey][] = [
      ['Card Deposit Count', 'cardDepositCount'],
      ['Card Deposit Amount', 'cardDepositAmount'],
      ['Card Withdrawal Count', 'cardWithdrawalCount'],
      ['Card Withdrawal Amount', 'cardWithdrawalAmount'],
      ['UPI Deposit Count', 'upiDepositCount'],
      ['UPI Deposit Amount', 'upiDepositAmount'],
      ['UPI Withdrawal Count', 'upiWithdrawalCount'],
      ['UPI Withdrawal Amount', 'upiWithdrawalAmount'],
      ['Total Deposit', 'depositAmount'],
      ['Total Withdrawal', 'amount'],
      ['Total TXNs', 'txnCount'],
    ]
    const lines = [
      ['Site ID', 'ATM ID', 'Date', ...columns.map(([label]) => label)],
      ...days.map((day) => {
        const rows = siteRows.filter((r) => r.txnDate === day)
        return [currentSite.siteCode, currentSite.atmId, day, ...columns.map(([, key]) => String(sum(rows, key) ?? ''))]
      }),
    ]
    const csv = lines.map((l) => l.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\r\n')
    try {
      await saveFile(`transactions-${currentSite.siteCode}-${days[0]}-to-${endDay}.csv`, new Blob([`\ufeff${csv}`], { type: 'text/csv' }))
    } catch (err) {
      alert(errMsg(err))
    }
  }

  // One short line while there is nothing to show
  const emptyNote = load.loading ? 'Loading...' : (load.error ?? (inWindow.length ? '' : 'No records yet.'))

  return (
    <div className="space-y-4 pb-6 pt-3 px-3">
      {/* Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#0C3E98] to-[#1453CA] p-4 text-white shadow-md">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBackToMore && (
              <button onClick={onBackToMore} className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <ArrowLeft size={16} />
              </button>
            )}
            <div>
              <h1 className="text-base font-black text-white">Transaction Details</h1>
              <p className="text-[11px] text-blue-100 mt-0.5">View daily and average transaction performance.</p>
            </div>
          </div>
          <Database size={24} className="text-amber-300 shrink-0" />
        </div>

        {/* 3 Main Tabs Matching 7.59.43 AM & 7.59.44 AM */}
        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition-all ${
              tab === 'overview' ? 'bg-white text-[#0B2A6B] shadow-xs' : 'bg-white/15 text-white/90 hover:bg-white/20'
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setTab('sitewise')}
            className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition-all ${
              tab === 'sitewise' ? 'bg-white text-[#0B2A6B] shadow-xs' : 'bg-white/15 text-white/90 hover:bg-white/20'
            }`}
          >
            Site Wise
          </button>
          <button
            type="button"
            onClick={() => setTab('performance')}
            className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition-all ${
              tab === 'performance' ? 'bg-white text-[#0B2A6B] shadow-xs' : 'bg-white/15 text-white/90 hover:bg-white/20'
            }`}
          >
            Performance
          </button>
        </div>
      </div>

      {/* TAB 1: OVERVIEW (Matching 7.59.43 AM Left Screen) */}
      {tab === 'overview' && (
        <div className="space-y-3.5">
          {/* Filter Bar */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="relative flex items-center justify-between rounded-xl border border-slate-200 bg-white p-2">
              <span className="font-bold text-slate-700">
                {monthDay(days[0])} – {monthDay(endDay)}
              </span>
              <Calendar size={13} className="text-blue-600" />
              <input
                type="date"
                aria-label="Last day of the six days"
                max={today}
                value={endDay}
                onChange={(e) => setPickedEnd(e.target.value)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </div>
            <div className="relative">
              <select
                value={allSites ? 'all' : selectedSiteId}
                onChange={(e) => setSelectedSiteId(e.target.value)}
                className="w-full h-8.5 pl-2.5 pr-7 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 appearance-none focus:outline-none focus:ring-1 focus:ring-blue-500 cursor-pointer"
              >
                <option value="all">All Sites ({mySites.length})</option>
                {mySites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.siteCode} ({s.atmId})
                  </option>
                ))}
              </select>
              <ChevronDown size={13} className="absolute right-2 top-2.5 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Key Overview (6 Days) */}
          <div className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xs space-y-3">
            <h3 className="text-xs font-black text-[#0B2A6B] flex items-center gap-1.5">
              <TrendingUp size={15} className="text-blue-600" /> Key Overview (6 Days)
            </h3>

            <div className="grid grid-cols-4 gap-1.5 text-center">
              <div className="rounded-xl bg-slate-50 p-2 border border-slate-100">
                <span className="text-[9px] text-slate-500 font-bold block">Total Sites</span>
                <span className="text-sm font-black text-slate-800">{allSites ? mySites.length : 1}</span>
              </div>
              <div className="rounded-xl bg-blue-50 p-2 border border-blue-100">
                <span className="text-[9px] text-blue-700 font-bold block">Total TXNs</span>
                <span className="text-sm font-black text-blue-700">{num(sum(overview, 'txnCount'))}</span>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2 border border-emerald-100">
                <span className="text-[9px] text-emerald-700 font-bold block">Total Deposit</span>
                <span className="text-xs font-black text-emerald-700 truncate block">{short(sum(overview, 'depositAmount'))}</span>
              </div>
              <div className="rounded-xl bg-rose-50 p-2 border border-rose-100">
                <span className="text-[9px] text-rose-700 font-bold block">Withdrawal</span>
                <span className="text-xs font-black text-rose-700 truncate block">{short(sum(overview, 'amount'))}</span>
              </div>
            </div>
          </div>

          {/* Card Transactions Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <CreditCard size={16} className="text-blue-600" />
                <span className="text-xs font-bold text-slate-800">Card Transactions</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">Count | Amount</span>
            </div>
            <div className="flex items-center justify-between text-xs py-1">
              <span className="flex items-center gap-1 font-semibold text-emerald-700">
                <ArrowUpRight size={13} /> Deposit
              </span>
              <div className="flex gap-4 font-bold text-slate-800">
                <span>{num(sum(overview, 'cardDepositCount'))}</span>
                <span>{rs(sum(overview, 'cardDepositAmount'), ' ')}</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs py-1">
              <span className="flex items-center gap-1 font-semibold text-rose-700">
                <ArrowDownRight size={13} /> Withdrawal
              </span>
              <div className="flex gap-4 font-bold text-slate-800">
                <span>{num(sum(overview, 'cardWithdrawalCount'))}</span>
                <span>{rs(sum(overview, 'cardWithdrawalAmount'), ' ')}</span>
              </div>
            </div>
          </div>

          {/* UPI Transactions Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between border-b pb-2">
              <div className="flex items-center gap-2">
                <QrCode size={16} className="text-emerald-600" />
                <span className="text-xs font-bold text-slate-800">UPI Transactions</span>
              </div>
              <span className="text-[10px] text-slate-400 font-mono">Count | Amount</span>
            </div>
            <div className="flex items-center justify-between text-xs py-1">
              <span className="flex items-center gap-1 font-semibold text-emerald-700">
                <ArrowUpRight size={13} /> Deposit
              </span>
              <div className="flex gap-4 font-bold text-slate-800">
                <span>{num(sum(overview, 'upiDepositCount'))}</span>
                <span>{rs(sum(overview, 'upiDepositAmount'), ' ')}</span>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs py-1">
              <span className="flex items-center gap-1 font-semibold text-rose-700">
                <ArrowDownRight size={13} /> Withdrawal
              </span>
              <div className="flex gap-4 font-bold text-slate-800">
                <span>{num(sum(overview, 'upiWithdrawalCount'))}</span>
                <span>{rs(sum(overview, 'upiWithdrawalAmount'), ' ')}</span>
              </div>
            </div>
          </div>

          {/* Daily Trend Grouped Bar Chart */}
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">Daily Trend (Last 6 Days)</span>
              <div className="flex items-center gap-3 text-[10px] font-bold">
                <span className="flex items-center gap-1 text-[#0C3E98]">
                  <span className="h-2 w-2 rounded-xs bg-[#0C3E98]" /> Deposit
                </span>
                <span className="flex items-center gap-1 text-sky-400">
                  <span className="h-2 w-2 rounded-xs bg-sky-400" /> Withdrawal
                </span>
              </div>
            </div>

            {/* Visual Bar Chart */}
            <div className="flex h-36 items-end justify-between gap-2 pt-4 border-b border-slate-100">
              {trend.map((item) => (
                <div key={item.date} className="flex-1 flex flex-col items-center gap-1">
                  <div className="flex items-end gap-1 h-28 w-full justify-center">
                    <div
                      style={{ height: `${barHeight(item.dep)}%` }}
                      className="w-2.5 rounded-t-xs bg-[#0C3E98]"
                      title={`Deposit: ${short(item.dep)}`}
                    />
                    <div
                      style={{ height: `${barHeight(item.with)}%` }}
                      className="w-2.5 rounded-t-xs bg-sky-400"
                      title={`Withdrawal: ${short(item.with)}`}
                    />
                  </div>
                  <span className="text-[9px] font-bold text-slate-500 whitespace-nowrap">{item.date}</span>
                </div>
              ))}
            </div>
            {emptyNote && <p className="text-center text-[11px] text-slate-400">{emptyNote}</p>}
          </div>
        </div>
      )}

      {/* TAB 2: SITE WISE (Matching 7.59.43 AM Right Screen with Multi-Site Dropdown) */}
      {tab === 'sitewise' && (
        <div className="space-y-3.5">
          {/* Site Selector Header & Multi-Site Dropdown */}
          <div className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xs space-y-3">
            {/* Multi-Site Dropdown */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                  <Building2 size={13} className="text-blue-600" />
                  <span>Choose Multi-Site</span>
                  <span className="text-red-500">*</span>
                </label>
                <span className="text-[10px] text-blue-600 font-extrabold bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100">
                  {mySites.length} Sites Linked
                </span>
              </div>
              <div className="relative">
                <select
                  value={currentSite.id}
                  onChange={(e) => setSelectedSiteId(e.target.value)}
                  className="w-full h-10 pl-9 pr-9 rounded-xl border border-slate-300 bg-slate-50/70 text-xs font-bold text-[#0B2A6B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 appearance-none shadow-2xs cursor-pointer"
                >
                  {mySites.map((site) => (
                    <option key={site.id} value={site.id}>
                      {site.siteCode} – {site.name} ({site.atmId})
                    </option>
                  ))}
                </select>
                <Building2 size={15} className="absolute left-3 top-2.5 text-blue-600 pointer-events-none" />
                <ChevronDown size={15} className="absolute right-3 top-2.5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Selected Site Details */}
            <div className="flex items-center justify-between border-t border-b py-2.5 border-slate-100">
              <div>
                <h3 className="text-xs font-black text-[#0B2A6B]">
                  {currentSite.siteCode} – {currentSite.name}
                </h3>
                <p className="text-[10px] text-slate-500 font-medium">
                  FR: {currentSite.frName} • ATM: {currentSite.atmId}
                </p>
                <p className="text-[10px] text-slate-400 font-medium">{currentSite.location}</p>
              </div>
              <span
                className={`rounded-full text-[10px] font-extrabold px-2.5 py-0.5 ${
                  currentSite.status === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                }`}
              >
                {currentSite.status}
              </span>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="rounded-xl bg-blue-50 p-2">
                <span className="text-[9px] font-bold text-slate-500 block">Total TXNs</span>
                <span className="text-sm font-black text-blue-700">{num(sum(siteRows, 'txnCount'))}</span>
              </div>
              <div className="rounded-xl bg-emerald-50 p-2">
                <span className="text-[9px] font-bold text-slate-500 block">Deposit</span>
                <span className="text-xs font-black text-emerald-700">{rs(sum(siteRows, 'depositAmount'))}</span>
              </div>
              <div className="rounded-xl bg-rose-50 p-2">
                <span className="text-[9px] font-bold text-slate-500 block">Withdrawal</span>
                <span className="text-xs font-black text-rose-700">{rs(sum(siteRows, 'amount'))}</span>
              </div>
            </div>
          </div>

          {/* Transaction Data – Last 6 Days Table */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
            <div className="flex items-center justify-between bg-gradient-to-r from-[#0C3E98] to-[#1453CA] px-3.5 py-2 text-white">
              <span className="text-xs font-bold">Transaction Data – Last 6 Days ({currentSite.siteCode})</span>
              <button onClick={() => void handleDownload()} className="text-white hover:text-blue-100">
                <Download size={15} />
              </button>
            </div>

            <div className="overflow-x-auto scroll-thin">
              <table className="w-full text-center text-[10.5px]">
                <thead className="bg-slate-100 text-slate-700 font-bold">
                  <tr>
                    <th className="py-2 px-2 text-left">Date</th>
                    <th className="py-2 px-2">Card (C/₹)</th>
                    <th className="py-2 px-2">UPI (C/₹)</th>
                    <th className="py-2 px-2">Total TXNs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {siteTxnData.map((row) => (
                    <tr key={row.day} className="hover:bg-slate-50">
                      <td className="py-2 px-2 text-left font-bold text-slate-800">{row.date}</td>
                      <td className="py-2 px-2 font-mono text-slate-700">
                        {row.cardDepositCount}/{row.cardWithdrawalCount}
                      </td>
                      <td className="py-2 px-2 font-mono text-slate-700">
                        {row.upiDepositCount}/{row.upiWithdrawalCount}
                      </td>
                      <td className="py-2 px-2 font-black text-blue-700">{row.txns}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SITE PERFORMANCE (Matching 7.59.44 AM Screen) */}
      {tab === 'performance' && (
        <div className="space-y-3.5">
          {mySites.length === 0 && <p className="py-3 text-center text-[11px] text-slate-400">No records yet.</p>}
          {/* One card per site */}
          {performance.map((site) => (
            <div key={site.id} className="rounded-2xl border border-blue-200 bg-white p-3.5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b pb-2">
                <div>
                  <h4 className="text-xs font-black text-[#0B2A6B]">
                    {site.atmId} • {site.frName}
                  </h4>
                  <p className="text-[10px] text-slate-400">Site : {site.siteCode}</p>
                </div>
                <button
                  onClick={() => {
                    setSelectedSiteId(site.id)
                    setTab('sitewise')
                  }}
                  className="text-[10px] font-bold text-blue-600 hover:underline"
                >
                  View Details &gt;
                </button>
              </div>

              {/* 4 Metric Pills */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-blue-50/70 p-2 border border-blue-100">
                  <span className="text-[9.5px] text-slate-500 font-semibold block">Monthly Avg. TXNs</span>
                  <span className="text-base font-black text-blue-700">{num(site.monthlyTxns)}</span>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-2 border border-emerald-100">
                  <span className="text-[9.5px] text-slate-500 font-semibold block">Monthly Avg. Withdrawal</span>
                  <span className="text-sm font-black text-emerald-700">{rs(site.monthlyAmount, ' ')}</span>
                </div>
                <div className="rounded-xl bg-blue-50/70 p-2 border border-blue-100">
                  <span className="text-[9.5px] text-slate-500 font-semibold block">Daily Avg. TXNs</span>
                  <span className="text-base font-black text-blue-700">{num(site.dailyTxns)}</span>
                </div>
                <div className="rounded-xl bg-emerald-50/70 p-2 border border-emerald-100">
                  <span className="text-[9.5px] text-slate-500 font-semibold block">Daily Avg. Withdrawal</span>
                  <span className="text-sm font-black text-emerald-700">{rs(site.dailyAmount, ' ')}</span>
                </div>
              </div>

              {/* Performance Mini Bar Table */}
              <div className="rounded-xl bg-slate-50 p-2 border border-slate-100 text-[10.5px]">
                <span className="font-bold text-slate-700 block mb-1">Last 06 Days TXN Performance</span>
                <div className="flex justify-between items-end h-16 pt-2">
                  {site.bars.map((d) => (
                    <div key={d.date} className="flex flex-col items-center gap-0.5">
                      <span className="text-[8.5px] font-bold text-blue-700">{num(d.txns)}</span>
                      <div style={{ height: `${((d.txns ?? 0) / site.max) * 40}px` }} className="w-4 rounded-t-sm bg-blue-600" />
                      <span className="text-[8px] text-slate-400">{d.date.split(' ')[0]}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
