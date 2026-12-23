// /finance/business-model/payouts: BM site-wise payout capture list. Same as the current screen: search (ATM, site,
// reference, MF, Super MF), FY / month / MF / rent-at-source filters, columns incl. rent-at-source badge and source
// document, totals of the filtered rows, CSV, "Capture payout", edit per row; the rent-at-source note.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { FY_OPTIONS, fromPaise, monthLabel, sumP, useBusiness, useFinanceRules, type BmPayout } from '@/data/payout'
import { Badge, Button, Card, EmptyState, LinkButton, Pagination, Select } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { BmFrame } from './bm'
import { dateOnly, inr, useFirstLoad, type SelectEvent, NoteLine } from './shared'
import { Table } from '@/ds/Table'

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
  const tot = useMemo(
    () => ({
      gross: sumP(rows.map((r) => r.gross)),
      rent: sumP(rows.map((r) => r.rentDeductedAtSource)),
      other: sumP(rows.map((r) => r.otherSourceDeductions)),
      recv: sumP(rows.map((r) => r.received)),
    }),
    [rows],
  )
  const pageRows = rows.slice((page - 1) * limit, page * limit)
  const filtered = Boolean(q || fy || month || mf || rent)
  const reset = (fn: () => void) => {
    fn()
    setPage(1)
  }

  const download = () =>
    downloadCsv(
      'bm_site_wise_payout',
      [
        'FY',
        'Month',
        'Super MF',
        'MF',
        'ATM ID',
        'Site ID',
        'Category',
        'Gross (₹)',
        'Rent at Source (₹)',
        'Other Deductions (₹)',
        'Received (₹)',
        'Reference',
        'Date',
        'Document',
      ],
      rows.map((r) => {
        const s = siteOf.get(r.atmId)
        return [
          r.fy,
          r.month,
          s?.superMf ?? '',
          s?.mf ?? '',
          r.atmId,
          s?.siteId ?? '',
          catName.get(s?.category ?? '') ?? '',
          String(fromPaise(r.gross)),
          String(fromPaise(r.rentDeductedAtSource)),
          String(fromPaise(r.otherSourceDeductions)),
          String(fromPaise(r.received)),
          r.reference,
          r.date,
          r.document ?? '',
        ]
      }),
    )

  return (
    <BmFrame
      current="payouts"
      fill
      title="Site-wise payout"
      meta={<Badge>{b.bmPayouts.length} payouts</Badge>}
      sub="Business Model payout capture: gross business payout, source-level deductions and the actual amount received per BM site."
      actions={
        <LinkButton to="/finance/business-model/payouts/new" size="sm" icon="plus">
          Capture payout
        </LinkButton>
      }
    >
      <NoteLine
        className=""
        tone={rules.rentAlreadyDeducted === null ? 'warning' : 'info'}
        text={`When the payout statement already deducts rent, record it here as “Rent deducted at source”. The BM P&L then does not deduct rent again from the site's expenses.${rules.rentAlreadyDeducted === null ? ' (Finance rule “Rent already deducted from received payout?” is still pending — capture per statement.)' : ''}`}
      />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={rows.length}
          of={b.bmPayouts.length}
          noun={['payout', 'payouts']}
          view={
            <Select value={month} onChange={(e: SelectEvent) => reset(() => setMonth(e.target.value))} aria-label="Month">
              <option value="">Any month</option>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                </option>
              ))}
            </Select>
          }
          search={{
            value: q,
            onChange: (v: string) => reset(() => setQ(v)),
            placeholder: 'Search ATM, site, reference, MF',
            label: 'Search payouts',
          }}
        >
          <FiltersButton
            count={[fy, mf, rent].filter(Boolean).length}
            onReset={() =>
              reset(() => {
                setFy('')
                setMf('')
                setRent('')
              })
            }
          >
            <FilterField label="Financial year">
              <Select value={fy} onChange={(e: SelectEvent) => reset(() => setFy(e.target.value))} aria-label="FY">
                <option value="">Any FY</option>
                {FY_OPTIONS.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Master franchise">
              <Select value={mf} onChange={(e: SelectEvent) => reset(() => setMf(e.target.value))} aria-label="Master franchise">
                <option value="">Any master franchise</option>
                {mfs.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </Select>
            </FilterField>
            <FilterField label="Rent at source">
              <Select value={rent} onChange={(e: SelectEvent) => reset(() => setRent(e.target.value))} aria-label="Rent at source">
                <option value="">Rent at source: any</option>
                <option value="yes">Deducted at source</option>
                <option value="no">Not deducted</option>
              </Select>
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={download} disabled={!rows.length}>
            Export CSV
          </Button>
        </ListBar>
        {loading && !b.bmPayouts.length ? (
          <EmptyState icon="refresh" title="Loading site payouts…" />
        ) : !rows.length ? (
          <EmptyState
            icon={filtered ? 'search' : 'banknote'}
            title={filtered ? 'No payouts match' : 'No BM payouts captured yet'}
            action={
              !filtered ? (
                <LinkButton to="/finance/business-model/payouts/new" size="sm" icon="plus">
                  Capture payout
                </LinkButton>
              ) : null
            }
          />
        ) : (
          <div className="scrollbar-thin min-h-0 flex-1 overflow-auto">
            <Table minWidth={1500}>
              <thead className="sticky top-0 z-10">
                <tr>
                  {['FY', 'Month', 'Super MF', 'Master franchise', 'ATM / site', 'Category'].map((h) => (
                    <th key={h} className={h === 'ATM / site' ? 'pin-cell' : undefined}>
                      {h}
                    </th>
                  ))}
                  {['Gross payout', 'Rent at source', 'Other deductions', 'Actual received'].map((h) => (
                    <th key={h} className="text-right">
                      {h}
                    </th>
                  ))}
                  {['Reference', 'Payout date', 'Source doc', ''].map((h) => (
                    <th key={h || 'act'}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r: BmPayout) => {
                  const s = siteOf.get(r.atmId)
                  return (
                    <tr
                      key={r.id}
                      className="cursor-pointer hover:bg-brand-50/50"
                      onClick={() => navigate(`/finance/business-model/payouts/${r.id}`)}
                    >
                      <td className="whitespace-nowrap">{r.fy}</td>
                      <td className="whitespace-nowrap">{monthLabel(r.month)}</td>
                      <td className="whitespace-nowrap">{s?.superMf ?? '—'}</td>
                      <td className="whitespace-nowrap">{s?.mf ?? '—'}</td>
                      <td className="pin-cell whitespace-nowrap">
                        <span className="block font-medium text-ink">{r.atmId}</span>
                        <span className="block text-caption text-muted">{s?.siteId ?? '—'}</span>
                      </td>
                      <td>{catName.get(s?.category ?? '') ?? '—'}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">{inr(r.gross)}</td>
                      <td className="text-right whitespace-nowrap tabular-nums">
                        {r.rentDeductedAtSource > 0 ? (
                          <span className="flex flex-col items-end gap-1">
                            {inr(r.rentDeductedAtSource)}
                            <Badge tone="warning">Rent deducted at source</Badge>
                          </span>
                        ) : (
                          inr(0)
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap tabular-nums">{inr(r.otherSourceDeductions)}</td>
                      <td className="text-right font-semibold whitespace-nowrap tabular-nums">{inr(r.received)}</td>
                      <td className="whitespace-nowrap">{r.reference}</td>
                      <td className="whitespace-nowrap">{dateOnly(r.date)}</td>
                      <td>
                        {r.document ? (
                          <span className="inline-flex max-w-48 items-center gap-1 text-brand-700" title={r.document}>
                            <Icon name="file" size={12} />
                            <span className="truncate">{r.document}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <LinkButton
                          to={`/finance/business-model/payouts/${r.id}`}
                          variant="edit-outline"
                          size="sm"
                          icon="edit"
                          aria-label={`Edit ${r.id}`}
                          title="Edit"
                        >
                          Edit
                        </LinkButton>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr className="sticky bottom-0 bg-sunken font-semibold whitespace-nowrap">
                  <td className="px-3 py-2" colSpan={6}>
                    Total ({rows.length})
                  </td>
                  <td className="text-right tabular-nums">{inr(tot.gross)}</td>
                  <td className="text-right tabular-nums">{inr(tot.rent)}</td>
                  <td className="text-right tabular-nums">{inr(tot.other)}</td>
                  <td className="text-right tabular-nums">{inr(tot.recv)}</td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            </Table>
          </div>
        )}
        {rows.length ? (
          <Pagination
            page={page}
            limit={limit}
            total={rows.length}
            onPage={setPage}
            onLimit={(n: number) => {
              setLimit(n)
              setPage(1)
            }}
          />
        ) : null}
      </Card>
    </BmFrame>
  )
}
