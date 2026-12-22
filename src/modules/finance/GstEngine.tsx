// GST engine screens — tabs of the GST page next to Invoices and GST mapping (registers.tsx GROUPS.gst):
//   Monthly run   fetch the month's approved payout (or upload the payout file + PDF statement) → invoices / exceptions
//   Exceptions    failed match checks: re-check, override (with corrected amount) or dismiss, always with a reason
//   Payments      approved invoices: several partial payments (UTR, date, amount, proof), outstanding, reversal
//   Dispatch log  automatic GST invoice e-mails: recipients, CC, template version, status, failure, re-send
// Rights mirror the server: Finance View to look, Create to run, Edit to record payments / re-check, Approve to
// override, dismiss, reverse a payment or re-send an e-mail.
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { api, get, post, uploadFile } from '@/lib/api'
import { useCanIn } from '@/lib/guard'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_CARD,
  PIN_ACTIONS,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { ListBar } from '@/ds/ListBar'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { day, errText, inr, monthLabel, todayIso } from './lib'
import { GroupTabs } from './RegisterList'
import { Strip, StripItem } from '@/ds/Strip'
import { reg } from './registers'
import { MoneyInput } from '@/ds/RupeeInput'

type Issue = { kind: string; detail: string }
type Run = {
  runId: string
  month: string
  fy: string
  source: 'payout' | 'upload'
  rows: number
  generated: number
  skipped: number
  exceptions: number
  invoiceIds: string[]
  skippedRows: { atmId: string; reason: string }[]
  byName: string
  createdAt: string
  payoutFileId?: string
  statementFileId?: string
}
type Exc = {
  excId: string
  runId: string
  month: string
  atmId: string
  siteId?: string
  frId?: string
  frName?: string
  issues: Issue[]
  row: { amount?: number; pan?: string; gstin?: string }
  status: 'Open' | 'Resolved' | 'Overridden' | 'Dismissed'
  resolution?: { action: string; reason: string; byName: string; at: string; invoiceId?: string }
  createdAt: string
}
type Pay = {
  paymentId: string
  amount: number
  date: string
  utr: string
  proofFileId?: string
  note?: string
  byName?: string
  legacy?: boolean
  voided?: { reason: string; byName: string; at: string }
}
type PayRow = {
  recordId: string
  atmId?: string
  frId?: string
  data: Record<string, any>
  ext?: Record<string, any>
  payments: Pay[]
  pay: {
    net: number
    paid: number
    outstanding: number
    status: 'Unpaid' | 'Partially paid' | 'Paid'
    reconciled: boolean
    reconciledAt?: string
    reconciledBy?: string
  }
}
type Dispatch = {
  dispatchId: string
  recordId: string
  version: number
  trigger: 'Auto' | 'Resend'
  reason?: string
  atmId?: string
  month?: string
  to: string[]
  cc: string[]
  subject: string
  templateCode: string
  templateVersion: number
  attachment?: { name: string; kind: string }
  status: 'Queued' | 'Sent' | 'Failed'
  error?: string
  retryCount: number
  sentAt?: string
  byName: string
  createdAt: string
}
type Summary = Record<string, number>

const prevMonth = () => {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
const invLink = (id: string) => (
  <Link
    to={`/finance/gst-invoices/${encodeURIComponent(id)}`}
    className="font-medium tabular-nums text-brand hover:underline"
    onClick={(e) => e.stopPropagation()}
  >
    {id}
  </Link>
)

async function exportList(format: 'csv' | 'xlsx', query: Record<string, string>) {
  const q = new URLSearchParams({ format, ...Object.fromEntries(Object.entries(query).filter(([, v]) => v)) }).toString()
  const res = await api<Response>(`/finance/gst/export?${q}`, { raw: true })
  if (!res.ok) throw new Error('Export failed')
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = `gst-invoices${query.month ? `-${query.month}` : ''}.${format}`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
async function openFile(fileId: string) {
  const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
  if (!res.ok) throw new Error('The file could not be opened')
  window.open(URL.createObjectURL(await res.blob()), '_blank', 'noopener')
}

/** Header + the GST tabs + server CSV / Excel export of the GST list. */
function Shell({
  tabKey,
  title,
  meta,
  actions,
  exportQuery = {},
  children,
}: {
  tabKey: string
  title: string
  meta?: ReactNode
  actions?: ReactNode
  exportQuery?: Record<string, string>
  children: ReactNode
}) {
  const allow = useCanIn('Finance')
  const toast = useToast()
  const [busy, setBusy] = useState('')
  const exp = (f: 'csv' | 'xlsx') => {
    setBusy(f)
    exportList(f, exportQuery)
      .catch((e) => toast.error('Export failed', errText(e)))
      .finally(() => setBusy(''))
  }
  return (
    <div data-fill data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        breadcrumbs={[{ label: 'GST Monthly Invoice & Dispatch Details', to: '/finance/gst-invoices' }]}
        meta={meta}
        singleLine
        actions={
          <>
            {actions}
            {allow('View') ? (
              <>
                <Button variant="secondary" size="sm" icon="download" loading={busy === 'csv'} onClick={() => exp('csv')}>
                  GST list CSV
                </Button>
                <Button variant="secondary" size="sm" icon="download" loading={busy === 'xlsx'} onClick={() => exp('xlsx')}>
                  GST list Excel
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <GroupTabs cfg={{ ...reg('gst-invoices'), key: tabKey }} />
      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">{children}</div>
    </div>
  )
}

// ── Monthly run ──────────────────────────────────────────────────────────
export function GstMonthlyRun() {
  const allow = useCanIn('Finance')
  const toast = useToast()
  const [month, setMonth] = useState(prevMonth())
  const runs = useApi(() => get<{ items: Run[] }>('/finance/gst/runs'))
  const preview = useApi(() => get<{ rows: number; amount: number; franchises: number }>('/finance/gst/payout-preview', { month }), [month])
  const sum = useApi(() => get<Summary>('/finance/gst/summary', { month }), [month])
  const [source, setSource] = useState<'payout' | 'upload'>('payout')
  const [payoutFile, setPayoutFile] = useState<File | null>(null)
  const [statement, setStatement] = useState<File | null>(null)
  const [busy, setBusy] = useState('')
  const [last, setLast] = useState<Run | null>(null)

  const run = async () => {
    setBusy('run')
    try {
      let body: Record<string, unknown> = { month, source }
      if (source === 'upload') {
        if (!payoutFile) throw new Error('Choose the payout file (CSV)')
        const up = await uploadFile(payoutFile, { purpose: 'payout-file', entity: 'FinanceRecord', ref: `GST ${month}` })
        body = { ...body, csv: await payoutFile.text(), payoutFileId: up.fileId }
      }
      if (statement)
        body.statementFileId = (
          await uploadFile(statement, { purpose: 'payout-file', entity: 'FinanceRecord', ref: `GST ${month}` })
        ).fileId
      const r = await post<Run>('/finance/gst/runs', body)
      setLast(r)
      toast.success(`GST run ${r.runId}`, `${r.generated} invoice(s) generated, ${r.exceptions} exception(s), ${r.skipped} skipped`)
      runs.reload()
      sum.reload()
    } catch (e) {
      toast.error('GST run failed', errText(e))
    } finally {
      setBusy('')
    }
  }
  const task = async () => {
    setBusy('task')
    try {
      const r = await post<{ created: boolean; taskId?: string }>('/finance/gst/tasks', { month })
      toast.success(r.created ? `Task ${r.taskId ?? ''} created` : 'The task for this month already exists')
    } catch (e) {
      toast.error('Could not create the task', errText(e))
    } finally {
      setBusy('')
    }
  }
  const s = sum.data
  return (
    <Shell
      tabKey="gst-monthly"
      title="Monthly run"
      exportQuery={{ month }}
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={() => (runs.reload(), sum.reload(), preview.reload())}>
          Refresh
        </Button>
      }
    >
      {/* the month's figures: one slim strip */}
      <Strip>
        <StripItem label="GST invoices" value={s ? String(s.total) : sum.loading ? '…' : '—'} />
        <StripItem label="Pending at franchise" value={s ? String(s.pendingAtFranchise) : '—'} warn={!!s?.pendingAtFranchise} />
        <StripItem label="Pending at Finance" value={s ? String(s.pendingAtFinance) : '—'} warn={!!s?.pendingAtFinance} />
        <StripItem label="Pending at Admin" value={s ? String(s.pendingAtAdmin) : '—'} warn={!!s?.pendingAtAdmin} />
        <StripItem
          label="Open exceptions"
          to="/finance/gst-invoices/exceptions"
          value={s ? String(s.openExceptions) : '—'}
          danger={!!s?.openExceptions}
        />
        <StripItem
          label="E-mail sent / failed"
          to="/finance/gst-invoices/dispatch-log"
          value={s ? `${s.emailSent} / ${s.emailFailed}` : '—'}
          danger={!!s?.emailFailed}
        />
        <StripItem label="Partially paid" to="/finance/gst-invoices/payments" value={s ? String(s.partiallyPaid) : '—'} />
        <StripItem label="Outstanding" value={s ? inr(s.outstanding) : '—'} />
      </Strip>
      <Card className="shrink-0 p-3">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Billing month" htmlFor="gst-month">
            <Input
              id="gst-month"
              type="month"
              className="w-44!"
              value={month}
              max={todayIso().slice(0, 7)}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMonth(e.target.value)}
            />
          </Field>
          <Field label="Payout data" htmlFor="gst-src">
            <Select
              id="gst-src"
              className="w-64"
              value={source}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setSource(e.target.value as 'payout' | 'upload')}
            >
              <option value="payout">Fetch from Payout Management</option>
              <option value="upload">Upload the payout file (CSV)</option>
            </Select>
          </Field>
          {source === 'upload' ? (
            <Field label="Payout file" hint="Columns: ATM ID, Franchise ID, PAN, GSTIN, Month, Amount (₹), TDS (₹)" htmlFor="gst-file">
              {payoutFile ? (
                <FileRow name={payoutFile.name} size={payoutFile.size} onRemove={() => setPayoutFile(null)} />
              ) : (
                <FileDrop id="gst-file" accept=".csv" onFiles={([f]) => setPayoutFile(f)} />
              )}
            </Field>
          ) : null}
          <Field label="PDF statement" hint="Optional — kept with the run" htmlFor="gst-stmt">
            {statement ? (
              <FileRow name={statement.name} size={statement.size} onRemove={() => setStatement(null)} />
            ) : (
              <FileDrop id="gst-stmt" accept=".pdf" onFiles={([f]) => setStatement(f)} />
            )}
          </Field>
          <div className="ml-auto flex gap-2">
            {allow('Create') ? (
              <>
                <Button variant="secondary" size="sm" icon="listChecks" loading={busy === 'task'} onClick={task}>
                  Create monthly task
                </Button>
                <Button
                  size="sm"
                  icon="play"
                  loading={busy === 'run'}
                  disabled={!month || (source === 'upload' && !payoutFile)}
                  onClick={run}
                >
                  Run {monthLabel(month)}
                </Button>
              </>
            ) : null}
          </div>
        </div>
        {(() => {
          const note =
            `${preview.data ? `Payout Management has ${preview.data.rows} approved line(s) for ${monthLabel(month)} (${preview.data.franchises} franchise(s), ${inr(preview.data.amount)} taxable).` : preview.loading ? 'Checking the payout data…' : ''} Each row is checked for site / ATM, franchise, period, approved GST mapping, GSTIN, PAN, amount and duplicates; clean rows become invoices waiting for the franchise's signed copy.`.trim()
          return (
            <p className="mt-2 truncate text-label text-muted" title={note}>
              {note}
            </p>
          )
        })()}
      </Card>
      {last ? (
        <Alert
          tone={last.exceptions ? 'warning' : 'success'}
          className="shrink-0 !py-1.5"
          action={
            last.exceptions ? (
              <Link
                className="shrink-0 text-label whitespace-nowrap text-brand hover:underline"
                to={`/finance/gst-invoices/exceptions?runId=${last.runId}`}
              >
                Open the exceptions
              </Link>
            ) : null
          }
        >
          {(() => {
            const head = `Run ${last.runId}: ${last.generated} invoice(s), ${last.exceptions} exception(s), ${last.skipped} skipped`
            const skipped = last.skippedRows.length
              ? last.skippedRows
                  .slice(0, 5)
                  .map((r) => `${r.atmId}: ${r.reason}`)
                  .join(' · ')
              : ''
            return (
              <span className="block truncate" title={skipped ? `${head} — ${skipped}` : head}>
                <span className="font-semibold">{head}</span>
                {skipped ? <span className="opacity-90"> — {skipped}</span> : null}
              </span>
            )
          })()}
        </Alert>
      ) : null}
      <Card className="flex min-h-60 flex-1 flex-col overflow-hidden">
        {runs.error && !runs.data ? (
          <ErrorState message={runs.error} onRetry={runs.reload} />
        ) : (
          <DataTable
            numberFrom={0}
            loading={runs.loading && !runs.data}
            rows={runs.data?.items ?? []}
            rowKey={(r: Run) => r.runId}
            empty={<EmptyState icon="calendar" title="No GST runs yet" description="Run the month once the payout is approved." />}
            minWidth={820}
            columns={[
              { key: 'id', header: 'Run', cell: (r: Run) => <span className="font-medium whitespace-nowrap tabular-nums">{r.runId}</span> },
              {
                key: 'm',
                header: 'Month',
                cell: (r: Run) => <span className="whitespace-nowrap">{`${monthLabel(r.month)} · FY ${r.fy}`}</span>,
              },
              { key: 'src', header: 'Source', cell: (r: Run) => (r.source === 'payout' ? 'Payout Management' : 'Uploaded file') },
              { key: 'rows', header: 'Rows', align: 'right', cell: (r: Run) => r.rows },
              { key: 'gen', header: 'Invoices', align: 'right', cell: (r: Run) => r.generated },
              {
                key: 'ex',
                header: 'Exceptions',
                align: 'right',
                cell: (r: Run) =>
                  r.exceptions ? (
                    <Link className="text-brand hover:underline" to={`/finance/gst-invoices/exceptions?runId=${r.runId}`}>
                      {r.exceptions}
                    </Link>
                  ) : (
                    0
                  ),
              },
              { key: 'sk', header: 'Skipped', align: 'right', cell: (r: Run) => r.skipped },
              {
                key: 'by',
                header: 'Run by',
                cell: (r: Run) => (
                  <span className="block whitespace-nowrap">
                    <span className="block">{r.byName}</span>
                    <span className="block text-caption text-muted">{fmtDateTime(r.createdAt)}</span>
                  </span>
                ),
              },
              {
                key: 'files',
                header: 'Files',
                cell: (r: Run) => (
                  <span className="flex gap-2">
                    {r.payoutFileId ? (
                      <button
                        type="button"
                        className="text-brand hover:underline"
                        onClick={() => openFile(r.payoutFileId!).catch((e) => toast.error('Cannot open', errText(e)))}
                      >
                        Payout file
                      </button>
                    ) : null}
                    {r.statementFileId ? (
                      <button
                        type="button"
                        className="text-brand hover:underline"
                        onClick={() => openFile(r.statementFileId!).catch((e) => toast.error('Cannot open', errText(e)))}
                      >
                        Statement
                      </button>
                    ) : null}
                  </span>
                ),
              },
            ]}
          />
        )}
      </Card>
    </Shell>
  )
}

// ── Exceptions ───────────────────────────────────────────────────────────
export function GstExceptions() {
  const allow = useCanIn('Finance')
  const toast = useToast()
  const runId = new URLSearchParams(window.location.search).get('runId') ?? ''
  const [status, setStatus] = useState(runId ? '' : 'Open')
  const list = useApi(
    () =>
      get<{ items: Exc[]; counts: Record<string, number> }>('/finance/gst/exceptions', {
        status: status || undefined,
        runId: runId || undefined,
      }),
    [status, runId],
  )
  const [acting, setActing] = useState<{ e: Exc; action: 'recheck' | 'override' | 'dismiss' } | null>(null)
  const [amount, setAmount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (reason: string) => {
    if (!acting) return
    setBusy(true)
    try {
      const r = await post<{ exception: Exc; invoice: { recordId: string } | null }>(`/finance/gst/exceptions/${acting.e.excId}/resolve`, {
        action: acting.action,
        reason,
        ...(acting.action === 'override' && amount !== null ? { basicAmount: amount } : {}),
      })
      toast.success(
        r.invoice ? `${r.invoice.recordId} generated` : `Exception ${r.exception.status.toLowerCase()}`,
        r.exception.status === 'Open' ? r.exception.issues.map((i) => i.detail).join('; ') : undefined,
      )
      setActing(null)
      list.reload()
    } catch (e) {
      toast.error('Could not resolve', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const c = list.data?.counts
  return (
    <Shell
      tabKey="gst-exceptions"
      title="Exceptions"
      meta={c ? <Badge tone={c.Open ? 'warning' : 'neutral'}>{c.Open ?? 0} open</Badge> : null}
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
          Refresh
        </Button>
      }
    >
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={list.data?.items?.length ?? 0}
          noun="exceptions"
          view={
            <Select
              className="w-48! shrink-0"
              value={status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(e.target.value)}
              aria-label="Status"
            >
              <option value="">All statuses</option>
              {['Open', 'Resolved', 'Overridden', 'Dismissed'].map((s) => (
                <option key={s} value={s}>
                  {s} {c ? `(${c[s] ?? 0})` : ''}
                </option>
              ))}
            </Select>
          }
        >
          {runId ? (
            <span className="shrink-0">
              <Badge tone="info">Run {runId}</Badge>
            </span>
          ) : null}
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={0}
            loading={list.loading && !list.data}
            rows={list.data?.items ?? []}
            rowKey={(r: Exc) => r.excId}
            empty={<EmptyState icon="checkCircle" title="No exceptions" description="Every checked row became an invoice." />}
            minWidth={1000}
            columns={[
              {
                key: 'id',
                header: 'Exception',
                cell: (r: Exc) => (
                  <span className="block whitespace-nowrap">
                    <span className="block font-medium tabular-nums">{r.excId}</span>
                    <span className="block text-caption text-muted">{r.runId}</span>
                  </span>
                ),
              },
              { key: 'm', header: 'Month', cell: (r: Exc) => <span className="whitespace-nowrap">{monthLabel(r.month)}</span> },
              {
                key: 'site',
                header: 'ATM / franchise',
                cell: (r: Exc) => (
                  <span className="block">
                    <span className="block whitespace-nowrap tabular-nums">{r.atmId}</span>
                    <span className="block max-w-48 truncate text-caption text-muted" title={r.frName ?? r.frId ?? ''}>
                      {r.frName ?? r.frId ?? ''}
                    </span>
                  </span>
                ),
              },
              {
                key: 'amt',
                header: 'Amount',
                align: 'right',
                cell: (r: Exc) => (
                  <span className="whitespace-nowrap tabular-nums">{r.row.amount !== undefined ? inr(r.row.amount) : '—'}</span>
                ),
              },
              {
                key: 'iss',
                header: 'Failed checks',
                cell: (r: Exc) => (
                  <span className="block space-y-0.5">
                    {r.issues.map((i, n) => (
                      <span key={n} className="block text-label">
                        <span className="font-medium">{i.kind}</span> <span className="text-muted">— {i.detail}</span>
                      </span>
                    ))}
                  </span>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                cell: (r: Exc) => (
                  <span className="block">
                    <StatusBadge value={r.status} map={{ Open: 'danger' }} />
                    {r.resolution ? (
                      <span className="mt-0.5 block text-caption text-muted">
                        {r.resolution.byName}: {r.resolution.reason}
                        {r.resolution.invoiceId ? ` → ${r.resolution.invoiceId}` : ''}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: Exc) =>
                  r.status !== 'Open' ? (
                    r.resolution?.invoiceId ? (
                      invLink(r.resolution.invoiceId)
                    ) : null
                  ) : (
                    <span className="flex justify-end gap-1">
                      {allow('Edit') ? (
                        <Button icon="refresh" size="sm" variant="secondary" onClick={() => setActing({ e: r, action: 'recheck' })}>
                          Re-check
                        </Button>
                      ) : null}
                      {allow('Approve') ? (
                        <Button
                          icon="edit"
                          size="sm"
                          variant="edit-outline"
                          onClick={() => (setActing({ e: r, action: 'override' }), setAmount(r.row.amount ?? null))}
                        >
                          Override
                        </Button>
                      ) : null}
                      {allow('Approve') ? (
                        <Button icon="x" size="sm" variant="danger-outline" onClick={() => setActing({ e: r, action: 'dismiss' })}>
                          Dismiss
                        </Button>
                      ) : null}
                    </span>
                  ),
              },
            ]}
          />
        )}
      </Card>
      <ReasonDialog
        open={!!acting}
        onClose={() => setActing(null)}
        title={
          acting
            ? `${acting.action === 'recheck' ? 'Re-check' : acting.action === 'override' ? 'Override' : 'Dismiss'} ${acting.e.excId}`
            : ''
        }
        description={
          acting?.action === 'recheck'
            ? 'Runs the checks again (after the GST mapping or payout was fixed). A clean row becomes an invoice.'
            : acting?.action === 'override'
              ? 'Generates the invoice despite the failed checks. A missing site or an existing invoice cannot be overridden.'
              : 'Closes the exception without an invoice.'
        }
        confirmLabel={acting?.action === 'recheck' ? 'Re-check' : acting?.action === 'override' ? 'Override and generate' : 'Dismiss'}
        tone={acting?.action === 'dismiss' ? 'danger' : 'primary'}
        minLength={5}
        maxLength={500}
        hint="At least 5 characters"
        busy={busy}
        onConfirm={submit}
      >
        {acting?.action === 'override' ? (
          <Field label="Basic (taxable) amount" hint="Leave as is, or correct it to the approved payout basis" htmlFor="exc-amt">
            <MoneyInput id="exc-amt" value={amount} onChange={(p: number | null) => setAmount(p)} />
          </Field>
        ) : null}
      </ReasonDialog>
    </Shell>
  )
}

// ── Payments ─────────────────────────────────────────────────────────────
export function GstPayments() {
  const allow = useCanIn('Finance')
  const toast = useToast()
  const [month, setMonth] = useState('')
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const list = useApi(
    () =>
      get<{ items: PayRow[]; totals: { net: number; paid: number; outstanding: number } }>('/finance/gst/payments', {
        month: month || undefined,
        paymentStatus: status || undefined,
        q: q.trim() || undefined,
      }),
    [month, status, q],
  )
  const [open, setOpen] = useState<PayRow | null>(null)
  const [form, setForm] = useState<{ amount: number | null; date: string; utr: string; note: string; proof: File | null }>({
    amount: null,
    date: todayIso(),
    utr: '',
    note: '',
    proof: null,
  })
  const [reversing, setReversing] = useState<{ row: PayRow; p: Pay } | null>(null)
  const [busy, setBusy] = useState(false)
  const utrOk = /^[A-Z0-9]{8,22}$/.test(form.utr)
  const save = async () => {
    if (!open || form.amount === null) return
    setBusy(true)
    try {
      const proofFileId = form.proof
        ? (await uploadFile(form.proof, { entity: 'FinanceRecord', purpose: 'gst-payment-proof', ref: open.recordId })).fileId
        : undefined
      const r = await post<{ summary: PayRow['pay'] }>(`/finance/gst/invoices/${open.recordId}/payments`, {
        amount: form.amount,
        date: form.date,
        utr: form.utr,
        note: form.note.trim() || undefined,
        proofFileId,
      })
      toast.success(
        `Payment recorded on ${open.recordId}`,
        `${r.summary.status} · outstanding ${inr(r.summary.outstanding)}${r.summary.reconciled ? ' · reconciled' : ''}`,
      )
      setOpen(null)
      list.reload()
    } catch (e) {
      toast.error('Could not record the payment', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const reverse = async (reason: string) => {
    if (!reversing) return
    setBusy(true)
    try {
      await post(`/finance/gst/invoices/${reversing.row.recordId}/payments/${reversing.p.paymentId}/reverse`, { reason })
      toast.success(`Payment ${reversing.p.paymentId} reversed`)
      setReversing(null)
      list.reload()
    } catch (e) {
      toast.error('Could not reverse', errText(e))
    } finally {
      setBusy(false)
    }
  }
  const t = list.data?.totals
  return (
    <Shell
      tabKey="gst-payments"
      title="Payments"
      exportQuery={{ month, paymentStatus: status }}
      meta={
        t ? (
          <span className="flex items-center gap-1.5">
            <Badge>Net {inr(t.net)}</Badge>
            <Badge tone="success">Paid {inr(t.paid)}</Badge>
            <Badge tone={t.outstanding ? 'warning' : 'neutral'}>Outstanding {inr(t.outstanding)}</Badge>
          </span>
        ) : null
      }
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
          Refresh
        </Button>
      }
    >
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={list.data?.items?.length ?? 0}
          noun="invoices"
          view={
            <Select
              className="w-48! shrink-0"
              value={status}
              onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(e.target.value)}
              aria-label="Payment status"
            >
              <option value="">All payment statuses</option>
              {['Unpaid', 'Partially paid', 'Paid'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          }
          search={{ value: q, onChange: setQ, placeholder: 'Search invoice, ATM, franchise or bill no.', label: 'Search' }}
        >
          <Input
            type="month"
            className="w-40! shrink-0"
            value={month}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMonth(e.target.value)}
            aria-label="Month"
            title="Month"
          />
        </ListBar>
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={0}
            loading={list.loading && !list.data}
            rows={list.data?.items ?? []}
            rowKey={(r: PayRow) => r.recordId}
            empty={
              <EmptyState icon="wallet" title="No approved GST invoices" description="Payments are recorded once an invoice is approved." />
            }
            minWidth={1100}
            columns={[
              {
                key: 'id',
                header: 'Invoice',
                cell: (r: PayRow) => (
                  <span className="block whitespace-nowrap">
                    {invLink(r.recordId)}
                    <span className="block text-caption text-muted">{r.data.invoiceNumber}</span>
                  </span>
                ),
              },
              {
                key: 'm',
                header: 'Month / ATM',
                cell: (r: PayRow) => (
                  <span className="block whitespace-nowrap">
                    <span className="block">{monthLabel(r.data.month)}</span>
                    <span className="block text-caption text-muted tabular-nums">{r.atmId}</span>
                  </span>
                ),
              },
              {
                key: 'fr',
                header: 'Franchisee',
                cell: (r: PayRow) => (
                  <span className="block max-w-56 truncate" title={r.data.franchiseeName ?? r.frId}>
                    {r.data.franchiseeName ?? r.frId}
                  </span>
                ),
              },
              {
                key: 'net',
                header: 'Net payable',
                align: 'right',
                cell: (r: PayRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.pay.net)}</span>,
              },
              {
                key: 'paid',
                header: 'Paid',
                align: 'right',
                cell: (r: PayRow) => <span className="whitespace-nowrap tabular-nums">{inr(r.pay.paid)}</span>,
              },
              {
                key: 'out',
                header: 'Outstanding',
                align: 'right',
                cell: (r: PayRow) => <span className="font-medium whitespace-nowrap tabular-nums">{inr(r.pay.outstanding)}</span>,
              },
              {
                key: 'st',
                header: 'Payment',
                cell: (r: PayRow) => (
                  <span className="block">
                    <StatusBadge value={r.pay.status} />
                    {r.pay.reconciled ? (
                      <span className="mt-0.5 block text-caption text-muted">
                        Reconciled{r.pay.reconciledBy ? ` · ${r.pay.reconciledBy}` : ''}
                        {r.pay.reconciledAt ? ` · ${day(r.pay.reconciledAt)}` : ''}
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'list',
                header: 'Payments (UTR)',
                cell: (r: PayRow) => (
                  <span className="block space-y-0.5 text-label">
                    {r.payments.map((p) => (
                      <span
                        key={p.paymentId}
                        className={`flex items-center gap-1.5 ${p.voided ? 'text-subtle line-through' : ''}`}
                        title={p.voided ? `Reversed by ${p.voided.byName}: ${p.voided.reason}` : p.note}
                      >
                        <span className="whitespace-nowrap tabular-nums">
                          {day(p.date)} · {inr(p.amount)} · {p.utr || '—'}
                        </span>
                        {p.legacy ? <Badge tone="neutral">old entry</Badge> : null}
                        {p.proofFileId ? (
                          <button
                            type="button"
                            className="text-brand hover:underline"
                            onClick={() => openFile(p.proofFileId!).catch((e) => toast.error('Cannot open', errText(e)))}
                          >
                            proof
                          </button>
                        ) : null}
                        {!p.voided && allow('Approve') ? (
                          <button type="button" className="text-danger hover:underline" onClick={() => setReversing({ row: r, p })}>
                            reverse
                          </button>
                        ) : null}
                      </span>
                    ))}
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: PayRow) =>
                  allow('Edit') && r.pay.outstanding > 0 ? (
                    <Button
                      size="sm"
                      icon="plus"
                      onClick={() => (setOpen(r), setForm({ amount: r.pay.outstanding, date: todayIso(), utr: '', note: '', proof: null }))}
                    >
                      Payment
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>
      <Modal
        open={!!open}
        onClose={() => setOpen(null)}
        size="lg"
        title={`Record a payment on ${open?.recordId ?? ''}`}
        description={
          open
            ? `Outstanding ${inr(open.pay.outstanding)} of ${inr(open.pay.net)}. Partial payments are allowed; the status and reconciliation follow the payments.`
            : ''
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setOpen(null)}>
              Cancel
            </Button>
            <Button
              icon="wallet"
              loading={busy}
              disabled={!form.amount || form.amount > (open?.pay.outstanding ?? 0) || !utrOk || !form.date}
              onClick={save}
            >
              Record payment
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Amount" required htmlFor="gp-amt">
            <MoneyInput id="gp-amt" value={form.amount} onChange={(p: number | null) => setForm((f) => ({ ...f, amount: p }))} />
          </Field>
          <Field label="Payment date" required htmlFor="gp-date">
            <Input
              id="gp-date"
              type="date"
              value={form.date}
              max={todayIso()}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, date: e.target.value }))}
            />
          </Field>
          <Field label="UTR" required hint="8–22 letters or digits" htmlFor="gp-utr">
            <Input
              id="gp-utr"
              value={form.utr}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, utr: e.target.value.toUpperCase() }))}
            />
          </Field>
          <Field label="Payment proof" hint="PDF / JPG / PNG, optional" htmlFor="gp-proof">
            {form.proof ? (
              <FileRow name={form.proof.name} size={form.proof.size} onRemove={() => setForm((f) => ({ ...f, proof: null }))} />
            ) : (
              <FileDrop id="gp-proof" accept=".pdf,.jpg,.jpeg,.png" onFiles={([proof]) => setForm((f) => ({ ...f, proof }))} />
            )}
          </Field>
          <Field label="Note" className="col-span-full" htmlFor="gp-note">
            <Textarea
              id="gp-note"
              rows={2}
              maxLength={300}
              value={form.note}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </Field>
        </div>
      </Modal>
      <ReasonDialog
        open={!!reversing}
        onClose={() => setReversing(null)}
        title={`Reverse ${reversing?.p.paymentId ?? ''}?`}
        description="The payment stays in the history, struck through; paid, outstanding and reconciliation are recalculated."
        confirmLabel="Reverse payment"
        icon="refresh"
        tone="danger"
        minLength={5}
        maxLength={500}
        hint="At least 5 characters"
        busy={busy}
        onConfirm={reverse}
      />
    </Shell>
  )
}

// ── Dispatch log ─────────────────────────────────────────────────────────
export function GstDispatchLog() {
  const allow = useCanIn('Finance')
  const toast = useToast()
  const [status, setStatus] = useState('')
  const [month, setMonth] = useState('')
  const list = useApi(
    () => get<{ items: Dispatch[] }>('/finance/gst/dispatches', { status: status || undefined, month: month || undefined }),
    [status, month],
  )
  const [resending, setResending] = useState<Dispatch | null>(null)
  const [busy, setBusy] = useState(false)
  const resend = async (reason: string) => {
    if (!resending) return
    setBusy(true)
    try {
      await post(`/finance/gst/invoices/${resending.recordId}/dispatch`, { reason })
      toast.success(`E-mail of ${resending.recordId} queued again`)
      setResending(null)
      list.reload()
    } catch (e) {
      toast.error('Could not re-send', errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Shell
      tabKey="gst-dispatch"
      title="Dispatch log"
      exportQuery={{ month }}
      actions={
        <Button variant="secondary" size="sm" icon="refresh" onClick={list.reload}>
          Refresh
        </Button>
      }
    >
      <Card className={`flex min-h-72 flex-1 flex-col overflow-hidden ${CRISP_CARD}`}>
        <ListBar
          count={list.data?.items?.length ?? null}
          noun={['dispatch', 'dispatches']}
          note="The approved invoice is e-mailed automatically with the “GST Invoice Approved” template (Setup › Templates); a copy is kept in the approver's Sent mail."
          hint="The approved invoice is e-mailed automatically with the “GST Invoice Approved” template (Setup › Templates); a copy is kept in the approver's Sent mail."
          view={
            <>
              <Select
                className="w-48! shrink-0"
                value={status}
                onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setStatus(e.target.value)}
                aria-label="Status"
              >
                <option value="">All statuses</option>
                {['Queued', 'Sent', 'Failed'].map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </Select>
              <Input
                type="month"
                className="w-40! shrink-0"
                value={month}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setMonth(e.target.value)}
                aria-label="Invoice month"
                title="Invoice month"
              />
            </>
          }
        />
        {list.error && !list.data ? (
          <ErrorState message={list.error} onRetry={list.reload} />
        ) : (
          <DataTable
            numberFrom={0}
            loading={list.loading && !list.data}
            rows={list.data?.items ?? []}
            rowKey={(r: Dispatch) => r.dispatchId}
            empty={<EmptyState icon="mail" title="No GST e-mails yet" description="Invoices are e-mailed when an Admin approves them." />}
            minWidth={1100}
            columns={[
              {
                key: 'id',
                header: 'Dispatch',
                cell: (r: Dispatch) => (
                  <span className="block whitespace-nowrap">
                    <span className="block font-medium tabular-nums">{r.dispatchId}</span>
                    <span className="block text-caption text-muted">
                      {r.trigger === 'Auto' ? 'Automatic' : `Re-send${r.retryCount ? ` #${r.retryCount}` : ''}`}
                    </span>
                  </span>
                ),
              },
              {
                key: 'inv',
                header: 'Invoice',
                cell: (r: Dispatch) => (
                  <span className="block whitespace-nowrap">
                    {invLink(r.recordId)}
                    <span className="block text-caption text-muted">
                      v{r.version} · {r.atmId} · {monthLabel(r.month)}
                    </span>
                  </span>
                ),
              },
              {
                key: 'to',
                header: 'To / CC',
                cell: (r: Dispatch) => (
                  <span className="block max-w-56 text-label">
                    <span className="block truncate" title={r.to.join(', ')}>
                      {r.to.join(', ') || '—'}
                    </span>
                    <span className="block truncate text-muted" title={r.cc.join(', ')}>
                      CC {r.cc.join(', ') || '—'}
                    </span>
                  </span>
                ),
              },
              {
                key: 'sub',
                header: 'Subject / attachment',
                cell: (r: Dispatch) => (
                  <span className="block max-w-72 text-label">
                    <span className="block truncate" title={r.subject}>
                      {r.subject}
                    </span>
                    <span className="block text-muted">
                      {r.attachment
                        ? `${r.attachment.name} (${r.attachment.kind === 'Signed' ? 'signed copy' : 'approved copy'})`
                        : 'No attachment'}{' '}
                      · template v{r.templateVersion}
                    </span>
                  </span>
                ),
              },
              {
                key: 'st',
                header: 'Status',
                cell: (r: Dispatch) => (
                  <span className="block">
                    <StatusBadge value={r.status} map={{ Open: 'danger' }} />
                    {r.error ? <span className="mt-0.5 block text-caption text-danger">{r.error}</span> : null}
                    {r.reason ? <span className="mt-0.5 block text-caption text-muted">{r.reason}</span> : null}
                  </span>
                ),
              },
              {
                key: 'at',
                header: 'Sent',
                cell: (r: Dispatch) => (
                  <span className="block text-label whitespace-nowrap">
                    <span className="block">{r.sentAt ? fmtDateTime(r.sentAt) : '—'}</span>
                    <span className="block text-muted">by {r.byName}</span>
                  </span>
                ),
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (r: Dispatch) =>
                  allow('Approve') ? (
                    <Button size="sm" variant="brand-outline" icon="send" onClick={() => setResending(r)}>
                      Re-send
                    </Button>
                  ) : null,
              },
            ]}
          />
        )}
      </Card>
      <ReasonDialog
        open={!!resending}
        onClose={() => setResending(null)}
        title={`Re-send the e-mail of ${resending?.recordId ?? ''}?`}
        description="Refused while a send is in progress or within 10 minutes of the last one."
        confirmLabel="Re-send"
        icon="send"
        minLength={5}
        maxLength={500}
        hint="At least 5 characters"
        busy={busy}
        onConfirm={resend}
      />
    </Shell>
  )
}
