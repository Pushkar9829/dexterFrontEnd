// Log a complaint (/operations/complaints/new).
// Current app: pages/complaints/CreateComplaint.tsx. Same fields, checks, draft autosave and submit flow: with a server
// it registers (POST /complaints, Site Master validated, SLA and routing on the server), assigns, adds the remark and
// optionally resolves + closes; without one it writes the local complaint store and the workflow task / email.
// With a server, site facts come from the Site Master only; the current app's per-state demo contacts (complainant,
// FR mobile / email, SSM, RM, model / serial) are not shown as if they were real.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { guardAct, useCanIn } from '@/lib/guard'
import { allSites, franchiseNameOf, resolveSite } from '~/lib/siteRef'
import { useReportMode } from '@/hooks/useReportMode'
import {
  ATM_MASTER,
  COMPONENTS,
  CURRENT_USER,
  DEFAULT_COMPONENT,
  DEPARTMENTS,
  DEPARTMENT_FOR,
  PRIORITIES,
  REPORTING_AUTHORITIES,
  SLA_HOURS,
  aiDefault,
  atmById,
  channelFor,
  complaintStore,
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
import { evidenceKind, issueKey, opsCan, saveLink, useComplaintMaster, usePermState, type AssignTeam } from '@/pages/operations/intel/opsData'
import { addComplaintUpdateAsync, apiEnabled, assignComplaintAsync, createComplaintAsync, resolveComplaintAsync } from '@/data/complaintsApi'
import { Alert, Badge, Button, Card, CardHeader, Field, Input, PageHeader, Select, Switch, Textarea } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { BASE, chainFor, useComplaintMeta } from '../lib'
import { withReport } from './dash-ui'

type InputEv = React.ChangeEvent<HTMLInputElement>
type SelectEv = React.ChangeEvent<HTMLSelectElement>
type TextEv = React.ChangeEvent<HTMLTextAreaElement>
type Att = { name: string; size: number; file?: File } // file kept in memory for the API upload
type FormState = {
  reportingAuthority: string
  atmId: string
  receivedDate: string
  issue: string // "Category / Subcategory"
  component: string
  priority: Priority | ''
  title: string
  details: string
  attachments: Att[]
  forwardedOn: string
  department: Department | ''
  docket: string
  status: 'Open' | 'Close'
  reminderDate: string
  linkTask: boolean
  remark: string
  redressalDate: string
  outcomeDate: string
  outcomeRemark: string
  siteId: string // Site Master reference
  team: AssignTeam
  assigneeId: string // hierarchy employee (CRM / Field)
}

const MAX_MB = 5
const MAX_VIDEO_MB = 25
const today = () => istDay(nowMs())
const tomorrow = () => istDay(nowMs() + 86_400_000)
const blank = (): FormState => ({
  reportingAuthority: REPORTING_AUTHORITIES[0],
  atmId: '',
  receivedDate: today(),
  issue: '',
  component: '',
  priority: '',
  title: '',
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
  outcomeDate: '',
  outcomeRemark: '',
  siteId: '',
  team: 'CRM',
  assigneeId: '',
})
const clock = (ms: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(ms)
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`)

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
      project: site.projectId || undefined,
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
    project: `${atm.project} · ${atm.projectId}`,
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
  return <span className="ml-auto pl-2 text-[10px] font-medium tracking-wide text-brand-700 uppercase">{kind}</span>
}

/** Read-only value (filled from master data or calculated). */
function ReadOnly({ label, value, hint, kind = 'Auto-filled', required, className = '' }: { label: string; value: ReactNode; hint?: string; kind?: 'Auto-filled' | 'Calculated' | null; required?: boolean; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center text-xs font-medium text-ink">
        {label}
        {required ? <span className="text-danger-600">&nbsp;*</span> : null}
        {kind ? <Tag kind={kind} /> : null}
      </div>
      <div aria-readonly="true" aria-label={label} className={`flex min-h-8 items-center rounded-md border px-2.5 py-1 text-[13px] text-ink-soft ${kind ? 'border-line bg-sunken' : 'border-line bg-paper'}`}>
        {value || <span className="text-subtle">Select an ATM ID</span>}
      </div>
      {hint ? <p className="mt-1 text-[11px] text-muted">{hint}</p> : null}
    </div>
  )
}

function Section({ num, title, sub, children, cols = 3 }: { num: string; title: string; sub: string; children: ReactNode; cols?: 2 | 3 }) {
  return (
    <Card className="mb-4">
      <CardHeader title={`${num} · ${title}`} description={sub} />
      <div className={`grid gap-x-4 gap-y-3 p-4 sm:grid-cols-2 ${cols === 3 ? 'lg:grid-cols-3' : ''}`}>{children}</div>
    </Card>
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
    .filter((x) => !s || x.atmId.toLowerCase().includes(s) || x.siteId.toLowerCase().includes(s) || x.location.toLowerCase().includes(s) || x.district.toLowerCase().includes(s))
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
            <button type="button" aria-label="Clear ATM" onClick={() => onChange('')} className="absolute top-1/2 right-2 -translate-y-1/2 text-subtle hover:text-danger-700">
              <Icon name="x" size={14} />
            </button>
          ) : null}
        </div>
      </Field>
      {open ? (
        <ul id="atm-list" role="listbox" className="absolute top-[58px] right-0 left-0 z-30 max-h-64 overflow-y-auto rounded-lg border border-line bg-paper p-1 shadow-lg">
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

/** Site Master mapping: Site ID / ATM ID, franchise and funding model come from the central Site Master. */
function SitePicker({ value, onChange, suggested, error }: { value: string; onChange: (v: string) => void; suggested?: string; error?: string }) {
  const { sites } = useSites()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDoc = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [])
  const sel = sites.find((s) => s.siteId === value)
  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return sites.filter((x) => !s || x.atmId.toLowerCase().includes(s) || x.siteId.toLowerCase().includes(s) || x.location.toLowerCase().includes(s) || x.district.toLowerCase().includes(s)).slice(0, 8)
  }, [q, sites])
  const hint = suggested && suggested === value ? 'Auto-mapped from the Site Master by ATM ID' : 'Site ID / ATM ID, franchise and funding model come from the Site Master (§13.2)'
  return (
    <div ref={ref} className="relative sm:col-span-2 lg:col-span-3">
      <Field label="Site Master mapping" required error={error} hint={error ? undefined : hint} htmlFor="siteMaster">
        {sel ? (
          <div className={`flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-sunken px-2.5 py-1 text-[12.5px] ${error ? 'border-danger-600' : 'border-line'}`}>
            <span className="font-semibold text-ink">{sel.siteId}</span>
            <span>ATM {sel.atmId}</span>
            <span>
              {sel.location}, {sel.district}
            </span>
            <span>FR {getFranchise(sel.frId)?.name ?? sel.frId}</span>
            <Badge tone="brand">{fundingOf(sel.siteType)}</Badge>
            <Badge tone={sel.operational ? 'success' : 'warning'}>{sel.operational ? 'Operational' : 'Not operational'}</Badge>
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => onChange('')}>
              Change
            </Button>
          </div>
        ) : (
          <Input
            id="siteMaster"
            role="combobox"
            aria-expanded={open}
            aria-controls="site-list"
            autoComplete="off"
            invalid={!!error}
            value={q}
            placeholder="Search the Site Master by ATM ID, Site ID or location"
            onFocus={() => setOpen(true)}
            onChange={(e: InputEv) => {
              setQ(e.target.value)
              setOpen(true)
            }}
          />
        )}
      </Field>
      {open && !sel ? (
        <ul id="site-list" role="listbox" className="absolute top-[58px] right-0 left-0 z-30 max-h-64 overflow-y-auto rounded-lg border border-line bg-paper p-1 shadow-lg">
          {list.length === 0 ? <li className="px-3 py-2 text-xs text-muted">No matching site in the Site Master</li> : null}
          {list.map((x) => (
            <li key={x.siteId} role="option" aria-selected={false}>
              <button
                type="button"
                onClick={() => {
                  onChange(x.siteId)
                  setOpen(false)
                  setQ('')
                }}
                className="flex w-full rounded px-3 py-1.5 text-left text-xs text-ink hover:bg-sunken"
              >
                {x.siteId} · ATM {x.atmId} · {x.location}, {x.district} · {fundingOf(x.siteType)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function Attachments({ value, onChange }: { value: Att[]; onChange: (v: Att[]) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const [err, setErr] = useState('')
  const take = (files: FileList | null) => {
    if (!files) return
    const ok: Att[] = []
    const bad: string[] = []
    Array.from(files).forEach((f) => {
      const kind = evidenceKind(f.name)
      const limit = kind === 'Video' ? MAX_VIDEO_MB : MAX_MB
      if (!kind) bad.push(`${f.name} (type)`)
      else if (f.size > limit * 1024 * 1024) bad.push(`${f.name} (over ${limit} MB)`)
      else ok.push({ name: f.name, size: f.size, file: f })
    })
    setErr(bad.length ? `Not attached: ${bad.join(', ')}. Use a photo (JPG, PNG, WEBP) or PDF up to ${MAX_MB} MB, or a video (MP4, MOV, WEBM) up to ${MAX_VIDEO_MB} MB.` : '')
    if (ok.length) onChange([...value, ...ok.filter((o) => !value.some((v) => v.name === o.name))])
  }
  return (
    <div className="sm:col-span-2 lg:col-span-3">
      <div
        role="button"
        aria-label="Attachments"
        tabIndex={0}
        onClick={() => ref.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && ref.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          take(e.dataTransfer.files)
        }}
        className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-line-strong bg-sunken/60 px-3 py-3 hover:border-brand-500"
      >
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-brand-50 text-brand-700">
          <Icon name="file" size={16} />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-medium text-brand-700">Click to upload or drag a file · add issue evidence (photo / video / PDF)</div>
          <div className="text-[11px] text-muted">
            Photo or PDF up to {MAX_MB} MB · video up to {MAX_VIDEO_MB} MB · {value.length ? `${value.length} file${value.length > 1 ? 's' : ''} attached` : 'no files attached'}
          </div>
        </div>
        <input
          ref={ref}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,.mp4,.mov,.webm,.3gp"
          className="hidden"
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {err ? <p className="mt-1 text-[11px] text-danger-700">{err}</p> : null}
      {value.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-2">
          {value.map((f) => (
            <li key={f.name} className="flex items-center gap-2 rounded-md border border-success-600/20 bg-success-50 px-2.5 py-1 text-xs">
              <Icon name="fileText" size={14} className="text-success-700" />
              <span className="max-w-48 truncate">{f.name}</span>
              <span className="text-[10px] font-semibold text-success-700 uppercase">{evidenceKind(f.name)}</span>
              <span className="text-muted">{fmtSize(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(value.filter((x) => x.name !== f.name))} className="text-muted hover:text-danger-700">
                <Icon name="x" size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
    return { ...blank(), ...d, attachments: apiEnabled ? atts.filter((a) => a.file instanceof File) : atts }
  })
  const [savedAt, setSavedAt] = useState<number | null>(initialDraft?.savedAt ?? null)
  const [tried, setTried] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const lastSaved = useRef(JSON.stringify(f))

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
    () => (apiEnabled ? (meta?.types ?? (meta ? Object.entries(meta.categories).flatMap(([category, types]) => types.map((type) => ({ category, type, department: '' }))) : [])) : null),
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
  const site = sites.find((s) => s.siteId === f.siteId)
  const assignees = hierarchy.employees.filter((e) => e.status === 'Active' && ['Operations', 'Administration', 'Management'].includes(e.department))
  const assignee = assignees.find((e) => e.id === f.assigneeId)
  // With a server the resolution SLA is the server's (Setup › SLA rules, Complaint Resolution; built-in defaults
  // otherwise) — the same hours POST /complaints stores. Mock mode: the category's SLA, then the built-in default.
  const slaH = f.priority ? (apiEnabled && meta ? meta.slaHours[f.priority] : (cat?.sla[f.priority] ?? SLA_HOURS[f.priority])) : 0
  // Escalation roles: the server's matrix with a server, the current app's matrix in mock mode.
  const chain = f.department ? (apiEnabled && meta ? chainFor(meta, f.department) : escalationChain(f.department, atm)) : []
  const receivedIso = f.receivedDate ? (f.receivedDate === today() ? new Date(nowMs()).toISOString() : ist(f.receivedDate, '10:00')) : ''
  const dueMs = f.priority && receivedIso ? Date.parse(receivedIso) + slaH * 3_600_000 : null
  const pickAtm = (v: string) =>
    setF((s) => {
      const auto = v ? siteByAtm(v)?.siteId : undefined
      return { ...s, atmId: v, siteId: auto ?? (v ? s.siteId : '') }
    })

  const errors: Partial<Record<keyof FormState, string>> = {}
  if (!f.reportingAuthority) errors.reportingAuthority = 'Select the reporting authority'
  if (!atm || !resolveSite(f.atmId)) errors.atmId = 'Select an ATM ID from the Site Master'
  if (!f.receivedDate) errors.receivedDate = 'Enter the receiving date'
  else if (f.receivedDate > today()) errors.receivedDate = 'Receiving date cannot be in the future'
  if (!f.issue) errors.issue = 'Select the issue category'
  if (!f.component) errors.component = 'Select the component'
  if (!f.priority) errors.priority = 'Select a priority'
  if (!f.title.trim()) errors.title = 'Enter an issue title'
  if (f.details.trim().length < 15) errors.details = 'Describe the issue (at least 15 characters)'
  if (!f.forwardedOn) errors.forwardedOn = 'Enter the forwarding date'
  else if (f.receivedDate && f.forwardedOn < f.receivedDate) errors.forwardedOn = 'Cannot be before the receiving date'
  if (!f.department) errors.department = 'Select the concerned department'
  if (!site) errors.siteId = 'Map the complaint to a Site Master record'
  if (!assignee) errors.assigneeId = 'Assign a CRM / Field employee'
  if (f.reminderDate && f.receivedDate && f.reminderDate < f.receivedDate) errors.reminderDate = 'Reminder cannot be before the receiving date'
  if (f.status === 'Close') {
    if (!canClose) errors.status = 'Only an authorized user (Complaint › Close permission) can close a complaint'
    if (!f.redressalDate) errors.redressalDate = 'Required to close the complaint'
    if (!f.outcomeDate) errors.outcomeDate = 'Required to close the complaint'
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
      setTimeout(() => document.querySelector('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30)
      return
    }
    const id = nextComplaintId()
    const nowIso = new Date(nowMs()).toISOString()
    const pr = f.priority as Priority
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
          priority: pr,
          title: f.title.trim(),
          details: f.details.trim(),
          reportingAuthority: f.reportingAuthority || undefined,
          component: f.component || undefined,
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
      component: f.component,
      category,
      subcategory,
      priority: pr,
      title: f.title.trim(),
      details: f.details.trim(),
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
      outcomeDate: f.outcomeDate || undefined,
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
      tasks: taskId ? [{ id: taskId, title: `Follow up on ${f.docket && f.docket !== 'NA' ? `docket ${f.docket}` : id}`, owner: CURRENT_USER, due: ist(f.reminderDate, '10:00'), dependency: dept }] : [],
      emails: [],
      visits: [],
      vendors: [],
      spares: [],
      audit: [
        { at: nowIso, title: 'Complaint registered', meta: `${CURRENT_USER} · ${channelFor(f.reportingAuthority)} · ${atm!.complainant} · Owner auto-assigned` },
        { at: nowIso, title: 'Routing applied', meta: `System · ${dept} escalation matrix · L1 ${escalationChain(dept, atm)[0]?.person}` },
        { at: nowIso, title: 'Site Master mapped', meta: `${CURRENT_USER} · ${site!.siteId} · ATM ${site!.atmId} · ${fundingOf(site!.siteType)}` },
        { at: nowIso, title: `Assigned to ${assignee!.name}`, meta: `${CURRENT_USER} · ${f.team} team · ${assignee!.designation} · Category SLA ${slaH}h${cat ? ` (${cat.code})` : ''}` },
        ...(f.attachments.length ? [{ at: nowIso, title: 'Evidence attached', meta: f.attachments.map((a) => `${evidenceKind(a.name)}: ${a.name}`).join(' · ') }] : []),
        ...(taskId ? [{ at: nowIso, title: 'Follow-up task linked', meta: `${CURRENT_USER} · ${taskId} · Due ${fmtDate(ist(f.reminderDate, '10:00'))}` }] : []),
        ...(closed ? [{ at: nowIso, title: 'Complaint closed at registration', meta: `${CURRENT_USER} · ${f.outcomeRemark.trim()}` }] : []),
      ],
      ai: closed ? undefined : { ...aiDefault({ category, subcategory, priority: pr }, pr === 'Critical' ? 70 : pr === 'High' ? 55 : 35), updated: nowIso },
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
          vars: { Site_ID: site!.siteId, ATM_ID: site!.atmId, Franchise_Name: fr?.name ?? site!.frId, Current_Status: 'Assigned', Pending_Action: `Resolve complaint – ${c.title}` },
          nextAction: { title: `Resolve complaint ${id} · ${category} / ${subcategory}`, ownerId: assignee!.id, dueHours: slaH, priority: pr },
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
      closed ? 'Registered and closed at registration by authorized user' : `Registered · assigned to ${assignee!.name} · task ${wfTask?.id ?? '—'} due in ${slaH}h`,
    )
    logAudit('Complaint', id, closed ? 'Complaint registered & closed' : 'Complaint registered & assigned', `${site!.siteId} · ${assignee!.name}`)
    draftStore.set(null)
    setLastOpened(id)
    toast.success(closed ? `${id} created and closed` : `${id} created`, closed ? undefined : `Task ${wfTask?.id ?? ''} assigned to ${assignee!.name}`)
    nav(withReport(`${BASE}/${encodeURIComponent(id)}`, isReport))
  }

  const sel = (id: keyof FormState, label: string, options: readonly string[], value: string, onChange: (v: string) => void, opts: { required?: boolean; hint?: string; blankLabel?: string } = {}) => (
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

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <PageHeader title="Log complaint" breadcrumbs={[{ label: 'Complaints', to: withReport(BASE, isReport) }]} meta={<Badge>New · draft</Badge>} />
      <p className="mb-3 text-[13px] text-muted">Register a complaint and route it to the responsible team. Fields marked * are required. Master data fills linked site information; calculated fields are read-only; closure details can be added after resolution.</p>
      {!allow('Create') ? (
        <Alert tone="warning" className="mb-3">
          Your role cannot create complaints.
        </Alert>
      ) : null}

      <form
        noValidate
        onSubmit={(ev) => {
          ev.preventDefault()
          void submit()
        }}
      >
        <Section num="01" title="Reporting and ATM selection" sub="Select one canonical ATM ID; site and franchise come from the Site Master.">
          {sel('reportingAuthority', 'Reporting authority', REPORTING_AUTHORITIES, f.reportingAuthority, (v) => set('reportingAuthority', v), { required: true, blankLabel: 'Select' })}
          <AtmPicker value={f.atmId} onChange={pickAtm} error={e('atmId')} />
          <Field label="Complaint receiving date" required error={e('receivedDate')} hint={e('receivedDate') ? undefined : 'Date received from FR / Field Officer mobile app'} htmlFor="cc-received">
            <Input id="cc-received" type="date" max={today()} value={f.receivedDate} invalid={!!e('receivedDate')} onChange={(x: InputEv) => set('receivedDate', x.target.value)} />
          </Field>
          <ReadOnly label="Site ID" value={facts?.siteId} />
          <ReadOnly label={facts?.mock ? 'Franchise name / name of complainant' : 'Franchise name'} value={facts?.franchise} />
          <ReadOnly label="Receiving source" kind={null} value={channelFor(f.reportingAuthority)} />
          {!apiEnabled ? (
            <>
              <ReadOnly label="Mobile number" value={facts?.mock ? facts.mobile : undefined} />
              <ReadOnly label="FR email" value={facts?.mock ? facts.email : undefined} />
            </>
          ) : null}
          <ReadOnly label="State" required value={facts?.state} />
          <SitePicker value={f.siteId} onChange={(v) => set('siteId', v)} suggested={atm ? siteByAtm(atm.atmId)?.siteId : undefined} error={e('siteId')} />
          {apiEnabled ? <p className="text-[11px] text-muted sm:col-span-2 lg:col-span-3">FR mobile / email, SSM and RM are not held in the Site Master, so they are not shown here.</p> : null}
        </Section>

        <Section num="02" title="Issue and asset context" sub="Give enough detail for the help desk and engineer to act without another callback.">
          <ReadOnly label="Project" required value={facts?.project} />
          <ReadOnly label={apiEnabled ? 'Machine type' : 'Asset / model'} value={facts?.model} />
          {sel('component', 'Component', COMPONENTS, f.component, (v) => set('component', v), { required: true, blankLabel: 'Select' })}
          <Field label="Issue category" required error={e('issue')} hint={e('issue') ? undefined : apiEnabled ? 'From the Complaint Type Master (Setup › Complaint Type Master)' : 'From Complaint Master (Operations › Complaint Master)'} htmlFor="cc-issue">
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
                  component: v ? (DEFAULT_COMPONENT[sub] ?? s.component) : s.component,
                  department: s.department || ((row?.department as Department | undefined) || (m?.department ?? (v ? (DEPARTMENT_FOR[cg] ?? '') : ''))),
                  priority: s.priority || (m?.defaultPriority ?? ''),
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
          {sel('priority', 'Priority', PRIORITIES, f.priority, (v) => set('priority', v as Priority | ''), { required: true, blankLabel: 'Select' })}
          <ReadOnly label="Complaint pending since (days)" kind="Calculated" value={pending == null ? '—' : `${pending} day${pending === 1 ? '' : 's'}`} hint="From the receiving date to today" />
          <Field label="Issue title" required error={e('title')} htmlFor="cc-title" className="sm:col-span-2 lg:col-span-3">
            <Input id="cc-title" maxLength={120} value={f.title} invalid={!!e('title')} placeholder="e.g. Low battery backup at Kothrud ATM" onChange={(x: InputEv) => set('title', x.target.value)} />
          </Field>
          <Field label="Issue details" required error={e('details')} htmlFor="cc-details" className="sm:col-span-2 lg:col-span-3">
            <Textarea id="cc-details" rows={3} value={f.details} invalid={!!e('details')} placeholder="What happened, since when, what the FR observed, current ATM state" onChange={(x: TextEv) => set('details', x.target.value)} />
          </Field>
          <Attachments value={f.attachments} onChange={(v) => set('attachments', v)} />
        </Section>

        <Section num="03" title="Routing, ownership and escalation" sub="Escalation is selected automatically after the department is chosen.">
          <Field label="Complaint forwarded to the concerned on" required error={e('forwardedOn')} htmlFor="cc-forwarded">
            <Input id="cc-forwarded" type="date" value={f.forwardedOn} invalid={!!e('forwardedOn')} onChange={(x: InputEv) => set('forwardedOn', x.target.value)} />
          </Field>
          {sel('department', 'Concerned department', DEPARTMENTS, f.department, (v) => set('department', v as Department | ''), { required: true, blankLabel: 'Select' })}
          <ReadOnly
            label="Escalation"
            value={chain.length ? chain.map((l) => `L${l.level} · ${l.role}`).join(' → ') : <span className="text-subtle">Select a department</span>}
            hint={f.department ? `Auto-selected by the ${f.department} escalation matrix` : undefined}
          />
          {!apiEnabled ? (
            <>
              <ReadOnly label="SSM" value={facts?.mock ? facts.ssm : undefined} />
              <ReadOnly label="RM" value={facts?.mock ? facts.rm : undefined} />
            </>
          ) : (
            <ReadOnly label="Site manager" value={facts && !facts.mock ? (facts.manager ?? 'Not mapped in the Site Master') : undefined} />
          )}
          <ReadOnly label="Engineer name and number" value={facts ? (facts.engineer ?? 'Not mapped in the Site Master') : undefined} />
          <Field label="Docket number" hint="Manual after company receipt · NA allowed" htmlFor="cc-docket">
            <Input id="cc-docket" value={f.docket} onChange={(x: InputEv) => set('docket', x.target.value)} />
          </Field>
          {sel('status', 'Complaint status', ['Open', 'Close'], f.status, (v) => set('status', (v || 'Open') as 'Open' | 'Close'), { required: true, hint: canClose ? 'Available values: Open / Close' : 'Close requires an authorized user' })}
          <ReadOnly
            label="Resolution SLA"
            value={f.priority ? `${f.priority} priority · ${slaH} hours` : <span className="text-subtle">Select a priority</span>}
            hint={dueMs ? `${cat ? `From Complaint Master ${cat.code}` : 'From SLA setup'} · due ${fmtDate(dueMs)}` : 'From the Complaint Master category SLA'}
          />
          {sel('team', 'Assignment team', ['CRM', 'Field'], f.team, (v) => set('team', (v || 'CRM') as AssignTeam), { required: true, hint: 'CRM desk or Field team (§12)' })}
          <Field
            label="Assigned employee"
            required
            error={e('assigneeId')}
            hint={e('assigneeId') ? undefined : assignee ? `Task and email to ${assignee.email} · escalation follows ${assignee.name}'s hierarchy` : 'The default comes from the category'}
            htmlFor="cc-assignee"
          >
            <Select id="cc-assignee" value={f.assigneeId} invalid={!!e('assigneeId')} onChange={(x: SelectEv) => set('assigneeId', x.target.value)}>
              <option value="">Select employee</option>
              {assignees.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.designation}
                </option>
              ))}
            </Select>
          </Field>
          <ReadOnly label="Workflow on create" kind={null} value={f.status === 'Close' ? 'No task (closed at registration)' : 'Task (due = SLA) + COMPLAINT_ASSIGN email'} hint="Task Management + Email engine (§14)" />
        </Section>

        <Section num="04" title="Follow-up and action tracking" sub="Reminders link to task management so every follow-up has an owner and due date.">
          <Field label="Date of reminder" error={e('reminderDate')} hint={e('reminderDate') ? undefined : 'Follow-up date'} htmlFor="cc-reminder">
            <Input id="cc-reminder" type="date" value={f.reminderDate} invalid={!!e('reminderDate')} onChange={(x: InputEv) => set('reminderDate', x.target.value)} />
          </Field>
          <Field
            label="Task-management tracker linkage"
            hint={f.linkTask ? (f.reminderDate ? `Owner: ${apiEnabled ? 'you' : CURRENT_USER} · due ${fmtDate(ist(f.reminderDate))}, 10:00` : 'Set a reminder date to create the task') : 'No task will be created'}
          >
            <div className="flex min-h-8 items-center">
              <Switch checked={f.linkTask} onChange={(v: boolean) => set('linkTask', v)} label="Create linked follow-up task on submission" />
            </div>
          </Field>
          <ReadOnly label="Last action status" value={f.remark.trim() || 'Complaint registered'} hint="Default from Remark · updates with the latest action" />
          <Field label="Remark" htmlFor="cc-remark" className="sm:col-span-2 lg:col-span-3">
            <Textarea id="cc-remark" rows={3} value={f.remark} placeholder="e.g. HD Team reviewing battery test request" onChange={(x: TextEv) => set('remark', x.target.value)} />
          </Field>
        </Section>

        <Section cols={2} num="05" title="Closure and outcome · optional at creation" sub="Leave these blank while the complaint is open.">
          <Field label="Date of redressal of complaint" required={f.status === 'Close'} error={e('redressalDate')} hint={e('redressalDate') ? undefined : 'Optional until closure'} htmlFor="cc-redressal">
            <Input id="cc-redressal" type="date" value={f.redressalDate} invalid={!!e('redressalDate')} onChange={(x: InputEv) => set('redressalDate', x.target.value)} />
          </Field>
          <Field label="Outcome date" required={f.status === 'Close'} error={e('outcomeDate')} hint={e('outcomeDate') ? undefined : 'Date of the outcome'} htmlFor="cc-outcome-date">
            <Input id="cc-outcome-date" type="date" value={f.outcomeDate} invalid={!!e('outcomeDate')} onChange={(x: InputEv) => set('outcomeDate', x.target.value)} />
          </Field>
          <Field label="Outcome remark" required={f.status === 'Close'} error={e('outcomeRemark')} htmlFor="cc-outcome-remark" className="sm:col-span-2">
            <Textarea id="cc-outcome-remark" rows={3} value={f.outcomeRemark} invalid={!!e('outcomeRemark')} placeholder="Add resolution, tests completed and complainant confirmation" onChange={(x: TextEv) => set('outcomeRemark', x.target.value)} />
          </Field>
        </Section>

        <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-paper/95 px-4 py-3 shadow-card backdrop-blur">
          <div className="min-w-0 flex-1 text-[11px]">
            <div className="font-medium text-success-700">{savedAt ? 'Draft saved automatically' : 'Draft saves automatically'}</div>
            <div className="text-muted">{savedAt ? `Last saved at ${clock(savedAt)}` : 'Not saved yet'} · not included in complaint totals</div>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              draftStore.set(null)
              nav(withReport(BASE, isReport))
            }}
          >
            Cancel
          </Button>
          <Button variant="secondary" onClick={saveDraft}>
            Save draft
          </Button>
          <Button type="submit" loading={submitting} disabled={!allow('Create')} title={allow('Create') ? undefined : 'Your role cannot create complaints'}>
            Create complaint
          </Button>
        </div>
      </form>
    </div>
  )
}
