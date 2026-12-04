// The four steps of "Raise a complaint": ATM → problem → details & photo → review.
import { useMemo, useState } from 'react'
import { Check, LocateFixed, MapPin, Mic, MicOff, Phone, SearchX } from 'lucide-react'
import type { Site } from '@/data/network'
import { useToast } from '~/ds/useToast'
import { MBanner, MEmpty, MFacts, MField, MFilePick, MList, MRow, MSearch, MSegment, MTextarea, cx } from '../../ui'
import { MBlock } from './parts'
import { COMPLAINT_TYPES, REMARK_MAX, REMARK_MIN, geoText, getGeoFix, useVoiceTyping, type Draft, type GeoFix } from './model'

type Contacts = { frName: string; frMobile: string; frEmail: string; location: string; engineerName: string; engineerMobile: string; engineerType: string; engineerMatched: boolean }
type StepProps = { d: Draft; set: (p: Partial<Draft>) => void }

export function AtmStep({ d, set, sites, contacts, onPicked }: StepProps & { sites: Site[]; contacts: Contacts; onPicked: () => void }) {
  const [q, setQ] = useState('')
  const shown = sites.filter((s) => !q.trim() || `${s.atmId} ${s.siteId} ${s.location}`.toLowerCase().includes(q.toLowerCase().trim()))
  if (!sites.length) return <MEmpty icon={MapPin} title="No ATM mapped to your franchise" text="Call the help desk to get your ATMs mapped, then raise the complaint." />
  return (
    <>
      <p className="text-[15px] font-semibold text-slate-800">Which ATM has the problem?</p>
      {sites.length > 8 ? <MSearch value={q} onChange={setQ} placeholder="ATM ID, site ID or place" /> : null}
      <MList>
        {shown.map((s) => (
          <MRow
            key={s.atmId}
            icon={d.atmId === s.atmId ? Check : MapPin}
            tone={d.atmId === s.atmId ? 'emerald' : 'violet'}
            title={s.atmId}
            subtitle={`${s.location} · ${s.siteId}`}
            onClick={() => {
              set({ atmId: s.atmId })
              onPicked()
            }}
          />
        ))}
      </MList>
      {d.atmId ? (
        <MBlock title="Filled in for you">
          <MFacts
            items={[
              { label: 'FR name', value: contacts.frName },
              { label: 'FR mobile', value: contacts.frMobile },
              { label: 'FR email', value: contacts.frEmail },
              { label: 'Site location', value: contacts.location },
              { label: 'Site engineer', value: contacts.engineerName },
              { label: 'Engineer mobile', value: contacts.engineerMobile },
            ]}
          />
        </MBlock>
      ) : null}
    </>
  )
}

export function ProblemStep({ d, set, onPicked }: StepProps & { onPicked: () => void }) {
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const t = q.toLowerCase().trim()
    const hits = COMPLAINT_TYPES.filter((x) => x.toLowerCase().includes(t))
    const m = new Map<string, string[]>()
    hits.forEach((x) => {
      const [c, s] = x.split(' / ')
      m.set(c, [...(m.get(c) ?? []), s])
    })
    return { hits: hits.length, list: [...m.entries()] }
  }, [q])
  return (
    <>
      <p className="text-[15px] font-semibold text-slate-800">What is wrong?</p>
      <MSearch value={q} onChange={setQ} placeholder="Search, e.g. jam, network, UPS" />
      <p className="-mt-2 px-0.5 text-[12px] text-slate-500">
        {groups.hits} of {COMPLAINT_TYPES.length} problem types
      </p>
      {groups.list.length ? (
        groups.list.map(([cat, subs]) => (
          <section key={cat}>
            <h3 className="mb-2 px-0.5 text-[13px] font-bold tracking-wide text-slate-500 uppercase">{cat}</h3>
            <MList>
              {subs.map((s) => {
                const v = `${cat} / ${s}`
                const on = v === d.problemType
                return (
                  <button key={v} type="button" onClick={() => (set({ problemType: v }), onPicked())} className={cx('flex min-h-[56px] w-full items-center justify-between gap-2 px-3.5 text-left text-[14px] active:bg-slate-50', on ? 'font-bold text-[#1e3f95]' : 'font-semibold text-slate-800')}>
                    {s}
                    {on ? <Check size={18} className="shrink-0" /> : null}
                  </button>
                )
              })}
            </MList>
          </section>
        ))
      ) : (
        <MEmpty icon={SearchX} title="No matching problem type" text="Try another word, or pick the closest type and explain in the remark." />
      )}
    </>
  )
}

/** GPS line under a photo / video: taken automatically when the file is picked; retry if it failed. */
function GeoLine({ geo, busy, error, onRetry }: { geo: GeoFix | null; busy: boolean; error?: string; onRetry: () => void }) {
  if (geo)
    return (
      <p className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-emerald-700">
        <LocateFixed size={14} /> GPS {geoText(geo)}
      </p>
    )
  return (
    <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px]">
      <span className={error ? 'text-rose-600' : 'text-slate-500'}>{busy ? 'Getting your GPS location…' : error ?? 'No GPS location yet.'}</span>
      {!busy ? (
        <button type="button" onClick={onRetry} className="min-h-9 shrink-0 rounded-lg bg-[#eaf0fb] px-3 font-semibold text-[#1e3f95]">
          Get location
        </button>
      ) : null}
    </div>
  )
}

export function DetailsStep({ d, set, error, contacts }: StepProps & { error?: string; contacts: Contacts }) {
  const toast = useToast()
  const [geoBusy, setGeoBusy] = useState<'photo' | 'video' | null>(null)
  const [geoErr, setGeoErr] = useState<{ photo?: string; video?: string }>({})
  const voice = useVoiceTyping(
    (t) => set({ remark: (d.remark ? `${d.remark} ${t}` : t).slice(0, REMARK_MAX) }),
    (m) => toast.warning('Voice typing', m),
  )
  // UAT 04.12.2026: photo and video are taken with the GPS location of the site.
  const locate = (kind: 'photo' | 'video') => {
    setGeoBusy(kind)
    setGeoErr((x) => ({ ...x, [kind]: undefined }))
    getGeoFix()
      .then((g) => set(kind === 'photo' ? { photoGeo: g } : { videoGeo: g }))
      .catch((e: Error) => setGeoErr((x) => ({ ...x, [kind]: e.message })))
      .finally(() => setGeoBusy(null))
  }
  const tel = contacts.engineerMobile.replace(/[^\d+]/g, '')
  return (
    <>
      <p className="text-[15px] font-semibold text-slate-800">Tell us more</p>
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
        <p className="text-[11px] font-bold tracking-wide text-slate-500 uppercase">{contacts.engineerType} engineer for this problem</p>
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-bold text-slate-900">{contacts.engineerName}</span>
            <span className="block text-[13px] text-slate-500">{contacts.engineerMobile}{contacts.engineerMatched ? '' : ` · ${contacts.engineerType} engineer not mapped, site engineer shown`}</span>
          </span>
          {tel.length >= 10 ? (
            <a href={`tel:${tel}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-emerald-500 text-white" aria-label={`Call ${contacts.engineerName}`}>
              <Phone size={19} />
            </a>
          ) : null}
        </div>
        <p className="mt-2 text-[12px] text-slate-500">Call the engineer first and try FLM (first level maintenance) on the phone.</p>
      </div>
      <MField label="FLM (first level maintenance)" required hint="Did you try the basic checks with the engineer on the phone?">
        <MSegment<'Done' | 'Not Done'>
          value={d.flm}
          onChange={(v) => set({ flm: v, ...(v === 'Not Done' ? { flmFixed: false } : {}) })}
          options={[
            { value: 'Done', label: 'Done' },
            { value: 'Not Done', label: 'Not done' },
          ]}
        />
      </MField>
      {d.flm === 'Done' ? (
        <MField label="Did FLM fix the problem?" required>
          <MSegment<'yes' | 'no'>
            value={d.flmFixed ? 'yes' : 'no'}
            onChange={(v) => set({ flmFixed: v === 'yes' })}
            options={[
              { value: 'no', label: 'No, raise complaint' },
              { value: 'yes', label: 'Yes, it is fixed' },
            ]}
          />
        </MField>
      ) : null}
      {d.flmFixed ? <MBanner tone="success" title="No complaint needed">We save an FLM record for this ATM. No ticket is raised and no engineer visits (a site visit needs a ticket number).</MBanner> : null}
      <MField label="Remark" required htmlFor="c-remark" error={error} hint={voice.listening ? 'Listening… speak in Hindi or English.' : `${d.remark.length} / ${REMARK_MAX} · at least ${REMARK_MIN} characters`}>
        <div className="relative">
          <MTextarea id="c-remark" rows={4} maxLength={REMARK_MAX} value={d.remark} invalid={!!error} onChange={(e) => set({ remark: e.target.value })} placeholder={d.flmFixed ? 'What was wrong and how FLM fixed it' : 'Describe the issue in Hindi or English'} className={cx('pr-14', voice.listening && 'border-rose-400 ring-4 ring-rose-100')} />
          <button type="button" onClick={voice.toggle} aria-label={voice.listening ? 'Stop voice typing' : 'Type with your voice'} className={cx('absolute right-2 bottom-2 grid h-11 w-11 place-items-center rounded-full', voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-[#eaf0fb] text-[#1e3f95]')}>
            {voice.listening ? <MicOff size={19} /> : <Mic size={19} />}
          </button>
        </div>
      </MField>
      {!d.flmFixed ? (
        <>
          <MField label="Photo of the problem (with GPS)" hint="Taken with the camera; your GPS location is attached.">
            <MFilePick
              file={d.photo}
              accept="image/*"
              capture="environment"
              label="Take a photo"
              hint="Camera photo · GPS location attached"
              onPick={(f) => (set({ photo: f, photoGeo: null }), locate('photo'))}
              onClear={() => set({ photo: null, photoGeo: null })}
              below={d.photo ? <GeoLine geo={d.photoGeo} busy={geoBusy === 'photo'} error={geoErr.photo} onRetry={() => locate('photo')} /> : null}
            />
          </MField>
          <MField label="Video (optional, with GPS)">
            <MFilePick
              file={d.video}
              accept="video/*"
              capture="environment"
              label="Record a video"
              hint="Short clip of the error or noise · GPS attached"
              onPick={(f) => (set({ video: f, videoGeo: null }), locate('video'))}
              onClear={() => set({ video: null, videoGeo: null })}
              below={d.video ? <GeoLine geo={d.videoGeo} busy={geoBusy === 'video'} error={geoErr.video} onRetry={() => locate('video')} /> : null}
            />
          </MField>
        </>
      ) : null}
    </>
  )
}

export function ReviewStep({ d, contacts }: { d: Draft; contacts: Contacts }) {
  return (
    <>
      <p className="text-[15px] font-semibold text-slate-800">Check and submit</p>
      <MBlock title="Complaint">
        <MFacts
          items={[
            { label: 'ATM ID', value: d.atmId },
            { label: 'Site location', value: contacts.location },
            { label: 'Problem', value: d.problemType },
            { label: 'FLM', value: d.flm === 'Done' ? (d.flmFixed ? 'Done · fixed' : 'Done · not fixed') : 'Not done' },
            { label: 'Photo', value: d.photo ? `${d.photo.name}${d.photoGeo ? ` · GPS ${geoText(d.photoGeo)}` : ' · no GPS'}` : 'None' },
            { label: 'Video', value: d.video ? `${d.video.name}${d.videoGeo ? ` · GPS ${geoText(d.videoGeo)}` : ' · no GPS'}` : 'None' },
          ]}
        />
        <p className="mt-3 text-[11px] font-medium text-slate-500">Remark</p>
        <p className="mt-0.5 text-[14px] whitespace-pre-line text-slate-800">{d.remark.trim()}</p>
      </MBlock>
      <MBlock title="Contacts">
        <MFacts
          items={[
            { label: 'FR', value: `${contacts.frName} · ${contacts.frMobile}` },
            { label: 'FR email', value: contacts.frEmail },
            { label: `${contacts.engineerType} engineer`, value: contacts.engineerName },
            { label: 'Engineer mobile', value: contacts.engineerMobile },
          ]}
        />
      </MBlock>
      <p className="px-0.5 text-[12px] text-slate-500">{d.flmFixed ? 'Only an FLM record is saved: no complaint and no ticket.' : 'A unique complaint number is created when you submit and you get an alert. The ticket number follows by e-mail within 3–5 hours and shows on the complaint.'}</p>
    </>
  )
}
