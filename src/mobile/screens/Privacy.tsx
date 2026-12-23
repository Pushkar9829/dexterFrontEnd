// Privacy policy (DPDP Act 2023): how franchise partner data is collected, used, stored and shared. Searchable,
// one section open at a time, with the grievance officer's contact at the end.
import { useState } from 'react'
import { CheckCircle2, EyeOff, Lock, Mail, SearchX, Server, ShieldCheck } from 'lucide-react'
import { MCard, MEmpty, MFacts, MHero, MScreen, MSearch, MSection, MSegment } from '../ui'
import { Accordion } from './terms/Accordion'
import { PRIVACY_CATEGORIES, SECTIONS, type PrivacyCategory } from './privacy/sections'

const PILLARS = [
  { icon: Lock, title: 'AES-256', sub: 'Bank-grade' },
  { icon: Server, title: 'India cloud', sub: 'RBI localised' },
  { icon: EyeOff, title: 'No ads', sub: 'Zero data sale' },
]

export default function Privacy() {
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<'all' | PrivacyCategory>('all')
  const [openId, setOpenId] = useState<string | null>('sec-1')

  const needle = q.trim().toLowerCase()
  const shown = SECTIONS.filter(
    (s) =>
      (cat === 'all' || s.category === cat) &&
      (!needle || [s.title, s.summary, ...s.points.flatMap((p) => [p.title, p.desc])].some((t) => t.toLowerCase().includes(needle))),
  )

  return (
    <MScreen>
      <MHero
        tone="brand"
        icon={ShieldCheck}
        eyebrow="Security & trust standard · DPDP 2023"
        title="Your data stays safe and in India"
        subtitle="What we collect, why, and the rights you have over it."
      >
        <div className="grid grid-cols-3 gap-2">
          {PILLARS.map((p) => (
            <div key={p.title} className="rounded-xl bg-white/15 px-2 py-2.5 text-center">
              <p.icon size={18} className="mx-auto" />
              <p className="mt-1 text-[12px] font-bold">{p.title}</p>
              <p className="text-[11px] text-white/75">{p.sub}</p>
            </div>
          ))}
        </div>
      </MHero>

      <MSearch value={q} onChange={setQ} placeholder="Search, e.g. Aadhaar, GPS, bank account" />
      <MSegment value={cat} onChange={setCat} options={PRIVACY_CATEGORIES} />

      {shown.length ? (
        <div className="space-y-2.5">
          {shown.map((s) => (
            <Accordion
              key={s.id}
              id={s.id}
              icon={s.icon}
              tag={s.tag}
              title={s.title}
              summary={s.summary}
              open={openId === s.id || !!needle}
              onToggle={() => setOpenId(openId === s.id ? null : s.id)}
            >
              {s.points.map((p) => (
                <div key={p.title} className="rounded-xl border border-slate-200/80 bg-white p-3">
                  <p className="flex items-start gap-2 font-semibold text-slate-900">
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-600" />
                    {p.title}
                  </p>
                  <p className="mt-1 pl-[25px] text-[13px] leading-relaxed text-slate-600">{p.desc}</p>
                </div>
              ))}
            </Accordion>
          ))}
        </div>
      ) : (
        <MEmpty icon={SearchX} title={`No topic matches “${q.trim()}”`} text="Try a word like Aadhaar, GPS or sharing." />
      )}

      <MSection title="Data protection & grievance officer">
        <MCard className="p-4">
          <p className="text-[14px] text-slate-600">
            For DPDP questions, a copy of your data, or a complaint about how it is handled, contact:
          </p>
          <div className="mt-3">
            <MFacts
              cols={1}
              items={[
                { label: 'Grievance officer', value: 'Sh. Ankit Sharma (Head of Infosec)' },
                { label: 'Reply time', value: 'Within 48 business hours' },
              ]}
            />
          </div>
          <a
            href="mailto:dpo@dexterindia.in"
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#e8f2fc] text-[14px] font-semibold text-[#0c3e98] active:bg-[#d2e4fb]"
          >
            <Mail size={17} /> dpo@dexterindia.in
          </a>
        </MCard>
      </MSection>
    </MScreen>
  )
}
