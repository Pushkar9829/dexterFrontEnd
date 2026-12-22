// UAT 06.12.2026 §13 / §19–20 on the application record: every document uploaded during onboarding in one list
// (name, type, upload date, view / download) and the GST certificate status (Pending → Uploaded → Verified) with
// upload-later and admin verification. API: GET /onboarding/applications/:id/documents, POST …/gst, POST …/gst/verify.
import { accessCanChain } from '@/lib/access'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, apiEnabled, get, post } from '@/lib/api'
import { DOCUMENTS, IMAGE_SLOTS, imagesOf } from '@/data/applications'
import { StatusBadge } from '@/ds/StatusBadge'
import { Alert, Badge, Button, Card, CardHeader, DetailList, EmptyState, ErrorState, Field, Input, Loading, Select } from '@/ds/ui'
import { ReasonDialog } from '@/ds/ReasonDialog'
import { useToast } from '@/ds/useToast'
import { useApi } from '@/lib/useApi'
import { fmtDate, fmtDateTime } from '@/lib/dates'
import { FileBox, type WizFile } from './wizard/fields'
import { message, openFile, useRights } from './shared'
import { fmtSize } from '@/lib/format'
import { Table } from '@/ds/Table'

export type AppGst = {
  status: 'Pending' | 'Uploaded' | 'Verified'
  fileId?: string
  name?: string
  gstin?: string
  uploadedAt?: string
  uploadedBy?: string
  verifiedAt?: string
  verifiedBy?: string
  reason?: string
  via?: string
}
type DocRow = {
  name: string
  type: string
  group: string
  fileId?: string
  uploadedAt?: string
  uploadedBy?: string
  mimeType?: string
  size?: number
}

export function GstBadge({ status }: { status?: AppGst['status'] }) {
  return status ? <StatusBadge value={status} label={<>GST {status}</>} /> : <Badge tone="neutral">GST —</Badge>
}

/** UAT 06.12 §20 — the application's GST status where Master Data and KYC show a record: badge, GSTIN, the
 *  certificate (opens it) and a link to the application, where GST is uploaded and verified. */
export function GstSummary({ gst, appId }: { gst?: Partial<AppGst> & { appId?: string }; appId?: string }) {
  const toast = useToast()
  const id = appId ?? gst?.appId
  if (!gst && !id) return <span className="text-muted">—</span>
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <GstBadge status={gst?.status ?? 'Pending'} />
      {gst?.status === 'Verified' && gst.via ? <span className="text-caption text-muted">with {gst.via}</span> : null}
      {gst?.gstin ? <span className="font-mono text-label text-ink">{gst.gstin}</span> : null}
      {gst?.fileId ? (
        <button
          type="button"
          className="text-label text-brand-700 hover:underline"
          onClick={() => openFile(gst.fileId!).catch((e) => toast.error('Could not open the file', message(e)))}
        >
          {gst.name || 'Certificate'}
        </button>
      ) : gst?.name ? (
        <span className="text-label text-ink-soft">{gst.name}</span>
      ) : null}
      {id ? (
        <Link
          to={`/franchise/registrations/${encodeURIComponent(id)}`}
          className="text-label text-muted hover:text-brand-700 hover:underline"
        >
          {gst?.status === 'Verified' ? 'Application' : gst?.status === 'Uploaded' ? 'Verify on application' : 'Upload on application'}
        </Link>
      ) : null}
    </span>
  )
}

/** Mock mode: the list is built from the form in this browser (no upload dates / stored files). */
function docsFromForm(form: Record<string, unknown>): DocRow[] {
  const rows: DocRow[] = []
  const add = (v: unknown, type: string, group: string) => {
    const x = v as { name?: string; fileId?: string } | null
    if (x && typeof x === 'object' && x.name) rows.push({ name: x.name, type, group, fileId: x.fileId })
  }
  ;((form.documents as { file?: unknown }[]) ?? []).forEach((d, i) =>
    add(d?.file, DOCUMENTS[i] ?? `Document ${i + 1}`, i === 0 ? 'PPT' : [1, 2, 7].includes(i) ? 'KYC' : 'Document'),
  )
  imagesOf(form.images as unknown[] | undefined).forEach((v, i) => add(v, `PPT image ${i + 1} · ${IMAGE_SLOTS[i]}`, 'PPT'))
  add(form.applicantPhoto, 'Applicant photograph', 'Photo')
  add(form.signature, 'Franchise signature proof', 'Photo')
  add(form.msmeCertificate, 'MSME Certificate', 'GST / MSME')
  return rows
}

async function downloadFile(fileId: string, name: string) {
  const res = await api<Response>(`/files/${encodeURIComponent(fileId)}/download`, { raw: true })
  const url = URL.createObjectURL(await res.blob())
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

const GROUPS = ['All', 'KYC', 'PPT', 'GST / MSME', 'Document', 'Photo'] as const

export function AppDocuments({ appId, form }: { appId: string; form: Record<string, unknown> }) {
  const toast = useToast()
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All')
  const docs = useApi(
    () =>
      apiEnabled
        ? get<{ items: DocRow[] }>(`/onboarding/applications/${encodeURIComponent(appId)}/documents`).then((r) => r.items)
        : Promise.resolve(docsFromForm(form)),
    [appId],
  )
  if (docs.error && !docs.data) return <ErrorState message={docs.error} onRetry={docs.reload} />
  if (!docs.data) return <Loading />
  const rows = docs.data.filter((d) => group === 'All' || d.group === group)
  const count = (g: string) => (g === 'All' ? docs.data!.length : docs.data!.filter((d) => d.group === g).length)
  return (
    <Card className="overflow-hidden">
      <CardHeader
        title="Uploaded documents"
        icon="folder"
        description={`${docs.data.length} document${docs.data.length === 1 ? '' : 's'} uploaded for ${appId} — KYC, PPT, GST / MSME and others`}
        action={
          <Select
            aria-label="Document group"
            value={group}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) => setGroup(e.target.value as (typeof GROUPS)[number])}
          >
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {g} ({count(g)})
              </option>
            ))}
          </Select>
        }
      />
      {rows.length ? (
        <div className="overflow-x-auto">
          <Table dense minWidth={720}>
            <thead>
              <tr>
                <th>Document name</th>
                <th>Type</th>
                <th>Group</th>
                <th>Uploaded</th>
                <th className="w-48">View / download</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d, i) => (
                <tr key={`${d.fileId ?? d.name}-${i}`}>
                  <td className="max-w-[260px] truncate font-medium text-ink" title={d.name}>
                    {d.name}
                    {d.size ? <span className="ml-1.5 text-caption font-normal text-muted">{fmtSize(d.size)}</span> : null}
                  </td>
                  <td className="text-ink-soft">{d.type}</td>
                  <td>
                    <Badge tone={d.group === 'KYC' ? 'info' : d.group === 'GST / MSME' ? 'indigo' : 'neutral'}>{d.group}</Badge>
                  </td>
                  <td className="text-ink-soft">
                    {d.uploadedAt ? fmtDate(d.uploadedAt) : '—'}
                    {d.uploadedBy ? <span className="block text-caption text-muted">{d.uploadedBy}</span> : null}
                  </td>
                  <td>
                    {d.fileId ? (
                      <div className="flex gap-1">
                        <Button
                          size="sm"
                          variant="brand-outline"
                          icon="eye"
                          onClick={() => openFile(d.fileId!).catch((e) => toast.error('Could not open the file', message(e)))}
                        >
                          View
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon="download"
                          onClick={() =>
                            downloadFile(d.fileId!, d.name).catch((e) => toast.error('Could not download the file', message(e)))
                          }
                        >
                          Download
                        </Button>
                      </div>
                    ) : (
                      <span className="text-label text-muted">Name only (file not stored)</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      ) : (
        <EmptyState
          icon="folder"
          title="No documents"
          description={group === 'All' ? 'Nothing has been uploaded for this application yet.' : `No ${group} documents.`}
        />
      )}
    </Card>
  )
}

/** GST certificate status: uploadable any time after registration (no hard validation), verified by another user (Admin). */
export function GstCard({ appId, gst, formGstin, onChanged }: { appId: string; gst?: AppGst; formGstin?: string; onChanged: () => void }) {
  const toast = useToast()
  const allow = useRights('Onboarding')
  const [file, setFile] = useState<WizFile>(null)
  const [gstin, setGstin] = useState(gst?.gstin ?? formGstin ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const enc = encodeURIComponent(appId)
  const status = gst?.status ?? 'Pending'
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
      setFile(null)
      setRejecting(false)
      onChanged()
    } catch (e) {
      toast.error('Could not update GST', message(e))
    } finally {
      setBusy(null)
    }
  }
  return (
    <Card>
      <CardHeader title="GST certificate" icon="receipt" action={<GstBadge status={status} />} />
      <DetailList
        items={[
          { label: 'GSTIN', value: gst?.gstin ?? formGstin },
          {
            label: 'Certificate',
            value: gst?.name ? (
              gst.fileId ? (
                <button
                  type="button"
                  className="text-brand-700 hover:underline"
                  onClick={() => openFile(gst.fileId!).catch((e) => toast.error('Could not open the file', message(e)))}
                >
                  {gst.name}
                </button>
              ) : (
                gst.name
              )
            ) : undefined,
          },
          {
            label: 'Uploaded',
            value: gst?.uploadedAt ? `${fmtDateTime(gst.uploadedAt)}${gst.uploadedBy ? ` · ${gst.uploadedBy}` : ''}` : undefined,
          },
          {
            label: 'Verified',
            value: gst?.verifiedAt ? `${fmtDateTime(gst.verifiedAt)}${gst.verifiedBy ? ` · ${gst.verifiedBy}` : ''}` : undefined,
          },
        ]}
      />
      {status === 'Pending' && gst?.reason ? (
        <div className="px-4 pb-2">
          <Alert tone="warning" title="Previous certificate not accepted">
            {gst.reason}
          </Alert>
        </div>
      ) : null}
      {!apiEnabled ? (
        <p className="border-t border-line px-4 py-2 text-label text-muted">GST upload and verification need the server.</p>
      ) : (
        <div className="space-y-3 border-t border-line px-4 py-3">
          {status === 'Uploaded' && accessCanChain('franchise.registrations.gst', 'Verify', () => allow('Approve')) ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-label text-muted">Admin: check the certificate, then</span>
              <Button
                variant="success-outline"
                size="sm"
                icon="check"
                loading={busy === 'verify'}
                disabled={!!busy}
                onClick={() =>
                  run('verify', () => post(`/onboarding/applications/${enc}/gst/verify`, { approve: true }), 'GST certificate verified')
                }
              >
                Verify GST
              </Button>
              <Button size="sm" variant="danger-outline" icon="x" disabled={!!busy} onClick={() => setRejecting(true)}>
                Not accepted
              </Button>
            </div>
          ) : null}
          {status !== 'Verified' && allow('Edit') ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="GSTIN" htmlFor="gst-gstin" hint="Optional now; 15 characters">
                <Input
                  id="gst-gstin"
                  value={gstin}
                  maxLength={15}
                  placeholder="e.g. 09ABCDE1234F1Z5"
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) => setGstin(e.target.value.toUpperCase())}
                />
              </Field>
              <Field label={status === 'Uploaded' ? 'Replace certificate' : 'Upload GST certificate'}>
                <FileBox
                  value={file}
                  onChange={setFile}
                  accept="image/*,application/pdf"
                  maxMb={5}
                  hint="PDF/Image up to 5 MB"
                  appRef={appId}
                />
              </Field>
              <div className="sm:col-span-2">
                <Button
                  size="sm"
                  icon="file"
                  loading={busy === 'upload'}
                  disabled={!file || !!busy}
                  onClick={() =>
                    run(
                      'upload',
                      () =>
                        post(`/onboarding/applications/${enc}/gst`, { fileId: file?.fileId, name: file!.name, gstin: gstin || undefined }),
                      'GST certificate uploaded — waiting for admin verification',
                    )
                  }
                >
                  Save GST certificate
                </Button>
                <span className="ml-2 text-caption text-muted">GST can be added any time — before or after approval.</span>
              </div>
            </div>
          ) : null}
        </div>
      )}
      {rejecting ? (
        <ReasonDialog
          title="GST certificate not accepted"
          description="The status goes back to Pending and the maker can upload a new certificate."
          confirmLabel="Send back"
          label="Reason"
          busy={busy === 'reject'}
          onClose={() => setRejecting(false)}
          onConfirm={(r) =>
            run(
              'reject',
              () => post(`/onboarding/applications/${enc}/gst/verify`, { approve: false, reason: r }),
              'GST certificate sent back',
            )
          }
          tone="danger"
          minLength={3}
          maxLength={300}
          hint="Recorded in the history and the audit trail"
        />
      ) : null}
    </Card>
  )
}
