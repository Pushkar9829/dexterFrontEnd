// Phones and computers of an organisation's people. The super admin approves the devices of the team; Dexter approves
// the super admins' own (and may decide any of them on the franchise record).
import { useState } from 'react'
import { fmtDateTime } from '@/lib/dates'
import { useApi } from '@/lib/useApi'
import { Button, Card, CardHeader, DataTable, EmptyState, ErrorState, Loading } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { StatusBadge } from '@/ds/StatusBadge'
import { useToast } from '@/ds/useToast'
import type { DeviceDecision, OrgDevice, orgApi } from './api'

const ASK: Record<DeviceDecision, { title: string; confirm: string; tone?: 'danger' | 'success'; text: string; done: string }> = {
  approve: {
    title: 'Approve this device?',
    confirm: 'Approve',
    tone: 'success',
    text: 'The person can sign in on it. An older device of the same person may be switched off.',
    done: 'Device approved',
  },
  reject: { title: 'Reject this device?', confirm: 'Reject', tone: 'danger', text: 'Sign-in on it is refused.', done: 'Device rejected' },
  deactivate: {
    title: 'Deactivate this device?',
    confirm: 'Deactivate',
    tone: 'danger',
    text: 'The person is signed out of it at once.',
    done: 'Device deactivated',
  },
}

export function TeamDevices(p: { api: ReturnType<typeof orgApi>; org?: string; mayDecide: (d: OrgDevice) => boolean }) {
  const toast = useToast()
  const load = useApi(p.api.devices, [p.org])
  const [ask, setAsk] = useState<{ device: OrgDevice; what: DeviceDecision } | null>(null)
  const waiting = load.data?.items.filter((d) => d.status === 'Pending Approval').length ?? 0
  return (
    <Card>
      <CardHeader
        title="Devices"
        description={waiting ? `${waiting} waiting for approval` : 'None waiting for approval'}
        icon="smartphone"
      />
      {load.error && !load.data ? <ErrorState message={load.error} onRetry={load.reload} /> : null}
      {!load.data && !load.error ? <Loading /> : null}
      {load.data ? (
        <DataTable
          minWidth={760}
          rows={load.data.items}
          rowKey={(d: OrgDevice) => d.deviceId}
          empty={
            <EmptyState icon="smartphone" title="No devices yet" description="A device appears here at a person's first sign-in on it." />
          }
          columns={[
            { key: 'name', header: 'Person', cell: (d: OrgDevice) => <span className="font-medium text-ink">{d.name}</span> },
            {
              key: 'device',
              header: 'Device',
              cell: (d: OrgDevice) => (
                <span className="block">
                  <span className="block text-ink-soft">{d.model}</span>
                  <span className="block text-caption text-muted">
                    {d.platform} · {d.deviceId}
                  </span>
                </span>
              ),
            },
            { key: 'status', header: 'Status', cell: (d: OrgDevice) => <StatusBadge value={d.status} /> },
            {
              key: 'since',
              header: 'Registered',
              cell: (d: OrgDevice) => <span className="whitespace-nowrap text-muted">{fmtDateTime(d.registeredAt)}</span>,
            },
            { key: 'by', header: 'Approved by', cell: (d: OrgDevice) => d.approvedBy ?? '—' },
            {
              key: 'act',
              header: 'Actions',
              cell: (d: OrgDevice) =>
                !p.mayDecide(d) || !['Pending Approval', 'Registered'].includes(d.status) ? (
                  <span className="text-subtle">{d.status === 'Pending Approval' ? 'Dexter approves' : '—'}</span>
                ) : d.status === 'Pending Approval' ? (
                  <span className="flex flex-wrap gap-1.5">
                    <Button size="sm" variant="success-outline" icon="check" onClick={() => setAsk({ device: d, what: 'approve' })}>
                      Approve
                    </Button>
                    <Button size="sm" variant="danger-outline" icon="x" onClick={() => setAsk({ device: d, what: 'reject' })}>
                      Reject
                    </Button>
                  </span>
                ) : (
                  <Button size="sm" variant="danger-outline" icon="power" onClick={() => setAsk({ device: d, what: 'deactivate' })}>
                    Deactivate
                  </Button>
                ),
            },
          ]}
        />
      ) : null}
      {ask ? (
        <ReasonDialog
          title={ASK[ask.what].title}
          description={`${ask.device.name}, ${ask.device.model}. ${ASK[ask.what].text}`}
          confirmLabel={ASK[ask.what].confirm}
          tone={ASK[ask.what].tone}
          minLength={3}
          maxLength={300}
          closeOnSuccess
          onClose={() => setAsk(null)}
          onConfirm={async (note) => {
            load.setData(await p.api.decideDevice(ask.device.deviceId, ask.what, note))
            toast.success(ASK[ask.what].done)
          }}
        />
      ) : null}
    </Card>
  )
}
