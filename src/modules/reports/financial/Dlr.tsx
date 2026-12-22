// DLR2 / DLR3 daily liquidity reports: per-ATM summary (/reports/financial/dlr2, /dlr3) and the ATM sheet
// (/reports/financial/dlr2/:atmId, /dlr3/:atmId). Current app: pages/reports/financial/Dlr.tsx.
// API mode: the summary comes from GET /reports/dlr/:kind (every Site Master ATM with its latest sheet date) and the
// ATM sheet from GET /reports/dlr/:kind/:atmId (rows kept in report_sheet_rows; saved with PUT /reports/dlr/:kind/:atmId
// or the sheet import). Without a backend the current app's browser store (seeded sample rows) stays, behind the
// "Sample data — not saved to the server" banner. Users with Reports Create or Finance Edit get "Edit sheet"
// (DlrEditor: add / edit / remove rows, Save → PUT, or the browser store without a backend); everyone else sees
// "View-only report mode".
// Kept: summary columns (ATM ID link, Franchise, CBR date, CBR uploaded), search, franchise / upload filters, sort,
// export (Reports › Export right), pending rows tinted, 50 per page; ATM sheet bands with Hindi labels, deno totals,
// computed Total= rows (DLR3), meta lines, banners, footers, per-band toolbars (DLR3).
import { useMemo, useState, type ReactNode } from 'react'
import { apiEnabled, get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { guardAct, useCanIn } from '@/lib/guard'
import { dlrDetailStores, dlrRowsFor, dlrSummaryStores, withTotals, type DlrKind, type DlrSummaryRow } from '@/data/reportsDlr'
import { SITES, dmy, inr, type Row } from '@/data/reportsFinancial'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Card, DataTable, EmptyState, ErrorState, LinkButton, Loading, Pagination, Select } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { FilterField, FiltersButton, ListBar } from '@/ds/ListBar'
import { onSelect } from '../shared'
import { FinancialFrame, InfoNote, ViewOnly } from './Frame'
import { Sheet, type SheetBand, type SheetCol } from './Sheet'
import { DlrEditor, type EditCol } from './DlrEditor'

const SUB: Record<DlrKind, string> = {
  dlr2: 'View funds received, ATM cash balances, dispensing and loading details across source dates.',
  dlr3: 'View denomination-wise counter, physical cash and settlement reconciliation details.',
}
const NAME: Record<DlrKind, string> = { dlr2: 'DLR2', dlr3: 'DLR3' }
const enc = encodeURIComponent

const DlrSample = () =>
  apiEnabled ? null : (
    <Alert tone="warning" title="Sample data — not saved to the server" className="mb-3">
      DLR2 / DLR3 sheets are kept only in this browser (seeded sample rows). Connect the server to see the saved sheets.
    </Alert>
  )

// ── Data: server in API mode, the current app's browser store otherwise (chosen once; hook order stays stable) ──
type Loaded<T> = { data: T; loading: boolean; error: string | null; reload: () => void }
type ApiDlrSheet = {
  atmId: string
  siteId: string
  frId: string
  franchise: string
  rows: { rowId: string; data: Record<string, string> }[]
}
type DlrSheetData = { rows: Row[]; franchise: string; known: boolean }
const noop = () => undefined

const useDlrSummaryRows: (kind: DlrKind) => Loaded<DlrSummaryRow[]> = apiEnabled
  ? (kind) => {
      const q = useApi(async () => (await get<{ items: DlrSummaryRow[] }>(`/reports/dlr/${kind}`)).items, [kind])
      return { data: q.data ?? [], loading: q.loading && !q.data, error: q.error, reload: q.reload }
    }
  : (kind) => ({ data: dlrSummaryStores[kind].use(), loading: false, error: null, reload: noop })

const useDlrSheetRows: (kind: DlrKind, atmId: string) => Loaded<DlrSheetData> = apiEnabled
  ? (kind, atmId) => {
      const q = useApi(async () => get<ApiDlrSheet>(`/reports/dlr/${kind}/${enc(atmId)}`), [kind, atmId])
      const data = useMemo<DlrSheetData>(
        () => ({
          rows: (q.data?.rows ?? []).map((r) => ({ ...r.data, group: r.data.group || `${atmId}-${r.data.date ?? ''}`, id: r.rowId })),
          franchise: q.data?.franchise ?? '',
          known: Boolean(q.data),
        }),
        [q.data],
      )
      return { data, loading: q.loading && !q.data, error: q.error, reload: q.reload }
    }
  : (kind, atmId) => {
      const map = dlrDetailStores[kind].use()
      const summary = dlrSummaryStores[kind].use()
      const data = useMemo<DlrSheetData>(() => {
        const site = SITES.find((s) => s.atmId === atmId)
        const sum = summary.find((s) => s.atmId === atmId)
        return {
          rows: map[atmId] ?? dlrRowsFor(kind, atmId),
          franchise: site?.franchise ?? sum?.franchise ?? '',
          known: Boolean(site || sum),
        }
      }, [map, summary, atmId, kind])
      return { data, loading: false, error: null, reload: noop }
    }

// ── Summary (default view) ────────────────────────────────────────────────
export function DlrSummaryPage({ kind }: { kind: DlrKind }) {
  return <DlrSummary key={kind} kind={kind} />
}

type SortKey = 'atmId' | 'franchise' | 'cbrDate'
function DlrSummary({ kind }: { kind: DlrKind }) {
  const toast = useToast()
  const allowRep = useCanIn('Reports')
  const summaryQ = useDlrSummaryRows(kind)
  const all = summaryQ.data
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const fr = params.get('franchise') ?? ''
  const up = params.get('uploaded') ?? ''
  const page = Math.max(1, Number(params.get('page') || 1))
  const [limit, setLimit] = useState(50)
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null)
  const update = (next: Record<string, string>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(next)) v ? p.set(k, v) : p.delete(k)
        if (!('page' in next)) p.delete('page')
        return p
      },
      { replace: true },
    )
  const uploaded = all.filter((r) => r.uploaded === 'Uploaded').length
  const franchises = useMemo(() => [...new Set(all.map((r) => r.franchise).filter(Boolean))].sort(), [all])
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    let out = all.filter(
      (r) =>
        (!t || r.atmId.toLowerCase().includes(t) || r.franchise.toLowerCase().includes(t)) &&
        (!fr || r.franchise === fr) &&
        (!up || r.uploaded === up),
    )
    if (sort) out = [...out].sort((a, b) => a[sort.key].localeCompare(b[sort.key], 'en', { numeric: true }) * sort.dir)
    return out
  }, [all, q, fr, up, sort])
  const pages = Math.max(1, Math.ceil(rows.length / limit))
  const current = Math.min(page, pages)
  const base = `/reports/financial/${kind}`
  const src = params.get('source') ? `?source=${enc(params.get('source')!)}` : ''
  const sortHead = (key: SortKey, label: string) => (
    <button
      type="button"
      className="inline-flex items-center gap-1 hover:text-brand-900"
      onClick={() => setSort((s) => (s?.key !== key ? { key, dir: 1 } : s.dir === 1 ? { key, dir: -1 } : null))}
    >
      {label}
      <span className="text-caption text-muted">{sort?.key === key ? (sort.dir === 1 ? '▲' : '▼') : '↕'}</span>
    </button>
  )
  const onExport = () => {
    if (!guardAct('Reports', 'Export', 'export reports')) return
    downloadCsv(
      `${kind}-summary`,
      ['ATM ID', 'Franchise Name', 'CBR Date', 'CBR Uploaded'],
      rows.map((r) => [r.atmId, r.franchise, r.cbrDate, r.uploaded]),
    )
    toast.success(`Exported ${rows.length} ATMs`)
  }
  const filtered = Boolean(q || fr || up)

  return (
    <FinancialFrame
      sub={SUB[kind]}
      only={kind}
      tabRight={<ViewOnly />}
      name={NAME[kind]}
      chip="Source data + examples"
      meta={`${all.length} ATMs · ${uploaded} CBR uploaded · ${all.length - uploaded} pending · Select an ATM ID to open its ${NAME[kind]} sheet`}
      banner={<DlrSample />}
      notes={
        <InfoNote title="Source format corrected">
          The source summary listed ATM IDs under “Franchise Name”; ATM ID and Franchise Name are separate columns here. Saving a sheet
          marks its CBR as Uploaded with the latest sheet date.
        </InfoNote>
      }
    >
      <Card className="overflow-hidden">
        <ListBar
          title={`${NAME[kind]} Summary`}
          count={rows.length}
          of={all.length}
          noun={['ATM', 'ATMs']}
          view={
            <Select className="w-40! shrink-0" value={up} onChange={onSelect((uploaded) => update({ uploaded }))} aria-label="CBR Uploaded">
              <option value="">CBR: all</option>
              <option>Uploaded</option>
              <option>Pending</option>
            </Select>
          }
          search={{ value: q, onChange: (v: string) => update({ q: v }), placeholder: 'Search ATM ID', label: 'Search ATM ID' }}
        >
          <FiltersButton count={[fr].filter(Boolean).length} onReset={() => update({ franchise: '' })}>
            <FilterField label="Franchise name">
              <Select value={fr} onChange={onSelect((franchise) => update({ franchise }))} aria-label="Franchise Name">
                <option value="">All franchises</option>
                {franchises.map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </Select>
            </FilterField>
          </FiltersButton>
          {allowRep('Export') ? (
            <Button variant="secondary" size="sm" icon="download" onClick={onExport}>
              Export CSV
            </Button>
          ) : null}
        </ListBar>
        <DataTable
          rows={rows.slice((current - 1) * limit, current * limit)}
          rowKey={(r: DlrSummaryRow) => r.id}
          minWidth={640}
          empty={
            summaryQ.error ? (
              <ErrorState title={`Could not load the ${NAME[kind]} summary`} message={summaryQ.error} onRetry={summaryQ.reload} />
            ) : summaryQ.loading ? (
              <Loading />
            ) : (
              <EmptyState icon={filtered ? 'search' : 'inbox'} title={filtered ? 'No ATMs match' : 'No ATMs yet'} />
            )
          }
          columns={[
            {
              key: 'atm',
              header: sortHead('atmId', 'ATM ID'),
              cell: (r: DlrSummaryRow) => (
                <Link to={`${base}/${enc(r.atmId)}${src}`} className="font-semibold text-brand-700 hover:underline">
                  {r.atmId}
                </Link>
              ),
            },
            { key: 'fr', header: sortHead('franchise', 'Franchise Name'), cell: (r: DlrSummaryRow) => r.franchise },
            {
              key: 'date',
              header: sortHead('cbrDate', 'CBR Date'),
              align: 'right',
              cell: (r: DlrSummaryRow) => <span className="tabular-nums">{dmy(r.cbrDate)}</span>,
            },
            {
              key: 'up',
              header: 'CBR Uploaded',
              align: 'right',
              cell: (r: DlrSummaryRow) => <StatusBadge value={r.uploaded} map={{ Uploaded: 'success' }} />,
            },
          ]}
        />
        {rows.length > 50 || limit !== 50 ? (
          <Pagination
            page={current}
            limit={limit}
            total={rows.length}
            limits={[25, 50, 100]}
            onPage={(p: number) => update({ page: p > 1 ? String(p) : '' })}
            onLimit={(n: number) => {
              setLimit(n)
              update({})
            }}
          />
        ) : null}
      </Card>
    </FinancialFrame>
  )
}

// ── Column definitions (EN + Hindi, as in the source) ─────────────────────
const DLR2_BANDS: SheetBand[] = [
  {
    title: 'Funds received and ATM cash',
    toolbarTitle: 'DLR2 · Funds received and ATM cash',
    cols: [
      { key: 'totalFund', label: 'Total Fund', hi: 'फ्रैंचाइज़ी धनराशि', kind: 'money', width: 140 },
      { key: 'fundsDate', label: 'Funds received date', hi: 'इंडेंट / WLA खाते में प्राप्त धनराशि दिनांक', kind: 'date', width: 170 },
      {
        key: 'fundsReceived',
        label: 'Funds received in Indent / Settlement in WLA Account / SR received',
        hi: 'इंडेंट / WLA खाते में प्राप्त कुल धनराशि',
        kind: 'deno',
        width: 230,
      },
      { key: 'wlaBalance', label: 'WLA Account Balance', hi: 'WLA खाता में शेष राशि', kind: 'money', width: 160 },
      {
        key: 'physical2300',
        label: 'Physical Cash Balance available in ATM (at 23:00 hours)',
        hi: 'एटीएम कैसेट में शेष प्राप्त कुल धनराशि (रात्रि 11.00 बजे) (नोटों के प्रकार के साथ)',
        kind: 'deno',
        width: 230,
      },
      {
        key: 'actualDispense',
        label: 'Actual dispense from ATM (By Customers) / Apna app as per previous Day',
        hi: 'पिछले दिन के अनुसार एटीएम से ग्राहक द्वारा हुई निकासी कुल धनराशि (अपना ऐप)',
        kind: 'money',
        width: 230,
      },
    ],
  },
  {
    title: 'Dispensing, settlement and loading',
    extra: 'S.N. repeated from A',
    cols: [
      {
        key: 'counterDispense',
        label: 'Dispense as per machine counters',
        hi: 'एटीएम मशीन काउंटर के अनुसार कुल धनराशि',
        kind: 'money',
        width: 190,
      },
      {
        key: 'rejectPurge',
        label: 'Actual Amount in Reject Box / Purge Bin at the time every loading',
        hi: 'रिजेक्ट बॉक्स / बिन में प्राप्त कुल धनराशि (रात्रि 11.00 बजे) (नोटों के प्रकार के साथ)',
        kind: 'deno',
        width: 230,
      },
      {
        key: 'excessPurge',
        label: 'Total Excess Amount in Reject Box / Purge Bin',
        hi: 'रिजेक्ट बॉक्स/पर्ज बिन में कुल अतिरिक्त राशि',
        kind: 'money',
        width: 190,
      },
      {
        key: 'settlementDiff',
        label: 'Difference (Excess/ Shortage) received in Settlement',
        hi: 'सेटलमेंट राशि में अंतर (अधिक या कम) विवरण',
        kind: 'signed',
        width: 200,
      },
      { key: 'loadingDate', label: 'Loading Date', hi: 'लोडिंग तारीख', kind: 'date', width: 140 },
      {
        key: 'amountLoaded',
        label: 'Amount Loaded in ATM (With Note Deno)',
        hi: 'एटीएम में लोड की गयी कुल धनराशि (नोटों के प्रकार के साथ)',
        kind: 'deno',
        width: 220,
      },
      { key: 'remark', label: 'Remark', width: 230 },
    ],
  },
]

const m3 = (key: string, label: string, hi: string, group?: string, width = 170): SheetCol => ({
  key,
  label,
  hi,
  group,
  kind: 'money',
  width,
})
const DLR3_BANDS: SheetBand[] = [
  {
    title: 'Counter and Physical',
    extra: 'Counter: D–E · Physical: F–H',
    toolbarTitle: 'DLR3 · Counter and physical cash',
    cols: [
      m3('opening', 'Opening Balance', 'प्रारंभिक शेष', 'Counter', 150),
      m3('dispensed', 'Cash Dispensed', 'नकद वितरण', 'Counter', 150),
      m3('purge', 'Cash in Purge Bin', 'पर्ज बिन में नकद', 'Physical', 150),
      m3('beforeRepl', 'Physical Cash in ATM before Replenishment', 'पुनःपूर्ति से पहले एटीएम में भौतिक नकद', 'Physical'),
      m3('loaded', 'Amount Loaded in ATM / Cash Replenishment', 'एटीएम में लोड की गयी कुल धनराशि / नकद पुनःपूर्ति', 'Physical'),
      m3('overage', 'Overage', 'अतिरिक्त', undefined, 120),
      m3('shortage', 'Shortage', 'कमी', undefined, 120),
    ],
  },
  {
    title: 'Closing balances and settlement',
    extra: 'S.N., Date and Deno repeated from A–C',
    toolbarTitle: 'DLR3 · Settlement and cash balances',
    cols: [
      m3('closing', 'Closing Balance', 'समापन शेष', undefined, 150),
      m3(
        'fundsReceived',
        'Funds received in Indent / Settlement in WLA Account / SR received',
        'इंडेंट / WLA खाते में प्राप्त कुल धनराशि / HPY Given Fund',
        undefined,
        220,
      ),
      m3('bankWithdrawal', 'Bank Withdrawal Amount', 'बैंक से निकाली गई राशि', undefined, 160),
      m3('wlaClosing', 'WLA Account Closing Balance', 'WLA खाते का अंतिम शेष', undefined, 160),
      m3('cashInHand', 'Cash in Hand', 'फ्रैंचाइज़ी के पास नकदी', undefined, 140),
      m3('actualDispense', 'Actual dispense from ATM (By Customers) / Apna app', 'एटीएम से ग्राहक द्वारा हुई निकासी कुल धनराशि', undefined, 210),
      m3(
        'physical2300',
        'Physical Cash Balance available in ATM (at 23:00 hours)',
        'एटीएम में शेष कुल धनराशि (रात्रि 11.00 बजे)',
        undefined,
        210,
      ),
    ],
  },
]

// ── ATM sheet ─────────────────────────────────────────────────────────────
export function DlrDetailPage({ kind }: { kind: DlrKind }) {
  const { atmId = '' } = useParams()
  return <DlrSheet key={`${kind}-${atmId}`} kind={kind} atmId={atmId} />
}

const Banner = ({ children }: { children: ReactNode }) => <Alert tone="info">{children}</Alert>
const WideLine = ({ left, right }: { left: string; right: string }) => (
  <div className="mb-3 flex flex-wrap justify-between gap-2 text-label">
    <span className="text-muted">{left}</span>
    <span className="font-semibold text-brand-700">{right}</span>
  </div>
)
const monthOf = (dates: string[]) =>
  dates.length ? new Date(`${dates[dates.length - 1]}T00:00`).toLocaleString('en-US', { month: 'long', year: 'numeric' }) : 'not supplied'

function DlrSheet({ kind, atmId }: { kind: DlrKind; atmId: string }) {
  const sheetQ = useDlrSheetRows(kind, atmId)
  const [params] = useSearchParams()
  const rows = sheetQ.data.rows
  // Editing: Reports Create or Finance Edit (the same rights the server's PUT checks).
  const canRep = useCanIn('Reports')
  const canFin = useCanIn('Finance')
  const canEdit = canRep('Create') || canFin('Edit')
  const [editing, setEditing] = useState(false)
  const back = `/reports/financial/${kind}${params.get('source') ? `?source=${enc(params.get('source')!)}` : ''}`
  if (sheetQ.loading) return <Loading />
  if (sheetQ.error)
    return <ErrorState title={`Could not load the ${NAME[kind]} sheet for ${atmId}`} message={sheetQ.error} onRetry={sheetQ.reload} />
  if (!sheetQ.data.known) return <Navigate to={back} replace />

  const uploaded = apiEnabled ? (rows.length ? 'Uploaded' : 'Pending') : null
  const status = uploaded ? (
    <Badge tone={uploaded === 'Uploaded' ? 'success' : 'warning'}>CBR {uploaded}</Badge>
  ) : (
    <LocalStatus kind={kind} atmId={atmId} />
  )
  const who = `ATM ID ${atmId} · ${sheetQ.data.franchise}`
  const noRows =
    apiEnabled && rows.length === 0 ? (
      <Alert tone="info" title={`No ${NAME[kind]} rows saved for this ATM yet`}>
        Rows appear here once the {NAME[kind]} sheet for {atmId} is saved{canEdit ? ' (Edit sheet)' : ''} or imported on the server.
      </Alert>
    ) : null
  const name = (
    <span className="flex flex-wrap items-center gap-2">
      {NAME[kind]} {status}
    </span>
  )
  const tabRight = (
    <>
      <LinkButton to={back} variant="ghost" size="sm" icon="arrowLeft">
        {NAME[kind]} summary
      </LinkButton>
      {canEdit ? (
        editing ? null : (
          <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setEditing(true)}>
            Edit sheet
          </Button>
        )
      ) : (
        <ViewOnly />
      )}
    </>
  )
  const editCols: EditCol[] = (
    kind === 'dlr2'
      ? DLR2_BANDS
      : [
          {
            title: '',
            cols: [
              { key: 'date', label: 'Date', kind: 'date' },
              { key: 'deno', label: 'Deno' },
            ] as SheetCol[],
          },
          ...DLR3_BANDS,
        ]
  ).flatMap((b) => b.cols.map((c) => ({ key: c.key, label: c.label, kind: c.kind })))
  const editor = editing ? (
    <DlrEditor
      kind={kind}
      atmId={atmId}
      rows={rows}
      cols={editCols}
      onCancel={() => setEditing(false)}
      onSaved={() => {
        setEditing(false)
        sheetQ.reload()
      }}
    />
  ) : null

  if (kind === 'dlr2') {
    const funds = rows
      .map((r) => r.fundsDate)
      .filter(Boolean)
      .sort()
    const loads = rows
      .map((r) => r.loadingDate)
      .filter(Boolean)
      .sort()
    const sn: SheetCol = { key: 'sn', label: 'S.N.', hi: 'क्र.स.', width: 60, value: (r) => String(rows.indexOf(r) + 1) }
    const diffRows = rows.filter((r) => Number(r.settlementDiff)).length
    const n = rows.length
    const bands = DLR2_BANDS.map((b, i) => ({
      ...b,
      footer: `${n} source rows · Source columns ${i === 0 ? 'A–G' : 'H–N'} · Blank cells preserved`,
    }))
    return (
      <FinancialFrame
        sub={SUB.dlr2}
        only="dlr2"
        tabRight={tabRight}
        name={name}
        chip="Source data + examples"
        meta={`14 source columns · ${n} source rows · Funds received: ${monthOf(funds)} · Loading: ${monthOf(loads)} · ${who}`}
        banner={
          <div className="space-y-2">
            <DlrSample />
            {noRows}
            <Banner>
              Cash columns “with note deno” take note × count, e.g. 100×12 / 200×5 / 500×20 — the total ({inr(11200)} for that example) is
              calculated below each entry. Difference (Excess / Shortage) is positive for excess and negative for shortage ({diffRows} this
              period, shown in red). Received dates and loading dates are shown exactly as supplied; blank cells remain blank.
            </Banner>
          </div>
        }
      >
        <WideLine
          left="Wide source table shown in two consecutive column bands; S.N. repeats for row alignment."
          right={`All 14 fields · All ${n} rows`}
        />
        {editor ?? (
          <Sheet
            title="DLR2"
            rows={rows}
            lead={[sn]}
            bands={bands}
            exportName={`dlr2-${atmId}`}
            searchPlaceholder="Search source rows"
            layout="cards"
            toolbar="none"
            noun="source rows"
          />
        )}
      </FinancialFrame>
    )
  }

  // DLR3: rows per date × denomination, Total= computed
  const display = withTotals(rows)
  const groups = [...new Set(rows.map((r) => r.group))]
  const lead: SheetCol[] = [
    {
      key: 'sn',
      label: 'S.N.',
      hi: 'क्र.स.',
      width: 60,
      value: (r) => (r.deno === '100' ? String(groups.indexOf(r.group) + 1) : ''),
      render: (r) => (r.deno === '100' ? String(groups.indexOf(r.group) + 1) : ''),
    },
    { key: 'date', label: 'Date', hi: 'तारीख', kind: 'date', width: 130, render: (r) => (r.deno === '100' ? dmy(r.date) : '') },
    { key: 'deno', label: 'Deno', hi: 'मूल्यवर्ग / नोटों के प्रकार', width: 130, render: (r) => (r.isTotal ? <b>Total=</b> : r.deno) },
  ]
  const dates = rows
    .map((r) => r.date)
    .filter(Boolean)
    .sort()
  const bands = DLR3_BANDS.map((b, i) => ({
    ...b,
    footer:
      i === 0
        ? `${groups.length} dates · Denominations 100 / 200 / 500 / Total=`
        : `${groups.length} dates · Source columns K–Q · Total= rows are calculated`,
  }))

  return (
    <FinancialFrame
      sub={SUB.dlr3}
      only="dlr3"
      tabRight={tabRight}
      name={name}
      chip="Source data"
      meta={`17 source columns · ${groups.length} source entries · Denominations: 100, 200, 500 and Total= · ${dates.length ? `${dmy(dates[0])} to ${dmy(dates[dates.length - 1])}` : 'Date not supplied'} · ${who}`}
      banner={
        <div className="space-y-2">
          <DlrSample />
          {noRows}
          <Banner>
            Each date has one row per denomination (100, 200, 500); the Total= row adds the three and is calculated, never stored.
          </Banner>
        </div>
      }
    >
      <WideLine
        left="Wide source table shown in two column bands; S.N., Date and Deno repeat for alignment."
        right={`All 17 fields · ${display.length} rows`}
      />
      {editor ?? (
        <Sheet
          title="DLR3"
          rows={display}
          lead={lead}
          bands={bands}
          rowClassName={(r: Row) => (r.isTotal ? 'bg-sunken font-semibold' : undefined)}
          exportName={`dlr3-${atmId}`}
          searchPlaceholder="Search source rows"
          layout="cards"
          toolbar="each"
          noun="source rows"
        />
      )}
    </FinancialFrame>
  )
}

/** Mock mode: the CBR upload badge from the browser summary store. */
function LocalStatus({ kind, atmId }: { kind: DlrKind; atmId: string }) {
  const sum = dlrSummaryStores[kind].use().find((s) => s.atmId === atmId)
  return sum ? <Badge tone={sum.uploaded === 'Uploaded' ? 'success' : 'warning'}>CBR {sum.uploaded}</Badge> : null
}
