// /finance/payouts/accounts: Account mapping › Payout data (the Finance payout-account master, `/finance/payout-accounts`).
// Same as the current tab (which embedded the Finance "Payout" list): ATM ID / LOI code / PAN name / PAN no. / bank /
// status / account no. / IFSC filters applied with Search and cleared with Reset, S.N., 11 columns with the account
// number masked, CSV export of the filtered rows, delete with confirmation, rows per page, report mode
// (`?source=report` etc.: view only, no delete). Rows open a read-only detail dialog.
// Not carried over: the current list's "New payout record" and edit / view buttons pointed at /finance/payout/…,
// which the current app redirects to the Payouts overview (the old Finance payout record screens are retired).
import { useMemo, useState } from 'react'
import { useReportMode } from '@/lib/useReportMode'
import { downloadCsv } from '@/lib/export'
import { toast } from '@/lib/toast'
import { apiEnabled, finDelete } from '@/data/financeApi'
import { PAYOUT_STATUSES, maskAcc, payoutAccCfg, payoutStore, type PayoutRecord } from '@/data/financePayout'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  PIN_ACTIONS,
  CRISP_SCOPE,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  LinkButton,
  Modal,
  PageHeader,
  Pagination,
  Select,
} from '@/ds/ui'
import { FilterField, FiltersButton, FilterText, ListBar } from '@/ds/ListBar'
import { AreaTabs, PayoutDataNotice, dateTime } from './shared'
import { todayIso } from '@/lib/format'

type Filters = {
  atmId: string
  loiCode: string
  panName: string
  panNo: string
  bankName: string
  status: string
  accNo: string
  ifsc: string
}
const NONE: Filters = { atmId: '', loiCode: '', panName: '', panNo: '', bankName: '', status: '', accNo: '', ifsc: '' }
/** Filter-row controls (no field label: aria-label / title instead). */
function RowSel({
  label,
  value,
  onChange,
  options,
  all,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly string[]
  all: string
}) {
  return (
    <Select value={value} onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)} aria-label={label} title={label}>
      <option value="">{all}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {o}
        </option>
      ))}
    </Select>
  )
}

export default function PayoutData() {
  const { isReport } = useReportMode()
  const records = payoutStore.use()
  const [applied, setApplied] = useState<Filters>(NONE)
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [view, setView] = useState<PayoutRecord | null>(null)
  const [del, setDel] = useState<PayoutRecord | null>(null)
  const [busy, setBusy] = useState(false)
  // each filter applies as soon as it is chosen (docs/ui-design-system.md, section 5)
  const set = (k: keyof Filters) => (v: string) => {
    setApplied((f) => ({ ...f, [k]: v }))
    setPage(1)
  }

  const uniq = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort()
  const atmOptions = useMemo(() => uniq(records.map((r) => r.atmId)), [records])
  const loiOptions = useMemo(() => uniq(records.map((r) => r.loiCode)), [records])
  const bankOptions = useMemo(() => uniq(records.map((r) => r.bankName)), [records])
  const statusOptions = useMemo(() => uniq([...PAYOUT_STATUSES, ...records.map((r) => r.status)]), [records])

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        const a = applied
        if (a.atmId && r.atmId !== a.atmId) return false
        if (a.loiCode && r.loiCode !== a.loiCode) return false
        if (a.panName && !r.panName.toLowerCase().includes(a.panName.toLowerCase())) return false
        if (a.panNo && !r.panNo.toLowerCase().includes(a.panNo.toLowerCase())) return false
        if (a.bankName && r.bankName !== a.bankName) return false
        if (a.status && r.status !== a.status) return false
        if (a.accNo && !r.accNo.includes(a.accNo)) return false
        if (a.ifsc && !r.ifsc.toLowerCase().includes(a.ifsc.toLowerCase())) return false
        return true
      }),
    [records, applied],
  )
  const pageRows = filtered.slice((page - 1) * limit, page * limit)
  const anyApplied = Object.values(applied).some(Boolean)

  const reset = () => {
    setApplied(NONE)
    setPage(1)
  }
  const exportCsv = () => {
    downloadCsv(
      `Payout_Data_${todayIso()}`,
      [
        'S.N.',
        'Payout ID',
        'ATM ID',
        'LOI Code',
        'PAN Name',
        'PAN No.',
        'Acc. Name (Settlement)',
        'Acc. No. (Settlement)',
        'Bank Name',
        'IFSC',
        'Email Subject',
        'Status',
      ],
      filtered.map((r, i) => [
        String(i + 1),
        r.id,
        r.atmId,
        r.loiCode,
        r.panName,
        r.panNo,
        r.accName,
        r.accNo,
        r.bankName,
        r.ifsc,
        r.emailSubject,
        r.status,
      ]),
    )
    toast(`Exported ${filtered.length} payout records to CSV`)
  }
  const remove = async () => {
    if (!del) return
    const target = del
    payoutStore.set((all) => all.filter((p) => p.id !== target.id))
    if (apiEnabled) {
      setBusy(true)
      const ok = await finDelete(payoutAccCfg, target.id) // on failure the list is reloaded from the server
      setBusy(false)
      setDel(null)
      if (!ok) return
    } else setDel(null)
    toast('Record deleted')
  }

  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <AreaTabs current="/finance/payouts/accounts/beneficiaries" />
      <PayoutDataNotice />
      <PageHeader
        title={isReport ? 'Payout report' : 'Payout data'}
        breadcrumbs={
          isReport
            ? [{ label: 'Reports & MIS', to: '/reports' }]
            : [{ label: 'Payout bank accounts', to: '/finance/payouts/accounts/beneficiaries' }]
        }
        singleLine
        actions={
          <>
            {!isReport ? (
              <LinkButton to="/finance/payouts/accounts/beneficiaries" variant="brand-outline" size="sm" icon="landmark">
                Beneficiary accounts
              </LinkButton>
            ) : null}
            {!isReport ? (
              <LinkButton to="/finance/payouts/accounts/approvals" variant="brand-outline" size="sm" icon="listChecks">
                Approvals
              </LinkButton>
            ) : null}
          </>
        }
      />
      <Card className="flex min-h-72 flex-1 flex-col overflow-hidden">
        <ListBar
          count={filtered.length}
          of={records.length}
          noun={['record', 'records']}
          view={
            <span className="w-44 shrink-0">
              <RowSel label="Status" value={applied.status} onChange={set('status')} options={statusOptions} all="Any status" />
            </span>
          }
        >
          <FiltersButton
            cols={2}
            count={Object.entries(applied).filter(([k, v]) => k !== 'status' && v).length}
            onReset={() => {
              setApplied({ ...NONE, status: applied.status })
              setPage(1)
            }}
          >
            <FilterField label="ATM ID">
              <RowSel label="ATM ID" value={applied.atmId} onChange={set('atmId')} options={atmOptions} all="Any ATM ID" />
            </FilterField>
            <FilterField label="LOI code">
              <RowSel label="LOI code" value={applied.loiCode} onChange={set('loiCode')} options={loiOptions} all="Any LOI code" />
            </FilterField>
            <FilterField label="PAN name">
              <FilterText value={applied.panName} onCommit={set('panName')} placeholder="PAN name" aria-label="PAN name" />
            </FilterField>
            <FilterField label="PAN no.">
              <FilterText value={applied.panNo} onCommit={set('panNo')} placeholder="PAN no." aria-label="PAN no." />
            </FilterField>
            <FilterField label="Bank">
              <RowSel label="Bank" value={applied.bankName} onChange={set('bankName')} options={bankOptions} all="Any bank" />
            </FilterField>
            <FilterField label="Account no.">
              <FilterText value={applied.accNo} onCommit={set('accNo')} placeholder="Account no." aria-label="Account no." />
            </FilterField>
            <FilterField label="IFSC">
              <FilterText value={applied.ifsc} onCommit={set('ifsc')} placeholder="IFSC" aria-label="IFSC" />
            </FilterField>
          </FiltersButton>
          <Button variant="secondary" size="sm" icon="download" onClick={exportCsv} disabled={!filtered.length}>
            Export CSV
          </Button>
        </ListBar>
        <DataTable
          numberFrom={(page - 1) * limit}
          rows={pageRows}
          rowKey={(r: PayoutRecord) => r.id}
          onRowClick={(r: PayoutRecord) => setView(r)}
          minWidth={1500}
          empty={
            <EmptyState
              icon={anyApplied ? 'search' : 'fileText'}
              title="No records found"
              description={isReport ? 'No matching payout records found for the applied report filters.' : 'Try adjusting your filters.'}
              action={
                anyApplied ? (
                  <Button icon="refresh" variant="edit-outline" size="sm" onClick={reset}>
                    Reset filters
                  </Button>
                ) : null
              }
            />
          }
          columns={[
            {
              key: 'sn',
              header: 'S.N.',
              cell: (r: PayoutRecord) => <span className="text-muted tabular-nums">{(page - 1) * limit + pageRows.indexOf(r) + 1}</span>,
            },
            {
              key: 'atm',
              header: 'ATM ID',
              cell: (r: PayoutRecord) => <span className="font-semibold whitespace-nowrap text-brand-700">{r.atmId || '—'}</span>,
            },
            {
              key: 'loi',
              header: 'LOI code',
              cell: (r: PayoutRecord) => <span className="font-mono text-xs whitespace-nowrap">{r.loiCode || '—'}</span>,
            },
            {
              key: 'pn',
              header: 'PAN name',
              cell: (r: PayoutRecord) => (
                <span className="block max-w-48 truncate" title={r.panName}>
                  {r.panName || '—'}
                </span>
              ),
            },
            {
              key: 'pan',
              header: 'PAN no.',
              cell: (r: PayoutRecord) => <span className="font-mono text-xs whitespace-nowrap">{r.panNo || '—'}</span>,
            },
            {
              key: 'an',
              header: 'Acc. Name (Settlement)',
              cell: (r: PayoutRecord) => (
                <span className="block max-w-48 truncate" title={r.accName}>
                  {r.accName || '—'}
                </span>
              ),
            },
            {
              key: 'acc',
              header: 'Acc. No. (Settlement)',
              cell: (r: PayoutRecord) => <span className="font-mono text-xs whitespace-nowrap">{maskAcc(r.accNo) || '—'}</span>,
            },
            { key: 'bank', header: 'Bank', cell: (r: PayoutRecord) => <span className="whitespace-nowrap">{r.bankName || '—'}</span> },
            {
              key: 'ifsc',
              header: 'IFSC',
              cell: (r: PayoutRecord) => <span className="font-mono text-xs whitespace-nowrap uppercase">{r.ifsc || '—'}</span>,
            },
            {
              key: 'mail',
              header: 'Email subject',
              cell: (r: PayoutRecord) => (
                <span className="block max-w-[220px] truncate" title={r.emailSubject}>
                  {r.emailSubject || '—'}
                </span>
              ),
            },
            { key: 'st', header: 'Status', cell: (r: PayoutRecord) => <StatusBadge value={r.status || 'Active'} /> },
            {
              key: 'act',
              header: 'Actions',
              ...PIN_ACTIONS,
              cell: (r: PayoutRecord) => (
                <span className="flex gap-1">
                  <Button
                    variant="brand-outline"
                    size="sm"
                    icon="eye"
                    aria-label={`View ${r.id}`}
                    title="View record"
                    onClick={() => setView(r)}
                  >
                    View
                  </Button>
                  {!isReport ? (
                    <Button
                      variant="danger-outline"
                      size="sm"
                      icon="trash"
                      aria-label={`Delete ${r.id}`}
                      title="Delete"
                      onClick={() => setDel(r)}
                    >
                      Delete
                    </Button>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
        {filtered.length ? (
          <Pagination
            page={page}
            limit={limit}
            total={filtered.length}
            onPage={setPage}
            onLimit={(n: number) => {
              setLimit(n)
              setPage(1)
            }}
            limits={[10, 20, 50, 100]}
          />
        ) : null}
      </Card>

      {view ? (
        <Modal
          title={`${view.id} · ${view.atmId || '—'}`}
          description={view.panName}
          onClose={() => setView(null)}
          size="lg"
          footer={
            <Button icon="x" variant="secondary" onClick={() => setView(null)}>
              Close
            </Button>
          }
        >
          <DetailList
            className="-mx-4"
            items={[
              { label: 'S.N.', value: view.sn },
              { label: 'LOI code', value: view.loiCode },
              { label: 'ATM ID', value: view.atmId },
              { label: 'PAN name', value: view.panName },
              { label: 'PAN no.', value: view.panNo },
              { label: 'Acc. Name (Settlement)', value: view.accName },
              { label: 'Acc. Number (Settlement)', value: maskAcc(view.accNo) },
              { label: 'Bank', value: view.bankName },
              { label: 'IFSC (Settlement)', value: view.ifsc },
              { label: 'Email subject', value: view.emailSubject },
              { label: 'Status', value: view.status || 'Active' },
              {
                label: 'Last updated',
                value: view.updatedAt ? `${dateTime(view.updatedAt)}${view.updatedBy ? ` · ${view.updatedBy}` : ''}` : undefined,
              },
            ]}
          />
        </Modal>
      ) : null}
      <ConfirmDialog
        open={Boolean(del)}
        title="Delete payout account?"
        description={del ? `Are you sure you want to delete payout account for ${del.panName || del.atmId}?` : ''}
        confirmLabel="Delete"
        busy={busy}
        onConfirm={remove}
        onClose={() => setDel(null)}
      />
    </div>
  )
}
