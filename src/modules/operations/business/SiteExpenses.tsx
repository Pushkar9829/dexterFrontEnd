// Site expenses, Business Model sites (`/finance/site-expenses`). Same store, rules and server calls
// (/payout/bm/expenses) as the current page: ATM search against the Site Master (BM sites only), expense entry rows
// (month, date, category with the category's applicable heads, ₹ amount, payment mode, bill no., description,
// per-row document), duplicate rent and bill checks, bills upload (multiple), declaration, Save draft / Submit / Cancel;
// history by site and month with month filter, export, per-group download and a detail dialog (approve / reject with
// maker-checker and the approval limit, record payment, mark Due in demo mode).
// URL: `?atm=` (searched site), `?month=` (history month), `?open=ATM|yyyy-mm` (detail dialog).
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { apiCreateExpenses, apiDecideExpenses, apiEnabled, apiPayExpense } from '@/data/payoutApi'
import { uploadFile } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { currentRole } from '@/lib/rbac'
import { accessCan } from '@/lib/access'
import { siteByAtm, useSites, type Site } from '@/data/network'
import {
  EXPENSE_HEADS,
  businessStore,
  fromPaise,
  logPayout,
  monthLabel,
  pid,
  sumP,
  useBusiness,
  useFinanceRules,
  type BmExpense,
  type ExpenseHead,
  type ExpenseStatus,
  nowIso,
} from '@/data/payout'
import {
  SEED_MAKER,
  bmLocal,
  checkerBlock,
  clearDraft,
  effectiveStatus,
  fyOf,
  getDraft,
  parseRupees,
  rollupStatus,
  rupeesInput,
  saveDraft,
  useBmLocal,
  type ExpenseSubmission,
  type FileRef,
} from '@/modules/payouts/business/bmStore'
import { FileDrop, FileRow, PickFile } from '@/ds/FileDrop'
import {
  CRISP_CARD,
  FORM_BAR,
  PIN_ACTIONS,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  Field,
  Input,
  Modal,
  SearchInput,
  Select,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useUrlFilters } from '@/lib/listState'
import { MiniTable, onSelect } from '../shared'
import { OpsFrame, StatusTag, dmy, dmyTime, inrP, rs, tableNum } from './common'
import { RupeeText } from '@/ds/RupeeInput'
import { todayIso } from '@/lib/format'
import { currentUserName } from '@/lib/auth'

const MODES = ['Bank Transfer', 'UPI', 'Cash', 'Cheque', 'NEFT / RTGS']
type Row = {
  id: string
  head: ExpenseHead
  date: string
  description: string
  billNo: string
  amount: number
  mode: string
  document?: string
}
type Entry = { head: string; date: string; amount: string; mode: string; billNo: string; description: string }
type Draft = { month: string; rows: Row[]; bills: FileRef[]; declaration: boolean }
const EMPTY_ENTRY: Entry = { head: '', date: '', amount: '', mode: '', billNo: '', description: '' }
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10)

/** Site check, same messages as the current page. */
function checkSite(q: string, bmAtms: string[]): { site: Site | null; err: string } {
  const s = siteByAtm(q)
  const mapped = bmAtms.some((a) => a.toLowerCase() === q.trim().toLowerCase())
  if (!s) return { site: null, err: `ATM ID ${q} was not found in Site Master` }
  if (s.siteType !== 'BM' && !mapped)
    return { site: null, err: `ATM ${s.atmId} is a ${s.siteType} site: site expenses here are only for Business Model sites.` }
  return {
    site: s,
    err: mapped
      ? ''
      : `ATM ${s.atmId} is a BM site but has no BM Site Master mapping yet: expenses can be recorded, P&L needs the mapping.`,
  }
}

// 19.12.2026 (client): the page is the Site expense history; '+ Add site expense' opens the entry form on its own page
// (/finance/site-expenses/new) — site search, expenses, bills, declaration — and returns to the history after submit.
export default function SiteExpenses({ mode }: { mode?: 'new' } = {}) {
  const isNew = mode === 'new'
  const navigate = useNavigate()
  const b = useBusiness()
  const sites = useSites()
  const rules = useFinanceRules()
  const local = useBmLocal()
  const { values, update } = useUrlFilters(['atm', 'month', 'open'] as const)
  const [atmQuery, setAtmQuery] = useState(values.atm)
  const [emptyErr, setEmptyErr] = useState('')
  const [nonce, setNonce] = useState(0)
  const bmAtms = useMemo(() => b.bmSites.map((s) => s.atmId), [b.bmSites])
  // the site comes from the URL (?atm=) so the view survives reload / back; checked against the Site Master
  const checked = useMemo(() => (values.atm ? checkSite(values.atm, bmAtms) : { site: null, err: '' }), [values.atm, bmAtms, sites.sites]) // eslint-disable-line react-hooks/exhaustive-deps
  const site = checked.site
  const siteErr = emptyErr || (values.atm && sites.sites.length ? checked.err : '')

  const search = () => {
    const q = atmQuery.trim()
    if (!q) {
      setEmptyErr('Enter an ATM ID')
      return
    }
    setEmptyErr('')
    const r = checkSite(q, bmAtms)
    update({ atm: r.site ? r.site.atmId : q, month: values.month, open: '' })
    setNonce((n) => n + 1) // searching again resets the entry form and restores the saved draft, as before
  }
  const clearSite = () => {
    setAtmQuery('')
    setEmptyErr('')
    update({ atm: '', month: values.month, open: '' })
  }

  // ── history ──
  const history = useMemo(() => {
    const groups = new Map<string, BmExpense[]>()
    b.expenses.forEach((e) => {
      if (site && e.atmId !== site.atmId) return
      const k = `${e.atmId}|${e.month}`
      groups.set(k, [...(groups.get(k) ?? []), e])
    })
    return [...groups.entries()]
      .map(([k, ex]) => {
        const [atmId, m] = k.split('|')
        const subs = local.submissions.filter((s) => s.atmId === atmId && s.month === m)
        const live = ex.filter((e) => e.status !== 'Rejected')
        return {
          key: k,
          atmId,
          month: m,
          total: sumP(live.map((e) => e.amount)),
          count: ex.length,
          status: rollupStatus(ex),
          submittedOn: subs[0]?.submittedAt ?? ex.map((e) => e.billDate).sort()[0],
          approvedOn: subs.find((s) => s.approvedAt)?.approvedAt,
          maker: subs[0]?.submittedBy ?? SEED_MAKER,
          pending: ex.filter((e) => e.status === 'Recorded').length,
        }
      })
      .filter((h) => !values.month || h.month === values.month)
      .sort((x, y) => y.month.localeCompare(x.month) || x.atmId.localeCompare(y.atmId))
  }, [b.expenses, local.submissions, site, values.month])
  type Hist = (typeof history)[number]
  const histMonths = useMemo(() => [...new Set(b.expenses.map((e) => e.month))].sort().reverse(), [b.expenses])
  const shown = history.slice(0, site ? 100 : 30)

  const exportHistory = () =>
    downloadCsv(
      'bm_site_expense_history',
      ['ATM ID', 'Expense Month', 'Total (₹)', 'No. of Expenses', 'Status', 'Submitted On', 'Approved On'],
      history.map((h) => [
        h.atmId,
        h.month,
        String(fromPaise(h.total)),
        String(h.count),
        h.status,
        h.submittedOn ?? '',
        h.approvedOn ?? '',
      ]),
    )
  const downloadGroup = (atmId: string, m: string) => {
    const ex = b.expenses.filter((e) => e.atmId === atmId && e.month === m)
    downloadCsv(
      `site_expenses_${atmId}_${m}`,
      ['Expense ID', 'Category', 'Date', 'Description', 'Bill / Ref', 'Amount (₹)', 'Paid (₹)', 'Payment Mode', 'Document', 'Status'],
      ex.map((e) => [
        e.id,
        e.head,
        e.billDate,
        e.remarks ?? '',
        e.invoiceNo ?? '',
        String(fromPaise(e.amount)),
        String(fromPaise(e.paid)),
        e.paymentMode ?? '',
        e.document ?? '',
        effectiveStatus(e),
      ]),
    )
  }

  return (
    <OpsFrame
      title={isNew ? 'New site expense' : 'Site expenses'}
      crumb="Site expenses"
      meta={<Badge tone="info">Business Model</Badge>}
      actions={
        isNew ? undefined : (
          <Button
            size="sm"
            icon="plus"
            onClick={() => navigate(`/finance/site-expenses/new${site ? `?atm=${encodeURIComponent(site.atmId)}` : ''}`)}
          >
            Add site expense
          </Button>
        )
      }
    >
      {isNew ? (
        <>
          <Card className={CRISP_CARD}>
            <CardHeader title="1. Site / ATM details" icon="atm" />
            <div className="grid items-start gap-4 p-3 lg:grid-cols-[minmax(280px,1fr)_2.5fr]">
              <Field label="ATM ID" required error={siteErr && !site ? siteErr : undefined} hint={siteErr && site ? siteErr : undefined}>
                <div className="flex gap-2">
                  <SearchInput
                    className="flex-1"
                    value={atmQuery}
                    onChange={setAtmQuery}
                    onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && search()}
                    placeholder="e.g. ATM008763"
                    aria-label="ATM ID"
                  />
                  <Button variant="secondary" icon="search" onClick={search}>
                    Search
                  </Button>
                  {values.atm || atmQuery ? (
                    <Button variant="edit-outline" icon="refresh" aria-label="Clear site" onClick={clearSite}>
                      Reset
                    </Button>
                  ) : null}
                </div>
              </Field>
              <DetailList
                className="rounded-lg border border-line sm:grid sm:grid-cols-4 sm:divide-y-0 [&>div]:grid-cols-1! [&>div]:gap-0.5!"
                items={[
                  { label: 'Site ID', value: site?.siteId },
                  { label: 'Site name', value: site?.location },
                  { label: 'State / city', value: site ? `${site.state} / ${site.district}` : undefined },
                  { label: 'Business vertical', value: site ? <Badge tone="info">Business Model</Badge> : undefined },
                ]}
              />
            </div>
            {siteErr && site ? (
              <Alert tone="warning" className="mx-3 mb-3 !py-1.5 text-label">
                <span className="block truncate" title={siteErr}>
                  {siteErr}
                </span>
              </Alert>
            ) : null}
          </Card>

          <ExpenseEntry key={`${site?.atmId ?? '-'}-${nonce}`} site={site} onDone={() => navigate('/finance/site-expenses')} />
        </>
      ) : (
        <Card className={`flex flex-col overflow-hidden ${CRISP_CARD}`}>
          <CardHeader
            title="Site expense history"
            description={site ? `ATM ${site.atmId}` : 'All Business Model sites: search an ATM to narrow'}
            action={
              <div className="flex items-center gap-2">
                <SearchInput
                  className="w-56 min-w-40 shrink"
                  value={atmQuery}
                  onChange={(v: string) => (setAtmQuery(v), v ? null : clearSite())}
                  onKeyDown={(e: React.KeyboardEvent) => e.key === 'Enter' && search()}
                  placeholder="Search ATM ID (Enter)"
                  aria-label="Search ATM ID"
                />
                <Select
                  className="w-36!"
                  aria-label="Expense month"
                  value={values.month}
                  onChange={onSelect((month) => update({ month, atm: values.atm, open: '' }))}
                >
                  <option value="">All months</option>
                  {histMonths.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </Select>
                <Button size="sm" variant="secondary" icon="download" onClick={exportHistory}>
                  Export CSV
                </Button>
              </div>
            }
          />
          {(() => {
            const note =
              rules.expenseApprovalLimit === null
                ? 'The expense approval limit is pending Finance: any authorised approver (not the submitter) can approve.'
                : `Monthly totals above ${rs(rules.expenseApprovalLimit)} need Super Admin / Admin approval.`
            return (
              <p
                className={`shrink-0 truncate border-b border-line px-4 py-1.5 text-label ${rules.expenseApprovalLimit === null ? 'bg-warning-50 text-warning-700' : 'bg-info-50 text-info-700'}`}
                title={note}
              >
                {note}
              </p>
            )
          })()}
          <DataTable
            rows={shown}
            rowKey={(h: Hist) => h.key}
            minWidth={900}
            onRowClick={(h: Hist) => update({ open: h.key, atm: values.atm, month: values.month })}
            empty={<EmptyState icon="receipt" title="No expense history" />}
            columns={[
              { key: 'sn', header: 'S.No.', cell: (h: Hist) => shown.indexOf(h) + 1 },
              ...(site
                ? []
                : [
                    {
                      key: 'atm',
                      header: 'ATM ID',
                      cell: (h: Hist) => <span className="font-mono font-medium whitespace-nowrap">{h.atmId}</span>,
                    },
                  ]),
              { key: 'm', header: 'Expense month', cell: (h: Hist) => <span className="whitespace-nowrap">{monthLabel(h.month)}</span> },
              {
                key: 't',
                header: 'Total amount',
                align: 'right',
                cell: (h: Hist) => <span className="font-semibold whitespace-nowrap">{tableNum(h.total)}</span>,
              },
              { key: 'c', header: 'No. of expenses', align: 'right', cell: (h: Hist) => h.count },
              {
                key: 's',
                header: 'Status',
                cell: (h: Hist) => (
                  <span className="flex items-center gap-1 whitespace-nowrap">
                    <StatusTag status={h.status} />
                    {h.pending > 0 && h.status !== 'Recorded' ? (
                      <span className="text-caption text-info-700">{h.pending} awaiting approval</span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'so',
                header: 'Submitted on',
                cell: (h: Hist) => (
                  <span className="whitespace-nowrap">
                    {h.submittedOn ? (h.submittedOn.length > 10 ? dmyTime(h.submittedOn) : dmy(h.submittedOn)) : '—'}
                  </span>
                ),
              },
              {
                key: 'ao',
                header: 'Approved on',
                cell: (h: Hist) => <span className="whitespace-nowrap">{h.approvedOn ? dmyTime(h.approvedOn) : '—'}</span>,
              },
              {
                key: 'act',
                header: 'Actions',
                ...PIN_ACTIONS,
                cell: (h: Hist) => (
                  <span className="flex gap-1 whitespace-nowrap">
                    <Button
                      size="sm"
                      icon="eye"
                      aria-label={`View ${h.atmId} ${h.month}`}
                      onClick={() => update({ open: h.key, atm: values.atm, month: values.month })}
                      variant="brand-outline"
                    >
                      View
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      icon="download"
                      aria-label={`Download ${h.atmId} ${h.month}`}
                      onClick={() => downloadGroup(h.atmId, h.month)}
                    >
                      Download
                    </Button>
                  </span>
                ),
              },
            ]}
          />
          {!site && history.length > 30 ? (
            <p className="truncate border-t border-line px-4 py-1.5 text-label text-muted">
              Showing the latest 30 of {history.length}. Use Export for the full list or search an ATM.
            </p>
          ) : null}
        </Card>
      )}

      {values.open ? (
        <ExpenseGroupModal
          key={values.open}
          groupKey={values.open}
          limit={rules.expenseApprovalLimit}
          onClose={() => update({ open: '', atm: values.atm, month: values.month }, { replace: true })}
        />
      ) : null}
    </OpsFrame>
  )
}

/** Entry form for the searched site (remounted per site / search, so a saved draft is restored on search). */
function ExpenseEntry({ site, onDone }: { site: Site | null; onDone?: () => void }) {
  const b = useBusiness()
  const toast = useToast()
  const draft0 = site ? getDraft<Draft>(`expense-${site.atmId}`) : undefined
  useEffect(() => {
    if (draft0 && site) toast.info(`Draft for ${site.atmId} restored`)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps -- once per mount (the form remounts per search)
  const [month, setMonth] = useState(draft0?.month ?? '')
  const [entry, setEntry] = useState<Entry>(EMPTY_ENTRY)
  const [entryErr, setEntryErr] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<string | null>(null)
  // 19.12.2026 (client): the expense row form opens from '+ Add expense' (and a row's Edit) in a pop-up
  const [entryOpen, setEntryOpen] = useState(false)
  const [rows, setRows] = useState<Row[]>(draft0?.rows ?? [])
  const [bills, setBills] = useState<FileRef[]>(draft0?.bills ?? [])
  const [declaration, setDeclaration] = useState(draft0?.declaration ?? false)
  const [formErr, setFormErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const bmSite = site ? b.bmSites.find((s) => s.atmId === site.atmId) : undefined
  const category = bmSite ? b.bmCategories.find((c) => c.code === bmSite.category) : undefined
  const total = useMemo(() => sumP(rows.map((r) => r.amount)), [rows])

  const resetForm = () => {
    setMonth('')
    setRows([])
    setBills([])
    setDeclaration(false)
    setEntry(EMPTY_ENTRY)
    setEditing(null)
    setEntryErr({})
    setFormErr({})
  }

  const addRow = () => {
    const e: Record<string, string> = {}
    const amount = parseRupees(entry.amount)
    if (!site) e.atm = 'Search an ATM first'
    if (!month) e.month = 'Expense month is required'
    if (!entry.date) e.date = 'Expense date is required'
    else if (month && !entry.date.startsWith(month)) e.date = `Date must fall in ${monthLabel(month)}`
    else if (entry.date > todayIso()) e.date = 'Date cannot be in the future'
    if (!entry.head) e.head = 'Expense category is required'
    else if (category && !category.expenseRules.includes(entry.head))
      e.head = `${entry.head} is not an applicable head for category ${category.code}`
    if (!Number.isFinite(amount) || amount <= 0) e.amount = 'Enter a valid amount (max 2 decimals)'
    if (!entry.mode) e.mode = 'Payment mode is required'
    if (entry.head === 'Rent' && site && month) {
      const dupRow = rows.some((r) => r.head === 'Rent' && r.id !== editing)
      const dupStore = b.expenses.some((x) => x.atmId === site.atmId && x.month === month && x.head === 'Rent' && x.status !== 'Rejected')
      if (dupRow || dupStore) e.head = `Rent for ${monthLabel(month)} is already recorded for this site (duplicate rent check)`
    }
    if (entry.billNo.trim() && rows.some((r) => r.id !== editing && r.billNo.trim().toLowerCase() === entry.billNo.trim().toLowerCase()))
      e.billNo = 'Bill / reference number already added'
    setEntryErr(e)
    if (Object.keys(e).length) return false
    const row: Row = {
      id: editing ?? pid('ER'),
      head: entry.head as ExpenseHead,
      date: entry.date,
      description: entry.description.trim() || `${entry.head} – ${monthLabel(month)}`,
      billNo: entry.billNo.trim(),
      amount,
      mode: entry.mode,
      document: rows.find((r) => r.id === editing)?.document,
    }
    setRows((rs) => (editing ? rs.map((r) => (r.id === editing ? row : r)) : [...rs, row]))
    setEditing(null)
    setEntry(EMPTY_ENTRY)
    return true
  }
  const openNew = () => {
    setEditing(null)
    setEntry(EMPTY_ENTRY)
    setEntryErr({})
    setEntryOpen(true)
  }
  const closeEntry = () => {
    setEntryOpen(false)
    setEditing(null)
    setEntry(EMPTY_ENTRY)
    setEntryErr({})
  }
  const editRow = (r: Row) => {
    setEditing(r.id)
    setEntryErr({})
    setEntryOpen(true)
    setEntry({ head: r.head, date: r.date, amount: rupeesInput(r.amount), mode: r.mode, billNo: r.billNo, description: r.description })
  }

  const saveDraftNow = () => {
    if (!site) {
      toast.error('Search an ATM first')
      return
    }
    saveDraft(`expense-${site.atmId}`, { month, rows, bills: bills.map(({ name, size }) => ({ name, size })), declaration } satisfies Draft)
    toast.success('Draft saved')
  }

  const submit = async () => {
    const e: Record<string, string> = {}
    if (!site) e.site = 'Search a Business Model ATM first'
    if (!month) e.month = 'Expense month is required'
    if (!rows.length) e.rows = 'Add at least one expense'
    if (rows.some((r) => !r.date.startsWith(month))) e.rows = 'All expense dates must fall in the expense month'
    if (!bills.length && !rows.some((r) => r.document)) e.bills = 'Upload at least one bill / payment document'
    if (!declaration) e.declaration = 'Please accept the site expense declaration'
    setFormErr(e)
    if (Object.keys(e).length || !site) {
      toast.error(e.site ?? 'Please fix the highlighted items')
      return
    }
    const by = currentUserName()
    const exps: BmExpense[] = rows.map((r) => ({
      id: pid('EXP'),
      fy: fyOf(month),
      month,
      atmId: site.atmId,
      head: r.head,
      amount: r.amount,
      paid: 0,
      billDate: r.date,
      dueDate: addDays(r.date, 15),
      paymentMode: r.mode,
      invoiceNo: r.billNo || undefined,
      document: r.document ?? bills[0]?.name,
      status: 'Recorded',
      remarks: r.description,
    }))
    setBusy(true)
    if (apiEnabled) {
      let fileId: string | undefined
      try {
        const ups = await Promise.all(
          bills.filter((x) => x.file).map((x) => uploadFile(x.file!, { purpose: 'bm-expense-bill', entity: 'BmExpense', ref: site.atmId })),
        )
        fileId = ups[0]?.fileId
      } catch (err) {
        setBusy(false)
        toast.error(`Bill upload failed: ${err instanceof Error ? err.message : String(err)}`)
        return
      }
      const ok = await apiCreateExpenses(exps, fileId)
      if (!ok) {
        setBusy(false)
        return // the error toast comes from the data layer; the entries stay on screen for a retry
      }
    } else {
      businessStore.set((s) => ({ ...s, expenses: [...exps, ...s.expenses] }))
      logPayout({
        by,
        area: 'BM Site Expenses',
        ref: `${site.atmId} ${month}`,
        action: 'Expenses submitted',
        after: `${exps.length} items · ${inrP(total)}`,
      })
    }
    const sub: ExpenseSubmission = {
      id: pid('ESUB'),
      atmId: site.atmId,
      month,
      expenseIds: exps.map((x) => x.id),
      total,
      count: exps.length,
      bills: bills.map(({ name, size }) => ({ name, size })),
      submittedAt: nowIso(),
      submittedBy: by,
    }
    bmLocal.set((l) => ({ ...l, submissions: [sub, ...l.submissions] }))
    clearDraft(`expense-${site.atmId}`)
    setBusy(false)
    toast.success(`${exps.length} expense(s) for ${site.atmId} submitted: ${inrP(total)}`)
    resetForm()
    onDone?.()
  }

  const set = (k: keyof Entry) => (v: string) => setEntry((x) => ({ ...x, [k]: v }))
  const off = !site

  return (
    <Card className={CRISP_CARD}>
      <CardHeader
        title="2. Expense entry"
        icon="fileText"
        description={category ? `Applicable heads for ${category.code} · ${category.name}: ${category.expenseRules.join(', ')}` : undefined}
        action={
          <Button size="sm" variant="brand-outline" icon="plus" disabled={off} onClick={openNew}>
            Add expense
          </Button>
        }
      />
      <div className="space-y-4 p-4">
        {formErr.site ? <Alert tone="error">{formErr.site}</Alert> : null}
        <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr] sm:items-end">
          <Field label="Expense month" required error={formErr.month}>
            <Input type="month" value={month} max={todayIso().slice(0, 7)} disabled={off} onChange={onSelect(setMonth)} />
          </Field>
          <p className="pb-2 text-label text-muted">Every expense added below must fall in this month.</p>
        </div>
        <div className="overflow-hidden rounded-lg border border-line">
          <MiniTable
            heads={[
              'S.N.',
              'Expense category',
              'Expense date',
              'Purpose / description',
              'Bill / reference no.',
              'Amount',
              'Payment mode',
              'Documents',
              'Actions',
            ]}
            empty="No expenses added yet."
            rows={rows.map((r, i) => [
              i + 1,
              <span key="h" className={`font-medium ${editing === r.id ? 'text-warning-700' : ''}`}>
                {r.head}
              </span>,
              dmy(r.date),
              r.description,
              r.billNo || '—',
              <span key="a" className="block text-right">
                {tableNum(r.amount)}
              </span>,
              r.mode,
              r.document ? (
                <span key="d" className="inline-flex items-center gap-1 text-brand-700">
                  {r.document}
                  <button
                    type="button"
                    aria-label="Remove document"
                    className="text-danger-600"
                    onClick={() => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, document: undefined } : x)))}
                  >
                    ×
                  </button>
                </span>
              ) : (
                <PickFile
                  key="d"
                  label="Attach"
                  accept=".pdf,.jpg,.jpeg,.png"
                  maxMb={10}
                  onProblem={(m) => toast.error(m)}
                  onFiles={([file]) => setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, document: file.name } : x)))}
                />
              ),
              <span key="x" className="flex gap-1">
                <Button size="sm" variant="edit-outline" icon="edit" aria-label="Edit" onClick={() => editRow(r)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="danger-outline"
                  icon="trash"
                  aria-label="Delete"
                  onClick={() => {
                    setRows((rs) => rs.filter((x) => x.id !== r.id))
                    if (editing === r.id) {
                      setEditing(null)
                      setEntry(EMPTY_ENTRY)
                    }
                  }}
                >
                  Delete
                </Button>
              </span>,
            ])}
          />
        </div>
        {formErr.rows ? <p className="text-label text-danger-700">{formErr.rows}</p> : null}

        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Field label="Upload bills and payment documents (multiple)" error={formErr.bills}>
            <MultiFileDrop files={bills} onChange={setBills} onError={(m) => toast.error(m)} />
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-brand-100 bg-brand-50 px-5 py-4">
            <span className="text-body font-semibold text-ink">Total expense amount</span>
            <span className="text-page font-semibold text-ink tabular-nums">{inrP(total)}</span>
          </div>
        </div>

        <div className="border-t border-line pt-4">
          <label className="flex items-start gap-2 text-body text-ink">
            <input type="checkbox" className="mt-0.5" checked={declaration} onChange={(e) => setDeclaration(e.target.checked)} />
            <span>
              <b>Site expense declaration</b>: I hereby declare that the above expenses are true and incurred for the ATM site as per bills
              and company policy.
            </span>
          </label>
          {formErr.declaration ? <p className="mt-1 text-label text-danger-700">{formErr.declaration}</p> : null}
        </div>
        {/* 19.12.2026 (client): one form format — Cancel left, Save draft / Submit right, pinned to the bottom */}
        <div className={FORM_BAR}>
          <Button
            variant="danger-outline"
            icon="x"
            onClick={() => {
              resetForm()
              if (onDone) onDone()
              else toast.info('Entry cleared')
            }}
          >
            Cancel
          </Button>
          <Button variant="brand-outline" icon="file" onClick={saveDraftNow}>
            Save draft
          </Button>
          <Button icon="send" loading={busy} onClick={() => void submit()}>
            Submit
          </Button>
        </div>
      </div>
      <Modal
        open={entryOpen}
        onClose={closeEntry}
        size="lg"
        icon="fileText"
        title={editing ? 'Edit expense' : 'Add expense'}
        description={
          month
            ? `Expense month: ${monthLabel(month)}${category ? ` · applicable heads for ${category.code}: ${category.expenseRules.join(', ')}` : ''}`
            : 'Choose the expense month on the page first.'
        }
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={closeEntry}>
              Cancel
            </Button>
            <Button icon={editing ? 'check' : 'plus'} onClick={() => addRow() && setEntryOpen(false)}>
              {editing ? 'Update expense' : 'Add expense'}
            </Button>
          </>
        }
      >
        {entryErr.month ? (
          <Alert tone="error" className="mb-3">
            {entryErr.month}
          </Alert>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Expense date" required error={entryErr.date}>
            <Input type="date" value={entry.date} onChange={onSelect(set('date'))} />
          </Field>
          <Field label="Expense category" required error={entryErr.head}>
            <Select value={entry.head} onChange={onSelect(set('head'))}>
              <option value="">Select</option>
              {EXPENSE_HEADS.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </Select>
          </Field>
          <Field label="Amount" required error={entryErr.amount}>
            <RupeeText value={entry.amount} invalid={!!entryErr.amount} onChange={set('amount')} />
          </Field>
          <Field label="Payment mode" required error={entryErr.mode}>
            <Select value={entry.mode} onChange={onSelect(set('mode'))}>
              <option value="">Select</option>
              {MODES.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          </Field>
          <Field label="Bill / reference no." error={entryErr.billNo}>
            <Input value={entry.billNo} onChange={onSelect(set('billNo'))} />
          </Field>
          <Field label="Purpose / description">
            <Input value={entry.description} onChange={onSelect(set('description'))} />
          </Field>
        </div>
      </Modal>
    </Card>
  )
}

/** Multiple PDF / JPG / PNG files, 10 MB each, no duplicate names (as the current MultiFileDrop). */
function MultiFileDrop({
  files,
  onChange,
  onError,
  accept = '.pdf,.jpg,.jpeg,.png',
  maxMb = 10,
}: {
  files: FileRef[]
  onChange: (f: FileRef[]) => void
  onError: (m: string) => void
  accept?: string
  maxMb?: number
}) {
  const take = (list: File[]) => {
    const fresh = list.filter((f, i) => !files.some((x) => x.name === f.name) && list.findIndex((x) => x.name === f.name) === i)
    if (fresh.length < list.length) onError('A file with the same name is already attached')
    if (fresh.length) onChange([...files, ...fresh.map((f) => ({ name: f.name, size: f.size, file: f }))])
  }
  return (
    <div className="flex flex-col gap-1.5">
      {files.map((f) => (
        <FileRow key={f.name} name={f.name} size={f.size} onRemove={() => onChange(files.filter((x) => x.name !== f.name))} />
      ))}
      <FileDrop multiple accept={accept} maxMb={maxMb} onFiles={take} />
    </div>
  )
}

function ExpenseGroupModal({ groupKey, onClose, limit }: { groupKey: string; onClose: () => void; limit: number | null }) {
  const b = useBusiness()
  const local = useBmLocal()
  const toast = useToast()
  const [atmId, month = ''] = groupKey.split('|')
  const ex = useMemo(() => b.expenses.filter((e) => e.atmId === atmId && e.month === month), [b.expenses, atmId, month])
  const subs = local.submissions.filter((s) => s.atmId === atmId && s.month === month)
  const maker = subs[0]?.submittedBy ?? SEED_MAKER
  const recorded = ex.filter((e) => e.status === 'Recorded')
  const recordedTotal = sumP(recorded.map((e) => e.amount))
  const role = currentRole()
  const overLimit =
    limit !== null && recordedTotal > limit && !accessCan('finance.payouts', 'Approve', role === 'Super Admin' || role === 'Admin', role)
  const block =
    checkerBlock(maker) ??
    (overLimit ? `Total ${rs(recordedTotal)} exceeds the approval limit ${rs(limit ?? 0)}: Super Admin / Admin approval required.` : null)
  const [pay, setPay] = useState<Record<string, string>>({})
  const [payDate, setPayDate] = useState(todayIso())
  const [busy, setBusy] = useState('')

  const decide = async (to: 'Approved' | 'Rejected') => {
    if (block) {
      toast.error(block)
      return
    }
    const ids = new Set(recorded.map((e) => e.id))
    const by = currentUserName()
    const at = nowIso()
    setBusy(to)
    let ok = true
    if (apiEnabled) ok = await apiDecideExpenses([...ids], to)
    else {
      businessStore.set((s) => ({ ...s, expenses: s.expenses.map((e) => (ids.has(e.id) ? { ...e, status: to } : e)) }))
      logPayout({
        by,
        area: 'BM Site Expenses',
        ref: `${atmId} ${month}`,
        action: `Expenses ${to.toLowerCase()}`,
        after: `${ids.size} items · ${inrP(recordedTotal)}`,
      })
    }
    setBusy('')
    if (!ok) return
    bmLocal.set((l) => ({
      ...l,
      submissions: l.submissions.map((s) =>
        s.atmId === atmId && s.month === month
          ? to === 'Approved'
            ? { ...s, approvedAt: at, approvedBy: by }
            : { ...s, rejectedAt: at, rejectedBy: by }
          : s,
      ),
    }))
    toast.success(`${ids.size} expense(s) ${to.toLowerCase()}`)
  }

  const recordPayment = async (e: BmExpense) => {
    const amt = parseRupees(pay[e.id] ?? '')
    const due = e.amount - e.paid
    if (!Number.isFinite(amt) || amt <= 0 || amt > due) {
      toast.error(`Enter a payment between ₹0.01 and ${inrP(due)}`)
      return
    }
    if (!payDate) {
      toast.error('Payment date is required')
      return
    }
    const paid = e.paid + amt
    const status: ExpenseStatus = paid >= e.amount ? 'Paid' : 'Partially Paid'
    setBusy(`pay-${e.id}`)
    let ok = true
    if (apiEnabled) ok = await apiPayExpense(e.id, amt, payDate, e.paymentMode ?? 'Bank Transfer')
    else {
      businessStore.set((s) => ({
        ...s,
        expenses: s.expenses.map((x) => (x.id === e.id ? { ...x, paid, status, paymentDate: payDate } : x)),
      }))
      logPayout({
        by: currentUserName(),
        area: 'BM Site Expenses',
        ref: e.id,
        action: 'Payment recorded',
        before: inrP(e.paid),
        after: inrP(paid),
      })
    }
    setBusy('')
    if (!ok) return
    setPay((p) => ({ ...p, [e.id]: '' }))
    toast.success(`${e.head}: ${status}`)
  }
  const markDue = (e: BmExpense) => {
    if (apiEnabled) {
      toast.info('The server derives Due / Overdue from the due date: there is no manual "Mark Due" endpoint.')
      return
    }
    businessStore.set((s) => ({ ...s, expenses: s.expenses.map((x) => (x.id === e.id ? { ...x, status: 'Due' } : x)) }))
    toast.success(`${e.head} marked Due`)
  }

  return (
    <Modal
      open
      size="2xl"
      title={`Expenses · ${atmId} · ${month ? monthLabel(month) : '—'}`}
      description={`Submitted by ${maker}${subs[0] ? ` on ${dmyTime(subs[0].submittedAt)}` : ''}`}
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-end justify-between gap-3">
          <Field label="Payment date">
            <Input type="date" className="w-40!" value={payDate} max={todayIso()} onChange={onSelect(setPayDate)} />
          </Field>
          {recorded.length > 0 ? (
            <div className="flex flex-col items-end gap-2">
              {block ? <span className="max-w-[460px] text-right text-label text-warning-700">{block}</span> : null}
              <div className="flex flex-wrap gap-2">
                <Button variant="danger" icon="x" disabled={!!block} loading={busy === 'Rejected'} onClick={() => void decide('Rejected')}>
                  Reject {recorded.length}
                </Button>
                <Button icon="check" disabled={!!block} loading={busy === 'Approved'} onClick={() => void decide('Approved')}>
                  Approve {recorded.length} · {rs(recordedTotal)}
                </Button>
              </div>
            </div>
          ) : (
            <span className="text-label text-muted">No expenses awaiting approval.</span>
          )}
        </div>
      }
    >
      {!ex.length ? (
        <EmptyState icon="receipt" title="No expenses for this site and month" />
      ) : (
        <div className="-mx-4 overflow-hidden border-y border-line">
          <MiniTable
            heads={['Category', 'Date', 'Description', 'Bill / ref', 'Mode', 'Doc', 'Amount', 'Paid', 'Status', 'Payment']}
            empty="No expenses."
            rows={ex.map((e) => {
              const st = effectiveStatus(e)
              const payable = ['Approved', 'Due', 'Partially Paid', 'Overdue'].includes(st)
              return [
                <span key="h" className="font-medium">
                  {e.head}
                </span>,
                dmy(e.billDate),
                e.remarks ?? '—',
                e.invoiceNo ?? '—',
                e.paymentMode ?? '—',
                e.document ? (
                  <span key="d" className="text-brand-700">
                    {e.document}
                  </span>
                ) : (
                  '—'
                ),
                <span key="a" className="block text-right">
                  {tableNum(e.amount)}
                </span>,
                <span key="p" className="block text-right">
                  {tableNum(e.paid)}
                </span>,
                <StatusTag key="s" status={st} />,
                payable ? (
                  <span key="pay" className="flex items-center gap-1">
                    <RupeeText
                      cell
                      className="w-28"
                      aria-label="Payment amount"
                      placeholder={rupeesInput(e.amount - e.paid)}
                      value={pay[e.id] ?? ''}
                      onChange={(v) => setPay((p) => ({ ...p, [e.id]: v }))}
                    />
                    <Button icon="wallet" size="sm" loading={busy === `pay-${e.id}`} onClick={() => void recordPayment(e)}>
                      Pay
                    </Button>
                    {st === 'Approved' ? (
                      <Button icon="clock" size="sm" variant="secondary" onClick={() => markDue(e)}>
                        Due
                      </Button>
                    ) : null}
                  </span>
                ) : (
                  '—'
                ),
              ]
            })}
          />
        </div>
      )}
      {subs.some((s) => s.bills.length) ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {subs
            .flatMap((s) => s.bills)
            .map((f, i) => (
              <Badge key={f.name + i} tone="info">
                {f.name}
              </Badge>
            ))}
        </div>
      ) : null}
    </Modal>
  )
}
