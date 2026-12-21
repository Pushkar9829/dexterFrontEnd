// Admin approvals › "Franchises" tab: franchises created directly in the network (not through a registration) that
// still sit in "Pending Approval". GET /franchises?status=Pending Approval (tier / q / paging); Approve → Active,
// Return → Draft, both POST /franchises/:frId/status with a reason (Franchise › Approve on the server, audit-logged).
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { Alert, Button, DataTable, EmptyState, Field, Modal, Pagination, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { fmtDateTime } from '~/lib/dates'
import { useApi } from '~/lib/useApi'
import { message } from './shared'

type PendingFr = { frId: string; name: string; code?: string; tier: string; state?: string; city?: string; parent?: { kind: string; id?: string; name?: string }; owner?: string; createdAt?: string; updatedAt?: string }
type Page = { items: PendingFr[]; total: number; page: number; limit: number; pages: number }

export const usePendingFranchiseCount = () => useApi(() => get<Page>('/franchises', { status: 'Pending Approval', limit: 1 }), [])

export function PendingFranchises({ tier, q, page, limit, onPage, onLimit, canDecide, onChanged }: { tier: string; q: string; page: number; limit: number; onPage: (p: number) => void; onLimit: (n: number) => void; canDecide: boolean; onChanged: () => void }) {
  const toast = useToast()
  const list = useApi(() => get<Page>('/franchises', { status: 'Pending Approval', tier: tier || undefined, q: q.trim() || undefined, page, limit }), [tier, q, page, limit])
  const [act, setAct] = useState<{ fr: PendingFr; approve: boolean } | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const rows = list.data?.items ?? []

  const open = (fr: PendingFr, approve: boolean) => {
    setAct({ fr, approve })
    setReason(approve ? 'Approved after Admin review' : '')
    setError('')
  }
  const decide = async () => {
    if (!act) return
    if (reason.trim().length < 3) return setError('Enter a reason (at least 3 characters).')
    setBusy(true)
    try {
      await post(`/franchises/${encodeURIComponent(act.fr.frId)}/status`, { status: act.approve ? 'Active' : 'Draft', reason: reason.trim() })
      toast.success(act.approve ? `${act.fr.frId} approved and active` : `${act.fr.frId} returned to Draft`)
      setAct(null)
      list.reload()
      onChanged()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {list.error ? (
        <Alert tone="danger" className="m-3" title="Franchises not loaded">
          {list.error}{' '}
          <button type="button" className="font-medium underline" onClick={list.reload}>
            Retry
          </button>
        </Alert>
      ) : null}
      <DataTable
        rows={rows}
        rowKey={(r: PendingFr) => r.frId}
        loading={list.loading && !list.data}
        minWidth={1000}
        empty={<EmptyState icon="checkCircle" title="No franchise waiting for approval" />}
        columns={[
          {
            key: 'id',
            header: 'Franchise ID',
            cell: (r: PendingFr) => (
              <Link to={`/franchise/network/${encodeURIComponent(r.frId)}`} className="font-medium text-brand-700 tabular-nums hover:underline">
                {r.frId}
              </Link>
            ),
          },
          { key: 'name', header: 'Franchise name', cell: (r: PendingFr) => <span className="block max-w-[16rem] truncate font-medium">{r.name}</span> },
          { key: 'code', header: 'Code', cell: (r: PendingFr) => r.code || '—' },
          { key: 'tier', header: 'Tier', cell: (r: PendingFr) => r.tier },
          { key: 'parent', header: 'Parent', cell: (r: PendingFr) => (r.parent ? (r.parent.kind === 'Company' ? 'Dexter India' : r.parent.name || r.parent.id || '—') : '—') },
          { key: 'loc', header: 'Location', cell: (r: PendingFr) => [r.city, r.state].filter(Boolean).join(', ') || '—' },
          { key: 'by', header: 'Created', cell: (r: PendingFr) => <span className="whitespace-nowrap text-muted">{r.createdAt ? fmtDateTime(r.createdAt) : '—'}{r.owner ? ` · ${r.owner}` : ''}</span> },
          {
            key: 'act',
            header: '',
            align: 'right',
            cell: (r: PendingFr) =>
              canDecide ? (
                <span className="flex justify-end gap-1.5">
                  <Button variant="success-outline" size="sm" onClick={() => open(r, true)}>
                    Approve
                  </Button>
                  <Button size="sm" variant="edit-outline" onClick={() => open(r, false)}>
                    Return
                  </Button>
                </span>
              ) : (
                <Link to={`/franchise/network/${encodeURIComponent(r.frId)}`} className="text-body text-brand-700 hover:underline">
                  Open
                </Link>
              ),
          },
        ]}
      />
      {list.data && list.data.total > 0 ? <Pagination page={page} limit={limit} total={list.data.total} onPage={onPage} onLimit={onLimit} /> : null}

      {act ? (
      <Modal
        onClose={busy ? undefined : () => setAct(null)}
        size="sm"
        title={`${act.approve ? 'Approve' : 'Return'} ${act.fr.frId} · ${act.fr.name}`}
        description={act.approve ? 'The franchise becomes Active. The decision and reason are audit-logged.' : 'The franchise goes back to Draft with your reason.'}
        footer={
          <>
            <Button variant="danger-outline" icon="x" onClick={() => setAct(null)} disabled={busy}>
              Cancel
            </Button>
            <Button variant={act.approve ? 'primary' : 'danger'} loading={busy} onClick={() => void decide()}>
              {act.approve ? 'Approve' : 'Return to Draft'}
            </Button>
          </>
        }
      >
        <Field label="Reason" required error={error} htmlFor="pfr-reason">
          <Textarea id="pfr-reason" rows={3} maxLength={300} value={reason} invalid={!!error} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => (setReason(e.target.value), setError(''))} />
        </Field>
      </Modal>
      ) : null}
    </>
  )
}
