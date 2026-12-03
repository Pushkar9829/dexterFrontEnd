import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { del, get } from '@/lib/api'
import { Button, Card, CardHeader, DetailList, ErrorState, LinkButton, Loading, PageHeader } from '~/ds/ui'
import { useToast } from '~/ds/useToast'
import { useApi } from '~/lib/useApi'
import { registerPath, rq } from './data'
import { DeleteDialog, EventsCard, FileButton, StatusPill, ViewOnlyNote, day, enc, istDay, sizeLabel, useLegalAccess, when, type PvcRec } from './shared'

/** One PVC record: details, certificate and history (GET /legal/pvc/:id). */
export default function PvcRecord() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const a = useLegalAccess()
  const res = useApi(() => get<PvcRec>(`${registerPath(a.franchisee, 'pvc')}/${enc(id)}`), [id, a.franchisee])
  const [deleting, setDeleting] = useState(false)
  // useApi keeps the previous record while the next id loads: only show the record the URL asks for.
  const r = res.data && res.data.pvcId === id ? res.data : null
  if (res.error && !r) return <ErrorState title="Could not load this PVC record" message={res.error} onRetry={res.reload} />
  if (!r) return <Loading />
  const back = a.report ? '/legal/pvc?source=report' : '/legal/pvc'
  const expired = !!r.expiryDate && r.expiryDate < istDay()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumbs={[
          { label: 'Legal documents', to: rq('/legal', a.report) },
          { label: 'Police verification', to: back },
        ]}
        title={`PVC · ${r.siteId}`}
        meta={<StatusPill status={r.status} />}
        actions={
          <>
            {a.download && r.fileName ? <FileButton file={{ fileId: r.fileId, name: r.fileName }} label="Download certificate" /> : null}
            {a.remove ? (
              <Button size="sm" variant="danger-soft" icon="trash" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            ) : null}
            {a.edit ? (
              <LinkButton to={`/legal/pvc/${enc(r.pvcId)}/edit`} size="sm" icon="edit">
                {r.status === 'Not Generated' ? 'Generate' : 'Edit'}
              </LinkButton>
            ) : null}
          </>
        }
      />
      <ViewOnlyNote />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader title="Certificate details" icon="shield" description={r.pvcId} />
          <DetailList
            items={[
              { label: 'Site ID', value: <Link to={rq(`/legal/${enc(r.siteId)}`, a.report)} className="text-brand-700 hover:underline">{r.siteId}</Link> },
              { label: 'ATM ID', value: r.atmId },
              { label: 'Site/LOI number', value: r.siteLoi },
              { label: 'Franchise name', value: r.franchiseName },
              { label: 'Mobile number', value: r.mobileNumber },
              { label: 'Email', value: r.email },
              { label: 'Model', value: r.model },
              { label: 'PVC issued', value: day(r.pvcDate) },
              { label: 'Expiry date', value: <span className={expired ? 'font-medium text-danger-700' : undefined}>{day(r.expiryDate)}{expired ? ' · expired' : ''}</span> },
              { label: 'Status', value: <StatusPill status={r.status} /> },
              { label: 'Remark', value: r.remark },
              { label: 'Created', value: when(r.createdAt) },
              { label: 'Last updated', value: when(r.updatedAt) },
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Certificate file" icon="file" />
          <div className="px-4 py-3 text-[13px]">
            {r.fileName ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-ink">{r.fileName}</span>
                  <span className="text-xs text-muted">{sizeLabel(r.fileSizeKb)}</span>
                </span>
                {a.download ? <FileButton file={{ fileId: r.fileId, name: r.fileName }} /> : null}
              </div>
            ) : (
              <p className="text-muted">No certificate uploaded yet.</p>
            )}
          </div>
        </Card>
      </div>
      {a.franchisee ? null : (
        <div className="mt-4">
          <EventsCard events={r.events ?? []} exportName={`${r.pvcId}-history`} showVersions={false} />
        </div>
      )}
      <DeleteDialog
        open={deleting}
        what={`the PVC record for ${r.siteId}`}
        onClose={() => setDeleting(false)}
        onDelete={async (reason) => {
          await del(`/legal/pvc/${enc(r.pvcId)}`, { reason })
          toast.success('PVC record deleted')
          navigate(back)
        }}
      />
    </div>
  )
}
