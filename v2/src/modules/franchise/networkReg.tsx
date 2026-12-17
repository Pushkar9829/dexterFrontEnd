// Shared pieces for the v2 network registration screens (/franchise/onboarding, /approvals, /register/:tier and the
// network profile /franchise/network/:frId). Registrations (all 8 form sections, KYC documents, workflow steps,
// activity log, activation link, Admin decision) are stored on the server under /netreg (client `netreg` below); the
// franchise is created by the server when an Admin approves. The network profile's extras (PAN, GST, address, PIN,
// bank of existing franchises), document versions and mapping / entity change requests still live in the current
// app's browser store (`dexter.networkMgmt.v1`, pages/franchise/network/model.ts). Every server call is awaited and
// success is shown only after the server accepted the change. Without a backend the current (v1) screens are used.
import type { ReactNode } from 'react'
import { api, ApiError, apiEnabled, get, patch as apiPatch, post } from '@/lib/api'
import { STATES } from '@/data/applications'
import {
  CURRENT_ACTOR,
  ENTITY_TYPES,
  MANAGERS,
  logMasterAudit,
  mergeFranchise,
  networkStore,
  nowIso,
  remapParent,
  uid,
  updateNode,
  useNetwork,
  type ApiFranchise,
  type EntityType,
  type ParentKind,
  type ParentRef,
} from '@/data/network'
import { useFranchises, type Tier } from '@/data/franchises'
import {
  BANK_NAMES,
  PARENT_KINDS,
  PARENT_KIND_LABEL,
  TEAMS,
  TIER_SHORT,
  districtsOf,
  modStore,
  needsGst,
  parentOptions,
  requiredDocs,
  type Decision,
  type OnboardStage,
  type RegErrors,
  type RegForm,
} from '@/pages/franchise/network/model'
import { Alert, Card, CardHeader, Field, Input, Select, Textarea } from '~/ds/ui'
import { FileField, Pills } from './portability'
import { useMasterOptions, type SelectOption } from '~/lib/masters'
import { myName } from './shared'

export const actor = () => myName() || CURRENT_ACTOR
const enc = encodeURIComponent

export function LocalOnlyBanner({ children, className = 'mb-3' }: { children?: ReactNode; className?: string }) {
  return (
    <Alert tone="warning" className={className} title="Kept in this browser only">
      {children ??
        'Registrations, their workflow steps and activity log are not stored on the server yet — they are saved in this browser only and other users cannot see them. The franchise record created on "Send for approval" and the Admin decision do reach the server.'}
    </Alert>
  )
}

const mergeIf = (r: unknown) => {
  if (r && typeof r === 'object' && 'frId' in (r as object)) mergeFranchise(r as ApiFranchise)
}

// ── network registrations: server API (/netreg) ─────────────────────────
// Registrations, their workflow steps, activity log, KYC documents, activation link and the Admin decision are stored
// on the server. The list masks PAN (partly), bank account (last 4) and Aadhaar (last 4 — the server never stores a
// full Aadhaar). Every call is awaited; callers show success only when it resolved.
export type ApiRegDoc = { type: string; name: string; size: number; fileId?: string; at: string; by: string }
export type ApiRegForm = Omit<RegForm, 'docs'> & { aadhaarLast4: string }
export type ApiReg = {
  regId: string
  tier: Tier
  method: 'A' | 'B'
  stage: OnboardStage
  form: ApiRegForm
  docs: ApiRegDoc[]
  requiredDocs: string[]
  kycFromApp: boolean
  docsVerified: boolean
  activation?: { generatedAt: string; generatedBy: string; expiresAt: string; usedAt?: string; revokedAt?: string; active: boolean }
  sentVia: ('SMS' | 'Email')[]
  deliveries: { channel: 'SMS' | 'Email'; to: string; at: string; by: string; provider: string; sent: boolean; error?: string }[]
  steps: { key: string; label: string; done: boolean; at?: string; by?: string }[]
  log: { at: string; by: string; text: string }[]
  decision?: { action: Decision['action']; reason: string; by: string; at: string }
  returnedCount: number
  frId?: string
  code?: string
  createdByName: string
  submittedByName?: string
  submittedAt?: string
  createdAt: string
  updatedAt: string
  locked: boolean
  access: 'Locked' | 'Unlocked'
  masked: boolean
}
export type RegTab = 'all' | 'in-progress' | 'pending' | 'approved' | 'rejected' | 'returned' | 'closed'
export type RegListQuery = { tab?: RegTab; stage?: string; tier?: string; method?: string; q?: string; page?: number; limit?: number }
export type RegPage = { items: ApiReg[]; total: number; page: number; limit: number; pages: number; counts: { byStage: Record<string, number>; byTab: Record<RegTab, number> } }
export type Delivery = { channel: 'SMS' | 'Email'; sent: boolean; provider: string; to: string; message: string }

/** Server form → the shared form state (documents keyed by type, as RegSections expects). */
export function regToForm(r: ApiReg): RegForm {
  const { aadhaarLast4: _a, ...rest } = r.form
  void _a
  return { ...rest, docs: Object.fromEntries(r.docs.map((d) => [d.type, { name: d.name, size: d.size, fileId: d.fileId }])) }
}
/** Form state → request body ({ form, docs }); removed documents are sent as null. */
export function formToBody(f: RegForm, prevDocs: ApiRegDoc[] = [], keys?: (keyof RegForm)[]) {
  const { docs, ...rest } = f
  const form = keys ? Object.fromEntries(keys.filter((k) => k !== 'docs').map((k) => [k, rest[k as keyof typeof rest]])) : rest
  const out: Record<string, { name: string; size: number; fileId?: string } | null> = {}
  Object.entries(docs).forEach(([k, v]) => (out[k] = v ? { name: v.name, size: v.size, ...(v.fileId ? { fileId: v.fileId } : {}) } : null))
  prevDocs.forEach((d) => {
    if (!(d.type in out)) out[d.type] = null
  })
  return { form, docs: out }
}
/** Field errors from a server 400 (details.fields) in the form's error shape. */
export function serverFieldErrors(e: unknown): RegErrors {
  const d = e instanceof ApiError ? (e.details as { fields?: RegErrors } | undefined) : undefined
  return d?.fields ?? {}
}

export const netreg = {
  list: (q: RegListQuery) => get<RegPage>('/netreg', q),
  get: (id: string, unmask = false) => get<ApiReg>(`/netreg/${enc(id)}`, unmask ? { unmask: 1 } : undefined),
  create: (body: { tier: Tier; method: 'A' | 'B'; form: Partial<ApiRegForm>; docs?: Record<string, unknown> }) => post<ApiReg>('/netreg', body),
  update: (id: string, body: { tier?: Tier; form?: Partial<ApiRegForm>; docs?: Record<string, unknown>; note?: string }) => apiPatch<ApiReg>(`/netreg/${enc(id)}`, body),
  generateLink: (id: string) => post<{ registration: ApiReg; link: string; expiresAt: string }>(`/netreg/${enc(id)}/activation`),
  sendLink: (id: string, channel: 'SMS' | 'Email') => post<{ registration: ApiReg; delivery: Delivery }>(`/netreg/${enc(id)}/activation/send`, { channel }),
  recordKyc: (id: string, docs: Record<string, unknown>) => post<ApiReg>(`/netreg/${enc(id)}/kyc`, { docs }),
  verifyDocs: (id: string) => post<ApiReg>(`/netreg/${enc(id)}/verify-docs`),
  submit: (id: string) => post<ApiReg>(`/netreg/${enc(id)}/submit`),
  decide: (id: string, action: Decision['action'], reason: string) =>
    action === 'Approved'
      ? post<ApiReg>(`/netreg/${enc(id)}/approve`, reason ? { remark: reason } : {})
      : action === 'Returned'
        ? post<ApiReg>(`/netreg/${enc(id)}/return`, { remark: reason })
        : post<ApiReg>(`/netreg/${enc(id)}/reject`, { reason }),
  reopen: (id: string) => post<ApiReg>(`/netreg/${enc(id)}/reopen`),
  /** Server CSV (GET /netreg/export.csv, Franchise › Export) with the list's filters. */
  async exportCsv(q: RegListQuery, name: string) {
    const res = await api<Response>('/netreg/export.csv', { query: { ...q, page: undefined, limit: undefined }, raw: true })
    if (!res.ok) throw new Error(res.status === 403 ? 'Your role cannot export registrations (Franchise › Export)' : `Export failed (${res.status})`)
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = `${name.replace(/[^\w.-]+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(url)
  },
}

/** Super Admin decision on a mapping change request: approve → POST /franchises/:id/remap first. */
export async function decideMappingServer(id: string, approve: boolean, remark: string) {
  const r = modStore.get().mappingRequests.find((x) => x.id === id)
  if (!r || r.status !== 'Pending') throw new Error('This request is no longer pending')
  if (approve) {
    if (apiEnabled) mergeIf(await post(`/franchises/${enc(r.frId)}/remap`, { parent: { kind: r.to.kind, id: r.to.kind === 'Company' ? undefined : r.to.id }, reason: r.reason.length >= 3 ? r.reason : `Mapping change: ${r.reason}` }))
    else remapParent(r.frId, r.to, r.reason, { approvedBy: actor() })
  }
  modStore.set((s) => ({ ...s, mappingRequests: s.mappingRequests.map((x) => (x.id === id ? { ...x, status: approve ? 'Approved' : 'Rejected', decidedBy: actor(), decidedAt: nowIso(), remark } : x)) }))
  if (!approve) logMasterAudit({ entity: 'Hierarchy', ref: r.frId, action: 'Mapping change rejected', after: remark, by: actor() })
}

/** Admin decision on an entity type change: approve → PATCH /franchises/:id { entity } first. */
export async function decideEntityServer(id: string, approve: boolean, remark: string) {
  const r = modStore.get().entityRequests.find((x) => x.id === id)
  if (!r || r.status !== 'Pending') throw new Error('This request is no longer pending')
  if (approve) {
    if (apiEnabled) mergeIf(await apiPatch(`/franchises/${enc(r.frId)}`, { entity: r.to }))
    else {
      const node = networkStore.get().nodes[r.frId]
      if (node) updateNode(r.frId, { entity: r.to, entityHistory: [{ at: nowIso(), from: node.entity, to: r.to, by: actor() }, ...node.entityHistory] })
    }
  }
  modStore.set((s) => ({ ...s, entityRequests: s.entityRequests.map((x) => (x.id === id ? { ...x, status: approve ? 'Approved' : 'Rejected', decidedBy: actor(), decidedAt: nowIso(), remark } : x)) }))
  logMasterAudit({ entity: 'Franchise', ref: r.frId, action: approve ? 'Entity type changed' : 'Entity type change rejected', before: r.from, after: approve ? r.to : remark, by: actor() })
}

export function raiseMapping(frId: string, from: ParentRef, to: ParentRef, reason: string, role: string) {
  modStore.set((s) => ({ ...s, mappingRequests: [{ id: uid('MCR'), frId, from, to, reason, requestedBy: actor(), requestedRole: role, at: nowIso(), status: 'Pending' }, ...s.mappingRequests] }))
  logMasterAudit({ entity: 'Hierarchy', ref: frId, action: 'Mapping change requested', before: `${from.kind} ${from.name}`, after: `${to.kind} ${to.name}`, by: actor() })
}
export function raiseEntity(frId: string, from: EntityType, to: EntityType, reason: string, current: RegForm) {
  const docs = Object.keys(modStore.get().docs[frId] ?? {})
  modStore.set((s) => ({
    ...s,
    entityRequests: [{ id: uid('ECR'), frId, from, to, reason, requestedBy: actor(), at: nowIso(), status: 'Pending', oldDetails: { companyName: current.companyName, pan: current.pan, gst: current.gst, docs } }, ...s.entityRequests],
  }))
  logMasterAudit({ entity: 'Franchise', ref: frId, action: 'Entity type change requested', before: from, after: to, by: actor() })
}

// ── form sections (§2.3) ─────────────────────────────────────────────────
export type SectionKey = 'basic' | 'entity' | 'business' | 'address' | 'bank' | 'agreement' | 'kyc' | 'mapping'
type Change<T> = React.ChangeEvent<T>

function Opts({ options, placeholder = 'Select', value }: { options: { value: string; label: string }[]; placeholder?: string; value?: string }) {
  const list = options.filter((o, i, a) => a.findIndex((x) => x.value === o.value) === i)
  return (
    <>
      <option value="">{placeholder}</option>
      {value && !list.some((o) => o.value === value) ? <option value={value}>{value}</option> : null}
      {list.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </>
  )
}
const plain = (xs: string[]) => xs.map((x) => ({ value: x, label: x }))
/** Active options of an admin-editable master; the built-in list while the master has no active value (or offline). */
const orBuiltIn = (opts: SelectOption[], builtIn: string[]) => (opts.some((o) => !o.inactive) ? opts : plain(builtIn))

/** Registration sections — shared by the registration form and the network profile's Profile tab. */
export function RegSections({
  tier,
  form,
  set,
  errors,
  systemId,
  frId,
  entityLocked,
  parentLocked,
  parentLabel,
  onRequestEntityChange,
  hide = [],
  disabled,
  regRef,
}: {
  tier: Tier
  form: RegForm
  set: (p: Partial<RegForm>) => void
  errors: RegErrors
  systemId: string
  frId?: string
  entityLocked?: boolean
  parentLocked?: boolean
  parentLabel?: string
  onRequestEntityChange?: () => void
  hide?: SectionKey[]
  disabled?: boolean
  /** File reference for uploads (registration id). */
  regRef?: string
}) {
  const net = useNetwork()
  const frs = useFranchises()
  const short = TIER_SHORT[tier]
  // admin-editable masters (System Configuration › Masters); the old constants are the fallback
  const teamOpts = orBuiltIn(useMasterOptions('crmTeams', { fallback: TEAMS }).options, TEAMS)
  const bankOpts = orBuiltIn(useMasterOptions('banks', { fallback: BANK_NAMES }).options, BANK_NAMES)
  const stateOpts = orBuiltIn(useMasterOptions('states', { fallback: STATES }).options, STATES)
  const show = (k: SectionKey) => !hide.includes(k)
  const docs = requiredDocs(form.entity)
  const parentOpts = parentOptions(form.parentKind, net.nodes, frs, frId)
  let n = 0
  const num = () => String(++n).padStart(2, '0')
  const grid = 'grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3'
  const text = (k: keyof RegForm, label: string, opts: { required?: boolean; upper?: boolean; digits?: boolean; max?: number; type?: string; placeholder?: string; hint?: string; className?: string } = {}) => (
    <Field label={label} required={opts.required} error={errors[k]} hint={opts.hint} className={opts.className}>
      <Input
        name={k}
        type={opts.type ?? 'text'}
        inputMode={opts.digits ? 'numeric' : undefined}
        maxLength={opts.max}
        placeholder={opts.placeholder}
        value={form[k] as string}
        disabled={disabled}
        invalid={!!errors[k]}
        onChange={(e: Change<HTMLInputElement>) => {
          let v = e.target.value
          if (opts.upper) v = v.toUpperCase()
          if (opts.digits) v = v.replace(/\D/g, '')
          set({ [k]: v } as Partial<RegForm>)
        }}
      />
    </Field>
  )

  return (
    <div className="flex flex-col gap-4">
      {show('basic') ? (
        <Card>
          <CardHeader title={`${num()} · Basic information`} description={`${short} ID is given by the system.`} icon="user" />
          <div className={grid}>
            <Field label={`${short} ID (system generated)`}>
              <Input value={systemId} disabled readOnly />
            </Field>
            {text('partnerCode', 'Partner code', { required: true, upper: true, placeholder: 'PC-MH-1234' })}
            {text('contactName', 'Name (contact person)', { required: true })}
            {text('mobile', 'Mobile', { required: true, digits: true, max: 10, placeholder: '10-digit mobile' })}
            {text('email', 'Email', { required: true, type: 'email' })}
          </div>
        </Card>
      ) : null}

      {show('entity') ? (
        <Card>
          <CardHeader title={`${num()} · Entity details`} description="The required document checklist changes with the entity type (§3.3, §5)." icon="building" />
          <div className="p-4">
            {entityLocked ? (
              <div className="flex flex-wrap items-end gap-3">
                <Field label="Entity type" hint="Entity type changes only through an approval request; old details are preserved." className="w-72">
                  <Input value={form.entity || '—'} disabled readOnly />
                </Field>
                {onRequestEntityChange ? (
                  <button type="button" onClick={onRequestEntityChange} className="mb-5 h-9 rounded-md border border-line bg-white px-3 text-[12px] font-medium text-ink hover:bg-sunken">
                    Request entity change
                  </button>
                ) : null}
              </div>
            ) : (
              <Pills label="Entity type *" value={form.entity} options={ENTITY_TYPES} onChange={(v) => set({ entity: v })} error={errors.entity} disabled={disabled} />
            )}
            {form.entity ? (
              <p className="mt-3 text-[12px] text-muted">
                Required documents for <b className="text-ink">{form.entity}</b>: {docs.join(', ')}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {show('business') ? (
        <Card>
          <CardHeader title={`${num()} · Business details`} icon="briefcase" />
          <div className={grid}>
            {text('companyName', 'Company / firm / trade name', { required: true })}
            {text('pan', 'PAN', { required: true, upper: true, max: 10, placeholder: 'ABCDE1234F' })}
            {text('gst', 'GST', { required: needsGst(form.entity), upper: true, max: 15, placeholder: '27ABCDE1234F1Z5', hint: needsGst(form.entity) ? undefined : 'Optional for this entity' })}
          </div>
        </Card>
      ) : null}

      {show('address') ? (
        <Card>
          <CardHeader title={`${num()} · Address details`} icon="mapPin" />
          <div className={grid}>
            <Field label="Registered address" required error={errors.address} className="sm:col-span-2 lg:col-span-3">
              <Textarea rows={2} name="address" value={form.address} disabled={disabled} invalid={!!errors.address} onChange={(e: Change<HTMLTextAreaElement>) => set({ address: e.target.value })} />
            </Field>
            <Field label="State" required error={errors.state}>
              <Select name="state" value={form.state} disabled={disabled} invalid={!!errors.state} onChange={(e: Change<HTMLSelectElement>) => set({ state: e.target.value, district: '' })}>
                <Opts options={stateOpts} value={form.state} />
              </Select>
            </Field>
            <Field label="District" required error={errors.district}>
              <Select name="district" value={form.district} disabled={disabled || !form.state} invalid={!!errors.district} onChange={(e: Change<HTMLSelectElement>) => set({ district: e.target.value })}>
                <Opts options={plain(districtsOf(form.state))} value={form.district} placeholder={form.state ? 'Select' : 'Select state first'} />
              </Select>
            </Field>
            {text('pin', 'PIN', { required: true, digits: true, max: 6 })}
          </div>
        </Card>
      ) : null}

      {show('bank') ? (
        <Card>
          <CardHeader title={`${num()} · Bank details`} icon="landmark" />
          <div className={grid}>
            <Field label="Bank name" required error={errors.bankName}>
              <Select name="bankName" value={form.bankName} disabled={disabled} invalid={!!errors.bankName} onChange={(e: Change<HTMLSelectElement>) => set({ bankName: e.target.value })}>
                <Opts options={bankOpts} value={form.bankName} />
              </Select>
            </Field>
            {text('accountNo', 'Account number', { required: true, digits: true, max: 18 })}
            {text('ifsc', 'IFSC', { required: true, upper: true, max: 11, placeholder: 'HDFC0001234' })}
          </div>
        </Card>
      ) : null}

      {show('agreement') ? (
        <Card>
          <CardHeader title={`${num()} · Agreement details`} icon="fileText" />
          <div className={grid}>
            {text('agreementNo', 'Agreement number', { required: true, upper: true, placeholder: 'AGR-2026-12345' })}
            {text('agreementDate', 'Agreement date', { required: true, type: 'date' })}
            {text('agreementValidTill', 'Valid till', { required: true, type: 'date' })}
          </div>
        </Card>
      ) : null}

      {show('kyc') ? (
        <Card>
          <CardHeader title={`${num()} · KYC documents`} description={form.entity ? `Checklist for ${form.entity}. PDF, JPG or PNG, up to 5 MB.` : 'Select the entity type to see the required documents.'} icon="file" />
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            {[...docs, ...(form.entity ? ['Other'] : [])].map((d) => (
              <Field key={d} label={d === 'Other' ? 'Other document (optional)' : d} required={d !== 'Other'}>
                {disabled ? (
                  <p className="text-[13px] text-ink">{form.docs[d]?.name ?? <span className="text-subtle">Not uploaded</span>}</p>
                ) : (
                  <FileField
                    value={form.docs[d] ? { name: form.docs[d]!.name, size: form.docs[d]!.size, fileId: form.docs[d]!.fileId } : null}
                    entity="Franchise"
                    purpose="franchise-registration"
                    accept=".pdf,.jpg,.jpeg,.png"
                    error={errors[`doc:${d}`]}
                    onChange={(f) => set({ docs: { ...form.docs, [d]: f } })}
                  />
                )}
              </Field>
            ))}
            {regRef && !apiEnabled ? <p className="text-[11px] text-muted sm:col-span-2">No backend: only the file names are kept.</p> : null}
          </div>
        </Card>
      ) : null}

      {show('mapping') ? (
        <Card>
          <CardHeader
            title={`${num()} · Mapping details`}
            description={tier === 'Super Master' ? 'An SMF is mapped directly to Dexter India.' : tier === 'Master' ? 'An MF can work under an SMF or directly under the company (§3.1).' : 'An FR can work under an MF, directly under the company, or under a Team Leader (§1).'}
            icon="layers"
          />
          <div className={grid}>
            <Field label="Reporting manager" required error={errors.reportingManager}>
              <Select name="reportingManager" value={form.reportingManager} disabled={disabled} invalid={!!errors.reportingManager} onChange={(e: Change<HTMLSelectElement>) => set({ reportingManager: e.target.value })}>
                <Opts options={plain(MANAGERS.map((m) => m.name))} value={form.reportingManager} />
              </Select>
            </Field>
            <Field label="Assigned team" required error={errors.assignedTeam}>
              <Select name="assignedTeam" value={form.assignedTeam} disabled={disabled} invalid={!!errors.assignedTeam} onChange={(e: Change<HTMLSelectElement>) => set({ assignedTeam: e.target.value })}>
                <Opts options={teamOpts} value={form.assignedTeam} />
              </Select>
            </Field>
            <div className="hidden lg:block" />
            {parentLocked ? (
              <Field label="Parent" hint="Change the parent from the Parent mapping tab (approval needed).">
                <Input value={parentLabel ?? (form.parentKind ? PARENT_KIND_LABEL[form.parentKind] : '—')} disabled readOnly />
              </Field>
            ) : (
              <ParentFields tier={tier} kind={form.parentKind} id={form.parentId} options={parentOpts} errors={{ kind: errors.parentKind, id: errors.parentId }} disabled={disabled} onKind={(k) => set({ parentKind: k, parentId: '' })} onId={(id) => set({ parentId: id })} />
            )}
          </div>
        </Card>
      ) : null}
    </div>
  )
}

/** Parent type + parent pick (two fields). */
export function ParentFields({
  tier,
  kind,
  id,
  options,
  errors,
  disabled,
  onKind,
  onId,
  kindLabel = 'Parent type',
}: {
  tier: Tier
  kind: ParentKind | ''
  id: string
  options: { value: string; label: string }[]
  errors: { kind?: string; id?: string }
  disabled?: boolean
  onKind: (k: ParentKind | '') => void
  onId: (id: string) => void
  kindLabel?: string
}) {
  return (
    <>
      <Field label={kindLabel} required error={errors.kind}>
        <Select value={kind} disabled={disabled || tier === 'Super Master'} invalid={!!errors.kind} onChange={(e: Change<HTMLSelectElement>) => onKind(e.target.value as ParentKind | '')}>
          <Opts options={PARENT_KINDS[tier].map((k) => ({ value: k, label: PARENT_KIND_LABEL[k] }))} />
        </Select>
      </Field>
      {kind && kind !== 'Company' ? (
        <Field label={PARENT_KIND_LABEL[kind]} required error={errors.id} hint={options.length ? undefined : 'None available'}>
          <Select value={id} disabled={disabled} invalid={!!errors.id} onChange={(e: Change<HTMLSelectElement>) => onId(e.target.value)}>
            <Opts options={options} value={id} />
          </Select>
        </Field>
      ) : null}
    </>
  )
}
