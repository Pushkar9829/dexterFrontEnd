// The four steps of "Raise a complaint": ATM → problem → details & photo → review.
import { useMemo, useState } from 'react'
import { Check, MapPin, Mic, MicOff, SearchX } from 'lucide-react'
import type { Site } from '@/data/network'
import { useToast } from '~/ds/useToast'
import { MEmpty, MFacts, MField, MFilePick, MList, MRow, MSearch, MSegment, MTextarea, cx } from '../../ui'
import { MBlock } from './parts'
import { COMPLAINT_TYPES, REMARK_MAX, REMARK_MIN, useVoiceTyping, type Draft } from './model'

type Contacts = { frName: string; frMobile: string; frEmail: string; location: string; engineerName: string; engineerMobile: string }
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
              { label: 'ATM engineer', value: contacts.engineerName },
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

export function DetailsStep({ d, set, error }: StepProps & { error?: string }) {
  const toast = useToast()
  const voice = useVoiceTyping(
    (t) => set({ remark: (d.remark ? `${d.remark} ${t}` : t).slice(0, REMARK_MAX) }),
    (m) => toast.warning('Voice typing', m),
  )
  return (
    <>
      <p className="text-[15px] font-semibold text-slate-800">Tell us more</p>
      <MField label="FLM (first line maintenance)" required hint="Did you or the engineer already try the basic checks?">
        <MSegment<'Done' | 'Not Done'>
          value={d.flm}
          onChange={(v) => set({ flm: v })}
          options={[
            { value: 'Done', label: 'Done' },
            { value: 'Not Done', label: 'Not done' },
          ]}
        />
      </MField>
      <MField label="Remark" required htmlFor="c-remark" error={error} hint={voice.listening ? 'Listening… speak in Hindi or English.' : `${d.remark.length} / ${REMARK_MAX} · at least ${REMARK_MIN} characters`}>
        <div className="relative">
          <MTextarea id="c-remark" rows={4} maxLength={REMARK_MAX} value={d.remark} invalid={!!error} onChange={(e) => set({ remark: e.target.value })} placeholder="Describe the issue in Hindi or English" className={cx('pr-14', voice.listening && 'border-rose-400 ring-4 ring-rose-100')} />
          <button type="button" onClick={voice.toggle} aria-label={voice.listening ? 'Stop voice typing' : 'Type with your voice'} className={cx('absolute right-2 bottom-2 grid h-11 w-11 place-items-center rounded-full', voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-[#eaf0fb] text-[#1e3f95]')}>
            {voice.listening ? <MicOff size={19} /> : <Mic size={19} />}
          </button>
        </div>
      </MField>
      <MField label="Photo of the problem" hint="Helps the engineer come prepared.">
        <MFilePick file={d.photo} accept="image/*" label="Take or choose a photo" hint="Photo from camera or gallery" onPick={(f) => set({ photo: f })} onClear={() => set({ photo: null })} />
      </MField>
      <MField label="Video (optional)">
        <MFilePick file={d.video} accept="video/*" label="Record or choose a video" hint="Short clip of the error or noise" onPick={(f) => set({ video: f })} onClear={() => set({ video: null })} />
      </MField>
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
            { label: 'FLM', value: d.flm },
            { label: 'Photo', value: d.photo?.name ?? 'None' },
            { label: 'Video', value: d.video?.name ?? 'None' },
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
            { label: 'ATM engineer', value: contacts.engineerName },
            { label: 'Engineer mobile', value: contacts.engineerMobile },
          ]}
        />
      </MBlock>
      <p className="px-0.5 text-[12px] text-slate-500">The complaint number is created when you submit. The docket number is added later by the backend team and shows on the complaint.</p>
    </>
  )
}
