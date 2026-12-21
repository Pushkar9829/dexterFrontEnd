import { lazy, Suspense, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled } from '@/lib/api'
import { SLUG_TIER, TIER_LONG, TIER_SHORT, emptyRegForm, validateFull, type RegErrors, type RegForm } from '@/pages/franchise/network/model'
import { Alert, Button, Loading, PageHeader } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { useNetworkData } from './networkData'
import { RegSections, formToBody, netreg, regToForm, serverFieldErrors, type ApiReg } from './networkReg'
import { message } from './shared'

// SMF / MF / FR registration (/franchise/register/:tier, ?reg=<REG id> to continue one) — §2.3 Method B: the CRM
// completes the full form. Same sections, fields and checks (validateFull) as the current form
// (pages/franchise/network/Register.tsx). Drafts are saved on the server (POST / PATCH /netreg, all 8 sections + KYC
// files); "Submit for approval" saves and then POST /netreg/:id/submit (server re-validates). The franchise and its
// system code are created by the server only when an Admin approves. A draft is opened with ?unmask=1 (Franchise ›
// Edit, audited) so PAN / bank account can be edited. No backend: the current form.
const LegacyRegister = lazy(() => import('@/pages/franchise/network/Register'))

export default function NetworkRegisterPage() {
  const { tier: slug = '' } = useParams()
  const [params] = useSearchParams()
  if (!apiEnabled)
    return (
      <Suspense fallback={<Loading />}>
        <LegacyRegister />
      </Suspense>
    )
  const regParam = params.get('reg')
  return regParam ? <LoadExisting key={regParam} id={regParam} slug={slug} /> : SLUG_TIER[slug] ? <RegisterForm key={`new-${slug}`} tier={SLUG_TIER[slug]!} missing={null} /> : <Navigate to="/franchise" replace />
}

function LoadExisting({ id, slug }: { id: string; slug: string }) {
  const { data, loading, error } = useApi(() => netreg.get(id, true), [id])
  if (loading) return <Loading />
  if (!data) {
    const tier = SLUG_TIER[slug]
    if (!tier) return <Navigate to="/franchise" replace />
    return <RegisterForm key={`missing-${id}`} tier={tier} missing={{ id, error: error ?? 'Not found' }} />
  }
  return <RegisterForm key={data.regId} tier={data.tier} existing={data} missing={null} />
}

function RegisterForm({ tier, existing, missing }: { tier: ApiReg['tier']; existing?: ApiReg; missing: { id: string; error: string } | null }) {
  const navigate = useNavigate()
  const toast = useToast()
  const net = useNetworkData(false)
  const [reg, setReg] = useState<ApiReg | undefined>(existing)
  const [form, setForm] = useState<RegForm>(() => (existing ? regToForm(existing) : emptyRegForm(tier)))
  const [errors, setErrors] = useState<RegErrors>({})
  const [busy, setBusy] = useState<'' | 'draft' | 'submit'>('')
  const short = TIER_SHORT[tier]
  const methodA = reg?.method === 'A'
  const locked = !!reg?.locked || methodA

  const set = (p: Partial<RegForm>) => {
    setForm((f) => ({ ...f, ...p }))
    setErrors((e) => {
      const keys = Object.keys(p)
      if (!keys.some((k) => k in e || k === 'docs')) return e
      const next = { ...e }
      keys.forEach((k) => delete next[k as keyof RegErrors])
      if ('docs' in p) Object.keys(next).filter((k) => k.startsWith('doc:')).forEach((k) => delete next[k as keyof RegErrors])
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
      navigate(`/franchise/onboarding?open=${encodeURIComponent(s.regId)}`)
    } catch (e) {
      const fe = serverFieldErrors(e)
      if (Object.keys(fe).length) setErrors(fe)
      toast.error('Could not submit the registration', message(e))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="max-w-[1200px] pb-12">
      <PageHeader
        title={`${TIER_LONG[tier]} registration`}
        breadcrumbs={[{ label: 'Master data', to: '/franchise' }, { label: 'Network registrations', to: '/franchise/onboarding' }]}
        actions={
          <Button variant="secondary" size="sm" icon="arrowLeft" onClick={() => navigate(-1)}>
            Back
          </Button>
        }
      />
      <p className="-mt-2 mb-3 text-xs text-muted">
        Status flow: Draft → Pending Approval → Active (Admin approval required, §25). The franchise and its system code are created when an Admin approves.
        {reg ? ` Registration ${reg.regId} · ${reg.stage}` : ''}
      </p>
      {missing ? (
        <Alert tone="warning" className="mb-3" title="Registration not opened">
          {missing.id} could not be opened ({missing.error}). A new registration is started.
        </Alert>
      ) : null}
      {net.error ? <Alert tone="warning" className="mb-3" title="Network not loaded">{net.error} Parent choices may be incomplete.</Alert> : null}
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

      <RegSections tier={tier} form={form} set={set} errors={errors} systemId={reg?.code ?? 'Given by the server on approval'} disabled={locked || !!busy} regRef={reg?.regId} />

      <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-end gap-2 rounded-lg border border-line bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
        <Button icon="arrowLeft" onClick={() => navigate(-1)} disabled={!!busy} variant="danger-outline">
          Back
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
