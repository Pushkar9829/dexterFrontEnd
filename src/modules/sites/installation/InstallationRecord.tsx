// Projects › Site installation › new and record (v2 of pages/projects/SiteInstallationForm).
// - /projects/installation/new and /projects/site-readiness/site-number (?site=): Site / LOI search with auto-fetch from
//   the Site Master (§5.2) and "Start site installation" (Project Executive / Admin).
// - /projects/installation/:id: the seven-stage record with CRM review, Admin approval, locking and controlled reopen
//   (§5.3–§6.1). Keyed on the URL id, so switching records never shows the previous one.
// Workflow actions call the same endpoints as the current data layer through ../actions and wait for the server (API mode);
// photo upload / review / delete use the v2 PhotoStrip (./PhotoStrip): awaited, with uploading and error states.
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { usePerms, useRole } from '@/lib/rbac'
import { useMasterOptions } from '@/lib/masters'
import { useReportMode } from '@/lib/useReportMode'
import { useChecklists } from '@/data/workflow'
import { useSites } from '@/data/network'
import { findSite, startProject, suggestSites, useProjects, type SiteMasterRow } from '@/data/projects'
import {
  DOC_FIELDS,
  STAGES,
  canInstall,
  currentStage,
  franchiseContactOf,
  installCompletion,
  isDone,
  isEditable,
  isNA,
  overallStatus,
  installLoader,
  refreshInstall,
  stageState,
  startInstallationAsync,
  useExecutives,
  useInstallAccess,
  useSiteInfo,
  useSiteInstallations,
  validateForSubmission,
  type ChecklistEntry,
  type EntryStage,
  type InstallEngineers,
  type InstallRecord,
  type ItemReview,
  type StageKey,
} from '@/data/siteInstallation'
import type { ChecklistItem } from '@/data/workflow'
import { PhotoStrip } from './PhotoStrip'
import { TisTab } from '../TabTis'
import {
  decideInstall,
  reassignInstall,
  reopenInstall,
  requestInstallCorrection,
  reviewInstallEntry,
  saveActivation,
  saveEntry as saveInstallEntry,
  saveFinalDetails,
  saveFinalRemarks,
  submitInstallForApproval,
} from '../actions'
import { isoDaysFromNow } from '../projects/format'
import { useSiteMasterData } from '../projects/metrics'
import { StatusBadge } from '@/ds/StatusBadge'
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
  Modal,
  PageHeader,
  SearchInput,
  Select,
  Textarea,
} from '@/ds/ui'
import { JsonBlock } from '@/ds/kit'
import { Icon } from '@/ds/icons'
import { useToast } from '@/ds/useToast'
import { Progress, Status, toneOf, withReport } from '../lib'
import { apiEnabled, get } from '@/lib/api'
import { StartInstallation } from '@/modules/franchise/StartInstallation'
import { Panel } from '@/ds/Panel'
import { Facts } from '@/ds/Facts'
import { Stepper } from '@/ds/Stepper'
import { Table } from '@/ds/Table'
import { fmtDayTime, fmtDay, todayIso } from '@/lib/format'

type Ev = { target: { value: string } }
const enc = encodeURIComponent

export default function InstallationRecordPage() {
  const { id } = useParams()
  return id && id !== 'new' ? <InstallationRecord key={id} id={id} /> : <NewInstallation />
}

// ── New site installation (§5.2) ───────────────────────────────────────────
function NewInstallation() {
  useRole()
  const [sp] = useSearchParams()
  const navigate = useNavigate()
  const { rows } = useSiteMasterData()
  useSites()
  useProjects()
  const [query, setQuery] = useState(() => sp.get('site') ?? '')
  const [searched, setSearched] = useState(() => sp.get('site') ?? '')
  const site = searched ? findSite(searched) : undefined
  const row = site ? rows.find((r) => r.site.siteId === site.siteId) : undefined
  const sugg = query && query !== searched ? suggestSites(query) : []
  const planned = usePlannedSite(site ? '' : searched)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSearched(query.trim())
  }

  return (
    <div data-crisp-page className={`space-y-4 ${CRISP_SCOPE}`}>
      <PageHeader
        title="New site installation"
        info="Search the Site ID or ATM ID given at onboarding. Details are auto-fetched from the Site Master — a duplicate site master is never created here."
        breadcrumbs={[{ label: 'Site installation', to: '/projects/installation' }, { label: 'New' }]}
      />

      <Card className="p-4">
        <form onSubmit={submit} className="relative flex flex-wrap items-end gap-2">
          <Field label="Site ID" required className="min-w-[260px] flex-1">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="e.g. SITE-MH-0012 or ATM ID"
              autoFocus
              aria-label="Site ID or ATM ID"
            />
          </Field>
          <Button type="submit" icon="search" disabled={!query.trim()}>
            Search Site Master
          </Button>
          {sugg.length > 0 ? (
            <ul className="absolute top-full left-0 z-20 mt-1 w-full max-w-xl rounded-lg border border-line bg-paper p-1 shadow-pop">
              {sugg.map((s) => (
                <li key={s.site.siteId}>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery(s.site.siteId)
                      setSearched(s.site.siteId)
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-body hover:bg-sunken"
                  >
                    <span className="font-medium text-ink">{s.site.siteId}</span>
                    <span className="truncate text-muted">
                      {s.loi} · {s.site.atmId || 'ATM pending'} · {s.site.location}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </form>
      </Card>

      {searched && !site && planned.app ? (
        <PlannedSite
          key={planned.app.appId}
          app={planned.app}
          onStarted={(siteId, installId) =>
            installId ? navigate(`/projects/installation/${enc(installId)}`) : navigate(`/projects/site-master/${enc(siteId)}`)
          }
        />
      ) : searched && !site && planned.loading ? (
        <Loading />
      ) : searched && !site ? (
        <Alert tone="warning" title={`“${searched}” is not in the Site Master / Master Data`}>
          Site Master records are created only when the franchise application is approved with its Site Number. Complete Franchise
          Onboarding first. The Site Installation workflow can start only after the master record exists.
          <div className="mt-3 flex flex-wrap gap-2">
            <LinkButton to="/franchise/network-registrations" size="sm">
              Go to Franchise Onboarding
            </LinkButton>
          </div>
        </Alert>
      ) : null}

      {site && row ? <FoundSite key={site.siteId} row={row} onStarted={(rid) => navigate(`/projects/installation/${enc(rid)}`)} /> : null}
    </div>
  )
}

// ── Site ID from an approved franchise application, before the site exists (client 09.12.2026) ──
// Site installation starts here, in Projects: the Site ID entered on the registration form is found on its (KYC pending /
// Approved) application; entering the ATM ID creates the site in Site master and starts the installation
// (POST /onboarding/applications/:id/start-installation — same endpoint the application page used).
type PlannedApp = {
  appId: string
  status: string
  applicantName: string
  city?: string
  state?: string
  form?: { siteNumber?: string; siteName?: string; siteAddress?: string; existingAtmId?: string; sourcedByCode?: string }
  network?: { frId?: string; siteIds?: string[] }
}
function usePlannedSite(siteId: string) {
  const [state, setState] = useState<{ key: string; app?: PlannedApp; loading: boolean }>({ key: '', loading: false })
  useEffect(() => {
    const key = siteId.trim().toUpperCase()
    if (!key || !apiEnabled) return void setState({ key, loading: false })
    let alive = true
    setState({ key, loading: true })
    Promise.all(
      ['KYC pending', 'Approved'].map((status) =>
        get<{ items: PlannedApp[] }>('/onboarding/applications', { status, type: 'Franchise', limit: 100 }).catch(() => ({
          items: [] as PlannedApp[],
        })),
      ),
    ).then((pages) => {
      if (!alive) return
      const app = pages
        .flatMap((pg) => pg.items)
        .find((a) => (a.form?.siteNumber ?? '').trim().toUpperCase() === key && !a.network?.siteIds?.length)
      setState({ key, app, loading: false })
    })
    return () => {
      alive = false
    }
  }, [siteId])
  return state
}

function PlannedSite({ app, onStarted }: { app: PlannedApp; onStarted: (siteId: string, installId?: string) => void }) {
  const [open, setOpen] = useState(false)
  const f = app.form ?? {}
  return (
    <Panel
      title={`Site ${f.siteNumber} — not created yet`}
      description="Found on the franchise registration. Start its installation to create the site in Site master — the ATM ID is entered later, at Tech live."
      action={
        <Button icon="building" onClick={() => setOpen(true)}>
          Start site installation
        </Button>
      }
    >
      <Facts
        cols={2}
        items={[
          { label: 'Site name', value: f.siteName || '—' },
          { label: 'Address', value: f.siteAddress || [app.city, app.state].filter(Boolean).join(', ') || '—' },
          {
            label: 'Franchise',
            value: app.network?.frId ? (
              <Link className="text-brand-700 hover:underline" to={`/franchise/master-data/${enc(app.network.frId)}`}>
                {app.network.frId} · {app.applicantName}
              </Link>
            ) : (
              app.applicantName
            ),
          },
          {
            label: 'Application',
            value: (
              <Link className="text-brand-700 hover:underline" to={`/franchise/registrations/${enc(app.appId)}`}>
                {app.appId} · {app.status}
              </Link>
            ),
          },
        ]}
      />
      {open ? (
        <StartInstallation
          appId={app.appId}
          initialSiteId={f.siteNumber}
          initialAtmId={f.existingAtmId}
          initialExecutive={f.sourcedByCode}
          onClose={() => setOpen(false)}
          onStarted={(siteId, installId) => {
            setOpen(false)
            onStarted(siteId, installId)
          }}
        />
      ) : null}
    </Panel>
  )
}

function FoundSite({ row, onStarted }: { row: SiteMasterRow; onStarted: (id: string) => void }) {
  const toast = useToast()
  const { site, p } = row
  useInstallAccess()
  // FR contact / e-mail from the backend franchise record (API) — never the seeded browser dossier
  const info = useSiteInfo(site.siteId)
  const contact = franchiseContactOf(row.fr, info?.franchise)
  const inst = useSiteInstallations()
  const running = inst.records.find((r) => r.siteId === site.siteId && r.status !== 'Approved')
  const closed = row.lifecycle === 'Closed' || row.lifecycle === 'Archived'
  // executives are employees holding the functional role (value = employee id)
  const pes = useExecutives('Project Executive')
  const crms = useExecutives('CRM Executive')
  const [exec, setExec] = useState('')
  const [crm, setCrm] = useState('')
  useEffect(() => {
    if (!exec && pes.items.length)
      setExec(
        (pes.items.find((e) => e.employeeId === (info?.executiveId || p.executiveId) || e.name === p.executive) ?? pes.items[0]!)
          .employeeId,
      )
  }, [pes.items, exec, info?.executiveId, p.executive, p.executiveId])
  useEffect(() => {
    if (!crm && crms.items.length) setCrm(crms.items[0]!.employeeId)
  }, [crms.items, crm])
  const [target, setTarget] = useState(() => (p.targetDate > todayIso() ? p.targetDate : isoDaysFromNow(45)))
  const [busy, setBusy] = useState(false)
  const start = async () => {
    setBusy(true)
    const res = await startInstallationAsync(site.siteId, { executive: exec, crmExecutive: crm, targetDate: target })
    setBusy(false)
    if ('error' in res) {
      if (res.error) toast.error(res.error)
      return
    }
    if (res.existed) toast.info('An installation is already running for this site — opened the existing record (no duplicate created)')
    else {
      startProject(site.siteId)
      toast.success(`Installation ${res.record.id} started · franchise notified · readiness task created`)
    }
    onStarted(res.record.id)
  }
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
      <Panel
        title="Auto-fetched from Site Master"
        description="Read-only — maintained in Master Data"
        action={<Status s={row.lifecycle} />}
      >
        <Facts
          cols={3}
          items={[
            { label: 'Site ID', value: site.siteId },
            { label: 'LOI number', value: p.loiNumber },
            { label: 'ATM ID', value: site.atmId || 'Pending (Tech live)' },
            { label: 'Franchise name', value: row.frName },
            { label: 'FR contact number', value: contact.mobile },
            { label: 'FR email', value: contact.email },
            { label: 'Site location', value: `${site.address}, ${site.district}, ${site.state} – ${site.pin}`, wide: true },
            { label: 'Model', value: row.model },
            { label: 'Master Franchise', value: row.hier.mf || 'Not applicable' },
            { label: 'Super Master Franchise', value: row.hier.smf || 'Not applicable' },
            { label: 'Project Executive', value: p.executive },
          ]}
        />
        <div className="flex flex-wrap gap-3 px-4 pb-1 text-body">
          <Link to={`/projects/active/${enc(p.id)}`} className="font-medium text-brand-700 hover:underline">
            Site Master record
          </Link>
          <Link to={`/projects/site-master/${enc(site.siteId)}`} className="font-medium text-brand-700 hover:underline">
            Master Data profile
          </Link>
        </div>
      </Panel>
      <Panel title="Start installation workflow" description="Assignment & dates (Project Executive)">
        {running ? (
          <div className="space-y-3">
            <Alert tone="info">
              Installation <b>{running.id}</b> is already running for this site ({running.status}). Duplicate records are not allowed.
            </Alert>
            <LinkButton variant="brand-outline" to={`/projects/installation/${enc(running.id)}`}>
              Open existing installation
            </LinkButton>
          </div>
        ) : closed ? (
          <Alert tone="info">
            This site is {row.lifecycle.toLowerCase()} in the Site Master. Restore it there before starting an installation.
          </Alert>
        ) : !canInstall('Start') ? (
          <p className="text-body text-muted">Starting an installation needs the Project Executive role (or Admin / Project Head).</p>
        ) : (
          <div className="space-y-3">
            <Field label="Project Executive" required>
              <Select value={exec} onChange={(e: Ev) => setExec(e.target.value)} disabled={pes.loading}>
                {pes.items.length ? null : (
                  <option value="">{pes.loading ? 'Loading employees…' : 'No employee has the Project Executive role'}</option>
                )}
                {pes.items.map((x) => (
                  <option key={x.employeeId} value={x.employeeId}>
                    {x.name} · {x.employeeId}
                    {x.designation ? ` · ${x.designation}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="CRM Executive (verification)" required>
              <Select value={crm} onChange={(e: Ev) => setCrm(e.target.value)} disabled={crms.loading}>
                {crms.items.length ? null : (
                  <option value="">{crms.loading ? 'Loading employees…' : 'No employee has the CRM Executive role'}</option>
                )}
                {crms.items.map((x) => (
                  <option key={x.employeeId} value={x.employeeId}>
                    {x.name} · {x.employeeId}
                    {x.designation ? ` · ${x.designation}` : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Target / projection completion date" required>
              <Input type="date" value={target} onChange={(e: Ev) => setTarget(e.target.value)} />
            </Field>
            <Button className="w-full" loading={busy} onClick={() => void start()} disabled={busy || !exec || !crm || !target}>
              Start site installation
            </Button>
            <p className="text-caption text-muted">
              The franchise sees the site in “My Sites” on the mobile app immediately; a readiness task is created for the CRM Executive.
            </p>
          </div>
        )}
      </Panel>
    </div>
  )
}

// ── Installation record ────────────────────────────────────────────────────
type Dialog =
  | { kind: 'correction' }
  | { kind: 'submit' }
  | { kind: 'approve' }
  | { kind: 'reject' }
  | { kind: 'reopen' }
  | { kind: 'reassign' }
  | { kind: 'review'; stage: EntryStage | 'activation'; key: string; label: string }
  | { kind: 'version'; idx: number }

function InstallationRecord({ id }: { id: string }) {
  useRole()
  usePerms()
  useChecklists()
  const { isReport } = useReportMode()
  const link = (to: string) => withReport(to, isReport)
  const { rows } = useSiteMasterData()
  const inst = useSiteInstallations()
  // API mode: load the full record (history, approved versions, photos) — the list call omits them.
  useEffect(() => {
    refreshInstall(id).catch(() => undefined)
  }, [id])
  const r = inst.records.find((x) => x.id === id)
  const row = r ? rows.find((x) => x.site.siteId === r.siteId) : undefined
  const load = installLoader.use()
  useInstallAccess()
  const [picked, setPicked] = useState<StageKey | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)

  if ((!r || !row) && !load.loaded)
    return load.error ? (
      <Card>
        <EmptyState icon="alertTriangle" title={load.error} />
      </Card>
    ) : (
      <Loading label="Loading installation record…" />
    )
  if (!r || !row)
    return (
      <Card>
        <EmptyState
          icon="wrench"
          title={`Installation record ${id} not found.`}
          action={
            <LinkButton to={link('/projects/installation')} size="sm" variant="secondary">
              Back to site installation
            </LinkButton>
          }
        />
      </Card>
    )

  const stage = picked ?? currentStage(r).key
  // functional roles (server): Project / CRM Executive edit; CRM Executive verifies and submits; Admin approves / reopens
  const crm = canInstall('Edit') && !isReport
  const canEdit = crm && isEditable(r)
  const canVerify = canInstall('Verify') && !isReport && isEditable(r)
  const pendingAdmin = r.status === 'Pending Admin Approval'

  return (
    <div data-crisp-page className={`space-y-4 ${CRISP_SCOPE}`}>
      <PageHeader
        title={`${r.id} · ${r.siteId}`}
        info={[row.p.loiNumber, row.frName, `Admin approval: ${r.approval}`].filter(Boolean).join(' · ')}
        breadcrumbs={[{ label: 'Site installation', to: link('/projects/installation') }, { label: r.id }]}
        meta={
          <>
            <Status s={r.status} />
            {r.locked ? (
              <Badge tone="success">
                <Icon name="lock" size={11} /> Locked v{r.versions.length}
              </Badge>
            ) : null}
          </>
        }
        actions={
          <>
            <LinkButton to="/mobile" size="sm" variant="secondary" icon="smartphone" title="Same record in the franchise mobile app">
              Franchise app
            </LinkButton>
          </>
        }
      />

      <StatusBanner r={r} />
      <Card>
        <Stepper
          label="Installation stages"
          current={STAGES.findIndex((s) => s.key === stage)}
          onStep={(i) => setPicked(STAGES[i].key)}
          steps={STAGES.map((s) => {
            const st = stageState(r, s.key)
            return {
              label: s.label,
              note: s.key === 'final' && r.locked ? `${st} · locked` : st,
              state: st === 'Complete' ? 'done' : st === 'Correction' ? 'failed' : s.key === stage ? 'now' : 'todo',
            }
          })}
        />
      </Card>

      {stage === 'info' ? (
        <InfoStage r={r} row={row} crm={crm && canInstall('Assign')} onReassign={() => setDialog({ kind: 'reassign' })} />
      ) : null}
      {stage === 'tis' ? <TisStage row={row} canEdit={crm} /> : null}
      {stage === 'readiness' || stage === 'equipment' ? (
        <ChecklistStage
          r={r}
          stage={stage}
          canEdit={canEdit}
          onReview={(dataStage, key, label) => setDialog({ kind: 'review', stage: dataStage, key, label })}
        />
      ) : null}
      {stage === 'activation' ? (
        <ActivationStage
          r={r}
          canEdit={canEdit}
          onReview={() => setDialog({ kind: 'review', stage: 'activation', key: 'activation', label: 'Operational activation' })}
        />
      ) : null}
      {stage === 'documentation' ? <DocStage r={r} /> : null}
      {stage === 'final' ? (
        <FinalStage key={r.id} r={r} canEdit={canEdit} onVersion={(idx) => setDialog({ kind: 'version', idx })} />
      ) : null}

      {/* 21.12.2026 (UI): the record's actions sit in the standard bottom bar, on every stage */}
      {canVerify ||
      (canEdit && canInstall('Submit')) ||
      (pendingAdmin && canInstall('Approve') && !isReport) ||
      (r.locked && canInstall('Reopen') && !isReport) ? (
        <div className={FORM_BAR}>
          <span className="text-body text-muted">
            <b className="font-semibold text-ink tabular-nums">{STAGES.filter((s) => stageState(r, s.key) === 'Complete').length}</b> of{' '}
            {STAGES.length} stages complete
          </span>
          {canVerify ? (
            <Button variant="edit-outline" icon="arrowLeft" onClick={() => setDialog({ kind: 'correction' })}>
              Request correction
            </Button>
          ) : null}
          {canEdit && canInstall('Submit') ? (
            <Button icon="send" onClick={() => setDialog({ kind: 'submit' })}>
              Submit to Admin
            </Button>
          ) : null}
          {pendingAdmin && canInstall('Approve') && !isReport ? (
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setDialog({ kind: 'reject' })}>
                Reject
              </Button>
              <Button variant="success-outline" icon="check" onClick={() => setDialog({ kind: 'approve' })}>
                Approve & lock
              </Button>
            </>
          ) : null}
          {r.locked && canInstall('Reopen') && !isReport ? (
            <Button variant="edit-outline" icon="refresh" onClick={() => setDialog({ kind: 'reopen' })}>
              Reopen (amendment)
            </Button>
          ) : null}
        </div>
      ) : null}

      {dialog ? <ActionDialog key={JSON.stringify(dialog)} r={r} dialog={dialog} onClose={() => setDialog(null)} /> : null}
    </div>
  )
}

/** Stage 2 · TIS: the site's TIS details (same record and form as the site's TIS tab), fed during installation. */
function TisStage({ row, canEdit }: { row: SiteMasterRow; canEdit: boolean }) {
  return (
    <div className="space-y-2">
      <p className="text-body text-muted">
        Stage 2 · TIS details — saved on the site's TIS record (also shown in the site's TIS tab). It does not hold up the other stages.
      </p>
      <TisTab site={row.site} edit={canEdit} />
    </div>
  )
}

function StatusBanner({ r }: { r: InstallRecord }) {
  if (r.locked)
    return (
      <Alert tone="success">
        Approved by {r.approvedBy} on {fmtDayTime(r.approvedAt)} — data is locked and synced to the Site Master. Corrections only through a
        controlled reopen by an authorized Admin; the approved version is never overwritten.
      </Alert>
    )
  if (r.status === 'Pending Admin Approval')
    return (
      <Alert tone="info">
        Verified record submitted by {r.submittedBy} on {fmtDayTime(r.submittedAt)} — waiting for Admin approval. Editing is blocked until
        Admin decides.
      </Alert>
    )
  if (r.status === 'Rejected by Admin')
    return <Alert tone="error">Admin rejected: “{r.adminRemarks}”. A CRM correction task was created and the franchise was notified.</Alert>
  if (r.status === 'Correction Requested')
    return (
      <Alert tone="warning">
        Correction requested from the franchise — rejected items and photos show the CRM remark in the mobile app.
      </Alert>
    )
  if (r.status === 'Reopened') {
    const v = r.versions[r.versions.length - 1]
    return (
      <Alert tone="warning">
        Reopened by {v?.reopenedBy} on {fmtDayTime(v?.reopenedAt)}: “{v?.reopenReason}”. Approved version v{v?.version} is kept unchanged in
        version history.
      </Alert>
    )
  }
  if (r.status === 'Submitted by Franchise')
    return (
      <Alert tone="info">
        Franchise submitted on {fmtDayTime(r.franchiseSubmittedAt)} — review the items and photos, then verify or request correction.
      </Alert>
    )
  return null
}

function ReviewCell({
  e,
  canEdit,
  busy,
  onVerify,
  onCorrection,
}: {
  e: { crmReview: ItemReview; crmRemark?: string }
  canEdit: boolean
  busy?: boolean
  onVerify: () => void
  onCorrection: () => void
}) {
  return (
    <div className="min-w-[150px]">
      <StatusBadge value={e.crmReview} />
      {e.crmRemark ? <p className="mt-1 text-caption text-warning-700">{e.crmRemark}</p> : null}
      {canEdit ? (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {e.crmReview !== 'Verified' ? (
            <Button size="sm" variant="success-outline" icon="check" disabled={busy} onClick={onVerify}>
              Verify
            </Button>
          ) : null}
          <Button size="sm" variant="edit-outline" icon="arrowLeft" disabled={busy} onClick={onCorrection}>
            Request correction
          </Button>
        </div>
      ) : null}
    </div>
  )
}

/** Item verify / entry save: awaited (API mode), the server's message on refusal; `busy` disables the stage's controls. */
function useEntryActions() {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    if (busy) return
    setBusy(true)
    const res = await fn()
    setBusy(false)
    if (!res.ok) toast.error(res.error || 'Action failed')
  }
  return {
    busy,
    verify: (r: InstallRecord, stage: EntryStage | 'activation', key: string) =>
      run(() => reviewInstallEntry(r.id, stage, key, 'Verified')),
    saveEntry: (
      r: InstallRecord,
      stage: EntryStage,
      key: string,
      next: Partial<Pick<ChecklistEntry, 'status' | 'value' | 'vendor' | 'deliveryDate' | 'installDate'>>,
    ) => run(() => saveInstallEntry(r.id, stage, key, next, 'CRM')),
  }
}

function InfoStage({ r, row, crm, onReassign }: { r: InstallRecord; row: SiteMasterRow; crm: boolean; onReassign: () => void }) {
  const contact = franchiseContactOf(row.fr, r.franchiseContact)
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <Card>
        <CardHeader
          title="Stage 1 · Franchise & site information"
          description="Fetched from the Site Master — single source of truth"
          icon="building"
        />
        <Facts
          cols={3}
          items={[
            { label: 'Site ID', value: r.siteId },
            { label: 'ATM ID', value: row.site.atmId || 'Pending (Tech live)' },
            { label: 'Franchise', value: row.frName },
            { label: 'FR contact', value: contact.mobile },
            { label: 'FR email', value: contact.email },
            { label: 'Model', value: row.model },
            { label: 'Site address', value: `${row.site.address}, ${row.site.district}, ${row.site.state} – ${row.site.pin}`, wide: true },
            { label: 'Master / Super Master', value: [row.hier.mf, row.hier.smf].filter(Boolean).join(' / ') || 'Direct' },
          ]}
        />
        <div className="flex flex-wrap gap-3 px-4 pb-3 text-body">
          <Link to={`/projects/active/${enc(row.p.id)}`} className="font-medium text-brand-700 hover:underline">
            Site Master record
          </Link>
          <Link to={`/projects/site-master/${enc(r.siteId)}`} className="font-medium text-brand-700 hover:underline">
            Master Data profile
          </Link>
        </div>
      </Card>
      <Card>
        <CardHeader
          title="Assigned ownership"
          action={
            crm && !r.locked ? (
              <Button size="sm" variant="edit-outline" icon="users" onClick={onReassign}>
                Reassign
              </Button>
            ) : undefined
          }
        />
        <Facts
          cols={2}
          items={[
            { label: 'Project Executive', value: r.executiveId ? `${r.executive} · ${r.executiveId}` : r.executive },
            { label: 'CRM Executive', value: r.crmExecutiveId ? `${r.crmExecutive} · ${r.crmExecutiveId}` : r.crmExecutive },
            { label: 'CRM e-mail', value: r.crmContact?.email },
            { label: 'Started by', value: r.startedBy },
            { label: 'Started at', value: fmtDayTime(r.startedAt) },
            { label: 'Target date', value: fmtDay(r.targetDate) },
            { label: 'Completion', value: <Progress pct={installCompletion(r).pct} /> },
          ]}
        />
      </Card>
    </div>
  )
}

// Sumit 8d8afe2 SiteInstallationForm — "1. Site Readiness" and "2. ATM / Equipment Status": same labels, numbering and order.
// Items stay keyed on the configurable checklist (Setup); "3. DB Box" keeps its data in the readiness stage of the record.
type DataStage = 'readiness' | 'equipment'
const SUMIT_READINESS: [string, string][] = [
  ['signage_board', 'Signage Board'],
  ['electrical_work', 'Electrical Work'],
  ['lollypop', 'Lollypop'],
  ['tis_status', 'TIS Status'],
  ['hitachi_branding', "Hitachi's Branding"],
  ['grouting', 'Grouting'],
  ['monkey_cage', 'Monkey Cage'],
]
const SUMIT_EQUIPMENT: [DataStage, string, string][] = [
  ['equipment', 'atm_type', '1. ATM Machine'],
  ['equipment', 'atm_installed', '2. ATM Machine Status'],
  ['readiness', 'db_box', '3. DB Box'],
  ['equipment', 'it', '4. Isolation Transformer (IT)'],
  ['equipment', 'stabilizer', '5. Stabilizer'],
  ['equipment', 'ups', '6. UPS'],
  ['equipment', 'battery', '7. Battery'],
  ['equipment', 'battery_cage', '8. Battery Cage'],
  ['equipment', 'vsat', '9. V-SAT / Router'],
  ['equipment', 'vsat_company', '10. V-SAT / Router Company'],
  ['equipment', 'camera', '11. Camera'],
  ['equipment', 'dvr', '12. DVR'],
]
/** Sumit "1. ATM Machine" options (make) — kept in the entry's value; the v2 status stays alongside. */
const ATM_MAKES: [string, string][] = [
  ['NCR', 'NCR'],
  ['Perto', 'Perto'],
  ['CRM', 'CRM (Cash Recycler Machine)'],
  ['Hitachi', 'Hitachi'],
  ['Diebold Nixdorf', 'Diebold Nixdorf'],
  ['Hyosung', 'Hyosung'],
  ['Other', 'Other'],
]
type CkRow = { it: ChecklistItem; stage: DataStage; label: string }
function checklistRows(cfg: Record<DataStage, ChecklistItem[]>, view: DataStage): CkRow[] {
  const active = (st: DataStage) => cfg[st].filter((i) => i.active)
  const find = (st: DataStage, key: string) => active(st).find((i) => i.key === key)
  const plan: [DataStage, string, string][] = view === 'readiness' ? SUMIT_READINESS.map(([k, l]) => ['readiness', k, l]) : SUMIT_EQUIPMENT
  const rows: CkRow[] = []
  for (const [st, key, label] of plan) {
    const it = find(st, key)
    if (it) rows.push({ it, stage: st, label })
  }
  // items added in Setup (not in Sumit's form) follow with their own label; DB Box is listed under equipment
  for (const it of active(view))
    if (!rows.some((x) => x.stage === view && x.it.key === it.key) && !(view === 'readiness' && it.key === 'db_box'))
      rows.push({ it, stage: view, label: it.label })
  return rows
}

function ChecklistStage({
  r,
  stage,
  canEdit,
  onReview,
}: {
  r: InstallRecord
  stage: 'readiness' | 'equipment'
  canEdit: boolean
  onReview: (stage: DataStage, key: string, label: string) => void
}) {
  const cfg = useChecklists()
  const { verify, saveEntry, busy } = useEntryActions()
  const rows = checklistRows(cfg, stage)
  // ATM machine make = the 'machineTypes' master (ATM_MAKES while it has no active value / offline)
  const makeMaster = useMasterOptions('machineTypes', { fallback: ATM_MAKES.map(([value, label]) => ({ value, label })) }).options
  const makes: [string, string][] = makeMaster.some((o) => !o.inactive) ? makeMaster.map((o) => [o.value, o.label]) : ATM_MAKES
  return (
    <Panel
      title={stage === 'readiness' ? 'Stage 3 · Initial readiness checklist' : 'Stage 4 · Equipment installation status'}
      description="Each photo is linked to its item and Site ID. N/A items do not count in the completion %."
    >
      <div className="-m-4 overflow-x-auto">
        <Table minWidth={stage === 'equipment' ? 1400 : 980}>
          <thead>
            <tr>
              {[
                'S.N.',
                stage === 'readiness' ? 'Particulars' : 'Equipment / asset',
                'Status',
                ...(stage === 'equipment' ? ['Vendor', 'Delivery date', 'Installation date'] : []),
                'Franchise remark',
                'Photos',
                'CRM review',
                'Updated',
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ it, stage: ds, label }, i) => {
              const e = r[ds][it.key] ?? { status: 'Pending', crmReview: 'Not Reviewed' as const }
              const company = it.key === 'vsat_company'
              const make = it.key === 'atm_type'
              return (
                <tr key={`${ds}.${it.key}`} className="align-top">
                  <td className="text-muted">{i + 1}</td>
                  <td className="font-medium text-ink">
                    {label}
                    {!it.mandatory ? <span className="ml-1 text-caption text-muted">(optional)</span> : null}
                    {e.linked ? (
                      <div className="text-caption font-normal text-muted">Live from the {e.linked} (Site Master › TIS)</div>
                    ) : null}
                  </td>
                  <td>
                    {canEdit ? (
                      <div className="flex min-w-[150px] flex-col gap-1">
                        {make ? (
                          // client 09.12.2026: the ATM Machine row has no status of its own (row 2 "ATM Machine Status" carries it) —
                          // picking the make marks the item Delivered, clearing it puts it back to Pending
                          <Select
                            value={e.value ?? ''}
                            disabled={busy}
                            onChange={(ev: Ev) =>
                              saveEntry(r, ds, it.key, {
                                value: ev.target.value,
                                status: ev.target.value ? (it.statuses.find((s) => s !== 'Pending') ?? 'Delivered') : 'Pending',
                              })
                            }
                            aria-label={label}
                          >
                            <option value="">Select ATM Machine</option>
                            {[
                              ...makes,
                              ...(e.value && !makes.some(([v]) => v === e.value) ? [[e.value, e.value] as [string, string]] : []),
                            ].map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Select
                            value={e.status}
                            disabled={busy}
                            onChange={(ev: Ev) => saveEntry(r, ds, it.key, { status: ev.target.value })}
                            aria-label={`${label} status`}
                          >
                            {[...new Set([...it.statuses, ...(company ? [] : ['Pending']), e.status])].map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </Select>
                        )}
                        {company && e.status === 'Company name' ? (
                          <Input
                            key={e.value ?? ''}
                            defaultValue={e.value ?? ''}
                            placeholder="e.g. Nelco, Hughes, Airtel, Tata Teleservices, Jio"
                            disabled={busy}
                            onBlur={(ev: Ev) => ev.target.value !== (e.value ?? '') && saveEntry(r, ds, it.key, { value: ev.target.value })}
                          />
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1">
                        {make ? (
                          <span className="font-medium text-ink">
                            {e.value
                              ? (makes.find(([v]) => v === e.value)?.[1] ?? ATM_MAKES.find(([v]) => v === e.value)?.[1] ?? e.value)
                              : '—'}
                          </span>
                        ) : null}
                        {make ? null : (
                          <Badge tone={isNA(e.status) ? 'neutral' : isDone(e.status) ? 'success' : toneOf(e.status)}>
                            {company && e.value ? e.value : e.status}
                          </Badge>
                        )}
                      </div>
                    )}
                  </td>
                  {stage === 'equipment' && company ? (
                    // the router company row only carries the company name: no vendor / delivery / installation date
                    <>
                      <td className="text-muted">—</td>
                      <td className="text-muted">—</td>
                      <td className="text-muted">—</td>
                    </>
                  ) : stage === 'equipment' ? (
                    <>
                      <td>
                        {/* UAT 08.12 §7.3 / client 09.12.2026: responsible vendor per equipment item */}
                        {canEdit ? (
                          <Input
                            key={e.vendor ?? ''}
                            className="min-w-[150px]"
                            defaultValue={e.vendor ?? ''}
                            placeholder="Vendor name"
                            maxLength={100}
                            aria-label={`${label} vendor`}
                            disabled={busy}
                            onBlur={(ev: Ev) =>
                              ev.target.value.trim() !== (e.vendor ?? '') && saveEntry(r, ds, it.key, { vendor: ev.target.value.trim() })
                            }
                          />
                        ) : (
                          e.vendor || '—'
                        )}
                      </td>
                      <td>
                        {canEdit ? (
                          <Input
                            type="date"
                            className="min-w-[140px]"
                            value={e.deliveryDate ?? ''}
                            aria-label={`${label} delivery date`}
                            disabled={busy}
                            onChange={(ev: Ev) =>
                              ev.target.value !== (e.deliveryDate ?? '') && saveEntry(r, ds, it.key, { deliveryDate: ev.target.value })
                            }
                          />
                        ) : e.deliveryDate ? (
                          fmtDay(e.deliveryDate)
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        {canEdit ? (
                          <Input
                            type="date"
                            className="min-w-[140px]"
                            value={e.installDate ?? ''}
                            aria-label={`${label} installation date`}
                            disabled={busy}
                            onChange={(ev: Ev) =>
                              ev.target.value !== (e.installDate ?? '') && saveEntry(r, ds, it.key, { installDate: ev.target.value })
                            }
                          />
                        ) : e.installDate ? (
                          fmtDay(e.installDate)
                        ) : (
                          '—'
                        )}
                      </td>
                    </>
                  ) : null}
                  <td className="max-w-[180px] text-label text-ink-soft">{e.franchiseRemark ?? '—'}</td>
                  <td>
                    {it.photos !== 'None' ? (
                      <PhotoStrip
                        r={r}
                        stage={ds}
                        itemKey={it.key}
                        canReview={canEdit && canInstall('Verify')}
                        canUpload={canEdit && canInstall('Upload')}
                      />
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td>
                    <ReviewCell
                      e={e}
                      canEdit={canEdit && canInstall('Verify')}
                      busy={busy}
                      onVerify={() => verify(r, ds, it.key)}
                      onCorrection={() => onReview(ds, it.key, label)}
                    />
                  </td>
                  <td className="text-caption whitespace-nowrap text-muted">
                    {e.updatedBy ?? '—'}
                    <div>{fmtDayTime(e.updatedAt)}</div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </div>
    </Panel>
  )
}

function ActivationStage({ r, canEdit, onReview }: { r: InstallRecord; canEdit: boolean; onReview: () => void }) {
  const toast = useToast()
  const { verify, busy: reviewing } = useEntryActions()
  const a = r.activation
  const [saving, setSaving] = useState(false)
  const set = async (next: Parameters<typeof saveActivation>[1]) => {
    if (saving) return
    setSaving(true)
    const res = await saveActivation(r.id, next, 'CRM')
    setSaving(false)
    if (!res.ok) toast.error(res.error || 'Action failed')
  }
  const off = !canEdit || saving
  const [atm, setAtm] = useState(r.atmId ?? '')
  useEffect(() => setAtm(r.atmId ?? ''), [r.atmId])
  const atmBad = !!atm && !/^[A-Z0-9]{4,20}$/.test(atm)
  const saveAtm = () => {
    if (atm === (r.atmId ?? '') || atmBad || !atm) return
    void set({ atmId: atm })
  }
  // Client 09.12.2026: the ATM ID is required before Tech Live and Cash Live. A typed (valid) ATM ID that is not saved
  // yet goes in the same request, so "type ATM ID → pick Live" works without leaving the field first.
  const goLive = (key: 'techLive' | 'cashLive', label: string, v: 'Pending' | 'Live') => {
    if (v !== 'Live') return void set({ [key]: v })
    const typed = atm && !atmBad && atm !== (r.atmId ?? '') ? atm : undefined
    if (!r.atmId && !typed) {
      toast.error('Enter the ATM ID first', `The ATM ID is needed to mark ${label}.`)
      return
    }
    void set({ ...(typed ? { atmId: typed } : {}), [key]: v })
  }
  return (
    <Panel
      title="Stage 5 · Operational activation"
      description="Enter the ATM ID, then Tech Live and Cash Live with a date; activation proof is a photo / document"
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field
            label="ATM ID"
            required
            hint={r.atmId ? undefined : 'Needed before Tech Live and Cash Live'}
            error={atmBad ? 'ATM ID: 4–20 letters or digits' : undefined}
            className="sm:col-span-2"
          >
            <Input
              value={atm}
              disabled={off}
              placeholder="e.g. DXUP0482"
              onChange={(e: Ev) =>
                setAtm(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, '')
                    .slice(0, 20),
                )
              }
              onBlur={saveAtm}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === 'Enter') saveAtm()
              }}
            />
          </Field>
          <Field label="Tech Live" required>
            <Select
              value={a.techLive}
              disabled={off}
              onChange={(e: Ev) => goLive('techLive', 'Tech Live', e.target.value as 'Pending' | 'Live')}
            >
              <option>Pending</option>
              <option>Live</option>
            </Select>
          </Field>
          <Field label="Tech Live date" required={a.techLive === 'Live'}>
            <Input type="date" value={a.techLiveDate} disabled={off} onChange={(e: Ev) => set({ techLiveDate: e.target.value })} />
          </Field>
          <Field label="Cash Live" required>
            <Select
              value={a.cashLive}
              disabled={off}
              onChange={(e: Ev) => goLive('cashLive', 'Cash Live', e.target.value as 'Pending' | 'Live')}
            >
              <option>Pending</option>
              <option>Live</option>
            </Select>
          </Field>
          <Field label="Cash Live date" required={a.cashLive === 'Live'}>
            <Input type="date" value={a.cashLiveDate} disabled={off} onChange={(e: Ev) => set({ cashLiveDate: e.target.value })} />
          </Field>
          <Field label="Projection completion date">
            <Input type="date" value={a.projectionDate} disabled={off} onChange={(e: Ev) => set({ projectionDate: e.target.value })} />
          </Field>
          <Field label="Remarks" className="sm:col-span-2">
            <Textarea
              key={a.remarks}
              defaultValue={a.remarks}
              disabled={off}
              rows={2}
              onBlur={(e: Ev) => e.target.value !== a.remarks && set({ remarks: e.target.value })}
            />
          </Field>
        </div>
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 text-xs font-medium text-ink-soft">
              Activation proof <span className="text-danger-600">*</span>
            </div>
            <PhotoStrip
              r={r}
              stage="activation"
              itemKey="proof"
              canReview={canEdit && canInstall('Verify')}
              canUpload={canEdit && canInstall('Upload')}
            />
          </div>
          <div>
            <div className="mb-1.5 text-xs font-medium text-ink-soft">CRM review</div>
            <ReviewCell
              e={a}
              canEdit={canEdit && canInstall('Verify')}
              busy={reviewing}
              onVerify={() => verify(r, 'activation', 'activation')}
              onCorrection={onReview}
            />
          </div>
        </div>
      </div>
    </Panel>
  )
}

/** Site flow (08.12): these items are completed by their own module and read here live — no hand-set "Complete". */
const LINKED_DOC: Record<string, string> = {
  loi: 'Legal › LOI',
  affidavit: 'Legal › Affidavit',
  agreement: 'Legal › Agreement',
  wla: 'Site master › WLA account',
  payout: 'Finance › Payout account',
  apnaApp: 'Franchise › Apna App',
  gst: 'Onboarding › GST',
}

/** Client 09.12.2026: view-only — every row is handled by its own department and read here live (no status, reference, upload or review here). */
function DocStage({ r }: { r: InstallRecord }) {
  return (
    <Panel
      title="Stage 6 · Documentation & account status"
      description="View only: LOI / Affidavit / Agreement (Legal), WLA / payout (Finance), GST (Onboarding) and Apna App update here from their own module"
    >
      <div className="-m-4 overflow-x-auto">
        <Table minWidth={720}>
          <thead>
            <tr>
              {['Field', 'Status', 'Handled in', 'Documents'].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DOC_FIELDS.map((d) => {
              const e = r.documentation[d.key] ?? { status: 'Pending', crmReview: 'Not Reviewed' as const }
              return (
                <tr key={d.key} className="align-top">
                  <td className="font-medium text-ink">
                    {d.label}
                    {d.key === 'apnaApp' && (
                      <div className="mt-0.5 text-caption font-normal text-muted">After the first transaction — not needed to submit</div>
                    )}
                  </td>
                  <td>
                    <Status s={e.status} />
                  </td>
                  <td className="text-label text-ink-soft">
                    {e.linked ? `Live from ${e.linked}` : (LINKED_DOC[d.key] ?? '—')}
                    {e.value ? <div className="text-caption text-muted">{e.value}</div> : null}
                  </td>
                  <td>
                    <PhotoStrip r={r} stage="documentation" itemKey={d.key} canReview={false} canUpload={false} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </div>
    </Panel>
  )
}

function FinalStage({ r, canEdit, onVersion }: { r: InstallRecord; canEdit: boolean; onVersion: (idx: number) => void }) {
  const toast = useToast()
  const issues = useMemo(() => validateForSubmission(r), [r])
  const overall = overallStatus(r)
  const [remarks, setRemarks] = useState(r.finalRemarks)
  const comp = installCompletion(r)
  const [saving, setSaving] = useState(false)
  const saveRemarks = async () => {
    if (saving) return
    setSaving(true)
    const res = await saveFinalRemarks(r.id, remarks)
    setSaving(false)
    if (res.ok) toast.success('Final remarks saved (team-only)')
    else toast.error(res.error || 'Could not save the remarks')
  }
  const saveDetails = async (next: Parameters<typeof saveFinalDetails>[1]) => {
    if (saving) return
    setSaving(true)
    const res = await saveFinalDetails(r.id, next)
    setSaving(false)
    if (!res.ok) toast.error(res.error || 'Could not save')
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Stage 7 · Final status & submission" />
          <Facts
            cols={2}
            items={[
              { label: 'Overall status (system-calculated)', value: <StatusBadge value={overall} /> },
              {
                label: 'Installation completion',
                value: (
                  <>
                    <Progress pct={comp.pct} />
                    <span className="text-caption text-muted">
                      {comp.done} of {comp.total} applicable items
                    </span>
                  </>
                ),
              },
              { label: 'Submitted by', value: r.submittedBy },
              { label: 'Submitted date & time', value: fmtDayTime(r.submittedAt) },
              { label: 'Admin approval', value: <StatusBadge value={r.approval} /> },
              { label: 'Admin remarks', value: r.adminRemarks },
              { label: 'Approved by', value: r.approvedBy },
              { label: 'Approval date & time', value: fmtDayTime(r.approvedAt) },
            ]}
          />
          <div className="px-4 pb-4">
            <Field label="Status Date" className="mb-3 max-w-xs">
              <Input
                key={r.statusDate ?? ''}
                defaultValue={r.statusDate ?? ''}
                placeholder="DD.MM.YYYY"
                disabled={!canEdit || saving}
                onBlur={(e: Ev) => e.target.value !== (r.statusDate ?? '') && void saveDetails({ statusDate: e.target.value })}
              />
            </Field>
            <Field label="Final remarks (team-only — not visible to the franchise)">
              <Textarea value={remarks} disabled={!canEdit} onChange={(e: Ev) => setRemarks(e.target.value)} />
            </Field>
            {canEdit && remarks !== r.finalRemarks ? (
              <div className="mt-2 flex justify-end">
                <Button size="sm" loading={saving} disabled={saving} onClick={saveRemarks}>
                  Save remarks
                </Button>
              </div>
            ) : null}
          </div>
        </Card>
        <Panel title="Final checklist validation" description="Must pass before the verified record can go to Admin">
          {issues.length ? (
            <ul className="space-y-1.5 text-body">
              {issues.map((x) => (
                <li key={x} className="flex items-start gap-1.5 text-warning-700">
                  <Icon name="alertTriangle" size={13} className="mt-0.5 shrink-0" /> {x}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-1.5 text-body text-success-700">
              <Icon name="checkCircle" size={15} /> All mandatory stages complete, all photos reviewed, no open corrections.
            </p>
          )}
        </Panel>
      </div>

      <EngineersSection r={r} canEdit={canEdit} />

      <Panel title="Approved versions" description="Each approval stores a version; a reopen never overwrites the approved version">
        {r.versions.length ? (
          <ul className="space-y-1.5 text-body">
            {r.versions.map((v, i) => (
              <li key={v.version} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-sunken px-3 py-2">
                <span>
                  <span className="font-semibold">v{v.version}</span> approved by {v.approvedBy} on {fmtDayTime(v.approvedAt)}
                  {v.remarks ? ` — ${v.remarks}` : ''}
                  {v.reopenedAt ? (
                    <span className="block text-label text-warning-700">
                      Reopened by {v.reopenedBy} on {fmtDayTime(v.reopenedAt)}: {v.reopenReason}
                    </span>
                  ) : null}
                </span>
                <Button size="sm" variant="brand-outline" icon="eye" onClick={() => onVersion(i)}>
                  View snapshot
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-body text-muted">Not approved yet.</p>
        )}
      </Panel>

      <Panel
        title="Submission, approval & action history"
        description="Franchise, CRM and Admin actions — including photo delete / replace"
      >
        {r.history.length ? (
          <div className="max-h-[360px] overflow-y-auto">
            <Table>
              <tbody>
                {r.history.map((h) => (
                  <tr key={h.id} className="align-top">
                    <td className="whitespace-nowrap text-muted">{fmtDayTime(h.at)}</td>
                    <td className="whitespace-nowrap">
                      <Badge tone={h.role === 'Franchise' ? 'info' : h.role === 'Admin' ? 'violet' : 'neutral'}>{h.role}</Badge>
                    </td>
                    <td className="font-medium text-ink">{h.action}</td>
                    <td className="text-ink-soft">{h.detail}</td>
                    <td className="whitespace-nowrap">{h.by}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
        ) : (
          <p className="text-body text-muted">No actions recorded yet.</p>
        )}
      </Panel>
    </div>
  )
}

// Sumit 8d8afe2 "6. Engineers Contact Details": ATM / UPS / Network engineer name and number, same labels and order.
const ENGINEER_ROWS: [keyof InstallEngineers, string, string, keyof InstallEngineers][] = [
  ['atmEngineerName', 'ATM Engineer Name', 'Enter ATM engineer name', 'atmEngineerNumber'],
  ['upsEngineerName', 'UPS Engineer Name', 'Enter UPS engineer name', 'upsEngineerNumber'],
  ['networkEngineerName', 'Network Engineer Name', 'Enter network engineer name', 'networkEngineerNumber'],
]
function EngineersSection({ r, canEdit }: { r: InstallRecord; canEdit: boolean }) {
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const eng: Partial<InstallEngineers> = r.engineers ?? {}
  const save = async (k: keyof InstallEngineers, v: string) => {
    if (saving || v === (eng[k] ?? '')) return
    setSaving(true)
    const res = await saveFinalDetails(r.id, { engineers: { [k]: v } as Partial<InstallEngineers> })
    setSaving(false)
    if (!res.ok) toast.error(res.error || 'Could not save')
  }
  const box = (k: keyof InstallEngineers, label: string, placeholder: string) => (
    <Field label={label}>
      {canEdit ? (
        <Input
          key={eng[k] ?? ''}
          defaultValue={eng[k] ?? ''}
          placeholder={placeholder}
          disabled={saving}
          onBlur={(e: Ev) => void save(k, e.target.value.trim())}
        />
      ) : (
        <div className="text-body text-ink">{eng[k] || '—'}</div>
      )}
    </Field>
  )
  return (
    <Panel title="Engineers Contact Details">
      <div className="space-y-4">
        {ENGINEER_ROWS.map(([nameKey, label, ph, numKey], i) => (
          <div key={nameKey} className={`grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-2 ${i ? 'border-t border-line pt-3' : ''}`}>
            {box(nameKey, label, ph)}
            {box(numKey, 'Number', 'e.g. +91 98765 43210')}
          </div>
        ))}
      </div>
    </Panel>
  )
}

function ActionDialog({ r, dialog, onClose }: { r: InstallRecord; dialog: Dialog; onClose: () => void }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [field, setField] = useState<'executive' | 'crmExecutive'>('executive')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const inFlight = useRef(false)
  const [err, setErr] = useState('')
  const pes = useExecutives('Project Executive')
  const crms = useExecutives('CRM Executive')
  const issues = dialog.kind === 'submit' ? validateForSubmission(r) : []

  if (dialog.kind === 'version') {
    const v = r.versions[dialog.idx]
    let snap: Record<string, unknown> = {}
    try {
      snap = JSON.parse(v.snapshot) as Record<string, unknown>
    } catch {
      snap = {}
    }
    return (
      <Modal
        title={`Approved version v${v.version}`}
        description={`${r.id} · approved by ${v.approvedBy} on ${fmtDayTime(v.approvedAt)}`}
        onClose={onClose}
        size="xl"
      >
        <div className="max-h-[420px] overflow-auto">
          <JsonBlock value={snap} />
        </div>
      </Modal>
    )
  }

  const run = async () => {
    // a ref, not the busy state: a second click before the re-render must not send the decision twice
    if (inFlight.current) return
    inFlight.current = true
    let res: { ok: boolean; error?: string } = { ok: true }
    let msg = ''
    setBusy(true)
    setErr('')
    switch (dialog.kind) {
      case 'correction':
        res = await requestInstallCorrection(r.id, text)
        msg = 'Correction requested — franchise notified, correction task created'
        break
      case 'submit':
        res = await submitInstallForApproval(r.id)
        msg = 'Submitted for Admin approval — Admin task, email and in-app alert created'
        break
      case 'approve':
        res = await decideInstall(r.id, 'Approved', text)
        msg = 'Approved — data locked, version saved and synced to the Site Master'
        break
      case 'reject':
        res = await decideInstall(r.id, 'Rejected', text)
        msg = 'Rejected — CRM correction task created, franchise notified'
        break
      case 'reopen':
        res = await reopenInstall(r.id, text)
        msg = 'Record reopened for amendment — approved version kept'
        break
      case 'reassign':
        res = await reassignInstall(r.id, field, to, text)
        msg = 'Reassigned — change recorded in history'
        break
      case 'review':
        res = await reviewInstallEntry(r.id, dialog.stage, dialog.key, 'Correction Requested', text)
        msg = 'Correction requested on the item — franchise notified'
        break
    }
    setBusy(false)
    inFlight.current = false
    if (!res.ok) {
      setErr(res.error || 'Action failed')
      return
    }
    toast.success(msg)
    onClose()
  }

  const meta: Record<
    Exclude<Dialog['kind'], 'version'>,
    { title: string; sub: string; label: string; required: boolean; cta: string; danger?: boolean }
  > = {
    correction: {
      title: 'Request correction',
      sub: 'Sent back to the franchise with your remark',
      label: 'Correction remark',
      required: true,
      cta: 'Send to franchise',
    },
    submit: {
      title: 'Submit verified record to Admin',
      sub: 'Final checklist validation runs before submission',
      label: '',
      required: false,
      cta: 'Submit for approval',
    },
    approve: {
      title: 'Approve & lock',
      sub: 'Approved fields sync to the Site Master; the record locks and a version is saved',
      label: 'Approval remarks (optional)',
      required: false,
      cta: 'Approve',
    },
    reject: {
      title: 'Reject submission',
      sub: 'A correction task goes to CRM and the franchise is notified',
      label: 'Rejection remarks',
      required: true,
      cta: 'Reject',
      danger: true,
    },
    reopen: {
      title: 'Reopen approved record',
      sub: 'Authorized Admin only — the approved version is kept in version history',
      label: 'Reason for reopening',
      required: true,
      cta: 'Reopen',
    },
    reassign: {
      title: 'Reassign ownership',
      sub: 'Old and new assignee are kept in history',
      label: 'Reason',
      required: true,
      cta: 'Reassign',
    },
    review: {
      title: `Request correction · ${dialog.kind === 'review' ? dialog.label : ''}`,
      sub: 'The remark is shown to the franchise on this item',
      label: 'Correction remark',
      required: true,
      cta: 'Request correction',
    },
  }
  const m = meta[dialog.kind]
  const disabled = (m.required && !text.trim()) || (dialog.kind === 'submit' && issues.length > 0) || (dialog.kind === 'reassign' && !to)
  return (
    <Modal
      size="lg"
      title={m.title}
      description={m.sub}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <Button variant="danger-outline" icon="x" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant={m.danger ? 'danger' : 'primary'} onClick={() => void run()} loading={busy} disabled={disabled || busy}>
            {m.cta}
          </Button>
        </>
      }
    >
      {err ? (
        <p className="mb-3 rounded-lg border border-danger-600/20 bg-danger-50 px-3 py-2 text-body text-danger-700" role="alert">
          {err}
        </p>
      ) : null}
      {dialog.kind === 'submit' ? (
        <div className="mb-3">
          {issues.length ? (
            <ul className="space-y-1 text-body text-warning-700">
              {issues.map((x) => (
                <li key={x} className="flex items-start gap-1.5">
                  <Icon name="alertTriangle" size={13} className="mt-0.5 shrink-0" /> {x}
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-1.5 text-body text-success-700">
              <Icon name="checkCircle" size={15} /> Validation passed. Overall status: Complete ({installCompletion(r).pct}%).
            </p>
          )}
        </div>
      ) : null}
      {dialog.kind === 'reassign' ? (
        <div className="mb-3 grid grid-cols-2 gap-3">
          <Field label="Role">
            <Select
              value={field}
              onChange={(e: Ev) => {
                setField(e.target.value as 'executive' | 'crmExecutive')
                setTo('')
              }}
            >
              <option value="executive">Project Executive</option>
              <option value="crmExecutive">CRM Executive</option>
            </Select>
          </Field>
          <Field label="New assignee">
            <Select value={to} onChange={(e: Ev) => setTo(e.target.value)}>
              <option value="">Select</option>
              {(field === 'executive' ? pes : crms).items
                .filter((x) => x.employeeId !== r[field === 'executive' ? 'executiveId' : 'crmExecutiveId'] && x.name !== r[field])
                .map((x) => (
                  <option key={x.employeeId} value={x.employeeId}>
                    {x.name} · {x.employeeId}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
      ) : null}
      {m.label ? (
        <Field label={m.label} required={m.required}>
          <Textarea value={text} onChange={(e: Ev) => setText(e.target.value)} />
        </Field>
      ) : null}
      {dialog.kind === 'approve' ? (
        <p className="mt-2 text-label text-muted">
          Syncs: Site Setup & Signage, Assets Delivery and 1st Transaction steps in the Site Master (only when the approved data is
          complete).
        </p>
      ) : null}
    </Modal>
  )
}
