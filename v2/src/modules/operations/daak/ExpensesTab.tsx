// Daak › Linked expenses: courier / postal spend generated into the HRMS expense / bill workflow, one row per
// dispatch. Same store as the current tab. "Mark <next>" is mock mode only for Admin / Finance (in API mode the
// expense workflow lives in HRMS on the server), with the same maker-checker check (bill submitter cannot approve).
import { Link } from 'react-router-dom'
import { apiEnabled } from '@/data/opsApi'
import { setExpenseStatus, useDaakState, type DakExpense, type DakExpenseStatus } from '@/data/daakData'
import { useOpsUser } from '@/pages/operations/recon2/opsAccess'
import { Alert, Badge, Button, Card, DataTable, EmptyState } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { expenseTone, fmtDt, rupees } from './ui'

const NEXT: Partial<Record<DakExpenseStatus, DakExpenseStatus>> = { Submitted: 'Pending Approval', 'Pending Approval': 'Approved', Approved: 'Reimbursed' }

export default function ExpensesTab() {
  const toast = useToast()
  const { expenses } = useDaakState()
  const u = useOpsUser()
  // API mode: the expense workflow lives in HRMS (backend), not on this tab
  const canProcess = !apiEnabled && (u.isAdmin || u.isFinance)
  const advance = (e: DakExpense) => {
    const n = NEXT[e.status]
    if (!n) return
    if (n === 'Approved' && e.billSubmittedBy === u.name) return toast.error('Maker-checker: the bill submitter cannot approve it')
    setExpenseStatus(e.ref, n) // local store (mock mode only)
    toast.success(`${e.ref} → ${n}`)
  }
  const total = expenses.reduce((s, e) => s + e.amount, 0)
  return (
    <div className="space-y-3">
      <Alert
        tone="info"
        action={
          <Link to="/hrms/expenses" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-700 hover:underline">
            Open HRMS expenses <Icon name="externalLink" size={12} />
          </Link>
        }
      >
        Each linked expense carries who paid, the amount, the department / project / site and who submitted the bill — processed in HRMS Expense Management.
      </Alert>
      <Card className="flex flex-col overflow-hidden">
        <DataTable
          rows={expenses}
          rowKey={(e: DakExpense) => e.ref}
          minWidth={1100}
          empty={<EmptyState icon="receipt" title="No courier expense linked yet" description="Create one from an Outward Dak." />}
          columns={[
            { key: 'ref', header: 'Expense ref.', cell: (e: DakExpense) => (<><div className="font-semibold text-brand-700">{e.ref}</div><div className="text-[11px] text-muted">{fmtDt(e.createdAt)}</div></>) },
            { key: 'out', header: 'Outward Dak', cell: (e: DakExpense) => e.outwardId },
            { key: 'date', header: 'Date', cell: (e: DakExpense) => <span className="whitespace-nowrap">{e.date}</span> },
            { key: 'head', header: 'Head / category', cell: (e: DakExpense) => (<>{e.expenseHead}<div className="text-[11px] text-muted">{e.category}</div></>) },
            { key: 'desc', header: 'Description', cell: (e: DakExpense) => (<div className="max-w-64">{e.description}{e.receipt ? <div className="text-[11px] text-muted">Receipt: {e.receipt}</div> : null}</div>) },
            { key: 'paid', header: 'Paid by', cell: (e: DakExpense) => (<>{e.paidBy}<div className="text-[11px] text-muted">{e.paidByKind}</div></>) },
            { key: 'dept', header: 'Dept / project-site', cell: (e: DakExpense) => (<>{e.department}<div className="text-[11px] text-muted">{e.costCentre || '—'}</div></>) },
            { key: 'bill', header: 'Bill submitted by', cell: (e: DakExpense) => e.billSubmittedBy },
            { key: 'amt', header: 'Amount', align: 'right', cell: (e: DakExpense) => <span className="font-semibold tabular-nums">{rupees(e.amount)}</span> },
            { key: 'st', header: 'Status', cell: (e: DakExpense) => <Badge tone={expenseTone(e.status)} dot>{e.status}</Badge> },
            { key: 'act', header: '', cell: (e: DakExpense) => (canProcess && NEXT[e.status] ? <Button size="sm" variant="secondary" onClick={() => advance(e)}>Mark {NEXT[e.status]}</Button> : null) },
          ]}
        />
        {expenses.length ? (
          <div className="flex justify-end gap-6 border-t border-line bg-sunken px-4 py-2 text-[13px] font-semibold">
            <span>Total</span>
            <span className="tabular-nums">{rupees(total)}</span>
          </div>
        ) : null}
      </Card>
    </div>
  )
}
