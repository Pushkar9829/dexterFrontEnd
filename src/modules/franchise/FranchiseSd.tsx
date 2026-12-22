import { useEffect } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { fetchAll } from '@/data/bizApi'
import { downloadCsv } from '@/lib/export'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, Alert, Badge, Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Loading, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, rupees } from '@/lib/dates'
import { csvDate, maskTail, sdListLink, useRights, type ApiFranchise } from './shared'
import { TIER_CODE } from '@/data/network'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// Security deposits of one franchise (/franchise/master-data/:id/sd).
//
// The current screen is a browser-only grid (dexter.sd.v1) that starts from generated sample values and is never sent
// to the server. The server's SD register (Finance › Security deposits, GET /finance/security-deposits) holds the real
// deposits, so v2 lists this franchise's deposits from there with the same columns (site, ATM, franchisee, cash live
// date, HPY account, payment type, payment date / time, TXN, amount, bank, holder, account, IFSC) plus status, and
// adding / editing goes through the register (maker-checker, Finance rights). `?edit=1` opens the register.
// Without a backend the current screen is shown.

type SdRecord = {
  recordId: string
  status: string
  siteId?: string
  atmId?: string
  frId?: string
  createdAt?: string
  data: {
    franchiseeName?: string
    franchiseeNo?: string
    cashLiveDate?: string
    hpyAccount?: string
    paymentType?: string
    paymentDate?: string
    transactionDate?: string
    transferTime?: string
    txnNumber?: string
    amount?: number
    frBankName?: string
    accountHolder?: string
    frAccount?: string
    frIfsc?: string
    depositCategory?: string
    receiptNo?: string
    sdStatus?: string
  }
}

export default function FranchiseSdPage() {
  if (!apiEnabled) return <NeedsBackend />
  return <FranchiseSd />
}

function FranchiseSd() {
  const { id = '' } = useParams()
  const frId = decodeURIComponent(id)
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const allowFin = useRights('Finance')
  const fr = useApi(() => get<ApiFranchise>(`/franchises/${encodeURIComponent(frId)}`), [frId])
  const list = useApi(() => fetchAll<SdRecord>('/finance/security-deposits', { frId }), [frId])
  const register = sdListLink(frId)

  // Deep link `?edit=1` (current app: open the grid in edit mode) → the register, where deposits are edited.
  useEffect(() => {
    if (params.get('edit') === '1') navigate(register, { replace: true })
  }, [params, navigate, register])

  if (fr.error && !fr.data)
    return (
      <div>
        <PageHeader title={frId} breadcrumbs={[{ label: 'Master data', to: '/franchise/master-data' }]} />
        <ErrorState title="Franchise not found or could not be loaded" message={fr.error} onRetry={fr.reload} />
      </div>
    )
  if (!fr.data) return <Loading />
  const f = fr.data
  const rows = list.data ?? []

  const exportCsv = () => {
    if (!rows.length) return void toast.info('No records to export')
    downloadCsv(
      `${f.frId}-security-deposits-${csvDate()}`,
      [
        'S.N.',
        'Record',
        'Site ID',
        'ATM ID',
        'Franchisee name',
        'Franchisee no.',
        'Cash live date',
        'HPY account',
        'Payment type',
        'Transaction date',
        'Transfer time',
        'TXN number',
        'Amount (INR)',
        'FR bank',
        'Account holder',
        'FR account (last 4)',
        'FR IFSC',
        'Deposit status',
        'Status',
      ],
      rows.map((r, i) => [
        String(i + 1),
        r.recordId,
        r.siteId ?? '',
        r.atmId ?? '',
        r.data.franchiseeName ?? '',
        r.data.franchiseeNo ?? '',
        r.data.cashLiveDate ?? '',
        r.data.hpyAccount ?? '',
        r.data.paymentType ?? '',
        r.data.transactionDate ?? r.data.paymentDate ?? '',
        r.data.transferTime ?? '',
        r.data.txnNumber ?? '',
        r.data.amount != null ? String(r.data.amount / 100) : '',
        r.data.frBankName ?? '',
        r.data.accountHolder ?? '',
        (r.data.frAccount ?? '').slice(-4),
        r.data.frIfsc ?? '',
        r.data.sdStatus ?? '',
        r.status,
      ]),
    )
    toast.success(`${rows.length} record(s) exported`)
  }

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title="Security deposits"
        breadcrumbs={[
          { label: 'Master data', to: '/franchise/master-data' },
          { label: f.name, to: `/franchise/master-data/${encodeURIComponent(f.frId)}` },
        ]}
        meta={<Badge tone="indigo">{TIER_CODE[f.tier]}</Badge>}
        actions={
          <>
            <Button variant="secondary" size="sm" icon="download" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button variant="brand-outline" size="sm" icon="externalLink" onClick={() => navigate(register)}>
              Open SD register
            </Button>
            {allowFin('Create') ? (
              <Button size="sm" icon="plus" onClick={() => navigate('/finance/sd/new')}>
                Add deposit
              </Button>
            ) : null}
          </>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted tabular-nums">
        {f.frId} · {f.code} · {f.city}, {f.state} — SD payment fields and franchise bank details.
      </p>
      <Alert tone="info" className="mb-3">
        These are the deposits recorded in Finance › Security deposits. The previous SD grid on this page kept its values in this browser
        only (with generated sample values) and never reached the server; deposits are now added and edited in the SD register, with checker
        approval.
      </Alert>

      <Card className="flex flex-col overflow-hidden">
        <CardHeader title="SD payments" icon="banknote" action={list.data ? <Badge>{rows.length}</Badge> : null} />
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            loading={list.loading && !list.data}
            rows={rows}
            rowKey={(r: SdRecord) => r.recordId}
            onRowClick={(r: SdRecord) => navigate(`/finance/sd/${encodeURIComponent(r.recordId)}`)}
            minWidth={1500}
            empty={
              <EmptyState
                icon="banknote"
                title="No security deposits recorded"
                description="Deposits for this franchise's sites show here once they are entered in the SD register."
                action={
                  allowFin('Create') ? (
                    <Button size="sm" icon="plus" onClick={() => navigate('/finance/sd/new')}>
                      Add deposit
                    </Button>
                  ) : null
                }
              />
            }
            columns={[
              { key: 'sn', header: 'S.N.', cell: (r: SdRecord) => <span className="text-muted tabular-nums">{rows.indexOf(r) + 1}</span> },
              {
                key: 'rec',
                header: 'Record',
                cell: (r: SdRecord) => (
                  <Link
                    to={`/finance/sd/${encodeURIComponent(r.recordId)}`}
                    className="font-medium text-brand-700 tabular-nums hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {r.recordId}
                  </Link>
                ),
              },
              { key: 'site', header: 'Site ID', cell: (r: SdRecord) => <span className="whitespace-nowrap">{r.siteId ?? '—'}</span> },
              { key: 'atm', header: 'ATM ID', cell: (r: SdRecord) => <span className="font-mono text-label">{r.atmId ?? '—'}</span> },
              {
                key: 'fn',
                header: 'Franchisee',
                cell: (r: SdRecord) => (
                  <span className="block">
                    <span className="block max-w-[12rem] truncate">{r.data.franchiseeName ?? '—'}</span>
                    <span className="block text-caption text-muted">{r.data.franchiseeNo}</span>
                  </span>
                ),
              },
              {
                key: 'live',
                header: 'Cash live',
                cell: (r: SdRecord) => (
                  <span className="whitespace-nowrap">{r.data.cashLiveDate ? fmtDate(r.data.cashLiveDate) : '—'}</span>
                ),
              },
              { key: 'hpy', header: 'HPY account', cell: (r: SdRecord) => r.data.hpyAccount ?? '—' },
              { key: 'pt', header: 'Payment type', cell: (r: SdRecord) => r.data.paymentType ?? '—' },
              {
                key: 'pd',
                header: 'Transaction date',
                cell: (r: SdRecord) => (
                  <span className="whitespace-nowrap">
                    {(r.data.transactionDate ?? r.data.paymentDate) ? fmtDate((r.data.transactionDate ?? r.data.paymentDate)!) : '—'}
                    {r.data.transferTime ? ` · ${r.data.transferTime}` : ''}
                  </span>
                ),
              },
              {
                key: 'txn',
                header: 'TXN number',
                cell: (r: SdRecord) => <span className="font-mono text-label">{r.data.txnNumber ?? '—'}</span>,
              },
              {
                key: 'amt',
                header: 'Amount',
                align: 'right',
                cell: (r: SdRecord) => <b className="tabular-nums">{rupees(r.data.amount)}</b>,
              },
              { key: 'bank', header: 'FR bank', cell: (r: SdRecord) => r.data.frBankName ?? '—' },
              {
                key: 'holder',
                header: 'Account holder',
                cell: (r: SdRecord) => <span className="block max-w-[12rem] truncate">{r.data.accountHolder ?? '—'}</span>,
              },
              {
                key: 'acc',
                header: 'FR account',
                cell: (r: SdRecord) => <span className="tabular-nums">{maskTail(r.data.frAccount)}</span>,
              },
              { key: 'ifsc', header: 'FR IFSC', cell: (r: SdRecord) => r.data.frIfsc ?? '—' },
              { key: 'sd', header: 'Deposit', cell: (r: SdRecord) => r.data.sdStatus ?? '—' },
              { key: 'st', header: 'Status', cell: (r: SdRecord) => <StatusBadge value={r.status} /> },
            ]}
          />
        )}
      </Card>
    </div>
  )
}
