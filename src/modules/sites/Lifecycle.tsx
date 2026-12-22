// UAT 08.12.2026 franchise lifecycle: site lifecycle dashboard (Part 5) + the per-site lifecycle panel on the site record
// (LOI stage, CLF chain, cash loading register, operations handover / takeover). Data: GET /sites/lifecycle, steps-check.
import { useState } from 'react'
import { post } from '@/lib/api'
import { StatusBadge } from '@/ds/StatusBadge'
import { Button, Field, Input, Modal, Textarea } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { reloadSite } from './actions'
import { Panel } from '@/ds/Panel'

type Cell = 'Done' | 'In Progress' | 'Pending' | 'Locked'
export type LifecycleRow = {
  siteId: string
  atmId: string
  frId: string
  franchiseName: string
  state?: string
  executive?: string
  status: string
  loiStage: string
  clfStage: string
  loi: Cell
  project: Cell
  legal: Cell
  settlement: Cell
  payout: Cell
  clf: Cell
  firstTxn: Cell
  handover: Cell
  operationsExecutive?: string
  handoverAt?: string
  tasks: { open: number; overdue: number; byDept: Record<string, number> }
  docs?: Record<'LOI' | 'Affidavit' | 'Agreement' | 'KYC' | 'PVC', Cell>
  sd?: Cell
  apna?: Cell
  techLive?: Cell
  cashLive?: Cell
  installStatus?: string
  installId?: string
  steps?: Record<string, string>
}
const CELLS: { key: keyof LifecycleRow; label: string }[] = [
  { key: 'loi', label: 'LOI' },
  { key: 'project', label: 'Project' },
  { key: 'legal', label: 'Legal' },
  { key: 'settlement', label: 'Settlement' },
  { key: 'payout', label: 'Payout' },
  { key: 'clf', label: 'CLF' },
  { key: 'firstTxn', label: 'First TXN' },
  { key: 'handover', label: 'Handover' },
]
const CELL_TONE: Record<string, string> = { Locked: 'neutral' }
const STATUS_TONE: Record<string, string> = { Closed: 'neutral' }
export const CellBadge = ({ c }: { c: Cell }) => <StatusBadge value={c} map={CELL_TONE} label={c === 'Locked' ? '🔒 Locked' : c} />
export const LifecycleStatus = ({ s }: { s?: string }) =>
  s ? <StatusBadge value={s} map={STATUS_TONE} /> : <span className="text-muted">—</span>

const CHECKS: { key: string; label: string }[] = [
  { key: 'siteDetails', label: 'Site details verified' },
  { key: 'projectCompletion', label: 'Project completion confirmed' },
  { key: 'firstTxn', label: 'First transaction verified' },
  { key: 'clfLimit', label: 'CLF / dynamic limit checked' },
  { key: 'cashRegister', label: 'Cash loading register mapped' },
  { key: 'documentsAccounts', label: 'Documents and accounts reviewed' },
]

/** Site record: where the site stands in the A→Z lifecycle, with the Operations actions (cash register, handover). */
export function LifecyclePanel({
  siteId,
  row,
  onChanged,
  readOnly = false,
}: {
  siteId: string
  row: LifecycleRow | null | undefined
  onChanged: () => void
  readOnly?: boolean
}) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [assign, setAssign] = useState<{ name: string; employeeId: string } | null>(null)
  const [take, setTake] = useState<{ checks: Record<string, boolean>; remark: string } | null>(null)
  if (!row) return null
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      await reloadSite(siteId)
      onChanged()
      return true
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Action failed')
      return false
    } finally {
      setBusy(false)
    }
  }
  const base = `/sites/${encodeURIComponent(siteId)}`
  const handoverPending = row.firstTxn === 'Done' && row.handover !== 'Done'
  return (
    <Panel
      flush
      title="Site lifecycle"
      icon="layers"
      description={`${row.status} · LOI: ${row.loiStage} · CLF: ${row.clfStage}`}
      action={
        readOnly ? null : (
          <>
            {row.clfStage === 'Dynamic Limit Mapped' ? (
              <Button
                size="sm"
                variant="secondary"
                loading={busy}
                onClick={() => run(() => post(`${base}/cash-register`, {}), 'Mapped in the cash loading register')}
              >
                Map cash register
              </Button>
            ) : null}
            {handoverPending ? (
              <Button size="sm" variant="secondary" onClick={() => setAssign({ name: row.operationsExecutive ?? '', employeeId: '' })}>
                Assign Ops executive
              </Button>
            ) : null}
            {handoverPending ? (
              <Button size="sm" onClick={() => setTake({ checks: {}, remark: '' })}>
                Confirm takeover
              </Button>
            ) : null}
          </>
        )
      }
    >
      {row.project === 'Locked' ? (
        <div className="border-b border-line bg-warning-50 px-4 py-2 text-body text-warning-800">
          🔒 Project locked – LOI pending. Site installation and TIS start automatically once Legal verifies the signed LOI.
        </div>
      ) : null}
      {handoverPending ? (
        <div className="border-b border-line bg-info-50 px-4 py-2 text-body text-info-800">
          A new ATM site has started its first transaction and is ready for operations handover.
          {row.operationsExecutive ? ` Assigned to ${row.operationsExecutive}.` : ''}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4 lg:grid-cols-8">
        {CELLS.map((c) => (
          <div key={c.key}>
            <div className="text-caption text-muted">{c.label}</div>
            <CellBadge c={row[c.key] as Cell} />
          </div>
        ))}
      </div>
      {row.handover === 'Done' ? (
        <div className="px-4 pb-3 text-body text-muted">
          Handed over to Operations{row.operationsExecutive ? ` · ${row.operationsExecutive}` : ''}
          {row.handoverAt ? ` · ${new Date(row.handoverAt).toLocaleDateString('en-IN')}` : ''}
        </div>
      ) : null}
      {assign && !readOnly ? (
        <Modal
          title="Assign Operations executive"
          onClose={() => setAssign(null)}
          footer={
            <Button
              loading={busy}
              disabled={assign.name.trim().length < 2}
              onClick={async () =>
                (await run(
                  () => post(`${base}/handover/assign`, { name: assign.name.trim(), employeeId: assign.employeeId.trim() || undefined }),
                  'Operations executive assigned',
                )) && setAssign(null)
              }
            >
              Assign
            </Button>
          }
        >
          <div className="space-y-3">
            <Field label="Name" required>
              <Input value={assign.name} onChange={(e: { target: { value: string } }) => setAssign({ ...assign, name: e.target.value })} />
            </Field>
            <Field label="Employee ID">
              <Input
                value={assign.employeeId}
                onChange={(e: { target: { value: string } }) => setAssign({ ...assign, employeeId: e.target.value })}
              />
            </Field>
          </div>
        </Modal>
      ) : null}
      {take && !readOnly ? (
        <Modal
          title="Operations takeover"
          description="Confirm every check. The project is then Closed and Operations owns the site."
          onClose={() => setTake(null)}
          footer={
            <Button
              loading={busy}
              disabled={CHECKS.some((c) => !take.checks[c.key])}
              onClick={async () =>
                (await run(
                  () => post(`${base}/handover/takeover`, { checklist: take.checks, remark: take.remark || undefined }),
                  'Takeover confirmed — site handed over to Operations',
                )) && setTake(null)
              }
            >
              Confirm takeover
            </Button>
          }
        >
          <div className="space-y-2">
            {CHECKS.map((c) => (
              <label key={c.key} className="flex items-center gap-2 text-body">
                <input
                  type="checkbox"
                  checked={!!take.checks[c.key]}
                  onChange={(e) => setTake({ ...take, checks: { ...take.checks, [c.key]: e.target.checked } })}
                />
                {c.label}
              </label>
            ))}
            <Field label="Remark">
              <Textarea value={take.remark} onChange={(e: { target: { value: string } }) => setTake({ ...take, remark: e.target.value })} />
            </Field>
          </div>
        </Modal>
      ) : null}
    </Panel>
  )
}
