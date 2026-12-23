// One stage of a site's installation checklist (v1 StageView): checklist statuses, remarks, photos (GPS camera /
// gallery), activation dates, documentation, final status. Same store actions as v1.
import { useRef, useState } from 'react'
import { Lock } from 'lucide-react'
import { useChecklists, wid } from '@/data/workflow'
import { useMasterOptions } from '@/lib/masters'
import { apiEnabled } from '@/lib/api'
import {
  DOC_FIELDS,
  STAGES,
  addPhoto,
  currentGps,
  isEditable,
  itemLabel,
  mockGps,
  mockPhoto,
  readImage,
  updateEntry,
  type ChecklistEntry,
  type InstallRecord,
  type PhotoStage,
  type StageKey,
} from '@/data/siteInstallation'
import { MBanner, MCard, MFacts, MField, MHero, MInput, MScreen, MSelect, cx, MTextarea } from '@/mobile/ui'
import { ATM_MAKES, checklistRows } from './checklist'
import { FinalCard, InfoCard, TisCard } from './cards'
import { GoLive } from './GoLive'
import { Photos } from './Photos'
import { ReviewPill, SubmitBox } from './shared'
import { fmtDay } from '@/lib/format'

const MAX_FILES = 10
const MAX_BYTES = 10 * 1024 * 1024

export function StageView({ r, stage }: { r: InstallRecord; stage: StageKey }) {
  const cfg = useChecklists()
  // ATM machine make = the 'machineTypes' master, as on the admin form (built-in list while it has no active value)
  const makeMaster = useMasterOptions('machineTypes', { fallback: ATM_MAKES }).options
  const makes: { value: string; label: string }[] = makeMaster.some((o) => !o.inactive) ? makeMaster : ATM_MAKES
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
    // the server takes JPG / PNG up to 10 MB: tell the user now, not after the upload fails
    const picked = Array.from(files).slice(0, t.replacesId ? 1 : MAX_FILES)
    const ok = picked.filter((f) => /^image\/(jpeg|png)$/.test(f.type) && f.size <= MAX_BYTES)
    const skipped = files.length - ok.length
    const note = skipped ? `${skipped} file(s) skipped. Pick JPG or PNG photos up to 10 MB, ${t.replacesId ? 1 : MAX_FILES} at a time.` : ''
    const gps = ok.length ? await currentGps() : undefined
    let failed = false
    for (const file of ok) {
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
    if (!failed)
      setErr(note || (t.source === 'GPS Camera' && !gps ? 'Photo saved without GPS. Turn on Location for the app to tag site photos.' : ''))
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
      <MHero tone="violet" eyebrow={`${r.siteId} · Stage ${meta.n} of ${STAGES.length}`} title={meta.label} />
      {!editable ? (
        <MBanner tone="info" title="Read only">
          <span className="inline-flex items-center gap-1">
            <Lock size={13} /> {r.locked ? 'This site is approved.' : 'With Admin for approval.'}
          </span>
        </MBanner>
      ) : null}
      {err ? <MBanner tone="error">{err}</MBanner> : null}
      <input ref={fileRef} type="file" accept="image/jpeg,image/png" multiple hidden onChange={(e) => void onFiles(e.target.files)} />
      <input
        ref={camRef}
        type="file"
        accept="image/jpeg,image/png"
        capture="environment"
        hidden
        onChange={(e) => void onFiles(e.target.files)}
      />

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
        ? checklistRows(cfg, stage).map(({ it, stage: ds, label }, idx) => {
            const e = r[ds][it.key] ?? { status: 'Pending', crmReview: 'Not Reviewed' as const }
            const company = it.key === 'vsat_company'
            const make = it.key === 'atm_type'
            return (
              <ItemCard
                key={`${ds}.${it.key}`}
                sl={idx + 1}
                title={it.mandatory ? label : `${label} (optional)`}
                review={e.crmReview}
                crmRemark={e.crmRemark}
              >
                {!editable ? (
                  <MFacts
                    cols={1}
                    items={[
                      make
                        ? { label: 'ATM Machine', value: makes.find((m) => m.value === e.value)?.label ?? e.value }
                        : { label: 'Status', value: company && e.value ? e.value : e.status },
                    ]}
                  />
                ) : make ? (
                  // the make has no status of its own (row 2 carries it): picking one marks the item delivered, as on admin
                  <MField label="ATM Machine">
                    <MSelect
                      value={e.value ?? ''}
                      onChange={(ev) =>
                        setStatus(ds, it.key, {
                          value: ev.target.value,
                          status: ev.target.value ? (it.statuses.find((s) => s !== 'Pending') ?? 'Delivered') : 'Pending',
                        })
                      }
                    >
                      <option value="">Select ATM Machine</option>
                      {[...makes, ...(e.value && !makes.some((m) => m.value === e.value) ? [{ value: e.value, label: e.value }] : [])].map(
                        (m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ),
                      )}
                    </MSelect>
                  </MField>
                ) : (
                  <MField label="Status">
                    <MSelect value={e.status} onChange={(ev) => setStatus(ds, it.key, { status: ev.target.value })}>
                      {[...new Set([...it.statuses, ...(company ? [] : ['Pending']), e.status])].map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </MSelect>
                  </MField>
                )}
                {editable && company && e.status === 'Company name' ? (
                  <MInput
                    key={e.value ?? ''}
                    defaultValue={e.value ?? ''}
                    placeholder="e.g. Nelco, Hughes, Airtel, Tata Teleservices, Jio"
                    onBlur={(ev) => ev.target.value !== (e.value ?? '') && setStatus(ds, it.key, { value: ev.target.value })}
                  />
                ) : null}
                {/* entered by the Dexter team on the admin form; view only here */}
                {stage === 'equipment' && !company ? (
                  <MFacts
                    items={[
                      { label: 'Vendor', value: e.vendor },
                      { label: 'Delivery date', value: fmtDay(e.deliveryDate) },
                      { label: 'Installation date', value: fmtDay(e.installDate) },
                    ]}
                  />
                ) : null}
                {editable ? (
                  <MField label="Franchise remark">
                    <MTextarea
                      rows={2}
                      maxLength={500}
                      key={`r-${e.franchiseRemark ?? ''}`}
                      defaultValue={e.franchiseRemark ?? ''}
                      placeholder="Your remark (optional)"
                      onBlur={(ev) =>
                        ev.target.value !== (e.franchiseRemark ?? '') && setStatus(ds, it.key, { franchiseRemark: ev.target.value })
                      }
                    />
                  </MField>
                ) : e.franchiseRemark ? (
                  <MFacts cols={1} items={[{ label: 'Franchise remark', value: e.franchiseRemark }]} />
                ) : null}
                {it.photos !== 'None' ? (
                  <div className="space-y-1.5">
                    <p className="text-[13px] font-semibold text-slate-700">Photos</p>
                    {photoBlock(ds, it.key)}
                  </div>
                ) : null}
              </ItemCard>
            )
          })
        : null}

      {stage === 'activation' ? (
        <ItemCard title="Go-live" review={r.activation.crmReview} crmRemark={r.activation.crmRemark}>
          <GoLive r={r} editable={editable} onError={setErr} />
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
      {crmRemark ? (
        <p
          className={cx('rounded-xl px-3 py-2 text-[12px] font-semibold', fix ? 'bg-rose-50 text-rose-700' : 'bg-slate-50 text-slate-600')}
        >
          CRM: {crmRemark}
        </p>
      ) : null}
      {children}
    </MCard>
  )
}
