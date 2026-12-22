// One stage of a site's installation checklist (v1 StageView): checklist statuses, remarks, photos (GPS camera /
// gallery), activation dates, documentation, final status. Same store actions as v1.
import { useRef, useState } from 'react'
import { CheckCircle2, Lock } from 'lucide-react'
import { useChecklists, wid } from '@/data/workflow'
import { useFranchises } from '@/data/franchises'
import { useSecurityDeposits } from '@/data/financeSdStore'
import { useSites } from '@/data/network'
import { apiEnabled } from '@/lib/api'
import {
  DOC_FIELDS,
  STAGES,
  addPhoto,
  currentGps,
  franchiseContactOf,
  installCompletion,
  isEditable,
  itemLabel,
  mockGps,
  mockPhoto,
  readImage,
  updateActivation,
  updateEntry,
  type ChecklistEntry,
  type InstallRecord,
  type PhotoStage,
  type StageKey,
} from '@/data/siteInstallation'
import { MBanner, MCard, MFacts, MField, MHero, MInput, MScreen, MSelect, cx, MTextarea } from '@/mobile/ui'
import { Photos } from './Photos'
import { ReviewPill, SubmitBox } from './shared'
import { fmtDay } from '@/lib/format'

export function StageView({ r, stage }: { r: InstallRecord; stage: StageKey }) {
  const cfg = useChecklists()
  const meta = STAGES.find((s) => s.key === stage)!
  const editable = isEditable(r)
  const [err, setErr] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<HTMLInputElement>(null)
  const target = useRef<{ stage: PhotoStage; itemKey: string; replacesId?: string; source: 'GPS Camera' | 'Gallery' } | null>(null)

  // GPS camera: opens the phone camera; the photo is tagged with the phone's real location.
  const gpsShot = (ps: PhotoStage, itemKey: string, replacesId?: string) => {
    if (!apiEnabled) {
      // offline demo (no backend, no camera): a labelled placeholder with a simulated position
      const gps = mockGps()
      const res = addPhoto(r.id, {
        stage: ps,
        itemKey,
        name: `${wid('GPS')}_${itemKey}.jpg`,
        dataUrl: mockPhoto(itemLabel(ps, itemKey), gps),
        source: 'GPS Camera',
        gps,
        role: 'Franchise',
        replacesId,
      })
      setErr(res.ok ? '' : res.error)
      return
    }
    target.current = { stage: ps, itemKey, replacesId, source: 'GPS Camera' }
    camRef.current?.click()
  }
  const pickGallery = (ps: PhotoStage, itemKey: string, replacesId?: string) => {
    target.current = { stage: ps, itemKey, replacesId, source: 'Gallery' }
    fileRef.current?.click()
  }
  // The real file is sent with the photo (uploaded to the server in API mode); the small preview stays local.
  const onFiles = async (files: FileList | null) => {
    const t = target.current
    if (!files?.length || !t) return
    const gps = await currentGps()
    let failed = false
    for (const file of Array.from(files).slice(0, t.replacesId ? 1 : 10)) {
      const dataUrl = await readImage(file)
      const name = t.source === 'GPS Camera' ? `${wid('GPS')}_${t.itemKey}.jpg` : file.name
      const res = addPhoto(r.id, {
        stage: t.stage,
        itemKey: t.itemKey,
        name,
        dataUrl,
        source: t.source,
        gps,
        role: 'Franchise',
        replacesId: t.replacesId,
        file,
      })
      if (!res.ok) {
        setErr(res.error)
        failed = true
        break
      }
    }
    if (t.source === 'GPS Camera' && !gps) setErr('Photo saved without GPS. Turn on Location for the app to tag site photos.')
    else if (!failed) setErr('')
    target.current = null
    if (fileRef.current) fileRef.current.value = ''
    if (camRef.current) camRef.current.value = ''
  }
  const setStatus = (
    s: 'readiness' | 'equipment' | 'documentation',
    key: string,
    next: Partial<Pick<ChecklistEntry, 'status' | 'value' | 'franchiseRemark'>>,
  ) => {
    const res = updateEntry(r.id, s, key, next, 'Franchise')
    setErr(res.ok ? '' : res.error)
  }
  const photoBlock = (ps: PhotoStage, itemKey: string) => (
    <Photos
      r={r}
      stage={ps}
      itemKey={itemKey}
      editable={editable}
      onGps={(rep) => gpsShot(ps, itemKey, rep)}
      onGallery={(rep) => pickGallery(ps, itemKey, rep)}
    />
  )

  return (
    <MScreen>
      <MHero tone="violet" eyebrow={`${r.siteId} · Stage ${meta.n} of 6`} title={meta.label} />
      {!editable ? (
        <MBanner tone="info" title="Read only">
          <span className="inline-flex items-center gap-1">
            <Lock size={13} /> {r.locked ? 'This site is approved.' : 'With Admin for approval.'}
          </span>
        </MBanner>
      ) : null}
      {err ? <MBanner tone="error">{err}</MBanner> : null}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFiles(e.target.files)} />

      {stage === 'info' ? <InfoCard r={r} /> : null}
      {stage === 'tis' ? <TisCard r={r} /> : null}

      {/* v1 (Sumit) checklist table columns: Sl · Particulars · Status · Photo — one card per row here */}
      {stage === 'readiness' || stage === 'equipment' ? (
        <div className="grid grid-cols-[2.5rem_1fr_auto] gap-2 px-3.5 text-[11px] font-bold tracking-wide text-slate-500 uppercase">
          <span>Sl</span>
          <span>Particulars</span>
          <span>Status · Photo</span>
        </div>
      ) : null}
      {stage === 'readiness' || stage === 'equipment'
        ? cfg[stage]
            .filter((i) => i.active)
            .map((it, idx) => {
              const e = r[stage][it.key] ?? { status: 'Pending', crmReview: 'Not Reviewed' as const }
              return (
                <ItemCard key={it.key} sl={idx + 1} title={it.label} review={e.crmReview} crmRemark={e.crmRemark}>
                  {editable ? (
                    <MField label="Status">
                      <MSelect value={e.status} onChange={(ev) => setStatus(stage, it.key, { status: ev.target.value })}>
                        {[...new Set([...it.statuses, ...(it.key === 'vsat_company' ? [] : ['Pending']), e.status])].map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </MSelect>
                    </MField>
                  ) : (
                    <MFacts cols={1} items={[{ label: 'Status', value: e.status }]} />
                  )}
                  {it.key === 'vsat_company' && e.status === 'Company name' ? (
                    <MInput
                      key={e.value ?? ''}
                      defaultValue={e.value ?? ''}
                      disabled={!editable}
                      placeholder="Router / V-SAT company"
                      onBlur={(ev) => ev.target.value !== (e.value ?? '') && setStatus(stage, it.key, { value: ev.target.value })}
                    />
                  ) : null}
                  {it.photos !== 'None' ? (
                    <div className="space-y-1.5">
                      <p className="text-[13px] font-semibold text-slate-700">Photo</p>
                      {photoBlock(stage, it.key)}
                    </div>
                  ) : null}
                  {editable ? (
                    <MTextarea
                      rows={2}
                      key={`r-${e.franchiseRemark ?? ''}`}
                      defaultValue={e.franchiseRemark ?? ''}
                      placeholder="Your remark (optional)"
                      onBlur={(ev) =>
                        ev.target.value !== (e.franchiseRemark ?? '') && setStatus(stage, it.key, { franchiseRemark: ev.target.value })
                      }
                    />
                  ) : null}
                </ItemCard>
              )
            })
        : null}

      {stage === 'activation' ? (
        <ItemCard title="Go-live" review={r.activation.crmReview} crmRemark={r.activation.crmRemark}>
          {(['techLive', 'cashLive'] as const).map((k) => (
            <div key={k} className="grid grid-cols-2 gap-2">
              <MField label={k === 'techLive' ? 'Tech Live' : 'Cash Live'}>
                <MSelect
                  disabled={!editable}
                  value={r.activation[k]}
                  onChange={(e) => {
                    const v = e.target.value as 'Pending' | 'Live'
                    updateActivation(r.id, k === 'techLive' ? { techLive: v } : { cashLive: v }, 'Franchise')
                  }}
                >
                  <option value="Pending">Pending</option>
                  <option value="Live">Live</option>
                </MSelect>
              </MField>
              <MField label={k === 'techLive' ? 'Tech Live Date' : 'Cash Live Date'}>
                <MInput
                  disabled={!editable}
                  type="date"
                  value={r.activation[k === 'techLive' ? 'techLiveDate' : 'cashLiveDate']}
                  onChange={(e) =>
                    updateActivation(
                      r.id,
                      k === 'techLive' ? { techLiveDate: e.target.value } : { cashLiveDate: e.target.value },
                      'Franchise',
                    )
                  }
                />
              </MField>
            </div>
          ))}
          <p className="text-[12px] text-slate-500">
            Projection Completion Date: <span className="font-semibold text-slate-800">{fmtDay(r.activation.projectionDate)}</span>
          </p>
          <p className="text-[13px] font-semibold text-slate-700">Activation proof</p>
          {photoBlock('activation', 'proof')}
        </ItemCard>
      ) : null}

      {stage === 'documentation'
        ? DOC_FIELDS.map((d) => {
            const e = r.documentation[d.key] ?? { status: 'Pending', crmReview: 'Not Reviewed' as const }
            // client 09.12.2026: view-only — handled by Legal / Finance / Onboarding / Apna App, read here live
            return (
              <ItemCard key={d.key} title={d.label} review="View only">
                <MFacts cols={1} items={[{ label: 'Status', value: `${e.status}${e.linked ? ` · from ${e.linked}` : ''}` }]} />
              </ItemCard>
            )
          })
        : null}

      {stage === 'final' ? <FinalCard r={r} /> : null}
      {stage !== 'info' ? <SubmitBox r={r} /> : null}
    </MScreen>
  )
}

function ItemCard({
  sl,
  title,
  review,
  crmRemark,
  children,
}: {
  sl?: number
  title: string
  review: string
  crmRemark?: string
  children: React.ReactNode
}) {
  const fix = review === 'Correction Requested'
  return (
    <MCard className={cx('space-y-3 p-3.5', fix && 'border-rose-300')}>
      <div className="flex items-start justify-between gap-2">
        <span className="flex min-w-0 items-start gap-2 text-[14px] font-semibold text-slate-900">
          {sl != null ? (
            <span className="mt-px grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-slate-100 px-1 text-[11px] font-bold text-slate-600">
              {sl}
            </span>
          ) : null}
          {title}
        </span>
        <ReviewPill review={review} />
      </div>
      {fix && crmRemark ? (
        <p className="rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">CRM: {crmRemark}</p>
      ) : null}
      {children}
    </MCard>
  )
}

/** Stage 2 · TIS (view only here): entered by the Dexter project team on the site's TIS record. */
function TisCard({ r }: { r: InstallRecord }) {
  const { sites } = useSites()
  const t = sites.find((s) => s.siteId === r.siteId)?.tis
  if (!t)
    return (
      <MCard className="p-3.5 text-[13px] text-slate-500">The Dexter project team has not entered the TIS details for this site yet.</MCard>
    )
  return (
    <MCard className="p-3.5">
      <MFacts
        cols={1}
        items={[
          { label: 'TIS created by', value: t.otherName ? `${t.createdBy} — ${t.otherName}` : t.createdBy },
          { label: 'Responsible', value: t.responsible },
          { label: 'Created on', value: t.createdOn.slice(0, 10) },
          { label: 'Site model', value: t.model ?? '—' },
          { label: 'Close date', value: t.closedOn ?? 'Open' },
        ]}
      />
    </MCard>
  )
}

function InfoCard({ r }: { r: InstallRecord }) {
  const { sites } = useSites()
  const frs = useFranchises()
  const deposits = useSecurityDeposits()
  const site = sites.find((s) => s.siteId === r.siteId)
  const fr = frs.find((f) => f.id === r.frId)
  // v1 (Sumit) "1. Franchise & Site Information" — same labels and order; v2's extra facts follow.
  const fc = franchiseContactOf(fr, r.franchiseContact)
  const sd = deposits.find((d) => d.siteId === r.siteId || (!!site && d.atmId === site.atmId))
  return (
    <MCard className="p-3.5">
      <MFacts
        cols={1}
        items={[
          { label: 'Site ID', value: r.siteId },
          { label: 'Name of Franchisee', value: fr?.name ?? r.frId },
          { label: 'FR Contact Number', value: fc.mobile || '—' },
          { label: 'FR Email', value: fc.email || '—' },
          { label: 'Site Location', value: site ? `${site.address}, ${site.district}, ${site.state} – ${site.pin}` : '—' },
          { label: 'Model', value: site?.siteType ?? '—' },
          { label: 'SD Status', value: sd?.status || 'No deposit on record' },
          { label: 'Project executive', value: r.executive },
          { label: 'CRM executive', value: r.crmExecutive },
          { label: 'Target date', value: fmtDay(r.targetDate) },
        ]}
      />
    </MCard>
  )
}

function FinalCard({ r }: { r: InstallRecord }) {
  const comp = installCompletion(r)
  return (
    <>
      <MCard className="p-3.5">
        <MFacts
          items={[
            { label: 'Overall Status', value: comp.pct === 100 ? 'Complete' : `Incomplete (${comp.pct}%)` },
            { label: 'Submission', value: r.franchiseSubmittedAt ? `Submitted ${fmtDay(r.franchiseSubmittedAt)}` : 'Not submitted' },
            { label: 'CRM verification', value: r.submittedAt ? `Verified by ${r.submittedBy} · ${fmtDay(r.submittedAt)}` : 'Pending' },
            { label: 'Admin approval', value: r.approval },
            { label: 'Approved by', value: r.approvedBy ?? '—' },
            { label: 'Approval date', value: fmtDay(r.approvedAt) },
          ]}
        />
      </MCard>
      {r.approval === 'Approved' ? (
        <MBanner tone="success" title="Site approved">
          <span className="inline-flex items-center gap-1">
            <CheckCircle2 size={13} /> Final approval received.
          </span>
        </MBanner>
      ) : null}
      {r.status === 'Rejected by Admin' ? (
        <MBanner tone="error" title="Correction remarks">
          {r.adminRemarks}
        </MBanner>
      ) : null}
    </>
  )
}
