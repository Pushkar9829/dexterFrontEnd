// Log a complaint (/operations/complaints/new).
// Current app: pages/complaints/CreateComplaint.tsx. Same fields, checks, draft autosave and submit flow: with a server
// it registers (POST /complaints, Site Master validated, SLA and routing on the server), assigns, adds the remark and
// optionally resolves + closes; without one it writes the local complaint store and the workflow task / email.
// Client UAT 15.12.2026 ("Complaint – Operation"): reporting authority Franchise (by App) / CRM Executive (by CRM) /
// Field Officer (by App); the Site Master mapping search, Component and Outcome date are gone; FR name / mobile / e-mail,
// project (HPY-WLA / HPY-BM), priority (as per issue), RH / SSM / RM and engineer fill by themselves
// (GET /complaints/site-context); the e-mail subject is generated (Site ID || ATM ID || Issue Category || dd.mm.yyyy).
// A complaint logged here is submitted by the CRM Executive at once: the server sends the level-1 e-mail (no Admin approval).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { guardAct, useCanIn } from '@/lib/guard'
import { allSites, franchiseNameOf, resolveSite } from '@/lib/siteRef'
import { useReportMode } from '@/lib/useReportMode'
import {
  ATM_MASTER,
  CURRENT_USER,
  DEFAULT_COMPONENT,
  DEPARTMENTS,
  DEPARTMENT_FOR,
  REPORTING_AUTHORITIES,
  SLA_HOURS,
  aiDefault,
  atmById,
  channelFor,
  complaintStore,
  complaintSubject,
  draftStore,
  escalationChain,
  fmtDate,
  ist,
  istDay,
  nextComplaintId,
  nextTaskId,
  nowMs,
  pendingDays,
  setLastOpened,
  type Complaint,
  type Department,
  type Priority,
} from '@/data/complaints'
import { recStore } from '@/data/complaintsAi'
import { siteByAtm, useSites } from '@/data/network'
import { getFranchise } from '@/data/franchises'
import { emitWorkflow, fundingOf, logAudit, useHierarchy } from '@/data/workflow'
import {
  evidenceKind,
  issueKey,
  opsCan,
  saveLink,
  useComplaintMaster,
  usePermState,
  type AssignTeam,
} from '@/modules/operations/intel/opsData'
import {
  addComplaintUpdateAsync,
  apiEnabled,
  assignComplaintAsync,
  complaintAsset,
  createComplaintAsync,
  resolveComplaintAsync,
  submitComplaintAsync,
} from '@/data/complaintsApi'
import { get } from '@/lib/api'
import { useApi } from '@/lib/useApi'
import { FileDrop, FileRow } from '@/ds/FileDrop'
import { StatusBadge } from '@/ds/StatusBadge'
import { CRISP_SCOPE, FORM_BAR, Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Switch, Textarea } from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { BASE, STATUS_TONE, chainFor, contactText, useComplaintMeta, type ApiComplaint, type SiteContext } from '../lib'
import { withReport } from './dash-ui'
import { ReopenDialog } from './dialogs'
import { useComplaintRights } from './rights'
import { ReviewSteps, ReviewSummary } from '@/modules/common/ReviewSummary'
import { fmtDateTime } from '@/lib/dates'
import { Panel } from '@/ds/Panel'
import { Table } from '@/ds/Table'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>
type Att = { name: string; size: number; file?: File } // file kept in memory for the API upload
type FormState = {
  reportingAuthority: string
  atmId: string
  receivedDate: string
  issue: string // "Category / Subcategory"
  flm: 'Done' | 'Not Done' | ''
  details: string // Issue Remark
  attachments: Att[]
  forwardedOn: string
  department: Department | ''
  docket: string
  status: 'Open' | 'Close'
  reminderDate: string
  linkTask: boolean
  remark: string
  redressalDate: string // Complaint Closure Date
  outcomeRemark: string
  team: AssignTeam
  assigneeId: string // hierarchy employee (CRM / Field)
}

const MAX_MB = 5
const MAX_VIDEO_MB = 25
const today = () => istDay(nowMs())
const tomorrow = () => istDay(nowMs() + 86_400_000)
const blank = (): FormState => ({
  reportingAuthority: 'CRM Executive (by CRM)',
  atmId: '',
  receivedDate: today(),
  issue: '',
  flm: '',
  details: '',
  attachments: [],
  forwardedOn: today(),
  department: '',
  docket: 'NA',
  status: 'Open',
  reminderDate: tomorrow(),
  linkTask: true,
  remark: '',
  redressalDate: '',
  outcomeRemark: '',
  team: 'CRM',
  assigneeId: '',
})
const clock = (ms: number) =>
  new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(ms)

/** Site facts for the form: Site Master with a server; the current app's demo ATM record in mock mode. */
function factsFor(atmId: string) {
  const site = resolveSite(atmId)
  const atm = atmById(atmId)
  if (!atm && !site) return null
  if (apiEnabled && site)
    return {
      siteId: `${site.siteId} · ${site.location}`,
      franchise: franchiseNameOf(site),
      state: site.state,
      project: site.siteType === 'BM' ? 'HPY-BM' : 'HPY-WLA',
      model: site.machineType || undefined,
      engineer: site.engineer ? `${site.engineer.name}${site.engineer.mobile ? ` · ${site.engineer.mobile}` : ''}` : undefined,
      manager: site.manager ? `${site.manager.name}${site.manager.mobile ? ` · ${site.manager.mobile}` : ''}` : undefined,
      mock: false as const,
    }
  if (!atm) return null
  return {
    siteId: `${atm.siteId} · ${atm.siteName}`,
    franchise: `${atm.franchise} / ${atm.complainant}`,
    state: atm.state,
    project: /BM/i.test(atm.project) ? 'HPY-BM' : 'HPY-WLA',
    model: `${atm.model} · ${atm.serial}`,
    engineer: `${atm.engineer} · ${atm.engineerPhone}`,
    mobile: atm.mobile,
    email: atm.email,
    ssm: atm.ssm,
    rm: atm.rm,
    mock: true as const,
  }
}

function Tag({ kind }: { kind: 'Auto-filled' | 'Calculated' }) {
  return <span className="ml-auto pl-2 text-caption font-medium tracking-wide text-brand-700 uppercase">{kind}</span>
}

/** Read-only value (filled from master data or calculated). */
function ReadOnly({
  label,
  value,
  hint,
  kind = 'Auto-filled',
  required,
  className = '',
}: {
  label: string
  value: ReactNode
  hint?: string
  kind?: 'Auto-filled' | 'Calculated' | null
  required?: boolean
  className?: string
}) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center text-xs font-medium text-ink">
        {label}
        {required ? <span className="text-danger-600">&nbsp;*</span> : null}
        {kind ? <Tag kind={kind} /> : null}
      </div>
      <div
        aria-readonly="true"
        aria-label={label}
        className={`flex min-h-8 items-center rounded-md border px-2.5 py-1 text-body text-ink-soft ${kind ? 'border-line bg-sunken' : 'border-line bg-paper'}`}
      >
        {value || <span className="text-subtle">Select an ATM ID</span>}
      </div>
      {hint ? <p className="mt-1 text-caption text-muted">{hint}</p> : null}
    </div>
  )
}

const SECTION_ICON = ['atm', 'alertCircle', 'users', 'listChecks', 'checkCircle']
function Section({ num, title, sub, children, cols = 3 }: { num: string; title: string; sub: string; children: ReactNode; cols?: 2 | 3 }) {
  return (
    <Panel className="mb-4" title={`${Number(num)}. ${title}`} icon={SECTION_ICON[Number(num) - 1]} description={sub}>
      <div className={`grid gap-3 sm:grid-cols-2 ${cols === 3 ? 'lg:grid-cols-3' : ''}`}>{children}</div>
    </Panel>
  )
}

/** Typeahead over the Site Master (demo ATMs first in mock mode). Enter picks the exact Site / ATM ID or the first match. */
function AtmPicker({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const [q, setQ] = useState(value)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const [prev, setPrev] = useState(value)
  useSites() // re-render when the Site Master loads
  if (prev !== value) {
    setPrev(value)
    setQ(value)
  }
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  const s = q.trim().toLowerCase()
  const demo = new Set(ATM_MASTER.map((a) => a.siteId))
  const sites = [...allSites().filter((x) => demo.has(x.siteId)), ...allSites().filter((x) => !demo.has(x.siteId))]
  const list = sites
    .filter(
      (x) =>
        !s ||
        x.atmId.toLowerCase().includes(s) ||
        x.siteId.toLowerCase().includes(s) ||
        x.location.toLowerCase().includes(s) ||
        x.district.toLowerCase().includes(s),
    )
    .slice(0, 8)
  return (
    <div ref={ref} className="relative">
      <Field label="ATM ID" required error={error} hint={error ? undefined : 'Type an ATM ID, Site ID or site name'} htmlFor="atmId">
        <div className="relative">
          <Input
            id="atmId"
            role="combobox"
            aria-expanded={open}
            aria-controls="atm-list"
            autoComplete="off"
            invalid={!!error}
            value={q}
            placeholder="Type an ATM ID or site name"
            onFocus={() => setOpen(true)}
            onChange={(e: InputEv) => {
              setQ(e.target.value)
              setOpen(true)
              if (value) onChange('')
            }}
            onKeyDown={(e: React.KeyboardEvent) => {
              if (e.key === 'Enter') {
                const exact = resolveSite(q)
                const pick = exact?.atmId ?? list[0]?.atmId
                if (pick) {
                  e.preventDefault()
                  onChange(pick)
                  setOpen(false)
                }
              } else if (e.key === 'Escape') setOpen(false)
            }}
          />
          {value ? (
            <button
              type="button"
              aria-label="Clear ATM"
              onClick={() => onChange('')}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-danger-700"
            >
              <Icon name="x" size={14} />
            </button>
          ) : null}
        </div>
      </Field>
      {open ? (
        <ul
          id="atm-list"
          role="listbox"
          className="absolute top-[58px] right-0 left-0 z-30 max-h-64 overflow-y-auto rounded-lg border border-line bg-paper p-1 shadow-lg"
        >
          {list.length === 0 ? <li className="px-3 py-2 text-xs text-muted">No matching ATM in the Site Master</li> : null}
          {list.map((x) => (
            <li key={x.atmId} role="option" aria-selected={x.atmId === value}>
              <button
                type="button"
                title={`${x.siteId} · ${franchiseNameOf(x)}`}
                onClick={() => {
                  onChange(x.atmId)
                  setOpen(false)
                }}
                className={`flex w-full rounded px-3 py-1.5 text-left text-xs hover:bg-sunken ${x.atmId === value ? 'bg-brand-50 text-brand-700' : 'text-ink'}`}
              >
                {x.atmId} · {x.location}, {x.district}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Attachments({ value, onChange }: { value: Att[]; onChange: (v: Att[]) => void }) {
  const [err, setErr] = useState('')
  const take = (files: File[]) => {
    const ok: Att[] = []
    const bad: string[] = []
    files.forEach((f) => {
      const kind = evidenceKind(f.name)
      const limit = kind === 'Video' ? MAX_VIDEO_MB : MAX_MB
      if (!kind) bad.push(`${f.name} (type)`)
      else if (f.size > limit * 1024 * 1024) bad.push(`${f.name} (over ${limit} MB)`)
      else ok.push({ name: f.name, size: f.size, file: f })
    })
    setErr(
      bad.length
        ? `Not attached: ${bad.join(', ')}. Use a photo (JPG, PNG, WEBP) or PDF up to ${MAX_MB} MB, or a video (MP4, MOV, WEBM) up to ${MAX_VIDEO_MB} MB.`
        : '',
    )
    if (ok.length) onChange([...value, ...ok.filter((o) => !value.some((v) => v.name === o.name))])
  }
  return (
    <div className="flex flex-col gap-1.5 sm:col-span-2 lg:col-span-3">
      {value.map((f) => (
        <FileRow
          key={f.name}
          name={f.name}
          size={f.size}
          note={evidenceKind(f.name)}
          onRemove={() => onChange(value.filter((x) => x.name !== f.name))}
        />
      ))}
      <FileDrop
        multiple
        aria-label="Attachments"
        accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.mp4,.mov,.webm,.3gp"
        label="Click to add issue evidence (photo, video or PDF), or drop it here"
        hint={`Photo or PDF up to ${MAX_MB} MB · video up to ${MAX_VIDEO_MB} MB`}
        onFiles={take}
      />
      {err ? <p className="text-caption text-danger-700">{err}</p> : null}
    </div>
  )
}

export default function CreateComplaint() {
  const nav = useNavigate()
  const toast = useToast()
  const { isReport } = useReportMode()
  const initialDraft = draftStore.get()
  // Files cannot be kept in a saved draft: only their names come back. With a server those names would never upload,
  // so they are dropped on restore; mock mode keeps them (only names are recorded there), as the current app did.
  const [f, setF] = useState<FormState>(() => {
    const d = (initialDraft ?? {}) as Partial<FormState>
    const atts = d.attachments ?? []
    // drafts saved before UAT 15.12.2026 may carry an old reporting authority (not offered any more)
    const reportingAuthority =
      d.reportingAuthority && REPORTING_AUTHORITIES.includes(d.reportingAuthority) ? d.reportingAuthority : blank().reportingAuthority
    return { ...blank(), ...d, reportingAuthority, attachments: apiEnabled ? atts.filter((a) => a.file instanceof File) : atts }
  })
  const [savedAt, setSavedAt] = useState<number | null>(initialDraft?.savedAt ?? null)
  const [tried, setTried] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const lastSaved = useRef(JSON.stringify(f))
  // client UAT 16.12.2026: Save → View → Submit → Email → Database. "Save & View" stores the complaint as a server draft
  // (POST /complaints { draft: true }, no e-mail yet) and opens a read-only review; Submit = POST /complaints/:id/submit
  // (level-1 e-mail), then the assignment / remark / closure steps as before. Mock mode keeps the local draft.
  const [mode, setMode] = useState<'edit' | 'view'>('edit')
  const [serverDraft, setServerDraft] = useState<{
    id: string
    category: string
    subcategory: string
    details: string
    flm: string
    reportingAuthority: string
    department: string
  } | null>(null)
  const [reopenOf, setReopenOf] = useState<ApiComplaint | null>(null)
  const rights = useComplaintRights()

  // autosave draft (debounced) — only when the form actually changed
  useEffect(() => {
    const json = JSON.stringify(f)
    if (json === lastSaved.current) return
    const t = setTimeout(() => {
      const at = nowMs()
      lastSaved.current = json
      draftStore.set({ ...f, savedAt: at })
      setSavedAt(at)
    }, 700)
    return () => clearTimeout(t)
  }, [f])

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }))
  const master = useComplaintMaster()
  const hierarchy = useHierarchy()
  const meta = useComplaintMeta()
  const { sites } = useSites()
  const perms = usePermState()
  const allow = useCanIn('Complaints')
  const canClose = opsCan('Complaint', 'Close', perms) && allow('Close')
  // API mode: the server's Complaint Type Master (active rows from /complaints/meta) — the list POST /complaints accepts.
  // Mock mode: the browser-only Operations complaint master, as before.
  const serverTypes = useMemo(
    () =>
      apiEnabled
        ? (meta?.types ??
          (meta
            ? Object.entries(meta.categories).flatMap(([category, types]) => types.map((type) => ({ category, type, department: '' })))
            : []))
        : null,
    [meta],
  )
  const issueOptions = useMemo(() => {
    const act = serverTypes ? serverTypes.map((t) => `${t.category} / ${t.type}`) : master.filter((c) => c.active).map(issueKey)
    return f.issue && !act.includes(f.issue) ? [f.issue, ...act] : act
  }, [master, f.issue, serverTypes])
  const atm = atmById(f.atmId)
  const facts = f.atmId ? factsFor(f.atmId) : null
  const [category, subcategory] = f.issue ? f.issue.split(' / ') : ['', '']
  const cat = category ? master.find((c) => c.category === category && c.subcategory === subcategory) : undefined
  const typeRow = serverTypes?.find((t) => t.category === category && t.type === subcategory) as
    { priority?: Priority; flmRequired?: boolean } | undefined
  // Site: mapped automatically from the ATM ID (the separate Site Master mapping search is gone — UAT 15.12.2026).
  const site = f.atmId ? (sites.find((s) => s.atmId === f.atmId) ?? siteByAtm(f.atmId)) : undefined
  // FR mobile / e-mail, project, RH / SSM / RM and engineer: the server's site context (franchise mapping, Site Master,
  // employee database). Mock mode: the demo ATM record.
  const ctxRes = useApi(
    () => (apiEnabled && site ? get<SiteContext>(`/complaints/site-context/${encodeURIComponent(site.atmId)}`) : Promise.resolve(null)),
    [site?.atmId],
    { live: false },
  )
  const ctx = ctxRes.data && site && ctxRes.data.atmId === site.atmId ? ctxRes.data : null
  // Priority "as per issue": the Complaint Type Master row (server) / the Complaint Master default (mock).
  const priority: Priority | '' = !f.issue ? '' : ((apiEnabled ? typeRow?.priority : cat?.defaultPriority) ?? 'Medium')
  const subjectSite = site?.siteId ?? atm?.siteId ?? ''
  const subject = f.atmId && subcategory && f.receivedDate ? complaintSubject(subjectSite, f.atmId, subcategory, f.receivedDate) : ''
  const assignees = hierarchy.employees.filter(
    (e) => e.status === 'Active' && ['Operations', 'Administration', 'Management'].includes(e.department),
  )
  const assignee = assignees.find((e) => e.id === f.assigneeId)
  // With a server the resolution SLA is the server's (Setup › SLA rules, Complaint Resolution; built-in defaults
  // otherwise) — the same hours POST /complaints stores. Mock mode: the category's SLA, then the built-in default.
  const slaH = priority ? (apiEnabled && meta ? meta.slaHours[priority] : (cat?.sla[priority] ?? SLA_HOURS[priority])) : 0
  // Escalation roles: the server's matrix with a server, the current app's matrix in mock mode.
  const chain = f.department ? (apiEnabled && meta ? chainFor(meta, f.department) : escalationChain(f.department, atm)) : []
  const receivedIso = f.receivedDate ? (f.receivedDate === today() ? new Date(nowMs()).toISOString() : ist(f.receivedDate, '10:00')) : ''
  const dueMs = priority && receivedIso ? Date.parse(receivedIso) + slaH * 3_600_000 : null
  const pickAtm = (v: string) => setF((s) => ({ ...s, atmId: v }))
  const frMobile = apiEnabled ? ctx?.frMobile : facts?.mock ? facts.mobile : undefined
  const frEmail = apiEnabled ? ctx?.frEmail : facts?.mock ? facts.email : undefined
  const rh = apiEnabled ? contactText(ctx?.contacts.rh) : undefined
  const ssm = apiEnabled ? contactText(ctx?.contacts.ssm) : facts?.mock ? facts.ssm : undefined
  const rm = apiEnabled ? contactText(ctx?.contacts.rm) : facts?.mock ? facts.rm : undefined
  const engineer = apiEnabled ? (contactText(ctx?.contacts.engineer) ?? facts?.engineer) : facts?.engineer
  // client UAT 16.12.2026: complaint history of the selected ATM, with Re-Open on closed complaints (POST /complaints/:id/reopen)
  const histRes = useApi(() => (apiEnabled && site ? complaintAsset(site.atmId) : Promise.resolve(null)), [site?.atmId], { live: false })
  const atmHistory = ((histRes.data as { complaints?: ApiComplaint[] } | null)?.complaints ?? []).filter(
    (c) => !site || c.atmId === site.atmId,
  )
  const closedHistory = atmHistory.filter((c) => c.status === 'Closed')
  const notMapped = (what: string) => (site ? (apiEnabled && ctxRes.loading ? 'Loading…' : `Not mapped (${what})`) : undefined)

  const errors: Partial<Record<keyof FormState, string>> = {}
  if (!f.reportingAuthority) errors.reportingAuthority = 'Select the reporting authority'
  if (!atm || !resolveSite(f.atmId) || !site) errors.atmId = 'Select an ATM ID from the Site Master'
  if (!f.receivedDate) errors.receivedDate = 'Enter the receiving date'
  else if (f.receivedDate > today()) errors.receivedDate = 'Receiving date cannot be in the future'
  if (!f.issue) errors.issue = 'Select the issue category'
  if (!f.flm) errors.flm = 'Select the FLM status'
  if (f.details.trim().length < 15) errors.details = 'Describe the issue (at least 15 characters)'
  if (!f.forwardedOn) errors.forwardedOn = 'Enter the forwarding date'
  else if (f.receivedDate && f.forwardedOn < f.receivedDate) errors.forwardedOn = 'Cannot be before the receiving date'
  if (!f.department) errors.department = 'Select the concerned department'
  if (!assignee) errors.assigneeId = 'Assign a CRM / Field employee'
  if (f.reminderDate && f.receivedDate && f.reminderDate < f.receivedDate)
    errors.reminderDate = 'Reminder cannot be before the receiving date'
  if (f.status === 'Close') {
    if (!canClose) errors.status = 'Only an authorized user (Complaint › Close permission) can close a complaint'
    if (!f.redressalDate) errors.redressalDate = 'Required to close the complaint'
    if (!f.outcomeRemark.trim()) errors.outcomeRemark = 'Required to close the complaint'
  }
  const e = (k: keyof FormState) => (tried ? errors[k] : undefined)

  const saveDraft = () => {
    const at = nowMs()
    lastSaved.current = JSON.stringify(f)
    draftStore.set({ ...f, savedAt: at })
    setSavedAt(at)
    toast.info('Draft saved', 'Drafts are not included in complaint totals.')
  }

  const submit = async () => {
    if (!guardAct('Complaints', 'Create', 'create complaints')) return
    if (f.status === 'Close' && !guardAct('Complaints', 'Close', 'close complaints')) return
    setTried(true)
    const n = Object.keys(errors).length
    if (n) {
      toast.error(`${n} field${n > 1 ? 's need' : ' needs'} attention`)
      setTimeout(
        () => document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        30,
      )
      return
    }
    const id = nextComplaintId()
    const nowIso = new Date(nowMs()).toISOString()
    const pr = priority as Priority
    const dept = f.department as Department
    const closed = f.status === 'Close'
    const taskId = f.linkTask && f.reminderDate ? nextTaskId(recStore.get().flatMap((r) => (r.taskId ? [r.taskId] : []))) : null
    const lastAction = f.remark.trim() || 'Complaint registered'
    if (apiEnabled) {
      // Backend: register (Site Master validated, SLA + routing server-side) → assign → optional closure.
      if (submitting) return
      setSubmitting(true)
      let created: Complaint
      try {
        created = await createComplaintAsync({
          atmId: site!.atmId,
          category,
          subcategory,
          // priority (as per issue) and the e-mail subject are set by the server from the Complaint Type Master / ATM
          details: f.details.trim(),
          reportingAuthority: f.reportingAuthority || undefined,
          flm: f.flm || undefined,
          submit: true, // logged by the CRM Executive → submitted now: level-1 e-mail, no Admin approval
          department: dept,
          receivedAt: receivedIso,
          files: f.attachments.flatMap((a) => (a.file instanceof File ? [a.file] : [])),
        })
      } catch {
        setSubmitting(false) // the API helper already showed the error
        return
      }
      let followUpFailed = false
      try {
        await assignComplaintAsync(created, assignee!.name, f.remark.trim() || undefined)
        if (f.remark.trim()) await addComplaintUpdateAsync(created.id, { kind: 'Note', text: f.remark.trim() })
        if (closed) {
          // Resolved → CRM verify → Closed: the person who resolves cannot also close (maker-checker), so a complaint
          // resolved at registration waits for CRM verification instead of closing here
          await resolveComplaintAsync(created.id, { outcome: 'Resolved', note: f.outcomeRemark.trim() || 'Resolved at registration' })
        }
      } catch {
        followUpFailed = true // already toasted; the complaint itself is registered, continue to it
      }
      saveLink(
        created.id,
        {
          siteId: site!.siteId,
          frId: site!.frId,
          fundingModel: fundingOf(site!.siteType),
          categoryCode: cat?.code,
          slaHours: slaH,
          team: f.team,
          assigneeId: assignee!.id,
          evidence: f.attachments.map((a) => ({ name: a.name, size: a.size, kind: evidenceKind(a.name) ?? 'PDF' })),
        },
        `Registered on the server · assigned to ${assignee!.name}`,
      )
      setSubmitting(false)
      draftStore.set(null)
      setLastOpened(created.id)
      if (followUpFailed) toast.warning(`${created.id} registered`, 'Some follow-up steps failed. Finish them on the complaint.')
      else toast.success(`${created.id} registered`, `Assigned to ${assignee!.name}`)
      nav(withReport(`${BASE}/${encodeURIComponent(created.id)}`, isReport))
      return
    }
    const c: Complaint = {
      id,
      receivedAt: receivedIso,
      reportingAuthority: f.reportingAuthority,
      channel: channelFor(f.reportingAuthority),
      atmId: f.atmId,
      component: DEFAULT_COMPONENT[subcategory] ?? '',
      category,
      subcategory,
      priority: pr,
      title: subject,
      details: `${f.details.trim()}${f.flm ? ` (FLM: ${f.flm})` : ''}`,
      attachments: f.attachments.map((a) => a.name),
      forwardedOn: f.forwardedOn,
      department: dept,
      docket: f.docket.trim() || 'NA',
      owner: assignee!.name,
      status: closed ? 'Closed' : 'Open',
      subStatus: closed ? 'Resolved' : 'Assigned',
      respondedAt: nowIso,
      reminderDate: f.reminderDate || undefined,
      lastAction,
      remark: f.remark.trim(),
      proposedFix: '',
      outcome: closed ? 'Resolved' : 'Pending',
      outcomeRemark: f.outcomeRemark.trim(),
      redressalDate: f.redressalDate || undefined,
      frSignOff: closed,
      hdValidation: closed,
      evidence: closed,
      closedAt: closed ? (f.redressalDate === today() ? nowIso : ist(f.redressalDate, '18:00')) : undefined,
      escalationLevel: 1,
      escalations: [],
      impact: 'None',
      downtimeH: closed ? 0 : undefined,
      tasks: taskId
        ? [
            {
              id: taskId,
              title: `Follow up on ${f.docket && f.docket !== 'NA' ? `docket ${f.docket}` : id}`,
              owner: CURRENT_USER,
              due: ist(f.reminderDate, '10:00'),
              dependency: dept,
            },
          ]
        : [],
      emails: [],
      visits: [],
      vendors: [],
      spares: [],
      audit: [
        {
          at: nowIso,
          title: 'Complaint registered',
          meta: `${CURRENT_USER} · ${channelFor(f.reportingAuthority)} · ${atm!.complainant} · Owner auto-assigned`,
        },
        { at: nowIso, title: 'Routing applied', meta: `System · ${dept} escalation matrix · L1 ${escalationChain(dept, atm)[0]?.person}` },
        { at: nowIso, title: 'Site Master mapped', meta: `System · ${site!.siteId} · ATM ${site!.atmId} · ${fundingOf(site!.siteType)}` },
        {
          at: nowIso,
          title: `Assigned to ${assignee!.name}`,
          meta: `${CURRENT_USER} · ${f.team} team · ${assignee!.designation} · Category SLA ${slaH}h${cat ? ` (${cat.code})` : ''}`,
        },
        ...(f.attachments.length
          ? [{ at: nowIso, title: 'Evidence attached', meta: f.attachments.map((a) => `${evidenceKind(a.name)}: ${a.name}`).join(' · ') }]
          : []),
        ...(taskId
          ? [
              {
                at: nowIso,
                title: 'Follow-up task linked',
                meta: `${CURRENT_USER} · ${taskId} · Due ${fmtDate(ist(f.reminderDate, '10:00'))}`,
              },
            ]
          : []),
        ...(closed ? [{ at: nowIso, title: 'Complaint closed at registration', meta: `${CURRENT_USER} · ${f.outcomeRemark.trim()}` }] : []),
      ],
      ai: closed
        ? undefined
        : { ...aiDefault({ category, subcategory, priority: pr }, pr === 'Critical' ? 70 : pr === 'High' ? 55 : 35), updated: nowIso },
    }
    complaintStore.set((xs) => [c, ...xs])
    // Complaint Master record drives Task Management + Email (template COMPLAINT_ASSIGN, hierarchy recipients).
    const fr = getFranchise(site!.frId)
    const wfTask = closed
      ? undefined
      : emitWorkflow({
          module: 'Complaint',
          event: 'Assign',
          refId: id,
          vars: {
            Site_ID: site!.siteId,
            ATM_ID: site!.atmId,
            Franchise_Name: fr?.name ?? site!.frId,
            Current_Status: 'Assigned',
            Pending_Action: `Resolve complaint – ${c.title}`,
          },
          nextAction: {
            title: `Resolve complaint ${id} · ${category} / ${subcategory}`,
            ownerId: assignee!.id,
            dueHours: slaH,
            priority: pr,
          },
        })
    saveLink(
      id,
      {
        siteId: site!.siteId,
        frId: site!.frId,
        fundingModel: fundingOf(site!.siteType),
        categoryCode: cat?.code,
        slaHours: slaH,
        team: f.team,
        assigneeId: assignee!.id,
        evidence: f.attachments.map((a) => ({ name: a.name, size: a.size, kind: evidenceKind(a.name) ?? 'PDF' })),
        taskId: wfTask?.id,
        ...(closed ? { closedBy: CURRENT_USER, closedAt: nowIso, closureNote: f.outcomeRemark.trim() } : {}),
      },
      closed
        ? 'Registered and closed at registration by authorized user'
        : `Registered · assigned to ${assignee!.name} · task ${wfTask?.id ?? '—'} due in ${slaH}h`,
    )
    logAudit(
      'Complaint',
      id,
      closed ? 'Complaint registered & closed' : 'Complaint registered & assigned',
      `${site!.siteId} · ${assignee!.name}`,
    )
    draftStore.set(null)
    setLastOpened(id)
    toast.success(
      closed ? `${id} created and closed` : `${id} created`,
      closed ? undefined : `Task ${wfTask?.id ?? ''} assigned to ${assignee!.name}`,
    )
    nav(withReport(`${BASE}/${encodeURIComponent(id)}`, isReport))
  }

  /** Assignment, remark and optional resolution after the complaint is registered on the server (unchanged steps). */
  const afterRegister = async (created: Complaint) => {
    const dept = f.department as Department
    let followUpFailed = false
    try {
      await assignComplaintAsync(created, assignee!.name, f.remark.trim() || undefined)
      if (f.remark.trim()) await addComplaintUpdateAsync(created.id, { kind: 'Note', text: f.remark.trim() })
      if (f.status === 'Close')
        await resolveComplaintAsync(created.id, { outcome: 'Resolved', note: f.outcomeRemark.trim() || 'Resolved at registration' })
    } catch {
      followUpFailed = true // already toasted; the complaint itself is registered
    }
    saveLink(
      created.id,
      {
        siteId: site!.siteId,
        frId: site!.frId,
        fundingModel: fundingOf(site!.siteType),
        categoryCode: cat?.code,
        slaHours: slaH,
        team: f.team,
        assigneeId: assignee!.id,
        evidence: f.attachments.map((a) => ({ name: a.name, size: a.size, kind: evidenceKind(a.name) ?? 'PDF' })),
      },
      `Registered on the server · ${dept} · assigned to ${assignee!.name}`,
    )
    return followUpFailed
  }

  /** Save → View: validates, stores the draft (server draft once; local draft in mock mode) and opens the read-only review. */
  const saveAndView = async () => {
    if (!guardAct('Complaints', 'Create', 'create complaints')) return
    if (f.status === 'Close' && !guardAct('Complaints', 'Close', 'close complaints')) return
    setTried(true)
    const n = Object.keys(errors).length
    if (n) {
      toast.error(`${n} field${n > 1 ? 's need' : ' needs'} attention`)
      setTimeout(
        () => document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }),
        30,
      )
      return
    }
    if (!apiEnabled) {
      saveDraft()
      setMode('view')
      window.scrollTo?.({ top: 0 })
      return
    }
    if (!serverDraft) {
      if (submitting) return
      setSubmitting(true)
      try {
        const created = await createComplaintAsync({
          atmId: site!.atmId,
          category,
          subcategory,
          details: f.details.trim(),
          reportingAuthority: f.reportingAuthority || undefined,
          flm: f.flm || undefined,
          draft: true, // stored, not submitted: no level-1 e-mail until Submit
          department: f.department as Department,
          receivedAt: receivedIso,
          files: f.attachments.flatMap((a) => (a.file instanceof File ? [a.file] : [])),
        })
        setServerDraft({
          id: created.id,
          category,
          subcategory,
          details: f.details.trim(),
          flm: f.flm,
          reportingAuthority: f.reportingAuthority,
          department: f.department,
        })
        toast.success(`Draft ${created.id} saved`, 'Review it, then Submit to send the level-1 e-mail.')
      } catch {
        return // the API helper already showed the error
      } finally {
        setSubmitting(false)
      }
    }
    setMode('view')
    window.scrollTo?.({ top: 0 })
  }

  /** View → Submit: POST /complaints/:id/submit (level-1 e-mail) with any field changed since Save, then the follow-up steps. */
  const submitDraft = async () => {
    if (!apiEnabled) return void submit()
    if (!serverDraft || submitting) return
    setSubmitting(true)
    const d = serverDraft
    const changed = <T,>(now: T, was: T) => (now !== was ? now : undefined)
    let created: Complaint
    try {
      created = await submitComplaintAsync(d.id, {
        ...(category !== d.category || subcategory !== d.subcategory ? { category, subcategory } : {}),
        details: changed(f.details.trim(), d.details),
        flm: (changed<string>(f.flm, d.flm) || undefined) as 'Done' | 'Not Done' | undefined,
        reportingAuthority: changed(f.reportingAuthority, d.reportingAuthority) || undefined,
        department: (changed(f.department, d.department) || undefined) as Department | undefined,
      })
    } catch {
      setSubmitting(false)
      return
    }
    const followUpFailed = await afterRegister(created)
    setSubmitting(false)
    draftStore.set(null)
    setLastOpened(created.id)
    if (followUpFailed)
      toast.warning(`${created.id} submitted`, 'Level-1 e-mail sent. Some follow-up steps failed. Finish them on the complaint.')
    else toast.success(`${created.id} submitted`, `Level-1 e-mail sent · assigned to ${assignee!.name}`)
    nav(withReport(BASE, isReport))
  }

  const sel = (
    id: keyof FormState,
    label: string,
    options: readonly string[],
    value: string,
    onChange: (v: string) => void,
    opts: { required?: boolean; hint?: string; blankLabel?: string } = {},
  ) => (
    <Field label={label} required={opts.required} error={e(id)} hint={e(id) ? undefined : opts.hint} htmlFor={`cc-${id}`}>
      <Select id={`cc-${id}`} value={value} invalid={!!e(id)} onChange={(x: SelectEv) => onChange(x.target.value)}>
        {opts.blankLabel !== undefined ? <option value="">{opts.blankLabel}</option> : null}
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </Select>
    </Field>
  )
  const pending = f.receivedDate ? pendingDays(ist(f.receivedDate)) : null

  const reopenModal = reopenOf ? (
    <ReopenDialog
      c={reopenOf}
      onClose={() => setReopenOf(null)}
      onDone={(n) => {
        setReopenOf(null)
        toast.success(`${n.complaintId} re-opened`, 'Status back to Open (Reopened); the SLA restarts.')
        histRes.reload()
      }}
    />
  ) : null

  if (mode === 'view') {
    const flmText = f.flm || ''
    return (
      <div data-crisp-page className={`mx-auto w-full max-w-[1200px] pb-12 ${CRISP_SCOPE}`}>
        <PageHeader
          title={serverDraft ? `Review ${serverDraft.id}` : 'Review complaint'}
          breadcrumbs={[{ label: 'Complaints', to: withReport(BASE, isReport) }]}
          meta={<Badge>Draft</Badge>}
        />
        <ReviewSummary
          title="Complaint"
          refId={serverDraft?.id}
          busy={submitting}
          canSubmit={allow('Create')}
          onBack={() => setMode('edit')}
          onSubmit={() => void submitDraft()}
          submitLabel="Submit complaint"
          email={{
            status: 'On submit',
            tone: 'info',
            note: (
              <>
                Submit sends the level-1 e-mail (COMPLAINT_SUBMIT, subject <b className="text-ink">{subject || '—'}</b>) to the{' '}
                {f.department || 'concerned'} escalation contact
                {rh || ssm ? ` (cc ${[rh, ssm].filter(Boolean).join(', ')})` : ''}; no Admin approval. The complaint then shows in the
                complaints list with its e-mail log on the record.
              </>
            ),
          }}
          sections={[
            {
              title: 'Reporting and ATM',
              icon: 'atm',
              items: [
                { label: 'Reporting authority', value: f.reportingAuthority },
                { label: 'ATM ID', value: f.atmId },
                { label: 'Site ID', value: facts?.siteId ?? site?.siteId },
                { label: 'Receiving date', value: f.receivedDate },
                { label: 'Complainant / FR name', value: ctx?.frName ?? facts?.franchise },
                { label: 'FR mobile', value: frMobile },
                { label: 'FR email', value: frEmail },
                { label: 'State', value: ctx?.state ?? facts?.state },
              ],
            },
            {
              title: 'Issue',
              icon: 'alertTriangle',
              items: [
                { label: 'Project', value: ctx?.project ?? facts?.project },
                { label: 'Machine type', value: ctx?.machineType ?? facts?.model },
                { label: 'Issue category', value: f.issue },
                { label: 'FLM status', value: flmText },
                { label: 'Priority', value: priority },
                { label: 'Email subject', value: subject },
                { label: 'Issue remark', value: f.details.trim() },
                { label: 'Attachments', value: f.attachments.map((a) => a.name).join(', ') },
              ],
            },
            {
              title: 'Routing and follow-up',
              icon: 'users',
              items: [
                { label: 'Forwarded on', value: f.forwardedOn },
                { label: 'Department', value: f.department },
                { label: 'RH / SSM', value: [rh && `RH: ${rh}`, ssm && `SSM: ${ssm}`].filter(Boolean).join(' · ') },
                { label: 'RM', value: rm },
                { label: 'Engineer', value: engineer },
                { label: 'Docket', value: f.docket },
                { label: 'Resolution SLA', value: priority ? `${priority} · ${slaH} h` : '' },
                { label: 'Assigned to', value: assignee ? `${assignee.name} (${f.team})` : '' },
                { label: 'Reminder date', value: f.reminderDate },
                { label: 'Remark', value: f.remark.trim() },
              ],
            },
            {
              title: 'Closure',
              icon: 'checkCircle',
              items: [
                { label: 'Complaint status', value: f.status },
                { label: 'Closure date', value: f.redressalDate },
                { label: 'Outcome remark', value: f.outcomeRemark.trim() },
              ],
            },
          ]}
        />
        {reopenModal}
      </div>
    )
  }

  return (
    <div data-crisp-page className={`mx-auto w-full max-w-[1200px] ${CRISP_SCOPE}`}>
      {reopenModal}
      <PageHeader
        title="Log complaint"
        breadcrumbs={[{ label: 'Complaints', to: withReport(BASE, isReport) }]}
        meta={<Badge>{serverDraft ? `Draft ${serverDraft.id}` : 'New · draft'}</Badge>}
      />
      <ReviewSteps at="Save" />
      {serverDraft ? (
        <Alert tone="info" className="mb-3">
          Draft <b>{serverDraft.id}</b> is saved (not yet submitted, no e-mail sent). ATM, receiving date and attachments are fixed; other
          changes go with Submit. You can also submit it later from its record (CRM check).
        </Alert>
      ) : null}
      <p className="mb-3 text-body text-muted">
        Register a complaint and route it to the responsible team. Fields marked * are required. Master data fills linked site information;
        calculated fields are read-only; closure details can be added after resolution.
      </p>
      {!allow('Create') ? (
        <Alert tone="warning" className="mb-3">
          Your role cannot create complaints.
        </Alert>
      ) : null}

      <form
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault()
          void saveAndView()
        }}
      >
        <Section
          num="01"
          title="Reporting and ATM selection"
          sub="Select the ATM ID; the site, franchise and its contacts come from the Site Master and the franchise mapping."
        >
          {sel(
            'reportingAuthority',
            'Reporting authority',
            REPORTING_AUTHORITIES,
            f.reportingAuthority,
            (v) => set('reportingAuthority', v),
            {
              required: true,
              blankLabel: 'Select',
              hint: `Receiving source: ${channelFor(f.reportingAuthority || 'CRM Executive (by CRM)')}`,
            },
          )}
          {serverDraft ? (
            <ReadOnly label="ATM ID" required kind={null} value={f.atmId} hint={`Saved in draft ${serverDraft.id}`} />
          ) : (
            <AtmPicker value={f.atmId} onChange={pickAtm} error={e('atmId')} />
          )}
          <Field
            label="Complaint receiving date"
            required
            error={e('receivedDate')}
            hint={e('receivedDate') ? undefined : 'Date received from the app or by the CRM'}
            htmlFor="cc-received"
          >
            <Input
              id="cc-received"
              type="date"
              max={today()}
              disabled={!!serverDraft}
              value={f.receivedDate}
              invalid={!!e('receivedDate')}
              onChange={(x: InputEv) => set('receivedDate', x.target.value)}
            />
          </Field>
          <ReadOnly label="Complainant / FR name" value={ctx?.frName ?? facts?.franchise} />
          <ReadOnly
            label="FR mobile"
            value={frMobile ?? notMapped('franchise mobile')}
            hint={site ? 'From the franchise mapping of the ATM' : undefined}
          />
          <ReadOnly label="State" required value={ctx?.state ?? facts?.state} />
          <ReadOnly
            label="FR email"
            value={frEmail ?? notMapped('franchise e-mail')}
            hint={site ? 'From the franchise mapping of the ATM' : undefined}
          />
          <ReadOnly label="Site ID" value={facts?.siteId} />
          <ReadOnly label="Receiving source" kind={null} value={channelFor(f.reportingAuthority || 'CRM Executive (by CRM)')} />
        </Section>

        {apiEnabled && site ? (
          <div id="cc-history">
            <AtmComplaintHistory
              atmId={site.atmId}
              rows={atmHistory}
              loading={histRes.loading}
              canReopen={rights.close}
              onReopen={setReopenOf}
              isReport={isReport}
            />
          </div>
        ) : null}

        <Section
          num="02"
          title="Issue and asset context"
          sub="Give enough detail for the help desk and engineer to act without another callback."
        >
          <ReadOnly
            label="Project"
            required
            value={ctx?.project ?? facts?.project}
            hint={site ? 'HPY-BM for a Business Model site, HPY-WLA otherwise' : undefined}
          />
          <ReadOnly label="Machine type" value={ctx?.machineType ?? facts?.model} />
          <Field
            label="Issue category"
            required
            error={e('issue')}
            hint={
              e('issue')
                ? undefined
                : apiEnabled
                  ? 'From the Complaint Type Master (Setup › Complaint Type Master)'
                  : 'From Complaint Master (Operations › Complaint Master)'
            }
            htmlFor="cc-issue"
          >
            <Select
              id="cc-issue"
              value={f.issue}
              invalid={!!e('issue')}
              onChange={(x: SelectEv) => {
                const v = x.target.value
                const [cg, sub] = v.split(' / ')
                const m = master.find((r) => r.category === cg && r.subcategory === sub)
                const row = serverTypes?.find((t) => t.category === cg && t.type === sub)
                setF((s) => ({
                  ...s,
                  issue: v,
                  department:
                    s.department || (row?.department as Department | undefined) || (m?.department ?? (v ? (DEPARTMENT_FOR[cg] ?? '') : '')),
                  team: m?.team ?? s.team,
                  assigneeId: m ? m.defaultAssignee : s.assigneeId,
                }))
              }}
            >
              <option value="">Select</option>
              {issueOptions.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="FLM status"
            required
            error={e('flm')}
            hint={
              e('flm')
                ? undefined
                : typeRow?.flmRequired === false
                  ? 'FLM is not required for this issue type'
                  : 'First Line Maintenance tried with the engineer on the phone'
            }
          >
            <div role="radiogroup" aria-label="FLM status" className="flex h-8 flex-wrap items-center gap-4">
              {(['Done', 'Not Done'] as const).map((o) => (
                <label key={o} className="flex cursor-pointer items-center gap-2 text-body text-ink">
                  <input
                    type="radio"
                    name="cc-flm"
                    checked={f.flm === o}
                    onChange={() => set('flm', o)}
                    className="h-4 w-4 accent-brand-600"
                  />
                  {o}
                </label>
              ))}
            </div>
          </Field>
          <ReadOnly
            label="Priority"
            required
            kind="Auto-filled"
            value={
              priority ? (
                <Badge
                  tone={priority === 'Critical' ? 'danger' : priority === 'High' ? 'warning' : priority === 'Medium' ? 'info' : 'neutral'}
                >
                  {priority}
                </Badge>
              ) : (
                <span className="text-subtle">Select the issue category</span>
              )
            }
            hint="As per the issue (Complaint Type Master)"
          />
          <ReadOnly
            label="Complaint ageing"
            kind="Calculated"
            value={pending == null ? '—' : `${pending} day${pending === 1 ? '' : 's'}`}
            hint="From the receiving date to today"
          />
          <ReadOnly
            label="Email subject"
            required
            kind="Auto-filled"
            className="sm:col-span-2 lg:col-span-3"
            value={
              subject ? (
                <span className="tabular-nums">{subject}</span>
              ) : (
                <span className="text-subtle">Select the ATM ID and the issue category</span>
              )
            }
            hint="Site ID || ATM ID || Issue Category || date — generated"
          />
          <Field label="Issue remark" required error={e('details')} htmlFor="cc-details" className="sm:col-span-2 lg:col-span-3">
            <Textarea
              id="cc-details"
              rows={3}
              value={f.details}
              invalid={!!e('details')}
              placeholder="What happened, since when, what the FR observed, current ATM state"
              onChange={(x: TextEv) => set('details', x.target.value)}
            />
          </Field>
          {serverDraft ? (
            <ReadOnly
              label="Attachments"
              kind={null}
              className="sm:col-span-2 lg:col-span-3"
              value={f.attachments.length ? f.attachments.map((a) => a.name).join(', ') : 'None'}
              hint={`Uploaded with draft ${serverDraft.id}`}
            />
          ) : (
            <Attachments value={f.attachments} onChange={(v) => set('attachments', v)} />
          )}
        </Section>

        <Section
          num="03"
          title="Routing, ownership and escalation"
          sub="Escalation contacts, RM and engineer are selected automatically from the Setup module and the Site Master."
        >
          <Field label="Complaint forwarded to the concerned on" required error={e('forwardedOn')} htmlFor="cc-forwarded">
            <Input
              id="cc-forwarded"
              type="date"
              value={f.forwardedOn}
              invalid={!!e('forwardedOn')}
              onChange={(x: InputEv) => set('forwardedOn', x.target.value)}
            />
          </Field>
          {sel('department', 'Concerned department', DEPARTMENTS, f.department, (v) => set('department', v as Department | ''), {
            required: true,
            blankLabel: 'Select',
          })}
          <ReadOnly
            label="Escalation (RH / SSM)"
            value={
              site ? (
                <span className="flex flex-col py-0.5">
                  <span>RH: {rh ?? <span className="text-subtle">{notMapped('RM reporting manager')}</span>}</span>
                  <span>SSM: {ssm ?? <span className="text-subtle">{notMapped('franchise SSE / SSM details')}</span>}</span>
                </span>
              ) : undefined
            }
            hint={chain.length ? `Matrix: ${chain.map((l) => `L${l.level} ${l.role}`).join(' → ')}` : 'Level-1 e-mail goes out on submit'}
          />
          <ReadOnly label="RM" value={rm ?? notMapped('Site Master › Manager / RM')} />
          <ReadOnly label="Engineer name and number" value={engineer ?? notMapped('Site Master › Engineer mapping')} />
          <Field label="Docket number" hint="Manual after company receipt · NA allowed" htmlFor="cc-docket">
            <Input id="cc-docket" value={f.docket} onChange={(x: InputEv) => set('docket', x.target.value)} />
          </Field>
          {sel('status', 'Complaint status', ['Open', 'Close'], f.status, (v) => set('status', (v || 'Open') as 'Open' | 'Close'), {
            required: true,
            hint: canClose ? 'Available values: Open / Close' : 'Close requires an authorized user',
          })}
          <ReadOnly
            label="Resolution SLA"
            value={priority ? `${priority} priority · ${slaH} hours` : <span className="text-subtle">Select the issue category</span>}
            hint={
              dueMs
                ? `${cat ? `From Complaint Master ${cat.code}` : 'From SLA setup'} · due ${fmtDate(dueMs)}`
                : 'From the Complaint Master category SLA'
            }
          />
          {sel('team', 'Assignment team', ['CRM', 'Field'], f.team, (v) => set('team', (v || 'CRM') as AssignTeam), {
            required: true,
            hint: 'CRM desk or Field team',
          })}
          <Field
            label="Assigned employee"
            required
            error={e('assigneeId')}
            hint={
              e('assigneeId')
                ? undefined
                : assignee
                  ? `Task and email to ${assignee.email} · escalation follows ${assignee.name}'s hierarchy`
                  : 'The default comes from the category'
            }
            htmlFor="cc-assignee"
          >
            <Select
              id="cc-assignee"
              value={f.assigneeId}
              invalid={!!e('assigneeId')}
              onChange={(x: SelectEv) => set('assigneeId', x.target.value)}
            >
              <option value="">Select employee</option>
              {assignees.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.designation}
                </option>
              ))}
            </Select>
          </Field>
          <ReadOnly
            label="Workflow on create"
            kind={null}
            value={
              f.status === 'Close'
                ? 'Submitted · level-1 e-mail · resolved at registration'
                : 'Submitted · level-1 e-mail (COMPLAINT_SUBMIT) + assignment task'
            }
            hint="No Admin approval · Task Management + Email engine"
          />
        </Section>

        <Section
          num="04"
          title="Follow-up and action tracking"
          sub="Reminders link to task management so every follow-up has an owner and due date."
        >
          <Field
            label="Date of reminder"
            error={e('reminderDate')}
            hint={e('reminderDate') ? undefined : 'Follow-up date'}
            htmlFor="cc-reminder"
          >
            <Input
              id="cc-reminder"
              type="date"
              value={f.reminderDate}
              invalid={!!e('reminderDate')}
              onChange={(x: InputEv) => set('reminderDate', x.target.value)}
            />
          </Field>
          <Field
            label="Task-management tracker linkage"
            hint={
              f.linkTask
                ? f.reminderDate
                  ? `Owner: ${apiEnabled ? 'you' : CURRENT_USER} · due ${fmtDate(ist(f.reminderDate))}, 10:00`
                  : 'Set a reminder date to create the task'
                : 'No task will be created'
            }
          >
            <div className="flex min-h-8 items-center">
              <Switch
                checked={f.linkTask}
                onChange={(v: boolean) => set('linkTask', v)}
                label="Create linked follow-up task on submission"
              />
            </div>
          </Field>
          <ReadOnly
            label="Last action status"
            value={f.remark.trim() || 'Complaint registered'}
            hint="Default from Remark · updates with the latest action"
          />
          <Field label="Remark" htmlFor="cc-remark" className="sm:col-span-2 lg:col-span-3">
            <Textarea
              id="cc-remark"
              rows={3}
              value={f.remark}
              placeholder="e.g. HD Team reviewing battery test request"
              onChange={(x: TextEv) => set('remark', x.target.value)}
            />
          </Field>
        </Section>

        <Section num="05" title="Closure and outcome · optional at creation" sub="Leave these blank while the complaint is open.">
          <Field
            label="Complaint closure date"
            required={f.status === 'Close'}
            error={e('redressalDate')}
            hint={e('redressalDate') ? undefined : 'Optional until closure'}
            htmlFor="cc-redressal"
          >
            <Input
              id="cc-redressal"
              type="date"
              max={today()}
              value={f.redressalDate}
              invalid={!!e('redressalDate')}
              onChange={(x: InputEv) => set('redressalDate', x.target.value)}
            />
          </Field>
          <ReadOnly
            label="Status of complaint"
            kind={null}
            value={f.status === 'Close' ? <Badge tone="success">Closed</Badge> : <Badge tone="info">Open</Badge>}
            hint="A closed complaint can be re-opened from its record or from MIS & Reports"
          />
          <Field
            label="Outcome remark"
            required={f.status === 'Close'}
            error={e('outcomeRemark')}
            htmlFor="cc-outcome-remark"
            className="sm:col-span-2"
          >
            <Textarea
              id="cc-outcome-remark"
              rows={3}
              value={f.outcomeRemark}
              invalid={!!e('outcomeRemark')}
              placeholder="Add resolution, tests completed and complainant confirmation"
              onChange={(x: TextEv) => set('outcomeRemark', x.target.value)}
            />
          </Field>
        </Section>

        <div className={FORM_BAR}>
          <Button
            icon="x"
            onClick={() => {
              draftStore.set(null)
              nav(withReport(BASE, isReport))
            }}
            variant="danger-outline"
          >
            Cancel
          </Button>
          <div className="min-w-0 text-right text-caption">
            <div className="font-medium text-success-700">{savedAt ? 'Draft saved automatically' : 'Draft saves automatically'}</div>
            <div className="text-muted">
              {savedAt ? `Last saved at ${clock(savedAt)}` : 'Not saved yet'} · not included in complaint totals
            </div>
          </div>
          {closedHistory.length && rights.close ? (
            // client UAT 16.12.2026: "If need complaint reopen then reopen by from history"
            <Button
              variant="danger-soft"
              icon="refresh"
              onClick={() => document.getElementById('cc-history')?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            >
              Re-Open from history ({closedHistory.length})
            </Button>
          ) : null}
          {!serverDraft ? (
            <Button icon="file" onClick={saveDraft} variant="brand-outline">
              Save draft
            </Button>
          ) : null}
          <Button
            type="submit"
            icon="eye"
            loading={submitting}
            disabled={!allow('Create')}
            title={allow('Create') ? undefined : 'Your role cannot create complaints'}
          >
            Save &amp; View
          </Button>
        </div>
      </form>
    </div>
  )
}

/** client UAT 16.12.2026: the selected ATM's complaints (history) — closed ones can be re-opened here (Verify right, as on the list). */
function AtmComplaintHistory({
  atmId,
  rows,
  loading,
  canReopen,
  onReopen,
  isReport,
}: {
  atmId: string
  rows: ApiComplaint[]
  loading: boolean
  canReopen: boolean
  onReopen: (c: ApiComplaint) => void
  isReport: boolean
}) {
  const closed = rows.filter((c) => c.status === 'Closed').length
  return (
    <Card className="mb-4">
      <CardHeader
        title={`Complaint history · ATM ${atmId}`}
        icon="history"
        action={
          <span className="text-caption text-muted">
            {rows.length} complaint{rows.length === 1 ? '' : 's'} · {closed} closed
          </span>
        }
      />
      {loading && !rows.length ? (
        <p className="px-4 py-3 text-label text-muted">Loading history…</p>
      ) : !rows.length ? (
        <p className="px-4 py-3 text-label text-muted">No earlier complaints for this ATM.</p>
      ) : (
        <div className="max-h-64 overflow-auto">
          <Table dense>
            <thead className="sticky top-0">
              <tr>
                <th>Complaint</th>
                <th>Received</th>
                <th>Issue</th>
                <th>Status</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, 20).map((c) => (
                <tr key={c.complaintId}>
                  <td className="tabular-nums">
                    <Link
                      className="font-medium text-brand-700 hover:underline"
                      to={withReport(`${BASE}/${encodeURIComponent(c.complaintId)}`, isReport)}
                    >
                      {c.complaintId}
                    </Link>
                  </td>
                  <td className="whitespace-nowrap tabular-nums text-ink-soft">{fmtDateTime(c.receivedAt)}</td>
                  <td>
                    {c.category} / {c.subcategory}
                  </td>
                  <td>
                    <StatusBadge value={c.status} map={STATUS_TONE} label={c.draft ? 'Draft' : c.status} />
                  </td>
                  <td className="text-right">
                    {c.status === 'Closed' && canReopen ? (
                      <Button size="sm" variant="danger-soft" icon="refresh" onClick={() => onReopen(c)}>
                        Re-Open
                      </Button>
                    ) : (
                      <span className="text-subtle">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </Card>
  )
}
