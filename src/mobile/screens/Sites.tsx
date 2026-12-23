// My sites: the franchise's assigned site installation projects (same store, stages and rules as the CRM Site
// Installation module, as in v1 MobileSitesScreen). List → site record → stage, kept in the URL via useView().
import { useMemo } from 'react'
import { AlertTriangle, Calendar, CheckCircle2, ChevronRight, Clock, Mail, MapPin, Phone, Route } from 'lucide-react'
import { useChecklists } from '@/data/workflow'
import { useFranchises } from '@/data/franchises'
import { useSites } from '@/data/network'
import { mobileFrStore } from '@/modules/operations/eod/fmt'
import { useMobileUser, useMyScope } from '../data/mobileSession'
import {
  STAGES,
  activePhotos,
  franchiseContactOf,
  installLoader,
  stageState,
  useSiteInstallations,
  type StageKey,
} from '@/data/siteInstallation'
import { useMobileNav, useView } from '../nav'
import { MBanner, MButton, MCard, MEmpty, MField, MHero, MList, MPill, MRow, MScreen, MSection, MSelect, MSkeleton, MStat } from '../ui'
import { SiteRecord } from './sites/SiteRecord'
import { StageView } from './sites/StageView'
import { Progress, StepDot, frStatus, urgency } from './sites/shared'
import { fmtDay } from '@/lib/format'

type View = 'list' | 'site' | 'stage'
const SEP = '~'

export default function Sites() {
  const inst = useSiteInstallations()
  const load = installLoader.use()
  const frs = useFranchises()
  const { sites } = useSites()
  useChecklists()
  const user = useMobileUser()
  const { frId } = useMyScope()
  const { go, setParams } = useMobileNav()
  const { view, id, open } = useView<View>('list')

  const franchiseIds = useMemo(() => [...new Set(inst.records.map((r) => r.frId))], [inst.records])
  const fr = frs.find((f) => f.id === frId)
  // record-level permission: only this franchise's assigned sites; problems first, approved last
  const mine = useMemo(() => inst.records.filter((r) => r.frId === frId).sort((a, b) => urgency(a) - urgency(b)), [inst.records, frId])
  // FR contact from the backend franchise record (API mode); offline demo uses the local dossier
  const fc = franchiseContactOf(fr, mine.find((r) => r.franchiseContact)?.franchiseContact)
  const contact = { contactNumber: fc.mobile, email: fc.email }

  // inner views
  const [recId, stageKey] = (id ?? '').split(SEP) as [string, StageKey | undefined]
  const sel = mine.find((r) => r.id === recId)
  if (view === 'stage' && sel && stageKey && STAGES.some((s) => s.key === stageKey)) return <StageView r={sel} stage={stageKey} />
  if ((view === 'site' || view === 'stage') && sel) return <SiteRecord r={sel} onStage={(k) => open('stage', `${sel.id}${SEP}${k}`)} />
  if ((view === 'site' || view === 'stage') && !load.loading && inst.records.length)
    return (
      <MScreen>
        <MEmpty
          icon={MapPin}
          title="Site not found"
          text="It may belong to another franchise. Go back to your list."
          action={
            <MButton variant="soft" onClick={() => setParams({ view: null, id: null })}>
              Show my sites
            </MButton>
          }
        />
      </MScreen>
    )

  const done = mine.filter((r) => r.status === 'Approved').length
  const fix = mine.filter((r) => frStatus(r).tone === 'rose').length
  const siteOf = (siteId: string) => sites.find((s) => s.siteId === siteId)

  return (
    <MScreen>
      <MHero
        tone="violet"
        icon={MapPin}
        eyebrow="My sites"
        title={fr?.name ?? frId ?? 'My sites'}
        subtitle={`${frId} · assigned site projects`}
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-white/90">
          {contact?.contactNumber ? (
            <span className="inline-flex items-center gap-1">
              <Phone size={13} /> {contact.contactNumber}
            </span>
          ) : null}
          {contact?.email ? (
            <span className="inline-flex min-w-0 items-center gap-1 break-all">
              <Mail size={13} className="shrink-0" /> {contact.email}
            </span>
          ) : null}
        </div>
      </MHero>

      {user?.isPreview ? (
        <MField label="Franchise (Admin preview switch)">
          <MSelect value={frId} onChange={(e) => (mobileFrStore.set(e.target.value), setParams({ view: null, id: null }))}>
            {!franchiseIds.includes(frId) ? <option value={frId}>{frs.find((f) => f.id === frId)?.name ?? frId}</option> : null}
            {franchiseIds.map((x) => (
              <option key={x} value={x}>
                {frs.find((f) => f.id === x)?.name ?? x}
              </option>
            ))}
          </MSelect>
        </MField>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <MStat label="Approved" value={done} icon={CheckCircle2} tone="emerald" />
        <MStat label="In progress" value={mine.length - done} icon={Clock} tone="amber" />
        <MStat label="To correct" value={fix} icon={AlertTriangle} tone={fix ? 'rose' : 'slate'} />
      </div>

      <MList>
        <MRow icon={Route} title="Site journey" subtitle="Every step from registration to handover" onClick={() => go('journey')} />
      </MList>

      {load.error ? (
        <MBanner
          tone="error"
          title="Could not load your sites"
          action={
            <MButton size="md" variant="secondary" onClick={() => void installLoader.reload()}>
              Try again
            </MButton>
          }
        >
          Check your connection and try again.
        </MBanner>
      ) : null}

      <MSection title={`Sites (${mine.length})`}>
        {load.loading && !mine.length ? (
          <MSkeleton rows={3} />
        ) : mine.length ? (
          <div className="space-y-3">
            {mine.map((r) => {
              const site = siteOf(r.siteId)
              const st = frStatus(r)
              const rejected = activePhotos(r).filter((p) => p.review === 'Rejected').length
              return (
                <MCard key={r.id} onClick={() => open('site', r.id)} className="space-y-3 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-bold text-slate-900">{r.siteId}</p>
                      <p className="mt-0.5 flex items-center gap-3 text-[12px] text-slate-500">
                        <span className="inline-flex min-w-0 items-center gap-1 truncate">
                          <MapPin size={13} className="shrink-0" /> {site?.district ?? '—'}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1">
                          <Calendar size={13} />{' '}
                          {r.status === 'Approved' ? `Approved ${fmtDay(r.approvedAt)}` : `Target ${fmtDay(r.targetDate)}`}
                        </span>
                      </p>
                    </div>
                    <MPill tone={st.tone}>{st.text}</MPill>
                  </div>
                  <Progress r={r} />
                  <div className="flex items-start justify-between">
                    {STAGES.map((s) => (
                      <span key={s.key} className="flex w-12 flex-col items-center gap-1">
                        <StepDot size="sm" state={stageState(r, s.key)} n={s.n} />
                        <span className="text-center text-[9.5px] leading-tight font-semibold text-slate-500">{s.short}</span>
                      </span>
                    ))}
                  </div>
                  {rejected > 0 ? (
                    <p className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700">
                      <AlertTriangle size={14} /> {rejected} photo{rejected > 1 ? 's' : ''} rejected — upload again
                    </p>
                  ) : null}
                  <p className="flex items-center justify-between text-[13px] font-semibold text-[#1453ca]">
                    {r.locked ? 'View approved details' : 'Update status & photos'}
                    <ChevronRight size={17} />
                  </p>
                </MCard>
              )
            })}
          </div>
        ) : (
          <MEmpty icon={MapPin} title="No sites assigned yet" text="When Dexter assigns a site to your franchise it shows up here." />
        )}
      </MSection>
    </MScreen>
  )
}
