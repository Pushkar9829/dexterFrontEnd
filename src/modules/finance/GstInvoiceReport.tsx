// MIS & Reports › GST invoice data (`/finance/gst/invoice-report`), client 14.12.2026 and 23.12.2026: every GST invoice
// with every field of its form, its payment and its approval. Source: the GST invoice register (/finance/gst-invoices);
// the vendor's bank details come from the franchise's GST mapping (/finance/gst-mappings) by ATM.
// View only: a row opens the invoice read-only, and the invoice file (signed copy, else the system copy) can be downloaded.
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, EmptyState } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useCanIn } from '@/lib/guard'
import { useApi } from '@/lib/useApi'
import { countOf, distinct, totalOf } from '@/modules/reports/ReportAnalytics'
import { MisReport, count, money, onDay, type MisColumn } from '@/modules/reports/MisReport'
import { columnsOf } from './FinanceMis'
import { downloadStored, errText, fetchAllPages, monthLabel, statusLabel, type FinRec } from './lib'
import { reg } from './registers'

type Bank = { accountNumber?: string; beneficiary?: string; bankName?: string; ifscCode?: string }

/** CGST / SGST / IGST rates of an invoice: its own rates when stored, else from the GST rate and inter-state flag. */
function rates(d: Record<string, any>) {
  if (d.gstRatePct == null && d.cgstRatePct == null && d.igstRatePct == null) return {}
  const total = Number(d.gstRatePct ?? 0)
  const inter = d.interState === true || d.interState === 'true' || (Number(d.igst ?? 0) > 0 && !Number(d.cgst ?? 0))
  return {
    cgst: d.cgstRatePct ?? (inter ? 0 : total / 2),
    sgst: d.sgstRatePct ?? (inter ? 0 : total / 2),
    igst: d.igstRatePct ?? (inter ? total : 0),
  }
}
/** form fields the report's own first columns already show under their report names */
const ON_LEAD = ['month', 'franchiseeName', 'gstNumber', 'basicAmount', 'invoiceAmount', 'netAmount', 'utrNumber', 'paymentDate']
const rs = (v: unknown) => (v == null || v === '' ? '' : money(Number(v) / 100))
const tax = (v: unknown, pct?: number) => (rs(v) ? `${rs(v)}${pct == null ? '' : ` (${Number(pct)}%)`}` : '')
/** Invoice file: the franchise's signed copy, else the system-generated original. */
const fileOf = (r: FinRec): { fileId: string; name?: string } | undefined =>
  r.ext?.signed?.fileId ? r.ext.signed : r.ext?.original?.fileId ? r.ext.original : undefined
const lastPayment = (r: FinRec) => {
  const pays = ((r.ext?.payments ?? []) as { date?: string; utr?: string; voided?: unknown }[]).filter((p) => !p.voided)
  return pays[pays.length - 1]
}
const value = (r: FinRec) => (Number(r.data.invoiceAmount) || 0) / 100

export default function GstInvoiceReport() {
  const allow = useCanIn('Finance')
  const navigate = useNavigate()
  const toast = useToast()
  const canView = allow('View')
  const inv = useApi(
    async () =>
      canView
        ? (await fetchAllPages('gst-invoices', {})).sort(
            (a, b) =>
              String(b.data.month ?? '').localeCompare(String(a.data.month ?? '')) ||
              String(a.atmId ?? '').localeCompare(String(b.atmId ?? '')),
          )
        : [],
    [canView],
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
      if (atm)
        m.set(atm, {
          accountNumber: x.data.accountNumber,
          bankName: x.data.bankName,
          ifscCode: x.data.ifscCode,
          beneficiary: x.data.legalBusinessName || x.data.franchiseeName,
        })
    }
    return m
  }, [maps.data])

  if (!canView)
    return (
      <Card>
        <EmptyState icon="lock" title="No access" description="Your role cannot view GST invoices (Finance › View)." />
      </Card>
    )

  const bank = (r: FinRec) => banks.get(String(r.atmId ?? '').toUpperCase()) ?? {}
  const status = (r: FinRec) => statusLabel(r.status, 'gst-invoices')
  const right = (header: string, text: (r: FinRec) => string): MisColumn<FinRec> => ({ header, text, align: 'right' })
  const lead: MisColumn<FinRec>[] = [
    { header: 'ATM ID', text: (r) => r.atmId ?? '' },
    { header: 'Vendor Name', text: (r) => r.data.franchiseeName ?? '', wide: true },
    { header: 'Vendor GST No', text: (r) => r.data.gstNumber ?? '' },
    { header: 'Invoice No.', text: (r) => r.data.invoiceNumber ?? '' },
    { header: 'Invoice Date', text: (r) => onDay(r.data.invoiceDate) },
    { header: 'Invoice Month', text: (r) => (r.data.month ? monthLabel(r.data.month) : '') },
    right('Basic Amount (₹)', (r) => rs(r.data.basicAmount)),
    right('CGST', (r) => tax(r.data.cgst, rates(r.data).cgst)),
    right('SGST', (r) => tax(r.data.sgst, rates(r.data).sgst)),
    right('IGST', (r) => tax(r.data.igst, rates(r.data).igst)),
    right('Total (₹)', (r) => rs(r.data.invoiceAmount)),
    { header: 'Acc No.', text: (r) => bank(r).accountNumber ?? '' },
    { header: 'Beneficiary Name', text: (r) => bank(r).beneficiary ?? '', wide: true },
    { header: 'Bank Name', text: (r) => bank(r).bankName ?? '' },
    { header: 'IFSC Code', text: (r) => bank(r).ifscCode ?? '' },
    { header: 'UTR', text: (r) => String(r.data.utrNumber ?? lastPayment(r)?.utr ?? '') },
    { header: 'Processed Date', text: (r) => onDay(r.data.paymentDate ?? lastPayment(r)?.date) },
    {
      header: 'Invoice file',
      text: (r) => fileOf(r)?.name ?? '',
      cell: (r) => {
        const f = fileOf(r)
        return f ? (
          <Button
            size="sm"
            variant="brand-outline"
            icon="download"
            title={f.name}
            onClick={() => downloadStored(f.fileId, f.name).catch((e) => toast.error('Could not download the invoice', errText(e)))}
          >
            Download
          </Button>
        ) : (
          <span className="text-subtle">—</span>
        )
      },
    },
    { header: 'Record', text: (r) => r.recordId },
    { header: 'Approval', text: status },
    right('Net payable', (r) => rs(r.data.netAmount)),
    right('Paid amount', (r) => rs(r.data.paidAmount)),
    right('Outstanding', (r) => (r.data.netAmount == null ? '' : rs(Math.max(0, r.data.netAmount - (r.data.paidAmount ?? 0))))),
  ]
  return (
    <MisReport<FinRec>
      title="GST invoice data"
      info="Every GST invoice of the franchise vendors with its tax, bank details, payment (UTR) and approval. View only."
      file="gst-invoice-data"
      noun={['invoice', 'invoices']}
      load={{ data: inv.data, error: inv.error, loading: inv.loading, reload: () => inv.reload() }}
      columns={columnsOf(reg('gst-invoices'), lead, ON_LEAD)}
      canExport
      rowKey={(r) => r.recordId}
      onOpen={(r) => navigate(`/finance/gst-invoices/${encodeURIComponent(r.recordId)}?source=report`)}
      date={(r) => r.data.invoiceDate}
      dateLabel="Invoice date"
      sum={value}
      trend="Invoice value"
      search={(r) => [r.recordId, r.atmId, r.siteId, r.data.franchiseeName, r.data.invoiceNumber, r.data.gstNumber, r.data.utrNumber]}
      searchHint="Search vendor, ATM, invoice, UTR"
      filters={[
        { key: 'status', label: 'Approval', any: 'All statuses', of: status, bar: true },
        { key: 'fy', label: 'Financial Year', any: 'All years', of: (r) => r.data.fYear },
        { key: 'month', label: 'Invoice Month', any: 'All months', of: (r) => (r.data.month ? monthLabel(r.data.month) : null) },
        { key: 'atm', label: 'ATM ID', any: 'All ATMs', of: (r) => r.atmId },
        { key: 'vendor', label: 'Vendor Name', any: 'All vendors', of: (r) => r.data.franchiseeName },
        { key: 'state', label: 'State', any: 'All states', of: (r) => r.data.state },
        { key: 'pay', label: 'Payment status', any: 'All', of: (r) => r.data.paymentStatus },
        { key: 'inv', label: 'Invoice status', any: 'All', of: (r) => r.data.invoiceStatus },
      ]}
      facts={(rows) => [
        { label: 'Invoices', value: count(rows.length), icon: 'receipt' },
        { label: 'Invoice value', value: totalOf(rows, value), icon: 'banknote', hint: 'With GST' },
        { label: 'Taxable value', value: totalOf(rows, (r) => (Number(r.data.basicAmount) || 0) / 100), icon: 'fileText' },
        {
          label: 'GST',
          value: totalOf(rows, (r) => ['cgst', 'sgst', 'igst'].reduce((s, k) => s + (Number(r.data[k]) || 0), 0) / 100),
          icon: 'percent',
        },
        { label: 'Paid', value: countOf(rows, (r) => r.data.paymentStatus === 'Paid'), icon: 'checkCircle' },
        { label: 'Not paid', value: countOf(rows, (r) => r.data.paymentStatus !== 'Paid'), icon: 'clock', tone: 'warning' },
        { label: 'Vendors', value: distinct(rows, (r) => r.data.franchiseeName), icon: 'users' },
        { label: 'ATMs', value: distinct(rows, (r) => r.atmId), icon: 'atm' },
      ]}
      groups={[
        { title: 'Payment status', icon: 'wallet', by: (r) => r.data.paymentStatus, pick: 'pay' },
        { title: 'Invoice status', icon: 'listChecks', by: (r) => r.data.invoiceStatus, pick: 'inv' },
        { title: 'Approval', icon: 'shield', by: status, pick: 'status' },
        { title: 'Invoice value by vendor', icon: 'users', by: (r) => r.data.franchiseeName, sum: value, pick: 'vendor' },
        { title: 'Invoice value by state', icon: 'mapPin', by: (r) => r.data.state, sum: value, pick: 'state' },
      ]}
    />
  )
}
