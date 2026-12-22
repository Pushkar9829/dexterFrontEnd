// MIS & Reports › GST invoice data (`/finance/gst/invoice-report`), client 14.12.2026: the GST invoice database as a
// view-only report (Sumit's "GST Invoice Data" filters). Source: the v2 GST invoice register (/finance/gst-invoices);
// the vendor's bank details come from the franchise's GST mapping (/finance/gst-mappings, Bank Details) by ATM.
// No add / edit / delete / status actions: View opens the invoice read-only; the invoice file (signed copy, else the
// system copy) can be downloaded; the table downloads as CSV (opens in Excel).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { downloadCsv } from '@/lib/export'
import { useCanIn } from '@/lib/guard'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { usePageSize, useUrlFilters } from '@/lib/listState'
import { REPORTS_CRUMB } from '@/modules/reports/shared'
import { day, downloadStored, errText, fetchAllPages, fyOptions, inr, monthLabel, type FinRec } from './lib'

const FILTERS = ['fy', 'month', 'atm', 'vendor', 'inv'] as const
type Draft = Record<(typeof FILTERS)[number], string>
type Bank = { accountNumber?: string; beneficiary?: string; bankName?: string; ifscCode?: string }
type Row = { r: FinRec; bank: Bank }

const pctLabel = (n: unknown) => (n === undefined || n === null || n === '' || Number.isNaN(Number(n)) ? '' : `${Number(n)}%`)
/** CGST / SGST / IGST rates of an invoice: its own rates when stored, else from the GST rate and inter-state flag. */
function rates(d: Record<string, any>) {
  const total = Number(d.gstRatePct ?? 18)
  const inter = d.interState === true || d.interState === 'true' || (Number(d.igst ?? 0) > 0 && !Number(d.cgst ?? 0))
  return {
    cgst: d.cgstRatePct ?? (inter ? 0 : total / 2),
    sgst: d.sgstRatePct ?? (inter ? 0 : total / 2),
    igst: d.igstRatePct ?? (inter ? total : 0),
  }
}
const withPct = (amount: unknown, pct: unknown) => `${inr(amount ?? 0)}${pctLabel(pct) ? ` (${pctLabel(pct)})` : ''}`
/** Invoice file: the franchise's signed copy, else the system-generated original. */
const fileOf = (r: FinRec): { fileId: string; name?: string } | undefined =>
  r.ext?.signed?.fileId ? r.ext.signed : r.ext?.original?.fileId ? r.ext.original : undefined
const lastPayment = (r: FinRec) => {
  const pays = ((r.ext?.payments ?? []) as { date?: string; utr?: string; voided?: unknown }[]).filter((p) => !p.voided)
  return pays[pays.length - 1]
}
const utrOf = (r: FinRec) => String(r.data.utrNumber ?? lastPayment(r)?.utr ?? '')
const processedOf = (r: FinRec) => String(r.data.paymentDate ?? lastPayment(r)?.date ?? '')

export default function GstInvoiceReport() {
  const allow = useCanIn('Finance')
  const navigate = useNavigate()
  const toast = useToast()
  const { values, page, update } = useUrlFilters(FILTERS)
  const [limit, setLimit] = usePageSize(20)
  const [draft, setDraft] = useState<Draft>(() => Object.fromEntries(FILTERS.map((k) => [k, values[k] ?? ''])) as Draft)
  const dset = (k: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDraft((p) => ({ ...p, [k]: e.target.value }))
  const canView = allow('View')

  // financial year, month and ATM filter on the server; vendor and invoice number in the browser
  const inv = useApi(
    () =>
      canView
        ? fetchAllPages('gst-invoices', {
            fYear: values.fy || undefined,
            month: values.month || undefined,
            atmId: values.atm.trim() || undefined,
          })
        : Promise.resolve([]),
    [canView, values.fy, values.month, values.atm],
  )
  const maps = useApi(() => (canView ? fetchAllPages('gst-mappings', {}).catch(() => [] as FinRec[]) : Promise.resolve([])), [canView], {
    live: false,
  })

  const banks = useMemo(() => {
    const m = new Map<string, Bank>()
    // newest approved mapping per ATM wins (approved before anything else)
    const ordered = [...(maps.data ?? [])].sort(
      (a, b) =>
        Number(a.status === 'Approved') - Number(b.status === 'Approved') ||
        String(a.updatedAt ?? '').localeCompare(String(b.updatedAt ?? '')),
    )
    for (const x of ordered) {
      const atm = String(x.atmId ?? x.data.atmId ?? '').toUpperCase()
      if (!atm) continue
      m.set(atm, {
        accountNumber: x.data.accountNumber,
        bankName: x.data.bankName,
        ifscCode: x.data.ifscCode,
        beneficiary: x.data.legalBusinessName || x.data.franchiseeName,
      })
    }
    return m
  }, [maps.data])

  const vendors = useMemo(
    () => [...new Set((inv.data ?? []).map((r) => String(r.data.franchiseeName ?? '')).filter(Boolean))].sort(),
    [inv.data],
  )
  const rows = useMemo<Row[]>(
    () =>
      (inv.data ?? [])
        .filter(
          (r) =>
            (!values.vendor || r.data.franchiseeName === values.vendor) &&
            (!values.inv.trim() ||
              String(r.data.invoiceNumber ?? '')
                .toLowerCase()
                .includes(values.inv.trim().toLowerCase())),
        )
        .sort(
          (a, b) =>
            String(b.data.month ?? '').localeCompare(String(a.data.month ?? '')) ||
            String(a.atmId ?? '').localeCompare(String(b.atmId ?? '')),
        )
        .map((r) => ({ r, bank: banks.get(String(r.atmId ?? '').toUpperCase()) ?? {} })),
    [inv.data, banks, values.vendor, values.inv],
  )

  if (!canView)
    return (
      <Card>
        <EmptyState icon="lock" title="No access" description="Your role cannot view GST invoices (Finance › View)." />
      </Card>
    )

  const filtered = FILTERS.some((k) => values[k])
  const search = () => update({ ...draft, atm: draft.atm.trim().toUpperCase(), inv: draft.inv.trim() })
  const reset = () => {
    setDraft({ fy: '', month: '', atm: '', vendor: '', inv: '' })
    update({ fy: '', month: '', atm: '', vendor: '', inv: '' })
  }
  const download = () => {
    if (!rows.length) return toast.error('Nothing to download for these filters.')
    downloadCsv(
      `gst-invoice-data${values.month ? `-${values.month}` : values.fy ? `-${values.fy}` : ''}`,
      [
        'S.N.',
        'ATM ID',
        'Vendor Name',
        'Vendor GST No',
        'Invoice No.',
        'Invoice Date',
        'Invoice Month',
        'Basic Amount (₹)',
        'CGST (₹)',
        'CGST %',
        'SGST (₹)',
        'SGST %',
        'IGST (₹)',
        'IGST %',
        'Total (₹)',
        'Acc No.',
        'Beneficiary Name',
        'Bank Name',
        'IFSC Code',
        'UTR',
        'Processed Date',
      ],
      rows.map(({ r, bank }, i) => {
        const d = r.data
        const rt = rates(d)
        const rs = (p: unknown) => String(Number(p ?? 0) / 100)
        return [
          String(i + 1),
          r.atmId ?? '',
          d.franchiseeName ?? '',
          d.gstNumber ?? '',
          d.invoiceNumber ?? '',
          d.invoiceDate ?? '',
          d.month ?? '',
          rs(d.basicAmount),
          rs(d.cgst),
          String(rt.cgst),
          rs(d.sgst),
          String(rt.sgst),
          rs(d.igst),
          String(rt.igst),
          rs(d.invoiceAmount),
          bank.accountNumber ?? '',
          bank.beneficiary ?? '',
          bank.bankName ?? '',
          bank.ifscCode ?? '',
          utrOf(r),
          processedOf(r),
        ]
      }),
    )
  }
  const open = (r: FinRec) => navigate(`/finance/gst-invoices/${encodeURIComponent(r.recordId)}?source=report`)
  const getFile = (r: FinRec) => {
    const f = fileOf(r)
    if (f) downloadStored(f.fileId, f.name).catch((e) => toast.error('Could not download the invoice', errText(e)))
  }
  const sn = (x: Row) => rows.indexOf(x) + 1

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title="GST invoice data"
        info="View only. GST invoices of the franchise vendors with tax breakup, bank details and payment (UTR) status."
        singleLine
        breadcrumbs={[REPORTS_CRUMB, { label: 'GST invoice data' }]}
        actions={
          <Button variant="secondary" size="sm" icon="refresh" onClick={() => inv.reload()}>
            Refresh
          </Button>
        }
      />

      <Card className="mb-3 shrink-0">
        <CardHeader icon="filter" tone="brand" title="Filter" />
        <div className="grid gap-3 px-4 pb-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
          <Field label="Financial Year">
            <Select value={draft.fy} onChange={dset('fy')}>
              <option value="">All years</option>
              {fyOptions().map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Invoice Month">
            <Input type="month" value={draft.month} onChange={dset('month')} />
          </Field>
          <Field label="ATM ID">
            <Input
              value={draft.atm}
              onChange={dset('atm')}
              placeholder="ATM ID"
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && search()}
            />
          </Field>
          <Field label="Vendor Name">
            <Select value={draft.vendor} onChange={dset('vendor')}>
              <option value="">All vendors</option>
              {vendors.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </Field>
          <Field label="Invoice No.">
            <Input
              value={draft.inv}
              onChange={dset('inv')}
              placeholder="Invoice number"
              onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && search()}
            />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-4 pb-4">
          <Button size="sm" icon="search" onClick={search}>
            Search
          </Button>
          <Button variant="secondary" size="sm" icon="download" disabled={!rows.length} onClick={download}>
            Export CSV
          </Button>
          <Button variant="edit-outline" size="sm" icon="refresh" onClick={reset}>
            Reset
          </Button>
        </div>
      </Card>

      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        {inv.error && inv.data?.length ? (
          <Alert tone="error" className="m-3 mb-0 shrink-0">
            Could not refresh GST invoices: {inv.error}
          </Alert>
        ) : null}
        {inv.error && !inv.data?.length ? (
          <ErrorState message={`Could not load GST invoices: ${inv.error}`} onRetry={() => inv.reload()} />
        ) : (
          <DataTable
            numberFrom={(page - 1) * limit}
            loading={inv.loading && !inv.data}
            rows={rows.slice((page - 1) * limit, page * limit)}
            rowKey={(x: Row) => x.r.recordId}
            minWidth={2300}
            empty={
              <EmptyState
                icon={filtered ? 'search' : 'percent'}
                title={filtered ? 'No invoices match these filters' : 'No GST invoices yet'}
                description={filtered ? 'Try resetting the filters.' : 'GST invoices recorded in Finance show up here.'}
              />
            }
            columns={[
              { key: 'sn', header: 'S.N.', align: 'center', cell: (x: Row) => <span className="tabular-nums text-muted">{sn(x)}</span> },
              {
                key: 'atm',
                header: 'ATM ID',
                cell: (x: Row) => <span className="whitespace-nowrap font-medium text-ink">{x.r.atmId ?? '—'}</span>,
              },
              {
                key: 'vendor',
                header: 'Vendor Name',
                cell: (x: Row) => (
                  <span className="block max-w-[14rem] truncate" title={x.r.data.franchiseeName}>
                    {x.r.data.franchiseeName ?? '—'}
                  </span>
                ),
              },
              {
                key: 'gstin',
                header: 'Vendor GST No',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{x.r.data.gstNumber || '—'}</span>,
              },
              {
                key: 'inv',
                header: 'Invoice No.',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{x.r.data.invoiceNumber || '—'}</span>,
              },
              {
                key: 'date',
                header: 'Invoice Date',
                cell: (x: Row) => <span className="whitespace-nowrap">{day(x.r.data.invoiceDate)}</span>,
              },
              {
                key: 'month',
                header: 'Invoice Month',
                cell: (x: Row) => <span className="whitespace-nowrap">{monthLabel(x.r.data.month)}</span>,
              },
              {
                key: 'basic',
                header: 'Basic Amount (₹)',
                align: 'right',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{inr(x.r.data.basicAmount)}</span>,
              },
              {
                key: 'cgst',
                header: 'CGST',
                align: 'right',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{withPct(x.r.data.cgst, rates(x.r.data).cgst)}</span>,
              },
              {
                key: 'sgst',
                header: 'SGST',
                align: 'right',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{withPct(x.r.data.sgst, rates(x.r.data).sgst)}</span>,
              },
              {
                key: 'igst',
                header: 'IGST',
                align: 'right',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{withPct(x.r.data.igst, rates(x.r.data).igst)}</span>,
              },
              {
                key: 'total',
                header: 'Total (₹)',
                align: 'right',
                cell: (x: Row) => (
                  <span className="whitespace-nowrap font-medium tabular-nums text-ink">{inr(x.r.data.invoiceAmount)}</span>
                ),
              },
              {
                key: 'acc',
                header: 'Acc No.',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{x.bank.accountNumber || '—'}</span>,
              },
              {
                key: 'ben',
                header: 'Beneficiary Name',
                cell: (x: Row) => (
                  <span className="block max-w-[14rem] truncate" title={x.bank.beneficiary}>
                    {x.bank.beneficiary || '—'}
                  </span>
                ),
              },
              { key: 'bank', header: 'Bank Name', cell: (x: Row) => <span className="whitespace-nowrap">{x.bank.bankName || '—'}</span> },
              {
                key: 'ifsc',
                header: 'IFSC Code',
                cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{x.bank.ifscCode || '—'}</span>,
              },
              { key: 'utr', header: 'UTR', cell: (x: Row) => <span className="whitespace-nowrap tabular-nums">{utrOf(x.r) || '—'}</span> },
              {
                key: 'proc',
                header: 'Processed Date',
                cell: (x: Row) => <span className="whitespace-nowrap">{day(processedOf(x.r))}</span>,
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (x: Row) => (
                  <span className="flex gap-1 whitespace-nowrap">
                    <Button size="sm" icon="eye" onClick={() => open(x.r)} variant="brand-outline">
                      View
                    </Button>
                    {fileOf(x.r) ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="download"
                        aria-label="Download invoice"
                        title={`Download ${fileOf(x.r)!.name ?? 'invoice'}`}
                        onClick={() => getFile(x.r)}
                      >
                        Download
                      </Button>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        )}
        {rows.length ? (
          <Pagination page={page} limit={limit} total={rows.length} onPage={(p: number) => update({ page: p })} onLimit={setLimit} />
        ) : null}
      </Card>
    </div>
  )
}
