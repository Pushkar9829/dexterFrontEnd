// Setup › Email templates › New / edit (v2). Same rules as the current app: unique code / name, known variables only,
// hierarchy-role recipients, test email before activation, device-only drafts, version history. API mode saves through
// wfApi (POST / PATCH /workflow/templates, POST …/status) and waits for the server before confirming.
import { fmtDayTime } from '@/lib/format'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { apiEnabled, get } from '@/lib/api'
import { can, useRole } from '@/lib/rbac'
import {
  TEMPLATE_VARS,
  toEmail,
  type ApiEmail,
  WF_EVENTS,
  WF_MODULES,
  actorName,
  activeEmployee,
  chainFor,
  logAudit,
  nowIso,
  templateStore,
  useHierarchy,
  useTemplates,
  useWorkflow,
  useWorkflowLoad,
  wfApi,
  wfStore,
  wid,
  type EmailLog,
  type EmailTemplate,
  type Employee,
  type HierarchyLevel,
  type WfEvent,
  type WfModule,
} from '@/data/workflow'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  Alert,
  Button,
  CRISP_SCOPE,
  Card,
  CardHeader,
  EmptyState,
  FORM_BAR,
  Field,
  Input,
  LinkButton,
  Loading,
  Modal,
  PageHeader,
  Select,
  Textarea,
} from '@/ds/ui'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { crumbs, val } from './shared'
import { Table } from '@/ds/Table'

type Form = Omit<EmailTemplate, 'version' | 'history' | 'module' | 'event' | 'reminderEveryHours' | 'to'> & {
  module: WfModule | ''
  event: WfEvent | ''
  to: EmailTemplate['to'] | ''
  reminderEveryHours: string
}
type Errors = Partial<Record<keyof Form | 'activation', string>>

const TO_OPTIONS: EmailTemplate['to'][] = [
  'Assigned Employee',
  'Hierarchy L1',
  'Hierarchy L2',
  'Hierarchy L3',
  'Approver',
  'Franchise',
  'Master above',
]
/** CC / BCC are hierarchy roles too (spec §8.3: no hard-coded email IDs). */
const COPY_OPTIONS = [
  'Module Owner',
  'Reporting Manager',
  'Department Head',
  'Hierarchy L1',
  'Hierarchy L2',
  'Hierarchy L3',
  'Hierarchy L4',
  'Hierarchy L5',
  'Approver',
]
const TIMINGS: EmailTemplate['timing'][] = ['Immediate', 'Before due date', 'On due date', 'After overdue', 'Scheduled']
const LEVELS: HierarchyLevel[] = [0, 1, 2, 3, 4, 5]
const CODE_RE = /^[A-Z][A-Z0-9_]{2,39}$/
const draftKey = (code?: string) => `dexter.wf.tplDraft.${code ?? 'new'}`

const SAMPLE: Record<string, string> = {
  Module_Name: 'CBR',
  Record_ID: 'CBR-2026-00142',
  Site_ID: 'SITE-UP-0231',
  ATM_ID: 'DXT-ATM-0458',
  Site_LOI_Number: 'LOI-2026-0091',
  Franchise_Name: 'Shree Balaji Enterprises',
  Employee_Name: 'Kiran Rao',
  Assigned_To: 'Kiran Rao',
  Approver_Name: 'Meera Iyer',
  Submission_Date: '26/11/2026',
  Due_Date: '27/11/2026, 6:00 pm',
  Pending_Days: '2',
  Current_Status: 'Pending Approval',
  Pending_Action: 'Admin approval',
  Escalation_Level: '1',
  Portal_Link: 'https://erp.dexterindia.in/',
  Task_ID: 'TSK-DEMO01',
}
const fill = (txt: string, vars: Record<string, string>) => txt.replace(/\{([A-Za-z_]+)\}/g, (m, k: string) => vars[k] ?? m)
const varsIn = (txt: string) => [...new Set([...txt.matchAll(/\{([A-Za-z_]+)\}/g)].map((m) => `{${m[1]}}`))]
const unknownVars = (txt: string, allowed: string[]) => varsIn(txt).filter((v) => !allowed.includes(v))

/** Resolve a hierarchy role to an employee for the module's owner chain (preview + test email only). */
function resolveRole(role: string, chain: Employee[]): { label: string; email: string } | null {
  const pick = (e?: Employee) => (e ? { label: `${e.name} · ${e.designation}`, email: e.email } : null)
  if (role === 'Franchise') return { label: 'Franchise (from the record)', email: 'franchise@partner.example' }
  if (role === 'Approver') return pick(activeEmployee('EMP-002'))
  if (role === 'Assigned Employee' || role === 'Module Owner') return pick(chain[0])
  if (role === 'Reporting Manager') return pick(chain[1])
  if (role === 'Department Head') return pick(chain.find((e) => e.designation === 'Department Head'))
  const m = /^Hierarchy L(\d)$/.exec(role)
  if (m) return pick(chain[Number(m[1]) - 1] ?? chain[chain.length - 1])
  return null
}

const toForm = (t: EmailTemplate): Form => ({ ...t, reminderEveryHours: String(t.reminderEveryHours) })
const EMPTY: Form = {
  code: '',
  name: '',
  module: '',
  event: '',
  subject: '',
  body: '',
  to: '',
  cc: [],
  bcc: [],
  escalationLevel: 1,
  timing: 'Immediate',
  reminderEveryHours: '24',
  status: 'Inactive',
}

function readDraft(code?: string): { at: string; form: Form } | null {
  try {
    const raw = localStorage.getItem(draftKey(code))
    return raw ? (JSON.parse(raw) as { at: string; form: Form }) : null
  } catch {
    return null
  }
}
function clearDraft(code?: string) {
  try {
    localStorage.removeItem(draftKey(code))
  } catch {
    /* ignore */
  }
}

export default function EmailTemplateForm() {
  const { code: codeParam } = useParams()
  const code = codeParam ? decodeURIComponent(codeParam) : undefined
  const templates = useTemplates()
  const load = useWorkflowLoad(['templates', 'hierarchy']) // API mode: /workflow/templates + hierarchy
  const existing = code ? templates.find((t) => t.code === code) : undefined
  const bc = crumbs({ label: 'Email templates', to: '/communication-hub/email-templates' })
  if (code && !existing) {
    if (load.loading) return <Loading label="Loading template…" />
    return (
      <div data-crisp-page className={CRISP_SCOPE}>
        <PageHeader title={code} breadcrumbs={bc} />
        <Card>
          <EmptyState
            icon="mail"
            title={`Template ${code} was not found`}
            description={load.error ?? undefined}
            action={
              <LinkButton to="/communication-hub/email-templates" variant="secondary" icon="arrowLeft">
                Back to templates
              </LinkButton>
            }
          />
        </Card>
      </div>
    )
  }
  // Keyed on the URL code so moving between templates never keeps the previous one's form.
  return <TemplateEditor key={code ?? 'new'} existing={existing} />
}

function TemplateEditor({ existing }: { existing?: EmailTemplate }) {
  const nav = useNavigate()
  const toast = useToast()
  const role = useRole()
  const editable = existing ? can('Edit', role) : can('Create', role)
  const templates = useTemplates()
  const h = useHierarchy()
  const { emails: storeEmails } = useWorkflow() // test emails sent from this page (and everything without a server)
  const sentMails = useApi(
    () =>
      apiEnabled && existing
        ? get<{ items: ApiEmail[] }>('/workflow/emails', { templateCode: existing.code, limit: 50 })
        : Promise.resolve(null),
    [existing?.code],
  )
  const emails = useMemo(() => {
    const own = (sentMails.data?.items ?? []).map(toEmail)
    return own.length
      ? [...storeEmails.filter((e) => !own.some((o) => o.id === e.id)), ...own].sort((a, b) => b.at.localeCompare(a.at))
      : storeEmails
  }, [storeEmails, sentMails.data])
  // A system template may use variables of its own (e.g. {Signed_Step} on the approval-chain mail): those stay valid for it.
  const vars = useMemo(
    () => [...TEMPLATE_VARS, ...unknownVars(existing ? `${existing.subject}\n${existing.body}` : '', TEMPLATE_VARS)],
    [existing],
  )
  const [draft] = useState(() => readDraft(existing?.code))
  const [f, setF] = useState<Form>(() => draft?.form ?? (existing ? toForm(existing) : EMPTY))
  const [draftAt, setDraftAt] = useState<string | undefined>(draft?.at)
  const [err, setErr] = useState<Errors>({})
  const [testMail, setTestMail] = useState<EmailLog | null>(null)
  const [focus, setFocus] = useState<'subject' | 'body'>('body')
  const [busy, setBusy] = useState(false)
  const subjectRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setF((p) => ({ ...p, [k]: v }))
    setErr((e) => ({ ...e, [k]: undefined, activation: undefined }))
  }

  const owner = f.module ? h.moduleOwners[f.module] : undefined
  const chain = chainFor(owner) // reads the live hierarchy (re-rendered via useHierarchy)
  const rules = useMemo(
    () => (f.module ? h.escalation.filter((r) => r.module === f.module).sort((a, b) => a.level - b.level) : []),
    [h, f.module],
  )
  const tplEmails = useMemo(() => (f.code ? emails.filter((e) => e.templateCode === f.code).slice(0, 8) : []), [emails, f.code])
  const sample = useMemo(
    () => ({
      ...SAMPLE,
      Module_Name: f.module || SAMPLE.Module_Name,
      Assigned_To: chain[0]?.name ?? SAMPLE.Assigned_To,
      Escalation_Level: String(f.escalationLevel),
    }),
    [f.module, f.escalationLevel, chain],
  )

  const insertVar = (v: string) => {
    if (!editable) return
    const el = focus === 'subject' ? subjectRef.current : bodyRef.current
    const cur = f[focus]
    const start = el?.selectionStart ?? cur.length
    const end = el?.selectionEnd ?? cur.length
    set(focus, cur.slice(0, start) + v + cur.slice(end))
    el?.focus()
  }
  const toggleCopy = (k: 'cc' | 'bcc', v: string) => set(k, f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v])

  const validate = (forTest = false): Errors => {
    const e: Errors = {}
    if (!f.name.trim()) e.name = 'Template name is required.'
    else if (templates.some((t) => t.name.trim().toLowerCase() === f.name.trim().toLowerCase() && t.code !== existing?.code))
      e.name = 'Another template already uses this name.'
    if (!existing) {
      if (!f.code.trim()) e.code = 'Template code is required.'
      else if (!CODE_RE.test(f.code)) e.code = 'Use 3–40 capital letters, digits or _ (start with a letter), e.g. CBR_SUBMIT.'
      else if (templates.some((t) => t.code === f.code)) e.code = 'This code already exists. Codes must be unique.'
    }
    if (!f.module) e.module = 'Select the module.'
    if (!f.event) e.event = 'Select the trigger event.'
    if (!f.subject.trim()) e.subject = 'Subject is required.'
    else if (f.subject.length > 200) e.subject = 'Keep the subject within 200 characters.'
    else if (unknownVars(f.subject, vars).length) e.subject = `Unknown variable(s): ${unknownVars(f.subject, vars).join(', ')}`
    if (!f.body.trim()) e.body = 'Email body is required.'
    else if (unknownVars(f.body, vars).length) e.body = `Unknown variable(s): ${unknownVars(f.body, vars).join(', ')}`
    if (!f.to) e.to = 'Select the hierarchy-based recipient.'
    if (f.cc.some((c) => f.bcc.includes(c))) e.bcc = 'A recipient cannot be in both CC and BCC.'
    if (!forTest) {
      const r = Number(f.reminderEveryHours)
      if (f.reminderEveryHours.trim() === '' || !Number.isInteger(r) || r < 0 || r > 168)
        e.reminderEveryHours = 'Enter whole hours between 0 and 168 (0 = no reminder).'
      else if (f.timing === 'After overdue' && r === 0) e.reminderEveryHours = 'Overdue templates need a reminder frequency (1–168 h).'
      const activating = f.status === 'Active' && existing?.status !== 'Active'
      const code = existing?.code ?? f.code
      if (activating && !emails.some((m) => m.templateCode === code && m.refId.startsWith('TEST')))
        e.activation = 'Send a test email before activating this template (§14.1: test before activation).'
    }
    return e
  }

  const saveDraft = () => {
    const at = nowIso()
    try {
      localStorage.setItem(draftKey(existing?.code), JSON.stringify({ at, form: f }))
    } catch {
      toast.error('Draft could not be saved (browser storage blocked).')
      return
    }
    setDraftAt(at)
    toast.success('Draft saved on this device. It is not live until you submit.')
  }
  const discardDraft = () => {
    clearDraft(existing?.code)
    setDraftAt(undefined)
    setF(existing ? toForm(existing) : EMPTY)
    setErr({})
  }

  const submit = async () => {
    const e = validate()
    setErr(e)
    if (Object.values(e).some(Boolean)) {
      toast.error('Please fix the highlighted fields.')
      return
    }
    const base = {
      ...f,
      module: f.module as WfModule,
      event: f.event as WfEvent,
      to: f.to as EmailTemplate['to'],
      reminderEveryHours: Number(f.reminderEveryHours),
      name: f.name.trim(),
      subject: f.subject.trim(),
    }
    if (existing) {
      const changed = (Object.keys(base) as (keyof typeof base)[]).some((k) => JSON.stringify(base[k]) !== JSON.stringify(existing[k]))
      if (!changed) {
        toast.info('No changes to save.')
        return
      }
      if (apiEnabled) {
        // PATCH /workflow/templates/:code: content change → new version (server); status via /status
        setBusy(true)
        const ok = await wfApi.saveTemplate({ ...existing, ...base, code: existing.code }, false)
        const statusOk = ok && base.status !== existing.status ? await wfApi.setTemplateStatus(existing.code, base.status) : ok
        setBusy(false)
        if (!ok) return
        clearDraft(existing.code)
        if (statusOk) toast.success(`Template ${existing.code} saved.`)
        else toast.warning(`Template ${existing.code} saved, but its status was not changed.`)
        nav('/communication-hub/email-templates')
        return
      }
      const version = existing.version + 1
      const next: EmailTemplate = {
        ...existing,
        ...base,
        code: existing.code,
        version,
        history: [...existing.history, { version, at: nowIso(), by: actorName(), subject: base.subject }],
      }
      templateStore.set((list) => list.map((t) => (t.code === existing.code ? next : t)))
      logAudit(
        'Email Template',
        existing.code,
        `Template updated → v${version}`,
        existing.subject !== base.subject ? `Subject: "${existing.subject}" → "${base.subject}"` : undefined,
      )
      clearDraft(existing.code)
      toast.success(`Template ${existing.code} saved as v${version}.`)
    } else {
      if (apiEnabled) {
        setBusy(true)
        const ok = await wfApi.saveTemplate({ ...base, code: f.code, version: 1, history: [] }, true)
        const statusOk = ok && base.status === 'Active' ? await wfApi.setTemplateStatus(f.code, 'Active') : ok
        setBusy(false)
        if (!ok) return
        clearDraft()
        if (statusOk) toast.success(`Template ${f.code} created.`)
        else toast.warning(`Template ${f.code} created, but it could not be activated.`)
        nav('/communication-hub/email-templates')
        return
      }
      const next: EmailTemplate = {
        ...base,
        code: f.code,
        version: 1,
        history: [{ version: 1, at: nowIso(), by: actorName(), subject: base.subject }],
      }
      templateStore.set((list) => [next, ...list])
      logAudit('Email Template', next.code, 'Template created (v1)', `${next.module} · ${next.event}`)
      clearDraft()
      toast.success(`Template ${f.code} created.`)
    }
    nav('/communication-hub/email-templates')
  }

  const sendTest = () => {
    const e = validate(true)
    setErr(e)
    if (Object.values(e).some(Boolean)) {
      toast.error('Complete the template before sending a test email.')
      return
    }
    const to = [resolveRole(f.to, chain)?.email].filter((x): x is string => !!x)
    const cc = f.cc.map((c) => resolveRole(c, chain)?.email).filter((x): x is string => !!x)
    const mail: EmailLog = {
      id: wid('EML'),
      at: nowIso(),
      templateCode: existing?.code ?? f.code,
      templateVersion: existing?.version ?? 1,
      module: f.module as WfModule,
      refId: `TEST-${Date.now().toString(36).toUpperCase()}`,
      event: f.event as WfEvent,
      to,
      cc: [...new Set(cc)],
      subject: `[TEST] ${fill(f.subject, sample)}`,
      body: fill(f.body, sample),
      status: to.length ? 'Sent' : 'Failed',
    }
    wfStore.set((s) => ({ ...s, emails: [mail, ...s.emails].slice(0, 3000) }))
    logAudit('Email Template', mail.templateCode, 'Test email sent', `${mail.status} → ${to.join(', ') || 'no recipient resolved'}`)
    setTestMail(mail)
  }

  const recipients = [
    { kind: 'To', roles: f.to ? [f.to] : [] },
    { kind: 'CC', roles: f.cc },
    { kind: 'BCC', roles: f.bcc },
  ]

  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        title={existing ? existing.name : 'New email template'}
        breadcrumbs={crumbs({ label: 'Email templates', to: '/communication-hub/email-templates' })}
        meta={
          existing ? (
            <>
              <span className="text-xs text-muted">
                {existing.code} · v{existing.version}
              </span>
              <StatusBadge value={existing.status} />
            </>
          ) : null
        }
        info={existing ? undefined : 'Define when the email goes out, to which hierarchy level, and with what content.'}
      />

      {draftAt ? (
        <Alert
          tone="warning"
          className="mb-3"
          action={
            <Button size="sm" variant="danger-outline" icon="x" onClick={discardDraft}>
              Discard draft
            </Button>
          }
        >
          Unsubmitted draft saved {fmtDayTime(draftAt)}. The live template is unchanged until you submit.
        </Alert>
      ) : null}
      {!editable ? (
        <Alert tone="info" className="mb-3">
          Read-only: your role cannot change email templates.
        </Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="1. Template identity & trigger" icon="fileText" />
            <fieldset disabled={!editable} className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label="Template name" required error={err.name} htmlFor="tpl-name">
                <Input
                  id="tpl-name"
                  invalid={!!err.name}
                  value={f.name}
                  placeholder="e.g. CBR – Approve"
                  onChange={(e: { target: { value: string } }) => set('name', val(e))}
                />
              </Field>
              {existing ? (
                <Field label="Template code" hint="System key. Cannot change after creation." htmlFor="tpl-code">
                  <Input id="tpl-code" value={existing.code} disabled readOnly />
                </Field>
              ) : (
                <Field label="Template code" required error={err.code} hint="Unique system key." htmlFor="tpl-code">
                  <Input
                    id="tpl-code"
                    invalid={!!err.code}
                    value={f.code}
                    placeholder="CBR_APPROVE"
                    onChange={(e: { target: { value: string } }) => set('code', val(e).toUpperCase().replace(/\s+/g, '_'))}
                  />
                </Field>
              )}
              <Field label="Module" required error={err.module} htmlFor="tpl-module">
                <Select
                  id="tpl-module"
                  invalid={!!err.module}
                  value={f.module}
                  onChange={(e: { target: { value: string } }) => set('module', val(e) as WfModule)}
                >
                  <option value="">Select</option>
                  {WF_MODULES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Trigger event" required error={err.event} htmlFor="tpl-event">
                <Select
                  id="tpl-event"
                  invalid={!!err.event}
                  value={f.event}
                  onChange={(e: { target: { value: string } }) => set('event', val(e) as WfEvent)}
                >
                  <option value="">Select</option>
                  {WF_EVENTS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </Select>
              </Field>
            </fieldset>
          </Card>

          <Card>
            <CardHeader title="2. Subject & body" icon="mail" />
            <div className="space-y-4 p-4">
              <p className="text-xs text-muted">
                Click a variable to insert it where the cursor is (subject or body). Values are fetched from the module record at send time.
              </p>
              <div className="flex flex-wrap gap-1.5">
                {vars.map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={!editable}
                    onClick={() => insertVar(v)}
                    className="rounded-md border border-brand-100 bg-brand-50 px-2 py-1 font-mono text-caption text-brand-700 hover:bg-brand-100 disabled:opacity-50"
                  >
                    {v}
                  </button>
                ))}
              </div>
              <fieldset disabled={!editable} className="space-y-4">
                <Field label="Email subject" required error={err.subject} htmlFor="tpl-subject">
                  <Input
                    id="tpl-subject"
                    ref={subjectRef}
                    invalid={!!err.subject}
                    value={f.subject}
                    onFocus={() => setFocus('subject')}
                    onChange={(e: { target: { value: string } }) => set('subject', val(e))}
                    className={focus === 'subject' ? 'ring-2 ring-brand-500/10' : ''}
                  />
                </Field>
                <Field label="Email body" required error={err.body} htmlFor="tpl-body">
                  <Textarea
                    id="tpl-body"
                    ref={bodyRef}
                    rows={10}
                    invalid={!!err.body}
                    value={f.body}
                    onFocus={() => setFocus('body')}
                    onChange={(e: { target: { value: string } }) => set('body', val(e))}
                    className={`font-mono text-label ${focus === 'body' ? 'ring-2 ring-brand-500/10' : ''}`}
                  />
                </Field>
              </fieldset>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="3. Recipients, escalation & timing"
              icon="users"
              description="Hierarchy roles; email IDs resolve at send time"
            />
            <p className="px-4 pt-3 text-xs text-muted">
              Recipients are hierarchy roles. The actual email IDs are resolved from the Hierarchy & Escalation Matrix when the email is
              sent.
            </p>
            <fieldset disabled={!editable} className="grid gap-4 p-4 sm:grid-cols-2">
              <Field label="To (hierarchy-based)" required error={err.to} htmlFor="tpl-to">
                <Select
                  id="tpl-to"
                  invalid={!!err.to}
                  value={f.to}
                  onChange={(e: { target: { value: string } }) => set('to', val(e) as EmailTemplate['to'])}
                >
                  <option value="">Select</option>
                  {TO_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Escalation level" hint="L0 = assigned employee … L5 = management." htmlFor="tpl-level">
                <Select
                  id="tpl-level"
                  value={`L${f.escalationLevel}`}
                  onChange={(e: { target: { value: string } }) => set('escalationLevel', Number(val(e).slice(1) || 1) as HierarchyLevel)}
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={`L${l}`}>
                      L{l}
                    </option>
                  ))}
                </Select>
              </Field>
              <ChipPicker label="CC (designated recipients)" options={COPY_OPTIONS} value={f.cc} onToggle={(v) => toggleCopy('cc', v)} />
              <ChipPicker
                label="BCC (optional, authorised)"
                options={COPY_OPTIONS}
                value={f.bcc}
                onToggle={(v) => toggleCopy('bcc', v)}
                error={err.bcc}
              />
              <Field label="Trigger timing / schedule rule" htmlFor="tpl-timing">
                <Select
                  id="tpl-timing"
                  value={f.timing}
                  onChange={(e: { target: { value: string } }) => set('timing', (val(e) || 'Immediate') as EmailTemplate['timing'])}
                >
                  {TIMINGS.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                label="Reminder frequency (hours)"
                error={err.reminderEveryHours}
                hint="Repeat until the linked task is completed. 0 = no reminder."
                htmlFor="tpl-rem"
              >
                <Input
                  id="tpl-rem"
                  type="number"
                  min={0}
                  max={168}
                  invalid={!!err.reminderEveryHours}
                  value={f.reminderEveryHours}
                  onChange={(e: { target: { value: string } }) => set('reminderEveryHours', val(e))}
                />
              </Field>
              <Field
                label="Status"
                error={err.activation}
                hint={!err.activation ? 'Inactive templates are never sent.' : undefined}
                htmlFor="tpl-status"
              >
                <Select
                  id="tpl-status"
                  invalid={!!err.activation}
                  value={f.status}
                  onChange={(e: { target: { value: string } }) => set('status', (val(e) || 'Inactive') as EmailTemplate['status'])}
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                </Select>
              </Field>
            </fieldset>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Live preview" description="sample values" icon="eye" />
            <div className="space-y-2 p-4 text-label">
              {recipients.map((r) => (
                <div key={r.kind} className="flex gap-2">
                  <span className="w-9 shrink-0 font-semibold text-muted">{r.kind}</span>
                  <span className="text-ink-soft">
                    {r.roles.length === 0
                      ? '—'
                      : r.roles.map((x) => {
                          const res = resolveRole(x, chain)
                          return (
                            <span key={x} className="mr-2 inline-block">
                              {x}: <b>{res ? res.email : 'not resolved'}</b>
                            </span>
                          )
                        })}
                  </span>
                </div>
              ))}
              <div className="flex gap-2 border-t border-line pt-2">
                <span className="w-9 shrink-0 font-semibold text-muted">Subj.</span>
                <span className="font-semibold text-ink">{f.subject ? fill(f.subject, sample) : '—'}</span>
              </div>
              <pre className="mt-2 max-h-80 overflow-auto rounded-lg bg-sunken p-3 font-sans text-label whitespace-pre-wrap text-ink-soft">
                {f.body ? fill(f.body, sample) : 'Body preview appears here.'}
              </pre>
            </div>
          </Card>

          <Card>
            <CardHeader
              title={`Hierarchy & escalation for ${f.module || 'module'}`}
              icon="users"
              action={
                <Link to="/setup/hierarchy" className="text-xs font-medium text-brand-700 hover:underline">
                  Edit matrix
                </Link>
              }
            />
            {!f.module ? (
              <p className="p-4 text-label text-muted">Select a module to see who receives this template.</p>
            ) : (
              <Table dense>
                <tbody>
                  {rules.map((r) => (
                    <tr key={r.level} className={`${r.level === f.escalationLevel ? 'bg-brand-50/60' : ''}`}>
                      <td className="font-semibold">L{r.level}</td>
                      <td>{r.designation}</td>
                      <td>{chain[r.level - 1]?.name ?? '—'}</td>
                      <td className="text-right text-muted">{r.afterHours ? `after ${r.afterHours} h` : 'immediate'}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>

          {existing ? (
            <Card>
              <CardHeader title="Version history" icon="history" />
              <ul className="divide-y divide-line text-label">
                {[...existing.history].reverse().map((v) => (
                  <li key={`${v.version}-${v.at}`} className="px-4 py-2.5">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold">
                        v{v.version}
                        {v.version === existing.version && ' (current)'}
                      </span>
                      <span className="text-muted">
                        {fmtDayTime(v.at)} · {v.by}
                      </span>
                    </div>
                    <div className="mt-0.5 text-ink-soft">{v.subject}</div>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card>
            <CardHeader
              title="Recent email log"
              action={
                <Link to="/communication-hub/email-log" className="text-xs font-medium text-brand-700 hover:underline">
                  Open email log
                </Link>
              }
            />
            {tplEmails.length === 0 ? (
              <p className="p-4 text-label text-muted">No emails sent with this template yet.</p>
            ) : (
              <ul className="divide-y divide-line text-label">
                {tplEmails.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span className="truncate">
                      {m.refId} · v{m.templateVersion}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-muted">
                      {fmtDayTime(m.at)} <StatusBadge value={m.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {/* 21.12.2026 (design system 8): Cancel left, then the saves, pinned to the bottom */}
      <div className={`${FORM_BAR} mt-4`}>
        {editable ? (
          <Button variant="danger-outline" icon="x" onClick={() => nav('/communication-hub/email-templates')}>
            Cancel
          </Button>
        ) : (
          <Button variant="secondary" icon="arrowLeft" onClick={() => nav('/communication-hub/email-templates')}>
            Back
          </Button>
        )}
        <Button variant="secondary" icon="send" disabled={!editable || busy} onClick={sendTest}>
          Send test email
        </Button>
        <Button variant="brand-outline" icon="file" disabled={!editable || busy} onClick={saveDraft}>
          Save draft
        </Button>
        <Button icon="send" loading={busy} disabled={!editable} onClick={() => void submit()}>
          Submit
        </Button>
      </div>

      {testMail ? (
        <Modal
          open
          title="Test email logged"
          description={`${testMail.id} · ${testMail.status} · ${fmtDayTime(testMail.at)}`}
          onClose={() => setTestMail(null)}
          size="xl"
          footer={
            <Button icon="x" variant="secondary" onClick={() => setTestMail(null)}>
              Close
            </Button>
          }
        >
          <dl className="grid grid-cols-[90px_minmax(0,1fr)] gap-y-1.5 text-label">
            <dt className="font-semibold text-muted">Template</dt>
            <dd>
              {testMail.templateCode} · v{testMail.templateVersion}
            </dd>
            <dt className="font-semibold text-muted">To</dt>
            <dd>{testMail.to.join(', ') || '—'}</dd>
            <dt className="font-semibold text-muted">CC</dt>
            <dd>{testMail.cc.join(', ') || '—'}</dd>
            <dt className="font-semibold text-muted">Subject</dt>
            <dd className="font-semibold">{testMail.subject}</dd>
          </dl>
          <pre className="mt-3 max-h-72 overflow-auto rounded-lg bg-sunken p-3 font-sans text-label whitespace-pre-wrap">
            {testMail.body}
          </pre>
          <p className="mt-3 text-caption text-muted">
            Mock delivery: recorded in the Email Log with status {testMail.status}. No real email leaves the system.
          </p>
        </Modal>
      ) : null}
    </div>
  )
}

function ChipPicker({
  label,
  options,
  value,
  onToggle,
  error,
}: {
  label: string
  options: string[]
  value: string[]
  onToggle: (v: string) => void
  error?: string
}) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-ink-soft">{label}</div>
      <div className={`flex flex-wrap gap-1.5 rounded-lg border p-2 ${error ? 'border-danger-600/60' : 'border-line'}`}>
        {options.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => onToggle(o)}
            aria-pressed={value.includes(o)}
            className={`rounded-md border px-2 py-0.5 text-caption ${value.includes(o) ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-paper text-ink-soft hover:border-brand-500'}`}
          >
            {o}
          </button>
        ))}
      </div>
      {error ? <p className="mt-1 text-caption text-danger-700">{error}</p> : null}
    </div>
  )
}
