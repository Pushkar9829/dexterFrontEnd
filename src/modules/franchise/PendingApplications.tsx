// Submitted franchise applications that are not franchises / sites yet (approval creates them): Under review and
// KYC pending. Shown on Master data and the projects list (box above the list) and in Admin approvals (Applications tab).
import { Link, useNavigate } from 'react-router-dom'
import { get } from '@/lib/api'
import { Badge, Card, DataTable, EmptyState } from '@/ds/ui'
import { fmtDateTime } from '@/lib/dates'
import { useApi, type Page } from '@/lib/useApi'
import type { AppGstRef } from './shared'
import { useRights } from './shared'

const PENDING_STATUSES = ['Under review', 'KYC pending'] as const
export type PendingApp = {
  appId: string
  applicantName: string
  kycStatus?: string
  applicantEmail?: string
  type: string
  status: string
  city?: string
  state?: string
  submittedAt?: string
  gst?: AppGstRef
  network?: { frId?: string; siteIds?: string[] }
  form?: { franchiseName?: string; siteName?: string; siteNumber?: string; existingAtmId?: string; contactNumber?: string; email?: string }
}

/** Every Under review / KYC pending application (newest submission first); empty when the role cannot view applications. */
export function usePendingApplications() {
  const allowOnb = useRights('Onboarding')
  const can = allowOnb('View')
  return useApi(
    () =>
      can
        ? Promise.all(PENDING_STATUSES.map((status) => get<Page<PendingApp>>('/onboarding/applications', { status, limit: 100 }))).then(
            (ps) => ps.flatMap((x) => x.items).sort((a, b) => String(b.submittedAt ?? '').localeCompare(String(a.submittedAt ?? ''))),
          )
        : Promise.resolve([] as PendingApp[]),
    [can],
  )
}

export function PendingApplicationsTable({ rows, loading, empty }: { rows: PendingApp[]; loading?: boolean; empty?: React.ReactNode }) {
  const navigate = useNavigate()
  return (
    <DataTable
      numberFrom={0}
      loading={loading}
      rows={rows}
      rowKey={(a: PendingApp) => a.appId}
      onRowClick={(a: PendingApp) => navigate(`/franchise/registrations/${encodeURIComponent(a.appId)}`)}
      minWidth={820}
      empty={
        empty ?? (
          <EmptyState
            icon="inbox"
            title="No applications waiting"
            description="Submitted applications appear here until they are approved or rejected."
          />
        )
      }
      columns={[
        {
          key: 'id',
          header: 'Application',
          cell: (a: PendingApp) => <span className="whitespace-nowrap font-medium text-brand-700 tabular-nums">{a.appId}</span>,
        },
        {
          key: 'name',
          header: 'Applicant',
          cell: (a: PendingApp) => <span className="block max-w-[14rem] truncate">{a.form?.franchiseName || a.applicantName}</span>,
        },
        {
          key: 'atm',
          header: 'ATM ID',
          cell: (a: PendingApp) => <span className="font-mono text-body">{a.form?.existingAtmId || '—'}</span>,
        },
        {
          key: 'site',
          header: 'Site',
          cell: (a: PendingApp) => <span className="block max-w-[14rem] truncate text-ink-soft">{a.form?.siteName || '—'}</span>,
        },
        {
          key: 'loc',
          header: 'Location',
          cell: (a: PendingApp) => (
            <span className="whitespace-nowrap text-ink-soft">{[a.city, a.state].filter(Boolean).join(', ') || '—'}</span>
          ),
        },
        { key: 'type', header: 'Type', cell: (a: PendingApp) => <span className="whitespace-nowrap">{a.type}</span> },
        {
          key: 'status',
          header: 'Status',
          cell: (a: PendingApp) => (
            <Badge tone={a.status === 'KYC pending' ? 'info' : 'warning'} dot>
              {a.status}
            </Badge>
          ),
        },
        {
          key: 'sub',
          header: 'Submitted',
          cell: (a: PendingApp) => <span className="whitespace-nowrap text-muted">{a.submittedAt ? fmtDateTime(a.submittedAt) : '—'}</span>,
        },
      ]}
    />
  )
}

/** Box above a list: hidden when nothing is waiting; scrolls after about five rows so the list below stays in view. */
export function PendingApplicationsBox({ title = 'Submitted applications' }: { title?: string }) {
  const pending = usePendingApplications()
  // An application whose site installation has started already has its site in the list below.
  const rows = (pending.data ?? []).filter((a) => !a.network?.siteIds?.length)
  if (!rows.length) return null
  return (
    <Card className="mb-4 shrink-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <span className="text-body font-semibold">
          {title} <Badge tone="warning">{rows.length}</Badge>
        </span>
        <Link
          to="/franchise/network-registrations/approvals?tab=Applications"
          className="text-body font-medium text-brand-700 hover:underline"
        >
          Open in Admin approvals
        </Link>
      </div>
      <div className="max-h-52 overflow-y-auto">
        <PendingApplicationsTable rows={rows} />
      </div>
    </Card>
  )
}
