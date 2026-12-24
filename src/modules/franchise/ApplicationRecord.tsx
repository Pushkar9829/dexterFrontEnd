import { textOrNone as str } from '@/lib/helpers'
import { accessCanChain, ownEntryOk } from '@/lib/access'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { apiEnabled, del, get, post } from '@/lib/api'
import { getSession, isNetworkCrm } from '@/lib/auth'
import {
  applicationLoader,
  deleteApplication,
  getApplication,
  refreshApplication,
  setStatus as setStatusLocal,
  useApplications,
} from '@/data/applicationStore'
import { emptyForm, imagesOf, type Application, type ApplicationForm } from '@/data/applications'
import { ApplicationWizard } from './ApplicationWizard'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  LinkButton,
  CRISP_SCOPE,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DetailList,
  EmptyState,
  ErrorState,
  Loading,
  Modal,
  PageHeader,
} from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { KycReview } from './Kyc'
import { AppDocuments, GstCard, type AppGst } from './ApplicationDocs'
import { ApplicantLink, ApplicantState } from './ApplicantLink'
import { KYC_LABEL, maskTail, message, useRights, type AppStatus, type KycCase } from './shared'

// Application record: what was applied for, the KYC review in place, decisions and history.
// API: /onboarding/applications/:id (+ /status, /decision, /provision, DELETE for drafts) and /onboarding/kyc/:caseId.

type ApiApplication = {
  appId: string
  applicantName: string
  applicantEmail?: string
  type: Application['type']
  status: AppStatus
  form: Partial<ApplicationForm> & Record<string, unknown>
  state?: string
  city?: string
  source?: string
  kycCaseId?: string
  decision?: { by: string; at: string; reason?: string }
  network?: {
    frId: string
    siteIds: string[]
    skipped: { reason: string }[]
    at: string
    by: string
    installation?: { siteId: string; atmId: string; installId?: string; at: string; by: string; pending?: unknown }
  }
  adminApproval?: { by: string; at: string; note?: string }
  gst?: AppGst
  history?: { at: string; by: string; from?: AppStatus; to: AppStatus; note?: string }[]
  createdBy?: string
  /** Registered by this SMF / MF; not set = entered by Dexter. */
  orgId?: string
  orgName?: string
  createdByName?: string
  checked?: { by: string; orgName: string; at: string; note?: string }
  submittedAt?: string
  /** The applicant fills in the form by link: open until filled or expired. */
  applicantLink?: { by: string; createdAt: string; expiresAt: string; filledAt?: string }
  createdAt?: string
  updatedAt?: string
}

export default function ApplicationRecord() {
  const { appId = '' } = useParams()
  const id = decodeURIComponent(appId)
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const net = isNetworkCrm() // an SMF / MF registers and checks; Dexter decides
  const allow = useRights('Onboarding')
  const store = useApplications() // keeps the shared store (used by the form) in step
  // Without a backend (mock mode) the record reads the current app's application store and acts through its
  // setStatus / deleteApplication, as the current screens do.
  const app = useApi(
    () => {
      if (apiEnabled) return get<ApiApplication>(`/onboarding/applications/${encodeURIComponent(id)}`)
      const x = getApplication(id)
      if (!x) return Promise.reject(new Error(`Application ${id} was not found in this browser's demo data.`))
      return Promise.resolve<ApiApplication>({
        appId: x.id,
        applicantName: x.applicantName,
        applicantEmail: x.applicantEmail,
        type: x.type,
        status: x.status,
        form: x.form as ApiApplication['form'],
        state: x.form?.state,
        city: x.form?.city,
        submittedAt: x.submittedAt,
        updatedAt: x.updatedAt,
      })
    },
    apiEnabled ? [id] : [id, store],
  )
  const kyc = useApi(
    () => (app.data?.kycCaseId ? get<KycCase>(`/onboarding/kyc/${encodeURIComponent(app.data.kycCaseId)}`) : Promise.resolve(null)),
    [app.data?.kycCaseId],
  )
  const [wizard, setWizard] = useState(false)
  const [invite, setInvite] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [reasonFor, setReasonFor] = useState<'reject' | 'delete' | 'return' | 'checkReturn' | null>(null)
  const [confirm, setConfirm] = useState<null | { key: string; title: string; text: string; label: string; run: () => Promise<unknown> }>(
    null,
  )
  const tab = params.get('tab') || 'overview'

  if (app.error && !app.data)
    return (
      <div>
        <PageHeader title={id} breadcrumbs={[{ label: 'Applications', to: '/franchise/registrations' }]} />
        <ErrorState message={app.error} onRetry={app.reload} />
      </div>
    )
  if (!app.data) return <Loading />
  const a = app.data
  const f = a.form ?? {}
  const enc = encodeURIComponent(a.appId)
  // Only the case this application points to (never the previously loaded one while a new case id loads).
  const kycCase = kyc.data && kyc.data.caseId === a.kycCaseId ? kyc.data : null

  const sync = () => {
    app.reload()
    kyc.reload()
    if (apiEnabled) refreshApplication(a.appId).catch(() => undefined)
  }
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      setConfirm(null)
      setReasonFor(null)
      sync()
    } catch (e) {
      toast.error('Could not update the application', message(e))
    } finally {
      setBusy(null)
    }
  }
  const setStatusTo = (status: 'Under review' | 'KYC pending' | 'Draft', note?: string) =>
    apiEnabled ? post(`/onboarding/applications/${enc}/status`, { status, note }) : Promise.resolve(setStatusLocal([a.appId], status, note))
  const check = (ok: boolean, note?: string) => post(`/onboarding/applications/${enc}/check`, { ok, note })
  const decision = (d: 'Approved' | 'Rejected', reason?: string) =>
    apiEnabled
      ? post(`/onboarding/applications/${enc}/decision`, { decision: d, reason })
      : Promise.resolve(setStatusLocal([a.appId], d, reason))

  // The form wants the shared store's copy (it carries the full bank account number; the record shows it masked).
  const wizardApp: Application =
    getApplication(a.appId) ??
    ({
      id: a.appId,
      applicantName: a.applicantName,
      applicantEmail: a.applicantEmail || '—',
      type: a.type,
      status: a.status,
      submittedAt: String(a.submittedAt ?? a.createdAt ?? ''),
      updatedAt: String(a.updatedAt ?? ''),
      form: { ...emptyForm(), ...f, images: imagesOf((f as Partial<ApplicationForm>).images) } as ApplicationForm,
    } as Application)

  /** UAT 06.12 §16–18: the checker (Admin, not the maker) verifies the data and documents; only then may KYC start. */
  const adminApprove = {
    key: 'kyc',
    title: 'Verify & approve the application',
    text: 'You confirm the application data and documents are correct. The application moves to KYC pending and its KYC case is unlocked for verification. The maker of the application cannot approve it.',
    label: 'Verify & approve',
    run: () => setStatusTo('KYC pending', 'Data and documents verified by admin'),
  }
  // Mock mode has no KYC link on applications and no server check, so approval is not held back there (current app).
  const kycApproved = !apiEnabled || kycCase?.status === 'Approved'
  const docsGiven = Array.isArray(f.documents) ? (f.documents as { status?: string }[]).filter((d) => d?.status === 'Yes').length : 0
  const isMaster = a.type !== 'Franchise'
  /** Maker-checker (server: assertNotOwnRecord): the user who created the application cannot approve, return or reject it. */
  const isMaker = !ownEntryOk('franchise.registrations.application') && !!a.createdBy && a.createdBy === getSession()?.userId
  const decide = (r: Parameters<typeof allow>[0]) => allow(r) && !isMaker
  // steps of the approval chain of a registration (Access control › Approval chains)
  const adminStep = accessCanChain('franchise.registrations.application', 'Admin', () => allow('Approve')) && !isMaker
  const finalStep = accessCanChain('franchise.registrations.application', 'Decision', () => allow('Approve')) && !isMaker

  return (
    <div data-crisp-page className={CRISP_SCOPE}>
      <PageHeader
        title={a.applicantName}
        breadcrumbs={[{ label: 'Applications', to: '/franchise/registrations' }]}
        meta={
          <>
            <StatusBadge value={a.status} />
            <Badge tone="indigo">{a.type}</Badge>
            {a.status === 'Draft' ? <ApplicantState link={a.applicantLink} /> : null}
          </>
        }
        actions={
          <>
            {a.status === 'Draft' ? (
              <>
                {allow('Delete') || allow('Edit') ? (
                  <Button variant="danger-outline" size="sm" icon="trash" onClick={() => setReasonFor('delete')}>
                    Delete draft
                  </Button>
                ) : null}
                {apiEnabled && allow('Edit') ? (
                  <Button variant="brand-outline" size="sm" icon="send" onClick={() => setInvite(true)}>
                    Send to applicant
                  </Button>
                ) : null}
                {allow('Edit') ? (
                  <Button variant="edit-outline" size="sm" icon="edit" onClick={() => setWizard(true)}>
                    Resume draft
                  </Button>
                ) : (
                  <Button variant="brand-outline" size="sm" icon="eye" onClick={() => setWizard(true)}>
                    View draft
                  </Button>
                )}
              </>
            ) : (
              <Button variant="brand-outline" size="sm" icon="eye" onClick={() => setWizard(true)}>
                View full form
              </Button>
            )}
            {a.status === 'Under review' && net && allow('Edit') && !isMaker ? (
              <>
                <Button variant="edit-outline" size="sm" icon="arrowLeft" onClick={() => setReasonFor('checkReturn')}>
                  Return for correction
                </Button>
                {!a.checked ? (
                  <Button
                    variant="success-outline"
                    size="sm"
                    icon="check"
                    onClick={() =>
                      setConfirm({
                        key: 'check',
                        title: 'Mark as checked',
                        text: 'You confirm the entries and documents are correct. Dexter then approves the application.',
                        label: 'Mark as checked',
                        run: () => check(true),
                      })
                    }
                  >
                    Mark as checked
                  </Button>
                ) : null}
              </>
            ) : null}
            {a.status === 'Rejected' && allow('Edit') ? (
              <Button
                variant="edit-outline"
                size="sm"
                icon="refresh"
                loading={busy === 'reopen'}
                onClick={() =>
                  setConfirm({
                    key: 'reopen',
                    title: 'Reopen for review',
                    text: 'The application goes back to Under review.',
                    label: 'Reopen',
                    run: () => setStatusTo('Under review', 'Reopened'),
                  })
                }
              >
                Reopen for review
              </Button>
            ) : null}
            {a.status === 'KYC pending' && allow('Edit') && !net ? (
              <Button
                variant="edit-outline"
                size="sm"
                icon="arrowLeft"
                onClick={() =>
                  setConfirm({
                    key: 'return',
                    title: 'Return to review',
                    text: 'The application goes back to Under review. The KYC case stays open.',
                    label: 'Return to review',
                    run: () => setStatusTo('Under review', 'Returned to review'),
                  })
                }
              >
                Return to review
              </Button>
            ) : null}
            {isMaker && (a.status === 'Under review' || a.status === 'KYC pending') && allow('Approve') ? (
              <Badge tone="amber">You created this application — another user approves it</Badge>
            ) : null}
            {(a.status === 'Under review' || a.status === 'KYC pending') && decide('Reject') ? (
              <Button variant="danger-outline" size="sm" icon="x" onClick={() => setReasonFor('reject')}>
                Reject
              </Button>
            ) : null}
            {a.status === 'Under review' && adminStep ? (
              <Button variant="edit-outline" size="sm" icon="arrowLeft" onClick={() => setReasonFor('return')}>
                Return for correction
              </Button>
            ) : null}
            {a.status === 'Under review' && adminStep ? (
              <Button variant="success-outline" size="sm" icon="check" onClick={() => setConfirm(adminApprove)}>
                Verify &amp; approve
              </Button>
            ) : null}
            {apiEnabled &&
            (a.status === 'KYC pending' || a.status === 'Approved') &&
            a.type === 'Franchise' &&
            !a.network?.siteIds?.length &&
            !net &&
            allow('Edit') ? (
              // client 09.12.2026: site installation is started in Projects › Site installation
              <Button
                variant="brand-outline"
                size="sm"
                icon="building"
                onClick={() =>
                  navigate(`/projects/installation/new?site=${encodeURIComponent(typeof f.siteNumber === 'string' ? f.siteNumber : '')}`)
                }
              >
                Start site installation
              </Button>
            ) : null}
            {a.status === 'KYC pending' && finalStep ? (
              <Button
                variant="success-outline"
                size="sm"
                icon="check"
                disabled={!kycApproved}
                onClick={() =>
                  setConfirm({
                    key: 'approve',
                    title: 'Approve application',
                    text: a.network?.frId
                      ? `Final approval. Franchise ${a.network.frId}${a.network.siteIds?.length ? ` and site ${a.network.siteIds.join(', ')}` : ''} already exist from the site installation.`
                      : 'The franchise (and, for a unit franchise with Site ID and ATM ID, its site) is created in the network with status Pending Approval.',
                    label: 'Approve',
                    run: () => decision('Approved'),
                  })
                }
              >
                Approve
              </Button>
            ) : null}
            {apiEnabled && a.status === 'Approved' && !a.network?.frId && allow('Approve') ? (
              <Button
                size="sm"
                icon="building"
                loading={busy === 'provision'}
                onClick={() => act('provision', () => post(`/onboarding/applications/${enc}/provision`), 'Network records created')}
              >
                Create network records
              </Button>
            ) : null}
          </>
        }
      />
      {a.status === 'Draft' && a.history?.length && a.history[a.history.length - 1]?.from === 'Under review' ? (
        <Alert tone="warning" className="mb-3" title={`Returned for correction by ${a.history[a.history.length - 1]!.by}`}>
          {a.history[a.history.length - 1]!.note} — correct the form and submit again.
        </Alert>
      ) : null}
      {a.status === 'Rejected' && a.decision ? (
        <Alert tone="error" className="mb-3" title={`Rejected by ${a.decision.by}, ${fmtDateTime(a.decision.at)}`}>
          {a.decision.reason}
        </Alert>
      ) : null}
      {a.status !== 'Approved' && a.network?.installation ? (
        <Alert
          tone={a.network.installation.installId ? 'info' : 'warning'}
          className="mb-3"
          title={
            a.network.installation.installId
              ? 'Site installation in progress (KYC continues in parallel)'
              : 'Site created — installation locked until the LOI is verified'
          }
        >
          Site{' '}
          <Link className="font-medium underline" to={`/projects/site-master/${encodeURIComponent(a.network.installation.siteId)}`}>
            {a.network.installation.siteId}
          </Link>{' '}
          · ATM {a.network.installation.atmId} · franchise{' '}
          <Link className="font-medium underline" to={`/franchise/master-data/${encodeURIComponent(a.network.frId)}`}>
            {a.network.frId}
          </Link>{' '}
          (Pending Approval)
          {a.network.installation.installId ? (
            <>
              {' '}
              · installation{' '}
              <Link className="font-medium underline" to={`/projects/installation/${encodeURIComponent(a.network.installation.installId)}`}>
                {a.network.installation.installId}
              </Link>
            </>
          ) : (
            <> · installation opens automatically once Legal verifies the signed LOI (Legal › LOI)</>
          )}{' '}
          · started by {a.network.installation.by}, {fmtDateTime(a.network.installation.at)}
        </Alert>
      ) : null}
      {a.status === 'Approved' && a.network?.frId ? (
        <Alert tone="success" className="mb-3" title="Approved and added to the network">
          Franchise{' '}
          <Link className="font-medium underline" to={`/franchise/master-data/${encodeURIComponent(a.network.frId)}`}>
            {a.network.frId}
          </Link>
          {a.network.siteIds?.length ? ` · sites ${a.network.siteIds.join(', ')}` : ''}
          {a.network.skipped?.length ? ` · not created: ${a.network.skipped.map((s) => s.reason).join('; ')}` : ''}
        </Alert>
      ) : null}

      <Tabs
        chips
        param="tab"
        tabs={[
          { value: 'overview', label: 'Application' },
          { value: 'documents', label: 'Documents' },
          { value: 'kyc', label: kycCase ? `KYC · ${KYC_LABEL[kycCase.status]}` : 'KYC' },
          { value: 'history', label: 'History', count: a.history?.length ?? 0 },
        ]}
      />

      {tab === 'overview' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="Applicant" icon="user" />
            <DetailList
              items={[
                { label: 'Franchise name', value: str(f.franchiseName) ?? a.applicantName },
                { label: 'Applicant type', value: a.type },
                isMaster ? { label: 'Category', value: str(f.franchiseCategory) } : null,
                isMaster ? { label: 'Legal business name', value: str(f.legalBusinessName) } : null,
                { label: 'Business type', value: str(f.businessType) ?? str(f.applicantType) },
                { label: 'Contact number', value: str(f.contactNumber) },
                { label: 'Alternate number', value: str(f.alternateNumber) },
                { label: 'Email', value: str(f.email) ?? a.applicantEmail },
                {
                  label: 'Correspondence address',
                  value: [f.corrAddress, f.corrDistrict, f.corrState, f.corrPin].filter(Boolean).join(', ') || undefined,
                },
                { label: 'Source', value: a.source ?? str(f.applicationSource) },
                { label: 'Created by', value: a.orgName ? `${a.createdByName ?? a.createdBy} · ${a.orgName}` : a.createdBy },
                a.orgName
                  ? {
                      label: 'Checked by',
                      value: a.checked ? `${a.checked.by} · ${a.checked.orgName}, ${fmtDateTime(a.checked.at)}` : 'Not checked yet',
                    }
                  : null,
              ]}
            />
          </Card>
          <Card>
            <CardHeader title={isMaster ? 'Territory' : 'Site'} icon="mapPin" />
            <DetailList
              items={
                isMaster
                  ? [
                      { label: 'Parent franchise ID', value: str(f.parentFranchiseId) ?? str(f.masterFranchiseId) },
                      { label: 'Territory type', value: str(f.territoryType) },
                      { label: 'State', value: str(f.state) ?? a.state },
                      { label: 'Region / zone', value: str(f.regionZone) },
                      { label: 'District', value: str(f.district) ?? a.city },
                      { label: 'Tehsil / block', value: str(f.tehsilBlock) },
                      { label: 'Operational territory', value: str(f.proposedOperationalTerritory) },
                      { label: 'Exclusivity', value: str(f.territoryExclusivity) },
                    ]
                  : [
                      { label: 'Site name', value: str(f.siteName) },
                      { label: 'Site ID', value: str(f.siteNumber) },
                      { label: 'Existing ATM ID', value: str(f.existingAtmId) },
                      { label: 'Address', value: str(f.siteAddress) },
                      { label: 'City / district', value: [f.city, f.district].filter(Boolean).join(' / ') || a.city },
                      { label: 'State · PIN', value: [f.state ?? a.state, f.pinCode].filter(Boolean).join(' · ') || undefined },
                      { label: 'Site type · TIS', value: [f.siteType, f.tisType].filter(Boolean).join(' · ') || undefined },
                      { label: 'Project · plan', value: [f.projectType, f.plan].filter(Boolean).join(' · ') || undefined },
                      { label: 'RBI category', value: str(f.rbiCategory) },
                    ]
              }
            />
          </Card>
          <Card>
            <CardHeader title="Bank" icon="landmark" />
            <DetailList
              items={[
                { label: 'Bank', value: str(f.bankName) },
                { label: 'Branch', value: str(f.branchName) },
                // Masked as on the current review page (•••• + last 4); the full number stays in the form.
                {
                  label: 'Account number',
                  value: str(f.accountNumber) ? <span className="tabular-nums">{maskTail(String(f.accountNumber))}</span> : undefined,
                },
                { label: 'IFSC', value: str(f.ifsc) ? <span className="tabular-nums">{String(f.ifsc)}</span> : undefined },
                { label: 'Name on cheque', value: str(f.nameOnCheque) },
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Sourcing and documents" icon="fileText" />
            <DetailList
              items={[
                !isMaster ? { label: 'Documents attached', value: `${docsGiven} marked as provided` } : null,
                {
                  label: 'Sourced by',
                  value: str(f.sourcedBy)
                    ? `${f.sourcedBy}${f.sourcedByCode ? ` · ${f.sourcedByType ?? ''} ${f.sourcedByCode}` : ''}`
                    : undefined,
                },
                { label: 'GST / MSME', value: str(f.gstMsmeType) },
                { label: 'Sourcing code', value: str(f.sourcingCode) },
                {
                  label: 'KYC case',
                  value:
                    a.kycCaseId && net ? (
                      a.kycCaseId
                    ) : a.kycCaseId ? (
                      <Link className="text-brand-700 hover:underline" to={`/franchise/kyc/${encodeURIComponent(a.kycCaseId)}`}>
                        {a.kycCaseId}
                      </Link>
                    ) : (
                      'Opens when the application is submitted'
                    ),
                },
              ]}
            />
            <div className="flex flex-wrap gap-2 border-t border-line px-4 py-2">
              <Button size="sm" variant="brand-outline" icon="eye" onClick={() => setWizard(true)}>
                {a.status === 'Draft' && allow('Edit') ? 'Resume the form' : 'See every section of the form'}
              </Button>
              <LinkButton to="?tab=documents" size="sm" variant="brand-outline" icon="file">
                All uploaded documents
              </LinkButton>
            </div>
          </Card>
          {a.status !== 'Draft' ? <GstCard appId={a.appId} gst={a.gst} formGstin={str(f.gstin)} onChanged={sync} /> : null}
        </div>
      ) : null}

      {tab === 'documents' ? <AppDocuments appId={a.appId} form={f} /> : null}

      {tab === 'kyc' ? (
        !a.kycCaseId ? (
          <Card>
            <EmptyState
              icon="checkCircle"
              title="No KYC case yet"
              description={
                a.status === 'Under review'
                  ? 'Approving the application (Verify & approve) opens its KYC case for verification.'
                  : 'The KYC case opens when the application is submitted.'
              }
              action={
                a.status === 'Under review' && adminStep ? (
                  <Button variant="success-outline" size="sm" icon="check" onClick={() => setConfirm(adminApprove)}>
                    Verify &amp; approve
                  </Button>
                ) : null
              }
            />
          </Card>
        ) : kyc.error && !kycCase ? (
          <ErrorState message={kyc.error} onRetry={kyc.reload} />
        ) : !kycCase ? (
          <Loading />
        ) : (
          <>
            <p className="mb-3 flex items-center gap-2 text-xs text-muted">
              <StatusBadge value={kycCase.status} label={KYC_LABEL[kycCase.status]} />
              Case{' '}
              {net ? (
                kycCase.caseId
              ) : (
                <Link className="text-brand-700 hover:underline" to={`/franchise/kyc/${encodeURIComponent(kycCase.caseId)}`}>
                  {kycCase.caseId}
                </Link>
              )}
            </p>
            <KycReview key={kycCase.caseId} k={kycCase} onChange={kyc.setData} onDecided={() => app.reload()} />
          </>
        )
      ) : null}

      {tab === 'history' ? (
        <Card>
          <CardHeader title="Status history" icon="history" />
          {a.history?.length ? (
            <ul className="divide-y divide-line">
              {[...a.history].reverse().map((h, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-body">
                  <span className="w-32 shrink-0 text-muted">{fmtDateTime(h.at)}</span>
                  <span className="flex items-center gap-1">
                    {h.from ? <StatusBadge value={h.from} /> : null}
                    {h.from ? '→' : null}
                    <StatusBadge value={h.to} />
                  </span>
                  <span className="min-w-0 flex-1 text-ink-soft">{h.note}</span>
                  <span className="text-muted">{h.by}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              icon="history"
              title="No status changes yet"
              description="Submitting, KYC, approval and rejection steps are listed here."
            />
          )}
        </Card>
      ) : null}

      {confirm ? (
        <Modal
          title={confirm.title}
          onClose={busy ? undefined : () => setConfirm(null)}
          size="sm"
          footer={
            <>
              <Button variant="danger-outline" icon="x" onClick={() => setConfirm(null)} disabled={!!busy}>
                Cancel
              </Button>
              <Button loading={busy === confirm.key} onClick={() => act(confirm.key, confirm.run, `${confirm.label} · ${a.appId}`)}>
                {confirm.label}
              </Button>
            </>
          }
        >
          <p className="text-body text-ink-soft">{confirm.text}</p>
        </Modal>
      ) : null}
      {reasonFor === 'reject' ? (
        <ReasonDialog
          title={`Reject ${a.appId}`}
          description={a.applicantName}
          confirmLabel="Reject"
          label="Rejection reason"
          busy={busy === 'reject'}
          onClose={() => setReasonFor(null)}
          onConfirm={(r) => act('reject', () => decision('Rejected', r), `${a.appId} rejected`)}
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
      {reasonFor === 'return' || reasonFor === 'checkReturn' ? (
        <ReasonDialog
          title={`Return ${a.appId} for correction`}
          description="The application goes back to the maker as a draft with your note. Say what is wrong or missing."
          confirmLabel="Return for correction"
          label="What needs correction"
          busy={busy === 'return'}
          onClose={() => setReasonFor(null)}
          onConfirm={(r) =>
            act(
              'return',
              () => (reasonFor === 'checkReturn' ? check(false, r) : setStatusTo('Draft', r)),
              `${a.appId} returned for correction`,
            )
          }
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
      {reasonFor === 'delete' ? (
        <ReasonDialog
          title={`Delete draft ${a.appId}`}
          description="The draft is removed from the list; the deletion is audited."
          confirmLabel="Delete draft"
          busy={busy === 'delete'}
          onClose={() => setReasonFor(null)}
          onConfirm={async (r) => {
            setBusy('delete')
            try {
              if (apiEnabled) await del(`/onboarding/applications/${enc}`, { reason: r })
              else deleteApplication(a.appId, r)
              toast.success(`Draft ${a.appId} deleted`)
              if (apiEnabled) void applicationLoader.reload()
              navigate('/franchise/registrations')
            } catch (e) {
              toast.error('Could not delete the draft', message(e))
            } finally {
              setBusy(null)
            }
          }}
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
      {invite ? <ApplicantLink app={a} onClose={() => setInvite(false)} onDone={() => app.reload()} /> : null}
      {wizard ? (
        <ApplicationWizard
          key={a.appId}
          app={wizardApp}
          onClose={() => {
            setWizard(false)
            sync()
            setTimeout(sync, 1200) // the form saves in the background
          }}
        />
      ) : null}
    </div>
  )
}
