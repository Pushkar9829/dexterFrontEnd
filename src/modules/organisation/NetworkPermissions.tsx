// Identity & Access › Network permissions (Dexter only): the most an SMF, MF or franchise can ever open or do.
// Owners share these rights among their own team; a right taken away here is gone for everyone of that type at once.
import { useState } from 'react'
import { useApi } from '@/lib/useApi'
import { Badge, Button, Card, CardHeader, CRISP_SCOPE, ErrorState, Field, Input, Loading, PageHeader, Segmented } from '@/ds/ui'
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
  const [logins, setLogins] = useState<Partial<Record<NetworkTier, string>>>({})
  const [saving, setSaving] = useState(false)
  const d = load.data
  const changes = Object.entries(edit).flatMap(([k, actions]) => {
    const [t, key] = k.split('|') as [NetworkTier, string]
    return same(d?.boxes.find((b) => b.key === key)?.allowed[t] ?? [], actions) ? [] : [{ tier: t, key, actions }]
  })
  const type = d?.types.find((t) => t.tier === tier)
  const limits = Object.fromEntries(
    (d?.types ?? []).flatMap((t) => {
      const v = logins[t.tier]?.trim()
      return v === undefined || v === String(t.limit) ? [] : [[t.tier, v]]
    }),
  ) as Partial<Record<NetworkTier, string>>
  const wrong = (v?: string) => v !== undefined && !(/^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 500)
  const unsaved = changes.length + Object.keys(limits).length
  const discard = () => (setEdit({}), setLogins({}))
  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title="Network permissions"
        breadcrumbs={[{ label: 'Access control', to: '/identity-and-access/access-control' }]}
        meta={unsaved ? <Badge tone="warning">{`${unsaved} not saved`}</Badge> : null}
        actions={
          <>
            <Button size="sm" variant="danger-outline" icon="x" disabled={!unsaved} onClick={discard}>
              Discard
            </Button>
            <Button size="sm" icon="check" disabled={!unsaved || Object.values(limits).some(wrong)} onClick={() => setSaving(true)}>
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
              description="The super admin of each one shares these rights among its team."
              icon="shield"
            />
            <div className="space-y-4 p-4">
              <Field
                label="Logins per organisation"
                htmlFor="np-limit"
                error={wrong(limits[tier]) ? 'Enter a whole number from 1 to 500.' : undefined}
                hint="Super admins included. Logins that already exist stay when the number goes down."
              >
                <Input
                  id="np-limit"
                  inputMode="numeric"
                  className="max-w-32"
                  maxLength={3}
                  invalid={wrong(limits[tier])}
                  value={logins[tier] ?? String(type?.limit ?? '')}
                  onChange={(e: { target: { value: string } }) => setLogins((c) => ({ ...c, [tier]: e.target.value }))}
                />
              </Field>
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
            const n = Object.fromEntries(Object.entries(limits).map(([k, v]) => [k, Number(v)]))
            load.setData(await saveNetworkPermissions(changes, reason, n))
            discard()
            toast.success('Network permissions saved')
          }}
        />
      ) : null}
    </div>
  )
}
