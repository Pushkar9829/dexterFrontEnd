// OTC link (`/operations/eod/otc/:token`): the franchise's authorised user fills their details and gets a one-time
// code linked to the EOD; afterwards the code is view-only. Same checks and call (`generateOtcAsync`) as before.
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { eodLoader, generateOtcAsync, useEod } from '@/data/eodStore'
import { apiEnabled } from '@/data/opsApi'
import {
  CRISP_SCOPE,
  Alert,
  Button,
  Card,
  CardHeader,
  DetailList,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Loading,
  PageHeader,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { day, onSelect, when } from '../shared'

const CRUMBS = [
  { label: 'Operations', to: '/operations' },
  { label: 'CRM EOD request', to: '/operations/crm-eod-request' },
]

export default function OtcLink() {
  const { token = '' } = useParams()
  return <OtcForm key={token} token={token} />
}

function OtcForm({ token }: { token: string }) {
  const { records } = useEod()
  const load = eodLoader.use()
  const r = records.find((x) => x.otcLinkToken && x.otcLinkToken === token)
  const [f, setF] = useState({ name: '', designation: '', mobile: '', purpose: 'Vault opening for EOD' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => onSelect((v) => setF((p) => ({ ...p, [k]: v })))

  if (!r && apiEnabled && !load.loaded && !load.error) return <Loading label="Loading the OTC link…" />
  if (!r)
    return (
      <>
        <PageHeader title="OTC link" breadcrumbs={[...CRUMBS, { label: 'OTC link' }]} />
        <Card className="p-6">
          <EmptyState
            icon="alertTriangle"
            title="This OTC link is invalid or has been withdrawn"
            action={
              <LinkButton icon="eye" to="/operations/crm-eod-request" variant="brand-outline" size="sm">
                Open the EOD master
              </LinkButton>
            }
          />
        </Card>
      </>
    )

  const submit = async () => {
    setBusy(true)
    const res = await generateOtcAsync(token, f)
    setBusy(false)
    setErr(res.error ?? '')
  }

  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        info="For the franchise's authorised user. The code is generated once, linked to the EOD and then shown view-only."
        title="Generate OTC (one-time code)"
        breadcrumbs={[...CRUMBS, { label: r.id, to: `/operations/crm-eod-request/record/${r.id}` }, { label: 'OTC' }]}
      />
      <div className="grid max-w-4xl gap-3 md:grid-cols-2">
        <Card>
          <CardHeader title="EOD reference" />
          <DetailList
            items={[
              { label: 'EOD', value: r.id },
              { label: 'Type', value: `${r.type} EOD` },
              { label: 'ATM / site', value: `${r.atmId} · ${r.siteId}` },
              { label: 'Franchise', value: r.franchiseName },
              { label: 'EOD date', value: day(r.eodDate) },
              { label: 'Docket', value: r.docket?.no ?? '—' },
            ]}
          />
        </Card>
        {r.otc ? (
          <Card>
            <CardHeader title="OTC (view only)" />
            <div className="space-y-3 p-4">
              <div className="flex items-center gap-3 rounded-lg bg-brand-50 p-4">
                <Icon name="lock" size={20} className="text-brand-600" />
                <div>
                  <div className="font-mono text-stat font-bold tracking-wider text-brand-700">{r.otc.code}</div>
                  <div className="text-label text-muted">
                    Generated {when(r.otc.generatedAt)} by {r.otc.generatedBy} ({r.otc.designation})
                  </div>
                </div>
              </div>
              <p className="text-label text-muted">
                Linked to {r.id} / docket {r.docket?.no}. It cannot be edited or regenerated.
              </p>
              <LinkButton to={`/operations/crm-eod-request/record/${r.id}`} variant="secondary" size="sm" iconRight="arrowRight">
                Back to the EOD record
              </LinkButton>
            </div>
          </Card>
        ) : r.stage !== 'Docket Generated' ? (
          <Card>
            <CardHeader title="OTC" />
            <div className="p-4">
              <Alert tone="warning">OTC can be generated only after the docket is issued (current stage: {r.stage}).</Alert>
            </div>
          </Card>
        ) : (
          <Card>
            <CardHeader title="Authorised user details" />
            <div className="space-y-3 p-4">
              <Field label="Authorised user name" required>
                <Input value={f.name} onChange={set('name')} />
              </Field>
              <Field label="Designation" required>
                <Input value={f.designation} onChange={set('designation')} placeholder="Proprietor / Partner / Authorised signatory" />
              </Field>
              <Field label="Registered mobile (10 digits)" required>
                <Input
                  inputMode="numeric"
                  maxLength={10}
                  value={f.mobile}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setF((p) => ({ ...p, mobile: e.target.value.replace(/\D/g, '') }))}
                />
              </Field>
              <Field label="Purpose" required>
                <Input value={f.purpose} onChange={set('purpose')} />
              </Field>
              {err ? <Alert tone="error">{err}</Alert> : null}
              <Button className="w-full" icon="key" loading={busy} onClick={() => void submit()}>
                Generate OTC
              </Button>
            </div>
          </Card>
        )}
      </div>
    </div>
  )
}
