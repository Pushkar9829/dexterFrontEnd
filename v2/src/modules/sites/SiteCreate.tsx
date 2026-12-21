// New site — same fields, validation, draft and create call (POST /sites, awaited) as the current page.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useFranchises } from '@/data/franchises'
import { LOCATIONS, STATES } from '@/data/applications'
import { useCategories, useSites } from '@/data/network'
import { masterAccess, useRole } from '@/lib/rbac'
import { PIN_RE, emptyDraft, newSiteFrom, siteMasterStore, type SiteDraft } from '@/pages/masterdata/sites/siteData'
import { apiEnabled } from '@/lib/api'
import { Button, Card, CardHeader, EmptyState, Field, Input, LinkButton, PageHeader, Select, Textarea } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { RupeeInput, enc } from './lib'
import { createSite } from './actions'
import { clearDraft, saveDraft as saveServerDraft, useDraftRestore } from './siteMeta'

const DRAFT_KEY = 'site-create'

type Errors = Partial<Record<keyof SiteDraft, string>>
const CRUMBS = [{ label: 'Site master', to: '/projects/site-master' }]

export default function SiteCreate() {
  const navigate = useNavigate()
  const toast = useToast()
  const role = useRole()
  const access = masterAccess(role)
  const { sites } = useSites()
  const franchises = useFranchises()
  const cats = useCategories()
  // Local demo: the browser draft. API mode: my draft on the server (per user), restored once it loads.
  const [form, setForm] = useState<SiteDraft>(() => (apiEnabled ? null : siteMasterStore.get().draft) ?? emptyDraft())
  useDraftRestore(DRAFT_KEY, true, (d) => setForm((f) => ({ ...f, ...d })))
  const [errors, setErrors] = useState<Errors>({})
  // LOI number + City (Site spec §5) — sent with the create call; LOI is unique across sites.
  const [loi, setLoi] = useState('')
  const [city, setCity] = useState('')
  const [loiError, setLoiError] = useState<string>()

  const frOnly = useMemo(() => franchises.filter((f) => f.tier === 'Franchise'), [franchises])
  const fr = useMemo(() => frOnly.find((f) => f.id === form.frId.trim()), [frOnly, form.frId])
  const act = (k: keyof typeof cats) => cats[k].filter((c) => c.active)
  const districts = LOCATIONS[form.state]?.cities ?? []

  const set = (k: keyof SiteDraft) => (v: string) => {
    setForm((f) => {
      const next = { ...f, [k]: v }
      if (k === 'frId') {
        const picked = frOnly.find((x) => x.id === v.trim())
        if (picked && !f.state) {
          next.state = picked.state
          next.district = picked.city
        }
      }
      return next
    })
    setErrors((e) => ({ ...e, [k]: undefined }))
  }
  const on = (k: keyof SiteDraft, clean?: (v: string) => string) => (e: { target: { value: string } }) => set(k)(clean ? clean(e.target.value) : e.target.value)

  function validate(): Errors {
    const e: Errors = {}
    const req = (k: keyof SiteDraft, msg: string) => {
      if (!form[k].trim()) e[k] = msg
    }
    req('siteId', 'Enter the Site ID.')
    req('atmId', 'Enter the ATM ID.')
    req('projectId', 'Enter the project ID.')
    req('frId', 'Choose a franchise.')
    req('projectType', 'Choose a project type.')
    req('plan', 'Choose a plan.')
    req('siteType', 'Choose a site type.')
    req('machineType', 'Choose a machine type.')
    req('location', 'Enter the location.')
    req('address', 'Enter the address.')
    req('state', 'Choose a state.')
    req('district', 'Enter the district.')
    req('pin', 'Enter the PIN code.')
    req('investment', 'Enter the investment.')
    const sid = form.siteId.trim().toLowerCase()
    if (sid && sites.some((s) => s.siteId.toLowerCase() === sid)) e.siteId = 'This Site ID already exists. Site IDs must be unique.'
    const aid = form.atmId.trim().toLowerCase()
    if (aid && sites.some((s) => s.atmId.toLowerCase() === aid)) e.atmId = 'This ATM ID is already mapped to another site.'
    if (form.atmId.trim() && !/^[A-Za-z0-9-]{4,20}$/.test(form.atmId.trim())) e.atmId = 'Use 4–20 letters or digits.'
    if (form.frId.trim() && !fr) e.frId = 'Pick a franchise (FR tier) from the list.'
    if (form.pin.trim() && !PIN_RE.test(form.pin.trim())) e.pin = 'Enter all 6 digits of the PIN code.'
    if (form.investment.trim() && !(Number(form.investment) > 0)) e.investment = 'Enter an amount greater than ₹0.'
    return e
  }

  const [busy, setBusy] = useState(false)
  const [drafting, setDrafting] = useState(false)
  const saveDraft = async () => {
    if (drafting) return
    if (!apiEnabled) {
      siteMasterStore.set((s) => ({ ...s, draft: form }))
      return toast.info('Draft saved', 'It is restored when you come back to this form.')
    }
    setDrafting(true)
    const res = await saveServerDraft(DRAFT_KEY, form)
    setDrafting(false)
    if (!res.ok) return toast.error('Draft not saved', res.error)
    toast.info('Draft saved', 'It is restored when you come back to this form.')
  }
  const submit = async () => {
    if (busy) return
    const e = validate()
    setErrors(e)
    const le = !loi.trim() ? 'Enter the LOI number.' : !/^[A-Za-z0-9/_-]{2,40}$/.test(loi.trim()) ? 'Use 2–40 letters, digits, / - or _.' : undefined
    setLoiError(le)
    if (Object.keys(e).length || le) return toast.error('Fix the highlighted fields')
    const site = newSiteFrom(form)
    setBusy(true)
    const res = await createSite(site, { loiNumber: loi.trim(), city: city.trim() || undefined })
    setBusy(false)
    if (!res.ok) return toast.error(res.error)
    if (apiEnabled) void clearDraft(DRAFT_KEY)
    else siteMasterStore.set((s) => ({ ...s, draft: null }))
    toast.success(`Site ${site.siteId} created`)
    navigate(`/projects/site-master/${enc(site.siteId)}`)
  }

  if (access !== 'full' && access !== 'project')
    return (
      <div>
        <PageHeader title="Add site" breadcrumbs={CRUMBS} />
        <Card>
          <EmptyState icon="lock" title="You cannot add sites" description="Only Admin, Project Head and the project team can create sites." action={<LinkButton to="/projects/site-master" variant="secondary" size="sm">Back to sites</LinkButton>} />
        </Card>
      </div>
    )

  const opt = (xs: string[]) => xs.map((x) => <option key={x} value={x}>{x}</option>)
  const err = (k: keyof SiteDraft) => ({ error: errors[k], htmlFor: `s-${k}` })
  const ctl = (k: keyof SiteDraft) => ({ id: `s-${k}`, value: form[k], invalid: !!errors[k] })

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Add site"
        breadcrumbs={CRUMBS}
        actions={
          <>
            <Button variant="brand-outline" icon="file" loading={drafting} disabled={drafting || busy} onClick={() => void saveDraft()}>
              Save draft
            </Button>
            <Button icon="check" loading={busy} disabled={busy} onClick={submit}>
              Create site
            </Button>
          </>
        }
      />
      <p className="mb-3 text-body text-muted">Create a site under a franchise. Account, legal, TIS and engineer details are added later on the site page.</p>
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <Card>
          <CardHeader title="Identity" icon="atm" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Site ID" required {...err('siteId')} hint="Entered manually, for example SITE-MH-0901">
              <Input {...ctl('siteId')} onChange={on('siteId')} />
            </Field>
            <Field label="ATM ID" required {...err('atmId')}>
              <Input {...ctl('atmId')} onChange={on('atmId')} placeholder="For example DXMH76307" />
            </Field>
            <Field label="Project ID" required {...err('projectId')}>
              <Input {...ctl('projectId')} onChange={on('projectId')} placeholder="PRJ-2026-…" />
            </Field>
            <Field label="LOI number" required error={loiError} htmlFor="s-loiNumber" hint="Letter of Intent number — unique per site">
              <Input id="s-loiNumber" value={loi} invalid={!!loiError} onChange={(e: { target: { value: string } }) => { setLoi(e.target.value); setLoiError(undefined) }} placeholder="For example LOI/2026/0901" />
            </Field>
            <Field
              label="Franchise (FR)"
              required
              className="sm:col-span-2 lg:col-span-3"
              {...err('frId')}
              hint={fr ? `${fr.name} · ${fr.city}, ${fr.state}` : 'Type an FR ID or name and pick from the list (franchise tier only)'}
            >
              <Input {...ctl('frId')} list="v2-site-create-fr" onChange={on('frId')} placeholder="FR-…" autoComplete="off" />
            </Field>
            <datalist id="v2-site-create-fr">
              {frOnly.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} — {f.city}
                </option>
              ))}
            </datalist>
          </div>
        </Card>

        <Card>
          <CardHeader title="Project" icon="folder" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Project type" required {...err('projectType')}>
              <Select {...ctl('projectType')} onChange={on('projectType')}>
                <option value="">Choose</option>
                {opt(act('projectTypes').map((c) => c.name))}
              </Select>
            </Field>
            <Field label="Plan" required {...err('plan')}>
              <Select {...ctl('plan')} onChange={on('plan')}>
                <option value="">Choose</option>
                {opt(act('plans').map((c) => c.name))}
              </Select>
            </Field>
            <Field label="Site type" required {...err('siteType')} hint={errors.siteType ? undefined : act('siteTypes').find((c) => c.code === form.siteType)?.name}>
              <Select {...ctl('siteType')} onChange={on('siteType')}>
                <option value="">Choose</option>
                {opt(act('siteTypes').map((c) => c.code))}
              </Select>
            </Field>
            <Field label="ATM machine type" required {...err('machineType')}>
              <Select {...ctl('machineType')} onChange={on('machineType')}>
                <option value="">Choose</option>
                {opt(act('machineTypes').map((c) => c.name))}
              </Select>
            </Field>
          </div>
        </Card>

        <Card>
          <CardHeader title="Location and investment" icon="mapPin" />
          <div className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Site location" required {...err('location')}>
              <Input {...ctl('location')} onChange={on('location')} placeholder="For example Station Road, Pune" />
            </Field>
            <Field label="State" required {...err('state')}>
              <Select {...ctl('state')} onChange={on('state')}>
                <option value="">Choose</option>
                {opt(STATES)}
              </Select>
            </Field>
            <Field label="District" required {...err('district')}>
              <Input {...ctl('district')} list="v2-site-create-district" onChange={on('district')} />
            </Field>
            <Field label="City" htmlFor="s-city">
              <Input id="s-city" value={city} onChange={(e: { target: { value: string } }) => setCity(e.target.value)} placeholder="For example Pune" />
            </Field>
            <datalist id="v2-site-create-district">
              {districts.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            <Field label="Address" required className="sm:col-span-2" {...err('address')}>
              <Textarea {...ctl('address')} onChange={on('address')} />
            </Field>
            <div className="grid content-start gap-4">
              <Field label="PIN code" required {...err('pin')}>
                <Input {...ctl('pin')} inputMode="numeric" maxLength={6} onChange={on('pin', (v) => v.replace(/\D/g, ''))} />
              </Field>
              <Field label="Site investment" required {...err('investment')}>
                <RupeeInput id="s-investment" invalid={!!errors.investment} value={form.investment ? Number(form.investment) : null} onChange={(n) => set('investment')(n == null ? '' : String(n))} />
              </Field>
            </div>
          </div>
        </Card>

        <div className="flex flex-wrap justify-end gap-2 pb-6">
          <LinkButton to="/projects/site-master" variant="secondary" icon="arrowLeft">
            Back
          </LinkButton>
          <Button variant="brand-outline" icon="file" loading={drafting} disabled={drafting || busy} onClick={() => void saveDraft()}>
            Save draft
          </Button>
          <Button type="submit" icon="check" loading={busy} disabled={busy}>
            Create site
          </Button>
        </div>
      </form>
    </div>
  )
}
