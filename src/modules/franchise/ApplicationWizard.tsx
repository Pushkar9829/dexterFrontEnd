import { getSession } from '@/lib/auth'
import { getShowing } from '@/lib/panel'
import { useAccessMe } from '@/modules/admin/access/api'
// Franchise application form (v2). Opened over Applications (/onboarding/applications/new), the application record
// ("View full form" / "Resume draft") and the franchise list ("Add SMF / Add MF", with `initialTier`).
//
// Same form, fields, steps, rules and data as the current wizard (pages/onboarding/wizard/**):
//  · Unit franchise (ATM site): 7 steps — Site details, Franchise & bank, Shop dimensions, CRA & ATMs, Documents,
//    Images & office, Review & submit. Master / Super Master: 12 sections A–L.
//  · Category switch in the header (only for a new form not opened for a fixed tier), read-only after submission,
//    autosave 800 ms after the last change, Save draft, Back / Continue with the current step's checks, Submit with the
//    checks of steps 1–4 (unit) or sections A–G + I (master), `?step=N` opens the unit form on step N.
//  · Validation is the current app's validate.ts; option lists and the form shape are `@/data/applications`.
// Server (apiEnabled): POST /onboarding/applications, then PUT /onboarding/applications/:appId (`submit: true` to send for
// review). Every save is awaited, one at a time, and success is only shown after the server answers. Files are stored
// with POST /files (the current form kept only their names). No server: the current app's browser store, as before.
import { cx } from '@/ds/cx'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { apiEnabled, post, put } from '@/lib/api'
import {
  emptyForm,
  imagesOf,
  LOCATIONS,
  type Application,
  type ApplicantType,
  type ApplicationForm,
  type AppStatus,
} from '@/data/applications'
import { getApplication, refreshApplication, saveApplication } from '@/data/applicationStore'
import { addFranchise, saveDossier, type Franchise, type Tier } from '@/data/franchises'
import { MASTER_SECTIONS } from './wizard/master/types'
import { masterSectionStatus, stepStatus, validateMasterSection, validateStep, type Errors } from './wizard/validate'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Select, Spinner } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { message, useRights } from './shared'
import type { Ctx, Patch } from './wizard/fields'
import { CraAtms, Documents, FranchiseBank, ImagesOffice, isMasked, Review, ShopDimensions, SiteDetails } from './wizard/unitSteps'
import { MASTER_ICON, MASTER_VIEWS } from './wizard/masterSteps'

export interface ApplicationWizardProps {
  app?: Application | null
  onClose: () => void
  initialTier?: Tier
  onFranchiseAdded?: (franchise: Franchise) => void
  /** Opened by the applicant through the link (pages/Apply): no login, saved to that link; called once the form is sent. */
  onApplicantSent?: () => void
}

const timeNow = () => new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }).toUpperCase()

const UNIT_STEPS = [
  { title: 'Site Details', icon: 'mapPin' },
  { title: 'Franchise & Bank', icon: 'landmark' },
  { title: 'Shop Dimensions', icon: 'store' },
  { title: 'CRA & ATMs', icon: 'atm' },
  { title: 'Documents', icon: 'fileText' },
  { title: 'Images & Office', icon: 'image' },
  { title: 'Review & Submit', icon: 'listChecks' },
]
const UNIT_VIEWS = [SiteDetails, FranchiseBank, ShopDimensions, CraAtms, Documents, ImagesOffice]
/** Master sections checked before submitting (current form). */
const MASTER_REQUIRED = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I']
const TONE = { green: 'success', amber: 'warning', red: 'danger', gray: 'neutral' } as const
const TEMP = 'APP-NEW-' // the current data layer's id for a draft the server has not answered for yet

type ApiApplication = { appId: string; status: AppStatus; applicantName: string }

/** Initial form: the application's own, or a blank one set up for the requested tier (as the current wizard). */
function initialForm(app: Application | null | undefined, initialTier?: Tier): ApplicationForm {
  let form: ApplicationForm
  if (app?.form) form = { ...emptyForm(), ...app.form, images: imagesOf(app.form.images as ApplicationForm['images'] | undefined) }
  else {
    form = emptyForm()
    if (initialTier === 'Super Master') {
      form.projectType = 'WLA Franchise Model'
      form.franchiseCategory = 'Super Master Franchise'
    } else if (initialTier === 'Master') {
      form.projectType = 'WLA Franchise Model'
      form.franchiseCategory = 'Master Franchise'
    } else if (initialTier) form.franchiseCategory = 'Franchise'
  }
  // The master form always carries its category (the current master form set it on open).
  const masterByType =
    initialTier === 'Super Master' || initialTier === 'Master' || app?.type === 'Super Master Franchise' || app?.type === 'Master Franchise'
  if (masterByType && !form.franchiseCategory)
    form.franchiseCategory =
      initialTier === 'Super Master' || app?.type === 'Super Master Franchise' ? 'Super Master Franchise' : 'Master Franchise'
  return form
}

export function ApplicationWizard({ app, onClose, initialTier, onFranchiseAdded, onApplicantSent }: ApplicationWizardProps) {
  const toast = useToast()
  const applicant = !!onApplicantSent
  const sections = applicant ? MASTER_SECTIONS.filter((s) => s.key < 'J') : MASTER_SECTIONS // fee, approvals and checklist: the office
  const can = useRights('Onboarding')
  const me = useAccessMe()
  const org = applicant ? undefined : me?.organisation
  const picked = getShowing(getSession()?.userId ?? '')
  const savedParent = String((app?.form as { parentFranchiseId?: string } | undefined)?.parentFranchiseId ?? '')
  const placedUnder = savedParent || picked?.name || org?.name
  const readOnly = !!app && app.status !== 'Draft'
  const status: AppStatus = app?.status ?? 'Draft'

  // Id the form saves under: the server appId (server mode) or the browser store id (no server).
  const idRef = useRef<string | null>(
    (() => {
      if (!app) return null
      const id = getApplication(app.id)?.id ?? app.id
      return apiEnabled && id.startsWith(TEMP) ? null : id
    })(),
  )
  const [shownId, setShownId] = useState<string | null>(idRef.current)
  const [form, setForm] = useState<ApplicationForm>(() => initialForm(app, initialTier))
  const formRef = useRef(form)
  formRef.current = form

  const isMaster =
    initialTier === 'Super Master' ||
    initialTier === 'Master' ||
    app?.type === 'Super Master Franchise' ||
    app?.type === 'Master Franchise' ||
    form.franchiseCategory === 'Super Master Franchise' ||
    form.franchiseCategory === 'Master Franchise'

  // dev/QA aid kept from the current wizard: ?step=N opens the unit form on step N (1–7)
  const [step, setStep] = useState(() => {
    const q = Number(new URLSearchParams(window.location.search).get('step'))
    return q >= 1 && q <= 7 ? q : readOnly ? 7 : 1
  })
  const [sectionKey, setSectionKey] = useState('A')
  const [errors, setErrors] = useState<Errors>({})
  const [savedAt, setSavedAt] = useState<string | null>(app ? timeNow() : null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [busy, setBusy] = useState<'draft' | 'submit' | null>(null)
  const dirty = useRef(false)
  const body = useRef<HTMLDivElement>(null)
  const chain = useRef<Promise<unknown>>(Promise.resolve())

  const appType = (f: ApplicationForm): ApplicantType =>
    !isMaster ? 'Franchise' : f.franchiseCategory === 'Super Master Franchise' ? 'Super Master Franchise' : 'Master Franchise'
  const canSave = () => applicant || can(idRef.current ? 'Edit' : 'Create')

  /** Save the form. Server: one request at a time (the first POST's appId is used by the later PUTs). */
  const persist = useCallback(
    (f: ApplicationForm, submit: boolean): Promise<{ id: string; status: AppStatus }> => {
      if (!apiEnabled) {
        const saved = saveApplication(idRef.current, f, submit ? 'Under review' : 'Draft')
        idRef.current = saved.id
        setShownId(saved.id)
        return Promise.resolve({ id: saved.id, status: saved.status })
      }
      const run = async () => {
        if (applicant) {
          const out = await put<ApiApplication>('', { form: f as unknown as Record<string, unknown>, submit })
          return { id: out.appId, status: out.status }
        }
        const existing = idRef.current ? getApplication(idRef.current) : undefined
        // master / super master form: name from franchise / legal / applicant name, e-mail from the business e-mail
        // (the server checks each category's own mandatory fields on submit)
        const applicantName =
          (isMaster ? f.franchiseName || f.legalBusinessName || f.applicantAuthorizedPersonName : f.franchiseName || f.shopOwnerName) ||
          existing?.applicantName ||
          'Untitled applicant'
        const email = (isMaster ? f.businessEmail || f.personalEmail : f.email) || existing?.applicantEmail || ''
        const req = {
          applicantName,
          applicantEmail: email.includes('@') ? email : undefined,
          type: appType(f),
          form: f as unknown as Record<string, unknown>,
          submit,
        }
        const sid = idRef.current
        const out = sid
          ? await put<ApiApplication>(`/onboarding/applications/${encodeURIComponent(sid)}`, req)
          : await post<ApiApplication>('/onboarding/applications', req)
        idRef.current = out.appId
        setShownId(out.appId)
        refreshApplication(out.appId).catch(() => undefined) // keep the shared list in step
        return { id: out.appId, status: out.status }
      }
      const p = chain.current.then(run, run)
      chain.current = p.catch(() => undefined)
      return p
    },
    // appType depends on isMaster only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMaster],
  )

  // Autosave 800 ms after the last change (drafts only; only for a role that may save, as the server checks).
  useEffect(() => {
    if (readOnly || !dirty.current) return
    const t = setTimeout(() => {
      if (!canSave()) {
        setSaveError('Your role cannot save applications — changes are not saved.')
        return
      }
      dirty.current = false
      setSaving(true)
      persist(formRef.current, false)
        .then(() => {
          setSavedAt(timeNow())
          setSaveError((prev) => (prev ? '' : prev))
        })
        .catch((e) => {
          dirty.current = true
          const msg = message(e)
          setSaveError((prev) => {
            if (!prev) toast.error('Autosave failed', msg)
            return msg
          })
        })
        .finally(() => setSaving(false))
    }, 800)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, readOnly])

  // Closing within the autosave delay still saves the last changes (the current wizard dropped them).
  const flushRef = useRef<() => void>(() => undefined)
  flushRef.current = () => {
    if (readOnly || !dirty.current || !canSave()) return
    dirty.current = false
    persist(formRef.current, false).catch((e) => toast.error('Your last changes were not saved', message(e)))
  }
  useEffect(() => () => flushRef.current(), [])

  // Escape closes, the page behind does not scroll (current wizard).
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [])

  /** A patch, or a function of the latest form — async callers (uploads) must use the function form, or two uploads
   *  finishing close together each write back their own stale copy of the list and one is lost. */
  const set = (patch: Patch | ((f: ApplicationForm) => Patch)) => {
    dirty.current = true
    setForm((f) => ({ ...f, ...(typeof patch === 'function' ? patch(f) : patch) }))
    if (typeof patch === 'function') return
    const keys = Object.keys(patch)
    if (keys.some((k) => errors[k])) setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k))))
  }

  const top = () => body.current?.scrollTo({ top: 0, behavior: 'smooth' })
  /** Step checks; a masked account number from the server is not re-checked (the server keeps the stored one). */
  const checkStep = (s: number) => {
    const e = validateStep(s, form)
    if (e.accountNumber && isMasked(form.accountNumber)) delete e.accountNumber
    if (applicant) delete e.siteNumber // entered by the office
    return e
  }

  // ── Unit navigation ──
  const go = (n: number) => {
    setStep(n)
    setErrors({})
    top()
  }
  const next = () => {
    const e = checkStep(step)
    setErrors(e)
    if (Object.keys(e).length) {
      toast.info(step === 1 ? 'Please complete required site details to continue.' : 'Please fix the highlighted fields to proceed.')
      return
    }
    go(step + 1)
  }

  // ── Master navigation ──
  const sIndex = Math.max(
    0,
    sections.findIndex((s) => s.key === sectionKey),
  )
  const sMeta = sections[sIndex]
  const goSection = (i: number) => {
    if (i < 0 || i >= sections.length) return
    setSectionKey(sections[i].key)
    setErrors({})
    top()
  }
  const nextSection = () => {
    const e = validateMasterSection(sectionKey, form)
    setErrors(e)
    if (Object.keys(e).length) {
      toast.info(`Please complete the required fields in Step ${sIndex + 1} (${sMeta.title}).`)
      return
    }
    goSection(sIndex + 1)
  }

  const denied = () => toast.error('Not allowed', 'Your role cannot save applications in Onboarding.')

  const saveDraft = async () => {
    if (!canSave()) return denied()
    dirty.current = false
    setBusy('draft')
    try {
      const saved = await persist(form, false)
      setSavedAt(timeNow())
      setSaveError('')
      toast.success(`Draft ${saved.id} saved`)
    } catch (e) {
      dirty.current = true
      toast.error('Could not save the draft', message(e))
    } finally {
      setBusy(null)
    }
  }

  const submit = async () => {
    if (!canSave()) return denied()
    if (isMaster) {
      for (let i = 0; i < sections.length; i++) {
        const sec = sections[i]
        if (!MASTER_REQUIRED.includes(sec.key)) continue
        const e = validateMasterSection(sec.key, form)
        if (Object.keys(e).length) {
          setErrors(e)
          setSectionKey(sec.key)
          top()
          toast.info(`Step ${i + 1} · ${sec.title} needs attention before submitting.`)
          return
        }
      }
    } else {
      for (const s of [1, 2, 3, 4, 6]) {
        const e = checkStep(s)
        if (Object.keys(e).length) {
          go(s)
          setErrors(e) // after go(), which clears errors
          toast.info(`Step ${s} · ${UNIT_STEPS[s - 1].title} needs attention before submitting.`)
          return
        }
      }
    }

    dirty.current = false
    setBusy('submit')
    let saved: { id: string; status: AppStatus }
    try {
      saved = await persist(form, true)
    } catch (e) {
      dirty.current = true
      setBusy(null)
      toast.error('Could not submit the application', message(e))
      return
    }
    setBusy(null)

    if (onApplicantSent) return onApplicantSent()
    if (apiEnabled) {
      // The server creates the franchise when the application is approved (record › Create network records).
      toast.success(`${saved.id} submitted for review`, 'The franchise is added to the network once the application is approved.')
      onClose()
      return
    }

    // No server: the current wizard's demo behaviour — the franchise goes straight into this browser's registry.
    let fr
    if (isMaster) {
      const frTier: Tier = form.franchiseCategory === 'Super Master Franchise' ? 'Super Master' : 'Master'
      fr = addFranchise({
        name: form.franchiseName || form.legalBusinessName || form.applicantAuthorizedPersonName || 'New Master Franchise',
        tier: frTier,
        state: form.state || form.addressState || 'Maharashtra',
        city: form.city || form.district || 'Pune',
        atms: frTier === 'Super Master' ? 48 : 16,
      })
      saveDossier(fr.id, {
        ...form,
        permanentMeter: 'Dedicated Commercial Meter · 170207316',
        siteSourcedBy: form.recommendedBy || 'Regional BD Head',
      })
    } else {
      const frTier: Tier =
        initialTier ?? (form.projectType.includes('Super') ? 'Super Master' : form.projectType.includes('Master') ? 'Master' : 'Franchise')
      fr = addFranchise({
        name: form.franchiseName || form.shopOwnerName || form.siteName || 'New Franchise',
        tier: frTier,
        state: form.state || 'Maharashtra',
        city: form.city || (LOCATIONS[form.state]?.cities[0] ?? 'Pune'),
        atms: 1,
      })
      saveDossier(fr.id, { ...form, permanentMeter: form.meterDetail, siteSourcedBy: form.sourcedBy })
    }
    onFranchiseAdded?.(fr)
    toast.success(`${saved.id} submitted`, `${fr.id} (${fr.name}) registered in the ${fr.tier} registry (this browser only).`)
    onClose()
  }

  // ── Render ──
  const ctx: Ctx = { form, set, errors, readOnly, appRef: shownId ?? undefined, applicant }
  const total = isMaster ? sections.length : 7
  const current = isMaster ? sIndex + 1 : step
  const currentTitle = isMaster ? sMeta.title : UNIT_STEPS[step - 1].title
  const errorCount = Object.keys(errors).length
  const UnitView = UNIT_VIEWS[step - 1]
  const MasterView = MASTER_VIEWS[sectionKey]

  type NavItem = {
    key: string
    n: number
    title: string
    icon: string
    hint?: { label: string; tone: string }
    reachable: boolean
    active: boolean
    onClick: () => void
  }
  const nav: NavItem[] = isMaster
    ? sections.map((s, i) => {
        const st = masterSectionStatus(s.key, form)
        const n = i + 1
        return {
          key: s.key,
          n,
          title: s.title,
          icon: MASTER_ICON[s.key] ?? 'layers',
          hint: { label: st.label, tone: TONE[st.tone] },
          active: s.key === sectionKey,
          reachable: readOnly || n <= sIndex + 2,
          onClick: () => (readOnly || n < sIndex + 1 ? goSection(i) : n === sIndex + 2 ? nextSection() : undefined),
        }
      })
    : UNIT_STEPS.map((s, i) => {
        const n = i + 1
        const st = n <= 6 ? stepStatus(n, form) : null
        return {
          key: String(n),
          n,
          title: s.title,
          icon: s.icon,
          hint: st ? { label: st.label, tone: TONE[st.tone] } : undefined,
          active: n === step,
          reachable: readOnly || n <= step + 1,
          onClick: () => (readOnly || n < step ? go(n) : n === step + 1 ? next() : undefined),
        }
      })

  const categoryValue = form.franchiseCategory || (isMaster ? 'Master Franchise' : 'Franchise')

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-2 backdrop-blur-[2px] sm:p-4 lg:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="WLA Franchise Application Form"
        className="flex h-full max-h-[96vh] w-full max-w-[1400px] animate-pop-in flex-col overflow-hidden rounded-2xl border border-t-4 border-line border-t-[#475569] bg-paper shadow-pop"
      >
        {/* Header: same format as every popup (ds/ui Modal) */}
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line bg-[linear-gradient(180deg,#f1f4f8,#ffffff)] px-6 pt-4 pb-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] bg-[linear-gradient(160deg,#64748b,#334155)] text-white shadow-sm">
              <Icon name="plus" size={17} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-title font-bold text-ink">WLA Franchise Application Form</h1>
                {isMaster ? (
                  <Badge tone="brand">
                    {form.franchiseCategory || (initialTier === 'Super Master' ? 'Super Master Franchise' : 'Master Franchise')}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Unit franchise (ATM site)</Badge>
                )}
                {app ? <StatusBadge value={status} /> : null}
                {shownId ? <span className="font-mono text-xs text-muted">{shownId}</span> : null}
              </div>
              <p className="mt-0.5 text-body leading-5 text-muted">
                Step {current} of {total} — {currentTitle} · Fields marked <span className="text-danger-600">*</span> are required
                {org && !readOnly ? ` · Placed under ${placedUnder}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!readOnly && !initialTier && !applicant ? (
              <label className="flex items-center gap-2 text-xs text-muted">
                Category
                <Select
                  className="w-56!"
                  aria-label="Application category"
                  value={categoryValue}
                  onChange={(e: React.ChangeEvent<HTMLSelectElement>) => {
                    set({ franchiseCategory: e.target.value as ApplicationForm['franchiseCategory'] })
                    setSectionKey('A')
                  }}
                >
                  <option value="Franchise">Unit Franchise (ATM Site)</option>
                  {/* an SMF registers master franchises and franchises, an MF franchises */}
                  {!org || org.tier === 'Super Master' ? <option value="Master Franchise">Master Franchise</option> : null}
                  {!org ? <option value="Super Master Franchise">Super Master Franchise</option> : null}
                </Select>
              </label>
            ) : null}
            {applicant ? null : <Button variant="ghost" size="icon" icon="x" aria-label="Close" onClick={onClose} />}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Steps */}
          <nav
            aria-label="Form steps"
            className="scrollbar-thin flex shrink-0 gap-1 overflow-x-auto border-b border-line bg-sunken/40 p-2 lg:w-64 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0"
          >
            {nav.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={s.onClick}
                disabled={!s.reachable}
                aria-current={s.active ? 'step' : undefined}
                className={cx(
                  'flex min-w-44 shrink-0 items-start gap-2 rounded-md px-2.5 py-2 text-left transition lg:min-w-0',
                  s.active ? 'bg-paper shadow-sm ring-1 ring-brand-100' : 'hover:bg-paper/70',
                  !s.reachable && 'cursor-not-allowed opacity-50',
                )}
              >
                <span
                  className={cx(
                    'grid h-6 w-6 shrink-0 place-items-center rounded-md text-caption font-semibold tabular-nums',
                    s.active ? 'bg-brand-600 text-white' : 'bg-paper text-brand-700 ring-1 ring-line',
                  )}
                >
                  {String(s.n).padStart(2, '0')}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cx('flex items-center gap-1.5 text-body', s.active ? 'font-medium text-brand-700' : 'text-ink')}>
                    <Icon name={s.icon} size={13} className="shrink-0 text-subtle" />
                    <span className="truncate">{s.title}</span>
                  </span>
                  {s.hint ? (
                    <Badge tone={s.hint.tone} className="mt-1">
                      {s.hint.label}
                    </Badge>
                  ) : null}
                </span>
              </button>
            ))}
          </nav>

          {/* Body */}
          <div ref={body} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-5 py-5">
            <div className="mx-auto max-w-[1100px] space-y-4">
              {!apiEnabled ? (
                <Alert tone="warning" title="Demo mode — no server connected">
                  This form is saved in this browser only, uploaded files keep just their name and size, and submitting also adds a demo
                  franchise to this browser&apos;s franchise list.
                </Alert>
              ) : null}
              {readOnly ? (
                <Alert tone="info">
                  This application is {status.toLowerCase()} and can only be viewed here. Status actions are on the application record.
                </Alert>
              ) : null}
              {saveError && !readOnly ? (
                <Alert tone="error" title="Changes not saved">
                  {saveError}
                </Alert>
              ) : null}
              {errorCount ? (
                <Alert tone="error">
                  {errorCount === 1 ? '1 field needs attention' : `${errorCount} fields need attention`}:{' '}
                  {Object.values(errors).filter(Boolean).slice(0, 3).join(' · ')}
                  {errorCount > 3 ? ' …' : ''}
                </Alert>
              ) : null}

              {isMaster ? (
                MasterView ? (
                  <MasterView c={ctx} />
                ) : null
              ) : step <= 6 ? (
                <UnitView c={ctx} />
              ) : (
                <Review form={form} status={status} onEdit={readOnly ? undefined : go} />
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e5e9f0] bg-[#f6f8fb] px-6 py-3">
          <div className="flex items-center gap-1.5 text-xs text-muted">
            {saving ? <Spinner size={13} /> : <Icon name="clock" size={14} />}
            <span>{readOnly ? 'View only' : saving ? 'Saving…' : savedAt ? `Autosaved at ${savedAt}` : 'Not saved yet'}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {applicant ? null : (
              <Button variant="secondary" icon="x" onClick={onClose}>
                Close
              </Button>
            )}
            {!readOnly ? (
              <Button variant="brand-outline" icon="file" loading={busy === 'draft'} disabled={busy === 'submit'} onClick={saveDraft}>
                Save draft
              </Button>
            ) : null}
            {current > 1 ? (
              <Button variant="secondary" icon="arrowLeft" onClick={() => (isMaster ? goSection(sIndex - 1) : go(step - 1))}>
                Back
              </Button>
            ) : null}
            {current < total ? (
              <Button
                iconRight="chevronRight"
                onClick={isMaster ? (readOnly ? () => goSection(sIndex + 1) : nextSection) : readOnly ? () => go(step + 1) : next}
              >
                Continue
              </Button>
            ) : !readOnly ? (
              <Button icon="checkCircle" loading={busy === 'submit'} disabled={busy === 'draft'} onClick={submit}>
                {applicant ? 'Send form' : 'Submit application'}
              </Button>
            ) : null}
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

export default ApplicationWizard
