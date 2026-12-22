// MIS & Reports › CBR database (/reports/cbr-database), client UAT 15.12.2026: the stored CBR entries as a view-only
// database in the client's Excel format. One row per ATM per CBR entry per denomination (2000, 500, 200, 100), then
// a TOTAL row per entry. Counts are note counts; Amount = count × denomination; TOTAL sums counts and amounts. The
// entry-level fields (Remark, Issued Indent, Withdrawal Indent, Loaded Amount, Cash in Hand) sit on the TOTAL row.
// Source: the CBR master (GET /cbr/records) and the per-denomination "Cash & Transaction Details" grid stored on the
// same records (cash/extras.ts). Deposit is not captured by the CBR form, so it stays blank. No add / edit / delete:
// View opens the record read-only (report mode); the table downloads as CSV (opens in Excel).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { cbrMaster, type CashRecord } from '@/data/cbr'
import { Alert, Badge, Button, Card, EmptyState, ErrorState, Field, Input, Loading, PageHeader, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { CASH_TYPES, rowTotal, useCashExtrasState, type CashDetails, type CashExtras } from '@/modules/operations/cash/extras'
import { statusLabel } from '@/modules/operations/shared'
import { DownloadMenu, REPORTS_CRUMB, onSelect } from './shared'
import { fmtSheetDay } from '@/lib/format'

/** Client's denomination order. */
const DENOS = [2000, 500, 200, 100] as const
/** [grid row key, count header, amount header] in the client's column order (null key = not captured). */
const QTY: [string | null, string, string][] = [
  ['opening', 'Opening', 'OpeningAmount'],
  ['dispensed', 'Dispense', 'DispenseAmount'],
  ['purge', 'Cash in Purge Bin', 'Cash in Purge Bin Amount'],
  ['cassettes', 'Cash in Cassettes', 'Cash in Cassettes Amount'],
  ['overage', 'Overage', 'OverageAmount'],
  ['shortage', 'Shortage', 'ShortageAmount'],
  ['physical', 'Physical Cash Before Replenishment', 'Physical Cash Before Replenishment Amount'],
  [null, 'Deposit', 'DepositAmount'],
  ['replenishment', 'Loading', 'LoadingAmount'],
  ['closing', 'ClosingBalance', 'ClosingBalanceAmount'],
  ['switch', 'Switch Counter', 'Switch Counter Amount'],
]
const TAIL = ['Remark', 'Issued Indent', 'Withdrawal Indent', 'Loaded Amount (₹)', 'Cash in Hand (₹)'] as const
const HEADERS = ['S.N.', 'ATMId', 'CBR / EOD Date Time', 'Demonination', ...QTY.flatMap(([, c, a]) => [c, a]), ...TAIL]

type Num = number | null
type Row = { sn: number; rec: CashRecord; isTotal: boolean; deno: number | null; qty: [Num, Num][]; tail: string[] }

const STATUS_OPTS: [string, string, (r: CashRecord) => boolean][] = [
  ['', 'Submitted entries (no drafts / rejected)', (r) => r.status !== 'Draft' && r.status !== 'Rejected'],
  ['locked', 'Approved and locked', (r) => r.locked],
  ['pending', 'Pending verification / approval', (r) => r.status === 'Pending Verification' || r.status === 'Pending Approval'],
  ['returned', 'Returned for correction', (r) => r.status === 'Returned for Correction'],
  ['all', 'All entries', () => true],
]
const FILTERS = ['from', 'to', 'atm', 'fr', 'st'] as const
type Draft = Record<(typeof FILTERS)[number], string>
const EMPTY: Draft = { from: '', to: '', atm: '', fr: '', st: '' }

const dmy = (iso: string) => fmtSheetDay(iso, '')
const fmt = (n: Num) => (n == null ? '-' : n.toLocaleString('en-IN'))
const csv = (n: Num) => (n == null ? '' : String(n))
const colOf = (deno: number) => CASH_TYPES.findIndex((t) => t.value === deno)

/** Denomination rows + TOTAL row of one CBR entry. */
function entryRows(rec: CashRecord, x: CashExtras | undefined, start: number): Row[] {
  const d: CashDetails | undefined = x?.cashDetails
  const count = (key: string | null, deno: number): Num => {
    if (!key) return null
    const v = d?.[key]?.[colOf(deno)]
    return v == null ? null : v
  }
  const out: Row[] = DENOS.map((deno, i) => ({
    sn: start + i,
    rec,
    isTotal: false,
    deno,
    qty: QTY.map(([key]) => {
      const c = count(key, deno)
      return [c, c == null ? null : c * deno] as [Num, Num]
    }),
    tail: ['', '', '', '', ''],
  }))
  const sum = (j: 0 | 1, q: number) => {
    const xs = out.map((r) => r.qty[q][j]).filter((v): v is number => v != null)
    return xs.length ? xs.reduce((s, v) => s + v, 0) : null
  }
  const cashInHand = d?.physical?.some((n) => n != null) ? rowTotal(d, 'physical') : null
  out.push({
    sn: start + DENOS.length,
    rec,
    isTotal: true,
    deno: null,
    qty: QTY.map((_, q) => [sum(0, q), sum(1, q)] as [Num, Num]),
    tail: [
      rec.remarks ?? '',
      rec.dailyIndent ? String(rec.dailyIndent) : '',
      x?.withdrawalIndent ?? '',
      rec.amount ? String(rec.amount) : '',
      cashInHand == null ? '' : String(cashInHand),
    ],
  })
  return out
}

export default function CbrDatabase() {
  const allowRep = useCanIn('Reports')
  const navigate = useNavigate()
  const toast = useToast()
  const list = cbrMaster.store.use()
  const load = cbrMaster.loader.use()
  const xs = useCashExtrasState('CBR')
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(50)
  const applied: Draft = { ...EMPTY, ...values }
  const [draft, setDraft] = useState<Draft>(applied)
  const [seen, setSeen] = useState(applied)
  if (FILTERS.some((k) => applied[k] !== seen[k])) {
    setSeen(applied)
    setDraft(applied)
  }
  const set = (k: keyof Draft) => onSelect((v) => setDraft((p) => ({ ...p, [k]: v })))

  const opts = useMemo(
    () => ({
      atms: [...new Set(list.map((r) => r.atmId).filter(Boolean))].sort(),
      firms: [...new Map(list.map((r) => [r.frId, r.franchiseName])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    }),
    [list],
  )
  const status = STATUS_OPTS.find(([v]) => v === values.st) ?? STATUS_OPTS[0]
  const entries = useMemo(
    () =>
      list
        .filter(status[2])
        .filter((r) => (!values.from || r.date >= values.from) && (!values.to || r.date <= values.to))
        .filter((r) => !values.atm || r.atmId === values.atm)
        .filter((r) => !values.fr || r.frId === values.fr)
        .sort(
          (a, b) =>
            a.atmId.localeCompare(b.atmId) ||
            a.date.localeCompare(b.date) ||
            (xs.extras[a.id]?.eodTime ?? '').localeCompare(xs.extras[b.id]?.eodTime ?? '') ||
            a.id.localeCompare(b.id),
        ),
    [list, status, values.from, values.to, values.atm, values.fr, xs.extras],
  )
  const rows = useMemo(() => {
    const out: Row[] = []
    for (const rec of entries) out.push(...entryRows(rec, xs.extras[rec.id], out.length + 1))
    return out
  }, [entries, xs.extras])
  const visible = rows.slice((page - 1) * limit, page * limit)
  const filtered = FILTERS.some((k) => values[k])

  const search = () => {
    if (draft.from && draft.to && draft.from > draft.to) {
      toast.error('From date must be on or before To date.')
      return
    }
    update({ ...draft })
  }
  const reset = () => {
    setDraft(EMPTY)
    update({ ...EMPTY })
  }
  const dateTime = (r: Row) => `${dmy(r.rec.date)}${xs.extras[r.rec.id]?.eodTime ? ` ${xs.extras[r.rec.id]?.eodTime}` : ''}`
  const exportFile = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      `cbr-database-${values.from || 'all'}-${values.to || 'all'}`,
      HEADERS,
      rows.map((r) => [
        String(r.sn),
        r.rec.atmId,
        r.isTotal ? 'TOTAL' : dateTime(r),
        r.isTotal ? '' : String(r.deno),
        ...r.qty.flatMap(([c, a]) => [csv(c), csv(a)]),
        ...r.tail,
      ]),
    )
    toast.success(`CBR database downloaded (${entries.length} entries, ${rows.length} rows)`)
  }

  const th = 'border-r border-b border-line bg-brand-50 px-3 py-2 text-center text-caption font-semibold whitespace-nowrap text-brand-700'
  const td = 'border-r border-b border-line px-3 py-1.5 whitespace-nowrap tabular-nums'
  const busy = (load.loading && !list.length) || (!xs.loaded && !xs.error)

  return (
    <div className="pb-6">
      <PageHeader
        title="CBR database"
        breadcrumbs={[REPORTS_CRUMB, { label: 'CBR database' }]}
        meta={<Badge>View only</Badge>}
        actions={
          allowRep('Export') && rows.length ? (
            <DownloadMenu
              items={[
                { label: 'Download Excel (CSV)', icon: 'file', onClick: exportFile },
                { label: 'Download CSV', icon: 'fileText', onClick: exportFile },
              ]}
            />
          ) : null
        }
      />

      <Card className="mb-3 p-4">
        <div className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Field label="From date">
            <Input type="date" value={draft.from} max={draft.to || undefined} onChange={set('from')} aria-label="From date" />
          </Field>
          <Field label="To date">
            <Input type="date" value={draft.to} min={draft.from || undefined} onChange={set('to')} aria-label="To date" />
          </Field>
          <Field label="ATM ID">
            <Select value={draft.atm} onChange={set('atm')} aria-label="ATM ID">
              <option value="">All ATMs</option>
              {opts.atms.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </Select>
          </Field>
          <Field label="Franchise">
            <Select value={draft.fr} onChange={set('fr')} aria-label="Franchise">
              <option value="">All franchises</option>
              {opts.firms.map(([id, name]) => (
                <option key={id} value={id}>
                  {name === id ? id : `${name} (${id})`}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Entries">
            <Select value={draft.st} onChange={set('st')} aria-label="Entries">
              {STATUS_OPTS.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-center gap-2">
            <Button className="flex-1" size="sm" icon="search" onClick={search}>
              Search
            </Button>
            <Button className="flex-1" size="sm" variant="edit-outline" icon="refresh" onClick={reset}>
              Reset
            </Button>
          </div>
        </div>
      </Card>

      {xs.error ? (
        <Alert tone="warning" className="mb-3">
          Could not load the denomination details of the CBR entries ({xs.error}). Counts show as “-”.
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
          <h2 className="text-body font-semibold text-ink">CBR database{values.atm ? ` – ATM ${values.atm}` : ''}</h2>
          <span className="text-label text-muted">
            Entries: <b className="tabular-nums text-ink">{entries.length}</b> · Rows:{' '}
            <b className="tabular-nums text-ink">{rows.length}</b>
          </span>
        </div>
        {load.error && !list.length ? (
          <ErrorState message={`Could not load the CBR master: ${load.error}`} onRetry={() => void cbrMaster.loader.reload()} />
        ) : busy ? (
          <Loading label="Loading CBR entries…" />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={filtered ? 'search' : 'database'}
            title={filtered ? 'No CBR entries match your filters.' : 'No CBR entries yet'}
            action={
              filtered ? (
                <Button variant="edit-outline" size="sm" onClick={reset}>
                  Reset filters
                </Button>
              ) : null
            }
          />
        ) : (
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-label" style={{ minWidth: 3600 }}>
              <thead>
                <tr>
                  {HEADERS.map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr
                    key={`${r.rec.id}-${r.deno ?? 'total'}`}
                    className={r.isTotal ? 'bg-warning-50 font-semibold text-ink' : 'hover:bg-brand-50/30'}
                  >
                    <td className={`${td} text-center`}>{r.sn}</td>
                    <td className={`${td} text-center`}>
                      <button
                        type="button"
                        className="font-medium text-brand-700 hover:underline"
                        title={`View ${r.rec.id} (${r.rec.locked ? 'approved and locked' : statusLabel(r.rec.status)})`}
                        onClick={() => navigate(`/operations/cbr-register?record=${encodeURIComponent(r.rec.id)}&source=report`)}
                      >
                        {r.rec.atmId}
                      </button>
                    </td>
                    <td className={`${td} text-center`}>{r.isTotal ? 'TOTAL' : dateTime(r)}</td>
                    <td className={`${td} text-center`}>{r.isTotal ? '-' : r.deno}</td>
                    {r.qty.flatMap(([c, a], q) => [
                      <td key={`c${q}`} className={`${td} text-right`}>
                        {fmt(c)}
                      </td>,
                      <td key={`a${q}`} className={`${td} text-right`}>
                        {fmt(a)}
                      </td>,
                    ])}
                    <td className={`${td} max-w-[14rem] truncate text-left`} title={r.tail[0]}>
                      {r.tail[0] || '-'}
                    </td>
                    {r.tail.slice(1).map((v, i) => (
                      <td key={i} className={`${td} ${i === 1 ? 'text-center' : 'text-right'}`}>
                        {v === '' ? '-' : i === 1 ? v : Number(v).toLocaleString('en-IN')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > 0 ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
