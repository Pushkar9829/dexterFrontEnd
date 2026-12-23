// Site journey: every step from registration to the operations handover, one timeline per site (data/journey.ts).
// List of sites → timeline, kept in the URL (?view=site&id=<siteId>). One site only: its timeline opens straight away.
import { useCallback, useEffect, useState } from 'react'
import { Check, Clock, Lock, MapPin, Route } from 'lucide-react'
import { getJourney, journeySteps, type Journey as Data, type JourneySite, type StepState } from '../data/journey'
import { useMobileUser } from '../data/mobileSession'
import { useView } from '../nav'
import { MBanner, MButton, MCard, MEmpty, MHero, MPill, MScreen, MSection, MSkeleton, cx, type Tone } from '../ui'

const STATE: Record<StepState, { text: string; tone: Tone; dot: string }> = {
  Done: { text: 'Done', tone: 'emerald', dot: 'bg-emerald-500 text-white' },
  'In Progress': { text: 'In progress', tone: 'amber', dot: 'bg-amber-500 text-white' },
  Pending: { text: 'Pending', tone: 'slate', dot: 'border-2 border-slate-300 bg-white text-slate-500' },
  Locked: { text: 'Locked', tone: 'slate', dot: 'bg-slate-200 text-slate-500' },
}

function Bar({ done, total, onDark }: { done: number; total: number; onDark?: boolean }) {
  return (
    <div>
      <div className={cx('h-2 overflow-hidden rounded-full', onDark ? 'bg-white/25' : 'bg-slate-100')}>
        <div
          className={cx('h-full rounded-full', onDark ? 'bg-white' : 'bg-[#1453ca]')}
          style={{ width: `${Math.round((done / total) * 100)}%` }}
        />
      </div>
      <p className={cx('mt-1.5 text-[12px]', onDark ? 'text-white/90' : 'text-slate-500')}>
        {done} of {total} steps done
      </p>
    </div>
  )
}

function Timeline({ data, site }: { data: Data; site: JourneySite }) {
  const steps = journeySteps(data, site)
  return (
    <>
      <MHero
        icon={Route}
        eyebrow={site.siteId}
        title={site.location || 'Site journey'}
        subtitle={site.atmId ? `ATM ${site.atmId}` : undefined}
      >
        <Bar done={steps.filter((s) => s.state === 'Done').length} total={steps.length} onDark />
      </MHero>
      {site.openTasks ? (
        <MBanner tone="info">
          {site.openTasks} open {site.openTasks === 1 ? 'task' : 'tasks'} with the Dexter teams for this site.
        </MBanner>
      ) : null}
      <MSection title="Steps">
        <MCard className="px-3.5 py-4">
          <ol>
            {steps.map((st, i) => {
              const m = STATE[st.state]
              return (
                <li key={st.title} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < steps.length - 1 ? (
                    <span
                      aria-hidden
                      className={cx('absolute top-7 bottom-0 left-[13px] w-0.5', st.state === 'Done' ? 'bg-emerald-300' : 'bg-slate-200')}
                    />
                  ) : null}
                  <span className={cx('relative grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold', m.dot)}>
                    {st.state === 'Done' ? (
                      <Check size={15} strokeWidth={3} />
                    ) : st.state === 'In Progress' ? (
                      <Clock size={15} />
                    ) : st.state === 'Locked' ? (
                      <Lock size={13} />
                    ) : (
                      i + 1
                    )}
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[14px] leading-snug font-semibold text-slate-900">{st.title}</p>
                      <MPill tone={m.tone} dot={false}>
                        {m.text}
                      </MPill>
                    </div>
                    {st.detail ? <p className="mt-0.5 text-[12px] break-words text-slate-500">{st.detail}</p> : null}
                    {st.note ? <p className="mt-0.5 text-[12px] font-medium break-words text-slate-700">{st.note}</p> : null}
                  </div>
                </li>
              )
            })}
          </ol>
        </MCard>
      </MSection>
    </>
  )
}

export default function Journey() {
  const user = useMobileUser()
  const preview = !!user?.isPreview
  const { view, id, open } = useView<'list' | 'site'>('list')
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(() => {
    setError('')
    getJourney()
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Please try again.'))
  }, [])
  useEffect(() => {
    if (!preview) load()
  }, [preview, load])

  if (preview)
    return (
      <MScreen>
        <MEmpty
          icon={Route}
          title="Not shown in the Admin preview"
          text="Site journey opens for a signed-in franchisee, with that franchisee's own sites."
        />
      </MScreen>
    )
  if (error)
    return (
      <MScreen>
        <MBanner
          tone="error"
          title="Could not load the site journey"
          action={
            <MButton size="md" variant="secondary" onClick={load}>
              Try again
            </MButton>
          }
        >
          {error}
        </MBanner>
      </MScreen>
    )
  if (!data)
    return (
      <MScreen>
        <MSkeleton rows={5} />
      </MScreen>
    )

  const wanted = view === 'site' ? id : data.items.length === 1 ? data.items[0].siteId : null
  const site = data.items.find((s) => s.siteId === wanted)
  if (site)
    return (
      <MScreen>
        <Timeline data={data} site={site} />
      </MScreen>
    )

  return (
    <MScreen>
      {wanted ? <MBanner tone="warning">No journey found for site {wanted}. These are your sites.</MBanner> : null}
      {data.items.length ? (
        <MSection title={`Sites (${data.items.length})`}>
          <div className="space-y-3">
            {data.items.map((s) => {
              const steps = journeySteps(data, s)
              const next = steps.find((x) => x.state !== 'Done')
              return (
                <MCard key={s.siteId} onClick={() => open('site', s.siteId)} className="space-y-3 p-3.5">
                  <div>
                    <p className="text-[15px] font-bold text-slate-900">{s.siteId}</p>
                    <p className="mt-0.5 flex items-start gap-1 text-[12px] text-slate-500">
                      <MapPin size={13} className="mt-0.5 shrink-0" /> {s.location || 'Location not added yet'}
                    </p>
                  </div>
                  <Bar done={steps.filter((x) => x.state === 'Done').length} total={steps.length} />
                  <p className="text-[13px] font-semibold text-[#1453ca]">{next ? `Next: ${next.title}` : 'All steps complete'}</p>
                </MCard>
              )
            })}
          </div>
        </MSection>
      ) : (
        <MEmpty icon={Route} title="No sites yet" text="When Dexter creates a site for your franchise, its journey shows up here." />
      )}
    </MScreen>
  )
}
