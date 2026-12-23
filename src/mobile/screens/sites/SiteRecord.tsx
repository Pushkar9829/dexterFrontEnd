// One site: status, progress, the 7 stages (tap to open), CRM executive, submit to CRM. (v1 MobileSitesScreen › sel)
import { Calendar, ChevronRight, Mail, MapPin, Phone, Route, UserRound } from 'lucide-react'
import { useSites } from '@/data/network'
import { STAGES, currentStage, stageState, type InstallRecord, type StageKey } from '@/data/siteInstallation'
import { apiEnabled } from '@/lib/api'
import { MHero, MList, MRow, MScreen, MSection, TONE, cx } from '@/mobile/ui'
import { useMobileNav } from '@/mobile/nav'
import { Progress, RecordBanner, StepDot, SubmitBox, frStatus } from './shared'
import { fmtDay } from '@/lib/format'

const stateText = (s: string) => (s === 'Correction' ? 'CRM asked for a correction' : s)

export function SiteRecord({ r, onStage }: { r: InstallRecord; onStage: (k: StageKey) => void }) {
  const { sites } = useSites()
  const { go } = useMobileNav()
  const site = sites.find((s) => s.siteId === r.siteId)
  const st = frStatus(r)
  // CRM e-mail / phone from the employee record (API); the offline demo keeps the generated address.
  const crmMail = apiEnabled ? r.crmContact?.email || '' : `${r.crmExecutive.toLowerCase().replace(/\s+/g, '.')}@dexterindia.in`
  const crmPhone = apiEnabled ? r.crmContact?.mobile || '' : '0120-4111111'

  return (
    <MScreen>
      <MHero tone="violet" icon={MapPin} eyebrow="Site ID" title={r.siteId}>
        <div className="mb-3 flex items-center gap-2">
          <span
            className={cx(
              'inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold',
              TONE[st.tone].text,
            )}
          >
            <span className={cx('h-1.5 w-1.5 rounded-full', TONE[st.tone].dot)} />
            {st.text}
          </span>
        </div>
        <Progress r={r} onDark />
      </MHero>

      <RecordBanner r={r} />

      <MList>
        <MRow
          icon={MapPin}
          tone="violet"
          title={site ? site.address : r.siteId}
          subtitle={site ? `${site.district}${site.state ? `, ${site.state}` : ''}` : undefined}
        />
        <MRow icon={Calendar} tone="amber" title={`Target ${fmtDay(r.targetDate)}`} subtitle={`Current stage: ${currentStage(r).label}`} />
        <MRow
          icon={Route}
          title="Site journey"
          subtitle="Every step from registration to handover"
          onClick={() => go('journey', { view: 'site', id: r.siteId })}
        />
      </MList>

      <MSection title="Stages">
        <MList>
          {STAGES.map((s) => {
            const ss = stageState(r, s.key)
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => onStage(s.key)}
                className="flex min-h-[60px] w-full items-center gap-3 px-3.5 py-2.5 text-left active:bg-slate-50"
              >
                <StepDot state={ss} n={s.n} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-slate-900">{s.label}</span>
                  <span className={cx('mt-0.5 block text-[12px]', ss === 'Correction' ? 'font-semibold text-rose-600' : 'text-slate-500')}>
                    {stateText(ss)}
                  </span>
                </span>
                <ChevronRight size={18} className="shrink-0 text-slate-300" />
              </button>
            )
          })}
        </MList>
      </MSection>

      <MSection title="Your CRM executive">
        <MList>
          <MRow
            icon={UserRound}
            tone="brand"
            title={r.crmContact?.name || r.crmExecutive}
            subtitle={r.crmContact?.designation || 'Dexter CRM'}
          />
          {crmPhone ? (
            <a
              href={`tel:${crmPhone.replace(/[^\d+]/g, '')}`}
              className="flex min-h-[52px] items-center gap-3 px-3.5 text-[14px] font-semibold text-[#1453ca] active:bg-slate-50"
            >
              <Phone size={18} /> {crmPhone}
            </a>
          ) : null}
          {crmMail ? (
            <a
              href={`mailto:${crmMail}`}
              className="flex min-h-[52px] items-center gap-3 px-3.5 text-[14px] font-semibold break-all text-[#1453ca] active:bg-slate-50"
            >
              <Mail size={18} className="shrink-0" /> {crmMail}
            </a>
          ) : null}
        </MList>
      </MSection>

      <SubmitBox r={r} />
    </MScreen>
  )
}
