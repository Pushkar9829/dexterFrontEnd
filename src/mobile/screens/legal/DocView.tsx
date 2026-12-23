// One legal document kind (LOI / Affidavit / Agreement, and KYC / PVC originals in API mode): per site the status,
// what to do, versions, signed uploads, viewing the file, and upload / re-upload of the signed copy.
import { useState } from 'react'
import { Eye, FileSignature, History, UploadCloud } from 'lucide-react'
import { DOC_META, cardNote, currentVersion, recordAccess, submitSignedUpload, type DocKind, type LegalDoc } from '@/data/legal'
import { LEGAL_SEQUENCE, type LegalDocKey } from '@/data/network'
import { apiEnabled } from '@/lib/api'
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
import { ACCEPT, FILE_HINT, fileProblem, useViewFile } from './files'
import type { LegalData } from './useLegalData'

const KIND_KEY: Partial<Record<DocKind, LegalDocKey>> = { LOI: 'LOI', AFF: 'Affidavit', AGR: 'Agreement', KYC: 'KYC', PVC: 'PVC' }

/** Plain-words status for the franchisee. */
export const docStatusLabel = (s: string) =>
  s === 'Action Required' ? 'Sign and upload' : s === 'Resubmission Required' ? 'Rejected — upload again' : s
export const docTone = (s: string) => (s === 'Action Required' ? 'brand' : toneOfStatus(s))

export function DocCard({ d, data }: { d: LegalDoc; data: LegalData }) {
  const toast = useToast()
  const viewFile = useViewFile()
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

  // client 14.12.2026: view only. Opens the stored file.
  const view = () => {
    if (!apiEnabled || v?.fileId) recordAccess(d.id, 'Viewed', 'Mobile app', who, `${m.short} · ${d.version}.pdf`)
    viewFile({ fileId: v?.fileId, name: v?.file })
  }
  const pick = (f: File) => {
    const bad = fileProblem(f)
    setErr(bad ?? '')
    if (!bad) setFile(f)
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
        <MPill tone={docTone(d.status)}>{docStatusLabel(d.status)}</MPill>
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
          d.status === 'Approved' ? null : { label: 'Signed copy due', value: fmtDate(d.dueDate) },
          { label: 'File', value: v?.file ?? '—' },
          // the server does not send the page count / size of the original, so they are shown in demo mode only
          apiEnabled ? null : { label: 'Size', value: v ? `${v.pages} pages · ${v.sizeMb.toFixed(1)} MB` : '—' },
          v?.sharedAt ? { label: 'Shared on', value: fmtDate(v.sharedAt) } : null,
          d.esign
            ? { label: 'e-Sign', value: d.esign.signedAt ? `${d.esign.status} · ${fmtDate(d.esign.signedAt)}` : d.esign.status }
            : null,
          d.status === 'Approved' && d.approvedAt ? { label: 'Approved on', value: fmtDate(d.approvedAt) } : null,
        ]}
      />

      {d.kind === 'AGR' ? <AgreementStages d={d} /> : null}
      {d.instructions ? <MBanner title="Instructions from the Legal team">{d.instructions}</MBanner> : null}
      {d.kind === 'AFF' && d.status !== 'Approved' ? <AffidavitCaution /> : null}
      <Couriers d={d} />

      <MButton block variant="secondary" icon={Eye} onClick={view} disabled={d.kind === 'AGR' && d.status !== 'Approved'}>
        {d.kind === 'AGR'
          ? d.status === 'Approved'
            ? `View agreement ${d.version}`
            : 'View after approval'
          : d.kind === 'AFF' && d.status !== 'Approved'
            ? 'View affidavit format'
            : `View ${m.short} ${d.version}`}
      </MButton>

      {canUpload ? (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="text-[13px] font-bold text-slate-900">
            {d.status === 'Resubmission Required' ? 'Upload the signed copy again' : 'Upload the signed copy'}
          </p>
          <ol className="list-decimal space-y-1 pl-5 text-[13px] text-slate-600">
            <li>Open and print the {m.short}.</li>
            <li>{m.sign}</li>
            <li>Scan it (one PDF is best) and upload it here.</li>
          </ol>
          <MFilePick
            file={file}
            onPick={pick}
            onClear={() => setFile(null)}
            accept={ACCEPT}
            hint={FILE_HINT}
            label="Choose the signed copy"
          />
          {err ? <MBanner tone="error">{err}</MBanner> : null}
          <MButton block icon={UploadCloud} disabled={!file} onClick={() => setAsk(true)}>
            Send signed {m.short} {d.version}
          </MButton>
        </div>
      ) : null}

      {d.versions.length > 1 || d.uploads.length ? (
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-[13px] font-semibold text-[#1453ca]">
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
                  <MPill>{u.decision ?? 'Awaiting review'}</MPill>
                </span>
                <span className="block text-slate-500">
                  {fmtDateTime(u.uploadedAt)} · {u.by}
                  {u.reason ? ` · ${u.reason}` : ''}
                </span>
                {u.fileId ? (
                  <MButton size="md" variant="ghost" icon={Eye} onClick={() => viewFile({ fileId: u.fileId, name: u.file })}>
                    Open
                  </MButton>
                ) : null}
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
  const docs = data.legalDocs.filter((d) => d.kind === kind).sort((a, b) => rankDoc(a) - rankDoc(b))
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
export const rankDoc = (d: LegalDoc) => RANK[d.status] ?? 4

/**
 * Agreement stages for one site: Link shared → signing (one side / both sides pending) → Submitted (signed copy
 * uploaded by Dexter) → Approved by Admin (then the franchisee can view it any time).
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
          Sign with the eSign link (OTP) Dexter sent you. The Legal team uploads the signed agreement; you can view it here once Admin
          approves it.
        </p>
      ) : null}
    </div>
  )
}

/** client 13.12.2026: the same caution the admin upload shows for an affidavit. */
const CAUTION: [string, string][] = [
  ['शपथ-पत्र (Affidavit): ₹100 के स्टाम्प पेपर पर नोटरी करवाएं।', 'Get the Affidavit notarized on a ₹100 stamp paper.'],
  [
    'फ़ोटो एवं आधार कार्ड: इसके साथ एक रंगीन पासपोर्ट साइज़ फ़ोटो और आधार कार्ड की फ़ोटोकॉपी संलग्न करें।',
    'Attach one colour passport-size photograph and a photocopy of your Aadhaar Card.',
  ],
  [
    'दस्तावेज़ अपलोड करने से पहले अपने Dexter India Representative से पहले बात कर लें।',
    'Before uploading the documents, please speak with your Dexter India Representative.',
  ],
  [
    'महत्वपूर्ण निर्देश: किसी भी प्रकार की गलती होने पर दस्तावेज़ दोबारा तैयार करवाने होंगे।',
    'In case of any errors, the documents will have to be prepared again.',
  ],
]
function AffidavitCaution() {
  return (
    <MBanner tone="warning" title="महत्वपूर्ण सावधानी (Important Caution)">
      <ul className="mt-1 list-disc space-y-1.5 pl-4">
        {CAUTION.map(([hi, en]) => (
          <li key={en}>
            {hi}
            <br />
            {en}
          </li>
        ))}
      </ul>
    </MBanner>
  )
}

/** Courier records of the originals, both directions. The affidavit hard copy must be sent to Dexter India. */
function Couriers({ d }: { d: LegalDoc }) {
  const list = d.couriers ?? []
  const needsCopy = d.kind === 'AFF' && !list.some((c) => c.direction === 'From Franchise')
  if (!list.length && !needsCopy) return null
  return (
    <div className="rounded-xl bg-slate-50 p-3 text-[13px]">
      <p className="text-[12px] font-bold text-slate-700">{list.length ? 'Courier records' : 'Hard copy to Dexter India'}</p>
      {list.length ? (
        <ul className="mt-1.5 space-y-2">
          {list.map((c, i) => (
            <li key={`${c.awb}-${i}`} className="flex items-start justify-between gap-2">
              <span className="min-w-0 text-slate-700">
                <span className="block font-semibold">{c.direction}</span>
                <span className="block break-words">
                  {c.courier} · <span className="font-mono">{c.awb}</span>
                </span>
                <span className="block text-[12px] text-slate-500">
                  Dispatched {c.dispatchedAt ? fmtDate(c.dispatchedAt) : '—'} · Delivered {c.deliveredAt ? fmtDate(c.deliveredAt) : '—'}
                </span>
              </span>
              <MPill>{c.status}</MPill>
            </li>
          ))}
        </ul>
      ) : null}
      {needsCopy ? (
        <p className="mt-1 text-slate-500">
          Send the signed hard copy by Speed Post / courier. Your CRM records the docket number here so you can track it.
        </p>
      ) : null}
    </div>
  )
}
