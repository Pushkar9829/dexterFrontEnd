// One legal document kind (LOI / Affidavit / Agreement, and KYC / PVC originals in API mode): per site the status,
// what to do, versions, signed uploads, download, and upload / re-upload of the signed copy.
import { useState } from 'react'
import { Download, FileSignature, History, UploadCloud } from 'lucide-react'
import { DOC_META, cardNote, currentVersion, recordAccess, submitSignedUpload, type DocKind, type LegalDoc } from '@/data/legal'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { fmtDate, fmtDateTime } from '@/mobile/data/mobileSession'
import { useToast } from '@/ds/useToast'
import {
  MBanner,
  MButton,
  MCard,
  MConfirm,
  MEmpty,
  MFacts,
  MFilePick,
  MList,
  MPill,
  MRow,
  MScreen,
  MSection,
  cx,
  toneOfStatus,
} from '@/mobile/ui'
import type { LegalData } from './useLegalData'

const KIND_KEY: Partial<Record<DocKind, LegalDocKey>> = { LOI: 'LOI', AFF: 'Affidavit', AGR: 'Agreement', KYC: 'KYC', PVC: 'PVC' }

/** Plain-words status for the franchisee. */
export const docStatusLabel = (s: string) =>
  s === 'Action Required' ? 'Sign and upload' : s === 'Resubmission Required' ? 'Rejected — upload again' : s
const statusTone = (s: string) => (s === 'Action Required' ? 'brand' : toneOfStatus(s))

export function DocCard({ d, data }: { d: LegalDoc; data: LegalData }) {
  const toast = useToast()
  const m = DOC_META[d.kind]
  const v = currentVersion(d)
  // UAT 04.12.2026: the franchisee only e-signs the agreement through the eSigner link (OTP); the back office / CRM /
  // Legal team uploads the signed copy. So there is no franchisee upload for AGR, only the stage tracker below.
  const canUpload = d.kind !== 'AGR' && (d.status === 'Action Required' || d.status === 'Resubmission Required')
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

      {d.kind === 'AGR' ? <AgreementStages d={d} /> : null}
      {d.kind === 'AFF' ? <HardCopy d={d} /> : null}

      <MButton block variant="secondary" icon={Download} onClick={download} disabled={d.kind === 'AGR' && d.status !== 'Approved'}>
        {d.kind === 'AGR'
          ? d.status === 'Approved'
            ? 'Download approved agreement'
            : 'Download after approval'
          : d.kind === 'AFF' && d.status !== 'Approved'
            ? 'Download affidavit format'
            : `Download ${m.short} ${d.version}`}
      </MButton>

      {canUpload ? (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="text-[13px] font-bold text-slate-900">
            {d.status === 'Resubmission Required' ? 'Upload the signed copy again' : 'Upload the signed copy'}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-[13px] text-slate-600">
            <li>Download and print the {m.short}.</li>
            <li>{m.sign}</li>
            {d.instructions ? <li>{d.instructions}</li> : null}
            <li>Scan it as one PDF and upload it here.</li>
          </ol>
          <MFilePick
            file={file}
            onPick={pick}
            onClear={() => setFile(null)}
            accept="application/pdf"
            hint="Signed PDF only"
            label="Choose the signed PDF"
          />
          {err ? <MBanner tone="error">{err}</MBanner> : null}
          <MButton block icon={UploadCloud} disabled={!file} onClick={() => setAsk(true)}>
            Send signed {m.short} {d.version}
          </MButton>
        </div>
      ) : null}

      {d.versions.length > 1 || d.uploads.length ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-[#1e3f95]">
            <History size={16} /> History ({d.versions.length} version{d.versions.length === 1 ? '' : 's'}, {d.uploads.length} upload
            {d.uploads.length === 1 ? '' : 's'})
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
          return (
            <MRow
              key={x.siteId}
              title={x.atmId}
              subtitle={`${x.siteId}${t ? ` · upload ${t.upload.toLowerCase()}` : ''}`}
              right={<MPill>{label}</MPill>}
            />
          )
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
          <p className="text-[12px] text-slate-500">
            {docs.length ? `${docs.length} site${docs.length === 1 ? '' : 's'}` : 'Mapped to your registered sites'}
          </p>
        </div>
      </div>
      {docs.length ? (
        docs.map((d) => <DocCard key={d.id} d={d} data={data} />)
      ) : (
        <MEmpty
          icon={FileSignature}
          title={`No ${m.title} shared yet`}
          text="The Legal team shares it here when it is ready. Nothing to do until then."
        />
      )}
      <SiteTracks data={data} kind={kind} />
    </MScreen>
  )
}
const RANK: Record<string, number> = { 'Resubmission Required': 0, 'Action Required': 1, 'Under Review': 2, Approved: 3 }
const rank = (d: LegalDoc) => RANK[d.status] ?? 4

/**
 * Agreement stages for one site: Link shared → signing (one side / both sides pending) → Submitted (signed copy
 * uploaded by Dexter) → Approved by Admin (then the franchisee can download it any time).
 */
function AgreementStages({ d }: { d: LegalDoc }) {
  const shared = d.versions.some((v) => v.sharedAt) || d.versions.length > 0
  const signedByFr = d.uploads.length > 0
  const signing =
    d.status === 'Approved' || d.status === 'Under Review' ? 'Both sides signed' : signedByFr ? 'One side pending' : 'Both sides pending'
  const at = d.status === 'Approved' ? 4 : d.status === 'Under Review' ? 3 : shared ? 1 : 0
  const steps = ['Link shared', signing, 'Submitted', 'Approved']
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-[12px] font-bold text-slate-700">Agreement stage</p>
      <ol className="mt-2 grid grid-cols-4 gap-1.5">
        {steps.map((t, i) => (
          <li key={t} className="min-w-0">
            <span className={cx('block h-1.5 rounded-full', i < at ? 'bg-emerald-500' : i === at ? 'bg-amber-400' : 'bg-slate-200')} />
            <span
              className={cx(
                'mt-1 block text-[10.5px] leading-tight',
                i < at ? 'font-semibold text-emerald-700' : i === at ? 'font-semibold text-amber-700' : 'text-slate-400',
              )}
            >
              {t}
            </span>
          </li>
        ))}
      </ol>
      {d.status !== 'Approved' ? (
        <p className="mt-2 text-[12px] text-slate-500">
          Sign with the eSign link (OTP) Dexter sent you. The Legal team uploads the signed agreement; you can download it here once Admin
          approves it.
        </p>
      ) : null}
    </div>
  )
}

/** Affidavit hard copy: must be sent to Dexter India; the CRM records the Speed Post / docket number. */
function HardCopy({ d }: { d: LegalDoc }) {
  const sent = (d.couriers ?? []).filter((c) => c.direction === 'From Franchise')
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-[13px]">
      <p className="text-[12px] font-bold text-slate-700">Hard copy to Dexter India</p>
      {sent.length ? (
        <ul className="mt-1.5 space-y-1">
          {sent.map((c) => (
            <li key={c.awb} className="flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-slate-700">
                {c.courier} · <span className="font-mono">{c.awb}</span>
              </span>
              <MPill>{c.status}</MPill>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-slate-500">
          Send the signed hard copy by Speed Post / courier. Your CRM records the docket number here so you can track it.
        </p>
      )}
    </div>
  )
}
