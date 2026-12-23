// Identity & Access › Network permissions (Dexter only): the most an SMF, MF or franchise can ever open or do.
// Owners share these rights among their own team; a right taken away here is gone for everyone of that type at once.
import { useState } from 'react'
import { useApi } from '@/lib/useApi'
import { Badge, Button, Card, CardHeader, CRISP_SCOPE, ErrorState, Loading, PageHeader, Segmented } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { TIER_SHORT } from '@/shell/ShowingSwitch'
import { loadNetworkPermissions, saveNetworkPermissions, type NetworkTier } from './api'
import { Grants } from './Grants'

const id = (tier: NetworkTier, key: string) => `${tier}|${key}`
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

export default function NetworkPermissions() {
  const toast = useToast()
  const load = useApi(loadNetworkPermissions, [], { live: false })
  const [tier, setTier] = useState<NetworkTier>('Super Master')
  const [edit, setEdit] = useState<Record<string, string[]>>({})
  const [saving, setSaving] = useState(false)
  const d = load.data
  const changes = Object.entries(edit).flatMap(([k, actions]) => {
    const [t, key] = k.split('|') as [NetworkTier, string]
    return same(d?.boxes.find((b) => b.key === key)?.allowed[t] ?? [], actions) ? [] : [{ tier: t, key, actions }]
  })
  const type = d?.types.find((t) => t.tier === tier)
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title="Network permissions"
        breadcrumbs={[{ label: 'Access control', to: '/identity-and-access/access-control' }]}
        meta={changes.length ? <Badge tone="warning">{`${changes.length} not saved`}</Badge> : null}
        actions={
          <>
            <Button size="sm" variant="danger-outline" icon="x" disabled={!changes.length} onClick={() => setEdit({})}>
              Discard
            </Button>
            <Button size="sm" icon="check" disabled={!changes.length} onClick={() => setSaving(true)}>
              Save changes
            </Button>
          </>
        }
      />
      {load.error && !d ? <ErrorState message={load.error} onRetry={load.reload} /> : null}
      {!d && !load.error ? <Loading /> : null}
      {d ? (
        <div className="flex flex-col gap-4">
          <Segmented
            label="Member type"
            value={tier}
            onChange={setTier}
            options={d.types.map((t) => ({ value: t.tier, label: TIER_SHORT[t.tier] }))}
          />
          <Card>
            <CardHeader
              title={`What every ${TIER_SHORT[tier]} may have`}
              description={`Up to ${type?.limit ?? 0} logins each. The super admin of each one shares these rights among its team.`}
              icon="shield"
            />
            <div className="p-4">
              <Grants
                boxes={d.boxes}
                value={(k) => edit[id(tier, k)] ?? d.boxes.find((b) => b.key === k)?.allowed[tier] ?? []}
                onChange={(k, a) => setEdit((c) => ({ ...c, [id(tier, k)]: a }))}
              />
            </div>
          </Card>
        </div>
      ) : null}
      {saving ? (
        <ReasonDialog
          title="Save network permissions?"
          description="The change applies at once to every member of the changed type and to all their team members."
          confirmLabel="Save changes"
          minLength={3}
          maxLength={300}
          closeOnSuccess
          onClose={() => setSaving(false)}
          onConfirm={async (reason) => {
            load.setData(await saveNetworkPermissions(changes, reason))
            setEdit({})
            toast.success('Network permissions saved')
          }}
        />
      ) : null}
    </div>
  )
}
