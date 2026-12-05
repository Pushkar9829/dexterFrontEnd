// Transaction data entry and import (`/operations/txn-data/new`, `/daily`): manual entry with the Site Master
// lookup and the CSV import (validate rows, preview, import valid rows) — same calls as the current page.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IMPORT_HEADERS, commitImportAsync, createTxnAsync, emptyTxnInput, parseImportAsync, resolveSite, sampleCsv, type ImportRow, type TxnInput } from '@/data/txnData'
import { frNameOf } from '@/data/eodStore'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, Field, Input, PageHeader, Textarea } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { useUrlFilters } from '~/lib/listState'
import { DropZone, NoAccess, inr, onSelect, todayIso } from '../shared'
import { useEodRights } from '../eod/common'

export default function TxnEntry() {
  const rights = useEodRights('Transaction Data')
  const navigate = useNavigate()
  const { values, update } = useUrlFilters(['tab'] as const)
  const tab = values.tab === 'import' ? 'import' : 'manual'
  if (!rights.create) return <NoAccess what="entering transaction data" />
  const done = () => navigate('/operations/txn-data')
  return (
    <div className="space-y-3">
      <PageHeader title="Transaction data entry and import" breadcrumbs={[{ label: 'Operations', to: '/operations' }, { label: 'Transaction data', to: '/operations/txn-data' }, { label: 'Entry' }]} />
      <p className="text-[13px] text-muted">
        Only CRM executives and authorised users create or import transaction data. Every row is checked against the Site Master and for duplicates (one record per ATM per day).
      </p>
      <Tabs value={tab} onChange={(v: string) => update({ tab: v === 'manual' ? '' : v }, { replace: true })} tabs={[{ value: 'manual', label: 'Manual entry' }, { value: 'import', label: 'Import file' }]} />
      {tab === 'manual' ? <ManualEntry onDone={done} /> : <ImportFile onDone={done} />}
    </div>
  )
}

const yesterday = () => new Date(Date.now() + 5.5 * 3600_000 - 86400_000).toISOString().slice(0, 10)

function ManualEntry({ onDone }: { onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<TxnInput>(() => ({ ...emptyTxnInput(), txnDate: yesterday() }))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const set = (k: keyof TxnInput) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))
  const site = resolveSite(f.atmOrSite)
  const save = async (again: boolean) => {
    setBusy(true)
    const res = await createTxnAsync(f)
    setBusy(false)
    if (res.error) return setErrors(res.error)
    toast.success(`${res.rec!.id} saved. Another CRM user verifies it.`)
    if (again) {
      setF((p) => ({ ...emptyTxnInput(), txnDate: p.txnDate, sourceRef: p.sourceRef }))
      setErrors({})
    } else onDone()
  }
  const num = (k: keyof TxnInput, label: string, required = false) => (
    <Field label={label} required={required} error={errors[k]}>
      <Input type="number" min={0} value={f[k]} onChange={set(k)} invalid={!!errors[k]} />
    </Field>
  )
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_320px]">
      <Card>
        <CardHeader title="Transaction record" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="ATM ID" required hint="A site ID also works" error={errors.atmOrSite}>
            <Input value={f.atmOrSite} onChange={set('atmOrSite')} placeholder="e.g. DXMH70007" invalid={!!errors.atmOrSite} />
          </Field>
          <Field label="Transaction date" required error={errors.txnDate}>
            <Input type="date" max={todayIso()} value={f.txnDate} onChange={set('txnDate')} invalid={!!errors.txnDate} />
          </Field>
          {num('txnCount', 'Transaction count', true)}
          {num('withdrawalCount', 'Withdrawal count')}
          {num('depositCount', 'Deposit count')}
          {num('amount', 'Amount (₹)', true)}
          <Field label="Source file / reference" required error={errors.sourceRef} className="sm:col-span-2 lg:col-span-3">
            <Input value={f.sourceRef} onChange={set('sourceRef')} placeholder="Switch report name, MIS screen, bank file…" invalid={!!errors.sourceRef} />
          </Field>
          {errors.form ? <Alert tone="error" className="sm:col-span-2 lg:col-span-3">{errors.form}</Alert> : null}
        </div>
        <div className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <Button variant="secondary" disabled={busy} onClick={() => void save(true)}>
            Save and add another
          </Button>
          <Button icon="check" loading={busy} onClick={() => void save(false)}>
            Save
          </Button>
        </div>
      </Card>
      <Card>
        <CardHeader title="Site Master lookup" />
        {site ? (
          <DetailList
            items={[
              { label: 'Site ID', value: site.siteId },
              { label: 'ATM ID', value: site.atmId },
              { label: 'Franchise', value: frNameOf(site.frId) },
              { label: 'Machine', value: site.machineType },
              { label: 'Site type', value: site.siteType },
              { label: 'Operational', value: site.operational ? 'Yes' : 'No' },
            ]}
          />
        ) : (
          <p className="p-4 text-[13px] text-muted">Enter an ATM or site ID from the Site Master.</p>
        )}
      </Card>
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
    await parseImportAsync(text, fileName).then(setRows).catch(() => undefined)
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
        <CardHeader title="1 · Load file" description={`CSV columns: ${IMPORT_HEADERS.join(', ')} (header row optional; dates yyyy-mm-dd or dd-mm-yyyy)`} />
        <div className="space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <DropZone className="min-w-64 flex-1" label="Choose CSV" hint="Drop a .csv file here or click to choose" onFile={load} />
            <Button
              variant="ghost"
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
              className="font-mono text-[12px]"
              value={text}
              onChange={onSelect((v) => {
                setText(v)
                setRows(null)
              })}
            />
          </Field>
          <div className="flex justify-end">
            <Button loading={busy && !rows} disabled={!text.trim()} onClick={() => void preview()}>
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
              <Button loading={busy} disabled={!ok} onClick={() => void commit()}>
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
              { key: 'amt', header: 'Amount', align: 'right', cell: (r: ImportRow) => (r.input.amount ? inr(Number(r.input.amount)) : '—') },
              { key: 'src', header: 'Source', cell: (r: ImportRow) => r.input.sourceRef },
              {
                key: 'res',
                header: 'Result',
                cell: (r: ImportRow) =>
                  r.errors.length ? <span className="text-[12px] whitespace-normal text-danger-700">{r.errors.join('; ')}</span> : <Badge tone="success">OK</Badge>,
              },
            ]}
          />
        </Card>
      ) : null}
      <Alert tone="info">Imported rows keep the source file name and the import batch ID on every record for audit.</Alert>
    </div>
  )
}
