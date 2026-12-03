// One legal document kind (LOI / Affidavit / Agreement, and KYC / PVC originals in API mode): per site the status,
// what to do, versions, signed uploads, download, and upload / re-upload of the signed copy.
import { useState } from 'react'
import { Download, FileSignature, History, UploadCloud } from 'lucide-react'
import { DOC_META, cardNote, currentVersion, recordAccess, submitSignedUpload, type DocKind, type LegalDoc } from '@/data/legal'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { fmtDate, fmtDateTime } from '@/pages/mobile/data/mobileSession'
import { useToast } from '~/ds/useToast'
import { MBanner, MButton, MCard, MConfirm, MEmpty, MFacts, MFilePick, MList, MPill, MRow, MScreen, MSection, toneOfStatus } from '../../ui'
import type { LegalData } from './useLegalData'

const KIND_KEY: Partial<Record<DocKind, LegalDocKey>> = { LOI: 'LOI', AFF: 'Affidavit', AGR: 'Agreement', KYC: 'KYC', PVC: 'PVC' }

/** Plain-words status for the franchisee. */
export const docStatusLabel = (s: string) => (s === 'Action Required' ? 'Sign and upload' : s === 'Resubmission Required' ? 'Rejected — upload again' : s)
const statusTone = (s: string) => (s === 'Action Required' ? 'brand' : toneOfStatus(s))

export function DocCard({ d, data }: { d: LegalDoc; data: LegalData }) {
  const toast = useToast()
  const m = DOC_META[d.kind]
  const v = currentVersion(d)
  const canUpload = d.status === 'Action Required' || d.status === 'Resubmission Required'
  const [file, setFile] = useState<File | null>(null)
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const who = { name: data.user?.name ?? 'Franchisee', role: 'Franchisee' }

  const download = () => {
    recordAccess(d.id, 'Downloaded', 'Mobile app', who, `${m.short} · ${d.version}.pdf`)
    toast.success(`${v?.file ?? `${m.short} ${d.version}`}`, `${v?.pages ?? m.pages} pages — download logged in the Legal audit trail.`)
  }
  const pick = (f: File) => {
    setErr('')
    if (f.type && f.type !== 'application/pdf' && !/\.pdf$/i.test(f.name)) return setErr('Upload the signed copy as a PDF.')
    setFile(f)
  }
  const send = () => {
    if (!file) return
    setBusy(true)
    void submitSignedUpload(d.id, { name: file.name, size: file.size, file })
      .then((ok) => {
        setAsk(false)
        if (ok) {
          setFile(null)
          toast.success('Signed copy sent', `“${file.name}” is now under review by the Legal team.`)
        } else setErr('This document cannot take a new upload right now.')
      })
      .catch(() => setAsk(false)) // API errors are toasted by the legal data layer
      .finally(() => setBusy(false))
  }

  return (
    <MCard className="space-y-4 p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold text-slate-900">{data.siteName(d.siteId)}</p>
          <p className="text-[12px] text-slate-500">
            {data.siteAtm(d.siteId) ? `${data.siteAtm(d.siteId)} · ` : ''}
            {d.siteId}
          </p>
        </div>
        <MPill tone={statusTone(d.status)}>{docStatusLabel(d.status)}</MPill>
      </div>

      {d.status === 'Resubmission Required' ? (
        <MBanner tone="error" title="Signed copy rejected">
          {d.feedback ?? cardNote(d)}
        </MBanner>
      ) : (
        <p className="text-[13px] text-slate-600">{cardNote(d)}</p>
      )}

      <MFacts
        items={[
          { label: 'Version', value: d.version },
          { label: 'Due by', value: fmtDate(d.dueDate) },
          { label: 'File', value: v?.file ?? '—' },
          { label: 'Size', value: v ? `${v.pages} pages · ${v.sizeMb.toFixed(1)} MB` : '—' },
          v?.sharedAt ? { label: 'Shared on', value: fmtDate(v.sharedAt) } : null,
        ]}
      />

      <MButton block variant="secondary" icon={Download} onClick={download}>
        Download {m.short} {d.version}
      </MButton>

      {canUpload ? (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="text-[13px] font-bold text-slate-900">{d.status === 'Resubmission Required' ? 'Upload the signed copy again' : 'Upload the signed copy'}</p>
          <ol className="list-decimal space-y-1 pl-5 text-[13px] text-slate-600">
            <li>Download and print the {m.short}.</li>
            <li>{m.sign}</li>
            {d.instructions ? <li>{d.instructions}</li> : null}
            <li>Scan it as one PDF and upload it here.</li>
          </ol>
          <MFilePick file={file} onPick={pick} onClear={() => setFile(null)} accept="application/pdf" hint="Signed PDF only" label="Choose the signed PDF" />
          {err ? <MBanner tone="error">{err}</MBanner> : null}
          <MButton block icon={UploadCloud} disabled={!file} onClick={() => setAsk(true)}>
            Send signed {m.short} {d.version}
          </MButton>
        </div>
      ) : null}

      {d.versions.length > 1 || d.uploads.length ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-[#1e3f95]">
            <History size={16} /> History ({d.versions.length} version{d.versions.length === 1 ? '' : 's'}, {d.uploads.length} upload{d.uploads.length === 1 ? '' : 's'})
          </summary>
          <ul className="mt-1 space-y-2 text-[12px]">
            {[...d.versions].reverse().map((x) => (
              <li key={`v-${x.version}`} className="rounded-lg bg-slate-50 px-3 py-2">
                <span className="font-semibold text-slate-800">
                  Original {x.version} · {x.file}
                </span>
                <span className="block text-slate-500">
                  Shared {fmtDate(x.sharedAt ?? x.createdAt)} by {x.createdBy}
                  {x.superseded ? ` · replaced ${fmtDate(x.superseded.on)}: ${x.superseded.reason}` : ''}
                </span>
              </li>
            ))}
            {[...d.uploads].reverse().map((u) => (
              <li key={u.id} className="rounded-lg bg-slate-50 px-3 py-2">
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-slate-800">
                    Signed {u.version} · {u.file}
                  </span>
                  <MPill>{u.decision ?? 'Under Review'}</MPill>
                </span>
                <span className="block text-slate-500">
                  {fmtDateTime(u.uploadedAt)} · {u.by}
                  {u.reason ? ` · ${u.reason}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <MConfirm
        open={ask}
        busy={busy}
        title={`Send the signed ${m.short}?`}
        text={
          <>
            <p>“{file?.name}” goes to the Legal team for checking. You can’t change it while it is under review.</p>
          </>
        }
        confirmLabel="Send"
        onConfirm={send}
        onClose={() => setAsk(false)}
      />
    </MCard>
  )
}

/** Per-ATM status from Site Master legal tracking (shown in v1 as chips). */
export function SiteTracks({ data, kind }: { data: LegalData; kind: DocKind }) {
  const key = KIND_KEY[kind]
  if (!key || !data.sites.length || !LEGAL_SEQUENCE.includes(key)) return null
  return (
    <MSection title="Status by ATM">
      <MList>
        {data.sites.map((x) => {
          const t = x.legal?.[key]
          const label = t?.final === 'Complete' ? 'Complete' : (t?.verification ?? 'Pending')
          return <MRow key={x.siteId} title={x.atmId} subtitle={`${x.siteId}${t ? ` · upload ${t.upload.toLowerCase()}` : ''}`} right={<MPill>{label}</MPill>} />
        })}
      </MList>
    </MSection>
  )
}

export default function DocView({ data, kind }: { data: LegalData; kind: DocKind }) {
  const m = DOC_META[kind]
  const docs = data.legalDocs.filter((d) => d.kind === kind).sort((a, b) => rank(a) - rank(b))
  return (
    <MScreen>
      <div className="flex items-center gap-3 px-0.5">
        <span className="grid h-11 w-11 place-items-center rounded-2xl bg-rose-50 text-rose-600">
          <FileSignature size={21} />
        </span>
        <div>
          <h2 className="text-[17px] font-bold text-slate-900">{m.title}</h2>
          <p className="text-[12px] text-slate-500">{docs.length ? `${docs.length} site${docs.length === 1 ? '' : 's'}` : 'Mapped to your registered sites'}</p>
        </div>
      </div>
      {docs.length ? docs.map((d) => <DocCard key={d.id} d={d} data={data} />) : <MEmpty icon={FileSignature} title={`No ${m.title} shared yet`} text="The Legal team shares it here when it is ready. Nothing to do until then." />}
      <SiteTracks data={data} kind={kind} />
    </MScreen>
  )
}
const RANK: Record<string, number> = { 'Resubmission Required': 0, 'Action Required': 1, 'Under Review': 2, Approved: 3 }
const rank = (d: LegalDoc) => RANK[d.status] ?? 4
