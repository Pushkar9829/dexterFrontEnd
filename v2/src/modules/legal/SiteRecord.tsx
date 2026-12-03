import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { get, put } from '@/lib/api'
import { downloadCsv } from '@/lib/export'
import { Alert, Badge, Button, Card, CardHeader, DataTable, DetailList, EmptyState, ErrorState, Field, Input, LinkButton, Loading, Modal, PageHeader } from '~/ds/ui'
import { Tabs } from '~/ds/kit'
import { useToast } from '~/ds/useToast'
import { useApi, type Page } from '~/lib/useApi'
import { ShareOriginalModal, UploadSignedModal } from './DocDialogs'
import { invalidateSiteInfo, mySiteRecord, rq, useNetworkIndex } from './data'
import {
  DOC_META, DOC_SEQUENCE, EventsCard, StatusPill, ViewOnlyNote, cardNote, day, docPath, enc, errText, pendingLine, sendReminder, useLegalAccess, when,
  type ChequeRec, type DocKind, type LegalDoc, type LegalEvent, type OtherRec, type PvcRec, type SiteInfo, type SiteRecordResp,
} from './shared'

/** Master site legal record: readiness, documents, site and franchise, registers and activity for one site. */
export default function SiteRecord() {
  const { siteId = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const a = useLegalAccess()
  const fr = a.franchisee
  const link = (path: string) => rq(path, a.report)
  // Tagged with the ref it was loaded for: useApi keeps the previous site while the next one loads (no stale site shown).
  const res = useApi(() => (fr ? mySiteRecord(siteId) : get<SiteRecordResp>(`/legal/sites/${enc(siteId)}`)).then((d) => ({ ref: siteId, d })), [siteId, fr])
  const data = res.data?.ref === siteId ? res.data.d : null
  // franchise users get no audit trail (same as the current app)
  const events = useSiteEvents(data?.site.siteId ?? '', !fr && !!data)
  const net = useNetworkIndex()
  const [dialog, setDialog] = useState<null | { mode: 'upload' | 'share' | 'signatory'; kind?: DocKind }>(null)
  const [reminding, setReminding] = useState(false)
  // Documents whose reminder failed last time: a retry resends only those (cleared when the site changes).
  const [retryIds, setRetryIds] = useState<string[] | null>(null)
  useEffect(() => setRetryIds(null), [siteId])

  // Links from the current app use its tab names (?tab=Site information …): map them to the v2 tabs.
  const rawTab = params.get('tab') ?? ''
  useEffect(() => {
    if (!(rawTab in OLD_TABS)) return
    const q = new URLSearchParams(params)
    if (OLD_TABS[rawTab] === 'summary') q.delete('tab')
    else q.set('tab', OLD_TABS[rawTab])
    setParams(q, { replace: true })
  }, [rawTab]) // eslint-disable-line react-hooks/exhaustive-deps
  const tab = OLD_TABS[rawTab] ?? (rawTab || 'summary')

  if (res.error && !data) return <ErrorState title="Could not load this site" message={res.error} onRetry={res.reload} />
  if (!data) return <Loading />
  const { site, docs, readiness: r } = data
  const evs = events.items
  const fi = net?.get(site.frId)
  const firstVersion = docs.flatMap((d) => d.versions).filter((v) => v.createdAt).sort((x, y) => (x.createdAt ?? '').localeCompare(y.createdAt ?? ''))[0]
  const docDates = docs.flatMap((d) => [...d.versions.flatMap((v) => [v.createdAt, v.sharedAt]), ...d.uploads.flatMap((u) => [u.uploadedAt, u.reviewedAt]), d.updatedAt]).filter((x): x is string => !!x)
  const lastActivity = evs.reduce<string | undefined>((m, e) => (!m || e.at > m ? e.at : m), undefined) ?? docDates.sort().pop()
  const pending = docs.filter((d) => d.status === 'Action Required' || d.status === 'Resubmission Required').sort((x, y) => Number(x.status !== 'Action Required') - Number(y.status !== 'Action Required'))
  const retryDocs = retryIds ? pending.filter((d) => retryIds.includes(d.docId)) : []
  const latest = [...evs].sort((x, y) => y.at.localeCompare(x.at))[0]
  const latestDoc = latest && docs.find((d) => d.docId === latest.ref)
  const signatory = site.signatory ?? site.franchiseName ?? 'the franchisee'
  // "ATM mapped on" comes from the Site Master (atmMappedAt: set on ATM ID changes, backfilled from the change log / creation date).
  const mappedAt = site.atmId ? site.atmMappedAt : null
  const sigValue = <SignatoryValue site={site} canEdit={a.edit} onEdit={() => setDialog({ mode: 'signatory' })} />

  const exportSummary = () => {
    downloadCsv(
      `${site.siteId}-legal-summary`,
      ['Site ID', 'Location', 'Franchise', 'Document', 'Document ID', 'Version', 'Status', 'Note', 'Due'],
      docs.map((d) => [site.siteId, site.location ?? '', site.franchiseName ?? site.frId, DOC_META[d.kind].title, d.docId, d.version, d.status, cardNote(d), d.dueDate ?? '']),
    )
    toast.success('Legal summary exported')
  }
  const remindAll = async () => {
    setReminding(true)
    const targets = retryDocs.length ? retryDocs : pending
    const results = await Promise.allSettled(targets.map((d) => sendReminder(d.docId)))
    const ok = results.filter((x) => x.status === 'fulfilled').length
    const failed = results.find((x): x is PromiseRejectedResult => x.status === 'rejected')
    if (ok) toast.success(`Reminder sent for ${ok} document${ok === 1 ? '' : 's'}`, `To ${signatory}.`)
    if (failed) toast.error('Some reminders failed', errText(failed.reason))
    const failedIds = targets.filter((_, i) => results[i].status === 'rejected').map((d) => d.docId)
    setRetryIds(failedIds.length ? failedIds : null)
    setReminding(false)
    events.reload()
  }
  const done = (d: LegalDoc) => {
    setDialog(null)
    navigate(docPath(d))
  }
  const facts: [string, React.ReactNode, string?][] = [
    ['Franchise tier', fi?.tier],
    ['ATMs in network', fi?.atms != null ? fi.atms.toLocaleString('en-IN') : null],
    ['MF (Master Franchise)', fi ? fi.mf || 'Not under an MF' : null],
    ['ATM mapped on', mappedAt ? day(mappedAt) : null, mappedAt ? `ATM ID ${site.atmId} mapped${site.atmMappedBy ? ` by ${site.atmMappedBy}` : ''} (Site Master)` : 'Not recorded in the Site Master'],
    ['Record owner', firstVersion?.createdBy, 'Who prepared the first original for this site'],
    ['Last activity', lastActivity ? when(lastActivity) : null],
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[
          { label: 'Legal documents', to: link('/legal') },
          { label: 'Sites', to: link('/legal/data') },
        ]}
        title={site.location ? `${site.siteId} · ${site.location}` : site.siteId}
        meta={<StatusPill status={r.compliance} />}
        actions={
          <>
            {a.exportCsv ? (
              <Button variant="secondary" size="sm" icon="download" onClick={exportSummary} disabled={!docs.length}>
                Export summary
              </Button>
            ) : null}
            {a.create ? (
              <>
                <Button variant="secondary" size="sm" icon="send" onClick={() => setDialog({ mode: 'share' })}>
                  Share original
                </Button>
                <Button size="sm" icon="plus" onClick={() => setDialog({ mode: 'upload', kind: r.nextInSequence ?? undefined })}>
                  Upload signed copy
                </Button>
              </>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      <Card className="mb-3 shrink-0">
        <dl className="grid gap-x-4 gap-y-2 px-4 py-3 sm:grid-cols-3 xl:grid-cols-6">
          {facts.map(([label, value, title]) => (
            <div key={label} className="min-w-0" title={title}>
              <dt className="text-[11px] font-medium text-muted">{label}</dt>
              <dd className="truncate text-[13px] text-ink">{value || <span className="text-subtle">—</span>}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Tabs
        param="tab"
        tabs={[
          { value: 'summary', label: 'Legal summary' },
          { value: 'documents', label: 'Documents', count: docs.length },
          { value: 'site', label: 'Site and franchise' },
          { value: 'registers', label: 'Registers', count: data.cheques.length + data.pvc.length + data.otherDocs.length },
          ...(fr ? [] : [{ value: 'activity', label: 'Activity', count: events.total ?? evs.length }]),
        ]}
      />
      <SiteTab
        tab={fr && tab === 'activity' ? 'summary' : tab}
        summary={
          <div className="flex flex-col gap-4">
            <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
              <Card className="px-4 py-3.5">
                <p className="text-xs font-medium text-muted">Legal readiness</p>
                <p className="mt-0.5 text-[22px] leading-7 font-semibold text-ink tabular-nums">
                  {r.approved} of {r.total} approved
                </p>
                <div className="mt-2 h-1.5 rounded-full bg-sunken">
                  <div className="h-1.5 rounded-full bg-success-600" style={{ width: `${(r.approved / Math.max(1, r.total)) * 100}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {r.cleared ? 'All required documents approved. Site legally cleared.' : `${r.needAction} document${r.needAction === 1 ? '' : 's'} need action${r.nextInSequence ? ` · next in order: ${DOC_META[r.nextInSequence].short}` : ''}`}
                </p>
              </Card>
              <Card>
                <DetailList
                  items={[
                    { label: 'Mapped ATM ID', value: site.atmId || 'Not mapped' },
                    {
                      label: 'Franchise',
                      value: fr ? (
                        site.franchiseName ? `${site.franchiseName} · ${site.frId}` : site.frId
                      ) : (
                        <Link to={link(`/franchise/master-data/${enc(site.frId)}`)} className="text-brand-700 hover:underline">
                          {site.franchiseName ? `${site.franchiseName} · ${site.frId}` : site.frId}
                        </Link>
                      ),
                    },
                    { label: 'Authorised signatory', value: sigValue },
                    { label: 'Next in sequence', value: r.nextInSequence ? DOC_META[r.nextInSequence].title : 'None: all required documents approved' },
                  ]}
                />
              </Card>
            </div>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
              {DOC_SEQUENCE.map((k) => {
                const d = docs.find((x) => x.kind === k)
                return (
                  <Card key={k} className="flex flex-col px-4 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink">{DOC_META[k].short}</span>
                      <span className="text-xs text-muted tabular-nums">{d?.version ?? ''}</span>
                    </div>
                    <div className="mt-1.5">{d ? <StatusPill status={d.status} /> : <Badge>Not started</Badge>}</div>
                    <p className="mt-2 flex-1 text-xs text-ink-soft">{d ? cardNote(d) : 'No original shared or signed copy uploaded yet.'}</p>
                    {d ? (
                      <Link to={link(docPath(d))} className="mt-2 border-t border-line pt-2 text-xs font-medium text-brand-700 hover:underline">
                        Open document
                      </Link>
                    ) : a.create ? (
                      <button type="button" className="mt-2 border-t border-line pt-2 text-left text-xs font-medium text-brand-700 hover:underline" onClick={() => setDialog({ mode: 'share', kind: k })}>
                        Share original
                      </button>
                    ) : null}
                  </Card>
                )
              })}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader
                  title="Pending with the franchisee"
                  icon="clock"
                  action={
                    a.edit && pending.length ? (
                      <Button size="sm" variant="secondary" icon="bell" loading={reminding} onClick={remindAll}>
                        {retryDocs.length ? `Retry failed (${retryDocs.length})` : 'Send reminder'}
                      </Button>
                    ) : null
                  }
                />
                {pending.length ? (
                  <ol className="space-y-1.5 px-4 py-3 text-[13px]">
                    {pending.map((d, i) => (
                      <li key={d.docId}>
                        <Link to={link(docPath(d))} className="text-ink hover:text-brand-700">
                          {i + 1}. {pendingLine(d)}
                        </Link>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="px-4 py-3 text-[13px] text-muted">Nothing is pending with {signatory}.</p>
                )}
              </Card>
              <Card>
                <CardHeader title="Latest legal activity" icon="history" />
                <div className="px-4 py-3 text-[13px]">
                  {latest ? (
                    <>
                      <p className="text-ink">
                        {latest.actor} · {latest.event.toLowerCase()} · {latestDoc ? `${DOC_META[latestDoc.kind].short} ${latest.version ?? ''}` : latest.context}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {when(latest.at)} · {latest.source === 'Mobile app' ? 'Franchisee mobile app' : 'Operator workspace'}
                      </p>
                      {latestDoc ? (
                        <Link to={link(`${docPath(latestDoc)}?tab=history`)} className="mt-1 inline-block text-xs font-medium text-brand-700 hover:underline">
                          Open document history
                        </Link>
                      ) : null}
                    </>
                  ) : (
                    <p className="text-muted">{fr ? 'The activity log is kept by the legal team.' : events.loading ? 'Loading…' : 'No activity recorded.'}</p>
                  )}
                </div>
              </Card>
            </div>
            <p className="text-[11px] text-muted">ATM mapping does not imply legal approval. All dates in IST.</p>
          </div>
        }
        documents={
          <Card className="overflow-hidden">
            <CardHeader title="Documents" icon="fileText" description={`${docs.length} documents · ${docs.reduce((n, d) => n + d.versions.length, 0)} versions · ${docs.reduce((n, d) => n + d.uploads.length, 0)} signed uploads`} />
            <DataTable
              rows={docs}
              rowKey={(d: LegalDoc) => d.docId}
              onRowClick={(d: LegalDoc) => navigate(link(docPath(d)))}
              minWidth={980}
              empty={<EmptyState icon="fileText" title="No legal documents for this site" description={a.create ? 'Share the LOI original to start the sequence.' : undefined} />}
              columns={[
                { key: 'd', header: 'Document', cell: (d: LegalDoc) => <span className="block"><span className="block font-medium text-ink">{DOC_META[d.kind].title}{!DOC_META[d.kind].required ? <span className="ml-1 text-[11px] font-normal text-muted">Optional</span> : null}</span><span className="text-[11px] text-muted tabular-nums">{d.docId}</span></span> },
                { key: 'v', header: 'Version', cell: (d: LegalDoc) => <span className="tabular-nums">{d.version}</span> },
                { key: 's', header: 'Status', cell: (d: LegalDoc) => <StatusPill status={d.status} /> },
                { key: 'vs', header: 'Versions', cell: (d: LegalDoc) => <span className="text-xs">{d.versions.map((v) => v.version + (v.superseded ? ' (superseded)' : '')).join(', ')}</span> },
                {
                  key: 'u',
                  header: 'Latest signed upload',
                  cell: (d: LegalDoc) => {
                    const up = d.uploads[d.uploads.length - 1]
                    return up ? (
                      <span className="block text-xs">
                        <span className="block">
                          {up.version} · {day(up.uploadedAt)}
                        </span>
                        <span className="text-muted">{up.decision ?? 'Awaiting review'}</span>
                      </span>
                    ) : (
                      <span className="text-muted">Not yet uploaded</span>
                    )
                  },
                },
                { key: 'due', header: 'Due', cell: (d: LegalDoc) => <span className="whitespace-nowrap">{d.status === 'Approved' ? '—' : day(d.dueDate)}</span> },
                ...(fr ? [] : [{ key: 'e', header: 'Events', align: 'right', cell: (d: LegalDoc) => <Link to={link(`${docPath(d)}?tab=history`)} className="tabular-nums text-brand-700 hover:underline">{evs.filter((e) => e.ref === d.docId).length}</Link> }]),
              ]}
            />
          </Card>
        }
        siteInfo={
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]">
            <Card>
              <CardHeader title="Site" icon="mapPin" />
              <DetailList
                items={[
                  { label: 'Site ID', value: site.siteId },
                  { label: 'Site/LOI number', value: docs.find((d) => d.siteLoi)?.siteLoi ?? site.siteId },
                  { label: 'Location', value: site.location },
                  { label: 'Address', value: site.address },
                  { label: 'City / district', value: site.district },
                  { label: 'State', value: site.state },
                  { label: 'PIN code', value: site.pin },
                  { label: 'Model', value: site.model },
                  { label: 'Mapped ATM ID', value: site.atmId || 'Not mapped' },
                  { label: 'ATM mapped on', value: mappedAt ? `${day(mappedAt)}${site.atmMappedBy ? ` · ${site.atmMappedBy}` : ''}` : null },
                  { label: 'Compliance', value: <StatusPill status={r.compliance} /> },
                ]}
              />
            </Card>
            <Card>
              <CardHeader title="Franchise" icon="building" />
              <DetailList
                items={[
                  { label: 'Franchise ID', value: fr ? site.frId : <Link to={link(`/franchise/master-data/${enc(site.frId)}`)} className="text-brand-700 hover:underline">{site.frId}</Link> },
                  { label: 'Name of franchisee', value: site.franchiseName },
                  { label: 'Franchise tier', value: fi?.tier },
                  { label: 'ATMs in network', value: fi?.atms != null ? fi.atms.toLocaleString('en-IN') : null },
                  { label: 'MF (Master Franchise)', value: fi ? fi.mf || 'Not under an MF' : null },
                  { label: 'Authorised signatory', value: sigValue },
                  ...(site.signatoryDetails
                    ? [
                        { label: 'Signatory designation', value: site.signatoryDetails.designation || null },
                        { label: 'Signatory mobile', value: site.signatoryDetails.mobile || null },
                        { label: 'Signatory email', value: site.signatoryDetails.email || null },
                      ]
                    : []),
                  { label: 'Relationship manager', value: site.relationshipManager },
                  { label: 'Contact number', value: site.contact?.phone },
                  { label: 'Email', value: site.contact?.email },
                  { label: 'App access', value: `Franchisee mobile app · ${signatory}` },
                ]}
              />
            </Card>
            {fr ? null : <Card>
              <CardHeader title="Linked records" icon="layers" />
              <div className="flex flex-col gap-2 p-3">
                <LinkButton to={link(`/master-data/sites/${enc(site.siteId)}`)} variant="secondary" size="sm" iconRight="arrowRight" className="justify-between">
                  Site master record
                </LinkButton>
                <LinkButton to={link(`/projects/active?q=${enc(site.siteId)}`)} variant="secondary" size="sm" iconRight="arrowRight" className="justify-between">
                  Project record
                </LinkButton>
                <LinkButton to={link(`/cbr/consolidated?site=${enc(site.siteId)}`)} variant="secondary" size="sm" iconRight="arrowRight" className="justify-between">
                  Consolidated datewise CBR
                </LinkButton>
                <LinkButton to={link(`/franchise/master-data/${enc(site.frId)}`)} variant="secondary" size="sm" iconRight="arrowRight" className="justify-between">
                  Franchise record · {site.frId}
                </LinkButton>
              </div>
            </Card>}
          </div>
        }
        registers={<Registers cheques={data.cheques} pvc={data.pvc} others={data.otherDocs} link={link} />}
        activity={
          events.error && !evs.length ? (
            <Alert>{events.error}</Alert>
          ) : (
            <div className="flex flex-col gap-3">
              {events.total != null && evs.length < events.total ? (
                <Alert
                  tone="info"
                  action={
                    <Button size="sm" variant="secondary" loading={events.loading} onClick={events.loadMore}>
                      Load more
                    </Button>
                  }
                >
                  Showing the first {evs.length.toLocaleString('en-IN')} of {events.total.toLocaleString('en-IN')} events (newest first). Filters, counts and the export cover the loaded events.
                </Alert>
              ) : null}
              <EventsCard title="Activity" events={evs} loading={events.loading && !evs.length} exportName={`${site.siteId}-legal-activity`} />
            </div>
          )
        }
      />

      <UploadSignedModal open={dialog?.mode === 'upload'} siteRef={site.siteId} initialKind={dialog?.kind} onClose={() => setDialog(null)} onDone={done} />
      <ShareOriginalModal open={dialog?.mode === 'share'} siteRef={site.siteId} kind={dialog?.kind} onClose={() => setDialog(null)} onDone={done} />
      <SignatoryModal
        open={dialog?.mode === 'signatory'}
        site={site}
        onClose={() => setDialog(null)}
        onDone={() => {
          setDialog(null)
          res.reload()
          events.reload()
        }}
      />
    </div>
  )
}

function SiteTab(p: { tab: string; summary: React.ReactNode; documents: React.ReactNode; siteInfo: React.ReactNode; registers: React.ReactNode; activity: React.ReactNode }) {
  const tab = p.tab
  return <>{tab === 'documents' ? p.documents : tab === 'site' ? p.siteInfo : tab === 'registers' ? p.registers : tab === 'activity' ? p.activity : p.summary}</>
}

function Registers({ cheques, pvc, others, link }: { cheques: ChequeRec[]; pvc: PvcRec[]; others: OtherRec[]; link: (p: string) => string }) {
  const navigate = useNavigate()
  return (
    <div className="flex flex-col gap-4">
      <Card className="overflow-hidden">
        <CardHeader title="Cheques (FM checks)" icon="banknote" description={`${cheques.length} record${cheques.length === 1 ? '' : 's'}`} />
        <DataTable
          rows={cheques}
          rowKey={(c: ChequeRec) => c.chequeId}
          onRowClick={(c: ChequeRec) => navigate(link(`/legal/fm-checks/${enc(c.chequeId)}`))}
          minWidth={760}
          empty={<EmptyState icon="banknote" title="No cheque records for this site" />}
          columns={[
            { key: 'id', header: 'Record', cell: (c: ChequeRec) => <span className="tabular-nums">{c.chequeId}</span> },
            { key: 't', header: 'Type', cell: (c: ChequeRec) => c.type },
            { key: 'n', header: 'Cheques', align: 'right', cell: (c: ChequeRec) => <span className="tabular-nums">{c.chequeEntries.length}</span> },
            { key: 'a', header: 'Acknowledgement', cell: (c: ChequeRec) => <StatusPill status={c.acknowledgement} /> },
            { key: 'c', header: 'Created', cell: (c: ChequeRec) => day(c.createdAt) },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Police verification (PVC)" icon="shield" description={`${pvc.length} record${pvc.length === 1 ? '' : 's'}`} />
        <DataTable
          rows={pvc}
          rowKey={(p: PvcRec) => p.pvcId}
          onRowClick={(p: PvcRec) => navigate(link(`/legal/pvc/${enc(p.pvcId)}`))}
          minWidth={760}
          empty={<EmptyState icon="shield" title="No PVC records for this site" />}
          columns={[
            { key: 'id', header: 'Record', cell: (p: PvcRec) => <span className="tabular-nums">{p.pvcId}</span> },
            { key: 'd', header: 'Issued', cell: (p: PvcRec) => day(p.pvcDate) },
            { key: 'e', header: 'Expires', cell: (p: PvcRec) => day(p.expiryDate) },
            { key: 's', header: 'Status', cell: (p: PvcRec) => <StatusPill status={p.status} /> },
          ]}
        />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Other legal documents" icon="folder" description={`${others.length} record${others.length === 1 ? '' : 's'}`} />
        <DataTable
          rows={others}
          rowKey={(o: OtherRec) => o.otherId}
          onRowClick={(o: OtherRec) => navigate(link(`/legal/other-documents/${enc(o.otherId)}`))}
          minWidth={760}
          empty={<EmptyState icon="folder" title="No other documents for this site" />}
          columns={[
            { key: 't', header: 'Document', cell: (o: OtherRec) => <span className="block"><span className="block font-medium text-ink">{o.docTitle}</span><span className="text-[11px] text-muted">{o.category} · {o.otherId}</span></span> },
            { key: 'r', header: 'Reference', cell: (o: OtherRec) => o.docRefNumber || '—' },
            { key: 'e', header: 'Expires', cell: (o: OtherRec) => day(o.expiryDate) },
            { key: 's', header: 'Status', cell: (o: OtherRec) => <StatusPill status={o.status} /> },
          ]}
        />
      </Card>
    </div>
  )
}

/** Current app's site-record tab names → v2 tabs. */
const OLD_TABS: Record<string, string> = { 'Legal summary': 'summary', 'Site information': 'site', 'Franchise details': 'site', Documents: 'documents' }

/** Authorised signatory: the recorded one (designation), or the derived fallback labelled as such; Edit link for Legal Edit. */
function SignatoryValue({ site, canEdit, onEdit }: { site: SiteInfo; canEdit: boolean; onEdit: () => void }) {
  const d = site.signatoryDetails
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {d ? (
        <span>
          {d.name}
          {d.designation ? <span className="text-muted"> · {d.designation}</span> : null}
        </span>
      ) : site.signatory ? (
        <>
          <span>{site.signatory}</span>
          <Badge title="No signatory recorded for this site; derived from the franchise name">Derived</Badge>
        </>
      ) : (
        <span className="text-subtle">Not recorded</span>
      )}
      {canEdit ? (
        <button type="button" className="text-xs font-medium text-brand-700 hover:underline" onClick={onEdit}>
          {d ? 'Edit' : 'Record signatory'}
        </button>
      ) : null}
    </span>
  )
}

/** Record / change the site's authorised signatory (PUT /legal/sites/:ref/signatory, Legal Edit; audited). */
function SignatoryModal({ open, site, onClose, onDone }: { open: boolean; site: SiteInfo; onClose: () => void; onDone: () => void }) {
  const toast = useToast()
  const [f, setF] = useState({ name: '', designation: '', mobile: '', email: '' })
  const [err, setErr] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    const d = site.signatoryDetails
    setF({ name: d?.name ?? '', designation: d?.designation ?? '', mobile: d?.mobile ?? '', email: d?.email ?? '' })
    setErr({})
  }, [open, site.signatoryDetails])
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((x) => ({ ...x, [k]: e.target.value }))
    setErr(({ [k]: _, form: __, ...rest }) => rest)
  }
  const submit = async () => {
    const e: Record<string, string> = {}
    if (f.name.trim().length < 2) e.name = 'Enter the signatory’s full name'
    if (f.mobile.trim() && !/^[6-9]\d{9}$/.test(f.mobile.trim())) e.mobile = '10 digits, starting with 6–9'
    if (f.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'Enter a valid email address'
    setErr(e)
    if (Object.keys(e).length) return
    setBusy(true)
    try {
      await put(`/legal/sites/${enc(site.siteId)}/signatory`, { name: f.name.trim(), designation: f.designation.trim(), mobile: f.mobile.trim(), email: f.email.trim() })
      invalidateSiteInfo(site.siteId)
      toast.success('Authorised signatory saved', `${f.name.trim()} · ${site.siteId}`)
      onDone()
    } catch (x) {
      setErr({ form: errText(x) })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      dismissible={!busy}
      title={site.signatoryDetails ? 'Edit authorised signatory' : 'Record authorised signatory'}
      description={`Signs the legal documents of ${site.siteId}${site.franchiseName ? ` · ${site.franchiseName}` : ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button loading={busy} onClick={submit}>
            Save signatory
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {err.form ? <Alert>{err.form}</Alert> : null}
        {!site.signatoryDetails && site.signatory ? <Alert tone="info">Currently derived: “{site.signatory}”. Saving records a named signatory for this site.</Alert> : null}
        <Field label="Full name" required htmlFor="sg-name" error={err.name}>
          <Input id="sg-name" maxLength={120} value={f.name} onChange={set('name')} />
        </Field>
        <Field label="Designation" htmlFor="sg-des" error={err.designation}>
          <Input id="sg-des" maxLength={80} placeholder="e.g. Proprietor, Partner, Director" value={f.designation} onChange={set('designation')} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Mobile" htmlFor="sg-mob" error={err.mobile}>
            <Input id="sg-mob" inputMode="numeric" maxLength={10} value={f.mobile} onChange={set('mobile')} />
          </Field>
          <Field label="Email" htmlFor="sg-mail" error={err.email}>
            <Input id="sg-mail" type="email" maxLength={150} value={f.email} onChange={set('email')} />
          </Field>
        </div>
        <p className="text-xs text-muted">The change is recorded in the site’s activity and the audit log.</p>
      </div>
    </Modal>
  )
}

const EVENT_PAGE = 200
const PAGES_PER_LOAD = 10
/** Legal events of a site (GET /legal/audit), newest first, 2,000 at a time with "Load more"; reports the server total. */
function useSiteEvents(siteId: string, enabled: boolean) {
  const [items, setItems] = useState<LegalEvent[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const next = useRef(1)
  const pages = useRef(1)
  const seq = useRef(0)
  const load = useCallback(
    async (reset: boolean) => {
      const id = ++seq.current
      if (reset) {
        // Drop the previous site's events at once (they would otherwise show under the next site until it loads).
        next.current = 1
        pages.current = 1
        setItems([])
        setTotal(null)
        setError(null)
      }
      if (!enabled || !siteId) {
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      const got: LegalEvent[] = []
      try {
        const last = next.current + PAGES_PER_LOAD - 1
        for (let p = next.current; p <= last && (p === 1 || p <= pages.current); p++) {
          const r = await get<Page<LegalEvent>>('/legal/audit', { siteId, page: p, limit: EVENT_PAGE, sort: '-at' })
          if (id !== seq.current) return
          got.push(...r.items)
          pages.current = r.pages ?? 1
          next.current = p + 1
          setTotal(r.total)
          if (p >= pages.current) break
        }
        setItems((prev) => (reset ? got : [...prev, ...got]))
      } catch (e) {
        if (id === seq.current) setError(e instanceof Error ? e.message : 'Could not load the activity')
      } finally {
        if (id === seq.current) setLoading(false)
      }
    },
    [siteId, enabled],
  )
  useEffect(() => {
    void load(true)
  }, [load])
  return { items, total, loading, error, reload: () => void load(true), loadMore: () => void load(false) }
}
