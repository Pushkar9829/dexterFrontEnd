// New / edit ALF request (`/operations/alf-forecast/new`, `?edit=ID`): Self Funding sites only, raising on behalf of a
// franchise (API mode, staff) with a mandatory reason, Save draft / Submit / Submit as franchise — same checks
// and save call (`saveAlf`) as the current page.
import { useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useRole } from '@/lib/rbac'
import { useSites } from '@/data/network'
import { apiEnabled } from '@/data/opsApi'
import { isFranchiseeSession } from '@/data/cbrApi'
import { canCreateRole, checkSiteFor } from '@/data/cbr'
import { ALF_PURPOSES, alfLoader, alfStore, saveAlf, useAlf } from './alfData'
import {
  CRISP_SCOPE,
  FORM_BAR,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Input,
  LinkButton,
  Loading,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { MasterSelect } from '@/lib/MasterSelect'
import { onSelect, todayIso } from '../shared'

const CRUMBS = [
  { label: 'Operations', to: '/operations' },
  { label: 'ALF Forecast', to: '/operations/alf-forecast' },
]

export default function AlfForm() {
  const [params] = useSearchParams()
  const editId = params.get('edit') ?? undefined
  const list = useAlf()
  const load = alfLoader.use()
  const waiting = !!editId && !list.some((x) => x.id === editId) && (load.loading || !load.loaded)
  const title = editId ? `Edit ALF ${editId}` : 'New ALF request'
  if (waiting) return <Loading label={`Loading ${editId}…`} />
  return <FormInner key={editId ?? 'new'} editId={editId} title={title} />
}

function FormInner({ editId, title }: { editId?: string; title: string }) {
  const navigate = useNavigate()
  const role = useRole()
  const toast = useToast()
  const sites = useSites()
  const existing = editId ? alfStore.get().find((x) => x.id === editId) : undefined
  const [atmId, setAtmId] = useState(existing?.atmId ?? '')
  const [requestDate, setRequestDate] = useState(existing?.requestDate ?? todayIso())
  const [amount, setAmount] = useState(existing ? String(existing.requestedAmount) : '')
  const [purpose, setPurpose] = useState(existing?.purpose ?? '')
  const [remarks, setRemarks] = useState(existing?.remarks ?? '')
  // API mode, staff: raising on behalf of a franchise needs the franchise / site and a mandatory reason
  const onBehalf = apiEnabled && !isFranchiseeSession()
  const [frId, setFrId] = useState(existing?.frId ?? '')
  const [onBehalfReason, setOnBehalfReason] = useState(existing?.onBehalfReason ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const check = useMemo(() => (atmId.trim() ? checkSiteFor('Cash Loading', atmId) : null), [atmId])
  const sfSites = useMemo(() => sites.sites.filter((s) => s.siteType === 'SF'), [sites])
  const franchiseOptions = useMemo(() => [...new Set(sfSites.map((s) => s.frId))].sort(), [sfSites])
  const allowed = useMemo(() => sfSites.filter((s) => !onBehalf || !frId || s.frId === frId).slice(0, 60), [sfSites, onBehalf, frId])
  const snap = check?.snap
  const header = <PageHeader title={title} breadcrumbs={[...CRUMBS, { label: editId ?? 'New request' }]} />

  if (editId && !existing)
    return (
      <>
        {header}
        <Card className="p-6">
          <EmptyState
            icon="search"
            title={`ALF ${editId} not found`}
            action={
              <LinkButton icon="arrowLeft" to="/operations/alf" variant="secondary" size="sm">
                Back to the register
              </LinkButton>
            }
          />
        </Card>
      </>
    )
  if (!canCreateRole(role))
    return (
      <>
        {header}
        <Card className="p-6">
          <EmptyState icon="lock" title="Not allowed" description={`Your role (${role}) cannot raise ALF requests.`} />
        </Card>
      </>
    )
  if (existing && existing.status !== 'Draft')
    return (
      <>
        {header}
        <Card className="p-6">
          <EmptyState
            icon="lock"
            title="Can no longer be edited"
            description={`${existing.id} is ${existing.status}.`}
            action={
              <LinkButton icon="eye" to={`/operations/alf?record=${existing.id}`} variant="brand-outline" size="sm">
                Open the request
              </LinkButton>
            }
          />
        </Card>
      </>
    )

  const save = async (key: string, submit: boolean, asFranchise: boolean) => {
    if (onBehalf && !existing && onBehalfReason.trim().length < 3)
      return toast.error('Give the reason for raising this ALF on behalf of the franchise (min 3 characters).')
    if (onBehalf && frId && snap && snap.frId !== frId) return toast.error(`ATM ${atmId} belongs to ${snap.frId}, not ${frId}.`)
    setBusy(key)
    const res = await saveAlf(
      {
        atmId,
        requestDate,
        requestedAmount: Number(amount) || 0,
        purpose,
        remarks,
        ...(onBehalf ? { frId: frId || undefined, onBehalfReason } : {}),
      },
      { id: editId, submit, asFranchise },
    )
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    if (submit) toast.success(`${res.id} submitted. A CRM / Operations verification task was created.`)
    else toast.info(`Draft ${res.id} saved`)
    navigate(`/operations/alf?record=${res.id}`)
  }

  return (
    <div data-crisp-page className={`space-y-3 ${CRISP_SCOPE}`}>
      <PageHeader
        title={title}
        breadcrumbs={[...CRUMBS, { label: editId ?? 'New request' }]}
        info="Request → CRM / Ops verification → submit for email → disbursement → cash loading mapping → recovery / adjustment → closed."
        meta={<Badge tone="warning">Self Funding only</Badge>}
      />

      <Card>
        <CardHeader title="1. Site and franchise" icon="atm" description="From the masters" />
        <div className="space-y-3 p-4">
          {onBehalf ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Franchise (raising on behalf)">
                <Select
                  value={frId}
                  disabled={!!existing}
                  onChange={onSelect((v) => {
                    setFrId(v)
                    setAtmId('')
                  })}
                >
                  <option value="">Any franchise</option>
                  {franchiseOptions.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason for raising on behalf" required className="sm:col-span-2">
                <Textarea
                  rows={2}
                  value={onBehalfReason}
                  disabled={!!existing}
                  onChange={onSelect(setOnBehalfReason)}
                  placeholder="e.g. Franchise app unavailable; requested by phone"
                />
              </Field>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="ATM ID" required>
              <Input
                list="alf-atm-list"
                value={atmId}
                onChange={onSelect(setAtmId)}
                placeholder="Search ATM ID / site ID"
                disabled={!!existing}
              />
              <datalist id="alf-atm-list">
                {allowed.map((s) => (
                  <option key={s.siteId} value={s.atmId}>
                    {s.siteId} · {s.location}
                  </option>
                ))}
              </datalist>
            </Field>
            <Field label="Site ID">
              <Input value={snap?.siteId ?? ''} disabled placeholder="From the master" />
            </Field>
            <Field label="Franchise">
              <Input value={snap ? `${snap.franchiseName} · ${snap.frId}` : ''} disabled placeholder="From the master" />
            </Field>
            <Field label="ATM location">
              <Input value={snap?.atmLocation ?? ''} disabled placeholder="From the master" />
            </Field>
          </div>
          {check && !check.ok ? <Alert tone="error">{check.error} ALF is linked to the Self Funding cash loading register.</Alert> : null}
          {check?.ok ? <Alert tone="success">Self Funding site: ALF request allowed.</Alert> : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="2. Request" icon="fileText" />
        <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="ALF request ID">
            <Input value={existing?.id ?? 'Generated on save'} disabled />
          </Field>
          <Field label="Request date" required>
            <Input type="date" value={requestDate} onChange={onSelect(setRequestDate)} />
          </Field>
          <Field label="Requested amount (₹)" required>
            <Input type="number" min={0} value={amount} onChange={onSelect(setAmount)} />
          </Field>
          <Field label="Purpose / reason" required>
            <MasterSelect
              masterKey="alfPurposes"
              value={purpose}
              onChange={setPurpose}
              current={existing?.purpose}
              fallback={ALF_PURPOSES}
            />
          </Field>
          <Field label="Remarks" className="col-span-full">
            <Textarea rows={2} value={remarks} onChange={onSelect(setRemarks)} />
          </Field>
        </div>
      </Card>
      {/* 19.12.2026 (client): Cancel / save pinned to the bottom while the form scrolls — one format for every form */}
      <div className={FORM_BAR}>
        <Button icon="x" onClick={() => navigate('/operations/alf')} variant="danger-outline">
          Cancel
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            icon="file"
            loading={busy === 'draft'}
            disabled={!!busy}
            onClick={() => void save('draft', false, false)}
            variant="brand-outline"
          >
            Save draft
          </Button>
          <Button
            variant={onBehalf ? 'primary' : 'secondary'}
            icon="send"
            loading={busy === 'submit'}
            disabled={!!busy}
            onClick={() => void save('submit', true, false)}
          >
            {onBehalf ? 'Submit on behalf of franchise' : 'Submit (authorised user)'}
          </Button>
          {!onBehalf ? (
            <Button icon="send" loading={busy === 'fr'} disabled={!!busy} onClick={() => void save('fr', true, true)}>
              Submit as franchise
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
