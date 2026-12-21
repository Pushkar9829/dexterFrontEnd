// Site record › Legal: LOI → Affidavit → Agreement → KYC → PVC, each uploaded and verified in sequence.
import { useRef, useState } from 'react'
import { LEGAL_SEQUENCE, nowIso, type LegalDocKey, type LegalTrack, type Site, type StepStatus } from '@/data/network'
import { apiEnabled, uploadFile } from '@/lib/api'
import { siteMasterStore, useSiteMaster } from '@/pages/masterdata/sites/siteData'
import { Button, DataTable, Modal } from '~/ds/ui'
import { Icon } from '~/ds/icons'
import { useToast } from '~/ds/useToast'
import { RemarkModal } from './TabAccount'
import { Panel, Status } from './lib'
import { saveSite } from './actions'

const LEGAL_LABEL: Record<LegalDocKey, string> = { LOI: 'LOI / allotment letter', Affidavit: 'Affidavit', Agreement: 'Agreement', KYC: 'KYC verification', PVC: 'Police verification certificate (PVC)' }
const MAX_MB = 5

function stepTo(s: Site, key: string, status: StepStatus): Site['steps'] {
  const cur = s.steps[key]
  if (!cur || cur.status === status) return s.steps
  const now = nowIso()
  return { ...s.steps, [key]: { ...cur, status, since: now, updatedAt: now, remark: undefined } }
}

type Picked = { name: string; size: number; fileId?: string; uploading?: boolean; error?: string } | null
/** API mode: the track carries the stored file (fileId + original name, set by the server). */
type ServerTrack = LegalTrack & { fileId?: string; fileName?: string }

export function LegalTab({ site, edit }: { site: Site; edit: boolean }) {
  const sm = useSiteMaster()
  const toast = useToast()
  const local = sm.legalFiles[site.siteId] ?? {}
  const fileOf = (d: LegalDocKey) => (apiEnabled ? (site.legal[d] as ServerTrack).fileName : local[d])
  const [upload, setUpload] = useState<{ doc: LegalDocKey; file: Picked; error: string } | null>(null)
  const [reject, setReject] = useState<{ doc: LegalDocKey; remark: string; error: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null) // 'upload' | 'reject' | 'verify:<doc>' while the server answers

  const write = (doc: LegalDocKey, track: ServerTrack, audit: { action: string; before?: string; after?: string }) =>
    saveSite(
      site.siteId,
      (s) => {
        const legal = { ...s.legal, [doc]: track }
        const allDone = LEGAL_SEQUENCE.every((d) => legal[d].final === 'Complete')
        const cur = s.steps.legal?.status
        const steps = allDone ? stepTo(s, 'legal', 'Completed') : cur === 'Completed' || cur === 'Not Started' ? stepTo(s, 'legal', 'In Progress') : s.steps
        return { legal, steps }
      },
      audit,
    )
  const take = (f?: File) => {
    if (!f || !upload) return
    if (f.size > MAX_MB * 1024 * 1024) return setUpload({ ...upload, error: `The file is larger than ${MAX_MB} MB.` })
    const base = { name: f.name, size: f.size }
    if (!apiEnabled) return setUpload({ ...upload, file: base, error: '' })
    // API mode: upload straight away (same as the current app's file picker).
    const doc = upload.doc
    setUpload({ ...upload, file: { ...base, uploading: true }, error: '' })
    // Only the dialog still waiting for this file takes the result (not one reopened or cleared meanwhile).
    const mine = (u: { doc: LegalDocKey; file: Picked; error: string } | null) => !!u && u.doc === doc && !!u.file?.uploading && u.file.name === base.name
    uploadFile(f, { purpose: 'legal', entity: 'Site', ref: site.siteId })
      .then((r) => setUpload((u) => (mine(u) ? { ...u!, file: { ...base, fileId: r.fileId } } : u)))
      .catch((e: unknown) => setUpload((u) => (mine(u) ? { ...u!, file: { ...base, error: e instanceof Error ? e.message : 'Upload failed' } } : u)))
  }
  const doUpload = async () => {
    if (!upload || busy) return
    if (!upload.file) return setUpload({ ...upload, error: 'Choose the document file to upload.' })
    if (upload.file.uploading) return
    const name = upload.file.name
    const fileId = upload.file.fileId
    const doc = upload.doc
    if (apiEnabled && !fileId) return setUpload({ ...upload, error: 'The file did not upload. Choose it again.' })
    setBusy('upload')
    const res = await write(doc, { upload: 'Uploaded', verification: 'Pending', final: 'Pending', ...(fileId ? { fileId } : {}) }, { action: `${doc} uploaded`, before: site.legal[doc].verification, after: name })
    setBusy(null)
    if (!res.ok) return setUpload((u) => (u ? { ...u, error: res.error } : u))
    // Local demo only: the file name in the browser store (API mode reads it from the site's legal track).
    if (!apiEnabled) siteMasterStore.set((s) => ({ ...s, legalFiles: { ...s.legalFiles, [site.siteId]: { ...(s.legalFiles[site.siteId] ?? {}), [doc]: name } } }))
    toast.success(`${doc} uploaded`, 'Waiting for verification.')
    setUpload(null)
  }
  const verify = async (doc: LegalDocKey) => {
    if (busy) return
    setBusy(`verify:${doc}`)
    const res = await write(doc, { upload: 'Uploaded', verification: 'Verified', final: 'Complete' }, { action: `${doc} verified`, before: site.legal[doc].verification, after: 'Verified / Complete' })
    setBusy(null)
    if (!res.ok) return toast.error(res.error)
    toast.success(`${doc} verified`)
  }
  const doReject = async () => {
    if (!reject || busy) return
    if (!reject.remark.trim()) return setReject({ ...reject, error: 'Give a remark to reject.' })
    setBusy('reject')
    const res = await write(reject.doc, { upload: 'Uploaded', verification: 'Re-upload Required', final: 'Pending' }, { action: `${reject.doc} rejected`, before: site.legal[reject.doc].verification, after: `Re-upload Required — ${reject.remark.trim()}` })
    setBusy(null)
    if (!res.ok) return setReject((x) => (x ? { ...x, error: res.error } : x))
    toast.info(`${reject.doc} rejected`, 'Re-upload required.')
    setReject(null)
  }

  return (
    <Panel title="Legal documents" icon="scale" description={`Sequence: ${LEGAL_SEQUENCE.join(' → ')}`}>
      <DataTable
        rows={LEGAL_SEQUENCE}
        rowKey={(d: LegalDocKey) => d}
        minWidth={900}
        columns={[
          { key: 'n', header: '#', className: 'w-8 text-muted tabular-nums', cell: (d: LegalDocKey) => LEGAL_SEQUENCE.indexOf(d) + 1 },
          { key: 'doc', header: 'Document', cell: (d: LegalDocKey) => LEGAL_LABEL[d] },
          { key: 'up', header: 'Upload', cell: (d: LegalDocKey) => <Status s={site.legal[d].upload} /> },
          { key: 'ver', header: 'Verification', cell: (d: LegalDocKey) => <Status s={site.legal[d].verification} /> },
          { key: 'fin', header: 'Final status', cell: (d: LegalDocKey) => <Status s={site.legal[d].final} /> },
          { key: 'file', header: 'File', cell: (d: LegalDocKey) => <span className="block max-w-48 truncate text-muted" title={fileOf(d)}>{fileOf(d) ?? (site.legal[d].upload === 'Uploaded' ? 'On file' : '—')}</span> },
          ...(edit
            ? [
                {
                  key: 'act',
                  header: '',
                  align: 'right',
                  cell: (d: LegalDocKey) => {
                    const i = LEGAL_SEQUENCE.indexOf(d)
                    const t = site.legal[d]
                    const prevDone = i === 0 || site.legal[LEGAL_SEQUENCE[i - 1]].final === 'Complete'
                    const canUpload = prevDone && (t.upload === 'Pending' || t.verification === 'Re-upload Required')
                    const canVerify = prevDone && t.upload === 'Uploaded' && t.verification === 'Pending'
                    return (
                      <span className="flex justify-end gap-1">
                        <Button size="sm" variant="secondary" icon="file" disabled={!canUpload} title={prevDone ? undefined : `Complete ${LEGAL_SEQUENCE[i - 1]} first`} onClick={() => setUpload({ doc: d, file: null, error: '' })}>
                          Upload
                        </Button>
                        <Button size="sm" variant="success-outline" icon="check" loading={busy === `verify:${d}`} disabled={!canVerify || !!busy} onClick={() => verify(d)}>
                          Verify
                        </Button>
                        <Button size="sm" variant="danger-outline" icon="x" disabled={!canVerify} onClick={() => setReject({ doc: d, remark: '', error: '' })}>
                          Reject
                        </Button>
                      </span>
                    )
                  },
                },
              ]
            : []),
        ]}
      />
      <p className="border-t border-line px-4 py-2 text-xs text-muted">Each document has its own status. A document can be uploaded and verified only after the one before it is complete.</p>

      <Modal
        open={!!upload}
        title={upload ? `Upload ${LEGAL_LABEL[upload.doc]}` : ''}
        onClose={() => busy !== 'upload' && setUpload(null)}
        footer={
          <>
            <Button variant="danger-outline" icon="x" disabled={busy === 'upload'} onClick={() => setUpload(null)}>
              Cancel
            </Button>
            <Button icon="check" loading={busy === 'upload'} disabled={!!upload?.file?.uploading || !!upload?.file?.error || busy === 'upload'} onClick={doUpload}>
              Upload
            </Button>
          </>
        }
      >
        {upload ? (
          <div>
            <input ref={input} type="file" accept=".pdf,image/*" className="hidden" onChange={(e) => (take(e.target.files?.[0]), (e.target.value = ''))} />
            {upload.file ? (
              <div className="flex items-center gap-3 rounded-lg border border-line bg-sunken/60 px-3 py-2.5">
                <Icon name="fileText" size={18} className="text-brand-600" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body font-medium text-ink">{upload.file.name}</p>
                  <p className={`text-caption ${upload.file.error ? 'text-danger-700' : 'text-muted'}`}>
                    {(upload.file.size / 1024).toFixed(0)} KB · {upload.file.uploading ? 'Uploading…' : upload.file.error ? `Upload failed: ${upload.file.error}` : 'Ready'}
                  </p>
                </div>
                <Button size="sm" variant="ghost" icon="x" onClick={() => setUpload({ ...upload, file: null })} aria-label="Remove file" />
              </div>
            ) : (
              <button type="button" onClick={() => input.current?.click()} className="flex w-full flex-col items-center gap-1 rounded-lg border border-dashed border-line-strong px-4 py-6 text-center hover:border-brand-500 hover:bg-brand-50/40">
                <Icon name="file" size={20} className="text-brand-600" />
                <span className="text-body font-medium text-ink">Choose a file</span>
                <span className="text-caption text-muted">PDF or image, up to {MAX_MB} MB</span>
              </button>
            )}
            {upload.error ? <p className="mt-1 text-caption text-danger-700" role="alert">{upload.error}</p> : null}
          </div>
        ) : null}
      </Modal>
      <RemarkModal
        open={!!reject}
        title={reject ? `Reject ${reject.doc}` : ''}
        description="The document will be marked Re-upload Required."
        value={reject}
        onChange={(v) => setReject(v && reject ? { ...reject, ...v } : null)}
        onConfirm={doReject}
        busy={busy === 'reject'}
        confirmLabel="Reject"
      />
    </Panel>
  )
}
