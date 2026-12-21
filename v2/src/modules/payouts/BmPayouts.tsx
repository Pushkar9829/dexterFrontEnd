// /finance/payouts/business/payouts: BM site-wise payout capture list. Same as the current screen: search (ATM, site,
// reference, MF, Super MF), FY / month / MF / rent-at-source filters, columns incl. rent-at-source badge and source
// document, totals of the filtered rows, CSV, "Capture payout", edit per row; the rent-at-source note.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { FY_OPTIONS, fromPaise, monthLabel, sumP, useBusiness, useFinanceRules, type BmPayout } from '@/data/payout'
import { Badge, Button, Card, EmptyState, LinkButton, Pagination, SearchInput, Select } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { BmFrame } from './bm'
import { dateOnly, inr, useFirstLoad, type SelectEvent, FILTER_ROW, NoteLine } from './shared'

export default function BmPayouts() {
  const b = useBusiness()
  const rules = useFinanceRules()
  const navigate = useNavigate()
  const loading = useFirstLoad()
  const [q, setQ] = useState('')
  const [fy, setFy] = useState('')
  const [month, setMonth] = useState('')
  const [mf, setMf] = useState('')
  const [rent, setRent] = useState('')
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const siteOf = useMemo(() => new Map(b.bmSites.map((s) => [s.atmId, s])), [b.bmSites])
  const catName = useMemo(() => new Map(b.bmCategories.map((c) => [c.code, c.name])), [b.bmCategories])
  const months = useMemo(() => [...new Set(b.bmPayouts.map((p) => p.month))].sort().reverse(), [b.bmPayouts])
  const mfs = useMemo(() => [...new Set(b.bmSites.map((s) => s.mf))].sort(), [b.bmSites])

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return b.bmPayouts
      .filter((p) => {
        const site = siteOf.get(p.atmId)
        return (
          (!fy || p.fy === fy) &&
          (!month || p.month === month) &&
          (!mf || site?.mf === mf) &&
          (!rent || (rent === 'yes' ? p.rentDeductedAtSource > 0 : p.rentDeductedAtSource === 0)) &&
          (!s || `${p.atmId} ${site?.siteId ?? ''} ${p.reference} ${site?.mf ?? ''} ${site?.superMf ?? ''}`.toLowerCase().includes(s))
        )
      })
      .sort((x, y) => y.month.localeCompare(x.month) || x.atmId.localeCompare(y.atmId))
  }, [b.bmPayouts, siteOf, q, fy, month, mf, rent])
  const tot = useMemo(() => ({ gross: sumP(rows.map((r) => r.gross)), rent: sumP(rows.map((r) => r.rentDeductedAtSource)), other: sumP(rows.map((r) => r.otherSourceDeductions)), recv: sumP(rows.map((r) => r.received)) }), [rows])
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(q || fy || month || mf || rent)
  const reset = (fn: () => void) => { fn(); setPage(1) }

  const download = () =>
    downloadCsv(
      'bm_site_wise_payout',
      ['FY', 'Month', 'Super MF', 'MF', 'ATM ID', 'Site ID', 'Category', 'Gross (₹)', 'Rent at Source (₹)', 'Other Deductions (₹)', 'Received (₹)', 'Reference', 'Date', 'Document'],
      rows.map((r) => {
        const s = siteOf.get(r.atmId)
        return [r.fy, r.month, s?.superMf ?? '', s?.mf ?? '', r.atmId, s?.siteId ?? '', catName.get(s?.category ?? '') ?? '', String(fromPaise(r.gross)), String(fromPaise(r.rentDeductedAtSource)), String(fromPaise(r.otherSourceDeductions)), String(fromPaise(r.received)), r.reference, r.date, r.document ?? '']
      }),
    )
  const th = 'sticky top-0 z-10 border-b border-brand-100 bg-brand-50 px-3 py-2 text-caption font-semibold whitespace-nowrap text-brand-800'

  return (
    <BmFrame
      current="payouts"
      fill
      title="Site-wise payout"
      meta={<Badge>{b.bmPayouts.length} payouts</Badge>}
      sub="Business Model payout capture: gross business payout, source-level deductions and the actual amount received per BM site."
      actions={<LinkButton to="/finance/payouts/business/payouts/new" size="sm" icon="plus">Capture payout</LinkButton>}
    >
      <NoteLine
        className=""
        tone={rules.rentAlreadyDeducted === null ? 'warning' : 'info'}
        text={`When the payout statement already deducts rent, record it here as “Rent deducted at source”. The BM P&L then does not deduct rent again from the site's expenses.${rules.rentAlreadyDeducted === null ? ' (Finance rule §21-07 “Rent already deducted from received payout?” is still pending — capture per statement.)' : ''}`}
      />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <div className={FILTER_ROW}>
          <SearchInput className="!min-w-44 !flex-[1.6]" value={q} onChange={(v: string) => reset(() => setQ(v))} placeholder="ATM, site, reference, MF…" aria-label="Search payouts" />
          <Select value={fy} onChange={(e: SelectEvent) => reset(() => setFy(e.target.value))} aria-label="FY">
            <option value="">Any FY</option>
            {FY_OPTIONS.map((x) => <option key={x} value={x}>{x}</option>)}
          </Select>
          <Select value={month} onChange={(e: SelectEvent) => reset(() => setMonth(e.target.value))} aria-label="Month">
            <option value="">Any month</option>
            {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </Select>
          <Select value={mf} onChange={(e: SelectEvent) => reset(() => setMf(e.target.value))} aria-label="Master franchise">
            <option value="">Any master franchise</option>
            {mfs.map((m) => <option key={m} value={m}>{m}</option>)}
          </Select>
          <Select value={rent} onChange={(e: SelectEvent) => reset(() => setRent(e.target.value))} aria-label="Rent at source">
            <option value="">Rent at source: any</option>
            <option value="yes">Deducted at source</option>
            <option value="no">Not deducted</option>
          </Select>
          {filtered ? <Button className="!min-w-0 !flex-none" variant="ghost" size="sm" icon="x" onClick={() => reset(() => { setQ(''); setFy(''); setMonth(''); setMf(''); setRent('') })}>Clear</Button> : null}
          <Button className="!min-w-0 !flex-none" variant="secondary" size="sm" icon="download" onClick={download} disabled={!rows.length}>Export CSV</Button>
        </div>
        {loading && !b.bmPayouts.length ? (
          <EmptyState icon="refresh" title="Loading site payouts…" />
        ) : !rows.length ? (
          <EmptyState
            icon={filtered ? 'search' : 'banknote'}
            title={filtered ? 'No payouts match' : 'No BM payouts captured yet'}
            action={!filtered ? <LinkButton to="/finance/payouts/business/payouts/new" size="sm" icon="plus">Capture payout</LinkButton> : null}
          />
        ) : (
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <table className="w-full min-w-[1500px] border-separate border-spacing-0 text-left text-body">
              <thead>
                <tr>
                  {['FY', 'Month', 'Super MF', 'Master franchise', 'ATM / site', 'Category'].map((h) => <th key={h} className={th}>{h}</th>)}
                  {['Gross payout', 'Rent at source', 'Other deductions', 'Actual received'].map((h) => <th key={h} className={`${th} text-right`}>{h}</th>)}
                  {['Reference', 'Payout date', 'Source doc', ''].map((h) => <th key={h || 'act'} className={th}>{h}</th>)}
                </tr>
              </thead>
              <tbody className="[&>tr>td]:border-b [&>tr>td]:border-line">
                {pageRows.map((r: BmPayout) => {
                  const s = siteOf.get(r.atmId)
                  return (
                    <tr key={r.id} className="cursor-pointer hover:bg-brand-50/50" onClick={() => navigate(`/finance/payouts/business/payouts/${r.id}`)}>
                      <td className="px-3 py-2 whitespace-nowrap">{r.fy}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{monthLabel(r.month)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{s?.superMf ?? '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{s?.mf ?? '—'}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className="block font-medium text-ink">{r.atmId}</span>
                        <span className="block text-caption text-muted">{s?.siteId ?? '—'}</span>
                      </td>
                      <td className="px-3 py-2">{catName.get(s?.category ?? '') ?? '—'}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{inr(r.gross)}</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                        {r.rentDeductedAtSource > 0 ? (
                          <span className="flex flex-col items-end gap-1">
                            {inr(r.rentDeductedAtSource)}
                            <Badge tone="warning">Rent deducted at source</Badge>
                          </span>
                        ) : inr(0)}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{inr(r.otherSourceDeductions)}</td>
                      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums">{inr(r.received)}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.reference}</td>
                      <td className="px-3 py-2 whitespace-nowrap">{dateOnly(r.date)}</td>
                      <td className="px-3 py-2">{r.document ? <span className="inline-flex max-w-48 items-center gap-1 text-brand-700" title={r.document}><Icon name="file" size={12} /><span className="truncate">{r.document}</span></span> : '—'}</td>
                      <td className="px-3 py-2"><LinkButton to={`/finance/payouts/business/payouts/${r.id}`} variant="edit-outline" size="sm" icon="edit" aria-label={`Edit ${r.id}`} title="Edit">Edit</LinkButton></td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="sticky bottom-0 bg-sunken font-semibold whitespace-nowrap">
                  <td className="px-3 py-2" colSpan={6}>Total ({rows.length})</td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(tot.gross)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(tot.rent)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(tot.other)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{inr(tot.recv)}</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {rows.length ? <Pagination page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={(n: number) => { setLimit(n); setPage(1) }} /> : null}
      </Card>
    </BmFrame>
  )
}
