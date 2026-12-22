import { useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { emptyRegForm, validateFull, type RegErrors, type RegForm } from './network/model'
import { FORM_BAR, CRISP_SCOPE, Alert, Badge, Button, Loading, PageHeader } from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { useNetworkData } from './networkData'
import { RegSections, formToBody, netreg, regToForm, serverFieldErrors, type ApiReg } from './networkReg'
import { message } from './shared'
import { TIER_CODE } from '@/data/network'
import { TIER_TITLE } from '@/data/franchises'
import { TIER_SLUG } from './tiers'
import { NeedsBackend } from '@/modules/common/NeedsBackend'

// SMF / MF / FR registration (/franchise/register/:tier, ?reg=<REG id> to continue one) — §2.3 Method B: the CRM
// completes the full form. Same sections, fields and checks (validateFull) as the current form
//. Drafts are saved on the server (POST / PATCH /netreg, all 8 sections + KYC
// files); "Submit for approval" saves and then POST /netreg/:id/submit (server re-validates). The franchise and its
// system code are created by the server only when an Admin approves. A draft is opened with ?unmask=1 (Franchise ›
// Edit, audited) so PAN / bank account can be edited. No backend: the current form.

export default function NetworkRegisterPage() {
  const { tier: slug = '' } = useParams()
  const [params] = useSearchParams()
  if (!apiEnabled) return <NeedsBackend />
  const regParam = params.get('reg')
  return regParam ? (
    <LoadExisting key={regParam} id={regParam} slug={slug} />
  ) : TIER_SLUG[slug] ? (
    <RegisterForm key={`new-${slug}`} tier={TIER_SLUG[slug]!} missing={null} />
  ) : (
    <Navigate to="/franchise/master-data" replace />
  )
}

function LoadExisting({ id, slug }: { id: string; slug: string }) {
  const { data, loading, error } = useApi(() => netreg.get(id, true), [id])
  if (loading) return <Loading />
  if (!data) {
    const tier = TIER_SLUG[slug]
    if (!tier) return <Navigate to="/franchise/master-data" replace />
    return <RegisterForm key={`missing-${id}`} tier={tier} missing={{ id, error: error ?? 'Not found' }} />
  }
  return <RegisterForm key={data.regId} tier={data.tier} existing={data} missing={null} />
}

function RegisterForm({
  tier,
  existing,
  missing,
}: {
  tier: ApiReg['tier']
  existing?: ApiReg
  missing: { id: string; error: string } | null
}) {
  const navigate = useNavigate()
  const toast = useToast()
  const net = useNetworkData(false)
  const [reg, setReg] = useState<ApiReg | undefined>(existing)
  const [form, setForm] = useState<RegForm>(() => (existing ? regToForm(existing) : emptyRegForm(tier)))
  const [errors, setErrors] = useState<RegErrors>({})
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('')
  const short = TIER_CODE[tier]
  const methodA = reg?.method === 'A'
  const locked = !!reg?.locked || methodA

  const set = (p: Partial<RegForm>) => {
    setForm((f) => ({ ...f, ...p }))
    setErrors((e) => {
      const keys = Object.keys(p)
      if (!keys.some((k) => k in e || k === 'docs')) return e
      const next = { ...e }
      keys.forEach((k) => delete next[k as keyof RegErrors])
      if ('docs' in p)
        Object.keys(next)
          .filter((k) => k.startsWith('doc:'))
          .forEach((k) => delete next[k as keyof RegErrors])
      return next
    })
  }

  /** Create or update the server draft; returns the saved registration (throws on refusal, field errors shown). */
  const save = async (note: string): Promise<ApiReg> => {
    const body = formToBody(form, reg?.docs)
    try {
      const saved = reg ? await netreg.update(reg.regId, { ...body, note }) : await netreg.create({ tier, method: 'B', ...body })
      const full = await netreg.get(saved.regId, true) // unmasked copy for further editing
      setReg(full)
      return full
    } catch (e) {
      const fe = serverFieldErrors(e)
      if (Object.keys(fe).length) setErrors(fe)
      throw e
    }
  }

  const saveDraft = async () => {
    if (!form.companyName.trim() && !form.contactName.trim()) {
      setErrors({ companyName: 'Enter at least a name before saving a draft', contactName: 'Enter at least a name before saving a draft' })
      return void toast.error('Enter a name before saving the draft')
    }
    setBusy('draft')
    try {
      const r = await save('Draft saved')
      toast.success(`Draft ${r.regId} saved`)
    } catch (e) {
      toast.error('Could not save the draft', message(e))
    } finally {
      setBusy('')
    }
  }

  const submit = async () => {
    const errs = validateFull(form, tier)
    setErrors(errs)
    const count = Object.keys(errs).length
    if (count) {
      toast.error(`${count} field(s) need attention before submitting`)
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    setBusy('submit')
    try {
      const r = await save('Full registration completed by CRM (Method B)')
      const s = await netreg.submit(r.regId)
      setReg(s)
      toast.success(`${short} registration ${s.regId} submitted — waiting for Admin approval`)
      navigate(`/franchise/network-registrations?open=${encodeURIComponent(s.regId)}`)
    } catch (e) {
      const fe = serverFieldErrors(e)
      if (Object.keys(fe).length) setErrors(fe)
      toast.error('Could not submit the registration', message(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div data-crisp-page className={`max-w-[1200px] pb-12 ${CRISP_SCOPE}`}>
      <PageHeader
        title={`${TIER_TITLE[tier]} registration`}
        info="Status flow: Draft → Pending Approval → Active (Admin approval required). The franchise and its system code are created when an Admin approves."
        meta={
          reg ? (
            <Badge>
              {reg.regId} · {reg.stage}
            </Badge>
          ) : null
        }
        breadcrumbs={[
          { label: 'Franchise registrations', to: '/franchise/registrations' },
          { label: 'Network registrations', to: '/franchise/network-registrations' },
        ]}
      />
      {missing ? (
        <Alert tone="warning" className="mb-3" title="Registration not opened">
          {missing.id} could not be opened ({missing.error}). A new registration is started.
        </Alert>
      ) : null}
      {net.error ? (
        <Alert tone="warning" className="mb-3" title="Network not loaded">
          {net.error} Parent choices may be incomplete.
        </Alert>
      ) : null}
      {reg?.stage === 'Returned' && reg.decision ? (
        <Alert tone="warning" className="mb-3" title={`Returned by ${reg.decision.by}`}>
          {reg.decision.reason}. Correct the details and submit again.
        </Alert>
      ) : null}
      {methodA ? (
        <Alert tone="info" className="mb-3" title="Method A registration">
          This registration uses the app link + self KYC flow. Continue it from the network registrations list.
        </Alert>
      ) : locked ? (
        <Alert tone="info" className="mb-3" title={`This registration is ${reg?.stage}`}>
          {reg?.frId ? 'Open the network profile to make changes.' : 'It can no longer be edited.'}
        </Alert>
      ) : null}

      <RegSections
        tier={tier}
        form={form}
        set={set}
        errors={errors}
        systemId={reg?.code ?? 'Given by the server on approval'}
        disabled={locked || !!busy}
        regRef={reg?.regId}
      />

      <div className={FORM_BAR}>
        <Button icon="x" onClick={() => navigate(-1)} disabled={!!busy} variant="danger-outline">
          Cancel
        </Button>
        <Button icon="file" onClick={saveDraft} loading={busy === 'draft'} disabled={locked || busy === 'submit'} variant="brand-outline">
          Save draft
        </Button>
        <Button icon="send" onClick={submit} loading={busy === 'submit'} disabled={locked || busy === 'draft'}>
          Submit for approval
        </Button>
      </div>
    </div>
  )
}
