import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { get, post } from '@/lib/api'
import { StatusBadge } from '@/ds/StatusBadge'
import {
  CRISP_SCOPE,
  LinkButton,
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  Loading,
  PageHeader,
} from '@/ds/ui'
import { Icon } from '@/ds/icons'
import { Tabs } from '@/ds/kit'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDateTime } from '@/lib/dates'
import { CourierAddModal, CourierUpdateModal, MyUploadModal, ReviewModal, ShareRevisionModal, UploadSignedModal } from './DocDialogs'
import { myDocs, myFranchise, mySites, rq, siteFromMine } from './data'
import {
  DOC_META,
  EventsCard,
  FileButton,
  StatusPill,
  ViewOnlyNote,
  day,
  enc,
  errText,
  isOverdue,
  openStored,
  pendingUpload,
  sendReminder,
  sizeLabel,
  useLegalAccess,
  when,
  type CourierEntry,
  type DocVersion,
  type LegalDoc,
  type SignedUpload,
  type SiteRecordResp,
} from './shared'
import { currentVersion } from '@/data/legal'

const PHRASE: Record<string, string> = {
  'Action Required': 'Signed copy pending',
  'Under Review': 'Signed copy under review',
  Approved: 'Signed copy approved',
  'Resubmission Required': 'Resubmission requested',
}

/** Legal document record: details, workflow, files and versions, review, courier and history (one page). */
export default function DocumentRecord() {
  const { siteId = '', docId = '' } = useParams()
  const [params] = useSearchParams()
  const toast = useToast()
  const a = useLegalAccess()
  const fr = a.franchisee
  // Franchise users: GET /my/legal/docs + /my/sites (no audit trail, no courier details are exposed to them).
  const res = useApi(
    () =>
      fr
        ? myDocs().then((all) => {
            const d = all.find((x) => x.docId === docId)
            if (!d) throw new Error('This document is not shared with your franchise')
            return d
          })
        : get<LegalDoc>(`/legal/docs/${enc(docId)}`),
    [docId, fr],
  )
  const site = useApi(
    () =>
      fr
        ? Promise.all([mySites(), myFranchise()]).then(([all, f]) => {
            const x = all.find((y) => y.siteId === siteId)
            return x ? siteFromMine(x, f) : null
          })
        : get<SiteRecordResp>(`/legal/sites/${enc(siteId)}`).then((r) => r.site),
    [siteId, fr],
  )
  const [dialog, setDialog] = useState<null | 'upload' | 'revision' | 'courier' | 'mine'>(null)
  const [review, setReview] = useState<'Approved' | 'Rejected' | null>(null)
  const [courierEdit, setCourierEdit] = useState<CourierEntry | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  // useApi keeps the previous document while the next one loads: showing it would also redirect back to the old document's URL.
  const doc = res.data && res.data.docId === docId ? res.data : null

  if (res.error && !doc) return <ErrorState message={res.error} onRetry={res.reload} />
  if (!doc) return <Loading />
  if (doc.siteId !== siteId)
    return <Navigate to={`/legal/sites/${enc(doc.siteId)}/documents/${enc(doc.docId)}${params.toString() ? `?${params}` : ''}`} replace />

  const m = DOC_META[doc.kind]
  const cur = currentVersion(doc)
  const pending = pendingUpload(doc)
  const events = doc.events ?? []
  const s = site.data && site.data.siteId === siteId ? site.data : null
  const signatory = s?.signatory ?? s?.franchiseName ?? 'the franchisee'
  const canSubmit = (doc.status === 'Action Required' || doc.status === 'Resubmission Required') && !doc.locked
  const reload = () => res.reload()
  const replaced = (d: LegalDoc) => {
    setDialog(null)
    setReview(null)
    setCourierEdit(null)
    res.setData({ ...d, events: doc.events })
    res.reload()
  }

  const access = async (kind: 'Viewed' | 'Downloaded') => {
    if (fr) {
      // franchise users can only record views (POST /my/legal/docs/:id/viewed), as in the current app
      if (kind === 'Viewed') await post(`/my/legal/docs/${enc(doc.docId)}/viewed`).catch(() => undefined)
      return
    }
    await post(`/legal/docs/${enc(doc.docId)}/access`, { kind, source: 'Workspace' }).catch(() => undefined)
  }
  const view = async (v: DocVersion = cur) => {
    setBusy('view')
    try {
      await access('Viewed')
      const ok = await openStored(v.fileId)
      if (!ok) toast.info('No stored file for this version', 'The view is recorded in the history.')
      reload()
    } catch (e) {
      toast.error('Could not open the file', errText(e))
    } finally {
      setBusy(null)
    }
  }
  const remind = async () => {
    setBusy('remind')
    try {
      const r = await sendReminder(doc.docId)
      toast.success('Reminder sent', `${r.sent} franchisee app user${r.sent === 1 ? '' : 's'} notified.`)
      reload()
    } catch (e) {
      toast.error('Reminder failed', errText(e))
    } finally {
      setBusy(null)
    }
  }
  const esign = async (refresh: boolean) => {
    setBusy('esign')
    try {
      const d = await post<LegalDoc & { signingUrl?: string }>(`/legal/docs/${enc(doc.docId)}/esign${refresh ? '/refresh' : ''}`)
      toast.success(
        refresh ? `e-Sign status: ${d.esign?.status ?? 'unchanged'}` : 'e-Sign requested',
        d.signingUrl ? 'Signing link sent to the authorised signatory.' : undefined,
      )
      reload()
    } catch (e) {
      toast.error('e-Sign failed', errText(e))
    } finally {
      setBusy(null)
    }
  }

  const steps = workflowSteps(doc, signatory)

  return (
    <div data-crisp-page className={`flex min-h-0 flex-1 flex-col ${CRISP_SCOPE}`}>
      <PageHeader
        breadcrumbs={[
          { label: 'Legal documents', to: rq('/legal/documents', a.report) },
          { label: 'Legal sites', to: rq('/legal/sites', a.report) },
          { label: doc.siteId, to: rq(`/legal/sites/${enc(doc.siteId)}`, a.report) },
        ]}
        title={`${m.title} · ${doc.version}`}
        meta={<StatusPill status={doc.status} />}
        actions={
          <>
            <Button variant="brand-outline" size="sm" icon="eye" loading={busy === 'view'} onClick={() => view()}>
              View
            </Button>
            {/* client 14.12.2026: no download option for legal documents (view only). */}
            {a.edit && canSubmit ? (
              <Button variant="secondary" size="sm" icon="bell" loading={busy === 'remind'} onClick={remind}>
                Send reminder
              </Button>
            ) : null}
            {a.edit && doc.kind === 'AGR' && doc.status !== 'Approved' && doc.esign?.status !== 'Requested' ? (
              <Button variant="secondary" size="sm" icon="edit" loading={busy === 'esign'} onClick={() => esign(false)}>
                Request e-sign
              </Button>
            ) : null}
            {a.edit ? (
              // Under review too: the dialog explains and confirms that the waiting signed copy is superseded.
              <Button
                variant="secondary"
                size="sm"
                icon="refresh"
                onClick={() => setDialog('revision')}
                title={doc.status === 'Under Review' ? 'Supersedes the signed copy waiting for review' : undefined}
              >
                Share revision
              </Button>
            ) : null}
            {a.create && canSubmit ? (
              <Button size="sm" icon="plus" onClick={() => setDialog('upload')}>
                Upload signed copy
              </Button>
            ) : null}
            {fr && canSubmit && !a.report ? (
              <Button size="sm" icon="send" onClick={() => setDialog('mine')}>
                Submit signed copy
              </Button>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />

      {doc.status === 'Under Review' && pending ? (
        <Alert
          tone="info"
          className="mb-3"
          title="Signed copy waiting for review"
          action={
            a.approveDoc || a.reject ? (
              <span className="flex shrink-0 gap-2">
                {a.approveDoc ? (
                  <Button size="sm" variant="success-outline" icon="check" onClick={() => setReview('Approved')}>
                    Approve
                  </Button>
                ) : null}
                {a.reject ? (
                  <Button size="sm" variant="danger-outline" icon="x" onClick={() => setReview('Rejected')}>
                    Reject
                  </Button>
                ) : null}
              </span>
            ) : null
          }
        >
          {pending.file} · {sizeLabel(pending.sizeKb)} · uploaded by {pending.by || '—'} on {when(pending.uploadedAt)} (
          {pending.source ?? 'Workspace'}). The person who uploaded it cannot review it.
        </Alert>
      ) : null}
      {doc.status === 'Resubmission Required' && doc.feedback ? (
        <Alert tone="warning" className="mb-3" title="Resubmission requested">
          {doc.feedback}
        </Alert>
      ) : null}
      {isOverdue(doc) ? (
        <Alert tone="error" className="mb-3">
          The signed copy was due on {day(doc.dueDate)}.
        </Alert>
      ) : null}

      <Tabs
        chips
        param="tab"
        tabs={[
          { value: 'overview', label: 'Overview' },
          { value: 'files', label: 'Files and versions', count: doc.versions.length + doc.uploads.length },
          ...(fr
            ? []
            : [
                { value: 'courier', label: 'Courier', count: doc.couriers?.length ?? 0 },
                { value: 'history', label: 'History', count: events.length },
              ]),
        ]}
      />
      <TabBody
        doc={doc}
        params={params}
        overview={
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card>
              <CardHeader title="Document details" icon="fileText" description={PHRASE[doc.status]} />
              <DetailList
                items={[
                  { label: 'Document ID', value: <span className="tabular-nums">{doc.docId}</span> },
                  {
                    label: 'Site ID',
                    value: (
                      <Link to={rq(`/legal/sites/${enc(doc.siteId)}`, a.report)} className="text-brand-700 hover:underline">
                        {doc.siteId}
                      </Link>
                    ),
                  },
                  { label: 'ATM ID', value: doc.atmId || 'Pending (Tech live)' },
                  {
                    label: 'Franchise',
                    value: fr ? (
                      s ? (
                        `${s.franchiseName ?? ''} · ${s.frId}`
                      ) : null
                    ) : doc.frId ? (
                      <Link to={rq(`/franchise/master-data/${enc(doc.frId)}`, a.report)} className="text-brand-700 hover:underline">
                        {s?.franchiseName ? `${s.franchiseName} · ${doc.frId}` : doc.frId}
                      </Link>
                    ) : null,
                  },
                  { label: 'Authorised signatory', value: s?.signatory },
                  { label: 'Location', value: s ? [s.location, s.district, s.state].filter(Boolean).join(', ') : null },
                  { label: 'Document owner', value: cur?.createdBy },
                  { label: 'Version', value: doc.version },
                  { label: 'Created on', value: when(cur?.createdAt) },
                  { label: 'Shared on', value: when(cur?.sharedAt) },
                  {
                    label: doc.status === 'Approved' ? 'Approved on' : 'Signed copy due',
                    value: doc.status === 'Approved' ? when(doc.approvedAt) : day(doc.dueDate),
                  },
                  doc.esign
                    ? {
                        label: 'e-Sign',
                        value: (
                          <span className="flex flex-wrap items-center gap-2">
                            <Badge tone={doc.esign.status === 'Signed' ? 'success' : 'info'}>{doc.esign.status}</Badge>
                            <span className="text-xs text-muted">
                              Request {doc.esign.requestId} · {doc.esign.requestedBy} · {when(doc.esign.requestedAt)}
                            </span>
                            <Button size="sm" variant="secondary" icon="refresh" loading={busy === 'esign'} onClick={() => esign(true)}>
                              Refresh
                            </Button>
                          </span>
                        ),
                      }
                    : null,
                ]}
              />
            </Card>
            <div className="flex flex-col gap-4">
              <Card>
                <CardHeader title="Workflow" icon="listChecks" />
                <ol className="space-y-3 px-4 py-3">
                  {steps.map((st) => (
                    <li key={st.title} className="flex gap-3">
                      <span
                        className={
                          st.s === 'done'
                            ? 'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-success-50 text-success-700'
                            : st.s === 'alert'
                              ? 'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-danger-50 text-danger-700'
                              : st.s === 'active'
                                ? 'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-info-50 text-info-700'
                                : 'grid h-6 w-6 shrink-0 place-items-center rounded-full bg-sunken text-muted'
                        }
                      >
                        <Icon name={st.s === 'done' ? 'check' : st.s === 'alert' ? 'alertTriangle' : 'clock'} size={13} />
                      </span>
                      <span>
                        <span className="block text-body font-medium text-ink">{st.title}</span>
                        <span className="block text-xs text-muted">{st.sub}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>
              <Card>
                <CardHeader title="Instructions sent to the franchisee" icon="message" />
                <div className="space-y-2 px-4 py-3 text-body">
                  <p className="text-ink">{doc.instructions || '—'}</p>
                  {!canSubmit ? (
                    <p className="text-xs text-muted">
                      No reminder needed: {doc.status === 'Approved' ? 'document approved' : 'submission under review'}.
                    </p>
                  ) : null}
                </div>
              </Card>
            </div>
          </div>
        }
        files={<FilesTab doc={doc} onView={view} canDownload={a.download} params={params} showHistory={!fr} />}
        courier={fr ? null : <CourierTab doc={doc} canEdit={a.edit} onAdd={() => setDialog('courier')} onUpdate={setCourierEdit} />}
        history={
          fr ? null : (
            <EventsCard
              events={events}
              exportName={`${doc.docId}-history`}
              initialVersion={params.get('version') ?? ''}
              docLabel={m.short}
            />
          )
        }
      />
      <p className="mt-3 flex items-center gap-1.5 text-caption text-muted">
        <Icon name="shield" size={12} /> Every view, download, upload, share and review decision is recorded. Original files cannot be
        overwritten.
      </p>

      <UploadSignedModal
        open={dialog === 'upload'}
        kind={doc.kind}
        siteRef={doc.siteId}
        onClose={() => setDialog(null)}
        onDone={replaced}
      />
      <ShareRevisionModal doc={doc} open={dialog === 'revision'} onClose={() => setDialog(null)} onDone={replaced} />
      <CourierAddModal doc={doc} open={dialog === 'courier'} onClose={() => setDialog(null)} onDone={replaced} />
      <CourierUpdateModal doc={doc} entry={courierEdit} onClose={() => setCourierEdit(null)} onDone={replaced} />
      <ReviewModal doc={doc} decision={review} signatory={s?.signatory} onClose={() => setReview(null)} onDone={replaced} />
      {fr ? (
        <MyUploadModal
          doc={doc}
          open={dialog === 'mine'}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null)
            res.reload()
          }}
        />
      ) : null}
    </div>
  )
}

function TabBody({
  params,
  overview,
  files,
  courier,
  history,
}: {
  doc: LegalDoc
  params: URLSearchParams
  overview: React.ReactNode
  files: React.ReactNode
  courier: React.ReactNode
  history: React.ReactNode
}) {
  const tab = params.get('tab') || 'overview'
  return <>{tab === 'files' ? files : tab === 'courier' && courier ? courier : tab === 'history' && history ? history : overview}</>
}

type Step = { title: string; sub: string; s: 'done' | 'active' | 'todo' | 'alert' }
function workflowSteps(doc: LegalDoc, signatory: string): Step[] {
  const cur = currentVersion(doc)
  const up = doc.uploads.filter((u) => u.version === doc.version).pop()
  return [
    { title: 'Original prepared', sub: `${cur?.createdBy || '—'} · ${when(cur?.createdAt)}`, s: 'done' },
    {
      title: 'Shared with the franchisee',
      sub: cur?.sharedAt ? `${signatory} · ${when(cur.sharedAt)}` : 'Uploaded from the workspace (not shared)',
      s: cur?.sharedAt ? 'done' : 'todo',
    },
    doc.status === 'Action Required'
      ? { title: 'Signed upload pending', sub: `Due ${day(doc.dueDate)}`, s: 'active' }
      : doc.status === 'Resubmission Required'
        ? { title: 'Signed upload rejected', sub: `Resubmission due ${day(doc.dueDate)}`, s: 'alert' }
        : { title: 'Signed upload received', sub: `${up?.by ?? signatory} · ${when(up?.uploadedAt)}`, s: 'done' },
    doc.status === 'Approved'
      ? { title: 'Legal review and approval', sub: `Approved by ${up?.reviewer ?? '—'} · ${when(up?.reviewedAt)}`, s: 'done' }
      : doc.status === 'Under Review'
        ? { title: 'Legal review and approval', sub: 'With the legal team', s: 'active' }
        : { title: 'Legal review and approval', sub: 'Starts after the signed upload', s: 'todo' },
  ]
}

function FilesTab({
  doc,
  onView,
  canDownload,
  params,
  showHistory,
}: {
  doc: LegalDoc
  onView: (v: DocVersion) => void
  canDownload: boolean
  params: URLSearchParams
  showHistory: boolean
}) {
  // keeps the other query values (e.g. ?source=report) on the History link
  const historyLink = (version: string) => {
    const q = new URLSearchParams(params)
    q.set('tab', 'history')
    q.set('version', version)
    return `?${q}`
  }
  const versions = [...doc.versions].reverse()
  const uploads = [...doc.uploads].reverse()
  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden">
        <CardHeader title="Originals" icon="fileText" description="Read-only. A revision supersedes the previous version." />
        <DataTable
          rows={versions}
          rowKey={(v: DocVersion) => v.version}
          minWidth={860}
          columns={[
            { key: 'v', header: 'Version', cell: (v: DocVersion) => <span className="font-medium tabular-nums">{v.version}</span> },
            {
              key: 'f',
              header: 'File',
              cell: (v: DocVersion) => (
                <span className="block max-w-[18rem] truncate" title={v.file}>
                  {v.file}
                </span>
              ),
            },
            {
              key: 'p',
              header: 'Pages',
              align: 'right',
              cell: (v: DocVersion) => <span className="tabular-nums">{v.pages ?? DOC_META[doc.kind].pages}</span>,
            },
            {
              key: 'c',
              header: 'Created',
              cell: (v: DocVersion) => (
                <span className="block text-xs">
                  <span className="block text-ink">{v.createdBy || '—'}</span>
                  <span className="text-muted">{when(v.createdAt)}</span>
                </span>
              ),
            },
            {
              key: 's',
              header: 'Shared',
              cell: (v: DocVersion) => <span className="whitespace-nowrap text-muted">{when(v.sharedAt)}</span>,
            },
            {
              key: 'st',
              header: 'State',
              cell: (v: DocVersion) =>
                v.superseded ? (
                  <span className="block text-xs">
                    <Badge>Superseded {day(v.superseded.on)}</Badge>
                    <span className="mt-0.5 block max-w-[14rem] truncate text-muted" title={v.superseded.reason}>
                      {v.superseded.reason}
                    </span>
                  </span>
                ) : (
                  <Badge tone="brand">Current version</Badge>
                ),
            },
            {
              key: 'a',
              header: 'Actions',
              cell: (v: DocVersion) => (
                <span className="flex gap-1 whitespace-nowrap">
                  <Button size="sm" icon="eye" onClick={() => onView(v)} variant="brand-outline">
                    View
                  </Button>
                  {showHistory ? (
                    <LinkButton to={historyLink(v.version)} size="sm" variant="brand-outline" icon="history">
                      History
                    </LinkButton>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader
          title="Signed uploads"
          icon="file"
          description="Each signed copy is a separate submission; the file cannot be replaced during review."
        />
        <DataTable
          rows={uploads}
          rowKey={(u: SignedUpload) => u.uploadId}
          minWidth={980}
          empty={
            <EmptyState
              icon="file"
              title="Signed version not uploaded yet"
              description="Waiting for the franchisee's submission from the mobile app, or a workspace upload."
            />
          }
          columns={[
            {
              key: 'id',
              header: 'Upload',
              cell: (u: SignedUpload) => (
                <span className="block">
                  <span className="block max-w-[16rem] truncate font-medium text-ink" title={u.file}>
                    {u.file}
                  </span>
                  <span className="text-caption text-muted tabular-nums">
                    {u.uploadId} · {u.version}
                  </span>
                </span>
              ),
            },
            {
              key: 'sz',
              header: 'Size',
              align: 'right',
              cell: (u: SignedUpload) => <span className="tabular-nums">{sizeLabel(u.sizeKb)}</span>,
            },
            {
              key: 'by',
              header: 'Uploaded by',
              cell: (u: SignedUpload) => (
                <span className="block text-xs">
                  <span className="block text-ink">{u.by || '—'}</span>
                  <span className="text-muted">
                    {fmtDateTime(u.uploadedAt)} · {u.source ?? 'Workspace'}
                  </span>
                </span>
              ),
            },
            {
              key: 'dec',
              header: 'Decision',
              cell: (u: SignedUpload) =>
                u.decision ? (
                  <span className="block text-xs">
                    <StatusBadge value={u.decision} />
                    <span className="mt-0.5 block text-muted">
                      {u.reviewer} · {when(u.reviewedAt)}
                    </span>
                    {u.reason ? (
                      <span className="block max-w-[18rem] truncate text-ink-soft" title={u.reason}>
                        “{u.reason}”
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <Badge tone="info" dot>
                    Awaiting review
                  </Badge>
                ),
            },
            {
              key: 'a',
              header: 'Actions',
              cell: (u: SignedUpload) => (canDownload ? <FileButton file={{ fileId: u.fileId, name: u.file }} /> : null),
            },
          ]}
        />
      </Card>
    </div>
  )
}

function CourierTab({
  doc,
  canEdit,
  onAdd,
  onUpdate,
}: {
  doc: LegalDoc
  canEdit: boolean
  onAdd: () => void
  onUpdate: (c: CourierEntry) => void
}) {
  const rows = [...(doc.couriers ?? [])].reverse()
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Originals courier"
        icon="truck"
        description="Physical originals sent to or received from the franchise and the bank."
        action={
          canEdit ? (
            <Button size="sm" variant="secondary" icon="plus" onClick={onAdd}>
              Record dispatch
            </Button>
          ) : null
        }
      />
      <DataTable
        rows={rows}
        rowKey={(c: CourierEntry) => c.courierId}
        minWidth={980}
        empty={
          <EmptyState
            icon="truck"
            title="No courier entries"
            description={canEdit ? 'Record a dispatch when the originals are sent.' : 'Dispatches of the originals show up here.'}
          />
        }
        columns={[
          {
            key: 'd',
            header: 'Direction',
            cell: (c: CourierEntry) => (
              <span className="block">
                <span className="block font-medium text-ink">{c.direction}</span>
                <span className="text-caption text-muted tabular-nums">{c.courierId}</span>
              </span>
            ),
          },
          {
            key: 'c',
            header: 'Courier / AWB',
            cell: (c: CourierEntry) => (
              <span className="block">
                <span className="block text-ink">{c.courier}</span>
                <span className="text-caption text-muted tabular-nums">{c.awb}</span>
              </span>
            ),
          },
          {
            key: 'at',
            header: 'Dispatched',
            cell: (c: CourierEntry) => (
              <span className="block text-xs">
                <span className="block">{day(c.dispatchedAt)}</span>
                <span className="text-muted">{c.by}</span>
              </span>
            ),
          },
          { key: 's', header: 'Status', cell: (c: CourierEntry) => <StatusPill status={c.status} /> },
          {
            key: 'dl',
            header: 'Delivered',
            cell: (c: CourierEntry) => (
              <span className="block text-xs">
                <span className="block">{day(c.deliveredAt)}</span>
                {c.receivedBy ? <span className="text-muted">{c.receivedBy}</span> : null}
              </span>
            ),
          },
          {
            key: 'r',
            header: 'Remark',
            cell: (c: CourierEntry) => (
              <span className="block max-w-[14rem] truncate text-muted" title={c.remark}>
                {c.remark || '—'}
              </span>
            ),
          },
          {
            key: 'a',
            header: 'Actions',
            cell: (c: CourierEntry) =>
              canEdit ? (
                <Button size="sm" variant="edit-outline" icon="edit" onClick={() => onUpdate(c)}>
                  Update status
                </Button>
              ) : null,
          },
        ]}
      />
    </Card>
  )
}

/** /legal/:siteId/documents/:docId/audit → the record's History tab (keeps ?version=). */
export function DocumentAuditRedirect() {
  const { siteId = '', docId = '' } = useParams()
  const [params] = useSearchParams()
  const q = new URLSearchParams(params)
  q.set('tab', 'history')
  return <Navigate to={`/legal/sites/${enc(siteId)}/documents/${enc(docId)}?${q}`} replace />
}
