// Transaction data entry and import (`/operations/transaction-data/new`, `/daily`): manual entry with the Site Master
// lookup and the CSV import (validate rows, preview, import valid rows) — same calls as the current page.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  IMPORT_HEADERS,
  TXN_SPLIT,
  commitImportAsync,
  createTxnAsync,
  emptyTxnInput,
  hasSplitInput,
  parseImportAsync,
  sampleCsv,
  splitTotals,
  useTxnStore,
  type ImportRow,
  type TxnInput,
  type TxnRecord,
} from '@/data/txnData'
import { useSites, type Site } from '@/data/network'
import { AtmSearch, FetchedBoxes, FormFooter } from '../sumitForm'
import { frNameOf } from '@/data/eodStore'
import { FileDrop } from '@/ds/FileDrop'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DataTable, Field, Input, PageHeader, Textarea } from '@/ds/ui'
import { Tabs } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { useUrlFilters } from '@/lib/listState'
import { NoAccess, inr, onSelect, todayIso } from '../shared'
import { useEodRights } from '../eod/common'
import { Table } from '@/ds/Table'

export default function TxnEntry() {
  const rights = useEodRights('Transaction Data')
  const navigate = useNavigate()
  const { values, update } = useUrlFilters(['tab'] as const)
  const tab = values.tab === 'import' ? 'import' : 'manual'
  if (!rights.create) return <NoAccess what="entering transaction data" />
  const done = () => navigate('/operations/transaction-data')
  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title="Daily TXN Data"
        breadcrumbs={[
          { label: 'Operations', to: '/operations' },
          { label: 'Transaction data', to: '/operations/transaction-data' },
          { label: 'Daily TXN Data' },
        ]}
      />
      <Tabs
        chips
        value={tab}
        onChange={(v: string) => update({ tab: v === 'manual' ? '' : v }, { replace: true })}
        tabs={[
          { value: 'manual', label: 'Manual entry' },
          { value: 'import', label: 'Import file' },
        ]}
      />
      {tab === 'manual' ? <ManualEntry onDone={done} /> : <ImportFile onDone={done} />}
    </div>
  )
}

const yesterday = (): string => new Date(Date.now() + 5.5 * 3600_000 - 86400_000).toISOString().slice(0, 10)

type Cell = Partial<Record<keyof TxnInput, string>>
type CalcKey = 'withdrawalCount' | 'depositCount' | 'amount' | 'depositAmount'
type RowKey =
  CalcKey | 'nonFinancialCount' | (typeof TXN_SPLIT)[number]['key'] | 'issuedIndent' | 'revisedIndent' | 'withdrawalAmount' | 'loadedAmount'
/**
 * client UAT 15.12.2026: the 17 particulars in the client's order. The four Total Card & UPI rows (`calc`) are worked out
 * from the card + UPI rows (71 = 46 + 25, 12 = 8 + 4); the rest are entered. The franchise enters the same figures in
 * the mobile app; once saved they show here read-only.
 */
const PARTICULARS: { key: RowKey; label: string; calc?: boolean; money?: boolean }[] = [
  { key: 'withdrawalCount', label: 'Total Card & UPI Cash Count', calc: true },
  { key: 'depositCount', label: 'Total Card & UPI Deposit Count', calc: true },
  { key: 'nonFinancialCount', label: 'Total Card & UPI Non Cash Count' },
  { key: 'amount', label: 'Total Card & UPI Amt Dispensed', calc: true, money: true },
  { key: 'depositAmount', label: 'Total Card & UPI Amt Deposit', calc: true, money: true },
  ...TXN_SPLIT.map((x) => ({ key: x.key, label: x.label, money: x.money })),
  { key: 'issuedIndent', label: 'Issued Indent / Settlement', money: true },
  { key: 'revisedIndent', label: 'Revised Indent', money: true },
  { key: 'withdrawalAmount', label: 'Withdrawal Amount', money: true },
  { key: 'loadedAmount', label: 'Loaded Amount', money: true },
]
const addDays = (iso: string, d: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + d * 86400_000).toISOString().slice(0, 10)
const dotted = (iso: string) => iso.split('-').reverse().join('.')
const str = (v: number | undefined | null) => (v == null ? '' : String(v))
/** A saved record as table cells. Older records have only the totals: the card / UPI rows stay blank. */
const fromRec = (r: TxnRecord): Cell => ({
  withdrawalCount: str(r.withdrawalCount),
  depositCount: str(r.depositCount),
  amount: str(r.amount),
  depositAmount: str(r.depositAmount),
  nonFinancialCount: str(r.nonFinancialCount ?? Math.max(0, r.txnCount - r.withdrawalCount - r.depositCount)),
  ...Object.fromEntries(TXN_SPLIT.map((x) => [x.key, str(r[x.key])])),
  issuedIndent: str(r.issuedIndent),
  revisedIndent: str(r.revisedIndent),
  withdrawalAmount: str(r.withdrawalAmount),
  loadedAmount: str(r.loadedAmount),
})
const draftKey = (siteId: string) => `dexter.txn.draft.${siteId}`

// client 14.12.2026: same as Sumit's Daily TXN Data page (frontend-main TxnDataDaily.tsx): Site Information,
// Transaction Summary boxes, the particulars for 4 days (17 rows since UAT 15.12.2026), then Back / Save Draft / Save Daily TXN.
function ManualEntry({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const { sites } = useSites()
  const { records } = useTxnStore()
  const [q, setQ] = useState('')
  const [siteId, setSiteId] = useState('')
  const [upTo, setUpTo] = useState(yesterday())
  const [matrix, setMatrix] = useState<Record<string, Cell>>({})
  const [errors, setErrors] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const site = sites.find((x) => x.siteId === siteId)
  const dates = [3, 2, 1, 0].map((d) => addDays(upTo, -d))
  const saved = new Map(records.filter((r) => site && r.siteId === site.siteId && dates.includes(r.txnDate)).map((r) => [r.txnDate, r]))
  const mine = records.filter((r) => site && r.siteId === site.siteId)
  const month = upTo.slice(0, 7)
  const lastMonth = addDays(`${month}-01`, -1).slice(0, 7)
  const sum = (m: string) => {
    const rs = mine.filter((r) => r.txnDate.startsWith(m))
    return {
      count: rs.reduce((t, r) => t + (r.txnCount || 0), 0),
      amt: rs.reduce((t, r) => t + (r.amount || 0) + (r.depositAmount || 0), 0),
      n: rs.length,
    }
  }
  const lm = sum(lastMonth)
  const cm = sum(month)
  const pickSite = (s: Site) => {
    setSiteId(s.siteId)
    setQ(s.atmId)
    setErrors([])
    try {
      setMatrix(JSON.parse(localStorage.getItem(draftKey(s.siteId)) ?? '{}'))
    } catch {
      setMatrix({})
    }
  }
  const cell = (d: string): Cell => (saved.has(d) ? fromRec(saved.get(d)!) : (matrix[d] ?? {}))
  const val = (d: string, k: RowKey) => {
    const c = cell(d)
    if (saved.has(d) || !PARTICULARS.find((p) => p.key === k)?.calc) return c[k] ?? ''
    // live totals while typing: card + UPI
    const t = splitTotals(c)
    return t.any ? String(t[k as CalcKey]) : ''
  }
  const edit = (d: string, k: keyof TxnInput, v: string) => setMatrix((p) => ({ ...p, [d]: { ...(p[d] ?? {}), [k]: v } }))
  const filled = dates.filter((d) => !saved.has(d) && Object.values(matrix[d] ?? {}).some((v) => v !== '' && v != null))

  const saveDraft = () => {
    if (!site) return setErrors(['Please select an ATM ID'])
    localStorage.setItem(draftKey(site.siteId), JSON.stringify(matrix))
    toast.success('Daily TXN draft saved')
  }
  const save = async () => {
    if (!site) return setErrors(['Please select an ATM ID'])
    if (!filled.length) return setErrors(['Enter the particulars for at least one day'])
    setBusy(true)
    const errs: string[] = []
    let ok = 0
    for (const d of filled) {
      if (!hasSplitInput(matrix[d] ?? {})) {
        errs.push(`${dotted(d)}: enter the card / UPI withdrawal and deposit figures`)
        continue
      }
      const res = await createTxnAsync({
        ...emptyTxnInput(),
        ...matrix[d],
        atmOrSite: site.atmId,
        txnDate: d,
        sourceRef: 'Daily TXN entry (web)',
      })
      if (res.error) errs.push(`${dotted(d)}: ${Object.values(res.error).join(' · ')}`)
      else {
        ok++
        setMatrix((p) => {
          const n = { ...p }
          delete n[d]
          return n
        })
      }
    }
    setBusy(false)
    setErrors(errs)
    if (ok) {
      if (!errs.length) localStorage.removeItem(draftKey(site.siteId))
      toast.success(`Daily TXN data saved for ${ok} day(s). Another CRM user verifies it.`)
      if (!errs.length) onDone()
    }
  }

  return (
    <div className="space-y-3 pb-6">
      <Card>
        <CardHeader icon="atm" tone="brand" title="1. Site Information" />
        <div className="space-y-3 p-4">
          <div className="grid gap-3 md:grid-cols-2">
            <AtmSearch
              sites={sites}
              value={q}
              pickedSiteId={siteId}
              label="Enter ATM ID"
              onChange={(v) => {
                setQ(v)
                if (site && v !== site.atmId) setSiteId('')
              }}
              onPick={pickSite}
            />
          </div>
          <FetchedBoxes
            items={[
              { label: 'Site ID', value: site?.siteId, icon: 'mapPin' },
              { label: 'Name', value: site ? frNameOf(site.frId) : '', icon: 'building' },
              { label: 'Model', value: site?.modelNo || site?.machineType, icon: 'atm' },
              { label: 'Type', value: site?.siteType, icon: 'tag' },
              { label: 'Cash Live Date', value: (site as { cashLiveDate?: string } | undefined)?.cashLiveDate, icon: 'calendar' },
            ]}
          />
        </div>
      </Card>
      <Card>
        <CardHeader icon="chart" tone="brand" title="2. Transaction Summary" />
        <div className="p-4">
          <FetchedBoxes
            cols={4}
            items={[
              { label: `Last Month · TXN Count`, value: site && lm.n ? lm.count.toLocaleString('en-IN') : '', icon: 'listChecks' },
              { label: `Last Month · TXN AMT`, value: site && lm.n ? inr(lm.amt) : '', icon: 'wallet' },
              { label: `Current Month · Total TXN`, value: site && cm.n ? cm.count.toLocaleString('en-IN') : '', icon: 'listChecks' },
              { label: `Current Month · TXN AMT`, value: site && cm.n ? inr(cm.amt) : '', icon: 'wallet' },
            ]}
          />
        </div>
      </Card>
      <Card>
        <CardHeader
          icon="database"
          tone="brand"
          title="Transaction History"
          action={
            <label className="flex items-center gap-2 text-label text-muted">
              Up to
              <Input type="date" max={todayIso()} value={upTo} onChange={onSelect((v) => v && setUpTo(v))} className="h-8 w-40" />
            </label>
          }
        />
        <div className="overflow-x-auto">
          <Table dense minWidth={720}>
            <thead>
              <tr>
                <th className="min-w-[240px] text-left">Particulars</th>
                {dates.map((d) => (
                  <th key={d} className="min-w-[130px] text-center">
                    {dotted(d)}
                    {saved.has(d) ? (
                      <span className="block text-caption font-normal opacity-80">saved · {saved.get(d)!.verification}</span>
                    ) : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PARTICULARS.map((p) => (
                <tr key={p.key} className={`${p.calc ? 'bg-sunken' : ''}`}>
                  <td className="bg-brand-50 font-semibold whitespace-nowrap text-brand-700">
                    {p.label}
                    {p.calc ? <span className="ml-1.5 text-caption font-normal text-muted">auto</span> : null}
                  </td>
                  {dates.map((d) => (
                    <td key={d} className="text-center">
                      {p.calc || saved.has(d) ? (
                        <span
                          className={`tabular-nums ${p.calc ? 'font-semibold text-ink' : 'text-ink-soft'}`}
                          title={p.calc ? 'Card + UPI (worked out)' : undefined}
                        >
                          {val(d, p.key) || '—'}
                        </span>
                      ) : (
                        <Input
                          type="number"
                          min={0}
                          step={p.money ? '0.01' : '1'}
                          inputMode={p.money ? 'decimal' : 'numeric'}
                          value={val(d, p.key)}
                          placeholder="—"
                          disabled={!site}
                          onChange={onSelect((v) => edit(d, p.key, v))}
                          className="h-8 text-center"
                          aria-label={`${p.label} ${dotted(d)}`}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>
      {errors.length ? <Alert tone="error">{errors.join(' | ')}</Alert> : null}
      <FormFooter
        onBack={onDone}
        onSubmit={() => void save()}
        busy={busy}
        submitLabel="Save Daily TXN"
        extra={
          <Button variant="brand-outline" icon="file" disabled={busy} onClick={saveDraft}>
            Save Draft
          </Button>
        }
      />
    </div>
  )
}

function ImportFile({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState('pasted-data.csv')
  const [rows, setRows] = useState<ImportRow[] | null>(null)
  const [busy, setBusy] = useState(false)
  const load = (file: File) => {
    setFileName(file.name)
    setRows(null)
    const fr = new FileReader()
    fr.onload = () => setText(String(fr.result ?? ''))
    fr.readAsText(file)
  }
  const preview = async () => {
    setBusy(true)
    await parseImportAsync(text, fileName)
      .then(setRows)
      .catch(() => undefined)
    setBusy(false)
  }
  const ok = rows?.filter((r) => !r.errors.length).length ?? 0
  const commit = async () => {
    if (!rows) return
    setBusy(true)
    const b = await commitImportAsync(fileName, rows, text).catch(() => null)
    setBusy(false)
    if (!b) return
    const msg = `${b.id}: ${b.accepted} row(s) imported, ${b.rejected} rejected. A verification task was created.`
    if (b.rejected) toast.info(msg)
    else toast.success(msg)
    onDone()
  }
  return (
    <div className="space-y-3">
      <Card>
        <CardHeader
          title="1. Load file"
          description={`CSV columns: ${IMPORT_HEADERS.join(', ')} (header row optional; dates yyyy-mm-dd or dd-mm-yyyy)`}
        />
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <FileDrop
              className="min-w-64 flex-1"
              label="Choose CSV"
              hint="Drop a .csv file here or click to choose"
              onFiles={([f]) => void load(f)}
            />
            <Button
              icon="plus"
              variant="secondary"
              size="sm"
              onClick={() => {
                setText(sampleCsv())
                setFileName('sample_switch_report.csv')
                setRows(null)
              }}
            >
              Load sample
            </Button>
            <Badge>
              <Icon name="file" size={12} /> {fileName}
            </Badge>
          </div>
          <Field label="File content">
            <Textarea
              rows={8}
              className="font-mono text-label"
              value={text}
              onChange={onSelect((v) => {
                setText(v)
                setRows(null)
              })}
            />
          </Field>
          <div className="flex justify-end">
            <Button icon="check" loading={busy && !rows} disabled={!text.trim()} onClick={() => void preview()}>
              Validate rows
            </Button>
          </div>
        </div>
      </Card>
      {rows ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={`2 · Preview: ${ok} valid, ${rows.length - ok} with errors`}
            description="Rows with errors are rejected and listed in the batch log; valid rows go to Pending verification."
            action={
              <Button icon="file" loading={busy} disabled={!ok} onClick={() => void commit()}>
                Import {ok} row(s)
              </Button>
            }
          />
          <DataTable
            rows={rows}
            rowKey={(r: ImportRow) => String(r.line)}
            minWidth={900}
            columns={[
              { key: 'line', header: 'Line', cell: (r: ImportRow) => r.line },
              { key: 'atm', header: 'ATM / site', cell: (r: ImportRow) => r.input.atmOrSite },
              { key: 'date', header: 'Date', cell: (r: ImportRow) => r.input.txnDate },
              { key: 'cnt', header: 'Count', align: 'right', cell: (r: ImportRow) => r.input.txnCount },
              {
                key: 'amt',
                header: 'Amount',
                align: 'right',
                cell: (r: ImportRow) => (r.input.amount ? inr(Number(r.input.amount)) : '—'),
              },
              { key: 'src', header: 'Source', cell: (r: ImportRow) => r.input.sourceRef },
              {
                key: 'res',
                header: 'Result',
                cell: (r: ImportRow) =>
                  r.errors.length ? (
                    <span className="text-label whitespace-normal text-danger-700">{r.errors.join('; ')}</span>
                  ) : (
                    <Badge tone="success">OK</Badge>
                  ),
              },
            ]}
          />
        </Card>
      ) : null}
      <Alert tone="info">Imported rows keep the source file name and the import batch ID on every record for audit.</Alert>
    </div>
  )
}
